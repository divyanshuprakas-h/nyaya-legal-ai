import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  UploadCloud,
  CheckCircle2,
  AlertTriangle,
  Eye,
  Trash2,
  FileText,
  Loader2,
  Shield,
  ArrowLeft,
} from 'lucide-react';
import { CaseUrgency, LegalCase, LegalDocument } from '../types';
import { CASE_DOMAINS, maskPiiText } from '../data/statutes';

interface CreateCaseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreateCase: (
    newCase: Omit<LegalCase, 'id' | 'createdAt' | 'status' | 'quotes' | 'clientName'> & {
      consentAccepted: boolean;
    }
  ) => Promise<void> | void;
  onFileUpload: (files: FileList | File[]) => Promise<{ ok: boolean; error?: string } | void>;
  isUploading: boolean;
  attachedDocuments?: LegalDocument[];
  onRemoveDocument?: (docId: string) => void;
}

export const CreateCaseModal: React.FC<CreateCaseModalProps> = ({
  isOpen,
  onClose,
  onCreateCase,
  onFileUpload,
  isUploading,
  attachedDocuments = [],
  onRemoveDocument,
}) => {
  const [step, setStep] = useState<1 | 2>(1);
  const [title, setTitle] = useState('');
  const [clientCity, setClientCity] = useState('New Delhi');
  const [domain, setDomain] = useState<string>(CASE_DOMAINS[0]);
  const [incidentDate, setIncidentDate] = useState('');
  const [urgency, setUrgency] = useState<CaseUrgency>('STANDARD');
  const [narrative, setNarrative] = useState('');
  const [piiRedacted, setPiiRedacted] = useState(true);
  const [consentAccepted, setConsentAccepted] = useState(false);

  const [formError, setFormError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setStep(1);
    setConsentAccepted(false);
    setFormError(null);
    setUploadError(null);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleFileChange = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploadError(null);

    for (const file of Array.from(fileList)) {
      if (file.size > 25 * 1024 * 1024) {
        setUploadError(`"${file.name}" exceeds the 25 MB file size limit.`);
        return;
      }
      const lower = file.name.toLowerCase();
      if (!['.pdf', '.docx', '.txt', '.md'].some((ext) => lower.endsWith(ext))) {
        setUploadError(`"${file.name}" is unsupported. Accepted formats: PDF, DOCX, TXT, MD.`);
        return;
      }
    }

    const res = await onFileUpload(fileList);
    if (res && 'ok' in res && !res.ok) {
      setUploadError(res.error || 'Upload failed.');
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleProceedToReview = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (title.trim().length < 8) {
      setFormError('Case title must be at least 8 characters long.');
      return;
    }
    if (clientCity.trim().length < 2) {
      setFormError('Please specify the city or jurisdiction.');
      return;
    }
    if (narrative.trim().length < 20) {
      setFormError('Please describe the facts in at least 20 characters so providers can give accurate proposals.');
      return;
    }
    setStep(2);
  };

  const previewTitle = piiRedacted ? maskPiiText(title.trim()) : title.trim();
  const previewNarrative = piiRedacted ? maskPiiText(narrative.trim()) : narrative.trim();

  const getCitationsForDomain = (dom: string) => {
    if (dom.includes('Criminal')) {
      return ['BNS Section 316 (IPC 406)', 'BNS Section 318 (IPC 420)', 'BNSS Section 35(3) (CrPC 41A)'];
    }
    if (dom.includes('138')) {
      return ['NI Act Sections 138 & 142', 'Limitation: 30d Notice / 15d Pay / 1m Filing'];
    }
    if (dom.includes('RERA')) {
      return ['RERA Section 18', 'Transfer of Property Act Section 106'];
    }
    return ['Indian Contract Act Sections 27, 74 & 124', 'Consumer Protection Act Section 69'];
  };

  const handleFinalPublish = async () => {
    if (!consentAccepted) {
      setFormError('Please tick the disclosure and consent checkbox before publishing.');
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      await onCreateCase({
        title: previewTitle,
        clientCity: clientCity.trim(),
        domain,
        incidentDate: incidentDate || undefined,
        urgency,
        piiRedacted,
        consentAccepted: true,
        summary: previewNarrative.slice(0, 240) + (previewNarrative.length > 240 ? '...' : ''),
        fullNarrative: previewNarrative,
        statutoryCitations: getCitationsForDomain(domain),
        complexity: urgency === 'URGENT' ? 3 : 2,
        documents: attachedDocuments,
      });
      setTitle('');
      setNarrative('');
      setIncidentDate('');
      onClose();
    } catch (err: any) {
      setFormError(err?.message || 'Unable to publish case.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="publish-case-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-xl bg-[#111318] border border-white/15 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between bg-[#151820] shrink-0">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-400">
              Step {step} of 2 &bull; {step === 1 ? 'Case Facts & Attachments' : 'Privacy Review & Consent'}
            </div>
            <h2 id="publish-case-title" className="text-base sm:text-lg font-bold text-white mt-0.5">
              {step === 1 ? 'Prepare Case Brief for Counsel Proposals' : 'Review What Becomes Visible'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close publish case dialog"
            className="p-2 text-white/60 hover:text-white rounded-lg hover:bg-white/10 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-4 text-sm text-white/85 flex-1">
          {formError && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-200 text-xs flex items-start gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{formError}</span>
            </div>
          )}

          {step === 1 ? (
            <form id="case-step-1-form" onSubmit={handleProceedToReview} className="space-y-4">
              <div>
                <label htmlFor="case-title-input" className="block text-xs font-medium text-white/80 mb-1">
                  Case Headline (Avoid full names or IDs) *
                </label>
                <input
                  id="case-title-input"
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Received Section 138 cheque bounce demand notice for ₹3.5L"
                  className="w-full bg-black/50 border border-white/15 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-white/35 focus:outline-none focus:border-sky-400"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="case-city-input" className="block text-xs font-medium text-white/80 mb-1">
                    City / Jurisdiction *
                  </label>
                  <input
                    id="case-city-input"
                    type="text"
                    required
                    value={clientCity}
                    onChange={(e) => setClientCity(e.target.value)}
                    placeholder="e.g., Mumbai, New Delhi, Bengaluru"
                    className="w-full bg-black/50 border border-white/15 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-sky-400"
                  />
                </div>

                <div>
                  <label htmlFor="case-domain-select" className="block text-xs font-medium text-white/80 mb-1">
                    Category *
                  </label>
                  <select
                    id="case-domain-select"
                    value={domain}
                    onChange={(e) => setDomain(e.target.value)}
                    className="w-full bg-black/50 border border-white/15 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-sky-400"
                  >
                    {CASE_DOMAINS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="case-date-input" className="block text-xs font-medium text-white/80 mb-1">
                    Relevant Notice / Incident Date (For limitation check)
                  </label>
                  <input
                    id="case-date-input"
                    type="date"
                    value={incidentDate}
                    onChange={(e) => setIncidentDate(e.target.value)}
                    className="w-full bg-black/50 border border-white/15 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-sky-400"
                  />
                </div>

                <div>
                  <label htmlFor="case-urgency-select" className="block text-xs font-medium text-white/80 mb-1">
                    Urgency Level
                  </label>
                  <select
                    id="case-urgency-select"
                    value={urgency}
                    onChange={(e) => setUrgency(e.target.value as CaseUrgency)}
                    className="w-full bg-black/50 border border-white/15 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-sky-400"
                  >
                    <option value="STANDARD">Standard Review</option>
                    <option value="TIME_SENSITIVE">Time-Sensitive (7–30 day deadline)</option>
                    <option value="URGENT">Urgent (Court/Police deadline &lt; 7 days)</option>
                  </select>
                </div>
              </div>

              {urgency === 'URGENT' && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-200">
                  <strong>Urgent Notice:</strong> If you face immediate arrest or an imminent court deadline (&lt; 48h), seek direct counsel immediately rather than waiting exclusively for online quotes.
                </div>
              )}

              <div>
                <label htmlFor="case-narrative-input" className="block text-xs font-medium text-white/80 mb-1">
                  Factual Background &amp; Questions *
                </label>
                <textarea
                  id="case-narrative-input"
                  required
                  rows={4}
                  value={narrative}
                  onChange={(e) => setNarrative(e.target.value)}
                  placeholder="Describe what happened, notice dates, amounts involved, and whether you want an Advocate consultation or a Law Student research memo..."
                  className="w-full bg-black/50 border border-white/15 rounded-xl p-3.5 text-sm text-white placeholder-white/35 focus:outline-none focus:border-sky-400 resize-none"
                />
              </div>

              {/* Privacy Auto-Redaction Toggle */}
              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-white/[0.03] border border-white/10 cursor-pointer">
                <input
                  type="checkbox"
                  checked={piiRedacted}
                  onChange={(e) => setPiiRedacted(e.target.checked)}
                  className="mt-1 rounded border-white/30 bg-black text-sky-500 focus:ring-sky-400"
                />
                <span className="text-xs text-white/80 leading-relaxed">
                  <strong>Auto-mask personal identifiers (Recommended):</strong> Automatically strips Aadhaar numbers, PANs, email addresses, and Indian mobile numbers from public Discovery Radar previews.
                </span>
              </label>

              {/* Upload Zone */}
              <div className="space-y-2">
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={(e) => handleFileChange(e.target.files)}
                  multiple
                  accept=".pdf,.docx,.txt,.md"
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isUploading}
                  className="w-full border border-dashed border-white/20 hover:border-sky-400/60 rounded-xl p-3.5 text-center transition flex flex-col items-center justify-center gap-1 text-white/75 hover:text-white bg-black/40"
                >
                  <div className="inline-flex items-center gap-2 text-xs font-semibold">
                    {isUploading ? (
                      <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
                    ) : (
                      <UploadCloud className="w-4 h-4 text-sky-400" />
                    )}
                    <span>{isUploading ? 'Uploading & checking statutory signals...' : 'Attach Supporting Notices (Optional)'}</span>
                  </div>
                  <span className="text-[11px] text-white/50">
                    Accepted: PDF, DOCX, TXT, MD &bull; Max 25 MB per file
                  </span>
                </button>

                {uploadError && (
                  <div role="alert" className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-xs text-rose-200">
                    {uploadError}
                  </div>
                )}

                {attachedDocuments.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-white/60">
                      Attached Workspace Files ({attachedDocuments.length})
                    </div>
                    {attachedDocuments.map((doc) => (
                      <div
                        key={doc.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                          <span className="truncate text-white">{doc.name}</span>
                          <span className="text-white/45 shrink-0">
                            ({Math.max(1, Math.round(doc.size / 1024))} KB)
                          </span>
                        </div>
                        {onRemoveDocument && (
                          <button
                            type="button"
                            onClick={() => onRemoveDocument(doc.id)}
                            aria-label={`Remove ${doc.name}`}
                            className="p-1 text-rose-400 hover:bg-rose-500/15 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-sky-500/10 border border-sky-500/25 text-xs text-sky-100 flex items-start gap-2.5">
                <Shield className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                <div>
                  <strong>Who Sees This:</strong>
                  <ul className="list-disc pl-4 mt-1 space-y-0.5 text-white/80">
                    <li>Your real account name is hidden as <strong>Confidential Citizen</strong> until you accept a proposal.</li>
                    <li>Registered Advocates &amp; Law Students on Discovery Radar can read the anonymized headline, city, urgency, category, redacted facts, and attached files below.</li>
                    <li>Unassigned cases can be deleted anytime from your Proposals tab.</li>
                  </ul>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-black/50 border border-white/15 space-y-2.5 text-xs">
                <div className="flex items-center gap-2 text-white/50">
                  <Eye className="w-3.5 h-3.5 text-sky-400" />
                  <span className="font-semibold uppercase tracking-wider">Radar Listing Preview</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <span className="px-2 py-0.5 rounded bg-white/10 text-white">{domain}</span>
                  <span className="px-2 py-0.5 rounded bg-white/10 text-white">{clientCity}</span>
                  <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-200">{urgency}</span>
                  {incidentDate && <span className="px-2 py-0.5 rounded bg-white/10 text-white/80">Date: {incidentDate}</span>}
                </div>
                <div className="text-sm font-bold text-white break-words [overflow-wrap:anywhere]">{previewTitle}</div>
                <p className="text-white/75 leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{previewNarrative}</p>
                {attachedDocuments.length > 0 && (
                  <div className="pt-2 border-t border-white/10 text-white/60 break-words [overflow-wrap:anywhere]">
                    Files included: {attachedDocuments.map((d) => d.name).join(', ')}
                  </div>
                )}
              </div>

              <label className="flex items-start gap-2.5 p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consentAccepted}
                  onChange={(e) => setConsentAccepted(e.target.checked)}
                  className="mt-1 rounded border-white/30 bg-black text-emerald-400 focus:ring-emerald-400"
                />
                <span className="text-xs text-white/90 leading-relaxed">
                  I have reviewed this preview, confirmed personal identifiers I wish to keep private are removed, and consent to share this redacted brief so Advocates and Student Interns may submit proposals.
                </span>
              </label>
            </div>
          )}
        </div>

        {/* Sticky Footer Controls */}
        <div className="px-5 py-4 border-t border-white/10 bg-[#151820] flex items-center justify-between gap-3 shrink-0">
          {step === 1 ? (
            <>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-white/15 text-xs font-medium text-white/80 hover:bg-white/10 transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="case-step-1-form"
                className="px-5 py-2.5 rounded-xl bg-white hover:bg-neutral-200 text-black font-semibold text-xs transition"
              >
                Continue to Privacy Review
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setStep(1);
                  setFormError(null);
                }}
                className="px-4 py-2 rounded-xl border border-white/15 text-xs font-medium text-white/80 hover:bg-white/10 transition inline-flex items-center gap-1.5"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Edit Details</span>
              </button>
              <button
                type="button"
                disabled={submitting || !consentAccepted}
                onClick={handleFinalPublish}
                className="px-5 py-2.5 rounded-xl bg-white hover:bg-neutral-200 text-black font-semibold text-xs transition disabled:opacity-45 inline-flex items-center gap-2"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Publish Case</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
