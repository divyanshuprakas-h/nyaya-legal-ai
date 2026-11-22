import React, { useState } from 'react';
import {
  ShieldCheck,
  Star,
  Clock,
  GraduationCap,
  Scale,
  Check,
  Video,
  Plus,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  X,
} from 'lucide-react';
import { LegalCase, AdvocateQuote } from '../types';
import { PLATFORM_FLAT_FEE_INR } from '../data/statutes';

interface ClientProposalsViewProps {
  cases: LegalCase[];
  onAcceptProposal: (caseId: string, quote: AdvocateQuote) => Promise<void> | void;
  onEnterVideoRoom: (caseItem: LegalCase) => void;
  onPublishNewCase?: () => void;
  onDeleteCase?: (caseId: string) => Promise<void> | void;
  statusMessage?: { type: 'success' | 'error'; text: string } | null;
}

export const ClientProposalsView: React.FC<ClientProposalsViewProps> = ({
  cases,
  onAcceptProposal,
  onEnterVideoRoom,
  onPublishNewCase,
  onDeleteCase,
  statusMessage,
}) => {
  const [confirmTarget, setConfirmTarget] = useState<{ caseItem: LegalCase; quote: AdvocateQuote } | null>(null);
  const [accepting, setAccepting] = useState(false);

  const handleConfirmedAccept = async () => {
    if (!confirmTarget) return;
    setAccepting(true);
    try {
      await onAcceptProposal(confirmTarget.caseItem.id, confirmTarget.quote);
      setConfirmTarget(null);
    } finally {
      setAccepting(false);
    }
  };

  return (
    <div className="flex-1 w-full max-w-5xl mx-auto p-4 sm:p-8 overflow-y-auto space-y-6 text-[#e5e5e5] bg-[#0a0a0a]">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-white/[0.08] gap-4">
        <div>
          <h1 className="text-xl font-bold text-white tracking-tight">My Cases &amp; Proposals</h1>
          <p className="text-xs text-white/60 mt-1">
            Compare Advocates and Law Student research offers transparently. The consultation room opens once you confirm a selection.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-500/10 border border-sky-500/25 text-sky-200 text-xs font-medium">
            <ShieldCheck className="w-4 h-4 text-sky-400" aria-hidden="true" />
            <span>Demo Escrow Ledger (No Real Payment)</span>
          </div>
          {onPublishNewCase && (
            <button
              type="button"
              onClick={onPublishNewCase}
              className="px-4 py-2 rounded-xl bg-white text-black text-xs font-semibold hover:bg-neutral-200 inline-flex items-center gap-1.5 transition"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Publish New Case</span>
            </button>
          )}
        </div>
      </div>

      {statusMessage && (
        <div
          role={statusMessage.type === 'error' ? 'alert' : 'status'}
          className={`p-3.5 rounded-xl text-xs flex items-start gap-2.5 border ${
            statusMessage.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
          }`}
        >
          {statusMessage.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
          )}
          <span>{statusMessage.text}</span>
        </div>
      )}

      {cases.length === 0 ? (
        <div className="p-10 text-center rounded-2xl bg-[#12141a] border border-white/10 space-y-4">
          <h2 className="text-base font-semibold text-white">No published cases yet</h2>
          <p className="text-xs text-white/60 max-w-md mx-auto">
            Publish a redacted brief when you are ready to invite fixed-fee proposals from Enrolled Advocates or supervised Student Interns.
          </p>
          {onPublishNewCase && (
            <button
              type="button"
              onClick={onPublishNewCase}
              className="px-5 py-2.5 rounded-xl bg-white text-black text-xs font-semibold hover:bg-neutral-200 transition"
            >
              Create First Case Brief
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {cases.map((caseItem) => {
            const isAssigned = caseItem.status === 'COUNSEL_ASSIGNED' || caseItem.status === 'COMPLETED';
            const advocateQuotes = caseItem.quotes.filter((q) => q.counselType === 'ADVOCATE');
            const studentQuotes = caseItem.quotes.filter((q) => q.counselType === 'STUDENT_INTERN');

            return (
              <section
                key={caseItem.id}
                aria-label={caseItem.title}
                className="p-5 sm:p-6 rounded-2xl bg-[#12141a] border border-white/10 space-y-5"
              >
                {/* Case Header */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between pb-4 border-b border-white/10 gap-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center flex-wrap gap-2">
                      <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-white/10 text-white font-medium">
                        {caseItem.domain}
                      </span>
                      <span className="text-xs text-white/60">{caseItem.clientCity}</span>
                      {caseItem.urgency && (
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/25">
                          {caseItem.urgency}
                        </span>
                      )}
                      {caseItem.isDemo && (
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/25">
                          Demo Seeded Case
                        </span>
                      )}
                      <span
                        className={`text-[11px] px-2.5 py-0.5 rounded-full font-semibold ${
                          caseItem.status === 'COMPLETED'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : isAssigned
                              ? 'bg-white text-black'
                              : 'bg-white/10 text-white/75'
                        }`}
                      >
                        {caseItem.status === 'COMPLETED'
                          ? 'Completed'
                          : isAssigned
                            ? 'Proposal Selected'
                            : 'Open for Proposals'}
                      </span>
                    </div>
                    <h2 className="text-base font-bold text-white">{caseItem.title}</h2>
                    {caseItem.incidentDate && (
                      <div className="text-xs text-white/55">Reference Date: {caseItem.incidentDate}</div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {!isAssigned && onDeleteCase && (
                      <button
                        type="button"
                        onClick={() => onDeleteCase(caseItem.id)}
                        className="px-3 py-1.5 rounded-lg border border-rose-500/30 text-rose-300 hover:bg-rose-500/15 text-xs font-medium inline-flex items-center gap-1.5 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Withdraw Case</span>
                      </button>
                    )}
                    {isAssigned && (
                      <button
                        type="button"
                        onClick={() => onEnterVideoRoom(caseItem)}
                        className="px-4 py-2 rounded-xl bg-white hover:bg-neutral-200 text-black text-xs font-semibold inline-flex items-center gap-2 transition"
                      >
                        <Video className="w-4 h-4" aria-hidden="true" />
                        <span>Open Consultation Room</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Proposal Comparison List */}
                {caseItem.quotes.length === 0 ? (
                  <div className="py-6 px-4 text-center text-xs text-white/55 bg-black/40 rounded-xl border border-white/10">
                    No proposals received yet. Advocates and verified Law Student Interns can view your redacted summary on the Discovery Radar.
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-white/65">
                      <span className="font-semibold uppercase tracking-wider">
                        Proposal Comparison ({caseItem.quotes.length})
                      </span>
                      <span>
                        {advocateQuotes.length} Advocate &bull; {studentQuotes.length} Student Research
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      {caseItem.quotes.map((quote) => {
                        const isStudent = quote.counselType === 'STUDENT_INTERN';
                        const isSelected = caseItem.acceptedQuoteId === quote.id;

                        return (
                          <article
                            key={quote.id}
                            className={`p-4 rounded-xl border flex flex-col justify-between gap-4 ${
                              isSelected
                                ? 'bg-[#1a1d26] border-sky-400'
                                : 'bg-black/40 border-white/10 hover:border-white/25'
                            }`}
                          >
                            <div className="space-y-2.5 text-xs">
                              <div className="flex items-start justify-between gap-2">
                                <div className="space-y-1">
                                  <div className="flex items-center flex-wrap gap-1.5">
                                    <span className="text-sm font-bold text-white">{quote.counselName}</span>
                                    {quote.isVerified ? (
                                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 text-[10px] font-medium">
                                        Admin KYC Verified
                                      </span>
                                    ) : (
                                      <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/25 text-[10px]">
                                        KYC Unverified
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1.5 text-white/60">
                                    {isStudent ? (
                                      <GraduationCap className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                                    ) : (
                                      <Scale className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                                    )}
                                    <span>{quote.barOrCollege}</span>
                                    {!isStudent && <span>&bull; {quote.experienceYears} yrs practice</span>}
                                  </div>
                                </div>

                                <div className="text-right shrink-0">
                                  <div className="text-base font-bold text-white">
                                    ₹{quote.proposedFee.toLocaleString()}
                                  </div>
                                  <div className="text-[11px] text-white/55 inline-flex items-center gap-1">
                                    <Clock className="w-3 h-3" aria-hidden="true" />
                                    <span>{quote.turnaroundDays} day delivery</span>
                                  </div>
                                </div>
                              </div>

                              <div
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border ${
                                  isStudent
                                    ? 'bg-amber-500/10 border-amber-500/25 text-amber-200'
                                    : 'bg-sky-500/10 border-sky-500/25 text-sky-200'
                                }`}
                              >
                                {isStudent
                                  ? 'Supervised Academic Research Memo Only — Not legal advice or court representation'
                                  : 'Licensed Advocate Service — Consultation & formal legal scope'}
                              </div>

                              <div className="space-y-1 text-white/80">
                                <div>
                                  <span className="text-white/50 font-semibold">Included Scope: </span>
                                  {quote.scopeOfWork}
                                </div>
                                <div>
                                  <span className="text-white/50 font-semibold">Exclusions: </span>
                                  {quote.exclusions ||
                                    (isStudent
                                      ? 'No formal legal advice or representation.'
                                      : 'Statutory court fees & filing stamps excluded unless agreed.')}
                                </div>
                              </div>

                              <blockquote className="p-2.5 rounded-lg bg-white/[0.03] border border-white/10 text-white/75 italic">
                                &ldquo;{quote.coverNote}&rdquo;
                              </blockquote>
                            </div>

                            <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1 text-xs text-white/65">
                                <Star className="w-3.5 h-3.5 text-amber-300 fill-amber-300" aria-hidden="true" />
                                <span>{quote.rating} rating</span>
                                {quote.isDemo && <span className="text-white/40">&bull; Demo</span>}
                              </span>

                              {isSelected ? (
                                <span className="px-3.5 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-xs font-semibold inline-flex items-center gap-1.5">
                                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Selected</span>
                                </span>
                              ) : !isAssigned ? (
                                <button
                                  type="button"
                                  onClick={() => setConfirmTarget({ caseItem, quote })}
                                  className="px-4 py-2 rounded-xl bg-white hover:bg-neutral-200 text-black text-xs font-semibold transition"
                                >
                                  Review &amp; Select Proposal
                                </button>
                              ) : (
                                <span className="text-xs text-white/40 font-medium">Not Selected</span>
                              )}
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Explicit Proposal Selection & Demo Escrow Disclosure Confirmation Modal */}
      {confirmTarget && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-proposal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !accepting) setConfirmTarget(null);
          }}
        >
          <div
            className="w-full max-w-md bg-[#111318] border border-white/15 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between bg-[#151820]">
              <h2 id="confirm-proposal-title" className="text-base font-bold text-white">
                Confirm Proposal Selection
              </h2>
              <button
                type="button"
                disabled={accepting}
                onClick={() => setConfirmTarget(null)}
                aria-label="Cancel proposal confirmation"
                className="p-1.5 text-white/60 hover:text-white rounded-lg hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs text-white/80 leading-relaxed">
              <div className="p-3.5 rounded-xl bg-black/50 border border-white/10 space-y-1.5">
                <div className="font-semibold text-white text-sm">{confirmTarget.quote.counselName}</div>
                <div className="text-white/60">
                  {confirmTarget.quote.counselType === 'STUDENT_INTERN'
                    ? 'Law Student Intern — Academic Research Memo Only'
                    : 'Bar Council Enrolled Advocate'} &bull; {confirmTarget.quote.barOrCollege}
                </div>
                <div className="pt-1 text-white/75">
                  <strong>Scope:</strong> {confirmTarget.quote.scopeOfWork}
                </div>
                <div className="text-white/60">
                  <strong>Exclusions:</strong> {confirmTarget.quote.exclusions || 'Standard exclusions apply.'}
                </div>
              </div>

              {/* Transparent Fee Breakdown */}
              {(() => {
                const total = confirmTarget.quote.proposedFee;
                const fee = total === 0 ? 0 : PLATFORM_FLAT_FEE_INR;
                const grandTotal = total + fee;
                return (
                  <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-1.5 text-xs">
                    <div className="font-semibold text-white">Fee &amp; Demo Escrow Breakdown</div>
                    <div className="flex justify-between">
                      <span className="text-white/80">Counsel Professional Fee (100% Payout)</span>
                      <span className="font-semibold text-white">₹{total.toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between text-white/65">
                      <span>Platform Tech &amp; Escrow Fee (Flat)</span>
                      <span>{total === 0 ? '₹0 (Waived for Pro Bono)' : `₹${fee.toLocaleString()}`}</span>
                    </div>
                    <div className="flex justify-between text-white font-semibold pt-1 border-t border-white/10">
                      <span>Total Demo Commitment</span>
                      <span>₹{grandTotal.toLocaleString()}</span>
                    </div>
                  </div>
                );
              })()}

              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-100 space-y-1">
                <div className="font-semibold text-amber-300">Prototype Demo Commitment Disclosure</div>
                <p>
                  No real UPI, card, or bank transaction is charged in this prototype. Confirming will lock this case to the selected provider, create a <strong>Demo Escrow Simulation</strong> record in SQLite, reject competing proposals, and unlock the Consultation Room.
                </p>
              </div>
            </div>

            <div className="px-5 py-4 border-t border-white/10 bg-[#151820] flex items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                disabled={accepting}
                onClick={() => setConfirmTarget(null)}
                className="px-4 py-2 rounded-xl border border-white/15 text-xs font-medium text-white/80 hover:bg-white/10 transition"
              >
                Go Back
              </button>
              <button
                type="button"
                disabled={accepting}
                onClick={handleConfirmedAccept}
                className="px-4 py-2 rounded-xl bg-white hover:bg-neutral-200 text-black text-xs font-semibold transition"
              >
                {accepting ? 'Recording Selection...' : 'Confirm & Unlock Consultation'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
