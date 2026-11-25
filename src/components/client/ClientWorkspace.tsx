import React, { useState, useRef, useEffect } from 'react';
import {
  Home,
  MessageSquare,
  FolderOpen,
  FileText,
  Search,
  Briefcase,
  Calendar,
  Bell,
  User,
  LogOut,
  Menu,
  X,
  Plus,
  Lock,
  Video,
} from 'lucide-react';
import { LegalCase } from '../../types';
import { AuthUser } from '../AuthModal';
import {
  ClientCaseDraft,
  ClientDocumentItem,
  ClientNotification,
  ClientPageId,
  ConsultationItem,
  DEMO_DIRECTORY_ADVOCATES,
  DirectoryAdvocate,
  DraftSaveStatus,
  InteractionMode,
  MicStatus,
  SpeechLang,
  StructuredCaseSummary,
} from './clientTypes';
import { useSpeechRecognition } from '../../hooks/useSpeechRecognition';
import { useSpeechSynthesis } from '../../hooks/useSpeechSynthesis';
import { ClientOverviewPage } from './ClientOverviewPage';
import { ClientConversationPage } from './ClientConversationPage';
import { CaseShareReviewPage } from './CaseShareReviewPage';
import { MyCasesPage, MyDocumentsPage } from './ClientCasesAndDocsPages';
import {
  AdvocateProfilePage,
  FindAdvocatePage,
  ProposalsPage,
} from './ClientAdvocatesAndProposalsPages';
import {
  ConsultationsPage,
  NotificationsPage,
  PrivateRoomPage,
  ProfilePrivacyHelpPage,
} from './ClientConsultationsAndAccountPages';
import { NoticeBanner } from './ClientUI';

interface ClientWorkspaceProps {
  user: AuthUser;
  cases: LegalCase[];
  casesError: string | null;
  sessionKeepSignedIn: boolean;
  onRefreshCases: () => Promise<void>;
  onLogout: () => void;
}

const EMPTY_STRUCTURED_SUMMARY: StructuredCaseSummary = {
  whatHappened: '',
  datesAndLocation: '',
  peopleOrOrgs: '',
  noticesAmountsRefs: '',
  stepsTaken: '',
  clientGoal: '',
  unknownsToCheck: 'Verify exact dates, notice/reference numbers, and any applicable deadlines with an advocate.',
  documentDerivedNotes: '',
};

function mergeStructuredSummary(
  existing: StructuredCaseSummary | undefined,
  userText: string,
  analyzedDocs: ClientDocumentItem[] = []
): StructuredCaseSummary {
  const prev = { ...EMPTY_STRUCTURED_SUMMARY, ...(existing || {}) };
  const clean = userText.trim();
  if (!clean && analyzedDocs.length === 0) return prev;

  const appendUnique = (cur: string, addition: string) => {
    if (!addition.trim()) return cur;
    if (!cur.trim()) return addition.trim();
    if (cur.includes(addition.trim())) return cur;
    return `${cur}\n${addition.trim()}`;
  };

  let whatHappened = prev.whatHappened;
  if (clean && !clean.startsWith('Analyze attached document')) {
    whatHappened = appendUnique(whatHappened, clean);
  }

  // Extract explicit dates/locations if mentioned
  const dateLocMatches = clean.match(
    /\b(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*(?:\s+\d{4})?|Delhi|New Delhi|Mumbai|Bengaluru|Bangalore|Chennai|Hyderabad|Kolkata|Pune|Jaipur|Lucknow|Chandigarh|Noida|Gurgaon|Gurugram)\b/gi
  );
  const datesAndLocation = dateLocMatches
    ? appendUnique(prev.datesAndLocation, Array.from(new Set(dateLocMatches)).join(', '))
    : prev.datesAndLocation;

  // Extract explicit amounts / notice or reference numbers if mentioned
  const amtRefMatches = clean.match(
    /(?:₹|INR|Rs\.?)\s*[\d,]+|\b(?:challan|FIR|notice|receipt|ref(?:erence)?)\s*(?:no\.?|number|#)?\s*[:#-]?\s*[A-Z0-9-]+/gi
  );
  const noticesAmountsRefs = amtRefMatches
    ? appendUnique(prev.noticesAmountsRefs, Array.from(new Set(amtRefMatches)).join(', '))
    : prev.noticesAmountsRefs;

  const docNotes =
    analyzedDocs.length > 0
      ? appendUnique(
          prev.documentDerivedNotes,
          analyzedDocs
            .map((d) => `${d.name}: ${(d.extractedText || '').slice(0, 180).trim() || 'No text extracted'}`)
            .join(' | ')
        )
      : prev.documentDerivedNotes;

  return {
    ...prev,
    whatHappened,
    datesAndLocation,
    noticesAmountsRefs,
    documentDerivedNotes: docNotes,
  };
}

const createEmptyDraft = (index = 1): ClientCaseDraft => ({
  id: `draft_${Date.now()}`,
  title: index === 1 ? 'Rental security deposit return' : `Private case draft #${index}`,
  category: 'Property & Tenancy',
  jurisdiction: 'New Delhi',
  incidentDate: '',
  urgency: 'STANDARD',
  summary: '',
  caseNotes: '',
  piiRedacted: true,
  recipientMode: 'SELECTED',
  selectedAdvocateIds: ['adv_dir_01'],
  transcript: [
    {
      id: `tr_${Date.now()}`,
      speaker: 'NYAYA Assistant',
      text: 'Hello! Tell me what happened in your own words. You can upload a notice, challan, receipt, or agreement whenever you’re ready. Your draft stays private until you choose to share it.',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      mode: 'text',
    },
  ],
  updatedAt: 'Just now',
});

export const ClientWorkspace: React.FC<ClientWorkspaceProps> = ({
  user,
  cases,
  casesError,
  sessionKeepSignedIn,
  onRefreshCases,
  onLogout,
}) => {
  const [activePage, setActivePage] = useState<ClientPageId>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [selectedAdvocateId, setSelectedAdvocateId] = useState<string>(DEMO_DIRECTORY_ADVOCATES[0].id);
  const [roomCaseId, setRoomCaseId] = useState<string | null>(null);

  // Drafts & Documents (Private by default)
  const [drafts, setDrafts] = useState<ClientCaseDraft[]>(() => [createEmptyDraft(1)]);
  const [activeDraftId, setActiveDraftId] = useState<string>(() => '');
  const [documents, setDocuments] = useState<ClientDocumentItem[]>([]);
  const [directoryAdvocates, setDirectoryAdvocates] = useState<DirectoryAdvocate[]>(DEMO_DIRECTORY_ADVOCATES);
  const [shortlistedQuoteIds, setShortlistedQuoteIds] = useState<string[]>([]);
  const [consultations, setConsultations] = useState<ConsultationItem[]>([]);
  const [notifications, setNotifications] = useState<ClientNotification[]>([]);
  const [notifPrefs, setNotifPrefs] = useState({
    proposals: true,
    consultations: true,
    documents: true,
  });

  // Conversation / Voice State
  const [mode, setMode] = useState<InteractionMode>('text');
  const [isConversationSessionOpen, setIsConversationSessionOpen] = useState(false);
  const [micStatus, setMicStatus] = useState<MicStatus>('Ready');
  const [micError, setMicError] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [readAloud, setReadAloud] = useState(true);
  const [transcriptionPaused, setTranscriptionPaused] = useState(false);
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [pendingVoiceText, setPendingVoiceText] = useState('');
  const [speechLang, setSpeechLang] = useState<SpeechLang>('en-IN');
  const [handsFreeMode, setHandsFreeMode] = useState(false);
  const [silenceTimeoutMs, setSilenceTimeoutMs] = useState(4000);
  const [streamingAssistantText, setStreamingAssistantText] = useState('');
  const [ephemeralPausedReply, setEphemeralPausedReply] = useState<{
    prompt: string;
    reply: string;
    timestamp: string;
  } | null>(null);
  const [providerInfo, setProviderInfo] = useState<{
    provider: string;
    isFallback: boolean;
    fallbackReason?: string;
  } | null>(null);
  const [draftSaveStatus, setDraftSaveStatus] = useState<DraftSaveStatus>('idle');
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [useAttachedDocs, setUseAttachedDocs] = useState(false);
  const [selectedDocIdsForAi, setSelectedDocIdsForAi] = useState<string[]>([]);

  // Share Review State
  const [isSharing, setIsSharing] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ tone: 'success' | 'info' | 'error'; text: string } | null>(null);

  const uploadedFileCacheRef = useRef<Map<string, File>>(new Map());
  const streamAbortRef = useRef<AbortController | null>(null);
  const sentenceBufferRef = useRef('');
  const skipRevealRef = useRef(false);
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleSendMessageRef = useRef<(text: string, opts?: { isRetry?: boolean }) => Promise<void>>(
    async () => {}
  );
  const stopListeningRef = useRef<(opts?: { commit?: boolean; autoSend?: boolean }) => void>(
    () => {}
  );

  const {
    isSpeaking,
    speechEnergy,
    speechOutputAvailable,
    speak: speakWithHook,
    enqueueSentence,
    stop: stopTts,
  } = useSpeechSynthesis({
    onSpeakStart: () => {
      stopListeningRef.current({ commit: false });
      setMicStatus('Speaking');
    },
    onSpeakEnd: () => {
      setMicStatus((cur) => (cur === 'Speaking' ? 'Ready' : cur));
    },
  });

  const {
    isListening: isSpeechListening,
    isPaused: isSpeechPaused,
    transcript: liveFinalTranscript,
    interimTranscript,
    isSupported: speechInputSupported,
    audioLevel,
    isUncertain: isTranscriptUncertain,
    startListening,
    pauseListening,
    resumeListening,
    stopListening,
    commitSpeech,
    clearError: clearSpeechError,
  } = useSpeechRecognition({
    lang: speechLang,
    handsFreeMode,
    silenceTimeoutMs,
    onResult: (spokenText) => {
      setPendingVoiceText('');
      setMicStatus('Thinking');
      handleSendMessageRef.current(spokenText);
    },
    onTranscriptReady: (capturedText) => {
      setPendingVoiceText((prev) => (prev ? `${prev} ${capturedText}`.trim() : capturedText));
      setMicStatus('Transcript ready');
    },
    onError: (msg, code) => {
      setMicError(msg);
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        setMicStatus('Permission needed');
      } else if (code === 'audio-capture' || code === 'unsupported') {
        setMicStatus('Microphone unavailable');
      } else {
        setMicStatus('Error');
      }
    },
  });

  useEffect(() => {
    stopListeningRef.current = stopListening;
  }, [stopListening]);

  const activeDraft = drafts.find((d) => d.id === activeDraftId) || drafts[0];
  const activeDraftRef = useRef(activeDraft);
  activeDraftRef.current = activeDraft;

  useEffect(() => {
    if (!activeDraftId && drafts[0]) {
      setActiveDraftId(drafts[0].id);
    }
  }, [activeDraftId, drafts]);

  // Load server-scoped drafts, documents, public advocate directory, consultations, and notifications
  useEffect(() => {
    let active = true;
    async function loadClientWorkspaceData() {
      try {
        const [draftsRes, advRes, docRes, conRes, notifRes] = await Promise.all([
          fetch('/api/client/drafts'),
          fetch('/api/advocates'),
          fetch('/api/documents'),
          fetch('/api/consultations'),
          fetch('/api/notifications'),
        ]);
        if (!active) return;

        if (draftsRes.ok) {
          const draftsData = await draftsRes.json();
          if (draftsData.success && Array.isArray(draftsData.drafts) && draftsData.drafts.length > 0) {
            setDrafts(draftsData.drafts);
            setActiveDraftId(draftsData.drafts[0].id);
            setDraftSaveStatus('saved');
          }
        }

        if (advRes.ok) {
          const advData = await advRes.json();
          if (advData.success && Array.isArray(advData.advocates) && advData.advocates.length > 0) {
            const mapped: DirectoryAdvocate[] = advData.advocates.map((a: any) => ({
              ...a,
              portraitInitials: String(a.name || 'AD')
                .replace(/^Adv\.\s*/i, '')
                .split(' ')
                .slice(0, 2)
                .map((w: string) => w[0])
                .join('')
                .toUpperCase(),
              portraitBg: '#2C3E2D',
            }));
            setDirectoryAdvocates(mapped);
          }
        }

        if (docRes.ok) {
          const docData = await docRes.json();
          if (docData.success && Array.isArray(docData.documents)) {
            setDocuments(
              docData.documents.map((d: any) => ({
                id: d.id,
                caseId: d.caseId || null,
                caseTitle: d.caseTitle || 'Private draft',
                name: d.name,
                fileType: d.name.split('.').pop() || 'txt',
                sizeBytes: d.size || 0,
                uploadedAt: d.createdAt ? new Date(d.createdAt).toLocaleDateString() : 'Today',
                status: 'ready',
                sharingStatus: d.isShared ? 'SHARED' : 'PRIVATE',
                extractedText: d.extractedText || '',
                includedInShare: true,
              }))
            );
          }
        }

        if (conRes.ok) {
          const conData = await conRes.json();
          if (conData.success && Array.isArray(conData.consultations) && conData.consultations.length > 0) {
            setConsultations(
              conData.consultations.map((c: any) => ({
                ...c,
                advocateEnrollment: 'Verified',
                advocateVerified: true,
                preparationStatus: 'Ready',
                roomStatus: c.status === 'CONFIRMED' ? 'Open' : 'Available 15m before',
                sharedDocumentNames: [],
              }))
            );
          }
        }

        if (notifRes.ok) {
          const notifData = await notifRes.json();
          if (notifData.success && Array.isArray(notifData.notifications) && notifData.notifications.length > 0) {
            setNotifications(
              notifData.notifications.map((n: any) => ({
                id: n.id,
                category: n.category,
                title: n.title,
                detail: n.detail,
                timestamp: n.created_at ? new Date(n.created_at).toLocaleString() : 'Today',
                read: Boolean(n.read),
              }))
            );
          }
        }
      } catch {}
    }
    loadClientWorkspaceData();
    return () => {
      active = false;
    };
  }, []);

  // Keep shared documents synced when backend cases load
  useEffect(() => {
    const serverDocs: ClientDocumentItem[] = [];
    for (const c of cases) {
      for (const d of c.documents || []) {
        serverDocs.push({
          id: d.id,
          caseId: c.id,
          caseTitle: c.title,
          name: d.name,
          fileType: d.name.split('.').pop() || 'txt',
          sizeBytes: d.size || 0,
          uploadedAt: new Date(c.createdAt).toLocaleDateString(),
          status: 'ready',
          sharingStatus: 'SHARED',
          extractedText: d.text || d.previewSnippet || '',
          includedInShare: true,
        });
      }
    }
    if (serverDocs.length > 0) {
      setDocuments((prev) => {
        const privateOnes = prev.filter((p) => p.sharingStatus === 'PRIVATE');
        const map = new Map<string, ClientDocumentItem>();
        [...privateOnes, ...serverDocs].forEach((item) => map.set(item.id, item));
        return Array.from(map.values());
      });
    }
  }, [cases]);

  const saveDraftToServer = async (draftToSave: ClientCaseDraft) => {
    setDraftSaveStatus('saving');
    try {
      const res = await fetch(`/api/client/drafts/${encodeURIComponent(draftToSave.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: draftToSave.title,
          category: draftToSave.category,
          jurisdiction: draftToSave.jurisdiction,
          incidentDate: draftToSave.incidentDate,
          urgency: draftToSave.urgency,
          summary: draftToSave.summary,
          caseNotes: draftToSave.caseNotes,
          piiRedacted: draftToSave.piiRedacted,
          recipientMode: draftToSave.recipientMode,
          selectedAdvocateIds: draftToSave.selectedAdvocateIds,
          transcript: draftToSave.transcript,
          structuredSummary: draftToSave.structuredSummary || EMPTY_STRUCTURED_SUMMARY,
        }),
      });
      if (!res.ok) {
        setDraftSaveStatus('error');
        return;
      }
      setDraftSaveStatus('saved');
    } catch {
      setDraftSaveStatus('error');
    }
  };

  const scheduleDraftAutosave = (draftToSave: ClientCaseDraft) => {
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
    }
    setDraftSaveStatus('saving');
    autosaveTimerRef.current = setTimeout(() => {
      saveDraftToServer(draftToSave);
    }, 650);
  };

  useEffect(() => {
    return () => {
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
      streamAbortRef.current?.abort();
    };
  }, []);

  const stopVoiceAndSpeech = () => {
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    stopListening({ commit: false });
    stopTts();
    setIsAiLoading(false);
    setStreamingAssistantText('');
    setMicStatus((cur) =>
      cur === 'Microphone unavailable' || cur === 'Permission needed' ? cur : 'Ready'
    );
  };

  const speakText = (text: string) => {
    if (isMuted || !speechOutputAvailable) return;
    stopListening({ commit: false });
    speakWithHook(text, { lang: speechLang });
  };

  const updateActiveDraft = (patch: Partial<ClientCaseDraft>) => {
    const base = activeDraftRef.current;
    if (!base) return;
    const nextDraftSnapshot: ClientCaseDraft = { ...base, ...patch, updatedAt: 'Just now' };
    activeDraftRef.current = nextDraftSnapshot;
    setDrafts((prev) =>
      prev.map((d) => (d.id === base.id ? nextDraftSnapshot : d))
    );
    scheduleDraftAutosave(nextDraftSnapshot);
  };

  const extractCompleteSentences = (buffer: string): { sentences: string[]; remainder: string } => {
    const sentences: string[] = [];
    let remaining = buffer;
    const boundaryRegex = /^([\s\S]*?[.!?।])(?:\s+|$)/;
    let match = boundaryRegex.exec(remaining);
    while (match) {
      const sentence = match[1].trim();
      if (sentence) sentences.push(sentence);
      remaining = remaining.slice(match[0].length);
      match = boundaryRegex.exec(remaining);
    }
    return { sentences, remainder: remaining };
  };

  const handleStopGenerating = () => {
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    stopTts();
    setIsAiLoading(false);
    setMicStatus((cur) => (cur === 'Thinking' || cur === 'Speaking' ? 'Ready' : cur));
  };

  const handleSkipReveal = () => {
    skipRevealRef.current = true;
  };

  const handleSendMessage = async (
    text: string,
    options?: { isRetry?: boolean; analyzeDocs?: boolean }
  ) => {
    const cleanText = text.trim();
    const caseDocs = documents.filter((d) => d.caseId === activeDraft.id || d.caseId === null);
    const activeSelectedDocs =
      selectedDocIdsForAi.length > 0
        ? caseDocs.filter((d) => selectedDocIdsForAi.includes(d.id))
        : caseDocs;

    const lowerMsg = cleanText.toLowerCase();
    const mentionsAttachedFile = caseDocs.some(
      (d) => d.name && lowerMsg.includes(d.name.toLowerCase())
    );
    const explicitDocRequest =
      Boolean(options?.analyzeDocs) ||
      useAttachedDocs ||
      mentionsAttachedFile ||
      /\b(attached|uploaded|this document|this file|the document|the file|summarize|summarise|summary|review the|analyze the|analyse the|read the|extract from|what does it say)\b/i.test(
        lowerMsg
      );

    if (!cleanText && !(explicitDocRequest && activeSelectedDocs.length > 0)) return;
    if (isAiLoading && !options?.isRetry) return;

    stopListening({ commit: false });
    stopTts();
    streamAbortRef.current?.abort();
    sentenceBufferRef.current = '';
    skipRevealRef.current = false;

    const displayUserText =
      cleanText ||
      `Analyze attached document${activeSelectedDocs.length > 1 ? 's' : ''}: ${activeSelectedDocs
        .map((d) => d.name)
        .join(', ')}`;

    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const clientEntry = {
      id: `tr_${Date.now()}_c`,
      speaker: 'Client' as const,
      text: displayUserText,
      timestamp: nowTime,
      mode,
    };

    const baseTranscript = activeDraft.transcript;
    const nextTranscript =
      options?.isRetry || transcriptionPaused ? baseTranscript : [...baseTranscript, clientEntry];

    if (!options?.isRetry && !transcriptionPaused) {
      const updatedNotes = activeDraft.caseNotes
        ? `${activeDraft.caseNotes}\n• ${displayUserText}`
        : `• ${displayUserText}`;
      const updatedStructured = mergeStructuredSummary(
        activeDraft.structuredSummary,
        cleanText,
        explicitDocRequest ? activeSelectedDocs : []
      );

      updateActiveDraft({
        transcript: nextTranscript,
        caseNotes: updatedNotes,
        summary: updatedNotes,
        structuredSummary: updatedStructured,
      });
    }

    setChatError(null);
    setLastFailedPrompt(null);
    setStreamingAssistantText('');
    setEphemeralPausedReply(null);
    setIsAiLoading(true);
    if (mode === 'voice') setMicStatus('Thinking');

    const controller = new AbortController();
    streamAbortRef.current = controller;

    let fullReply = '';
    const shouldSpeak = (mode === 'voice' || (mode === 'write-listen' && readAloud)) && !isMuted;

    try {
      const priorTurns = options?.isRetry
        ? baseTranscript.slice(0, -1)
        : baseTranscript;

      const historyForApi = priorTurns
        .filter(
          (t) =>
            !(
              t.speaker === 'NYAYA Assistant' &&
              t.text.includes('Your draft stays private until you choose to share it.')
            )
        )
        .map((t) => ({
          role: t.speaker === 'Client' ? 'user' : 'assistant',
          content: t.text,
        }));

      const docsToSend = explicitDocRequest
        ? activeSelectedDocs.map((d) => ({ name: d.name, extractedText: d.extractedText }))
        : [];

      const res = await fetch('/api/chat/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          message: cleanText,
          history: historyForApi,
          documents: docsToSend,
          useDocuments: Boolean(useAttachedDocs || options?.analyzeDocs),
          caseSummary: activeDraft.structuredSummary || undefined,
          attachedDocNames: caseDocs.map((d) => d.name),
        }),
      });

      if (!res.ok || !res.body) {
        let serverMsg = 'Could not reach the assistant right now.';
        try {
          const errJson = await res.json();
          if (errJson?.error?.message) serverMsg = errJson.error.message;
        } catch {}
        throw new Error(serverMsg);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let sseBuffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        sseBuffer += decoder.decode(value, { stream: true });

        let sepIndex = sseBuffer.indexOf('\n\n');
        while (sepIndex !== -1) {
          const rawEvent = sseBuffer.slice(0, sepIndex);
          sseBuffer = sseBuffer.slice(sepIndex + 2);

          let eventName = 'message';
          const dataLines: string[] = [];
          for (const line of rawEvent.split('\n')) {
            if (line.startsWith('event:')) {
              eventName = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataLines.push(line.slice(5).trim());
            }
          }

          if (dataLines.length > 0) {
            const payload = JSON.parse(dataLines.join('\n'));
            if (eventName === 'meta') {
              setProviderInfo({
                provider: payload.provider || 'nyaya-local-guide',
                isFallback: Boolean(payload.isFallback),
                fallbackReason: payload.fallbackReason,
              });
            } else if (eventName === 'chunk' && typeof payload.text === 'string') {
              fullReply += payload.text;
              setStreamingAssistantText(fullReply);

              if (shouldSpeak) {
                sentenceBufferRef.current += payload.text;
                const { sentences, remainder } = extractCompleteSentences(sentenceBufferRef.current);
                sentenceBufferRef.current = remainder;
                for (const s of sentences) {
                  enqueueSentence(s, { lang: speechLang });
                }
              }
            } else if (eventName === 'error') {
              throw new Error(payload.message || 'Assistant stream failed.');
            }
          }

          sepIndex = sseBuffer.indexOf('\n\n');
        }
      }

      if (shouldSpeak && sentenceBufferRef.current.trim()) {
        enqueueSentence(sentenceBufferRef.current.trim(), { lang: speechLang });
        sentenceBufferRef.current = '';
      }

      const finalReply =
        fullReply.trim() ||
        'Thank you for sharing that. If you have dates, amounts, or a notice/agreement to upload, you can add them whenever you are ready.';

      if (transcriptionPaused) {
        setEphemeralPausedReply({
          prompt: cleanText,
          reply: finalReply,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        });
      } else {
        const assistantEntry = {
          id: `tr_${Date.now()}_a`,
          speaker: 'NYAYA Assistant' as const,
          text: finalReply,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          mode,
        };
        updateActiveDraft({
          transcript: [...nextTranscript, assistantEntry],
        });
      }
      setStreamingAssistantText('');
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        const partial = fullReply.trim();
        if (partial && !transcriptionPaused) {
          updateActiveDraft({
            transcript: [
              ...nextTranscript,
              {
                id: `tr_${Date.now()}_a`,
                speaker: 'NYAYA Assistant' as const,
                text: `${partial}\n\n_(Stopped)_`,
                timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                mode,
              },
            ],
          });
        }
        setStreamingAssistantText('');
      } else {
        const errMsg =
          err?.message ||
          'Could not reach the assistant right now. Your transcript and notes remain saved.';
        setChatError(errMsg);
        setLastFailedPrompt(cleanText);
        setStreamingAssistantText('');
      }
    } finally {
      if (streamAbortRef.current === controller) {
        streamAbortRef.current = null;
      }
      setIsAiLoading(false);
      setMicStatus((cur) => (cur === 'Thinking' ? 'Ready' : cur));
    }
  };

  useEffect(() => {
    handleSendMessageRef.current = handleSendMessage;
  });

  const handleUploadFiles = async (files: FileList | File[]) => {
    const fileArr = Array.from(files);
    if (fileArr.length === 0) return;

    for (const file of fileArr) {
      const tempId = `doc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      uploadedFileCacheRef.current.set(tempId, file);
      const draftTitle = activeDraft.title || 'Private draft';
      const pendingDoc: ClientDocumentItem = {
        id: tempId,
        caseId: activeDraft.id,
        caseTitle: draftTitle,
        name: file.name,
        fileType: file.name.split('.').pop() || 'file',
        sizeBytes: file.size,
        uploadedAt: new Date().toLocaleDateString(),
        status: 'uploading',
        sharingStatus: 'PRIVATE',
        extractedText: '',
        includedInShare: true,
      };
      setDocuments((prev) => [pendingDoc, ...prev]);

      try {
        const formData = new FormData();
        formData.append('files', file);
        const res = await fetch('/api/upload', { method: 'POST', body: formData });
        const data = await res.json();
        if (!res.ok || !data.success || !data.documents?.[0]) {
          throw new Error(data.error?.message || 'Upload or text extraction failed.');
        }
        const uploaded = data.documents[0];
        setDocuments((prev) =>
          prev.map((d) =>
            d.id === tempId
              ? {
                  ...d,
                  id: uploaded.id || tempId,
                  status: 'ready',
                  extractedText: uploaded.extractedText || '',
                  aiSummary: `Saved to My documents · ${draftTitle}. Review the extracted text before sharing.`,
                }
              : d
          )
        );
        setNotifications((prev) => [
          {
            id: `notif_${Date.now()}`,
            category: 'document',
            title: `Saved “${file.name}” to My documents`,
            detail: `Text extracted privately under ${draftTitle}. Nothing has been shared with advocates.`,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            read: false,
            targetPage: 'documents',
          },
          ...prev,
        ]);
      } catch (err: any) {
        setDocuments((prev) =>
          prev.map((d) =>
            d.id === tempId
              ? {
                  ...d,
                  status: 'error',
                  errorMessage: err?.message || 'Unable to process this file.',
                }
              : d
          )
        );
      }
    }
  };

  const handleRetryUpload = (docId: string) => {
    const cachedFile = uploadedFileCacheRef.current.get(docId);
    if (!cachedFile) {
      setBanner({ tone: 'info', text: 'Select the file again via Add documents to retry upload.' });
      return;
    }
    setDocuments((prev) => prev.filter((d) => d.id !== docId));
    handleUploadFiles([cachedFile]);
  };

  const handleStartListening = async () => {
    setMicError(null);
    clearSpeechError();
    stopTts();
    if (!speechInputSupported) {
      setMicStatus('Microphone unavailable');
      setMicError('Voice recognition is not supported in this browser. Switch to Text chat or Write & listen.');
      return;
    }
    const ok = await startListening({ keepExisting: Boolean(pendingVoiceText) });
    if (ok) {
      setMicStatus('Listening');
    }
  };

  const handlePauseListening = () => {
    pauseListening();
    setMicStatus('Paused');
  };

  const handleResumeListening = async () => {
    setMicError(null);
    stopTts();
    const ok = await resumeListening();
    if (ok) {
      setMicStatus('Listening');
    }
  };

  const handleReviewVoiceTranscript = () => {
    commitSpeech(false);
  };

  const handleConfirmShare = async () => {
    setShareError(null);
    setIsSharing(true);
    try {
      const caseDocs = documents.filter(
        (d) => (d.caseId === activeDraft.id || d.caseId === null) && d.includedInShare !== false
      );
      const res = await fetch('/api/cases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: activeDraft.title.trim(),
          clientCity: activeDraft.jurisdiction.trim() || 'India',
          domain: activeDraft.category,
          narrative: (activeDraft.caseNotes || activeDraft.summary).trim(),
          urgency: activeDraft.urgency,
          incidentDate: activeDraft.incidentDate || undefined,
          piiRedacted: activeDraft.piiRedacted,
          visibility: activeDraft.recipientMode,
          targetAdvocateIds: activeDraft.selectedAdvocateIds,
          researchEligible: true,
          consentAccepted: true,
          documentIds: caseDocs.map((d) => d.id),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setShareError(data.error?.message || 'Unable to share case.');
        return;
      }

      // Mark included docs as shared and remove draft
      setDocuments((prev) =>
        prev.map((d) =>
          caseDocs.some((cd) => cd.id === d.id)
            ? { ...d, caseId: data.case.id, caseTitle: data.case.title, sharingStatus: 'SHARED' }
            : d
        )
      );
      const nextDraft = createEmptyDraft(drafts.length + 1);
      fetch(`/api/client/drafts/${encodeURIComponent(activeDraft.id)}`, {
        method: 'DELETE',
      }).catch(() => {});
      setDrafts((prev) => {
        const remaining = prev.filter((d) => d.id !== activeDraft.id);
        return remaining.length ? remaining : [nextDraft];
      });
      setActiveDraftId(nextDraft.id);
      await onRefreshCases();
      setBanner({
        tone: 'success',
        text: `Case "${data.case.title}" shared with your selected verified advocates. Proposals will appear under Proposals.`,
      });
      setActivePage('cases');
      setSelectedCaseId(data.case.id);
    } catch {
      setShareError('Network error while sharing case.');
    } finally {
      setIsSharing(false);
    }
  };

  const handleDeleteCase = async (caseId: string) => {
    const res = await fetch(`/api/cases/${caseId}`, { method: 'DELETE' });
    if (res.ok) {
      await onRefreshCases();
      setBanner({ tone: 'info', text: 'Case withdrawn and removed.' });
    }
  };

  const handleAcceptQuote = async (caseId: string, quoteId: string) => {
    const res = await fetch(`/api/quotes/${quoteId}/accept`, { method: 'POST' });
    const data = await res.json();
    if (res.ok && data.success) {
      await onRefreshCases();
      setRoomCaseId(caseId);
      setBanner({
        tone: 'success',
        text: 'Proposal accepted. Your private consultation room is now open.',
      });
      setActivePage('room');
    }
  };

  const handleRequestConsultation = async (advocate: DirectoryAdvocate) => {
    const targetCase = cases[0];
    const futureDate = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
    const chosenType = advocate.consultationTypes[0] === 'Phone' ? 'Phone' : 'Video';
    try {
      const res = await fetch('/api/consultations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          advocateId: advocate.id,
          caseId: targetCase?.id || undefined,
          caseTitle: targetCase?.title || activeDraft.title || 'Private consultation request',
          dateIso: futureDate,
          localTime: '11:00 IST',
          type: chosenType,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setBanner({
          tone: 'error',
          text: data?.error?.message || 'Unable to request consultation with this advocate.',
        });
        return;
      }
      const conRes = await fetch('/api/consultations');
      if (conRes.ok) {
        const conData = await conRes.json();
        if (conData.success && Array.isArray(conData.consultations)) {
          setConsultations(
            conData.consultations.map((c: any) => ({
              ...c,
              advocateEnrollment: 'Verified',
              advocateVerified: true,
              preparationStatus: 'Ready',
              roomStatus: c.status === 'CONFIRMED' ? 'Open' : 'Available 15m before',
              sharedDocumentNames: [],
            }))
          );
        }
      }
      setBanner({
        tone: 'info',
        text: `Consultation requested with ${advocate.name} for ${futureDate} (11:00 IST). Status is Scheduled until confirmed by the advocate.`,
      });
      setActivePage('consultations');
    } catch {
      setBanner({ tone: 'error', text: 'Network error while requesting consultation.' });
    }
  };

  const assignedCases = cases.filter((c) => c.status === 'COUNSEL_ASSIGNED' || c.status === 'COMPLETED');
  const activeRoomCase =
    assignedCases.find((c) => c.id === roomCaseId) || assignedCases[0] || null;
  const activeRoomQuote = activeRoomCase
    ? activeRoomCase.quotes.find((q) => q.id === activeRoomCase.acceptedQuoteId) || null
    : null;
  const unreadCount = notifications.filter((n) => !n.read).length;

  const navItems: Array<{ id: ClientPageId; label: string; icon: React.ReactNode; badge?: number }> = [
    { id: 'overview', label: 'Overview', icon: <Home className="w-4 h-4" /> },
    { id: 'conversation', label: 'AI conversation', icon: <MessageSquare className="w-4 h-4" /> },
    { id: 'cases', label: 'My cases', icon: <FolderOpen className="w-4 h-4" />, badge: cases.length + drafts.length },
    { id: 'documents', label: 'My documents', icon: <FileText className="w-4 h-4" />, badge: documents.length },
    { id: 'advocates', label: 'Find an advocate', icon: <Search className="w-4 h-4" /> },
    {
      id: 'proposals',
      label: 'Proposals',
      icon: <Briefcase className="w-4 h-4" />,
      badge: cases.reduce((acc, c) => acc + (c.quotes?.length || 0), 0),
    },
    { id: 'consultations', label: 'Consultations', icon: <Calendar className="w-4 h-4" /> },
  ];

  const navigateTo = (page: ClientPageId, caseId?: string) => {
    stopVoiceAndSpeech();
    if (page !== 'conversation') {
      setIsConversationSessionOpen(false);
    }
    if (caseId && page === 'case-detail') {
      setSelectedCaseId(caseId);
      setActivePage('cases');
    } else if (caseId && page === 'room') {
      setRoomCaseId(caseId);
      setActivePage('room');
    } else {
      if (page === 'cases') setSelectedCaseId(null);
      setActivePage(page);
    }
    setMobileNavOpen(false);
    setProfileMenuOpen(false);
  };

  const hideChromeForConversation = activePage === 'conversation' && isConversationSessionOpen;

  return (
    <div className="min-h-screen w-full bg-[#F7F7F3] text-[#111512] flex flex-col lg:flex-row font-sans">
      {/* Desktop Sidebar (hidden during full-screen AI conversation session) */}
      {!hideChromeForConversation && (
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-stone-200 z-30">
        <div className="px-5 py-5 border-b border-stone-200 flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#C5F154] text-[#111512] font-display font-bold flex items-center justify-center text-sm">
            N
          </div>
          <div>
            <div className="font-display font-bold text-base tracking-tight text-[#111512]">NYAYA</div>
            <div className="text-[11px] text-[#596058]">Citizen Client</div>
          </div>
        </div>

        <div className="p-4">
          <button
            type="button"
            onClick={() => navigateTo('conversation')}
            className="w-full py-2.5 px-3.5 rounded-xl bg-[#C5F154] text-[#111512] font-bold text-xs hover:bg-[#d2f772] transition inline-flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>Start / continue case</span>
          </button>
        </div>

        <nav aria-label="Client navigation" className="flex-1 px-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const isActive =
              activePage === item.id ||
              (item.id === 'conversation' && activePage === 'share-review') ||
              (item.id === 'advocates' && activePage === 'advocate-profile');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`w-full px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between transition focus-visible:outline-2 focus-visible:outline-[#111512] ${
                  isActive ? 'bg-[#111512] text-white' : 'text-[#434A45] hover:bg-[#F7F7F3] hover:text-[#111512]'
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  {item.icon}
                  <span>{item.label}</span>
                </span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] ${
