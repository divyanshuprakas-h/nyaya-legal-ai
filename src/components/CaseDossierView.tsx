import React from 'react';
import {
  FileText,
  ShieldAlert,
  Clock,
  AlertTriangle,
  Scale,
  Trash2,
  Lock,
  Printer,
} from 'lucide-react';
import { LegalDocument } from '../types';

interface CaseDossierViewProps {
  documents: LegalDocument[];
  onOpenVoice: () => void;
  onAttachDoc: () => void;
  onRemoveDoc?: (docId: string) => void;
}

export const CaseDossierView: React.FC<CaseDossierViewProps> = ({
  documents,
  onOpenVoice,
  onAttachDoc,
  onRemoveDoc,
}) => {
  const [selectedIdx, setSelectedIdx] = React.useState(0);
  const safeIdx = Math.min(selectedIdx, Math.max(0, documents.length - 1));
  const activeDoc = documents[safeIdx];

  return (
    <div className="flex-1 w-full max-w-5xl mx-auto p-4 sm:p-8 overflow-y-auto space-y-6 text-[#e5e5e5] bg-[#0a0a0a]">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-white/[0.08] gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl font-bold text-white tracking-tight">Private Case Dossier</h1>
            <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-white/[0.06] text-white/75 font-medium border border-white/10">
              AI Pre-Review Only
            </span>
          </div>
          <p className="text-xs text-white/60 mt-1">
            Automated keyword extraction and general limitation hints from your uploaded PDF/DOCX/TXT documents.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap no-print">
          {activeDoc && (
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3.5 py-2 rounded-xl bg-[#16181f] hover:bg-[#1f222c] border border-white/15 text-xs font-medium text-emerald-300 transition inline-flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              <span>Export PDF / Print</span>
            </button>
          )}
          <button
            type="button"
            onClick={onAttachDoc}
            className="px-3.5 py-2 rounded-xl bg-[#16181f] hover:bg-[#1f222c] border border-white/15 text-xs font-medium text-white transition inline-flex items-center gap-1.5"
          >
            <FileText className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
            <span>Upload Document</span>
          </button>

          <button
            type="button"
            onClick={onOpenVoice}
            className="px-4 py-2 rounded-xl bg-white hover:bg-neutral-200 text-black font-semibold text-xs transition"
          >
            Discuss in Assistant
          </button>
        </div>
      </div>

      {/* Privacy & AI Boundary Notice */}
      <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-100 flex items-start gap-2.5">
        <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
        <span>
          <strong>Private Workspace Notice:</strong> Uploaded files are stored strictly under your account and are NOT shared on the Advocate Discovery Radar until you explicitly review and publish a case. Automated statutory tags are educational guides only—verify limitation dates with an Advocate.
        </span>
      </div>

      {!activeDoc ? (
        <div className="p-8 sm:p-12 text-center rounded-2xl bg-[#12141a] border border-white/10 space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-white/[0.05] border border-white/10 flex items-center justify-center text-sky-400 mx-auto">
            <Scale className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-base font-semibold text-white">No uploaded documents in this workspace yet</h2>
            <p className="text-xs text-white/60 max-w-md mx-auto leading-relaxed">
              Attach a notice, agreement, cheque return memo, or FIR copy (PDF, DOCX, TXT, or MD up to 25 MB per file). Remove or mask sensitive Aadhaar/PAN numbers before publishing.
            </p>
          </div>
          <button
            type="button"
            onClick={onAttachDoc}
            className="px-5 py-2.5 rounded-xl bg-white text-black text-xs font-semibold hover:bg-neutral-200 transition"
          >
            Select File to Upload
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Document switcher if multiple uploaded */}
          {documents.length > 1 && (
            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Uploaded documents">
              {documents.map((doc, idx) => (
                <button
                  key={doc.id}
                  type="button"
                  role="tab"
                  aria-selected={idx === safeIdx}
                  onClick={() => setSelectedIdx(idx)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
                    idx === safeIdx
                      ? 'bg-white text-black border-white'
                      : 'bg-[#14161c] text-white/75 border-white/10 hover:text-white'
                  }`}
                >
                  {doc.name}
                </button>
              ))}
            </div>
          )}

          {/* Top Stats */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="p-4 rounded-xl bg-[#12141a] border border-white/10 space-y-1.5">
              <span className="text-[11px] text-white/50 uppercase font-semibold">Document File</span>
              <div className="flex items-center justify-between gap-2">
                <div className="text-sm font-semibold text-white truncate" title={activeDoc.name}>
                  {activeDoc.name}
                </div>
                {onRemoveDoc && (
                  <button
                    type="button"
                    onClick={() => onRemoveDoc(activeDoc.id)}
                    aria-label={`Delete uploaded document ${activeDoc.name}`}
                    className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-500/15 transition shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
              <div className="text-xs text-white/55">
                {activeDoc.wordCount} words &bull; {Math.max(1, Math.round(activeDoc.size / 1024))} KB
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#12141a] border border-white/10 space-y-1.5">
              <span className="text-[11px] text-white/50 uppercase font-semibold">Automated Attention Signal</span>
              <div className="text-sm font-semibold flex items-center gap-2">
                <span
                  className={`w-2.5 h-2.5 rounded-full ${
                    activeDoc.riskScore === 'High Attention'
                      ? 'bg-rose-500'
                      : activeDoc.riskScore === 'Moderate Review'
                        ? 'bg-amber-400'
                        : 'bg-emerald-400'
                  }`}
                  aria-hidden="true"
                />
                <span className="text-white">{activeDoc.riskScore}</span>
              </div>
              <div className="text-xs text-white/55">
                Heuristic Complexity {activeDoc.estimatedComplexity || 2}/4
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#12141a] border border-white/10 space-y-1.5 sm:col-span-2">
              <span className="text-[11px] text-white/50 uppercase font-semibold flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                <span>General Statutory Limitation Note</span>
              </span>
              <div className="text-xs text-white/85 leading-relaxed">
                {activeDoc.limitationGuidance ||
                  'Limitation depends on cause of action and exact date of notice/breach. Verify promptly with a qualified advocate.'}
              </div>
            </div>
          </div>

          {/* Extracted Statutes */}
          <div className="p-4 rounded-xl bg-[#12141a] border border-white/10 space-y-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-white/60">
              Keyword-Matched Indian Statutes (Verify With Counsel)
            </h2>
            <div className="flex flex-wrap gap-2">
              {(activeDoc.statutoryCitations || []).map((cit, i) => (
                <span
                  key={i}
                  className="px-3 py-1 rounded-lg bg-sky-500/15 border border-sky-500/25 text-xs font-medium text-sky-200"
                >
                  {cit}
                </span>
              ))}
            </div>
          </div>

          {/* Document Flags */}
          <div className="p-4 rounded-xl bg-[#12141a] border border-white/10 space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-white/60 flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
              <span>Detected Statutory Triggers &amp; Clauses</span>
            </h2>
            <div className="space-y-2">
              {activeDoc.flags.map((flag, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-lg bg-black/40 border border-white/10 flex items-start gap-2.5 text-xs"
                >
                  <AlertTriangle
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      flag.type === 'danger'
                        ? 'text-rose-400'
                        : flag.type === 'warning'
                          ? 'text-amber-400'
                          : 'text-sky-400'
                    }`}
                    aria-hidden="true"
                  />
                  <div>
                    <div className="font-semibold text-white">{flag.label}</div>
                    <p className="text-white/70 mt-0.5 leading-relaxed">{flag.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Redacted Excerpt Preview */}
          <div className="p-4 rounded-xl bg-[#12141a] border border-white/10 space-y-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-white/60">
              Extracted Text Excerpt (Auto-Redacted Preview)
            </h2>
            <pre className="p-3 rounded-lg bg-black/50 border border-white/10 text-xs text-white/75 whitespace-pre-wrap font-mono leading-relaxed max-h-64 overflow-y-auto">
              {activeDoc.previewSnippet || activeDoc.text.slice(0, 600)}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};
