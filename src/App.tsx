import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Plus,
  Paperclip,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  MessageSquare,
  Settings,
  X,
  FileText,
  ArrowUp,
  Trash2,
  Sliders,
  Scale,
  LogOut,
  Video,
  Compass,
  Briefcase,
  BookOpen,
  ShieldCheck,
  LayoutDashboard,
  AlertTriangle,
  Info,
  Loader2,
  CheckCircle2,
} from 'lucide-react';
import { LandingHomePage } from './components/LandingHomePage';
import { AuthModal, AuthUser } from './components/AuthModal';
import { ClientWorkspace } from './components/client/ClientWorkspace';
import { ProviderProfilePanel } from './components/ProviderProfilePanel';
import { NYAYA_THEME } from './components/NyayaTheme';
import { setSessionActiveFlag, refreshAppSession, registerAdminReauthHandler } from './utils/csrfFetch';
import { LegalInfoModal } from './components/LegalInfoModal';
import { CaseDossierView } from './components/CaseDossierView';
import { BrowseCasesRadar } from './components/BrowseCasesRadar';
import { ClientProposalsView } from './components/ClientProposalsView';
import { LawyerBidsView } from './components/LawyerBidsView';
import { AdminPortalView } from './components/AdminPortalView';
import { VideoConsultationRoom } from './components/VideoConsultationRoom';
import { StatutoryRAGView } from './components/StatutoryRAGView';
import { CreateCaseModal } from './components/CreateCaseModal';
import { VoiceOrb } from './components/VoiceOrb';
import { SettingsModal } from './components/SettingsModal';
import { useSpeechRecognition } from './hooks/useSpeechRecognition';
import { useSpeechSynthesis } from './hooks/useSpeechSynthesis';
import {
  VoiceState,
  LegalDocument,
  ChatMessage,
  AppSettings,
  AdvocateQuote,
  LegalCase,
  UserRole,
  LegalInfoTopic,
} from './types';

const DEFAULT_SETTINGS: AppSettings = {
  geminiKey: '',
  openaiKey: '',
  selectedProvider: 'local',
  voiceURI: '',
  voiceRate: 1.0,
  voicePitch: 1.0,
  autoSpeakInChat: true,
  silenceTimeoutSeconds: 1.5,
};

export function App() {
  // Authentication State (HttpOnly cookie-backed session)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [isAdminRoute] = useState<boolean>(() => window.location.pathname === '/admin');
  const [sessionMeta, setSessionMeta] = useState<{
    expiresAt: number;
    lastActivityAt: number;
    inactivityTimeoutMs: number;
    keepSignedIn: boolean;
    reauthRequired?: boolean;
  } | null>(null);

  const [reauthModalOpen, setReauthModalOpen] = useState(false);
  const [reauthPassword, setReauthPassword] = useState('');
  const [reauthError, setReauthError] = useState<string | null>(null);
  const [reauthLoading, setReauthLoading] = useState(false);
  const reauthResolverRef = useRef<((ok: boolean) => void) | null>(null);
  const lastClientActivityRef = useRef<number>(Date.now());
  const lastRefreshAtRef = useRef<number>(Date.now());

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register'>('login');
  const [authPreselectedRole, setAuthPreselectedRole] = useState<UserRole | undefined>(undefined);
  const [authInitialError, setAuthInitialError] = useState<string | null>(null);
  const [pendingLinkToken, setPendingLinkToken] = useState<string | null>(null);
  const [legalInfoTopic, setLegalInfoTopic] = useState<LegalInfoTopic | null>(null);

  // Navigation & Workspace State
  const [activeClientView, setActiveClientView] = useState<'voice' | 'history' | 'dossier' | 'proposals' | 'video'>('voice');
  const [activeProView, setActiveProView] = useState<'radar' | 'bids' | 'statutes' | 'video' | 'profile'>('radar');
  const [selectedStatuteQuery, setSelectedStatuteQuery] = useState<string>('');
  const [activeAdminView, setActiveAdminView] = useState<'console' | 'radar' | 'statutes' | 'video'>('console');

  const [voiceState, setVoiceState] = useState<VoiceState>('idle');
  const [isCreateCaseOpen, setIsCreateCaseOpen] = useState(false);
  const [activeConsultationCaseId, setActiveConsultationCaseId] = useState<string | null>(null);

  const [cases, setCases] = useState<LegalCase[]>([]);
  const [casesError, setCasesError] = useState<string | null>(null);
  const [clientBanner, setClientBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [documents, setDocuments] = useState<LegalDocument[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'init',
      role: 'assistant',
      content:
        "Hello. I am the NYAYA Educational Assistant. Speak, type, or upload a legal notice (PDF/DOCX/TXT, up to 25 MB) for a plain-language statutory summary. Nothing is shared with advocates until you review and publish.",
      timestamp: new Date(),
      isAiGenerated: true,
    },
  ]);

  const [inputText, setInputText] = useState('');
  const [isOptionsOpen, setIsOptionsOpen] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadStatusMsg, setUploadStatusMsg] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const optionsMenuRef = useRef<HTMLDivElement | null>(null);

  const [settings, setSettings] = useState<AppSettings>(() => {
    localStorage.removeItem('nyaya_legal_settings');
    return DEFAULT_SETTINGS;
  });

  useEffect(() => {
    // Handle Google OAuth return states cleanly from URL query params
    const params = new URLSearchParams(window.location.search);
    const oauthErr = params.get('auth_error');
    const linkTok = params.get('link_token');

    if (oauthErr || linkTok) {
      const errorMap: Record<string, string> = {
        google_cancelled: 'Google sign-in was cancelled before completion.',
        google_not_configured: 'Google Sign-In is not configured on this server yet.',
        google_csrf_invalid: 'Google authentication security check failed. Please try again.',
        google_unverified: 'Your Google account email must be verified before signing in.',
        admin_google_blocked: 'Admin accounts cannot sign in with Google. Use provisioned credentials on /admin.',
        google_failed: 'Unable to complete Google sign-in. Please try again.',
      };
      if (oauthErr) {
        setAuthInitialError(errorMap[oauthErr] || 'Authentication could not be completed.');
      }
      if (linkTok) {
        setPendingLinkToken(linkTok);
      }
      setAuthModalMode('login');
      setAuthModalOpen(true);
      window.history.replaceState({}, '', window.location.pathname);
    }

    // Clear any legacy localStorage token from prior architecture
    try {
      localStorage.removeItem('nyaya_auth_token');
    } catch {}

    async function verifySession() {
      try {
        const res = await fetch('/api/auth/me');
        const data = await res.json();
        if (res.ok && data.success && data.user) {
          setSessionActiveFlag(true);
          setAuthUser(data.user);
          setAuthToken('cookie-session');
          if (data.session) setSessionMeta(data.session);
          lastRefreshAtRef.current = Date.now();
        } else {
          setSessionActiveFlag(false);
          setAuthToken(null);
          setAuthUser(null);
          setSessionMeta(null);
        }
      } catch {
        setCasesError('Unable to verify session with server.');
      } finally {
        setAuthLoading(false);
      }
    }
    verifySession();
  }, []);

  const clearSensitiveWorkspaceState = useCallback(() => {
    setSessionActiveFlag(false);
    setAuthToken(null);
    setAuthUser(null);
    setSessionMeta(null);
    setCases([]);
    setDocuments([]);
    setInputText('');
    setMessages([
      {
        id: 'init',
        role: 'assistant',
        content:
          'Hello. I am the NYAYA Educational Assistant. Speak, type, or upload a legal notice (PDF/DOCX/TXT, up to 25 MB) for a plain-language statutory summary. Nothing is shared with advocates until you review and publish.',
        timestamp: new Date(),
        isAiGenerated: true,
      },
    ]);
    setActiveConsultationCaseId(null);
    setClientBanner(null);
    setUploadStatusMsg(null);
    setIsCreateCaseOpen(false);
    setIsSettingsOpen(false);
  }, []);

  useEffect(() => {
    const onSessionExpired = (e: Event) => {
      const detail = (e as CustomEvent<{ message?: string }>).detail;
      clearSensitiveWorkspaceState();
      setAuthInitialError(
        detail?.message || 'Your session expired. Please sign in again to continue.'
      );
      setAuthModalMode('login');
      setAuthModalOpen(true);
    };

    const onSessionRefreshed = (e: Event) => {
      const detail = (e as CustomEvent<{ user?: AuthUser; session?: any }>).detail;
      if (detail?.user) setAuthUser(detail.user);
      if (detail?.session) setSessionMeta(detail.session);
      lastRefreshAtRef.current = Date.now();
    };

    window.addEventListener('nyaya:session-expired', onSessionExpired);
    window.addEventListener('nyaya:session-refreshed', onSessionRefreshed);
    return () => {
      window.removeEventListener('nyaya:session-expired', onSessionExpired);
      window.removeEventListener('nyaya:session-refreshed', onSessionRefreshed);
    };
  }, [clearSensitiveWorkspaceState]);

  useEffect(() => {
    registerAdminReauthHandler(() => {
      return new Promise<boolean>((resolve) => {
        reauthResolverRef.current = resolve;
        setReauthPassword('');
        setReauthError(null);
        setReauthModalOpen(true);
      });
    });
    return () => registerAdminReauthHandler(null);
  }, []);

  useEffect(() => {
    if (!authUser) return;

    const markActive = () => {
      lastClientActivityRef.current = Date.now();
    };
    const events: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'scroll', 'mousemove'];
    events.forEach((ev) => window.addEventListener(ev, markActive, { passive: true }));

    const renewIntervalMs = authUser.role === 'ADMIN' ? 7 * 60 * 1000 : 10 * 60 * 1000;
    const activeWindowMs = 10 * 60 * 1000;

    const timer = window.setInterval(async () => {
      const now = Date.now();
      if (sessionMeta?.expiresAt && now >= sessionMeta.expiresAt) {
        window.dispatchEvent(
          new CustomEvent('nyaya:session-expired', {
            detail: { message: 'Your session reached its maximum lifetime. Please sign in again.' },
          })
        );
        return;
      }

      const wasRecentlyActive = now - lastClientActivityRef.current < activeWindowMs;
      const needsRefresh = now - lastRefreshAtRef.current >= renewIntervalMs;
      if (wasRecentlyActive && needsRefresh) {
        const res = await refreshAppSession();
        if (!res.ok) {
          window.dispatchEvent(
            new CustomEvent('nyaya:session-expired', {
              detail: {
                message:
                  res.message ||
                  'Your session expired due to inactivity or reached its maximum lifetime. Please sign in again.',
              },
            })
          );
        }
      }
    }, 60 * 1000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, markActive));
      window.clearInterval(timer);
    };
  }, [authUser, sessionMeta?.expiresAt]);

  const fetchCases = useCallback(async () => {
    if (!authToken) return;
    try {
      setCasesError(null);
      const res = await fetch('/api/cases', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json();
      if (data.success && data.cases) {
        setCases(data.cases);
      } else {
        setCasesError(data.error?.message || 'Unable to load cases.');
      }
    } catch {
      setCasesError('Network error loading case records.');
    }
  }, [authToken]);

  useEffect(() => {
    if (authUser) {
      fetchCases();
    }
  }, [authUser, fetchCases]);

  const {
    voices,
    selectedVoice,
    setSelectedVoice,
    isSpeaking,
    speechEnergy,
    speak,
    stop: stopSpeaking,
  } = useSpeechSynthesis({
    onSpeakStart: () => setVoiceState('speaking'),
    onSpeakEnd: () => setVoiceState('idle'),
  });

  useEffect(() => {
    if (settings.voiceURI && voices.length > 0) {
      const matched = voices.find((v) => v.voiceURI === settings.voiceURI);
      if (matched) setSelectedVoice(matched);
    }
  }, [settings.voiceURI, voices, setSelectedVoice]);

  const processInquiry = useCallback(
    async (textToSend: string, activeDocs: LegalDocument[] = documents) => {
      if (!textToSend.trim() && activeDocs.length === 0) return;

      setIsAiLoading(true);
      setVoiceState('thinking');
      stopSpeaking();

      const userMsg: ChatMessage = {
        id: 'msg_' + Date.now(),
        role: 'user',
        content: textToSend,
        timestamp: new Date(),
        attachedDocs: activeDocs.map((d) => d.name),
      };

      setMessages((prev) => [...prev, userMsg]);

      try {
        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: textToSend,
            history: messages.slice(-10),
            documents: activeDocs,
            provider: settings.selectedProvider,
            isVoiceMode: !isMuted,
          }),
        });

        const data = await response.json();
        const replyText =
          data.reply ||
          'Unable to generate an automated summary right now. Please try rephrasing or consult a qualified Advocate.';

        setMessages((prev) => [
          ...prev,
          {
            id: 'msg_ai_' + Date.now(),
            role: 'assistant',
            content: replyText,
            timestamp: new Date(),
            provider: data.provider,
            isAiGenerated: true,
          },
        ]);

        if (!isMuted) {
          speak(replyText, {
            voice: selectedVoice,
            rate: settings.voiceRate,
            pitch: settings.voicePitch,
          });
        } else {
          setVoiceState('idle');
        }
      } catch {
        setMessages((prev) => [
          ...prev,
          {
            id: 'msg_err_' + Date.now(),
            role: 'assistant',
            content: 'Connection error contacting NYAYA Assistant backend.',
            timestamp: new Date(),
            isAiGenerated: true,
          },
        ]);
        setVoiceState('idle');
      } finally {
        setIsAiLoading(false);
      }
    },
    [documents, messages, settings, isMuted, speak, stopSpeaking, selectedVoice]
  );

  const {
    isListening,
    interimTranscript,
    audioLevel,
    isSupported: isSpeechSupported,
    error: speechError,
    startListening,
    stopListening,
    commitSpeech,
  } = useSpeechRecognition({
    silenceTimeoutMs: (settings.silenceTimeoutSeconds || 1.5) * 1000,
    onFinalTranscript: (finalText) => {
      if (finalText.trim().length > 0) {
        stopListening();
        processInquiry(finalText);
      }
    },
  });

  useEffect(() => {
    if (isAiLoading) setVoiceState('thinking');
    else if (isSpeaking) setVoiceState('speaking');
    else if (isListening) setVoiceState('listening');
    else setVoiceState('idle');
  }, [isAiLoading, isSpeaking, isListening]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (optionsMenuRef.current && !optionsMenuRef.current.contains(e.target as Node)) {
        setIsOptionsOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOptionsOpen(false);
    };
    if (isOptionsOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      window.addEventListener('keydown', handleEscape);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [isOptionsOpen]);

  useEffect(() => {
    chatScrollRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, interimTranscript]);

  const handleToggleMic = () => {
    if (isSpeaking) stopSpeaking();
    if (isListening) {
      if (interimTranscript.trim()) commitSpeech();
      else stopListening();
    } else {
      startListening();
    }
  };

  const handleFileUpload = async (
    files: FileList | File[]
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!files || files.length === 0) return { ok: false, error: 'No files selected.' };
    setUploadStatusMsg(null);

    // Client-side validation for limits & formats
    for (const file of Array.from(files)) {
      if (file.size > 25 * 1024 * 1024) {
        const msg = `"${file.name}" exceeds the 25 MB per-file upload limit.`;
        setUploadStatusMsg({ type: 'error', text: msg });
        return { ok: false, error: msg };
      }
      const lower = file.name.toLowerCase();
      if (!['.pdf', '.docx', '.txt', '.md'].some((ext) => lower.endsWith(ext))) {
        const msg = `"${file.name}" is unsupported. Please upload PDF, DOCX, TXT, or MD files.`;
        setUploadStatusMsg({ type: 'error', text: msg });
        return { ok: false, error: msg };
      }
    }

    setIsUploading(true);
    setIsOptionsOpen(false);

    try {
      const formData = new FormData();
      for (let i = 0; i < files.length; i++) {
        formData.append('documents', files[i]);
      }

      const headers: Record<string, string> = {};
      if (authToken) headers['Authorization'] = `Bearer ${authToken}`;

      const res = await fetch('/api/upload', {
        method: 'POST',
        headers,
        body: formData,
      });

      const data = await res.json();
      if (!res.ok || !data.success || !data.documents) {
        const errMsg = data.error?.message || data.error || 'Document parsing failed.';
        setUploadStatusMsg({ type: 'error', text: errMsg });
        return { ok: false, error: errMsg };
      }

      const newDocs = [...documents, ...data.documents];
      setDocuments(newDocs);
      const docNames = data.documents.map((d: any) => d.name).join(', ');
      setUploadStatusMsg({
        type: 'success',
        text: `Processed ${docNames}. Stored privately in your client workspace.`,
      });

      processInquiry(
        `I have uploaded ${docNames}. Please give a plain-language educational summary of key statutory sections and limitation points.`,
        newDocs
      );
      return { ok: true };
    } catch (err: any) {
      const msg = err.message || 'Network error uploading file.';
      setUploadStatusMsg({ type: 'error', text: msg });
      return { ok: false, error: msg };
    } finally {
      setIsUploading(false);
    }
  };

  const handleRemoveDocument = async (docId: string) => {
    setDocuments((prev) => prev.filter((d) => d.id !== docId));
    if (!authToken) return;
    try {
      await fetch(`/api/documents/${docId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
    } catch {}
  };

  const handleCreateCase = async (
    newCaseData: Omit<LegalCase, 'id' | 'createdAt' | 'status' | 'quotes' | 'clientName'> & {
      consentAccepted: boolean;
    }
  ) => {
    if (!authToken) return;
    setClientBanner(null);
    const res = await fetch('/api/cases', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        title: newCaseData.title,
        clientCity: newCaseData.clientCity,
        domain: newCaseData.domain,
        narrative: newCaseData.fullNarrative,
        incidentDate: newCaseData.incidentDate,
        urgency: newCaseData.urgency,
        piiRedacted: newCaseData.piiRedacted ?? true,
        consentAccepted: newCaseData.consentAccepted,
        documentIds: documents.map((d) => d.id),
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      const msg = data.error?.message || 'Failed to publish case.';
      setClientBanner({ type: 'error', text: msg });
      throw new Error(msg);
    }
    await fetchCases();
    setClientBanner({
      type: 'success',
      text: 'Redacted case published to Discovery Radar. Proposals from verified counsel/students will appear below.',
    });
    setActiveClientView('proposals');
  };

  const handleDeleteCase = async (caseId: string) => {
    if (!authToken) return;
    setClientBanner(null);
    try {
      const res = await fetch(`/api/cases/${caseId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setClientBanner({ type: 'error', text: data.error?.message || 'Unable to withdraw case.' });
        return;
      }
      await fetchCases();
      setClientBanner({ type: 'success', text: 'Case withdrawn and removed from Discovery Radar.' });
    } catch {
      setClientBanner({ type: 'error', text: 'Network error withdrawing case.' });
    }
  };

  const handleSubmitBid = async (
    caseId: string,
    quoteData: {
      proposedFee: number;
      turnaroundDays: number;
      scopeOfWork: string;
      exclusions: string;
      coverNote: string;
    }
  ) => {
    if (!authToken) return { ok: false, error: 'Not authenticated' };
    try {
      const res = await fetch(`/api/cases/${caseId}/quotes`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(quoteData),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        if (res.status === 409 || res.status === 403) {
          await fetchCases();
        }
        return { ok: false, error: data.error?.message || 'Failed to submit proposal.' };
      }
      await fetchCases();
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err.message };
    }
  };

  const handleAcceptProposal = async (caseId: string, quote: AdvocateQuote) => {
    if (!authToken) return;
    setClientBanner(null);
    try {
      const res = await fetch(`/api/quotes/${quote.id}/accept`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setClientBanner({ type: 'error', text: data.error?.message || 'Could not select proposal.' });
        return;
      }
      await fetchCases();
      setClientBanner({
        type: 'success',
        text: `Selected ${quote.counselName} and recorded Demo Escrow simulation. Consultation room is now unlocked.`,
      });
      setActiveConsultationCaseId(caseId);
      setActiveClientView('video');
    } catch (err: any) {
      setClientBanner({ type: 'error', text: err.message || 'Network error confirming selection.' });
    }
  };

  const handleCompleteEscrow = async (caseId: string) => {
    if (!authToken) return;
    setClientBanner(null);
    try {
      const res = await fetch(`/api/cases/${caseId}/complete`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json();
      if (data.success) {
        await fetchCases();
        setClientBanner({
          type: 'success',
          text: 'Matter marked complete and Demo Escrow ledger status updated to RELEASED.',
        });
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleLogout = async () => {
    stopSpeaking();
    stopListening();
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {}
    try {
      localStorage.removeItem('nyaya_auth_token');
    } catch {}
    clearSensitiveWorkspaceState();
  };

  if (authLoading) {
    return (
      <div className="h-screen w-screen bg-[#F7F7F3] flex items-center justify-center text-[#596058] text-xs font-medium">
        Verifying NYAYA session...
      </div>
    );
  }

  // ======================================================
  // 1. UNAUTHENTICATED /admin ROUTE OR PUBLIC LANDING PAGE
  // ======================================================
  if (!authUser || !authToken) {
    if (isAdminRoute) {
      return (
        <div className="min-h-screen w-screen bg-[#090a0d] text-white flex items-center justify-center p-4">
          <AuthModal
            isOpen={true}
            initialMode="login"
            adminOnly={true}
            initialError={authInitialError}
            onClose={() => {}}
            onAuthSuccess={(token, user) => {
              setSessionActiveFlag(true);
              setAuthInitialError(null);
              lastRefreshAtRef.current = Date.now();
              setAuthToken(token || 'cookie-session');
              setAuthUser(user);
              setActiveAdminView('console');
            }}
          />
        </div>
      );
    }

    return (
      <>
        <LandingHomePage
          onOpenAuth={(mode, preRole) => {
            setAuthInitialError(null);
            setAuthModalMode(mode);
            setAuthPreselectedRole(preRole);
            setAuthModalOpen(true);
          }}
          onOpenLegalInfo={(topic) => setLegalInfoTopic(topic)}
        />
        <AuthModal
          isOpen={authModalOpen}
          initialMode={authModalMode}
          preselectedRole={authPreselectedRole}
          initialError={authInitialError}
          pendingLinkToken={pendingLinkToken}
          onClearPendingLink={() => setPendingLinkToken(null)}
          onClose={() => {
            setAuthModalOpen(false);
            setAuthInitialError(null);
          }}
          onAuthSuccess={(token, user) => {
            setSessionActiveFlag(true);
            setAuthInitialError(null);
            lastRefreshAtRef.current = Date.now();
            setAuthToken(token || 'cookie-session');
            setAuthUser(user);
            if (user.role === 'CLIENT') setActiveClientView('voice');
            else if (user.role === 'ADMIN') setActiveAdminView('console');
            else setActiveProView('radar');
          }}
        />
        <LegalInfoModal
          topic={legalInfoTopic}
          onClose={() => setLegalInfoTopic(null)}
          onChangeTopic={(t) => setLegalInfoTopic(t)}
        />
      </>
    );
  }

  // Strict Consultation Room Gating
  const assignedCases = cases.filter((c) => {
    if (c.status !== 'COUNSEL_ASSIGNED' && c.status !== 'COMPLETED') return false;
    if (authUser.role === 'ADMIN' || authUser.role === 'CLIENT') return true;
    const winningQuote = c.quotes.find((q) => q.id === c.acceptedQuoteId);
    return winningQuote?.counselId === authUser.id;
  });
  const hasUnlockedVideoRoom = assignedCases.length > 0;
  const activeConsultationCase =
    assignedCases.find((c) => c.id === activeConsultationCaseId) || assignedCases[0] || null;
  const activeConsultationQuote = activeConsultationCase
    ? activeConsultationCase.quotes.find((q) => q.id === activeConsultationCase.acceptedQuoteId) || null
    : null;

  // ======================================================
  // 2. ADMIN PORTAL
  // ======================================================
  if (authUser.role === 'ADMIN') {
    return (
      <div className={`flex flex-col h-screen w-screen overflow-hidden ${NYAYA_THEME.pageShell}`}>
        <header className={NYAYA_THEME.topHeader}>
          <div className="flex items-center flex-wrap gap-2 sm:gap-4">
            <div className="flex items-center gap-2 shrink-0">
              <div className="w-7 h-7 rounded-lg bg-[#C5F154] text-[#111512] font-display font-bold flex items-center justify-center text-sm">
                N
              </div>
              <span className="font-display font-bold text-[#111512] tracking-tight hidden sm:inline">NYAYA</span>
              <span className={`text-[10px] px-2.5 py-0.5 rounded-full font-semibold ${NYAYA_THEME.badgeMuted}`}>
                ADMIN
              </span>
            </div>

            <nav aria-label="Admin navigation" className="flex items-center flex-wrap gap-1 text-xs">
              <button
                type="button"
                onClick={() => setActiveAdminView('console')}
                className={NYAYA_THEME.navTab(activeAdminView === 'console')}
              >
                <LayoutDashboard className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Console</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveAdminView('radar')}
                className={NYAYA_THEME.navTab(activeAdminView === 'radar')}
              >
                <Compass className="w-3.5 h-3.5" aria-hidden="true" />
                <span>All Cases</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveAdminView('statutes')}
                className={NYAYA_THEME.navTab(activeAdminView === 'statutes')}
              >
                <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Bare Acts</span>
              </button>
              {hasUnlockedVideoRoom && (
                <button
                  type="button"
                  onClick={() => setActiveAdminView('video')}
                  className={NYAYA_THEME.navTab(activeAdminView === 'video')}
                >
                  <Video className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Rooms</span>
                </button>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-2 text-xs shrink-0">
            <button
              type="button"
              onClick={() => setLegalInfoTopic('terms')}
              className="px-2.5 py-1.5 rounded-xl text-[#596058] hover:text-[#111512] hover:bg-[#ECECE5] transition"
            >
              Notices
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className={NYAYA_THEME.secondaryBtn}
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Logout</span>
            </button>
          </div>
        </header>

        {activeAdminView === 'console' && (
          <AdminPortalView
            token={authToken}
            onJoinAnyVideoRoom={(c) => {
              setActiveConsultationCaseId(c.id);
              setActiveAdminView('video');
            }}
            onRefreshCases={fetchCases}
          />
        )}
        {activeAdminView === 'radar' && (
          <BrowseCasesRadar
            cases={cases}
            onSubmitBid={handleSubmitBid}
            onJoinVideoRoom={(c) => {
              setActiveConsultationCaseId(c.id);
              setActiveAdminView('video');
            }}
            userRole={authUser.role}
            currentUserId={authUser.id}
            kycStatus={authUser.kyc_status}
          />
        )}
        {activeAdminView === 'statutes' && <StatutoryRAGView />}
        {activeAdminView === 'video' && activeConsultationCase && (
          <VideoConsultationRoom
            caseId={activeConsultationCase.id}
            token={authToken}
            currentUserName={authUser.full_name}
            viewerRole="ADVOCATE"
            quote={activeConsultationQuote}
            documents={activeConsultationCase.documents}
            onEndCall={() => setActiveAdminView('console')}
            onCompleteEscrow={() => handleCompleteEscrow(activeConsultationCase.id)}
            isEscrowReleased={activeConsultationCase.status === 'COMPLETED'}
            canSignOff={true}
          />
        )}

        <LegalInfoModal
          topic={legalInfoTopic}
          onClose={() => setLegalInfoTopic(null)}
          onChangeTopic={(t) => setLegalInfoTopic(t)}
        />

        {reauthModalOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F1210]/70 backdrop-blur-[2px]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-reauth-title"
          >
            <div className="w-full max-w-sm rounded-2xl bg-[#F7F7F3] border border-stone-200 shadow-2xl p-6 text-[#111512]">
              <h3 id="admin-reauth-title" className="font-display text-lg font-bold tracking-tight">
                Confirm Administrator Action
              </h3>
              <p className="text-xs text-[#464D45] mt-1">
                Your recent administrator confirmation window expired. Re-enter your password to complete this sensitive action.
              </p>
              {reauthError && (
                <div className="mt-3 p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs">
                  {reauthError}
                </div>
              )}
              <form
                className="mt-4 space-y-3"
                onSubmit={async (e) => {
                  e.preventDefault();
                  setReauthError(null);
                  setReauthLoading(true);
                  try {
                    const res = await fetch('/api/auth/reauth', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ password: reauthPassword }),
                    });
                    const data = await res.json();
                    if (!res.ok || !data.success) {
                      setReauthError(data.error?.message || 'Incorrect administrator password.');
                      setReauthLoading(false);
                      return;
                    }
                    if (data.session) setSessionMeta(data.session);
                    lastRefreshAtRef.current = Date.now();
                    setReauthModalOpen(false);
                    setReauthPassword('');
                    reauthResolverRef.current?.(true);
                    reauthResolverRef.current = null;
                  } catch {
                    setReauthError('Network error confirming password.');
                  } finally {
                    setReauthLoading(false);
                  }
                }}
              >
                <input
                  type="password"
                  required
                  autoFocus
                  value={reauthPassword}
                  onChange={(e) => setReauthPassword(e.target.value)}
                  placeholder="Administrator password"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-stone-300 text-sm text-[#111512] focus:outline-none focus:border-[#111512]"
                />
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setReauthModalOpen(false);
                      setReauthPassword('');
                      reauthResolverRef.current?.(false);
                      reauthResolverRef.current = null;
                    }}
                    className="px-4 py-2 rounded-xl border border-stone-300 text-xs font-semibold text-[#434A45] hover:bg-stone-100"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={reauthLoading}
                    className="px-4 py-2 rounded-xl bg-[#C5F154] text-[#111512] font-bold text-xs hover:bg-[#d4f878] disabled:opacity-50"
                  >
                    {reauthLoading ? 'Verifying...' : 'Confirm & Continue'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ======================================================
  // 3. ADVOCATE & LAW STUDENT INTERN PORTALS
  // ======================================================
  if (authUser.role === 'ADVOCATE' || authUser.role === 'STUDENT_INTERN') {
    return (
      <div className={`flex flex-col h-screen w-screen overflow-hidden ${NYAYA_THEME.pageShell}`}>
        <header className={NYAYA_THEME.topHeader}>
          <div className="flex items-center flex-wrap gap-2 sm:gap-4">
            <div className="flex items-center gap-2 shrink-0">
              <div className="w-7 h-7 rounded-lg bg-[#C5F154] text-[#111512] font-display font-bold flex items-center justify-center text-sm">
                N
              </div>
              <span className="font-display font-bold text-[#111512] tracking-tight hidden sm:inline">NYAYA</span>
              <span
                className={`text-[10px] px-2.5 py-0.5 rounded-full font-semibold ${
                  authUser.role === 'STUDENT_INTERN'
                    ? NYAYA_THEME.badgePending
                    : NYAYA_THEME.badgeVerified
                }`}
              >
                {authUser.role === 'STUDENT_INTERN' ? 'STUDENT RESEARCH' : 'ADVOCATE'}
              </span>
            </div>

            <nav aria-label="Provider navigation" className="flex items-center flex-wrap gap-1 text-xs">
              <button
                type="button"
                onClick={() => setActiveProView('radar')}
                className={NYAYA_THEME.navTab(activeProView === 'radar')}
              >
                <Compass className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Case Radar</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveProView('bids')}
                className={NYAYA_THEME.navTab(activeProView === 'bids')}
              >
                <Briefcase className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{authUser.role === 'STUDENT_INTERN' ? 'Research Proposals' : 'My Proposals'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedStatuteQuery('');
                  setActiveProView('statutes');
                }}
                className={NYAYA_THEME.navTab(activeProView === 'statutes')}
              >
                <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Bare Acts</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveProView('profile')}
                className={NYAYA_THEME.navTab(activeProView === 'profile')}
              >
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Profile &amp; KYC</span>
              </button>

              {hasUnlockedVideoRoom && (
                <button
                  type="button"
                  onClick={() => setActiveProView('video')}
                  className={NYAYA_THEME.navTab(activeProView === 'video')}
                >
                  <Video className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Consultation Room</span>
                </button>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-2 text-xs shrink-0">
            <span
              className={`text-[11px] px-2.5 py-0.5 rounded-full font-semibold ${
                authUser.kyc_status === 'VERIFIED'
                  ? NYAYA_THEME.badgeVerified
                  : authUser.kyc_status === 'REJECTED'
                    ? NYAYA_THEME.badgeRejected
                    : NYAYA_THEME.badgePending
              }`}
            >
              KYC: {authUser.kyc_status}
            </span>
            <button
              type="button"
              onClick={() => setLegalInfoTopic('terms')}
              className="px-2.5 py-1.5 rounded-xl text-[#596058] hover:text-[#111512] hover:bg-[#ECECE5] transition hidden sm:inline"
            >
              Role Limits
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className={NYAYA_THEME.secondaryBtn}
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Logout</span>
            </button>
          </div>
        </header>

        {casesError && (
          <div role="alert" className="px-4 py-2 bg-red-50 border-b border-red-200 text-xs text-red-800">
            {casesError}
          </div>
        )}

        {activeProView === 'radar' && (
          <BrowseCasesRadar
            cases={cases}
            onSubmitBid={handleSubmitBid}
            onJoinVideoRoom={(c) => {
              setActiveConsultationCaseId(c.id);
              setActiveProView('video');
            }}
            onSelectStatute={(sec) => {
              setSelectedStatuteQuery(sec);
              setActiveProView('statutes');
            }}
            userRole={authUser.role}
            currentUserId={authUser.id}
            kycStatus={authUser.kyc_status}
          />
        )}
        {activeProView === 'bids' && (
          <LawyerBidsView
            cases={cases}
            userRole={authUser.role}
            currentUserId={authUser.id}
            onEnterVideoRoom={(c) => {
              setActiveConsultationCaseId(c.id);
              setActiveProView('video');
            }}
            onGoToRadar={() => setActiveProView('radar')}
          />
        )}
        {activeProView === 'statutes' && (
          <StatutoryRAGView initialQuery={selectedStatuteQuery} />
        )}
        {activeProView === 'profile' && <ProviderProfilePanel user={authUser} />}
        {activeProView === 'video' && hasUnlockedVideoRoom && activeConsultationCase && (
          <VideoConsultationRoom
            caseId={activeConsultationCase.id}
            token={authToken}
            currentUserName={authUser.full_name}
            viewerRole="ADVOCATE"
            quote={activeConsultationQuote}
            documents={activeConsultationCase.documents}
            onEndCall={() => setActiveProView('bids')}
            onCompleteEscrow={() => {}}
            isEscrowReleased={activeConsultationCase.status === 'COMPLETED'}
            canSignOff={false}
          />
        )}

        <LegalInfoModal
          topic={legalInfoTopic}
          onClose={() => setLegalInfoTopic(null)}
          onChangeTopic={(t) => setLegalInfoTopic(t)}
        />

        {reauthModalOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F1210]/70 backdrop-blur-[2px]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-reauth-title"
          >
            <div className="w-full max-w-sm rounded-2xl bg-[#F7F7F3] border border-stone-200 shadow-2xl p-6 text-[#111512]">
              <h3 id="admin-reauth-title" className="font-display text-lg font-bold tracking-tight">
                Confirm Administrator Action
              </h3>
              <p className="text-xs text-[#464D45] mt-1">
                Your recent administrator confirmation window expired. Re-enter your password to complete this sensitive action.
              </p>
              {reauthError && (
                <div className="mt-3 p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs">
                  {reauthError}
                </div>
              )}
              <form
                className="mt-4 space-y-3"
                onSubmit={async (e) => {
                  e.preventDefault();
                  setReauthError(null);
                  setReauthLoading(true);
                  try {
                    const res = await fetch('/api/auth/reauth', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ password: reauthPassword }),
                    });
                    const data = await res.json();
                    if (!res.ok || !data.success) {
                      setReauthError(data.error?.message || 'Incorrect administrator password.');
                      setReauthLoading(false);
                      return;
                    }
                    if (data.session) setSessionMeta(data.session);
                    lastRefreshAtRef.current = Date.now();
                    setReauthModalOpen(false);
                    setReauthPassword('');
                    reauthResolverRef.current?.(true);
                    reauthResolverRef.current = null;
                  } catch {
                    setReauthError('Network error confirming password.');
                  } finally {
                    setReauthLoading(false);
                  }
                }}
              >
                <input
                  type="password"
                  required
                  autoFocus
                  value={reauthPassword}
                  onChange={(e) => setReauthPassword(e.target.value)}
                  placeholder="Administrator password"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-stone-300 text-sm text-[#111512] focus:outline-none focus:border-[#111512]"
                />
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setReauthModalOpen(false);
                      setReauthPassword('');
                      reauthResolverRef.current?.(false);
                      reauthResolverRef.current = null;
                    }}
                    className="px-4 py-2 rounded-xl border border-stone-300 text-xs font-semibold text-[#434A45] hover:bg-stone-100"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={reauthLoading}
                    className="px-4 py-2 rounded-xl bg-[#C5F154] text-[#111512] font-bold text-xs hover:bg-[#d4f878] disabled:opacity-50"
                  >
                    {reauthLoading ? 'Verifying...' : 'Confirm & Continue'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ======================================================
  // ======================================================
  // 4. CITIZEN CLIENT WORKSPACE
  // ======================================================
  return (
    <ClientWorkspace
      user={authUser}
      cases={cases}
      casesError={casesError}
      sessionKeepSignedIn={Boolean(sessionMeta?.keepSignedIn)}
      onRefreshCases={fetchCases}
      onLogout={handleLogout}
    />
  );
}

export default App;
