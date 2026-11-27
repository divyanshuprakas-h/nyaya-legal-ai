import React from 'react';
import {
  Video,
  Clock,
  CheckCircle2,
  FileText,
  GraduationCap,
  Scale,
  MapPin,
  ShieldCheck,
  Lock,
  ArrowRight,
} from 'lucide-react';
import { LegalCase, UserRole } from '../types';
import { NYAYA_THEME } from './NyayaTheme';

interface LawyerBidsViewProps {
  cases: LegalCase[];
  userRole: UserRole;
  currentUserId: string;
  onEnterVideoRoom: (caseItem: LegalCase) => void;
  onGoToRadar: () => void;
}

export const LawyerBidsView: React.FC<LawyerBidsViewProps> = ({
  cases,
  userRole,
  currentUserId,
  onEnterVideoRoom,
  onGoToRadar,
}) => {
  const relevantCases = cases.filter((c) =>
    c.quotes.some((q) => (q.counselId ? q.counselId === currentUserId : q.counselType === userRole))
  );

  return (
    <div className={`flex-1 w-full overflow-y-auto ${NYAYA_THEME.pageShell}`}>
      <div className="max-w-5xl mx-auto p-4 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-stone-200 gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-[#111512] tracking-tight">
              {userRole === 'STUDENT_INTERN' ? 'My Research Proposals' : 'My Submitted Proposals'}
            </h1>
            <p className="text-xs text-[#596058] mt-1">
              Track client review status. Consultation access unlocks only if the client selects your proposal.
            </p>
          </div>

          <button
            type="button"
            onClick={onGoToRadar}
            className={`${NYAYA_THEME.secondaryBtn} shrink-0`}
          >
            Browse Case Radar
          </button>
        </div>

        {/* Consultation Room Security & Gating Protocol Banner */}
        <div className="p-4 rounded-2xl bg-white border border-stone-200 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-8 h-8 rounded-xl bg-[#EAF4D3] text-[#24370A] flex items-center justify-center shrink-0 mt-0.5">
              <ShieldCheck className="w-4 h-4 text-[#3B5611]" aria-hidden="true" />
            </div>
            <div className="text-xs space-y-0.5">
              <div className="font-bold text-[#111512]">Consultation Room Access Protocol</div>
              <p className="text-[#596058] leading-relaxed">
                As per privacy &amp; Bar Council compliance, real-time video consultation unlocks automatically once the citizen reviews and accepts your proposal.
              </p>
            </div>
          </div>
          <span className={`text-[11px] px-2.5 py-1 rounded-full font-semibold shrink-0 ${NYAYA_THEME.badgeVerified} inline-flex items-center gap-1`}>
            <Lock className="w-3 h-3 text-[#3B5611]" />
            <span>Escrow Protected</span>
          </span>
        </div>

        {relevantCases.length === 0 ? (
          <div className={`${NYAYA_THEME.card} p-10 text-center space-y-3`}>
            <div className="w-11 h-11 rounded-xl bg-[#ECECE5] text-[#111512] flex items-center justify-center mx-auto">
              <FileText className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="font-display text-base font-bold text-[#111512]">No proposals submitted yet</div>
            <p className="text-xs text-[#596058] max-w-md mx-auto leading-relaxed">
              Open the Discovery Radar to review privacy-masked client summaries and submit a transparent fixed-fee proposal.
            </p>
            <button
              type="button"
              onClick={onGoToRadar}
              className={NYAYA_THEME.primaryBtn}
            >
              Go to Discovery Radar
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {relevantCases.map((c) => {
              const myQuote = c.quotes.find((q) =>
                q.counselId ? q.counselId === currentUserId : q.counselType === userRole
              );
              const isAccepted =
                (c.status === 'COUNSEL_ASSIGNED' || c.status === 'COMPLETED') &&
                c.acceptedQuoteId === myQuote?.id;
              const isRejected =
                (c.status === 'COUNSEL_ASSIGNED' || c.status === 'COMPLETED') &&
                c.acceptedQuoteId !== myQuote?.id;

              return (
                <article
                  key={c.id}
                  className={`p-5 rounded-2xl border transition-all ${
                    isAccepted
                      ? 'bg-white border-[#111512] shadow-xs'
                      : 'bg-white border-stone-200'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="space-y-2 flex-1">
                      <div className="flex items-center flex-wrap gap-2">
                        <span className={`text-[11px] px-2.5 py-0.5 rounded-full font-semibold ${NYAYA_THEME.badgeMuted}`}>
                          {c.domain}
                        </span>
                        <span className="text-xs text-[#596058] inline-flex items-center gap-1">
                          <MapPin className="w-3 h-3" aria-hidden="true" />
                          <span>{c.clientCity}</span>
                        </span>
                        <span
                          className={`text-[11px] px-2.5 py-0.5 rounded-full font-semibold ${
                            isAccepted
                              ? NYAYA_THEME.badgeVerified
                              : isRejected
                                ? NYAYA_THEME.badgeMuted
                                : NYAYA_THEME.badgePending
                          }`}
                        >
                          {isAccepted
                            ? c.status === 'COMPLETED'
                              ? 'Completed'
                              : 'Selected — Room Unlocked'
                            : isRejected
                              ? 'Client Chose Another Provider'
                              : 'Awaiting Client Review'}
                        </span>
                      </div>

                      <h2 className="font-display text-base font-bold text-[#111512]">{c.title}</h2>

                      {myQuote && (
                        <div className="text-xs text-[#464D45] space-y-1">
                          <div className="inline-flex items-center gap-1.5 text-[#111512] font-semibold">
                            {myQuote.counselType === 'STUDENT_INTERN' ? (
                              <GraduationCap className="w-3.5 h-3.5 text-[#3B5611]" aria-hidden="true" />
                            ) : (
                              <Scale className="w-3.5 h-3.5 text-[#3B5611]" aria-hidden="true" />
                            )}
                            <span>Scope: {myQuote.scopeOfWork}</span>
                          </div>
                          <div className="text-[#596058]">
                            Quoted ₹{myQuote.proposedFee.toLocaleString()} &bull; {myQuote.turnaroundDays} {myQuote.turnaroundDays === 1 ? 'day' : 'days'} turnaround
                          </div>
                          {myQuote.exclusions && (
                            <div className="text-[11px] text-[#596058]">Exclusions: {myQuote.exclusions}</div>
                          )}
                        </div>
                      )}

                      {/* Proposal Lifecycle Progress Tracker */}
                      <div className="pt-2 flex items-center gap-2 text-[11px]">
                        <span className="inline-flex items-center gap-1 text-[#24370A] font-semibold">
                          <CheckCircle2 className="w-3 h-3 text-[#3B5611]" />
                          <span>Submitted</span>
                        </span>
                        <ArrowRight className="w-3 h-3 text-stone-400" />
                        <span className={`inline-flex items-center gap-1 ${
                          isAccepted
                            ? 'text-[#24370A] font-semibold'
                            : isRejected
                              ? 'text-stone-400 line-through'
                              : 'text-amber-900 font-semibold'
                        }`}>
                          {isAccepted ? (
                            <CheckCircle2 className="w-3 h-3 text-[#3B5611]" />
                          ) : isRejected ? (
                            <Clock className="w-3 h-3 text-stone-400" />
                          ) : (
                            <Clock className="w-3 h-3 text-amber-700 animate-pulse" />
                          )}
                          <span>Client Review</span>
                        </span>
                        <ArrowRight className="w-3 h-3 text-stone-400" />
                        <span className={`inline-flex items-center gap-1 ${
                          isAccepted ? 'text-[#24370A] font-semibold' : 'text-stone-400'
                        }`}>
                          {isAccepted ? (
                            <Video className="w-3 h-3 text-[#3B5611]" />
                          ) : (
                            <Lock className="w-3 h-3 text-stone-400" />
                          )}
                          <span>{isAccepted ? 'Room Unlocked' : 'Gated Room'}</span>
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {isAccepted ? (
                        <button
                          type="button"
                          onClick={() => onEnterVideoRoom(c)}
                          className={NYAYA_THEME.primaryBtn}
                        >
                          <Video className="w-4 h-4" aria-hidden="true" />
                          <span>Open Consultation Room</span>
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs text-[#596058] px-3 py-1.5 rounded-xl bg-[#F7F7F3] border border-stone-200">
                          {isRejected ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
                          <span>{isRejected ? 'Closed' : 'Pending'}</span>
                        </span>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
