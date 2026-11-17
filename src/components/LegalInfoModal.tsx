import React, { useState, useEffect } from 'react';
import {
  X,
  ShieldCheck,
  AlertTriangle,
  Lock,
  Scale,
  FileText,
  Mail,
  CheckCircle2,
  Loader2,
  PhoneCall,
} from 'lucide-react';
import { LegalInfoTopic } from '../types';

interface LegalInfoModalProps {
  topic: LegalInfoTopic | null;
  onClose: () => void;
  onChangeTopic: (topic: LegalInfoTopic) => void;
}

const TOPICS: { id: LegalInfoTopic; label: string; icon: React.ReactNode }[] = [
  { id: 'disclaimer', label: 'AI & Legal Disclaimer', icon: <AlertTriangle className="w-3.5 h-3.5" /> },
  { id: 'privacy', label: 'Privacy & Data Rights', icon: <Lock className="w-3.5 h-3.5" /> },
  { id: 'terms', label: 'Role Boundaries & Terms', icon: <Scale className="w-3.5 h-3.5" /> },
  { id: 'escrow', label: 'Escrow & Fees (Demo)', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
  { id: 'grievance', label: 'Grievance Policy', icon: <FileText className="w-3.5 h-3.5" /> },
  { id: 'contact', label: 'Contact & Support', icon: <Mail className="w-3.5 h-3.5" /> },
];

export const LegalInfoModal: React.FC<LegalInfoModalProps> = ({
  topic,
  onClose,
  onChangeTopic,
}) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [supportCategory, setSupportCategory] = useState('General Question');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitStatus, setSubmitStatus] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!topic) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [topic, onClose]);

  if (!topic) return null;

  const handleSupportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitStatus(null);
    if (name.trim().length < 2 || !email.includes('@') || message.trim().length < 10) {
      setSubmitStatus({
        type: 'error',
        text: 'Please provide your name, a valid email address, and at least 10 characters explaining your request.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, topic: supportCategory, message }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || 'Submission failed.');
      setSubmitStatus({
        type: 'success',
        text: `Request logged (${data.ticketId}). In this prototype build, requests are recorded in the local SQLite support log rather than external email dispatch.`,
      });
      setMessage('');
    } catch (err: any) {
      setSubmitStatus({ type: 'error', text: err.message || 'Unable to submit request.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-info-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-[#111216] border border-white/15 rounded-xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden text-white shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-4 shrink-0 bg-[#14161b]">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-sky-400">
              NYAYA Legal Information & Prototype Disclosures
            </span>
            <h2 id="legal-info-title" className="text-lg font-bold text-white mt-0.5">
              {TOPICS.find((t) => t.id === topic)?.label}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close legal information dialog"
            className="p-2 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Pills */}
        <div className="px-5 py-2.5 border-b border-white/10 bg-[#0d0e12] flex flex-wrap gap-1.5 shrink-0">
          {TOPICS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onChangeTopic(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                topic === t.id
                  ? 'bg-white text-black'
                  : 'bg-white/5 text-white/70 hover:bg-white/10 hover:text-white'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4 text-sm text-white/80 leading-relaxed">
          {topic === 'disclaimer' && (
            <>
              <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-100">
                <p className="font-semibold text-amber-300 mb-1">Not Formal Legal Advice or Attorney Solicitation</p>
                <p>
                  NYAYA is a legal-information and workflow prototype. AI-generated summaries, statutory tags, risk labels, and voice briefings are automated educational aids only. They are <strong>not formal legal advice</strong>, do not create an advocate-client relationship, and may contain omissions depending on facts not entered.
                </p>
              </div>
              <div className="space-y-2">
                <h3 className="text-white font-semibold">What the AI Assistant Can &amp; Cannot Do</h3>
                <ul className="list-disc pl-5 space-y-1.5 text-white/75">
                  <li><strong>Can:</strong> Summarize uploaded PDF/DOCX/TXT notices in plain language, flag commonly related statutes (e.g., BNS 2023, BNSS 2023, NI Act 138, RERA), and outline general statutory limitation ranges.</li>
                  <li><strong>Cannot:</strong> Represent you before any court/tribunal, replace advice from a Bar Council enrolled Advocate, verify undisclosed facts, or guarantee any case outcome (such as bail, acquittal, or quashing an FIR).</li>
                </ul>
              </div>
              <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/25 flex items-start gap-3">
                <PhoneCall className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-rose-300">Urgent Situations &amp; Emergency Helplines (India)</p>
                  <p className="text-xs text-white/75 mt-1">
                    If you face immediate physical danger, imminent arrest, police detention, or a court filing deadline within 48 hours, contact a qualified Advocate immediately rather than waiting for marketplace proposals. National Emergency: <strong>112</strong> | Cyber Crime: <strong>1930</strong> | Free Legal Aid (NALSA): <strong>15100</strong>.
                  </p>
                </div>
              </div>
            </>
          )}

          {topic === 'privacy' && (
            <>
              <p>
                <strong>Prototype Data Architecture:</strong> NYAYA stores accounts, cases, extracted document text, quotes, and consultation messages in a local SQLite database on the application server.
              </p>
              <div className="space-y-2">
                <h3 className="text-white font-semibold">Who Sees Case Details &amp; Uploads</h3>
                <ul className="list-disc pl-5 space-y-1.5 text-white/75">
                  <li><strong>Before Publishing:</strong> Voice transcripts and uploaded documents remain private to your client workspace until you review the pre-publish screen and explicitly consent to publish.</li>
                  <li><strong>On the Discovery Radar:</strong> Enrolled Advocates and Verified Student Interns see your case title, city/jurisdiction, category, urgency, redacted narrative, and attachments. Your full name is masked unless/until you accept a provider&apos;s proposal.</li>
                  <li><strong>PII Masking Helper:</strong> Enable automatic masking during case creation to strip Aadhaar numbers, PANs, phone numbers, and email IDs from public Radar previews. Always double-check PDFs you attach, as scanned PDFs are harder to auto-redact.</li>
                  <li><strong>Voice &amp; AI Providers:</strong> Browser speech recognition uses your browser&apos;s Web Speech API. If external Gemini/OpenAI API keys are configured by an Admin or in client settings, prompts and document excerpts are sent to that provider.</li>
                  <li><strong>Access &amp; Deletion:</strong> Clients can remove unattached uploaded documents and delete unassigned <code>OPEN_FOR_QUOTES</code> cases directly in the workspace.</li>
                </ul>
              </div>
            </>
          )}

          {topic === 'terms' && (
            <>
              <h3 className="text-white font-semibold">Strict Role Boundaries Under Indian Practice Norms</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-4 rounded-xl bg-white/5 border border-white/10">
                  <div className="text-xs font-semibold uppercase tracking-wider text-sky-400 mb-1">
                    Enrolled Advocates (Bar Council KYC)
                  </div>
                  <p className="text-xs text-white/75">
                    Eligible to offer formal legal consultations, written legal notice replies, procedural advice, and agreed drafting/representation services after Admin reviews Bar Council enrollment details.
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-white/5 border border-white/10">
                  <div className="text-xs font-semibold uppercase tracking-wider text-amber-300 mb-1">
                    Law Student Interns (Academic Cap ₹999)
                  </div>
                  <p className="text-xs text-white/75">
                    Restricted strictly to <strong>supervised preliminary academic research memos</strong> (statute summaries, public precedent roundups, and timeline indexing). Students are blocked server-side and client-side from quoting over ₹999 or offering legal representation, court appearances, or formal legal advice.
                  </p>
                </div>
              </div>
              <p className="text-xs text-white/65">
                Platform KYC verification indicates an Admin reviewed the user-supplied Bar Council or University ID in this prototype database. It does not substitute for official State Bar Council roll verification. Admin account creation is disabled on public signup routes.
              </p>
            </>
          )}

          {topic === 'escrow' && (
            <>
              <div className="p-4 rounded-xl bg-sky-500/10 border border-sky-500/30 text-sky-100">
                <p className="font-semibold text-sky-300 mb-1">Demo Escrow Simulation Notice</p>
                <p className="text-xs">
                  This application is currently running in <strong>prototype demo mode</strong>. No real UPI, card, Razorpay, or banking payment gateway is connected. Selecting a proposal records a <strong>Demo Escrow Simulation</strong> entry in SQLite so you can test the full workflow safely without transferring real funds.
                </p>
              </div>
              <h3 className="text-white font-semibold">Planned Production Escrow &amp; Fee Structure</h3>
              <ul className="list-disc pl-5 space-y-1.5 text-white/75">
                <li><strong>Fee Breakdown (BCI Rule 36 Compliant):</strong> 100% of the quoted professional fee is allocated directly to the counsel without commission cuts. The platform charges a flat <strong>₹99 technology and escrow facilitation fee</strong> disclosed line-by-line before confirmation.</li>
                <li><strong>Hold &amp; Release Rules:</strong> Funds recorded as held are released only when the client clicks <em>Mark Complete &amp; Release Escrow</em> after reviewing the consultation or research memo.</li>
                <li><strong>Disputes &amp; Refunds:</strong> If a provider misses the stated turnaround deadline or fails to deliver agreed scope, a matter can be flagged for Admin dispute review (simulated in Admin Console with mandatory written audit log).</li>
                <li><strong>Consultation Video Room:</strong> Note that the room currently uses local browser camera preview plus persistent SQLite room chat rather than live multi-party encrypted WebRTC server relaying.</li>
              </ul>
            </>
          )}

          {topic === 'grievance' && (
            <>
              <h3 className="text-white font-semibold">Grievance Officer &amp; Complaint Handling</h3>
              <p className="text-white/75">
                If you encounter inaccurate statutory citations, unauthorized legal advice, suspected KYC misrepresentation, privacy exposure, or a fee dispute, you can report the issue using the Contact &amp; Support tab or via our prototype grievance intake.
              </p>
              <div className="p-4 rounded-xl bg-white/5 border border-white/10 text-xs space-y-1.5">
                <div><strong>Grievance Desk (Prototype):</strong> grievance@nyaya.legal (support form logs to SQLite database)</div>
                <div><strong>Acknowledgement Target:</strong> Within 24 hours (production target) / recorded immediately in prototype audit queue</div>
                <div><strong>Resolution Target:</strong> Within 15 days under Information Technology (Intermediary Guidelines) norms</div>
                <div><strong>Admin Accountability:</strong> Every KYC verification/rejection and escrow override requires a written reason recorded in the immutable Admin Audit Log.</div>
              </div>
            </>
          )}

          {topic === 'contact' && (
            <form onSubmit={handleSupportSubmit} className="space-y-3.5">
              <p className="text-xs text-white/65">
                Send a privacy removal request, legal accuracy correction, or grievance report. Submissions are stored directly in the backend database (<code>POST /api/support</code>).
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="support-name" className="block text-xs font-medium text-white/80 mb-1">
                    Your Name *
                  </label>
                  <input
                    id="support-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Full name"
                    required
                    className="w-full px-3 py-2 bg-black/50 border border-white/15 rounded-lg text-sm text-white focus:border-sky-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="support-email" className="block text-xs font-medium text-white/80 mb-1">
                    Email Address *
                  </label>
                  <input
                    id="support-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    required
                    className="w-full px-3 py-2 bg-black/50 border border-white/15 rounded-lg text-sm text-white focus:border-sky-400 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="support-topic" className="block text-xs font-medium text-white/80 mb-1">
                  Topic
                </label>
                <select
                  id="support-topic"
                  value={supportCategory}
                  onChange={(e) => setSupportCategory(e.target.value)}
                  className="w-full px-3 py-2 bg-black/50 border border-white/15 rounded-lg text-sm text-white focus:border-sky-400 focus:outline-none"
                >
                  <option value="General Question">General Question</option>
                  <option value="Legal Accuracy Correction">Report Legal Citation Issue</option>
                  <option value="Privacy / PII Deletion">Request Data / PII Removal</option>
                  <option value="Grievance / Provider Dispute">Grievance / Provider Dispute</option>
                </select>
              </div>
              <div>
                <label htmlFor="support-msg" className="block text-xs font-medium text-white/80 mb-1">
                  Message *
                </label>
                <textarea
                  id="support-msg"
                  rows={4}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Describe your question, case ID (if applicable), or statutory section to review..."
                  required
                  className="w-full px-3 py-2 bg-black/50 border border-white/15 rounded-lg text-sm text-white focus:border-sky-400 focus:outline-none resize-none"
                />
              </div>

              {submitStatus && (
                <div
                  role="alert"
                  className={`p-3 rounded-lg text-xs flex items-start gap-2 ${
                    submitStatus.type === 'success'
                      ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-200'
                      : 'bg-rose-500/15 border border-rose-500/30 text-rose-200'
                  }`}
                >
                  {submitStatus.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <span>{submitStatus.text}</span>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-lg bg-white text-black font-semibold text-xs hover:bg-neutral-200 transition disabled:opacity-50 inline-flex items-center gap-2"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Submit Support / Grievance Request</span>
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Footer action bar */}
        <div className="px-5 py-3 border-t border-white/10 bg-[#14161b] flex items-center justify-between text-xs text-white/50 shrink-0">
          <span>Prototype Environment — verify critical statutory advice with a qualified Advocate</span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg border border-white/20 text-white hover:bg-white/10 font-medium transition"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
