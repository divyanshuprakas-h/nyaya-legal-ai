import React, { useState, useEffect, useRef } from 'react';
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  PhoneOff,
  MessageSquare,
  FileText,
  Share2,
  Send,
  Lock,
  X,
  Info,
} from 'lucide-react';
import { AdvocateQuote, LegalDocument } from '../types';
import { NYAYA_THEME } from './NyayaTheme';

interface RoomMessage {
  id: string;
  sender_name: string;
  sender_role: string;
  content: string;
  created_at: string;
}

interface VideoConsultationRoomProps {
  caseId: string;
  token: string;
  currentUserName: string;
  quote: AdvocateQuote | null;
  documents: LegalDocument[];
  onEndCall: () => void;
  onCompleteEscrow: () => void;
  isEscrowReleased: boolean;
  canSignOff: boolean;
}

export const VideoConsultationRoom: React.FC<VideoConsultationRoomProps> = ({
  caseId,
  token,
  currentUserName,
  quote,
  documents,
  onEndCall,
  onCompleteEscrow,
  isEscrowReleased,
  canSignOff,
}) => {
  const [isMicOn, setIsMicOn] = useState(true);
  const [isVideoOn, setIsVideoOn] = useState(true);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [activeSideDrawer, setActiveSideDrawer] = useState<'chat' | 'docs' | null>('chat');
  const [chatMessages, setChatMessages] = useState<RoomMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [confirmSignOff, setConfirmSignOff] = useState(false);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    let active = true;
    const fetchRoom = async () => {
      try {
        const res = await fetch(`/api/cases/${caseId}/room`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          if (active) setAuthError(data.error?.message || 'Unauthorized to enter consultation room.');
          return;
        }
        if (active) {
          setChatMessages(data.messages || []);
          setAuthError(null);
        }
      } catch {
        if (active) setAuthError('Failed to connect to consultation room backend.');
      }
    };

    fetchRoom();
    const interval = setInterval(fetchRoom, 4000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [caseId, token]);

  useEffect(() => {
    let isMounted = true;
    async function startMedia() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: true,
        });
        if (isMounted) {
          mediaStreamRef.current = stream;
          if (localVideoRef.current) {
            localVideoRef.current.srcObject = stream;
          }
        }
      } catch {
        setIsVideoOn(false);
      }
    }
    startMedia();
    return () => {
      isMounted = false;
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  const toggleMic = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getAudioTracks().forEach((t) => (t.enabled = !isMicOn));
    }
    setIsMicOn(!isMicOn);
  };

  const toggleVideo = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getVideoTracks().forEach((t) => (t.enabled = !isVideoOn));
    }
    setIsVideoOn(!isVideoOn);
  };

  const toggleScreenShare = async () => {
    if (isScreenSharing) {
      setIsScreenSharing(false);
      return;
    }
    try {
      if (navigator.mediaDevices.getDisplayMedia) {
        const screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = screenStream;
        }
        setIsScreenSharing(true);
        screenStream.getVideoTracks()[0].onended = () => {
          setIsScreenSharing(false);
          if (localVideoRef.current && mediaStreamRef.current) {
            localVideoRef.current.srcObject = mediaStreamRef.current;
          }
        };
      }
    } catch {
      setIsScreenSharing(false);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    const text = chatInput.trim();
    setChatInput('');

    try {
      const res = await fetch(`/api/cases/${caseId}/room/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ content: text }),
      });
      const data = await res.json();
      if (data.success && data.message) {
        setChatMessages((prev) => [...prev, data.message]);
      }
    } catch (err) {
      console.error('Send message failed:', err);
    }
  };

  if (authError) {
    return (
      <div className={`flex-1 w-full h-full flex flex-col items-center justify-center p-6 space-y-4 ${NYAYA_THEME.pageShell}`}>
        <div className="w-14 h-14 rounded-2xl bg-red-50 border border-red-200 flex items-center justify-center text-red-700">
          <Lock className="w-7 h-7" aria-hidden="true" />
        </div>
        <h1 className="font-display text-lg font-bold text-[#111512]">Room Access Restricted</h1>
        <p className="text-xs text-[#596058] max-w-md text-center">{authError}</p>
        <button
          type="button"
          onClick={onEndCall}
          className={NYAYA_THEME.primaryBtn}
        >
          Return to Dashboard
        </button>
      </div>
    );
  }

  const counselName = quote ? quote.counselName : 'Assigned Provider';
  const counselRole =
    quote?.counselType === 'STUDENT_INTERN'
      ? 'Law Student Intern (Academic Research Only)'
      : 'Enrolled Advocate';

  return (
    <div className={`flex-1 w-full h-full flex flex-col overflow-hidden relative ${NYAYA_THEME.pageShell}`}>
      {/* Top Bar */}
      <div className="w-full min-h-[56px] bg-white border-b border-stone-200 px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 z-20 shrink-0">
        <div className="flex items-center flex-wrap gap-2">
          <span className="font-display text-sm font-bold text-[#111512]">Consultation Room</span>
          <span className={`text-[11px] px-2.5 py-0.5 rounded-full font-semibold ${NYAYA_THEME.badgeVerified}`}>
            Text Consultation + Local Camera Preview (Live Video Disabled)
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#F7F7F3] border border-stone-200 text-xs text-[#111512]">
            <Lock className="w-3.5 h-3.5 text-[#3B5611]" aria-hidden="true" />
            <span>
              {isEscrowReleased
                ? 'Demo Escrow Marked Released'
                : `Demo Ledger: ₹${(quote?.proposedFee || 0).toLocaleString()} Held`}
            </span>
          </div>

          {canSignOff && !isEscrowReleased && (
            <button
              type="button"
              onClick={() => setConfirmSignOff(true)}
              className={NYAYA_THEME.primaryBtn}
            >
              Mark Complete &amp; Release Demo Ledger
            </button>
          )}
        </div>
      </div>

      {/* Honest Prototype Notice Strip */}
      <div className="px-4 sm:px-6 py-2 bg-[#F3F6EC] border-b border-[#D6E3BC] text-[11px] text-[#2B3A18] flex items-center gap-2 shrink-0">
        <Info className="w-3.5 h-3.5 text-[#3B5611] shrink-0" aria-hidden="true" />
        <span>
          <strong>Prototype Notice:</strong> Camera/mic shows your local device preview; live multi-party P2P WebRTC signaling is not connected in this build. Room chat messages are stored under RBAC in SQLite.
        </span>
      </div>

      {/* Main Consultation Body */}
      <div className="flex-1 flex overflow-hidden p-3 sm:p-5 gap-4 relative">
        <div className="flex-1 flex flex-col sm:grid sm:grid-cols-2 gap-4 h-full">
          <div className="flex-1 bg-[#111512] rounded-2xl border border-stone-300 overflow-hidden relative flex items-center justify-center p-4">
            <div className="flex flex-col items-center justify-center gap-3 text-center">
              <div className="w-20 h-20 rounded-full bg-[#C5F154] text-[#111512] flex items-center justify-center text-xl font-bold">
                {counselName.split(' ').map((n) => n[0]).join('').slice(0, 2)}
              </div>
              <div>
                <div className="text-sm font-bold text-white">{counselName}</div>
                <div className="text-xs text-stone-300 mt-0.5">{counselRole}</div>
                <div className="text-[11px] text-stone-400 mt-2">
                  Remote live video relay awaits production WebRTC TURN server setup
                </div>
              </div>
            </div>
          </div>

          <div className="flex-1 bg-[#111512] rounded-2xl border border-stone-300 overflow-hidden relative flex items-center justify-center">
            {isVideoOn ? (
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                aria-label="Local camera preview"
                className="w-full h-full object-cover scale-x-[-1]"
              />
            ) : (
              <div className="flex flex-col items-center justify-center gap-2">
                <div className="w-16 h-16 rounded-full bg-white/10 border border-white/15 flex items-center justify-center text-white text-lg font-bold">
                  {currentUserName.slice(0, 2).toUpperCase()}
                </div>
                <span className="text-xs text-stone-300">Local camera is turned off</span>
              </div>
            )}

            <div className="absolute bottom-3 left-3 bg-black/75 px-3 py-1 rounded-lg text-xs font-medium text-white">
              {currentUserName} ({isMicOn ? 'Mic On' : 'Muted'})
            </div>
          </div>
        </div>

        {/* Side Drawer */}
        {activeSideDrawer && (
          <div className="absolute inset-0 sm:static sm:w-80 md:w-96 z-30 bg-white border-l sm:border border-stone-200 sm:rounded-2xl flex flex-col overflow-hidden shrink-0 shadow-lg">
            <div className="p-3 bg-[#F7F7F3] border-b border-stone-200 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveSideDrawer('chat')}
                  className={NYAYA_THEME.navTab(activeSideDrawer === 'chat')}
                >
                  Room Chat
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSideDrawer('docs')}
                  className={NYAYA_THEME.navTab(activeSideDrawer === 'docs')}
                >
                  Case Files ({documents.length})
                </button>
              </div>

              <button
                type="button"
                onClick={() => setActiveSideDrawer(null)}
                aria-label="Close room side drawer"
                className="text-[#596058] hover:text-[#111512] p-1.5 rounded-lg hover:bg-stone-200/70"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {activeSideDrawer === 'chat' ? (
              <div className="flex-1 flex flex-col justify-between p-3 overflow-hidden">
                <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 text-xs">
                  {chatMessages.length === 0 ? (
                    <div className="text-center text-[#596058] py-8">
                      No messages yet. Exchange deliverables or questions with your selected provider here.
                    </div>
                  ) : (
                    chatMessages.map((m) => {
                      const isMe = m.sender_name === currentUserName;
                      return (
                        <div
                          key={m.id}
                          className={`p-3 rounded-xl border ${
                            isMe
                              ? 'bg-[#F3F6EC] text-[#111512] border-[#DCE7C5] ml-6'
                              : 'bg-[#F7F7F3] text-[#111512] border-stone-200 mr-6'
                          }`}
                        >
                          <div className="flex justify-between items-center mb-1 text-[10px] text-[#596058]">
                            <span className="font-semibold text-[#111512]">{m.sender_name}</span>
                            <span>{new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                          </div>
                          <div className="leading-relaxed">{m.content}</div>
                        </div>
                      );
                    })
                  )}
                </div>

                <form onSubmit={handleSendChat} className="pt-2 flex items-center gap-2">
                  <label htmlFor="room-chat-input" className="sr-only">
                    Message consultation participant
                  </label>
                  <input
                    id="room-chat-input"
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Write a message to room participants..."
                    className="flex-1 bg-[#F7F7F3] border border-stone-300 rounded-xl px-3 py-2 text-xs text-[#111512] placeholder-[#596058] focus:outline-none focus:border-[#111512]"
                  />
                  <button
                    type="submit"
                    aria-label="Send consultation message"
                    className="w-9 h-9 rounded-xl bg-[#C5F154] hover:bg-[#D2F772] text-[#111512] flex items-center justify-center shrink-0"
                  >
                    <Send className="w-4 h-4" aria-hidden="true" />
                  </button>
                </form>
              </div>
            ) : (
              <div className="flex-1 p-3 overflow-y-auto space-y-2.5 text-xs">
                {documents.length === 0 ? (
                  <p className="text-center text-[#596058] py-8">No documents attached to this case.</p>
                ) : (
                  documents.map((doc) => (
                    <div
                      key={doc.id}
                      className="p-3 rounded-xl bg-[#F7F7F3] border border-stone-200 space-y-1.5"
                    >
                      <div className="font-semibold text-[#111512] flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-[#3B5611]" aria-hidden="true" />
                        <span className="truncate">{doc.name}</span>
                      </div>
                      <div className="text-[11px] text-[#596058]">
                        {doc.riskScore} &bull; {doc.wordCount} words
                      </div>
                      <div className="text-[11px] text-[#464D45] line-clamp-3">
                        {doc.previewSnippet}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Controls Bar */}
      <div className="w-full bg-white border-t border-stone-200 px-4 sm:px-6 py-3 flex items-center justify-center sm:justify-between gap-3 z-20 shrink-0">
        <div className="hidden sm:block text-xs text-[#596058]">
          Case ID: <span className="text-[#111512] font-mono font-semibold">{caseId}</span>
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={toggleMic}
            aria-label={isMicOn ? 'Mute microphone' : 'Unmute microphone'}
            aria-pressed={!isMicOn}
            className={`w-11 h-11 rounded-full flex items-center justify-center transition border ${
              isMicOn
                ? 'bg-[#F7F7F3] hover:bg-[#ECECE5] text-[#111512] border-stone-300'
                : 'bg-red-50 text-red-700 border-red-200'
            }`}
          >
            {isMicOn ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={toggleVideo}
            aria-label={isVideoOn ? 'Turn off camera' : 'Turn on camera'}
            aria-pressed={!isVideoOn}
            className={`w-11 h-11 rounded-full flex items-center justify-center transition border ${
              isVideoOn
                ? 'bg-[#F7F7F3] hover:bg-[#ECECE5] text-[#111512] border-stone-300'
                : 'bg-red-50 text-red-700 border-red-200'
            }`}
          >
            {isVideoOn ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={toggleScreenShare}
            aria-label={isScreenSharing ? 'Stop sharing screen' : 'Share screen preview'}
            aria-pressed={isScreenSharing}
            className={`w-11 h-11 rounded-full flex items-center justify-center transition border ${
              isScreenSharing
                ? 'bg-[#C5F154] text-[#111512] border-[#9EC936]'
                : 'bg-[#F7F7F3] hover:bg-[#ECECE5] text-[#111512] border-stone-300'
            }`}
          >
            <Share2 className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => setActiveSideDrawer(activeSideDrawer === 'chat' ? null : 'chat')}
            aria-label="Toggle consultation room chat panel"
            aria-pressed={activeSideDrawer === 'chat'}
            className={`w-11 h-11 rounded-full flex items-center justify-center transition border ${
              activeSideDrawer === 'chat'
                ? 'bg-[#111512] text-white border-[#111512]'
                : 'bg-[#F7F7F3] hover:bg-[#ECECE5] text-[#111512] border-stone-300'
            }`}
          >
            <MessageSquare className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={onEndCall}
            className="px-4 h-11 rounded-full bg-red-700 hover:bg-red-800 text-white font-semibold text-xs inline-flex items-center gap-2 transition"
          >
            <PhoneOff className="w-4 h-4" aria-hidden="true" />
            <span>Leave Room</span>
          </button>
        </div>

        <div className="hidden sm:flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveSideDrawer(activeSideDrawer === 'docs' ? null : 'docs')}
            className={NYAYA_THEME.navTab(activeSideDrawer === 'docs')}
          >
            Case Files
          </button>
        </div>
      </div>

      {/* Explicit Sign-Off Confirmation Dialog */}
      {confirmSignOff && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-[#0F1210]/60 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="signoff-dialog-title"
        >
          <div className="w-full max-w-sm bg-[#F7F7F3] border border-stone-200 shadow-2xl rounded-2xl p-6 space-y-4 text-xs text-[#111512]">
            <h2 id="signoff-dialog-title" className="font-display text-base font-bold text-[#111512]">
              Confirm Completion &amp; Demo Escrow Release
            </h2>
            <p className="text-[#464D45] leading-relaxed">
              Are you satisfied with the delivered consultation or research memo from <strong className="text-[#111512]">{counselName}</strong>? Confirming marks this matter completed and updates the demo escrow ledger status to <strong>RELEASED</strong>.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmSignOff(false)}
                className={NYAYA_THEME.secondaryBtn}
              >
                Not Yet
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmSignOff(false);
                  onCompleteEscrow();
                }}
                className={NYAYA_THEME.primaryBtn}
              >
                Confirm Completion
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
