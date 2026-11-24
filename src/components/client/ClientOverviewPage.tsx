import React from 'react';
import {
  Plus,
  MessageSquare,
  FileText,
  ArrowRight,
  Calendar,
  Briefcase,
  Lock,
  CheckCircle2,
} from 'lucide-react';
import { LegalCase } from '../../types';
import { AuthUser } from '../AuthModal';
import {
  ClientCaseDraft,
  ClientDocumentItem,
  ClientNotification,
  ClientPageId,
  ConsultationItem,
} from './clientTypes';
import { NoticeBanner, PrivacyBadge, StatusPill } from './ClientUI';

interface ClientOverviewPageProps {
  user: AuthUser;
  cases: LegalCase[];
  activeDraft: ClientCaseDraft | null;
  documents: ClientDocumentItem[];
  consultations: ConsultationItem[];
  notifications: ClientNotification[];
  onStartNewCase: () => void;
  onContinueDraft: () => void;
  onNavigate: (page: ClientPageId, caseId?: string) => void;
}

export const ClientOverviewPage: React.FC<ClientOverviewPageProps> = ({
  user,
  cases,
  activeDraft,
  documents,
  consultations,
  notifications,
  onStartNewCase,
  onContinueDraft,
  onNavigate,
}) => {
  const firstName = user.full_name?.split(' ')[0] || 'there';
  const activeCases = cases.filter((c) => c.status !== 'COMPLETED');
  const pendingProposals = cases.flatMap((c) =>
    (c.quotes || [])
      .filter(() => c.status === 'OPEN_FOR_QUOTES')
      .map((q) => ({ caseId: c.id, caseTitle: c.title, quote: q }))
  );
  const upcomingConsultations = consultations.filter(
    (c) => c.status === 'CONFIRMED' || c.status === 'SCHEDULED' || c.status === 'RESCHEDULED'
  );
  const recentDocs = documents.slice(0, 4);
  const recentActivity = notifications.slice(0, 4);

  return (
    <div className="space-y-6">
      {/* Calm Welcome & Primary Action */}
      <section className="rounded-2xl bg-white border border-stone-200 p-6 sm:p-8">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-[#3B5611] bg-[#F3F6EC] border border-[#D6E3BC] px-3 py-1 rounded-full mb-3">
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Private client workspace · Nothing is shared until you confirm</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111512]">
              Welcome back, {firstName}
            </h1>
            <p className="mt-2 text-sm text-[#464D45] leading-relaxed">
              Explain your situation at your own pace, organize documents privately, and decide if and when you want to request proposals from verified advocates.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {activeDraft ? (
              <button
                type="button"
                onClick={onContinueDraft}
                className="px-5 py-3 rounded-xl bg-[#C5F154] text-[#111512] font-bold text-sm hover:bg-[#d2f772] transition inline-flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-[#111512]"
              >
                <MessageSquare className="w-4 h-4" aria-hidden="true" />
                <span>Continue your case</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={onStartNewCase}
              className={`px-5 py-3 rounded-xl font-bold text-sm transition inline-flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-[#111512] ${
                activeDraft
                  ? 'bg-[#ECECE5] text-[#111512] border border-stone-300 hover:bg-stone-200/70'
                  : 'bg-[#C5F154] text-[#111512] hover:bg-[#d2f772]'
              }`}
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Start a new case</span>
            </button>
          </div>
        </div>
      </section>

      <NoticeBanner tone="info" title="About NYAYA’s AI assistant">
        The assistant provides plain-language educational information and helps structure your notes. It is not a lawyer, does not give legal advice, and cannot predict or guarantee any legal outcome.
      </NoticeBanner>

      {/* Main Grid: Active Cases & Proposals / Consultations */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Columns: Active Cases + Recent Documents */}
        <div className="lg:col-span-2 space-y-6">
          <section className="rounded-2xl bg-white border border-stone-200 p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#111512]">Your cases</h2>
                <p className="text-xs text-[#596058]">Current stage and next step for each matter.</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('cases')}
                className="text-xs font-semibold text-[#111512] hover:underline inline-flex items-center gap-1"
              >
                <span>View all cases</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {activeDraft && (
              <div className="mb-3 p-4 rounded-xl bg-[#F7F7F3] border border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <PrivacyBadge status="PRIVATE" />
                    <span className="text-xs text-[#596058]">{activeDraft.category}</span>
                  </div>
                  <div className="font-semibold text-sm text-[#111512]">
                    {activeDraft.title || 'Untitled private draft'}
                  </div>
                  <p className="text-xs text-[#4F564F]">
                    Next step: Continue conversation or review notes before sharing.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onContinueDraft}
                  className="px-3.5 py-2 rounded-lg bg-white border border-stone-300 text-xs font-semibold text-[#111512] hover:bg-stone-100 shrink-0"
                >
                  Open draft
                </button>
              </div>
            )}

            {activeCases.length === 0 && !activeDraft ? (
              <div className="p-6 rounded-xl bg-[#F7F7F3] border border-stone-200 text-center">
                <p className="text-sm font-medium text-[#111512]">You have no active cases yet.</p>
                <p className="text-xs text-[#596058] mt-1">
                  Start a private conversation to organize your situation and documents at your own pace.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {activeCases.slice(0, 3).map((c) => (
                  <div
                    key={c.id}
                    className="p-4 rounded-xl bg-[#F7F7F3] border border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusPill status={c.status} />
                        <PrivacyBadge status="SHARED" labelOverride="Shared with advocates" />
                      </div>
                      <div className="font-semibold text-sm text-[#111512] truncate">{c.title}</div>
                      <div className="text-xs text-[#596058]">
                        {c.domain} · {c.quotes?.length || 0} proposal{(c.quotes?.length || 0) === 1 ? '' : 's'} received
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate('case-detail', c.id)}
                      className="px-3.5 py-2 rounded-lg bg-white border border-stone-300 text-xs font-semibold text-[#111512] hover:bg-stone-100 shrink-0"
                    >
                      Open case
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Recently Uploaded Documents */}
          <section className="rounded-2xl bg-white border border-stone-200 p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#111512]">Recent documents</h2>
                <p className="text-xs text-[#596058]">Saved privately unless explicitly included in a shared case.</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('documents')}
                className="text-xs font-semibold text-[#111512] hover:underline inline-flex items-center gap-1"
              >
                <span>My documents</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {recentDocs.length === 0 ? (
              <p className="text-xs text-[#596058] py-3">
                No documents uploaded yet. You can upload a notice, agreement, or receipt inside any conversation.
              </p>
            ) : (
              <div className="divide-y divide-stone-200">
                {recentDocs.map((doc) => (
                  <div key={doc.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-lg bg-[#ECECE5] flex items-center justify-center text-[#111512] shrink-0">
                        <FileText className="w-4 h-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[#111512] truncate">{doc.name}</div>
                        <div className="text-xs text-[#596058] truncate">{doc.caseTitle}</div>
                      </div>
                    </div>
                    <PrivacyBadge
                      status={doc.sharingStatus}
                      labelOverride={doc.sharingStatus === 'PRIVATE' ? 'Private' : 'Shared'}
                    />
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Proposals to Review, Upcoming Consultations, Activity Feed */}
        <div className="space-y-6">
          <section className="rounded-2xl bg-white border border-stone-200 p-5">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="font-display text-base font-bold text-[#111512] inline-flex items-center gap-2">
                <Briefcase className="w-4 h-4 text-[#3B5611]" aria-hidden="true" />
                <span>Proposals to review</span>
              </h2>
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-[#ECECE5] text-[#111512]">
                {pendingProposals.length}
              </span>
            </div>
            {pendingProposals.length === 0 ? (
              <p className="text-xs text-[#596058] leading-relaxed">
                No proposals waiting for review right now. When you share a case, advocates send scope and fee proposals here.
              </p>
            ) : (
              <div className="space-y-2.5">
                {pendingProposals.slice(0, 3).map((item) => (
                  <div key={item.quote.id} className="p-3 rounded-xl bg-[#F7F7F3] border border-stone-200">
                    <div className="text-xs font-semibold text-[#111512]">{item.quote.counselName}</div>
                    <div className="text-[11px] text-[#596058] truncate">{item.caseTitle}</div>
                    <div className="mt-1.5 flex items-center justify-between text-xs">
                      <span className="font-bold text-[#111512]">₹{item.quote.proposedFee.toLocaleString('en-IN')}</span>
                      <button
                        type="button"
                        onClick={() => onNavigate('proposals')}
                        className="font-semibold text-[#3B5611] hover:underline"
                      >
                        Compare
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl bg-white border border-stone-200 p-5">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="font-display text-base font-bold text-[#111512] inline-flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#3B5611]" aria-hidden="true" />
                <span>Upcoming consultations</span>
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('consultations')}
                className="text-xs font-semibold text-[#111512] hover:underline"
              >
                All
              </button>
            </div>
            {upcomingConsultations.length === 0 ? (
              <p className="text-xs text-[#596058] leading-relaxed">
                No consultations scheduled yet. You can request one from Find an Advocate or after accepting a proposal.
              </p>
            ) : (
              <div className="space-y-2.5">
                {upcomingConsultations.slice(0, 2).map((con) => (
                  <div key={con.id} className="p-3 rounded-xl bg-[#F7F7F3] border border-stone-200 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#111512]">{con.advocateName}</span>
                      <StatusPill status={con.status} />
                    </div>
                    <div className="text-[11px] text-[#4F564F]">
                      {con.dateIso} · {con.localTime} ({con.durationMin} min {con.type})
                    </div>
                    {con.status === 'CONFIRMED' && (
                      <button
                        type="button"
                        onClick={() => onNavigate('room', con.caseId)}
                        className="mt-1 text-xs font-semibold text-[#3B5611] hover:underline"
                      >
                        Open private room →
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl bg-white border border-stone-200 p-5">
            <h2 className="font-display text-base font-bold text-[#111512] mb-3">Recent activity</h2>
            {recentActivity.length === 0 ? (
              <p className="text-xs text-[#596058]">No updates yet.</p>
            ) : (
              <ul className="space-y-2.5">
                {recentActivity.map((n) => (
                  <li key={n.id} className="flex items-start gap-2 text-xs">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#3B5611] shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <div className="font-medium text-[#111512]">{n.title}</div>
                      <div className="text-[11px] text-[#596058]">{n.timestamp}</div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
