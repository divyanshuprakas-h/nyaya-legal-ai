import React, { useState, useEffect, useRef } from 'react';
import {
  Calendar,
  Video,
  Mic,
  MicOff,
  VideoOff,
  MonitorUp,
  PhoneOff,
  Send,
  ShieldCheck,
  Lock,
  Bell,
  Check,
  Download,
  FileText,
  LifeBuoy,
  KeyRound,
  AlertTriangle,
} from 'lucide-react';
import { LegalCase, AdvocateQuote } from '../../types';
import { AuthUser } from '../AuthModal';
import {
  ClientDocumentItem,
  ClientNotification,
  ConsultationItem,
} from './clientTypes';
import { ClientEmptyState, ConfirmDialog, NoticeBanner, StatusPill } from './ClientUI';

// ==========================================
// PAGE 10: CONSULTATIONS
// ==========================================

interface ConsultationsPageProps {
  consultations: ConsultationItem[];
  onOpenRoom: (caseId: string) => void;
  onReviewDocuments: () => void;
  onReschedule: (id: string, newDate: string, newTime: string) => void;
  onCancelConsultation: (id: string) => void;
}

export const ConsultationsPage: React.FC<ConsultationsPageProps> = ({
  consultations,
  onOpenRoom,
  onReviewDocuments,
  onReschedule,
  onCancelConsultation,
}) => {
  const [rescheduleTarget, setRescheduleTarget] = useState<ConsultationItem | null>(null);
  const [newDate, setNewDate] = useState('');
  const [newTime, setNewTime] = useState('16:00 IST');
  const [cancelTarget, setCancelTarget] = useState<ConsultationItem | null>(null);

  const upcoming = consultations.filter((c) => c.status !== 'COMPLETED' && c.status !== 'CANCELLED');
  const past = consultations.filter((c) => c.status === 'COMPLETED' || c.status === 'CANCELLED');

  const downloadIcs = (con: ConsultationItem) => {
    const dt = con.dateIso.replace(/-/g, '');
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//NYAYA//Client Consultation//EN',
      'BEGIN:VEVENT',
      `UID:${con.id}@nyaya.legal`,
      `DTSTART;VALUE=DATE:${dt}`,
      `SUMMARY:NYAYA Consultation — ${con.advocateName}`,
      `DESCRIPTION:Case: ${con.caseTitle} (${con.type}, ${con.localTime})`,
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nyaya-consultation-${con.id}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#111512]">Consultations</h1>
        <p className="text-sm text-[#4F564F]">
          Manage upcoming and past meetings. Only confirmed consultations unlock the live private room.
        </p>
      </div>

      {consultations.length === 0 ? (
        <ClientEmptyState
          icon={<Calendar className="w-5 h-5" />}
          title="No consultations scheduled"
          description="Request a consultation from an advocate profile or accept a proposal to unlock a private consultation room."
        />
      ) : (
        <>
          <section className="space-y-3">
            <h2 className="font-display text-lg font-bold text-[#111512]">Upcoming ({upcoming.length})</h2>
            {upcoming.length === 0 ? (
              <p className="text-xs text-[#596058]">No upcoming consultations.</p>
            ) : (
              upcoming.map((con) => (
                <div key={con.id} className="rounded-2xl bg-white border border-stone-200 p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusPill status={con.status} />
                        <span className="text-xs text-[#596058]">
                          {con.type} · {con.durationMin} min · Room: <strong className="text-[#111512]">{con.roomStatus}</strong>
                        </span>
                      </div>
                      <h3 className="font-display text-base font-bold text-[#111512]">
                        {con.advocateName} · {con.caseTitle}
                      </h3>
                      <div className="text-xs text-[#4F564F]">
                        {con.dateIso} at {con.localTime} · Preparation: {con.preparationStatus}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {con.status === 'CONFIRMED' && (
                        <button
                          type="button"
                          onClick={() => onOpenRoom(con.caseId)}
                          className="px-4 py-2 rounded-xl bg-[#C5F154] text-[#111512] font-bold text-xs hover:bg-[#d2f772] inline-flex items-center gap-1.5"
                        >
                          <Video className="w-3.5 h-3.5" />
                          <span>Open private room</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={onReviewDocuments}
                        className="px-3 py-2 rounded-xl bg-[#F7F7F3] border border-stone-300 text-xs font-semibold text-[#111512]"
                      >
                        Review shared docs ({con.sharedDocumentNames.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadIcs(con)}
                        className="px-3 py-2 rounded-xl bg-[#F7F7F3] border border-stone-300 text-xs font-semibold text-[#111512] inline-flex items-center gap-1"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Add to calendar</span>
                      </button>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-[#F7F7F3] border border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#434A45]">
                    <div>
                      <strong>Preparation &amp; shared files:</strong>{' '}
                      {con.sharedDocumentNames.length > 0
                        ? `Shared with advocate: ${con.sharedDocumentNames.join(', ')}`
                        : 'No files shared yet — keep key dates and questions ready.'}
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setRescheduleTarget(con);
                          setNewDate(con.dateIso);
                          setNewTime(con.localTime);
                        }}
                        className="font-semibold text-[#111512] hover:underline"
                      >
                        Reschedule
                      </button>
                      <button
                        type="button"
                        onClick={() => setCancelTarget(con)}
                        className="font-semibold text-red-700 hover:underline"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </section>

          {past.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-display text-lg font-bold text-[#111512]">Past &amp; cancelled ({past.length})</h2>
              <div className="space-y-2.5">
                {past.map((con) => (
                  <div key={con.id} className="rounded-xl bg-white border border-stone-200 p-4 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-[#111512]">
                        {con.advocateName} · {con.caseTitle}
                      </div>
                      <div className="text-xs text-[#596058]">
                        {con.dateIso} · {con.localTime}
                      </div>
                    </div>
                    <StatusPill status={con.status} />
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {rescheduleTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F1210]/60" role="dialog" aria-modal="true">
          <div className="w-full max-w-sm rounded-2xl bg-[#F7F7F3] border border-stone-200 p-5 space-y-3">
            <h3 className="font-display text-base font-bold text-[#111512]">Reschedule consultation</h3>
            <p className="text-xs text-[#596058]">Request a new slot with {rescheduleTarget.advocateName}. Status returns to Requested until confirmed.</p>
            <input
              type="date"
              value={newDate}
              onChange={(e) => setNewDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-white border border-stone-300 text-xs"
            />
            <input
              type="text"
              value={newTime}
              onChange={(e) => setNewTime(e.target.value)}
              placeholder="e.g., 16:00 IST"
              className="w-full px-3 py-2 rounded-xl bg-white border border-stone-300 text-xs"
            />
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setRescheduleTarget(null)} className="px-3 py-1.5 text-xs text-[#4F564F]">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onReschedule(rescheduleTarget.id, newDate, newTime);
                  setRescheduleTarget(null);
                }}
                className="px-4 py-1.5 rounded-xl bg-[#C5F154] text-[#111512] font-bold text-xs"
              >
                Save request
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel this consultation?"
        description={`Cancel your ${cancelTarget?.type} consultation with ${cancelTarget?.advocateName} on ${cancelTarget?.dateIso}?`}
        confirmLabel="Cancel consultation"
        destructive
        onCancel={() => setCancelTarget(null)}
        onConfirm={() => {
          if (cancelTarget) onCancelConsultation(cancelTarget.id);
          setCancelTarget(null);
        }}
      />
    </div>
  );
};

// ==========================================
// PAGE 11: PRIVATE CONSULTATION ROOM
// ==========================================

interface PrivateRoomPageProps {
  legalCase: LegalCase;
  quote: AdvocateQuote | null;
  sharedDocuments: ClientDocumentItem[];
  currentUserName: string;
  onEndAndReturnToCase: () => void;
}

export const PrivateRoomPage: React.FC<PrivateRoomPageProps> = ({
  legalCase,
  quote,
  sharedDocuments,
  currentUserName,
  onEndAndReturnToCase,
}) => {
  const [micOn, setMicOn] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const [screenOn, setScreenOn] = useState(false);
  const [mediaNotice, setMediaNotice] = useState<string>('Camera and microphone are off. Enable them when ready to speak.');
  const [roomMessages, setRoomMessages] = useState<Array<{ id: string; senderName: string; senderRole: string; content: string; createdAt: string }>>([]);
  const [msgInput, setMsgInput] = useState('');
  const [sending, setSending] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    let active = true;
    async function loadMessages() {
      try {
        const res = await fetch(`/api/cases/${legalCase.id}/room`);
        const data = await res.json();
        if (active && data.success) setRoomMessages(data.messages || []);
      } catch {}
    }
    loadMessages();
    const timer = setInterval(loadMessages, 5000);
    return () => {
      active = false;
      clearInterval(timer);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [legalCase.id]);

  const toggleMedia = async (kind: 'mic' | 'cam') => {
    const nextMic = kind === 'mic' ? !micOn : micOn;
    const nextCam = kind === 'cam' ? !camOn : camOn;
    if (!nextMic && !nextCam) {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      if (videoRef.current) videoRef.current.srcObject = null;
      setMicOn(false);
      setCamOn(false);
      setMediaNotice('Camera and microphone are off.');
      return;
    }
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setMediaNotice('Browser media permission is unavailable in this environment. You can still use persistent room chat.');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: nextMic, video: nextCam });
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = stream;
      if (videoRef.current && nextCam) {
        videoRef.current.srcObject = stream;
      }
      setMicOn(nextMic);
      setCamOn(nextCam);
      setMediaNotice(
        `${nextCam ? 'Camera on' : 'Camera off'} · ${nextMic ? 'Microphone active' : 'Microphone muted'}`
      );
    } catch {
      setMediaNotice('Camera/microphone permission denied or unavailable. Room chat remains active.');
    }
  };

  const handleSendRoomMsg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msgInput.trim() || sending) return;
    setSending(true);
    try {
      const res = await fetch(`/api/cases/${legalCase.id}/room/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: msgInput.trim() }),
      });
      const data = await res.json();
      if (data.success && data.message) {
        setRoomMessages((prev) => [...prev, data.message]);
        setMsgInput('');
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-white border border-stone-200 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#EAF4D3] text-[#24370A] font-semibold">
              <Lock className="w-3 h-3" /> Private case room
            </span>
            {quote && (
              <span className="inline-flex items-center gap-1 text-[#3B5611] font-medium">
                <ShieldCheck className="w-3.5 h-3.5" /> {quote.counselName} (Verified)
              </span>
            )}
          </div>
          <h1 className="font-display text-xl font-bold text-[#111512] mt-1">{legalCase.title}</h1>
          <p className="text-xs text-[#596058]">
            Participants with access: {currentUserName} (Client) and {quote?.counselName || 'Assigned Counsel'}. Secured via HTTPS/TLS transport (not end-to-end encrypted).
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            streamRef.current?.getTracks().forEach((t) => t.stop());
            onEndAndReturnToCase();
          }}
          className="px-4 py-2.5 rounded-xl bg-red-700 text-white text-xs font-bold hover:bg-red-800 inline-flex items-center gap-1.5 self-start"
        >
          <PhoneOff className="w-3.5 h-3.5" />
          <span>End meeting &amp; return to case</span>
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Video & Agenda */}
        <div className="xl:col-span-7 space-y-4">
          <div className="rounded-2xl bg-[#111512] text-white overflow-hidden border border-stone-800">
            <div className="aspect-video flex flex-col items-center justify-center p-6 text-center relative">
              {camOn ? (
                <video ref={videoRef} autoPlay muted playsInline className="w-full h-full object-cover rounded-xl" />
              ) : (
                <div className="space-y-2">
                  <VideoOff className="w-8 h-8 text-stone-400 mx-auto" />
                  <div className="text-sm font-semibold">Local video preview is off</div>
                  <div className="text-xs text-stone-300">{mediaNotice}</div>
                </div>
              )}
            </div>
            <div className="px-4 py-3 bg-[#191E1A] border-t border-white/10 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => toggleMedia('mic')}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 ${
                  micOn ? 'bg-[#C5F154] text-[#111512]' : 'bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                {micOn ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                <span>{micOn ? 'Mic on' : 'Mic off'}</span>
              </button>
              <button
                type="button"
                onClick={() => toggleMedia('cam')}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 ${
                  camOn ? 'bg-[#C5F154] text-[#111512]' : 'bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                {camOn ? <Video className="w-3.5 h-3.5" /> : <VideoOff className="w-3.5 h-3.5" />}
                <span>{camOn ? 'Camera on' : 'Camera off'}</span>
              </button>
              <button
                type="button"
                onClick={() => setScreenOn((v) => !v)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 ${
                  screenOn ? 'bg-[#C5F154] text-[#111512]' : 'bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                <MonitorUp className="w-3.5 h-3.5" />
                <span>{screenOn ? 'Screen share ready' : 'Share screen'}</span>
              </button>
            </div>
          </div>

          <div className="rounded-2xl bg-white border border-stone-200 p-5 space-y-3">
            <h2 className="font-display text-sm font-bold text-[#111512]">Agenda &amp; shared documents only</h2>
            <p className="text-xs text-[#464D45] leading-relaxed">{legalCase.summary}</p>
            <div className="pt-2 border-t border-stone-200">
              <div className="text-xs font-semibold text-[#111512] mb-1.5">
                Documents you chose to share ({sharedDocuments.length})
              </div>
              {sharedDocuments.length === 0 ? (
                <p className="text-xs text-[#596058]">No documents were shared into this room.</p>
              ) : (
                <ul className="space-y-1">
                  {sharedDocuments.map((d) => (
                    <li key={d.id} className="text-xs text-[#2F3630] inline-flex items-center gap-1.5 mr-3">
                      <FileText className="w-3.5 h-3.5 text-[#3B5611]" />
                      <span>{d.name}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>

        {/* Persistent Room Chat */}
        <div className="xl:col-span-5 rounded-2xl bg-white border border-stone-200 flex flex-col overflow-hidden max-h-[540px]">
          <div className="px-4 py-3 bg-[#F7F7F3] border-b border-stone-200 text-xs font-bold text-[#111512]">
            Persistent room messages
          </div>
          <div className="flex-1 p-4 space-y-3 overflow-y-auto bg-[#F7F7F3]/40">
            {roomMessages.length === 0 ? (
              <p className="text-xs text-[#596058]">No messages in this room yet. Say hello or share a clarification.</p>
            ) : (
              roomMessages.map((m) => (
                <div key={m.id} className="p-3 rounded-xl bg-white border border-stone-200 space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-[#596058]">
                    <strong className="text-[#111512]">{m.senderName}</strong>
                    <span>{new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · Sent</span>
                  </div>
                  <p className="text-xs text-[#111512] leading-relaxed">{m.content}</p>
                </div>
              ))
            )}
          </div>
          <form onSubmit={handleSendRoomMsg} className="p-3 border-t border-stone-200 bg-white flex gap-2">
            <input
              type="text"
              value={msgInput}
              onChange={(e) => setMsgInput(e.target.value)}
              placeholder="Write a message to this private room..."
              aria-label="Room message"
              className="flex-1 px-3 py-2 rounded-xl bg-[#F7F7F3] border border-stone-300 text-xs text-[#111512]"
            />
            <button
              type="submit"
              disabled={!msgInput.trim() || sending}
              className="px-3.5 py-2 rounded-xl bg-[#C5F154] text-[#111512] font-bold text-xs disabled:opacity-50 inline-flex items-center gap-1"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

// ==========================================
// PAGE 12: NOTIFICATIONS & ACTIVITY
// ==========================================

interface NotificationsPageProps {
  notifications: ClientNotification[];
  prefs: { proposals: boolean; consultations: boolean; documents: boolean };
  onTogglePref: (key: 'proposals' | 'consultations' | 'documents') => void;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
}

export const NotificationsPage: React.FC<NotificationsPageProps> = ({
  notifications,
  prefs,
  onTogglePref,
  onMarkRead,
  onMarkAllRead,
}) => (
  <div className="max-w-4xl mx-auto space-y-6">
    <div className="flex items-center justify-between gap-3">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#111512]">Notifications &amp; activity</h1>
        <p className="text-sm text-[#4F564F]">Factual updates on proposals, consultations, and documents.</p>
      </div>
      <button
        type="button"
        onClick={onMarkAllRead}
        className="px-3.5 py-2 rounded-xl bg-white border border-stone-300 text-xs font-semibold text-[#111512] hover:bg-stone-100"
      >
        Mark all as read
      </button>
    </div>

    <div className="rounded-2xl bg-white border border-stone-200 p-5 space-y-3">
      <h2 className="font-display text-sm font-bold text-[#111512]">Notification preferences</h2>
      <div className="flex flex-wrap gap-4 text-xs text-[#2F3630]">
        {(
          [
            ['proposals', 'New proposals'],
            ['consultations', 'Consultation updates'],
            ['documents', 'Document extraction updates'],
          ] as const
        ).map(([key, label]) => (
          <label key={key} className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={prefs[key]}
              onChange={() => onTogglePref(key)}
              className="h-4 w-4 rounded border-stone-300 text-[#111512]"
            />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </div>

    <div className="space-y-2.5">
      {notifications.map((n) => (
        <div
          key={n.id}
          className={`rounded-2xl border p-4 flex items-start justify-between gap-3 ${
            n.read ? 'bg-white border-stone-200' : 'bg-[#F3F6EC] border-[#DCE7C5]'
          }`}
        >
          <div className="flex items-start gap-3">
            <Bell className="w-4 h-4 text-[#3B5611] shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-semibold text-[#111512]">{n.title}</div>
              <p className="text-xs text-[#464D45] mt-0.5 leading-relaxed">{n.detail}</p>
              {n.sourceNote && (
                <p className="text-[11px] text-[#3B5611] mt-1">
                  Source: {n.sourceNote} — verify any deadline directly with a qualified advocate.
                </p>
              )}
              <div className="text-[11px] text-[#596058] mt-1">{n.timestamp}</div>
            </div>
          </div>
          {!n.read && (
            <button
              type="button"
              onClick={() => onMarkRead(n.id)}
              className="px-2.5 py-1 rounded-lg bg-white border border-stone-300 text-[11px] font-semibold text-[#111512] shrink-0 inline-flex items-center gap-1"
            >
              <Check className="w-3 h-3" />
              <span>Read</span>
            </button>
          )}
        </div>
      ))}
    </div>
  </div>
);

// ==========================================
// PAGE 13: PROFILE, PRIVACY & HELP
// ==========================================

interface ProfilePrivacyHelpPageProps {
  user: AuthUser;
  cases: LegalCase[];
  documents: ClientDocumentItem[];
  sessionKeepSignedIn: boolean;
}

export const ProfilePrivacyHelpPage: React.FC<ProfilePrivacyHelpPageProps> = ({
  user,
  cases,
  documents,
  sessionKeepSignedIn,
}) => {
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [pwMsg, setPwMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [supportTopic, setSupportTopic] = useState('Privacy or account help');
  const [supportMsg, setSupportMsg] = useState('');
  const [supportStatus, setSupportStatus] = useState<string | null>(null);

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMsg(null);
    const res = await fetch('/api/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword: curPw, newPassword: newPw }),
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      setPwMsg({ type: 'error', text: data.error?.message || 'Unable to update password.' });
      return;
    }
    setCurPw('');
    setNewPw('');
    setPwMsg({ type: 'success', text: 'Password updated. All other sessions were signed out.' });
  };

  const handleExportData = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      account: { id: user.id, fullName: user.full_name, email: user.email, role: user.role },
      cases,
      documents: documents.map((d) => ({ id: d.id, name: d.name, caseTitle: d.caseTitle, sharingStatus: d.sharingStatus })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nyaya-client-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSupportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supportMsg.trim()) return;
    const res = await fetch('/api/support', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: user.full_name,
        email: user.email,
        topic: supportTopic,
        message: supportMsg.trim(),
      }),
    });
    const data = await res.json();
    if (res.ok && data.success) {
      setSupportMsg('');
      setSupportStatus('Support request submitted. Our team will respond via email.');
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#111512]">Profile, privacy &amp; help</h1>
        <p className="text-sm text-[#4F564F]">Account details, session policy, data export, and urgent legal aid contacts.</p>
      </div>

      {/* Profile & Session */}
      <section className="rounded-2xl bg-white border border-stone-200 p-6 space-y-4">
        <h2 className="font-display text-lg font-bold text-[#111512]">Account &amp; session</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-[#F7F7F3] border border-stone-200">
            <div className="text-[#596058]">Full name</div>
            <div className="font-semibold text-[#111512] mt-0.5">{user.full_name}</div>
          </div>
          <div className="p-3 rounded-xl bg-[#F7F7F3] border border-stone-200">
            <div className="text-[#596058]">Email &amp; sign-in method</div>
            <div className="font-semibold text-[#111512] mt-0.5">
              {user.email} ({user.auth_provider || 'password'})
            </div>
          </div>
        </div>
        <div className="text-xs text-[#464D45]">
          <strong>Active session policy:</strong>{' '}
          {sessionKeepSignedIn
            ? 'Extended (“Keep me signed in”): up to 30 days max, 7-day inactivity timeout.'
            : 'Standard: up to 24 hours max, 2-hour inactivity timeout.'}{' '}
          Stored in HttpOnly cookies with automatic token rotation.
        </div>

        {user.auth_provider !== 'google' && (
          <form onSubmit={handlePasswordChange} className="pt-3 border-t border-stone-200 space-y-3">
            <div className="text-xs font-semibold text-[#111512] inline-flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5" />
              <span>Change password</span>
            </div>
            {pwMsg && <NoticeBanner tone={pwMsg.type === 'success' ? 'success' : 'error'}>{pwMsg.text}</NoticeBanner>}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="password"
                required
                value={curPw}
                onChange={(e) => setCurPw(e.target.value)}
                placeholder="Current password"
                className="px-3 py-2 rounded-xl bg-[#F7F7F3] border border-stone-300 text-xs"
              />
              <input
                type="password"
                required
                minLength={8}
                value={newPw}
                onChange={(e) => setNewPw(e.target.value)}
                placeholder="New password (min 8 chars)"
                className="px-3 py-2 rounded-xl bg-[#F7F7F3] border border-stone-300 text-xs"
              />
            </div>
            <button type="submit" className="px-4 py-2 rounded-xl bg-[#111512] text-white text-xs font-semibold">
              Update password
            </button>
          </form>
        )}
      </section>

      {/* Data Access & Export */}
      <section className="rounded-2xl bg-white border border-stone-200 p-6 space-y-3">
        <h2 className="font-display text-lg font-bold text-[#111512]">Your data &amp; privacy controls</h2>
        <p className="text-xs text-[#464D45] leading-relaxed">
          Private drafts, transcripts, and unshared documents are never visible to advocates. You can delete individual cases from My cases or export a copy of your workspace data below.
        </p>
        <button
          type="button"
          onClick={handleExportData}
          className="px-4 py-2 rounded-xl bg-[#ECECE5] border border-stone-300 text-xs font-semibold text-[#111512] inline-flex items-center gap-1.5"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export my workspace data (JSON)</span>
        </button>
      </section>

      {/* Urgent Help (Separated from AI) */}
      <section className="rounded-2xl bg-amber-50/70 border border-amber-200 p-6 space-y-2">
        <div className="flex items-center gap-2 font-display text-base font-bold text-amber-950">
          <AlertTriangle className="w-4 h-4" />
          <span>Need urgent help? (Separate from AI assistant)</span>
        </div>
        <p className="text-xs text-amber-950 leading-relaxed">
          If you are facing an immediate safety threat, arrest, or urgent court deadline, do not rely on the AI assistant. Contact local emergency services (<strong>112</strong>), the National Legal Services Authority (<strong>NALSA helpline 15100</strong>), Women Helpline (<strong>181</strong>), or Cyber Crime Helpline (<strong>1930</strong>).
        </p>
      </section>

      {/* Support & Grievance */}
      <section className="rounded-2xl bg-white border border-stone-200 p-6 space-y-3">
        <h2 className="font-display text-base font-bold text-[#111512] inline-flex items-center gap-2">
          <LifeBuoy className="w-4 h-4 text-[#3B5611]" />
          <span>Support &amp; Grievance Officer</span>
        </h2>
        <p className="text-xs text-[#596058]">
          Grievance Officer: NyayaFlow Governance Desk · Email: grievance@nyaya.legal · Response within 48 business hours.
        </p>
        {supportStatus && <NoticeBanner tone="success">{supportStatus}</NoticeBanner>}
        <form onSubmit={handleSupportSubmit} className="space-y-3">
          <input
            type="text"
            value={supportTopic}
            onChange={(e) => setSupportTopic(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-[#F7F7F3] border border-stone-300 text-xs"
          />
          <textarea
            rows={3}
            required
            value={supportMsg}
            onChange={(e) => setSupportMsg(e.target.value)}
            placeholder="Describe your privacy, account, or platform question..."
            className="w-full p-3 rounded-xl bg-[#F7F7F3] border border-stone-300 text-xs"
          />
          <button type="submit" className="px-4 py-2 rounded-xl bg-[#C5F154] text-[#111512] font-bold text-xs">
            Send support request
          </button>
        </form>
      </section>
    </div>
  );
};
