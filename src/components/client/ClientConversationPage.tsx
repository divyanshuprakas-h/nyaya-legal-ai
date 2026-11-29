import React, { useState, useRef, useEffect } from 'react';
import {
  Mic,
  MicOff,
  Pause,
  Play,
  Volume2,
  VolumeX,
  MessageSquare,
  Paperclip,
  Send,
  FileText,
  Trash2,
  Edit3,
  Check,
  X,
  RotateCcw,
  Eye,
  Lock,
  ArrowRight,
  Square,
  Headphones,
  ArrowLeft,
  SlidersHorizontal,
} from 'lucide-react';
import {
  ClientCaseDraft,
  ClientDocumentItem,
  CLIENT_CATEGORIES,
  DraftSaveStatus,
  InteractionMode,
  MicStatus,
  SpeechLang,
} from './clientTypes';
import { formatBytes, NoticeBanner, PrivacyBadge } from './ClientUI';

interface ClientConversationPageProps {
  draft: ClientCaseDraft;
  documents: ClientDocumentItem[];
  mode: InteractionMode;
  isSessionOpen: boolean;
  micStatus: MicStatus;
  micError?: string | null;
  chatError?: string | null;
  isMuted: boolean;
  readAloud: boolean;
  speechOutputAvailable: boolean;
  speechInputSupported: boolean;
  transcriptionPaused: boolean;
  isAiLoading: boolean;
  isSpeaking: boolean;
  isListening: boolean;
  isPaused: boolean;
  audioLevel: number;
  speechEnergy: number;
  liveTranscript: string;
  interimTranscript: string;
  isTranscriptUncertain?: boolean;
  pendingVoiceText: string;
  speechLang: SpeechLang;
  handsFreeMode: boolean;
  silenceTimeoutMs: number;
  streamingAssistantText: string;
  ephemeralPausedReply: { prompt: string; reply: string; timestamp: string } | null;
  providerInfo: { provider: string; isFallback: boolean; fallbackReason?: string } | null;
  draftSaveStatus: DraftSaveStatus;
  canRetryLastMessage: boolean;
  useAttachedDocs: boolean;
  selectedDocIdsForAi: string[];
  onToggleUseAttachedDocs: () => void;
  onToggleDocForAi: (docId: string) => void;
  onAnalyzeSelectedDocs: () => void;
  onServerTranscribe?: (audioBlob: Blob) => Promise<void>;
  onChangePendingVoiceText: (text: string) => void;
  onSendPendingVoiceText: () => void;
  onDiscardPendingVoiceText: () => void;
  onContinueSpeakingPendingVoice: () => void;
  onReviewVoiceTranscript: () => void;
  onChangeSpeechLang: (lang: SpeechLang) => void;
  onToggleHandsFreeMode: () => void;
  onChangeSilenceTimeout: (ms: number) => void;
  onStopGenerating: () => void;
  onSkipReveal: () => void;
  onRetryLastMessage: () => void;
  onRetryDraftSave: () => void;
  onOpenModeSession: (mode: InteractionMode) => void;
  onCloseModeSession: () => void;
  onSwitchModeInSession: (mode: InteractionMode) => void;
  onStartListening: () => void;
  onPauseListening: () => void;
  onResumeListening: () => void;
  onEndVoice: () => void;
  onToggleMute: () => void;
  onToggleReadAloud: () => void;
  onReplayLastResponse: () => void;
  onStopSpeaking: () => void;
  onToggleTranscriptionPaused: () => void;
  onSendMessage: (text: string) => void;
  onUploadFiles: (files: FileList | File[]) => void;
  onRetryUpload: (docId: string) => void;
  onRemoveDocument: (docId: string) => void;
  onUpdateDraft: (patch: Partial<ClientCaseDraft>) => void;
  onEditTranscriptEntry: (entryId: string, newText: string) => void;
  onRemoveTranscriptEntry: (entryId: string) => void;
  onProceedToReviewShare: () => void;
}

const MODE_CARDS: Array<{
  id: InteractionMode;
  title: string;
  description: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'voice',
    title: 'Voice conversation',
    description: 'Speak naturally and hear NYAYA respond.',
    icon: <Mic className="w-5 h-5" aria-hidden="true" />,
  },
  {
    id: 'write-listen',
    title: 'Write & listen',
    description: 'Type or dictate, then listen to the response.',
    icon: <Headphones className="w-5 h-5" aria-hidden="true" />,
  },
  {
    id: 'text',
    title: 'Text chat',
    description: 'Write and read messages at your own pace.',
    icon: <MessageSquare className="w-5 h-5" aria-hidden="true" />,
  },
];

export const ClientConversationPage: React.FC<ClientConversationPageProps> = ({
  draft,
  documents,
  mode,
  isSessionOpen,
  micStatus,
  micError,
  chatError,
  isMuted,
  readAloud,
  speechOutputAvailable,
  speechInputSupported,
  transcriptionPaused,
  isAiLoading,
  isSpeaking,
  isListening,
  isPaused,
  audioLevel,
  speechEnergy,
  liveTranscript,
  interimTranscript,
  isTranscriptUncertain,
  pendingVoiceText,
  speechLang,
  handsFreeMode,
  silenceTimeoutMs,
  streamingAssistantText,
  ephemeralPausedReply,
  providerInfo,
  draftSaveStatus,
  canRetryLastMessage,
  useAttachedDocs,
  selectedDocIdsForAi,
  onToggleUseAttachedDocs,
  onToggleDocForAi,
  onAnalyzeSelectedDocs,
  onServerTranscribe,
  onChangePendingVoiceText,
  onSendPendingVoiceText,
  onDiscardPendingVoiceText,
  onContinueSpeakingPendingVoice,
  onReviewVoiceTranscript,
  onChangeSpeechLang,
  onToggleHandsFreeMode,
  onChangeSilenceTimeout,
  onStopGenerating,
  onSkipReveal,
  onRetryLastMessage,
  onRetryDraftSave,
  onOpenModeSession,
  onCloseModeSession,
  onSwitchModeInSession,
  onStartListening,
  onPauseListening,
  onResumeListening,
  onEndVoice,
  onToggleMute,
  onToggleReadAloud,
  onReplayLastResponse,
  onStopSpeaking,
  onToggleTranscriptionPaused,
  onSendMessage,
  onUploadFiles,
  onRetryUpload,
  onRemoveDocument,
  onUpdateDraft,
  onEditTranscriptEntry,
  onRemoveTranscriptEntry,
  onProceedToReviewShare,
}) => {
  const [composerText, setComposerText] = useState('');
  const [continuedWithoutDocs, setContinuedWithoutDocs] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'transcript' | 'notes' | 'documents' | null>(null);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [editingEntryText, setEditingEntryText] = useState('');
  const [previewDoc, setPreviewDoc] = useState<ClientDocumentItem | null>(null);
  const [showClosingWrapUp, setShowClosingWrapUp] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const isNearBottomRef = useRef(true);

  const caseDocs = documents.filter((d) => d.caseId === draft.id || d.caseId === null);
  const latestEntry = draft.transcript[draft.transcript.length - 1] || null;
  const lastAssistantEntry = [...draft.transcript].reverse().find((t) => t.speaker === 'NYAYA Assistant');

  const effectiveVoiceStatus: MicStatus = isAiLoading
    ? 'Thinking'
    : isSpeaking
      ? 'Speaking'
      : isListening
        ? 'Listening'
        : isPaused
          ? 'Paused'
          : micStatus;

  // In Write & listen mode, move completed dictation into the composer so the user can edit & send
  useEffect(() => {
    if (isSessionOpen && mode === 'write-listen' && pendingVoiceText) {
      setComposerText((prev) => (prev ? `${prev} ${pendingVoiceText}`.trim() : pendingVoiceText));
      onDiscardPendingVoiceText();
      composerRef.current?.focus();
    }
  }, [isSessionOpen, mode, pendingVoiceText, onDiscardPendingVoiceText]);

  const handleMessagesScroll = () => {
    const el = messagesContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    isNearBottomRef.current = distanceFromBottom < 120;
  };

  // Smart auto-scroll messages in Write & listen / Text chat only when near bottom
  useEffect(() => {
    if (isSessionOpen && (mode === 'text' || mode === 'write-listen') && isNearBottomRef.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'auto' });
    }
  }, [isSessionOpen, mode, draft.transcript.length, streamingAssistantText, isAiLoading]);

  // Escape handling inside full-screen session
  useEffect(() => {
    if (!isSessionOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (previewDoc) {
        setPreviewDoc(null);
      } else if (drawerTab) {
        setDrawerTab(null);
      } else {
        onCloseModeSession();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isSessionOpen, previewDoc, drawerTab, onCloseModeSession]);

  const [serverRecording, setServerRecording] = useState(false);
  const [serverTranscribing, setServerTranscribing] = useState(false);
  const [serverTranscribeError, setServerTranscribeError] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {}
      }
      mediaRecorderRef.current?.stream?.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
    };
  }, []);

  const handleToggleServerRecording = async () => {
    setServerTranscribeError(null);
    if (serverRecording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setServerRecording(false);
      return;
    }
    if (!onServerTranscribe || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setServerTranscribeError('Audio recording is not supported in this browser. Please type your message.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      recordedChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recordedChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        recordedChunksRef.current = [];
        if (blob.size === 0) return;
        setServerTranscribing(true);
        try {
          await onServerTranscribe(blob);
        } catch (err: any) {
          setServerTranscribeError(err?.message || 'Server transcription is unavailable. Please type instead.');
        } finally {
          setServerTranscribing(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setServerRecording(true);
    } catch {
      setServerTranscribeError('Microphone permission was denied. Allow access or type your message.');
    }
  };

  const renderDocumentContextBar = () => {
    if (caseDocs.length === 0) return null;
    const selectedCount =
      selectedDocIdsForAi.length > 0
        ? caseDocs.filter((d) => selectedDocIdsForAi.includes(d.id)).length
        : caseDocs.length;

    return (
      <div className="shrink-0 border-t border-white/10 bg-[#0D100D] px-3 sm:px-6 py-2">
        <div className="max-w-3xl mx-auto flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              role="switch"
              aria-checked={useAttachedDocs}
              onClick={onToggleUseAttachedDocs}
              className={`px-2.5 py-1 rounded-lg border font-semibold transition inline-flex items-center gap-1.5 ${
                useAttachedDocs
                  ? 'bg-[#C5F154] text-[#111512] border-[#C5F154]'
                  : 'bg-white/5 text-[#C8CEC7] border-white/15 hover:bg-white/10'
              }`}
            >
              <FileText className="w-3 h-3" />
              <span>
                {useAttachedDocs
                  ? `Using attached documents (${selectedCount}/${caseDocs.length})`
                  : `Use attached documents: Off (${caseDocs.length} private)`}
              </span>
            </button>

            {!useAttachedDocs && (
              <span className="text-[#8E958D]">
                Attached files are not sent unless you turn this on or ask about a file by name.
              </span>
            )}
          </div>

          {useAttachedDocs && (
            <div className="flex flex-wrap items-center gap-1.5">
              {caseDocs.map((doc) => {
                const checked =
                  selectedDocIdsForAi.length === 0 || selectedDocIdsForAi.includes(doc.id);
                return (
                  <label
                    key={doc.id}
                    className={`px-2 py-1 rounded-md border text-[11px] inline-flex items-center gap-1.5 cursor-pointer ${
                      checked
                        ? 'bg-[#1A2118] border-[#C5F154]/50 text-white'
                        : 'bg-white/5 border-white/10 text-[#8E958D]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => onToggleDocForAi(doc.id)}
                      className="accent-[#C5F154]"
                    />
                    <span className="max-w-[140px] truncate">{doc.name}</span>
                  </label>
                );
              })}
              <button
                type="button"
                disabled={isAiLoading || selectedCount === 0}
                onClick={onAnalyzeSelectedDocs}
                className="px-2.5 py-1 rounded-md bg-white/10 border border-white/15 text-white font-semibold hover:bg-white/15 disabled:opacity-40"
              >
                Analyze selected
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  const handleComposerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = composerText.trim();
    if (!trimmed || isAiLoading) return;
    onSendMessage(trimmed);
    setComposerText('');
    composerRef.current?.focus();
  };

  const renderDocPreviewModal = () => {
    if (!previewDoc) return null;
    return (
      <div
        className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/75"
        role="dialog"
        aria-modal="true"
        aria-labelledby="doc-preview-title"
      >
        <div className="w-full max-w-2xl rounded-2xl bg-[#111412] border border-white/15 text-[#F5F5F2] shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
          <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <FileText className="w-4 h-4 text-[#C5F154] shrink-0" />
              <div className="min-w-0">
                <h3 id="doc-preview-title" className="font-display text-sm font-bold truncate">
                  {previewDoc.name}
                </h3>
                <p className="text-[11px] text-[#A7ADA6]">
                  Case: {previewDoc.caseTitle} · Private (not shared)
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPreviewDoc(null)}
              aria-label="Close document preview"
              className="p-1.5 rounded-lg text-[#A7ADA6] hover:text-white hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-[#C5F154]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="p-5 overflow-y-auto space-y-4">
            {previewDoc.aiSummary && (
              <div className="p-3.5 rounded-xl bg-[#161B15] border border-[#C5F154]/25">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#C5F154] mb-1">
                  Document note (Educational · Derived from {previewDoc.name})
                </div>
                <p className="text-xs text-[#E5E8E3] leading-relaxed">{previewDoc.aiSummary}</p>
              </div>
            )}
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#A7ADA6] mb-1.5">
                Extracted document text (Verbatim from {previewDoc.name})
              </div>
              <pre className="p-3.5 rounded-xl bg-[#090B09] border border-white/10 text-xs text-[#E5E8E3] whitespace-pre-wrap font-sans leading-relaxed">
                {previewDoc.extractedText || 'No extracted text available for this file.'}
              </pre>
            </div>
          </div>
        </div>
      </div>
    );
  };

  // ==========================================================
  // VIEW 1: CALM MODE-SELECTION PAGE (Inside normal workspace)
  // ==========================================================
  if (!isSessionOpen) {
    return (
      <div className="max-w-4xl mx-auto space-y-6">
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".pdf,.docx,.txt,.md"
          className="hidden"
          aria-label="Add documents to private case"
          onChange={(e) => {
            if (e.target.files?.length) {
              onUploadFiles(e.target.files);
              e.target.value = '';
            }
          }}
        />

        {/* Case header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <PrivacyBadge status="PRIVATE" />
              <span className="text-xs text-[#596058]">
                Active draft: <strong className="text-[#111512]">{draft.title || 'Private case draft'}</strong>
              </span>
              {draftSaveStatus === 'saving' && (
                <span className="text-[11px] text-[#596058]">· Saving...</span>
              )}
              {draftSaveStatus === 'saved' && (
                <span className="text-[11px] text-[#3B5611]">· Saved privately</span>
              )}
              {draftSaveStatus === 'error' && (
                <button
                  type="button"
                  onClick={onRetryDraftSave}
                  className="text-[11px] font-semibold text-red-700 underline"
                >
                  Couldn&apos;t save — Retry
                </button>
              )}
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111512]">
              How would you like to talk today?
            </h1>
            <p className="text-sm text-[#4F564F]">
              Choose a comfortable way to explain your situation. Drafts and uploaded files stay private until you review and confirm sharing.
            </p>
          </div>

          <button
            type="button"
            onClick={onProceedToReviewShare}
            className="px-4 py-2.5 rounded-xl bg-white border border-stone-300 text-xs font-semibold text-[#111512] hover:bg-stone-100 inline-flex items-center gap-1.5 self-start shrink-0"
          >
            <span>Review &amp; share case</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Optional Document Prompt or Compact Document Summary */}
        {caseDocs.length === 0 ? (
          <section className="rounded-2xl bg-white border border-stone-200 p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <h2 className="font-display text-base font-bold text-[#111512]">
                  Have a notice, agreement, email, or receipt?
                </h2>
                <p className="text-xs text-[#4F564F] leading-relaxed">
                  Adding a file (PDF, DOCX, TXT, or MD up to 25 MB) helps NYAYA reference exact dates and text. Uploaded files stay private in My documents and are not shared with advocates.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-4 py-2 rounded-xl bg-[#111512] text-white text-xs font-semibold hover:bg-[#232924] inline-flex items-center gap-1.5"
                >
                  <Paperclip className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Add documents</span>
                </button>
                <button
                  type="button"
                  onClick={() => setContinuedWithoutDocs(true)}
                  className={`px-3.5 py-2 rounded-xl border text-xs font-semibold transition ${
                    continuedWithoutDocs
                      ? 'bg-[#EAF4D3] border-[#C5DF88] text-[#24370A]'
                      : 'bg-[#F7F7F3] border-stone-300 text-[#111512] hover:bg-stone-200/60'
                  }`}
                >
                  {continuedWithoutDocs ? 'Continuing without documents' : 'Continue without documents'}
                </button>
              </div>
            </div>
          </section>
        ) : (
          <section className="rounded-2xl bg-white border border-stone-200 p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-sm font-bold text-[#111512]">
                  Attached to {draft.title || 'Private draft'} ({caseDocs.length})
                </h2>
                <p className="text-xs text-[#596058]">
                  Private in My documents — not shared with any advocate until you confirm.
                </p>
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-3.5 py-2 rounded-xl bg-[#ECECE5] border border-stone-300 text-xs font-semibold text-[#111512] hover:bg-stone-200/70 inline-flex items-center gap-1.5"
              >
                <Paperclip className="w-3.5 h-3.5" />
                <span>Add more documents</span>
              </button>
            </div>
            <ul className="divide-y divide-stone-200">
              {caseDocs.map((doc) => (
                <li key={doc.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <span className="font-semibold text-[#111512]">{doc.name}</span>
                    <span className="text-[#596058] ml-2">
                      {doc.fileType.toUpperCase()} · {formatBytes(doc.sizeBytes)} ·{' '}
                      {doc.status === 'ready'
                        ? 'Text extracted'
                        : doc.status === 'uploading'
                          ? 'Uploading...'
                          : doc.status === 'processing'
                            ? 'Extracting...'
                            : 'Failed'}
                    </span>
                    {doc.errorMessage && (
                      <span className="block text-red-700 mt-0.5">{doc.errorMessage}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {doc.status === 'error' && (
                      <button
                        type="button"
                        onClick={() => onRetryUpload(doc.id)}
                        className="px-2.5 py-1 rounded-lg bg-[#F7F7F3] border border-stone-300 font-semibold text-[#111512] inline-flex items-center gap-1"
                      >
                        <RotateCcw className="w-3 h-3" /> Retry
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onRemoveDocument(doc.id)}
                      aria-label={`Remove ${doc.name}`}
                      className="p-1 text-stone-500 hover:text-red-700"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Three Large Distinct Mode Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {MODE_CARDS.map((card) => {
            const isSelected = mode === card.id;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => onOpenModeSession(card.id)}
                className={`group text-left rounded-2xl border p-6 transition flex flex-col justify-between gap-6 focus-visible:outline-2 focus-visible:outline-[#111512] ${
                  isSelected
                    ? 'bg-white border-[#111512] shadow-sm'
                    : 'bg-white border-stone-200 hover:border-[#111512]'
                }`}
              >
                <div className="space-y-4">
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center border transition ${
                      isSelected
                        ? 'bg-[#C5F154] border-[#9EC936] text-[#111512]'
                        : 'bg-[#F7F7F3] border-stone-200 text-[#111512] group-hover:bg-[#C5F154] group-hover:border-[#9EC936]'
                    }`}
                  >
                    {card.icon}
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-bold text-[#111512]">{card.title}</h2>
                    <p className="mt-1.5 text-sm text-[#4F564F] leading-relaxed">{card.description}</p>
                  </div>
                </div>
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#111512]">
                  <span>Open {card.title.toLowerCase()}</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </div>
              </button>
            );
          })}
        </div>

        <NoticeBanner tone="info">
          NYAYA’s AI assistant provides educational information and helps organize your notes. It is not a lawyer and does not promise outcomes. Your current transcript ({draft.transcript.length} entries) stays intact if you switch modes.
        </NoticeBanner>
      </div>
    );
  }

  // ==========================================================
  // VIEW 2: IMMERSIVE FULL-SCREEN CONVERSATION SHELL (#070807)
  // ==========================================================
  return (
    <div
      className="fixed inset-0 z-50 bg-[#070807] text-[#F5F5F2] flex flex-col font-sans"
      role="region"
      aria-label="Full-screen AI conversation"
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".pdf,.docx,.txt,.md"
        className="hidden"
        aria-label="Attach documents to private case"
        onChange={(e) => {
          if (e.target.files?.length) {
            onUploadFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* Compact Top Bar */}
      <header className="shrink-0 border-b border-white/10 px-3 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2 bg-[#0B0D0B]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-[#C5F154] text-[#111512] font-display font-bold flex items-center justify-center text-xs shrink-0">
            N
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-display font-bold text-sm text-white truncate max-w-[160px] sm:max-w-[260px]">
                {draft.title || 'Private case draft'}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white/10 text-[#C5F154] border border-white/10 shrink-0">
                <Lock className="w-2.5 h-2.5" aria-hidden="true" />
                <span>Private draft</span>
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => setDrawerTab(drawerTab === 'transcript' ? null : 'transcript')}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition focus-visible:outline-2 focus-visible:outline-[#C5F154] ${
              drawerTab === 'transcript'
                ? 'bg-[#C5F154] text-[#111512] border-[#C5F154]'
                : 'bg-white/5 text-[#E5E8E3] border-white/10 hover:bg-white/10'
            }`}
          >
            Transcript ({draft.transcript.length})
          </button>
          <button
            type="button"
            onClick={() => setDrawerTab(drawerTab === 'notes' ? null : 'notes')}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition focus-visible:outline-2 focus-visible:outline-[#C5F154] ${
              drawerTab === 'notes'
                ? 'bg-[#C5F154] text-[#111512] border-[#C5F154]'
                : 'bg-white/5 text-[#E5E8E3] border-white/10 hover:bg-white/10'
            }`}
          >
            Case notes
          </button>
          <button
            type="button"
            onClick={() => setDrawerTab(drawerTab === 'documents' ? null : 'documents')}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition focus-visible:outline-2 focus-visible:outline-[#C5F154] ${
              drawerTab === 'documents'
                ? 'bg-[#C5F154] text-[#111512] border-[#C5F154]'
                : 'bg-white/5 text-[#E5E8E3] border-white/10 hover:bg-white/10'
            }`}
          >
            Documents ({caseDocs.length})
          </button>

          <button
            type="button"
            onClick={onCloseModeSession}
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white/5 text-[#E5E8E3] border border-white/10 hover:bg-white/10 inline-flex items-center gap-1 focus-visible:outline-2 focus-visible:outline-[#C5F154]"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Change mode</span>
          </button>

          <button
            type="button"
            onClick={() => setShowClosingWrapUp(true)}
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white/5 text-[#C5F154] border border-white/10 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-[#C5F154]"
          >
            Finish &amp; wrap up
          </button>

          <button
            type="button"
            onClick={onCloseModeSession}
            aria-label="Exit full-screen conversation and keep draft"
            className="p-1.5 rounded-lg bg-white/5 text-[#E5E8E3] border border-white/10 hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-[#C5F154]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Unobtrusive Privacy Strip, Draft Save Status, Provider & Discreet Review Handoff */}
      <div className="shrink-0 px-4 sm:px-6 py-2 border-b border-white/5 bg-[#070807] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#A7ADA6]">
        <div className="flex flex-wrap items-center gap-2.5">
          <span>
            Private working session — not shared with advocates. Educational information only, not legal advice.
          </span>
          {draftSaveStatus === 'saving' && (
            <span className="text-[#C5F154]">· Saving draft...</span>
          )}
          {draftSaveStatus === 'saved' && (
            <span className="text-[#A7ADA6]">· Saved just now</span>
          )}
          {draftSaveStatus === 'error' && (
            <button
              type="button"
              onClick={onRetryDraftSave}
              className="text-amber-300 font-semibold underline"
            >
              Couldn&apos;t save — Retry
            </button>
          )}
          {providerInfo && (
            <span
              className={`px-2 py-0.5 rounded-full border text-[10px] ${
                providerInfo.fallbackReason === 'provider_error'
                  ? 'bg-amber-950/60 border-amber-500/40 text-amber-200'
                  : 'bg-white/5 border-white/10 text-[#C8CEC7]'
              }`}
            >
              {providerInfo.provider === 'gemini'
                ? 'Gemini AI'
                : providerInfo.provider === 'openai'
                  ? 'OpenAI'
                  : providerInfo.fallbackReason === 'provider_error'
                    ? 'NYAYA Local Guide (fallback — configured AI provider unavailable)'
                    : 'NYAYA Local Guide (offline fallback — no AI key configured)'}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => {
            onCloseModeSession();
            onProceedToReviewShare();
          }}
          className="text-[#C5F154] font-semibold hover:underline inline-flex items-center gap-1"
        >
          <span>Review &amp; share case</span>
          <ArrowRight className="w-3 h-3" aria-hidden="true" />
        </button>
      </div>

      {transcriptionPaused && (
        <div className="shrink-0 px-4 sm:px-6 py-1.5 bg-amber-950/50 border-b border-amber-500/30 text-[11px] text-amber-200 flex items-center justify-between gap-2">
          <span>
            Transcription is paused — new messages are answered but not saved to your working draft.
          </span>
          <button
            type="button"
            onClick={onToggleTranscriptionPaused}
            className="font-semibold underline shrink-0"
          >
            Resume saving
          </button>
        </div>
      )}

      {/* Mode-Specific Main Stage */}
      <div className="flex-1 min-h-0 flex flex-col relative overflow-hidden">
        {chatError && (
          <div
            role="alert"
            className="mx-auto mt-3 max-w-2xl px-4 py-2 rounded-xl bg-red-950/80 border border-red-700/50 text-xs text-red-200 flex items-center justify-between gap-3"
          >
            <span>{chatError}</span>
            {canRetryLastMessage && (
              <button
                type="button"
                onClick={onRetryLastMessage}
                className="px-2.5 py-1 rounded-lg bg-red-900/70 border border-red-500/40 text-white font-semibold shrink-0 inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Retry</span>
              </button>
            )}
          </div>
        )}

        {/* A. VOICE CONVERSATION MODE */}
        {mode === 'voice' && (
          <div className="flex-1 flex flex-col items-center justify-between px-4 py-4 sm:py-6 overflow-y-auto pb-[max(1.5rem,env(safe-area-inset-bottom))]">
            {/* Voice settings bar: language, hands-free opt-in, pause threshold */}
            <div className="w-full max-w-2xl flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[#A7ADA6] font-medium">Voice conversation</span>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 text-[11px] text-[#C8CEC7]">
                  <span>Language</span>
                  <select
                    aria-label="Speech recognition language"
                    value={speechLang}
                    onChange={(e) => onChangeSpeechLang(e.target.value as SpeechLang)}
                    className="px-2 py-1 rounded-lg bg-[#141814] border border-white/15 text-xs text-white focus:outline-none focus:border-[#C5F154]"
                  >
                    <option value="en-IN">English (India)</option>
                    <option value="hi-IN">Hindi (India)</option>
                  </select>
                </label>

                <label className="inline-flex items-center gap-1.5 text-[11px] text-[#C8CEC7]">
                  <span>Pause</span>
                  <select
                    aria-label="Pause timeout before finishing speech"
                    value={silenceTimeoutMs}
                    onChange={(e) => onChangeSilenceTimeout(Number(e.target.value))}
                    className="px-2 py-1 rounded-lg bg-[#141814] border border-white/15 text-xs text-white focus:outline-none focus:border-[#C5F154]"
                  >
                    <option value={1500}>1.5s (Fast)</option>
                    <option value={2000}>2s</option>
                    <option value={3000}>3s</option>
                    <option value={4000}>4s</option>
                    <option value={6000}>6s</option>
                  </select>
                </label>

                <button
                  type="button"
                  role="switch"
                  aria-checked={handsFreeMode}
                  onClick={onToggleHandsFreeMode}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition ${
                    handsFreeMode
                      ? 'bg-[#C5F154] text-[#111512] border-[#C5F154]'
                      : 'bg-white/5 text-[#C8CEC7] border-white/15 hover:bg-white/10'
                  }`}
                >
                  {handsFreeMode ? 'Hands-free auto-send: On' : 'Review before send'}
                </button>
              </div>
            </div>

            {/* Centered Calm Sage Voice Orb */}
            <div className="flex flex-col items-center text-center max-w-xl w-full mx-auto space-y-5 my-auto py-4">
              <div className="relative flex items-center justify-center">
                <div
                  style={{
                    transform:
                      effectiveVoiceStatus === 'Listening'
                        ? `scale(${1 + Math.min(0.12, audioLevel * 0.14)})`
                        : effectiveVoiceStatus === 'Speaking'
                          ? `scale(${1 + Math.min(0.1, speechEnergy * 0.12)})`
                          : 'scale(1)',
                  }}
                  className={`w-40 h-40 sm:w-48 sm:h-48 rounded-full border flex items-center justify-center transition-transform duration-150 motion-reduce:transform-none motion-reduce:transition-none ${
                    effectiveVoiceStatus === 'Listening'
                      ? 'border-[#C5F154] bg-[#C5F154]/10'
                      : effectiveVoiceStatus === 'Speaking'
                        ? 'border-[#9EC936] bg-[#9EC936]/10'
                        : effectiveVoiceStatus === 'Transcript ready'
                          ? 'border-[#C5F154]/60 bg-[#C5F154]/5'
                          : effectiveVoiceStatus === 'Thinking'
                            ? 'border-white/30 bg-white/5'
                            : effectiveVoiceStatus === 'Permission needed' ||
                                effectiveVoiceStatus === 'Microphone unavailable' ||
                                effectiveVoiceStatus === 'Error'
                              ? 'border-amber-400/50 bg-amber-950/20'
                              : 'border-white/15 bg-[#101310]'
                  }`}
                >
                  <div
                    className={`w-24 h-24 sm:w-28 sm:h-28 rounded-full border flex items-center justify-center ${
                      effectiveVoiceStatus === 'Listening'
                        ? 'border-[#C5F154]/70 bg-[#C5F154]/15 animate-pulse motion-reduce:animate-none'
                        : effectiveVoiceStatus === 'Speaking'
                          ? 'border-[#C5F154]/50 bg-[#1B2218]'
                          : 'border-white/10 bg-[#141814]'
                    }`}
                  >
                    {effectiveVoiceStatus === 'Listening' ? (
                      <Mic className="w-8 h-8 text-[#C5F154]" aria-hidden="true" />
                    ) : effectiveVoiceStatus === 'Speaking' ? (
                      <Volume2 className="w-8 h-8 text-[#C5F154]" aria-hidden="true" />
                    ) : (
                      <MicOff className="w-7 h-7 text-[#A7ADA6]" aria-hidden="true" />
                    )}
                  </div>
                </div>
              </div>

              {/* Explicit Live State */}
              <div className="space-y-1.5" aria-live="polite">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/5 border border-white/10 text-xs font-semibold text-[#C5F154]">
                  <span>{effectiveVoiceStatus}</span>
                  {isMuted && <span className="text-[#A7ADA6]">· Audio muted</span>}
                </div>
                <p className="text-xs text-[#A7ADA6]">
                  {effectiveVoiceStatus === 'Ready' &&
                    (speechInputSupported
                      ? 'Microphone is off. Press Start talking whenever you are ready.'
                      : 'Voice input is unavailable in this browser. Switch to Text chat below.')}
                  {effectiveVoiceStatus === 'Listening' &&
                    `Listening in ${speechLang === 'hi-IN' ? 'Hindi' : 'English (India)'}. Pause for ${Math.round(silenceTimeoutMs / 1000)}s when done, or click Review & edit.`}
                  {effectiveVoiceStatus === 'Transcript ready' &&
                    'Review or edit what you said below, then press Send.'}
                  {effectiveVoiceStatus === 'Thinking' &&
                    'Organizing your notes and preparing a plain-language reply...'}
                  {effectiveVoiceStatus === 'Speaking' &&
                    'NYAYA is speaking aloud. Press Stop speaking or Mute anytime.'}
                  {effectiveVoiceStatus === 'Paused' && 'Microphone is paused. Resume when ready.'}
                  {(effectiveVoiceStatus === 'Permission needed' ||
                    effectiveVoiceStatus === 'Microphone unavailable' ||
                    effectiveVoiceStatus === 'Error') &&
                    (micError || 'Speech recognition is unavailable or permission was denied.')}
                </p>
              </div>

              {/* Live Interim Speech Box while listening or paused (Notion-style finalized vs partial distinction) */}
              {(effectiveVoiceStatus === 'Listening' || effectiveVoiceStatus === 'Paused') &&
                (liveTranscript || interimTranscript || isPaused) && (
                  <div className="w-full rounded-2xl bg-[#101310] border border-[#C5F154]/35 p-4 text-left space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#A7ADA6]">
                      <span className="font-semibold text-[#C5F154]">
                        {isPaused
                          ? `Paused (${speechLang === 'hi-IN' ? 'Hindi' : 'English (India)'}) — words preserved`
                          : `Live transcript (${speechLang === 'hi-IN' ? 'Hindi' : 'English (India)'})`}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={onEndVoice}
                          className="text-[#A7ADA6] hover:text-white"
                        >
                          Discard
                        </button>
                        {(liveTranscript || interimTranscript) && (
                          <button
                            type="button"
                            onClick={onReviewVoiceTranscript}
                            className="px-2.5 py-1 rounded-lg bg-[#C5F154] text-[#111512] font-bold text-[11px]"
                          >
                            Finish &amp; edit
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-sm leading-relaxed min-h-[1.5rem]">
                      {liveTranscript && (
                        <span className="text-[#F5F5F2]">{liveTranscript}</span>
                      )}
                      {interimTranscript && (
                        <span className="text-[#A7ADA6] italic border-b border-dashed border-white/30">
                          {liveTranscript ? ' ' : ''}
                          {interimTranscript}
                        </span>
                      )}
                      {effectiveVoiceStatus === 'Listening' && (
                        <span
                          aria-hidden="true"
                          className="inline-block w-0.5 h-4 ml-1 align-middle bg-[#C5F154] animate-pulse"
                        />
                      )}
                      {!liveTranscript && !interimTranscript && (
                        <span className="text-[#8E958D]">Speak naturally — finalized words appear here...</span>
                      )}
                    </p>
                    {isTranscriptUncertain && (
                      <p className="text-[11px] text-amber-300">
                        Some words had lower recognition confidence — review and edit before sending.
                      </p>
                    )}
                  </div>
                )}

              {/* Editable Transcript Preview before Sending */}
              {pendingVoiceText && effectiveVoiceStatus !== 'Listening' && (
                <div className="w-full rounded-2xl bg-[#111511] border border-[#C5F154]/45 p-4 text-left space-y-3">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-[#C5F154]">
                      Review your message before sending
                    </span>
                    <button
                      type="button"
                      onClick={onDiscardPendingVoiceText}
                      className="text-[#A7ADA6] hover:text-white"
                    >
                      Discard
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    value={pendingVoiceText}
                    onChange={(e) => onChangePendingVoiceText(e.target.value)}
                    aria-label="Edit captured voice transcript"
                    className="w-full px-3 py-2 rounded-xl bg-[#080A08] border border-white/15 text-sm text-white focus:outline-none focus:border-[#C5F154]"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={onContinueSpeakingPendingVoice}
                      className="px-3 py-1.5 rounded-lg bg-white/5 border border-white/15 text-xs font-semibold text-[#E5E8E3] hover:bg-white/10 inline-flex items-center gap-1.5"
                    >
                      <Mic className="w-3.5 h-3.5" />
                      <span>Continue speaking</span>
                    </button>
                    <button
                      type="button"
                      disabled={!pendingVoiceText.trim() || isAiLoading}
                      onClick={onSendPendingVoiceText}
                      className="px-4 py-1.5 rounded-lg bg-[#C5F154] text-[#111512] font-bold text-xs hover:bg-[#d2f772] disabled:opacity-40 inline-flex items-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Send to NYAYA</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Live Streaming Assistant Reply in Voice Mode */}
              {streamingAssistantText && (
                <div className="w-full rounded-2xl bg-[#101310] border border-[#C5F154]/30 p-4 text-left space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-[#A7ADA6]">
                    <span className="font-semibold text-[#C5F154]">NYAYA Assistant</span>
                    <button
                      type="button"
                      onClick={onStopGenerating}
                      className="px-2 py-0.5 rounded bg-white/10 text-white font-semibold"
                    >
                      Stop generating
                    </button>
                  </div>
                  <p className="text-sm text-[#F5F5F2] leading-relaxed whitespace-pre-wrap">
                    {streamingAssistantText}
                    <span className="inline-block w-1.5 h-4 ml-0.5 align-middle bg-[#C5F154] animate-pulse" />
                  </p>
                </div>
              )}

              {/* Recent Utterance + Open Transcript */}
              {!streamingAssistantText && latestEntry && (
                <div className="w-full rounded-2xl bg-[#101310] border border-white/10 p-4 text-left space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-[#A7ADA6]">
                    <span className="font-semibold text-white">{latestEntry.speaker}</span>
                    <span>{latestEntry.timestamp}</span>
                  </div>
                  <p className="text-sm text-[#E5E8E3] leading-relaxed line-clamp-3">
                    {latestEntry.text}
                  </p>
                  <button
                    type="button"
                    onClick={() => setDrawerTab('transcript')}
                    className="text-xs font-semibold text-[#C5F154] hover:underline"
                  >
                    Open full transcript →
                  </button>
                </div>
              )}

              {(effectiveVoiceStatus === 'Permission needed' ||
                effectiveVoiceStatus === 'Microphone unavailable' ||
                effectiveVoiceStatus === 'Error') && (
                <div className="w-full space-y-3">
                  <div className="flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => onSwitchModeInSession('text')}
                      className="px-4 py-2 rounded-xl bg-[#C5F154] text-[#111512] text-xs font-bold"
                    >
                      Switch to Text chat
                    </button>
                    {onServerTranscribe && effectiveVoiceStatus !== 'Permission needed' && (
                      <button
                        type="button"
                        disabled={serverTranscribing}
                        onClick={handleToggleServerRecording}
                        className="px-4 py-2 rounded-xl bg-white/10 border border-white/15 text-white text-xs font-semibold"
                      >
                        {serverTranscribing
                          ? 'Transcribing...'
                          : serverRecording
                            ? 'Stop & transcribe clip'
                            : 'Record clip via AI provider'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onCloseModeSession}
                      className="px-4 py-2 rounded-xl bg-white/10 text-white text-xs font-semibold"
                    >
                      Return to mode selection
                    </button>
                  </div>
                  {onServerTranscribe && effectiveVoiceStatus !== 'Permission needed' && (
                    <p className="text-[11px] text-[#8E958D]">
                      Optional fallback: recording sends a short audio clip to NYAYA&apos;s configured AI provider for verbatim transcription; raw audio is not stored.
                    </p>
                  )}
                  {serverTranscribeError && (
                    <p className="text-[11px] text-amber-300">{serverTranscribeError}</p>
                  )}
                </div>
              )}
            </div>

            {caseDocs.length > 0 && (
              <div className="w-full max-w-2xl mb-2 rounded-xl overflow-hidden border border-white/10">
                {renderDocumentContextBar()}
              </div>
            )}

            {/* Bottom Voice Controls */}
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              {effectiveVoiceStatus === 'Ready' ||
              effectiveVoiceStatus === 'Transcript ready' ||
              effectiveVoiceStatus === 'Permission needed' ||
              effectiveVoiceStatus === 'Microphone unavailable' ||
              effectiveVoiceStatus === 'Error' ? (
                <button
                  type="button"
                  onClick={onStartListening}
                  className="px-5 py-3 rounded-full bg-[#C5F154] text-[#111512] font-bold text-sm hover:bg-[#d2f772] inline-flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-white"
                >
                  <Mic className="w-4 h-4" />
                  <span>{pendingVoiceText ? 'Speak more' : 'Start talking'}</span>
                </button>
              ) : effectiveVoiceStatus === 'Listening' ? (
                <button
                  type="button"
                  onClick={onPauseListening}
                  className="px-5 py-3 rounded-full bg-white text-[#111512] font-bold text-sm inline-flex items-center gap-2"
                >
                  <Pause className="w-4 h-4" />
                  <span>Pause</span>
                </button>
              ) : effectiveVoiceStatus === 'Paused' ? (
                <button
                  type="button"
                  onClick={onResumeListening}
                  className="px-5 py-3 rounded-full bg-[#C5F154] text-[#111512] font-bold text-sm inline-flex items-center gap-2"
                >
                  <Play className="w-4 h-4" />
                  <span>Resume</span>
                </button>
              ) : effectiveVoiceStatus === 'Thinking' ? (
                <button
                  type="button"
                  onClick={onStopGenerating}
                  className="px-5 py-3 rounded-full bg-white/10 border border-white/15 text-white font-bold text-sm inline-flex items-center gap-2"
                >
                  <Square className="w-3.5 h-3.5" />
                  <span>Stop generating</span>
                </button>
              ) : effectiveVoiceStatus === 'Speaking' ? (
                <button
                  type="button"
                  onClick={onStopSpeaking}
                  className="px-5 py-3 rounded-full bg-white text-[#111512] font-bold text-sm inline-flex items-center gap-2"
                >
                  <Square className="w-3.5 h-3.5" />
                  <span>Stop speaking</span>
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-3 rounded-full bg-white/10 border border-white/15 text-xs font-semibold text-white hover:bg-white/15 inline-flex items-center gap-1.5"
              >
                <Paperclip className="w-4 h-4" />
                <span>Add document</span>
              </button>

              <button
                type="button"
                onClick={onToggleMute}
                aria-pressed={isMuted}
                className="px-4 py-3 rounded-full bg-white/10 border border-white/15 text-xs font-semibold text-white hover:bg-white/15 inline-flex items-center gap-1.5"
              >
                {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                <span>{isMuted ? 'Unmute' : 'Mute'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onEndVoice();
                  setShowClosingWrapUp(true);
                }}
                className="px-4 py-3 rounded-full bg-white/10 border border-white/15 text-xs font-semibold text-red-300 hover:bg-red-950/50 inline-flex items-center gap-1.5"
              >
                <Square className="w-3.5 h-3.5" />
                <span>End conversation</span>
              </button>
            </div>
          </div>
        )}

        {/* B. WRITE & LISTEN MODE  &  C. TEXT CHAT MODE */}
        {(mode === 'write-listen' || mode === 'text') && (
          <>
            {mode === 'write-listen' && (
              <div className="shrink-0 border-b border-white/10 bg-[#0B0D0B] px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={readAloud}
                    onClick={onToggleReadAloud}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 ${
                      readAloud
                        ? 'bg-[#C5F154] text-[#111512] border-[#C5F154]'
                        : 'bg-white/5 text-[#E5E8E3] border-white/15'
                    }`}
                  >
                    {readAloud ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                    <span>Read responses aloud: {readAloud ? 'On' : 'Off'}</span>
                  </button>

                  <select
                    aria-label="Dictation and voice language"
                    value={speechLang}
                    onChange={(e) => onChangeSpeechLang(e.target.value as SpeechLang)}
                    className="px-2.5 py-1.5 rounded-lg bg-[#141814] border border-white/15 text-xs text-white focus:outline-none focus:border-[#C5F154]"
                  >
                    <option value="en-IN">English (India)</option>
                    <option value="hi-IN">Hindi (India)</option>
                  </select>

                  {speechOutputAvailable ? (
                    <>
                      <button
                        type="button"
                        disabled={!lastAssistantEntry}
                        onClick={onReplayLastResponse}
                        className="px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-xs text-[#E5E8E3] hover:bg-white/10 disabled:opacity-40"
                      >
                        Replay last reply
                      </button>
                      {isSpeaking && (
                        <button
                          type="button"
                          onClick={onStopSpeaking}
                          className="px-3 py-1.5 rounded-lg bg-white/10 border border-white/15 text-xs text-white"
                        >
                          Stop speaking
                        </button>
                      )}
                    </>
                  ) : (
                    <span className="text-xs text-amber-300">
                      Spoken playback is unavailable in this browser; written replies continue normally.
                    </span>
                  )}
                </div>

                <span className="text-[11px] text-[#A7ADA6]" aria-live="polite">
                  {isListening
                    ? 'Dictating... pause or click mic to edit in composer'
                    : isSpeaking
                      ? 'Reading aloud...'
                      : micError || ''}
                </span>
              </div>
            )}

            {/* Message History */}
            <div
              ref={messagesContainerRef}
              onScroll={handleMessagesScroll}
              className="flex-1 overflow-y-auto px-4 sm:px-6 py-6"
            >
              <div className="max-w-3xl mx-auto space-y-4">
                {draft.transcript.length === 0 && !streamingAssistantText && !ephemeralPausedReply ? (
                  <div className="rounded-2xl border border-white/10 bg-[#101310] p-6 text-center text-sm text-[#A7ADA6]">
                    Your conversation is empty. Write or attach a document below to begin.
                  </div>
                ) : (
                  draft.transcript.map((entry) => {
                    const isClient = entry.speaker === 'Client';
                    return (
                      <div
                        key={entry.id}
                        className={`rounded-2xl p-4 border ${
                          isClient
                            ? 'bg-[#171C17] border-[#C5F154]/25 ml-6 sm:ml-16'
                            : 'bg-[#101210] border-white/10 mr-6 sm:mr-16'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[11px] text-[#A7ADA6] mb-1.5">
                          <span className="font-semibold text-white">{entry.speaker}</span>
                          <span>{entry.timestamp}</span>
                        </div>
                        <p className="text-sm text-[#F5F5F2] leading-relaxed whitespace-pre-wrap">
                          {entry.text}
                        </p>
                      </div>
                    );
                  })
                )}

                {ephemeralPausedReply && (
                  <div className="space-y-3">
                    <div className="rounded-2xl p-4 border bg-[#171C17] border-amber-500/30 ml-6 sm:ml-16">
                      <div className="flex items-center justify-between text-[11px] text-amber-200 mb-1.5">
                        <span className="font-semibold">Client (not saved — transcription paused)</span>
                        <span>{ephemeralPausedReply.timestamp}</span>
                      </div>
                      <p className="text-sm text-[#F5F5F2] leading-relaxed whitespace-pre-wrap">
                        {ephemeralPausedReply.prompt}
                      </p>
                    </div>
                    <div className="rounded-2xl p-4 border bg-[#101210] border-amber-500/30 mr-6 sm:mr-16">
                      <div className="flex items-center justify-between text-[11px] text-amber-200 mb-1.5">
                        <span className="font-semibold">NYAYA Assistant (not saved — transcription paused)</span>
                        <span>{ephemeralPausedReply.timestamp}</span>
                      </div>
                      <p className="text-sm text-[#F5F5F2] leading-relaxed whitespace-pre-wrap">
                        {ephemeralPausedReply.reply}
                      </p>
                    </div>
                  </div>
                )}

                {streamingAssistantText && (
                  <div className="rounded-2xl p-4 border bg-[#101210] border-[#C5F154]/30 mr-6 sm:mr-16 space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-[#A7ADA6]">
                      <span className="font-semibold text-[#C5F154]">NYAYA Assistant</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={onSkipReveal}
                          className="text-[#C8CEC7] hover:text-white underline"
                        >
                          Skip reveal
                        </button>
                        <button
                          type="button"
                          onClick={onStopGenerating}
                          className="px-2 py-0.5 rounded bg-white/10 text-white font-semibold"
                        >
                          Stop generating
                        </button>
                      </div>
                    </div>
                    <p className="text-sm text-[#F5F5F2] leading-relaxed whitespace-pre-wrap">
                      {streamingAssistantText}
                      <span className="inline-block w-1.5 h-4 ml-0.5 align-middle bg-[#C5F154] animate-pulse" />
                    </p>
                  </div>
                )}

                {isAiLoading && !streamingAssistantText && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="rounded-2xl p-4 border border-white/10 bg-[#101210] mr-12 flex items-center justify-between gap-3 text-xs text-[#C5F154]"
                  >
                    <span>NYAYA is organizing a response...</span>
                    <button
                      type="button"
                      onClick={onStopGenerating}
                      className="px-2.5 py-1 rounded-lg bg-white/10 text-white font-semibold"
                    >
                      Stop generating
                    </button>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>
            </div>

            {/* Live Dictation Banner in Write & listen */}
            {mode === 'write-listen' && (isListening || isPaused) && (
              <div className="shrink-0 border-t border-[#C5F154]/25 bg-[#101410] px-4 sm:px-6 py-2">
                <div className="max-w-3xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="min-w-0 flex-1 text-[#E5E8E3]">
                    <span className="text-[#C5F154] font-semibold mr-2">
                      {isPaused
                        ? `Dictation paused (${speechLang === 'hi-IN' ? 'Hindi' : 'English (India)'}):`
                        : `Live dictation (${speechLang === 'hi-IN' ? 'Hindi' : 'English (India)'}):`}
                    </span>
                    <span className="text-[#F5F5F2]">{liveTranscript}</span>
                    {interimTranscript && (
                      <span className="text-[#A7ADA6] italic border-b border-dashed border-white/30">
                        {liveTranscript ? ' ' : ''}
                        {interimTranscript}
                      </span>
                    )}
                    {!liveTranscript && !interimTranscript && (
                      <span className="text-[#A7ADA6]">Speak now...</span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isListening ? (
                      <button
                        type="button"
                        onClick={onPauseListening}
                        className="px-2.5 py-1 rounded-lg bg-white/10 text-white font-semibold"
                      >
                        Pause
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={onResumeListening}
                        className="px-2.5 py-1 rounded-lg bg-white/10 text-white font-semibold"
                      >
                        Resume
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onReviewVoiceTranscript}
                      className="px-2.5 py-1 rounded-lg bg-[#C5F154] text-[#111512] font-bold"
                    >
                      Insert into box
                    </button>
                  </div>
                </div>
              </div>
            )}

            {renderDocumentContextBar()}

            {/* Bottom-Anchored Composer */}
            <form
              onSubmit={handleComposerSubmit}
              className="shrink-0 border-t border-white/10 bg-[#0B0D0B] px-3 sm:px-6 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
            >
              <div className="max-w-3xl mx-auto flex items-end gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  aria-label="Attach document"
                  className="p-2.5 rounded-xl bg-white/5 border border-white/10 text-[#E5E8E3] hover:bg-white/10 shrink-0 focus-visible:outline-2 focus-visible:outline-[#C5F154]"
                >
                  <Paperclip className="w-4 h-4" />
                </button>

                {mode === 'write-listen' && (
                  <button
                    type="button"
                    onClick={isListening ? onReviewVoiceTranscript : onStartListening}
                    aria-label={isListening ? 'Finish dictation and edit' : 'Start dictation'}
                    aria-pressed={isListening}
                    className={`p-2.5 rounded-xl border shrink-0 focus-visible:outline-2 focus-visible:outline-[#C5F154] ${
                      isListening
                        ? 'bg-[#C5F154] text-[#111512] border-[#C5F154]'
                        : 'bg-white/5 border-white/10 text-[#E5E8E3] hover:bg-white/10'
                    }`}
                  >
                    {isListening ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                  </button>
                )}

                <textarea
                  ref={composerRef}
                  rows={2}
                  value={composerText}
                  onChange={(e) => setComposerText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleComposerSubmit(e);
                    }
                  }}
                  placeholder="Explain what happened, key dates, or ask a question..."
                  aria-label="Message NYAYA Assistant"
                  className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#141714] border border-white/15 text-sm text-white placeholder-[#889087] resize-none focus:outline-none focus:border-[#C5F154]"
                />

                <button
                  type="submit"
                  disabled={!composerText.trim() || isAiLoading}
                  aria-label="Send message"
                  className="px-4 py-2.5 rounded-xl bg-[#C5F154] text-[#111512] font-bold text-xs hover:bg-[#d2f772] disabled:opacity-40 inline-flex items-center gap-1.5 shrink-0 focus-visible:outline-2 focus-visible:outline-white"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send</span>
                </button>
              </div>
            </form>
          </>
        )}
      </div>

      {/* Slide-Over Side Drawer: Transcript | Case Notes | Documents */}
      {drawerTab && (
        <div className="fixed inset-0 z-[60] flex justify-end">
          <div className="fixed inset-0 bg-black/60" onClick={() => setDrawerTab(null)} />
          <aside
            aria-label="Case working drawer"
            className="relative w-full max-w-md bg-[#111412] border-l border-white/15 text-[#F5F5F2] h-full flex flex-col z-10"
          >
            <div className="px-4 py-3.5 border-b border-white/10 flex items-center justify-between gap-2">
              <div role="tablist" className="flex items-center gap-1">
                {(['transcript', 'notes', 'documents'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={drawerTab === tab}
                    onClick={() => setDrawerTab(tab)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize ${
                      drawerTab === tab
                        ? 'bg-[#C5F154] text-[#111512]'
                        : 'text-[#A7ADA6] hover:text-white hover:bg-white/5'
                    }`}
                  >
                    {tab === 'notes' ? 'Case notes' : tab}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setDrawerTab(null)}
                aria-label="Close drawer"
                className="p-1.5 rounded-lg text-[#A7ADA6] hover:text-white hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {drawerTab === 'transcript' && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-[#A7ADA6]">Private working record</span>
                    <button
                      type="button"
                      onClick={onToggleTranscriptionPaused}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${
                        transcriptionPaused
                          ? 'bg-amber-950/60 border-amber-500/40 text-amber-200'
                          : 'bg-white/5 border-white/15 text-[#E5E8E3]'
                      }`}
                    >
                      {transcriptionPaused ? 'Resume transcription' : 'Pause transcription'}
                    </button>
                  </div>

                  {draft.transcript.map((entry) => {
                    const isEditing = editingEntryId === entry.id;
                    return (
                      <div key={entry.id} className="rounded-xl bg-[#090B09] border border-white/10 p-3 space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] text-[#A7ADA6]">
                          <span>
                            <strong className="text-white">{entry.speaker}</strong> · {entry.timestamp}
                            {entry.edited ? ' (Edited)' : ''}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-label="Edit transcript entry"
                              onClick={() => {
                                setEditingEntryId(entry.id);
                                setEditingEntryText(entry.text);
                              }}
                              className="p-1 hover:text-white"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label="Remove transcript entry"
                              onClick={() => onRemoveTranscriptEntry(entry.id)}
                              className="p-1 hover:text-red-300"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        {isEditing ? (
                          <div className="space-y-2">
                            <textarea
                              rows={3}
                              value={editingEntryText}
                              onChange={(e) => setEditingEntryText(e.target.value)}
                              className="w-full p-2 rounded-lg bg-[#141714] border border-white/20 text-xs text-white"
                            />
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingEntryId(null)}
                                className="text-xs text-[#A7ADA6]"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (editingEntryText.trim()) {
                                    onEditTranscriptEntry(entry.id, editingEntryText.trim());
                                  }
                                  setEditingEntryId(null);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-[#C5F154] text-[#111512] text-xs font-bold inline-flex items-center gap-1"
                              >
                                <Check className="w-3 h-3" /> Save
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p className="text-xs text-[#E5E8E3] leading-relaxed whitespace-pre-wrap">{entry.text}</p>
                        )}
                      </div>
                    );
                  })}
                </>
              )}

              {drawerTab === 'notes' && (
                <div className="space-y-3.5">
                  <div className="text-xs text-[#C5F154] font-semibold">
                    Private draft — not shared
                  </div>
                  <div>
                    <label htmlFor="drawer-title" className="block text-xs font-semibold mb-1">
                      Case title
                    </label>
                    <input
                      id="drawer-title"
                      type="text"
                      value={draft.title}
                      onChange={(e) => onUpdateDraft({ title: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-[#090B09] border border-white/15 text-xs text-white"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label htmlFor="drawer-cat" className="block text-xs font-semibold mb-1">
                        Category
                      </label>
                      <select
                        id="drawer-cat"
                        value={draft.category}
                        onChange={(e) => onUpdateDraft({ category: e.target.value })}
                        className="w-full px-2.5 py-2 rounded-xl bg-[#090B09] border border-white/15 text-xs text-white"
                      >
                        {CLIENT_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="drawer-city" className="block text-xs font-semibold mb-1">
                        City
                      </label>
                      <input
                        id="drawer-city"
                        type="text"
                        value={draft.jurisdiction}
                        onChange={(e) => onUpdateDraft({ jurisdiction: e.target.value })}
                        className="w-full px-2.5 py-2 rounded-xl bg-[#090B09] border border-white/15 text-xs text-white"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="drawer-notes" className="block text-xs font-semibold mb-1">
                      Working summary &amp; facts
                    </label>
                    <textarea
                      id="drawer-notes"
                      rows={4}
                      value={draft.caseNotes}
                      onChange={(e) => onUpdateDraft({ caseNotes: e.target.value, summary: e.target.value })}
                      className="w-full p-3 rounded-xl bg-[#090B09] border border-white/15 text-xs text-white leading-relaxed"
                    />
                  </div>

                  {/* Consolidated Structured Case Summary */}
                  <div className="pt-2 border-t border-white/10 space-y-2.5">
                    <div className="text-xs font-bold text-[#C5F154]">
                      Consolidated Case Summary (Client-editable)
                    </div>
                    {(
                      [
                        ['whatHappened', 'What happened'],
                        ['datesAndLocation', 'Relevant dates & location'],
                        ['peopleOrOrgs', 'People or organizations involved'],
                        ['noticesAmountsRefs', 'Notices, documents, amounts & reference numbers'],
                        ['stepsTaken', 'Steps already taken'],
                        ['clientGoal', 'What you want help with'],
                        ['unknownsToCheck', 'Important unknowns or dates to check'],
                      ] as const
                    ).map(([key, label]) => (
                      <div key={key}>
                        <label
                          htmlFor={`summary-${key}`}
                          className="block text-[11px] font-semibold text-[#C8CEC7] mb-1"
                        >
                          {label}
                        </label>
                        <textarea
                          id={`summary-${key}`}
                          rows={2}
                          placeholder="Unknown — add or verify"
                          value={draft.structuredSummary?.[key] || ''}
                          onChange={(e) =>
                            onUpdateDraft({
                              structuredSummary: {
                                whatHappened: draft.structuredSummary?.whatHappened || '',
                                datesAndLocation: draft.structuredSummary?.datesAndLocation || '',
                                peopleOrOrgs: draft.structuredSummary?.peopleOrOrgs || '',
                                noticesAmountsRefs: draft.structuredSummary?.noticesAmountsRefs || '',
                                stepsTaken: draft.structuredSummary?.stepsTaken || '',
                                clientGoal: draft.structuredSummary?.clientGoal || '',
                                unknownsToCheck: draft.structuredSummary?.unknownsToCheck || '',
                                documentDerivedNotes: draft.structuredSummary?.documentDerivedNotes || '',
                                [key]: e.target.value,
                              },
                            })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg bg-[#090B09] border border-white/15 text-xs text-white placeholder-[#6F766E]"
                        />
                      </div>
                    ))}

                    {draft.structuredSummary?.documentDerivedNotes && (
                      <div>
                        <div className="text-[11px] font-semibold text-amber-200 mb-1">
                          Details extracted from documents (separate from client facts)
                        </div>
                        <p className="p-2.5 rounded-lg bg-[#090B09] border border-amber-500/30 text-[11px] text-[#E5E8E3] whitespace-pre-wrap">
                          {draft.structuredSummary.documentDerivedNotes}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {drawerTab === 'documents' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-[#A7ADA6]">
                      Saved to My documents · {draft.title || 'Private draft'}
                    </span>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3 py-1.5 rounded-lg bg-[#C5F154] text-[#111512] text-xs font-bold inline-flex items-center gap-1"
                    >
                      <Paperclip className="w-3 h-3" /> Add
                    </button>
                  </div>

                  {caseDocs.length === 0 ? (
                    <p className="text-xs text-[#A7ADA6] py-4">No files attached to this draft yet.</p>
                  ) : (
                    caseDocs.map((doc) => (
                      <div key={doc.id} className="rounded-xl bg-[#090B09] border border-white/10 p-3 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-white truncate">{doc.name}</div>
                            <div className="text-[11px] text-[#A7ADA6]">
                              {doc.fileType.toUpperCase()} · {formatBytes(doc.sizeBytes)} ·{' '}
                              {doc.status === 'ready'
                                ? 'Text extracted'
                                : doc.status === 'uploading'
                                  ? 'Uploading...'
                                  : doc.status === 'processing'
                                    ? 'Extracting...'
                                    : 'Failed'}
                            </div>
                          </div>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white/10 text-[#C5F154]">
                            {doc.sharingStatus === 'PRIVATE' ? 'Private' : 'Shared'}
                          </span>
                        </div>
                        {doc.errorMessage && (
                          <p className="text-[11px] text-red-300">{doc.errorMessage}</p>
                        )}
                        <div className="flex items-center gap-2">
                          {doc.status === 'ready' && (
                            <button
                              type="button"
                              onClick={() => setPreviewDoc(doc)}
                              className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/15 text-[11px] font-semibold text-white inline-flex items-center gap-1"
                            >
                              <Eye className="w-3 h-3" /> Preview
                            </button>
                          )}
                          {doc.status === 'error' && (
                            <button
                              type="button"
                              onClick={() => onRetryUpload(doc.id)}
                              className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/15 text-[11px] font-semibold text-white inline-flex items-center gap-1"
                            >
                              <RotateCcw className="w-3 h-3" /> Retry
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onRemoveDocument(doc.id)}
                            className="px-2.5 py-1 rounded-lg text-[11px] text-red-300 hover:bg-red-950/40 inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3 h-3" /> Remove
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </aside>
        </div>
      )}

      {showClosingWrapUp && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-black/75"
          role="dialog"
          aria-modal="true"
          aria-labelledby="closing-wrapup-title"
        >
          <div className="w-full max-w-lg rounded-2xl bg-[#111412] border border-white/15 text-[#F5F5F2] shadow-2xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="closing-wrapup-title" className="font-display text-base font-bold text-white">
                  Conversation wrap-up
                </h3>
                <p className="text-xs text-[#A7ADA6] mt-0.5">
                  Your notes and transcript remain saved as a private draft.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowClosingWrapUp(false)}
                aria-label="Keep talking"
                className="p-1.5 rounded-lg text-[#A7ADA6] hover:text-white hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-[#090B09] border border-white/10 p-3.5 space-y-2 text-xs">
              <div>
                <span className="text-[#A7ADA6] font-semibold">What happened: </span>
                <span className="text-[#F5F5F2]">
                  {draft.structuredSummary?.whatHappened || draft.caseNotes || 'Not recorded yet'}
                </span>
              </div>
              <div>
                <span className="text-[#A7ADA6] font-semibold">Dates &amp; location: </span>
                <span className="text-[#F5F5F2]">
                  {draft.structuredSummary?.datesAndLocation || draft.jurisdiction || 'Unknown'}
                </span>
              </div>
              <div>
                <span className="text-[#A7ADA6] font-semibold">Important unknowns: </span>
                <span className="text-[#F5F5F2]">
                  {draft.structuredSummary?.unknownsToCheck ||
                    'Verify exact dates, notice/reference numbers, and deadlines with an advocate.'}
                </span>
              </div>
            </div>

            <div className="rounded-xl bg-[#161B15] border border-[#C5F154]/25 p-3 text-xs text-[#E5E8E3] leading-relaxed">
              <strong className="text-[#C5F154]">Reminder:</strong> NYAYA provides educational information and helps organize your notes. It is not a lawyer and does not provide formal legal advice or promise outcomes. Nothing is shared with advocates until you review and confirm sharing.
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowClosingWrapUp(false)}
                className="px-3.5 py-2 rounded-xl bg-white/10 text-xs font-semibold text-white hover:bg-white/15"
              >
                Keep talking
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowClosingWrapUp(false);
                  onCloseModeSession();
                }}
                className="px-3.5 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-semibold text-[#E5E8E3] hover:bg-white/15"
              >
                Save &amp; close
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowClosingWrapUp(false);
                  onCloseModeSession();
                  onProceedToReviewShare();
                }}
                className="px-4 py-2 rounded-xl bg-[#C5F154] text-[#111512] text-xs font-bold hover:bg-[#d2f772]"
              >
                Review &amp; share case
              </button>
            </div>
          </div>
        </div>
      )}

      {renderDocPreviewModal()}
    </div>
  );
};
