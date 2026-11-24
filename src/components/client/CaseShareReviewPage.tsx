import React, { useState } from 'react';
import {
  Lock,
  Eye,
  Check,
  ShieldCheck,
  Users,
  FileText,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  ClientCaseDraft,
  ClientDocumentItem,
  CLIENT_CATEGORIES,
  DirectoryAdvocate,
} from './clientTypes';
import { ConfirmDialog, formatBytes, NoticeBanner, PrivacyBadge } from './ClientUI';

interface CaseShareReviewPageProps {
  draft: ClientCaseDraft;
  documents: ClientDocumentItem[];
  advocates: DirectoryAdvocate[];
  isSubmitting: boolean;
  submitError: string | null;
  onUpdateDraft: (patch: Partial<ClientCaseDraft>) => void;
  onToggleDocInclude: (docId: string) => void;
  onSavePrivateDraft: () => void;
  onConfirmShare: () => Promise<void>;
  onBackToConversation: () => void;
}

function previewRedactedText(text: string): string {
  return String(text || '')
    .replace(/\b\d{4}\s?\d{4}\s?\d{4}\b/g, '[REDACTED-ID]')
    .replace(/(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b/g, '[REDACTED-PHONE]')
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[REDACTED-EMAIL]')
    .replace(/\b[A-Z]{5}[0-9]{4}[A-Z]\b/g, '[REDACTED-PAN]');
}

export const CaseShareReviewPage: React.FC<CaseShareReviewPageProps> = ({
  draft,
  documents,
  advocates,
  isSubmitting,
  submitError,
  onUpdateDraft,
  onToggleDocInclude,
  onSavePrivateDraft,
  onConfirmShare,
  onBackToConversation,
}) => {
  const [showRecipientList, setShowRecipientList] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<ClientDocumentItem | null>(null);

  const caseDocs = documents.filter((d) => d.caseId === draft.id || d.caseId === null);
  const includedDocs = caseDocs.filter((d) => d.includedInShare !== false);

  const selectedAdvocates =
    draft.recipientMode === 'ALL_ELIGIBLE'
      ? advocates
      : advocates.filter((a) => draft.selectedAdvocateIds.includes(a.id));

  const recipientCount = selectedAdvocates.length;
  const shareSummaryText = draft.piiRedacted
    ? previewRedactedText(draft.caseNotes || draft.summary)
    : draft.caseNotes || draft.summary;

  const canShare =
    draft.title.trim().length >= 5 &&
    (draft.caseNotes || draft.summary).trim().length >= 20 &&
    recipientCount > 0;

  const toggleAdvocate = (advId: string) => {
    const exists = draft.selectedAdvocateIds.includes(advId);
    const next = exists
      ? draft.selectedAdvocateIds.filter((id) => id !== advId)
      : [...draft.selectedAdvocateIds, advId];
    onUpdateDraft({ selectedAdvocateIds: next, recipientMode: 'SELECTED' });
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToConversation}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#111512] hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Back to AI conversation</span>
        </button>
        <PrivacyBadge status="PRIVATE" labelOverride="Not shared yet — review before confirming" />
      </div>

      <div className="rounded-2xl bg-white border border-stone-200 p-6 sm:p-7 space-y-2">
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#111512]">
          Review before sharing your case
        </h1>
        <p className="text-sm text-[#464D45] leading-relaxed">
          Nothing has been sent to any advocate yet. Inspect every field, redaction, document, and recipient below before choosing whether to share.
        </p>
      </div>

      {submitError && <NoticeBanner tone="error">{submitError}</NoticeBanner>}

      {/* 1. Case Details & Redaction Review */}
      <section className="rounded-2xl bg-white border border-stone-200 p-6 space-y-4">
        <h2 className="font-display text-lg font-bold text-[#111512]">1. What will be shared</h2>

        <div>
          <label htmlFor="share-title" className="block text-xs font-semibold text-[#111512] mb-1">
            Final case title *
          </label>
          <input
            id="share-title"
            type="text"
            value={draft.title}
            onChange={(e) => onUpdateDraft({ title: e.target.value })}
            placeholder="Minimum 5 characters"
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F7F3] border border-stone-300 text-sm text-[#111512] focus:outline-none focus:border-[#111512]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label htmlFor="share-cat" className="block text-xs font-semibold text-[#111512] mb-1">
              Issue category
            </label>
            <select
              id="share-cat"
              value={draft.category}
              onChange={(e) => onUpdateDraft({ category: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-[#F7F7F3] border border-stone-300 text-xs text-[#111512]"
            >
              {CLIENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="share-city" className="block text-xs font-semibold text-[#111512] mb-1">
              Location / Jurisdiction
            </label>
            <input
              id="share-city"
              type="text"
              value={draft.jurisdiction}
              onChange={(e) => onUpdateDraft({ jurisdiction: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-[#F7F7F3] border border-stone-300 text-xs text-[#111512]"
            />
          </div>
          <div>
            <label htmlFor="share-date" className="block text-xs font-semibold text-[#111512] mb-1">
              Relevant date
            </label>
            <input
              id="share-date"
              type="date"
              value={draft.incidentDate}
              onChange={(e) => onUpdateDraft({ incidentDate: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-[#F7F7F3] border border-stone-300 text-xs text-[#111512]"
            />
          </div>
          <div>
            <label htmlFor="share-urgency" className="block text-xs font-semibold text-[#111512] mb-1">
              Client-selected priority
            </label>
            <select
              id="share-urgency"
              value={draft.urgency}
              onChange={(e) => onUpdateDraft({ urgency: e.target.value as 'STANDARD' | 'TIME_SENSITIVE' })}
              className="w-full px-3 py-2 rounded-xl bg-[#F7F7F3] border border-stone-300 text-xs text-[#111512]"
            >
              <option value="STANDARD">Standard</option>
              <option value="TIME_SENSITIVE">Time-sensitive (client-marked)</option>
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="share-summary" className="block text-xs font-semibold text-[#111512] mb-1">
            Editable case summary *
          </label>
          <textarea
            id="share-summary"
            rows={4}
            value={draft.caseNotes || draft.summary}
            onChange={(e) => onUpdateDraft({ caseNotes: e.target.value, summary: e.target.value })}
            placeholder="Summarize the facts, dates, and what help you are looking for (at least 20 characters)."
            className="w-full p-3.5 rounded-xl bg-[#F7F7F3] border border-stone-300 text-sm text-[#111512] focus:outline-none focus:border-[#111512]"
          />
        </div>

        {/* PII Redaction Review */}
        <div className="p-4 rounded-xl bg-[#F3F6EC] border border-[#DCE7C5] space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#111512] cursor-pointer">
              <input
                type="checkbox"
                checked={draft.piiRedacted}
                onChange={(e) => onUpdateDraft({ piiRedacted: e.target.checked })}
                className="h-4 w-4 rounded border-stone-300 text-[#111512]"
              />
              <span>Mask personal identifiers (phone, email, Aadhaar/ID, PAN) in advocate preview</span>
            </label>
            <span className="text-[11px] font-medium text-[#3B5611]">Recommended for privacy</span>
          </div>
          <div className="p-3 rounded-lg bg-white border border-stone-200 text-xs text-[#2F3630]">
            <div className="text-[11px] font-semibold text-[#596058] mb-1">
              Exact summary text advocates will receive:
            </div>
            <p className="whitespace-pre-wrap leading-relaxed">
              {shareSummaryText || 'Add your summary above to preview what advocates will see.'}
            </p>
          </div>
        </div>
      </section>

      {/* 2. Documents Included */}
      <section className="rounded-2xl bg-white border border-stone-200 p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold text-[#111512]">2. Documents included</h2>
          <span className="text-xs text-[#596058]">
            {includedDocs.length} of {caseDocs.length} attached
          </span>
        </div>

        {caseDocs.length === 0 ? (
          <p className="text-xs text-[#596058]">
            No documents attached. You can share your written summary without files, or go back to attach documents.
          </p>
        ) : (
          <div className="space-y-2.5">
            {caseDocs.map((doc) => {
              const included = doc.includedInShare !== false;
              return (
                <div
                  key={doc.id}
                  className="p-3.5 rounded-xl bg-[#F7F7F3] border border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <input
                      type="checkbox"
                      checked={included}
                      onChange={() => onToggleDocInclude(doc.id)}
                      aria-label={`Include ${doc.name} when sharing`}
                      className="mt-1 h-4 w-4 rounded border-stone-300 text-[#111512]"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#111512] truncate">{doc.name}</div>
                      <div className="text-xs text-[#596058]">
                        {doc.fileType.toUpperCase()} · {formatBytes(doc.sizeBytes)} ·{' '}
                        {included ? 'Will be shared with selected advocates' : 'Kept private (not shared)'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPreviewDoc(doc)}
                    className="px-3 py-1.5 rounded-lg bg-white border border-stone-300 text-xs font-semibold text-[#111512] hover:bg-stone-100 inline-flex items-center gap-1 shrink-0"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Preview</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. Choose Recipients */}
      <section className="rounded-2xl bg-white border border-stone-200 p-6 space-y-4">
        <h2 className="font-display text-lg font-bold text-[#111512]">3. Who will receive this case</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => onUpdateDraft({ recipientMode: 'SELECTED' })}
            className={`p-4 rounded-xl border text-left transition ${
              draft.recipientMode === 'SELECTED'
                ? 'bg-[#F3F6EC] border-[#111512]'
                : 'bg-[#F7F7F3] border-stone-200 hover:border-stone-300'
            }`}
          >
            <div className="text-sm font-bold text-[#111512]">Select specific verified advocates</div>
            <div className="text-xs text-[#4F564F] mt-1">
              Choose only the individual advocates you want to invite for proposals.
            </div>
          </button>

          <button
            type="button"
            onClick={() => onUpdateDraft({ recipientMode: 'ALL_ELIGIBLE' })}
            className={`p-4 rounded-xl border text-left transition ${
              draft.recipientMode === 'ALL_ELIGIBLE'
                ? 'bg-[#F3F6EC] border-[#111512]'
                : 'bg-[#F7F7F3] border-stone-200 hover:border-stone-300'
            }`}
          >
            <div className="text-sm font-bold text-[#111512] inline-flex items-center gap-1.5">
              <Users className="w-4 h-4 text-[#3B5611]" />
              <span>All eligible affiliated advocates ({advocates.length})</span>
            </div>
            <div className="text-xs text-[#4F564F] mt-1">
              Share your redacted brief with all {advocates.length} Bar-verified advocates in the NYAYA directory.
            </div>
          </button>
        </div>

        {draft.recipientMode === 'ALL_ELIGIBLE' ? (
          <div className="p-4 rounded-xl bg-[#F7F7F3] border border-stone-200 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#111512]">
                {advocates.length} verified advocates will receive this brief
              </span>
              <button
                type="button"
                onClick={() => setShowRecipientList((v) => !v)}
                className="text-xs font-semibold text-[#3B5611] inline-flex items-center gap-1"
              >
                <span>{showRecipientList ? 'Hide recipient list' : 'Inspect recipient list'}</span>
                {showRecipientList ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            </div>
            {showRecipientList && (
              <ul className="divide-y divide-stone-200 bg-white rounded-lg border border-stone-200 px-3">
                {advocates.map((a) => (
                  <li key={a.id} className="py-2 text-xs flex items-center justify-between gap-2">
                    <span className="font-medium text-[#111512]">{a.name}</span>
                    <span className="text-[#596058]">
                      {a.barCouncil} ({a.enrollmentId})
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            {advocates.map((adv) => {
              const checked = draft.selectedAdvocateIds.includes(adv.id);
              return (
                <label
                  key={adv.id}
                  className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 cursor-pointer transition ${
                    checked ? 'bg-[#F3F6EC] border-[#111512]' : 'bg-[#F7F7F3] border-stone-200'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleAdvocate(adv.id)}
                      className="h-4 w-4 rounded border-stone-300 text-[#111512]"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#111512] inline-flex items-center gap-1.5">
                        <span>{adv.name}</span>
                        <ShieldCheck className="w-3.5 h-3.5 text-[#3B5611]" aria-hidden="true" />
                      </div>
                      <div className="text-xs text-[#596058] truncate">
                        {adv.city} · {adv.practiceAreas.join(', ')}
                      </div>
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-[#111512] shrink-0">
                    ₹{adv.consultationFeeInr.toLocaleString('en-IN')} consult
                  </span>
                </label>
              );
            })}
          </div>
        )}
      </section>

      {/* Final Deliberate Action */}
      <NoticeBanner tone="privacy" title="Explicit consent required">
        Nothing is shared until you click the confirm button below. Raw conversation transcripts remain private and are never sent automatically.
      </NoticeBanner>

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onSavePrivateDraft}
            className="px-4 py-2.5 rounded-xl bg-white border border-stone-300 text-xs font-semibold text-[#111512] hover:bg-stone-100 inline-flex items-center gap-1.5"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Save as private draft</span>
          </button>
          <button
            type="button"
            onClick={onBackToConversation}
            className="px-4 py-2.5 rounded-xl text-xs font-semibold text-[#4F564F] hover:text-[#111512]"
          >
            Cancel
          </button>
        </div>

        <button
          type="button"
          disabled={!canShare || isSubmitting}
          onClick={() => setConfirmOpen(true)}
          className="px-5 py-3 rounded-xl bg-[#C5F154] text-[#111512] font-bold text-sm hover:bg-[#d2f772] disabled:opacity-50 inline-flex items-center justify-center gap-2"
        >
          <Check className="w-4 h-4" />
          <span>
            {draft.recipientMode === 'ALL_ELIGIBLE'
              ? `Share this case with ${recipientCount} eligible advocates`
              : `Share this case with ${recipientCount} selected advocate${recipientCount === 1 ? '' : 's'}`}
          </span>
        </button>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Confirm case sharing"
        description={`You are about to share "${draft.title}" and ${includedDocs.length} attached document(s) with ${recipientCount} verified advocate(s).`}
        consequenceNote="You can withdraw the case later from My cases, though advocates who already viewed it may have seen the summary."
        confirmLabel={`Share with ${recipientCount} advocate${recipientCount === 1 ? '' : 's'}`}
        busy={isSubmitting}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={async () => {
          await onConfirmShare();
          setConfirmOpen(false);
        }}
      />

      {previewDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F1210]/60"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-xl rounded-2xl bg-[#F7F7F3] border border-stone-200 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="inline-flex items-center gap-2 font-bold text-sm text-[#111512]">
                <FileText className="w-4 h-4 text-[#3B5611]" />
                <span>{previewDoc.name}</span>
              </div>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="text-xs font-semibold text-[#111512] hover:underline"
              >
                Close
              </button>
            </div>
            <pre className="p-3.5 rounded-xl bg-white border border-stone-200 text-xs whitespace-pre-wrap max-h-80 overflow-y-auto font-sans">
              {previewDoc.extractedText || 'No text preview available.'}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};
