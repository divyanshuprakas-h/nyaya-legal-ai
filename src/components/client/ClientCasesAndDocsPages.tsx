import React, { useState } from 'react';
import {
  Search,
  FolderOpen,
  FileText,
  Plus,
  Trash2,
  Eye,
  Download,
  Edit3,
  RotateCcw,
  ArrowLeft,
  MessageSquare,
  Share2,
  Calendar,
  Briefcase,
  X,
  Printer,
} from 'lucide-react';
import { LegalCase } from '../../types';
import { ClientCaseDraft, ClientDocumentItem, ClientPageId } from './clientTypes';
import {
  ClientEmptyState,
  ConfirmDialog,
  formatBytes,
  NoticeBanner,
  PrivacyBadge,
  StatusPill,
} from './ClientUI';

// ==========================================
// PAGE 5: MY CASES & CASE DETAIL
// ==========================================

interface MyCasesPageProps {
  cases: LegalCase[];
  drafts: ClientCaseDraft[];
  documents: ClientDocumentItem[];
  loading: boolean;
  error: string | null;
  selectedCaseId: string | null;
  onSelectCase: (caseId: string | null) => void;
  onStartNewCase: () => void;
  onContinueDraft: (draftId: string) => void;
  onReviewShareDraft: (draftId: string) => void;
  onDeleteCase: (caseId: string) => Promise<void>;
  onDeleteDraft: (draftId: string) => void;
  onNavigate: (page: ClientPageId) => void;
}

type CaseFilter = 'ALL' | 'DRAFTS' | 'ACTIVE' | 'COMPLETED' | 'WITHDRAWN';

export const MyCasesPage: React.FC<MyCasesPageProps> = ({
  cases,
  drafts,
  documents,
  loading,
  error,
  selectedCaseId,
  onSelectCase,
  onStartNewCase,
  onContinueDraft,
  onReviewShareDraft,
  onDeleteCase,
  onDeleteDraft,
  onNavigate,
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<CaseFilter>('ALL');
  const [confirmTarget, setConfirmTarget] = useState<{ type: 'case' | 'draft'; id: string; title: string } | null>(null);
  const [busyDelete, setBusyDelete] = useState(false);

  const selectedSharedCase = selectedCaseId ? cases.find((c) => c.id === selectedCaseId) || null : null;
  const selectedDraft = selectedCaseId ? drafts.find((d) => d.id === selectedCaseId) || null : null;

  if (selectedSharedCase) {
    const caseDocs = documents.filter((d) => d.caseId === selectedSharedCase.id);
    return (
      <div className="space-y-5">
        <button
          type="button"
          onClick={() => onSelectCase(null)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#111512] hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to My cases</span>
        </button>

        <div className="rounded-2xl bg-white border border-stone-200 p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill status={selectedSharedCase.status} />
                <PrivacyBadge status="SHARED" labelOverride="Shared with verified advocates" />
                <span className="text-xs text-[#596058]">Created {new Date(selectedSharedCase.createdAt).toLocaleDateString()}</span>
              </div>
              <h1 className="font-display text-2xl font-bold text-[#111512]">{selectedSharedCase.title}</h1>
              <div className="text-xs text-[#4F564F]">
                Category: <strong>{selectedSharedCase.domain}</strong> · City: <strong>{selectedSharedCase.clientCity}</strong>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0 no-print">
              <button
                type="button"
                onClick={() => window.print()}
                className="px-3.5 py-2 rounded-xl border border-stone-300 bg-white text-[#111512] text-xs font-semibold hover:bg-stone-50 inline-flex items-center gap-1.5"
                title="Print or Save Case Dossier as PDF"
              >
                <Printer className="w-3.5 h-3.5 text-stone-600" />
                <span>Export PDF / Print</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('proposals')}
                className="px-3.5 py-2 rounded-xl bg-[#C5F154] text-[#111512] text-xs font-bold hover:bg-[#d2f772] inline-flex items-center gap-1.5"
              >
                <Briefcase className="w-3.5 h-3.5" />
                <span>Proposals ({selectedSharedCase.quotes?.length || 0})</span>
              </button>
              {selectedSharedCase.status === 'COUNSEL_ASSIGNED' && (
                <button
                  type="button"
                  onClick={() => onNavigate('room')}
                  className="px-3.5 py-2 rounded-xl bg-[#111512] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Calendar className="w-3.5 h-3.5" />
                  <span>Open private room</span>
                </button>
              )}
              {selectedSharedCase.status === 'COUNSEL_ASSIGNED' || selectedSharedCase.status === 'COMPLETED' ? (
                <span
                  title="Matters with active counsel assignment or escrow simulation cannot be deleted"
                  className="px-3.5 py-2 rounded-xl bg-stone-100 border border-stone-200 text-stone-500 text-xs font-medium cursor-not-allowed inline-flex items-center gap-1"
                >
                  Escrow locked
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmTarget({ type: 'case', id: selectedSharedCase.id, title: selectedSharedCase.title })}
                  className="px-3.5 py-2 rounded-xl bg-white border border-red-200 text-red-700 text-xs font-semibold hover:bg-red-50"
                >
                  Withdraw &amp; delete
                </button>
              )}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[#F7F7F3] border border-stone-200">
            <div className="text-xs font-bold text-[#111512] mb-1">Shared case summary</div>
            <p className="text-sm text-[#2F3630] leading-relaxed whitespace-pre-wrap">{selectedSharedCase.summary}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="rounded-2xl bg-white border border-stone-200 p-5 space-y-3">
            <h2 className="font-display text-base font-bold text-[#111512]">Attached documents ({caseDocs.length})</h2>
            {caseDocs.length === 0 ? (
              <p className="text-xs text-[#596058]">No documents attached to this case.</p>
            ) : (
              <ul className="divide-y divide-stone-200">
                {caseDocs.map((d) => (
                  <li key={d.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-[#111512] truncate">{d.name}</span>
                    <PrivacyBadge status={d.sharingStatus} labelOverride={d.sharingStatus === 'PRIVATE' ? 'Private' : 'Shared'} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-2xl bg-white border border-stone-200 p-5 space-y-3">
            <h2 className="font-display text-base font-bold text-[#111512]">Activity timeline</h2>
            <ul className="space-y-2 text-xs text-[#434A45]">
              <li>• Case shared with verified advocates ({new Date(selectedSharedCase.createdAt).toLocaleString()})</li>
              <li>• {selectedSharedCase.quotes?.length || 0} proposal(s) received</li>
              {selectedSharedCase.status === 'COUNSEL_ASSIGNED' && (
                <li>• Proposal accepted — private consultation room unlocked</li>
              )}
              {selectedSharedCase.status === 'COMPLETED' && <li>• Matter marked completed</li>}
            </ul>
          </section>
        </div>

        <ConfirmDialog
          open={Boolean(confirmTarget)}
          title="Withdraw and delete this case?"
          description={`This will permanently remove "${confirmTarget?.title}" and its shared summary from NYAYA.`}
          consequenceNote="This action cannot be undone. Advocates who already viewed the summary prior to withdrawal may retain their own notes."
          confirmLabel="Withdraw & delete"
          destructive
          busy={busyDelete}
          onCancel={() => setConfirmTarget(null)}
          onConfirm={async () => {
            if (!confirmTarget) return;
            setBusyDelete(true);
            await onDeleteCase(confirmTarget.id);
            setBusyDelete(false);
            setConfirmTarget(null);
            onSelectCase(null);
          }}
        />
      </div>
    );
  }

  if (selectedDraft) {
    return (
      <div className="space-y-5">
        <button
          type="button"
          onClick={() => onSelectCase(null)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#111512] hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to My cases</span>
        </button>

        <div className="rounded-2xl bg-white border border-stone-200 p-6 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill status="DRAFT" />
            <PrivacyBadge status="PRIVATE" />
          </div>
          <h1 className="font-display text-2xl font-bold text-[#111512]">{selectedDraft.title || 'Untitled private draft'}</h1>
          <p className="text-sm text-[#464D45] whitespace-pre-wrap">
            {selectedDraft.caseNotes || selectedDraft.summary || 'No notes written yet.'}
          </p>
          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => onContinueDraft(selectedDraft.id)}
              className="px-4 py-2.5 rounded-xl bg-[#C5F154] text-[#111512] text-xs font-bold hover:bg-[#d2f772] inline-flex items-center gap-1.5"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Continue AI conversation</span>
            </button>
            <button
              type="button"
              onClick={() => onReviewShareDraft(selectedDraft.id)}
              className="px-4 py-2.5 rounded-xl bg-[#111512] text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Review &amp; share</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const normalizedQuery = search.trim().toLowerCase();
  const filteredDrafts =
    filter === 'ALL' || filter === 'DRAFTS'
      ? drafts.filter((d) => !normalizedQuery || (d.title + ' ' + d.category).toLowerCase().includes(normalizedQuery))
      : [];

  const filteredCases = cases.filter((c) => {
    if (filter === 'DRAFTS') return false;
    if (filter === 'ACTIVE' && c.status !== 'OPEN_FOR_QUOTES' && c.status !== 'COUNSEL_ASSIGNED') return false;
    if (filter === 'COMPLETED' && c.status !== 'COMPLETED') return false;
    if (filter === 'WITHDRAWN') return false;
    if (normalizedQuery && !(c.title + ' ' + c.domain + ' ' + c.clientCity).toLowerCase().includes(normalizedQuery)) {
      return false;
    }
    return true;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#111512]">My cases</h1>
          <p className="text-sm text-[#4F564F]">Private drafts and cases you chose to share with verified advocates.</p>
        </div>
        <button
          type="button"
          onClick={onStartNewCase}
          className="px-4 py-2.5 rounded-xl bg-[#C5F154] text-[#111512] font-bold text-xs hover:bg-[#d2f772] inline-flex items-center gap-1.5 self-start"
        >
          <Plus className="w-4 h-4" />
          <span>Start a new case</span>
        </button>
      </div>

      {/* Search & Filter Bar */}
      <div className="rounded-2xl bg-white border border-stone-200 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by title, category, or city..."
            aria-label="Search cases"
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#F7F7F3] border border-stone-300 text-xs text-[#111512] focus:outline-none focus:border-[#111512]"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['ALL', 'All'],
              ['DRAFTS', 'Drafts'],
              ['ACTIVE', 'Active'],
              ['COMPLETED', 'Completed'],
              ['WITHDRAWN', 'Withdrawn'],
            ] as Array<[CaseFilter, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                filter === id ? 'bg-[#111512] text-white' : 'bg-[#F7F7F3] text-[#434A45] hover:bg-stone-200/70'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {error && <NoticeBanner tone="error">{error}</NoticeBanner>}

      {loading ? (
        <div className="space-y-3" aria-busy="true">
          {[1, 2].map((i) => (
            <div key={i} className="h-28 rounded-2xl bg-white border border-stone-200 animate-pulse" />
          ))}
        </div>
      ) : filteredDrafts.length === 0 && filteredCases.length === 0 ? (
        <ClientEmptyState
          icon={<FolderOpen className="w-5 h-5" />}
          title="No matching cases"
          description="Start a private conversation to organize a new matter, or adjust your search and filter criteria."
          action={
            <button
              type="button"
              onClick={onStartNewCase}
              className="px-4 py-2.5 rounded-xl bg-[#C5F154] text-[#111512] font-bold text-xs"
            >
              Start a new case
            </button>
          }
        />
      ) : (
        <div className="space-y-3">
          {filteredDrafts.map((d) => (
            <div
              key={d.id}
              className="rounded-2xl bg-white border border-stone-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusPill status="DRAFT" />
                  <PrivacyBadge status="PRIVATE" />
                  <span className="text-xs text-[#596058]">Updated {d.updatedAt}</span>
                </div>
                <h2 className="font-display text-base font-bold text-[#111512]">
                  {d.title || 'Untitled private draft'}
                </h2>
                <p className="text-xs text-[#4F564F]">
                  {d.category} · Next step: Continue conversation or review before sharing.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onContinueDraft(d.id)}
                  className="px-3.5 py-2 rounded-xl bg-[#C5F154] text-[#111512] text-xs font-bold hover:bg-[#d2f772]"
                >
                  Continue
                </button>
                <button
                  type="button"
                  onClick={() => onReviewShareDraft(d.id)}
                  className="px-3.5 py-2 rounded-xl bg-white border border-stone-300 text-xs font-semibold text-[#111512] hover:bg-stone-100"
                >
                  Review &amp; share
                </button>
                <button
                  type="button"
                  aria-label="Delete draft"
                  onClick={() => setConfirmTarget({ type: 'draft', id: d.id, title: d.title || 'Private draft' })}
                  className="p-2 rounded-xl text-stone-500 hover:text-red-700 hover:bg-red-50"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}

          {filteredCases.map((c) => (
            <div
              key={c.id}
              className="rounded-2xl bg-white border border-stone-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusPill status={c.status} />
                  <PrivacyBadge status="SHARED" labelOverride="Shared with advocates" />
                  <span className="text-xs text-[#596058]">
                    {new Date(c.createdAt).toLocaleDateString()}
                  </span>
                </div>
                <h2 className="font-display text-base font-bold text-[#111512]">{c.title}</h2>
                <p className="text-xs text-[#4F564F]">
                  {c.domain} · {c.clientCity} · {c.quotes?.length || 0} proposal{(c.quotes?.length || 0) === 1 ? '' : 's'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onSelectCase(c.id)}
                  className="px-3.5 py-2 rounded-xl bg-white border border-stone-300 text-xs font-semibold text-[#111512] hover:bg-stone-100"
                >
                  Open case
                </button>
                <button
                  type="button"
                  aria-label={`Withdraw ${c.title}`}
                  onClick={() => setConfirmTarget({ type: 'case', id: c.id, title: c.title })}
                  className="p-2 rounded-xl text-stone-500 hover:text-red-700 hover:bg-red-50"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmTarget)}
        title={confirmTarget?.type === 'draft' ? 'Delete private draft?' : 'Withdraw and delete case?'}
        description={`Are you sure you want to remove "${confirmTarget?.title}"?`}
        consequenceNote="This action cannot be undone."
        confirmLabel="Confirm delete"
        destructive
        busy={busyDelete}
        onCancel={() => setConfirmTarget(null)}
        onConfirm={async () => {
          if (!confirmTarget) return;
          setBusyDelete(true);
          if (confirmTarget.type === 'draft') {
            onDeleteDraft(confirmTarget.id);
          } else {
            await onDeleteCase(confirmTarget.id);
          }
          setBusyDelete(false);
          setConfirmTarget(null);
        }}
      />
    </div>
  );
};

// ==========================================
// PAGE 6: MY DOCUMENTS
// ==========================================

interface MyDocumentsPageProps {
  documents: ClientDocumentItem[];
  cases: Array<{ id: string; title: string }>;
  onUploadFiles: (files: FileList | File[]) => void;
  onRenameDocument: (docId: string, newName: string) => void;
  onAssociateCase: (docId: string, caseId: string, caseTitle: string) => void;
  onRetryUpload: (docId: string) => void;
  onRemoveDocument: (docId: string) => void;
}

export const MyDocumentsPage: React.FC<MyDocumentsPageProps> = ({
  documents,
  cases,
  onUploadFiles,
  onRenameDocument,
  onAssociateCase,
  onRetryUpload,
  onRemoveDocument,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PRIVATE' | 'SHARED'>('ALL');
  const [previewDoc, setPreviewDoc] = useState<ClientDocumentItem | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameVal, setRenameVal] = useState('');
  const [confirmRemoveDoc, setConfirmRemoveDoc] = useState<ClientDocumentItem | null>(null);

  const filtered = documents.filter((d) => {
    if (statusFilter !== 'ALL' && d.sharingStatus !== statusFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      if (!(d.name + ' ' + d.caseTitle + ' ' + d.fileType).toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const handleDownloadText = (doc: ClientDocumentItem) => {
    const blob = new Blob([doc.extractedText || doc.name], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${doc.name.replace(/\.[^/.]+$/, '')}-extracted.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#111512]">My documents</h1>
          <p className="text-sm text-[#4F564F]">
            Uploaded files stay private until you explicitly include them when sharing a case.
          </p>
        </div>
        <label className="px-4 py-2.5 rounded-xl bg-[#C5F154] text-[#111512] font-bold text-xs hover:bg-[#d2f772] cursor-pointer inline-flex items-center gap-1.5 self-start">
          <Plus className="w-4 h-4" />
          <span>Upload document</span>
          <input
            type="file"
            multiple
            accept=".pdf,.docx,.txt,.md"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) {
                onUploadFiles(e.target.files);
                e.target.value = '';
              }
            }}
          />
        </label>
      </div>

      <div className="rounded-2xl bg-white border border-stone-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by file name, case, or format..."
            aria-label="Search documents"
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#F7F7F3] border border-stone-300 text-xs text-[#111512]"
          />
        </div>
        <div className="flex gap-1.5">
          {(['ALL', 'PRIVATE', 'SHARED'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                statusFilter === st ? 'bg-[#111512] text-white' : 'bg-[#F7F7F3] text-[#434A45]'
              }`}
            >
              {st === 'ALL' ? 'All' : st === 'PRIVATE' ? 'Private only' : 'Shared'}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <ClientEmptyState
          icon={<FileText className="w-5 h-5" />}
          title="No documents found"
          description="Upload a PDF, DOCX, TXT, or MD file (up to 25 MB) to extract text and organize it by case."
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((doc) => (
            <div key={doc.id} className="rounded-2xl bg-white border border-stone-200 p-4 sm:p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  {renamingId === doc.id ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={renameVal}
                        onChange={(e) => setRenameVal(e.target.value)}
                        className="px-2.5 py-1 rounded-lg border border-stone-300 text-sm text-[#111512]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (renameVal.trim()) onRenameDocument(doc.id, renameVal.trim());
                          setRenamingId(null);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[#111512] text-white text-xs font-semibold"
                      >
                        Save
                      </button>
                    </div>
                  ) : (
                    <div className="font-display text-base font-bold text-[#111512] truncate">{doc.name}</div>
                  )}
                  <div className="text-xs text-[#596058]">
                    {doc.fileType.toUpperCase()} · {formatBytes(doc.sizeBytes)} · Uploaded {doc.uploadedAt} · Case:{' '}
                    <strong className="text-[#111512]">{doc.caseTitle}</strong>
                  </div>
                </div>

                <PrivacyBadge
                  status={doc.sharingStatus}
                  labelOverride={doc.sharingStatus === 'PRIVATE' ? 'Private — not shared' : 'Shared with case'}
                />
              </div>

              {doc.status === 'error' && (
                <NoticeBanner tone="error">
                  {doc.errorMessage || 'Document processing failed.'}{' '}
                  <button
                    type="button"
                    onClick={() => onRetryUpload(doc.id)}
                    className="underline font-semibold ml-1 inline-flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" /> Retry
                  </button>
                </NoticeBanner>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewDoc(doc)}
                    className="px-3 py-1.5 rounded-lg bg-[#F7F7F3] border border-stone-300 text-xs font-semibold text-[#111512] hover:bg-stone-200/70 inline-flex items-center gap-1"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Preview</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRenamingId(doc.id);
                      setRenameVal(doc.name);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#F7F7F3] border border-stone-300 text-xs font-semibold text-[#111512] hover:bg-stone-200/70 inline-flex items-center gap-1"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Rename</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadText(doc)}
                    className="px-3 py-1.5 rounded-lg bg-[#F7F7F3] border border-stone-300 text-xs font-semibold text-[#111512] hover:bg-stone-200/70 inline-flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download text</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmRemoveDoc(doc)}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold text-red-700 hover:bg-red-50 inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove</span>
                  </button>
                </div>

                {cases.length > 0 && (
                  <select
                    aria-label={`Associate ${doc.name} with case`}
                    value={doc.caseId || ''}
                    onChange={(e) => {
                      const chosen = cases.find((c) => c.id === e.target.value);
                      if (chosen) onAssociateCase(doc.id, chosen.id, chosen.title);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-[#F7F7F3] border border-stone-300 text-xs text-[#111512]"
                  >
                    <option value="">Assign to case...</option>
                    {cases.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {previewDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F1210]/60" role="dialog" aria-modal="true">
          <div className="w-full max-w-2xl rounded-2xl bg-[#F7F7F3] border border-stone-200 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="px-5 py-4 bg-white border-b border-stone-200 flex items-center justify-between">
              <div className="font-bold text-sm text-[#111512] truncate">{previewDoc.name}</div>
              <button type="button" onClick={() => setPreviewDoc(null)} aria-label="Close preview" className="p-1.5 rounded-lg hover:bg-stone-100">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4">
              <div className="text-xs text-[#596058]">
                Original file: <strong>{previewDoc.name}</strong> ({previewDoc.fileType.toUpperCase()}, {formatBytes(previewDoc.sizeBytes)})
              </div>
              {previewDoc.aiSummary && (
                <div className="p-3.5 rounded-xl bg-[#F3F6EC] border border-[#DCE7C5]">
                  <div className="text-[11px] font-bold uppercase text-[#3B5611] mb-1">AI-generated summary (Educational)</div>
                  <p className="text-xs text-[#111512] leading-relaxed">{previewDoc.aiSummary}</p>
                </div>
              )}
              <div>
                <div className="text-[11px] font-bold uppercase text-[#596058] mb-1">Extracted text (Verbatim from file)</div>
                <pre className="p-3.5 rounded-xl bg-white border border-stone-200 text-xs whitespace-pre-wrap font-sans leading-relaxed">
                  {previewDoc.extractedText || 'No extracted text available.'}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmRemoveDoc)}
        title="Remove document?"
        description={`Remove "${confirmRemoveDoc?.name}" from My documents?`}
        consequenceNote="This cannot be undone."
        confirmLabel="Remove file"
        destructive
        onCancel={() => setConfirmRemoveDoc(null)}
        onConfirm={() => {
          if (confirmRemoveDoc) onRemoveDocument(confirmRemoveDoc.id);
          setConfirmRemoveDoc(null);
        }}
      />
    </div>
  );
};
