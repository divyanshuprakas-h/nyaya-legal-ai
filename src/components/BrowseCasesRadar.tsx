import React, { useState, useEffect, useMemo } from 'react';
import {
  Search,
  MapPin,
  FileText,
  Send,
  ShieldCheck,
  Video,
  Check,
  AlertCircle,
  GraduationCap,
  Scale,
  Calendar,
  List,
  Eye,
  BookOpen,
  CheckCircle,
  Lock,
} from 'lucide-react';
import { LegalCase, UserRole } from '../types';
import { NYAYA_THEME } from './NyayaTheme';
import {
  ADVOCATE_SCOPES,
  CASE_DOMAINS,
  STUDENT_ALLOWED_SCOPES,
} from '../data/statutes';

interface BrowseCasesRadarProps {
  cases: LegalCase[];
  onSubmitBid: (
    caseId: string,
    quote: {
      proposedFee: number;
      turnaroundDays: number;
      scopeOfWork: string;
      exclusions: string;
      coverNote: string;
    }
  ) => Promise<{ ok: boolean; error?: string }>;
  onJoinVideoRoom: (caseItem: LegalCase) => void;
  onSelectStatute?: (statute: string) => void;
  userRole: UserRole;
  currentUserId?: string;
  kycStatus: 'PENDING' | 'VERIFIED' | 'REJECTED';
}

export const BrowseCasesRadar: React.FC<BrowseCasesRadarProps> = ({
  cases,
  onSubmitBid,
  onJoinVideoRoom,
  onSelectStatute,
  userRole,
  currentUserId,
  kycStatus,
}) => {
  const isStudent = userRole === 'STUDENT_INTERN';

  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(cases[0]?.id || null);
  const [mobilePane, setMobilePane] = useState<'list' | 'detail'>('list');
  const [searchFilter, setSearchFilter] = useState('');
  const [selectedDomain, setSelectedDomain] = useState('ALL');

  const [feeInput, setFeeInput] = useState<string>(isStudent ? '499' : '2500');
  const [daysInput, setDaysInput] = useState<string>(isStudent ? '1' : '2');
  const [scopeOfWork, setScopeOfWork] = useState<string>(
    isStudent ? STUDENT_ALLOWED_SCOPES[0] : ADVOCATE_SCOPES[0]
  );
  const [exclusions, setExclusions] = useState<string>(
    isStudent
      ? 'No formal legal advice, pleading/notice drafting for filing, or court representation. Supervised academic research memo only.'
      : 'Court vakalatnama/appearance charges and third-party filing fees excluded unless agreed separately.'
  );
  const [coverNote, setCoverNote] = useState<string>(
    isStudent
      ? 'I will prepare a structured preliminary academic research memo summarizing applicable Indian statutory sections, limitation ranges, and reported Supreme Court judgments for discussion with an enrolled advocate.'
      : 'I have reviewed the redacted brief and timeline markers and can conduct a focused consultation and written review within the quoted turnaround.'
  );

  const [confirmBinding, setConfirmBinding] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [bidSubmitted, setBidSubmitted] = useState(false);
  const [bidError, setBidError] = useState<string | null>(null);

  useEffect(() => {
    setFeeInput(isStudent ? '499' : '2500');
    setDaysInput(isStudent ? '1' : '2');
    setScopeOfWork(isStudent ? STUDENT_ALLOWED_SCOPES[0] : ADVOCATE_SCOPES[0]);
  }, [isStudent]);

  const filteredCases = useMemo(() => {
    return cases.filter((c) => {
      const q = searchFilter.trim().toLowerCase();
      const matchesSearch =
        !q ||
        c.title.toLowerCase().includes(q) ||
        c.summary.toLowerCase().includes(q) ||
        c.clientCity.toLowerCase().includes(q) ||
        c.domain.toLowerCase().includes(q);
      const matchesDomain = selectedDomain === 'ALL' || c.domain === selectedDomain;
      return matchesSearch && matchesDomain;
    });
  }, [cases, searchFilter, selectedDomain]);

  const selectedCase =
    filteredCases.find((c) => c.id === selectedCaseId) ||
    cases.find((c) => c.id === selectedCaseId) ||
    filteredCases[0] ||
    null;

  const isCaseAssigned =
    selectedCase?.status === 'COUNSEL_ASSIGNED' ||
    selectedCase?.status === 'COMPLETED' ||
    Boolean(selectedCase?.acceptedQuoteId);

  const winningQuote = selectedCase?.quotes.find((q) => q.id === selectedCase.acceptedQuoteId);
  const myExistingProposal = currentUserId
    ? selectedCase?.quotes.find((q) => q.counselId === currentUserId)
    : null;
  const isMyProposalAccepted =
    isCaseAssigned &&
    Boolean(myExistingProposal && selectedCase?.acceptedQuoteId === myExistingProposal.id);

  const isSelectedProposalAccepted =
    isCaseAssigned &&
    (userRole === 'ADMIN' || !currentUserId || winningQuote?.counselId === currentUserId);

  const trimmedFee = feeInput.trim();
  const parsedFee = Number(trimmedFee);
  const isFeeValidNumber = trimmedFee !== '' && !isNaN(parsedFee) && /^-?\d+$/.test(trimmedFee);

  const feeError = useMemo(() => {
    if (!trimmedFee) {
      return 'Please enter a proposed fee amount.';
    }
    if (!isFeeValidNumber) {
      return 'Please enter a valid whole number for fee amount (no decimals or letters).';
    }
    if (parsedFee < 0) {
      return isStudent
        ? 'Fee cannot be negative. Allowed student range is ₹0 to ₹999.'
        : 'Fee cannot be negative. Minimum consultation fee is ₹500.';
    }
    if (isStudent && parsedFee > 999) {
      return 'Student research memos are capped at ₹999 maximum by academic policy.';
    }
    if (!isStudent && parsedFee < 500) {
      return 'Minimum advocate consultation fee is ₹500.';
    }
    if (!isStudent && parsedFee > 500000) {
      return 'Proposed fee exceeds platform maximum limit of ₹5,00,000.';
    }
    return null;
  }, [trimmedFee, isFeeValidNumber, parsedFee, isStudent]);

  const trimmedDays = daysInput.trim();
  const parsedDays = Number(trimmedDays);
  const isDaysValidNumber = trimmedDays !== '' && !isNaN(parsedDays) && /^\d+$/.test(trimmedDays);

  const daysError = useMemo(() => {
    if (!trimmedDays) {
      return 'Please enter turnaround days.';
    }
    if (!isDaysValidNumber) {
      return 'Turnaround must be a positive whole number of days.';
    }
    if (parsedDays < 1 || parsedDays > 90) {
      return 'Turnaround must be between 1 and 90 days.';
    }
    return null;
  }, [trimmedDays, isDaysValidNumber, parsedDays]);

  const validateQuote = (): string | null => {
    if (feeError) return feeError;
    if (daysError) return daysError;
    if (scopeOfWork.trim().length < 10) {
      return 'Scope of work must be at least 10 characters.';
    }
    if (coverNote.trim().length < 15) {
      return 'Please provide at least 15 characters explaining your approach.';
    }
    if (!confirmBinding) {
      return 'Please tick the binding proposal acknowledgment before submitting.';
    }
    return null;
  };

  const handleBidSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCase) return;
    setBidError(null);

    const validationError = validateQuote();
    if (validationError) {
      setBidError(validationError);
      return;
    }

    setSubmitting(true);
    try {
      const res = await onSubmitBid(selectedCase.id, {
        proposedFee: parsedFee,
        turnaroundDays: parsedDays,
        scopeOfWork: scopeOfWork.trim(),
        exclusions: exclusions.trim(),
        coverNote: coverNote.trim(),
      });

      if (!res.ok) {
        setBidError(res.error || 'Failed to submit proposal.');
        return;
      }

      setBidSubmitted(true);
      setConfirmBinding(false);
      setTimeout(() => setBidSubmitted(false), 3000);
    } finally {
      setSubmitting(false);
    }
  };

  const filterOptions = ['ALL', ...CASE_DOMAINS];

  return (
    <div className={`flex-1 w-full h-full flex flex-col md:flex-row overflow-hidden ${NYAYA_THEME.pageShell}`}>
      {/* Mobile Pane Switcher */}
      <div className="flex md:hidden border-b border-stone-200 bg-white p-2 gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setMobilePane('list')}
          className={`flex-1 py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition ${
            mobilePane === 'list' ? 'bg-[#111512] text-white' : 'bg-[#ECECE5] text-[#596058]'
          }`}
        >
          <List className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Cases List ({filteredCases.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('detail')}
          className={`flex-1 py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition ${
            mobilePane === 'detail' ? 'bg-[#111512] text-white' : 'bg-[#ECECE5] text-[#596058]'
          }`}
        >
          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{selectedCase ? 'Case Details & Bid' : 'Select Case'}</span>
        </button>
      </div>

      {/* Left Column: Search, Wrapped Filters, and Case Feed */}
      <aside
        aria-label="Case discovery filters and feed"
        className={`${
          mobilePane === 'list' ? 'flex' : 'hidden md:flex'
        } w-full md:w-[360px] lg:w-[400px] h-full border-b md:border-b-0 md:border-r border-stone-200 flex-col bg-white shrink-0 overflow-hidden`}
      >
        <div className="p-4 border-b border-stone-200 space-y-3 bg-[#F7F7F3] shrink-0">
          <div className="flex items-center justify-between gap-2">
            <h1 className="font-display text-xs uppercase tracking-wider font-bold text-[#111512]">
              {isStudent ? 'Academic Research Radar' : 'Case Discovery Radar'}
            </h1>
            <span className={`text-[11px] px-2.5 py-0.5 rounded-full font-semibold ${NYAYA_THEME.badgeMuted}`}>
              {filteredCases.length} {filteredCases.length === 1 ? 'Result' : 'Results'}
            </span>
          </div>

          <div className="relative">
            <label htmlFor="radar-search-input" className="sr-only">
              Search cases by keyword, statutory section, or city
            </label>
            <Search className="w-4 h-4 text-[#596058] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              id="radar-search-input"
              type="search"
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              placeholder="Search city, statute, dispute..."
              className="w-full bg-white border border-stone-300 focus:border-[#111512] rounded-xl pl-9 pr-3 py-2 text-xs text-[#111512] placeholder-[#596058] focus:outline-none transition"
            />
          </div>

          {/* Wrapped Filters */}
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter cases by legal category">
            {filterOptions.map((domain) => (
              <button
                key={domain}
                type="button"
                aria-pressed={selectedDomain === domain}
                onClick={() => setSelectedDomain(domain)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition border ${
                  selectedDomain === domain
                    ? 'bg-[#111512] text-white border-[#111512] font-semibold'
                    : 'bg-white text-[#596058] border-stone-200 hover:text-[#111512] hover:border-stone-300'
                }`}
              >
                {domain}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-stone-200">
          {filteredCases.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#596058]">
              No matters match current filters. Clear search or switch category.
            </div>
          ) : (
            filteredCases.map((c) => {
              const isSelected = selectedCase?.id === c.id;
              const isItemAssigned = c.status === 'COUNSEL_ASSIGNED' || c.status === 'COMPLETED' || Boolean(c.acceptedQuoteId);
              const isItemProposedByMe = Boolean(currentUserId && c.quotes.some((q) => q.counselId === currentUserId));

              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setSelectedCaseId(c.id);
                    setBidError(null);
                    setConfirmBinding(false);
                    setMobilePane('detail');
                  }}
                  className={`w-full text-left p-4 transition-colors block ${
                    isSelected
                      ? 'bg-[#F3F6EC] border-l-4 border-[#3B5611]'
                      : 'hover:bg-[#F7F7F3] border-l-4 border-transparent'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-xs font-bold text-[#111512] line-clamp-2 break-words [overflow-wrap:anywhere]">{c.title}</h2>
                    <div className="flex items-center gap-1 shrink-0">
                      {isItemAssigned ? (
                        <span className="text-[10px] px-1.5 py-0.5 rounded font-semibold bg-stone-200 text-stone-600">
                          Assigned
                        </span>
                      ) : isItemProposedByMe ? (
                        <span className="text-[10px] px-1.5 py-0.5 rounded font-semibold bg-[#E4ECC8] text-[#2B3A18]">
                          Proposed
                        </span>
                      ) : (
                        <span className="text-[10px] px-1.5 py-0.5 rounded font-semibold bg-emerald-100 text-emerald-800">
                          Open
                        </span>
                      )}
                      {c.isDemo && (
                        <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${NYAYA_THEME.badgeMuted}`}>
                          Demo
                        </span>
                      )}
                    </div>
                  </div>

                  <p className="text-[11px] text-[#596058] line-clamp-2 mt-1.5 leading-relaxed break-words [overflow-wrap:anywhere]">
                    {c.summary}
                  </p>

                  <div className="flex items-center justify-between text-[11px] text-[#596058] mt-2.5 gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-[#3B5611]" aria-hidden="true" />
                        <span>{c.clientCity}</span>
                      </span>
                      <span>&bull;</span>
                      <span>{c.domain}</span>
                    </div>
                    <span className="text-[#111512] font-semibold">{c.quotes.length} {c.quotes.length === 1 ? 'proposal' : 'proposals'}</span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Right Column: Privacy-Safe Details + Role-Bounded Proposal Form */}
      <main
        aria-label="Selected case summary and proposal submission"
        className={`${
          mobilePane === 'detail' ? 'block' : 'hidden md:block'
        } flex-1 h-full overflow-y-auto p-4 sm:p-8 space-y-6 bg-[#F7F7F3]`}
      >
        {/* Role & KYC Status Banners */}
        {kycStatus !== 'VERIFIED' && (userRole === 'ADVOCATE' || userRole === 'STUDENT_INTERN') && (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs flex items-start gap-3">
            <AlertCircle className="w-4 h-4 shrink-0 text-amber-700 mt-0.5" aria-hidden="true" />
            <div>
              <strong>KYC Status: {kycStatus}.</strong> You can inspect redacted briefs right now, while submitting proposals unlocks once an Admin verifies your submitted credentials.
            </div>
          </div>
        )}

        {isStudent && (
          <div className="p-4 rounded-xl bg-[#F3F6EC] border border-[#D6E3BC] text-[#2B3A18] text-xs flex items-start gap-3">
            <GraduationCap className="w-4 h-4 shrink-0 text-[#3B5611] mt-0.5" aria-hidden="true" />
            <div>
              <strong>Student Research Boundary:</strong> Law student interns may only quote up to <strong>₹999</strong> for <strong>supervised preliminary academic research memos</strong>. Drafting legal notices/pleadings for filing, giving formal legal advice, or representing clients is strictly prohibited.
            </div>
          </div>
        )}

        {selectedCase ? (
          <div className="max-w-3xl mx-auto space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between pb-4 border-b border-stone-200 gap-3">
              <div className="space-y-1.5">
                <div className="flex items-center flex-wrap gap-2">
                  <span className={`text-xs px-2.5 py-0.5 rounded-full font-semibold ${NYAYA_THEME.badgeMuted}`}>
                    {selectedCase.domain}
                  </span>
                  <span className="text-xs text-[#596058]">Jurisdiction: {selectedCase.clientCity}</span>
                  <span className="text-xs text-[#596058]">Client: {selectedCase.clientName}</span>
                  {selectedCase.urgency && (
                    <span className={`text-[11px] px-2.5 py-0.5 rounded-full font-semibold ${NYAYA_THEME.badgePending}`}>
                      {selectedCase.urgency}
                    </span>
                  )}
                  {selectedCase.incidentDate && (
                    <span className="text-xs text-[#596058] inline-flex items-center gap-1">
                      <Calendar className="w-3 h-3" aria-hidden="true" />
                      <span>{selectedCase.incidentDate}</span>
                    </span>
                  )}
                </div>
                <h2 className="font-display text-lg font-bold text-[#111512] break-words [overflow-wrap:anywhere]">{selectedCase.title}</h2>
              </div>

              {isSelectedProposalAccepted && (
                <button
                  type="button"
                  onClick={() => onJoinVideoRoom(selectedCase)}
                  className={NYAYA_THEME.primaryBtn}
                >
                  <Video className="w-4 h-4" aria-hidden="true" />
                  <span>Open Consultation Room</span>
                </button>
              )}
            </div>

            <div className={`${NYAYA_THEME.card} p-5 space-y-2`}>
              <div className="text-[11px] text-[#596058] uppercase font-bold tracking-wider">
                Privacy-Protected Factual Brief
              </div>
              <p className="text-sm text-[#111512] leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                {selectedCase.fullNarrative || selectedCase.summary}
              </p>
            </div>

            <div className={`${NYAYA_THEME.card} p-5 space-y-2.5`}>
              <div className="flex items-center justify-between">
                <div className="text-[11px] text-[#596058] uppercase font-bold tracking-wider">
                  Tagged Statutes (Verify Applicability Independently)
                </div>
                {onSelectStatute && (
                  <span className="text-[11px] text-[#596058] hidden sm:inline">
                    Click any citation to inspect in Bare Acts
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {selectedCase.statutoryCitations.map((sec, i) =>
                  onSelectStatute ? (
                    <button
                      key={i}
                      type="button"
                      onClick={() => onSelectStatute(sec)}
                      title={`View ${sec} in Bare Acts library`}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${NYAYA_THEME.badgeVerified} hover:bg-[#D6E3BC] hover:border-[#A2B877] transition inline-flex items-center gap-1 cursor-pointer`}
                    >
                      <BookOpen className="w-3 h-3 text-[#3B5611]" aria-hidden="true" />
                      <span>{sec}</span>
                    </button>
                  ) : (
                    <span
                      key={i}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${NYAYA_THEME.badgeVerified}`}
                    >
                      {sec}
                    </span>
                  )
                )}
              </div>
            </div>

            {selectedCase.documents.length > 0 && (
              <div className={`${NYAYA_THEME.card} p-5 space-y-3`}>
                <div className="text-[11px] text-[#596058] uppercase font-bold tracking-wider">
                  Redacted Case Attachments ({selectedCase.documents.length})
                </div>
                <div className="space-y-2.5">
                  {selectedCase.documents.map((d) => (
                    <div
                      key={d.id}
                      className="p-3.5 rounded-xl bg-[#F7F7F3] border border-stone-200 text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="w-4 h-4 text-[#3B5611] shrink-0" aria-hidden="true" />
                          <span className="font-semibold text-[#111512] truncate">{d.name}</span>
                          <span className="text-[#596058] shrink-0">({d.wordCount} words)</span>
                        </div>
                        <span className={`text-[11px] px-2 py-0.5 rounded-full shrink-0 font-semibold ${NYAYA_THEME.badgeMuted}`}>
                          {d.riskScore}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#464D45] font-mono leading-relaxed">
                        {d.previewSnippet}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Proposal Section */}
            {(userRole === 'ADVOCATE' || userRole === 'STUDENT_INTERN') && (
              isMyProposalAccepted ? (
                <div className={`${NYAYA_THEME.card} p-5 sm:p-6 space-y-3 bg-[#F3F6EC] border-[#A2B877]`}>
                  <div className="flex items-center gap-2">
                    <CheckCircle className="w-5 h-5 text-[#3B5611]" />
                    <h3 className="font-display text-base font-bold text-[#111512]">
                      Proposal Accepted &mdash; Matter Assigned to You
                    </h3>
                  </div>
                  <p className="text-xs text-[#35432B] leading-relaxed">
                    The client has accepted your proposal of ₹{myExistingProposal?.proposedFee.toLocaleString()} ({myExistingProposal?.turnaroundDays} {myExistingProposal?.turnaroundDays === 1 ? 'day' : 'days'}). You can proceed with deliverables and coordinate in the consultation room.
                  </p>
                  <button
                    type="button"
                    onClick={() => onJoinVideoRoom(selectedCase)}
                    className={`${NYAYA_THEME.primaryBtn} inline-flex items-center gap-2`}
                  >
                    <Video className="w-4 h-4" />
                    <span>Join Consultation Room</span>
                  </button>
                </div>
              ) : isCaseAssigned ? (
                <div className={`${NYAYA_THEME.card} p-5 sm:p-6 space-y-3 bg-stone-100/90 border-stone-300 text-stone-700`}>
                  <div className="flex items-center gap-2">
                    <Lock className="w-5 h-5 text-stone-600" />
                    <h3 className="font-display text-base font-bold text-[#111512]">
                      Matter Already Assigned &mdash; Proposals Closed
                    </h3>
                  </div>
                  <p className="text-xs text-[#596058] leading-relaxed">
                    This matter has already been assigned to counsel and is no longer accepting new proposals. You may explore other open cases in the radar.
                  </p>
                </div>
              ) : myExistingProposal ? (
                <div className={`${NYAYA_THEME.card} p-5 sm:p-6 space-y-3 bg-white border-stone-300`}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <FileText className="w-5 h-5 text-[#3B5611]" />
                      <h3 className="font-display text-base font-bold text-[#111512]">
                        Proposal Already Submitted
                      </h3>
                    </div>
                    <span className={`text-xs px-2.5 py-0.5 rounded-full font-semibold ${NYAYA_THEME.badgePending}`}>
                      {myExistingProposal.status}
                    </span>
                  </div>
                  <p className="text-xs text-[#464D45] leading-relaxed">
                    You submitted a proposal of <strong>₹{myExistingProposal.proposedFee.toLocaleString()}</strong> ({myExistingProposal.turnaroundDays} {myExistingProposal.turnaroundDays === 1 ? 'day' : 'days'}) on this matter. You will be notified as soon as the client takes an action.
                  </p>
                </div>
              ) : (
                <div className={`${NYAYA_THEME.card} p-5 sm:p-6 space-y-4`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {isStudent ? (
                        <GraduationCap className="w-4 h-4 text-[#3B5611]" aria-hidden="true" />
                      ) : (
                        <Scale className="w-4 h-4 text-[#3B5611]" aria-hidden="true" />
                      )}
                      <h3 className="font-display text-base font-bold text-[#111512]">
                        {isStudent ? 'Submit Research Memo Proposal' : 'Submit Advocate Consultation Proposal'}
                      </h3>
                    </div>
                    <span className="text-[11px] text-[#596058] inline-flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#3B5611]" aria-hidden="true" />
                      <span>100% fee to counsel &bull; Flat ₹99 platform tech fee</span>
                    </span>
                  </div>

                  {bidError && (
                    <div
                      role="alert"
                      className={`p-3 rounded-xl text-xs flex items-start gap-2 ${NYAYA_THEME.badgeRejected}`}
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
                      <span>{bidError}</span>
                    </div>
                  )}

                  {bidSubmitted && (
                    <div
                      role="status"
                      className={`p-3 rounded-xl text-xs flex items-start gap-2 ${NYAYA_THEME.badgeVerified}`}
                    >
                      <Check className="w-4 h-4 shrink-0 mt-0.5 text-[#3B5611]" />
                      <span>Proposal recorded successfully. Track it under My Proposals.</span>
                    </div>
                  )}

                  <form onSubmit={handleBidSubmit} className="space-y-4 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="proposal-fee" className="block text-[#111512] font-semibold mb-1">
                          Proposed Fee (INR) {isStudent ? '(Hard cap: ₹0–₹999)' : '*'}
                        </label>
                        <input
                          id="proposal-fee"
                          type="text"
                          inputMode="numeric"
                          required
                          value={feeInput}
                          onChange={(e) => setFeeInput(e.target.value)}
                          className={`${NYAYA_THEME.input} ${
                            feeError ? 'border-red-400 focus:border-red-500 bg-red-50/20' : ''
                          }`}
                          placeholder={isStudent ? 'e.g. 499' : 'e.g. 2500'}
                        />
                        {feeError && (
                          <p className="mt-1 text-[11px] text-red-600 font-medium flex items-center gap-1" role="alert">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>{feeError}</span>
                          </p>
                        )}
                      </div>

                      <div>
                        <label htmlFor="proposal-days" className="block text-[#111512] font-semibold mb-1">
                          Delivery Turnaround (Days) *
                        </label>
                        <input
                          id="proposal-days"
                          type="text"
                          inputMode="numeric"
                          required
                          value={daysInput}
                          onChange={(e) => setDaysInput(e.target.value)}
                          className={`${NYAYA_THEME.input} ${
                            daysError ? 'border-red-400 focus:border-red-500 bg-red-50/20' : ''
                          }`}
                          placeholder="e.g. 2"
                        />
                        {daysError && (
                          <p className="mt-1 text-[11px] text-red-600 font-medium flex items-center gap-1" role="alert">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>{daysError}</span>
                          </p>
                        )}
                      </div>
                    </div>

                    <div>
                      <label htmlFor="proposal-scope" className="block text-[#111512] font-semibold mb-1">
                        {isStudent ? 'Permitted Research Scope *' : 'Service Scope *'}
                      </label>
                      {isStudent ? (
                        <select
                          id="proposal-scope"
                          value={scopeOfWork}
                          onChange={(e) => setScopeOfWork(e.target.value)}
                          className={NYAYA_THEME.input}
                        >
                          {STUDENT_ALLOWED_SCOPES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <div className="space-y-2">
                          <select
                            aria-label="Choose advocate scope preset"
                            onChange={(e) => {
                              const val = e.target.value;
                              if (!val) return;
                              setScopeOfWork(val);
                              if (!exclusions || exclusions.includes('Court vakalatnama/appearance charges')) {
                                setExclusions('Court vakalatnama/appearance charges and third-party filing fees excluded unless agreed separately.');
                              }
                            }}
                            value={ADVOCATE_SCOPES.includes(scopeOfWork as any) ? scopeOfWork : ''}
                            className={NYAYA_THEME.input}
                          >
                            <option value="">Select preset or customize below...</option>
                            {ADVOCATE_SCOPES.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                          <input
                            id="proposal-scope"
                            type="text"
                            required
                            value={scopeOfWork}
                            onChange={(e) => setScopeOfWork(e.target.value)}
                            className={NYAYA_THEME.input}
                          />
                        </div>
                      )}
                    </div>

                    <div>
                      <label htmlFor="proposal-exclusions" className="block text-[#111512] font-semibold mb-1">
                        Explicit Exclusions (Shown to client before selection)
                      </label>
                      <input
                        id="proposal-exclusions"
                        type="text"
                        value={exclusions}
                        readOnly={isStudent}
                        onChange={(e) => setExclusions(e.target.value)}
                        className={NYAYA_THEME.input}
                      />
                    </div>

                    <div>
                      <label htmlFor="proposal-note" className="block text-[#111512] font-semibold mb-1">
                        Approach Note (Avoid outcome guarantees) *
                      </label>
                      <textarea
                        id="proposal-note"
                        rows={3}
                        required
                        value={coverNote}
                        onChange={(e) => setCoverNote(e.target.value)}
                        className={`${NYAYA_THEME.input} resize-none`}
                      />
                    </div>

                    <label className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[#F7F7F3] border border-stone-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={confirmBinding}
                        onChange={(e) => setConfirmBinding(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-stone-300 text-[#111512]"
                      />
                      <span className="text-[11px] text-[#464D45] leading-relaxed">
                        I confirm this proposal accurately states the fee (₹{isFeeValidNumber && parsedFee >= 0 ? parsedFee.toLocaleString() : '---'}), delivery timeline ({isDaysValidNumber && parsedDays > 0 ? parsedDays : '---'} {parsedDays === 1 ? 'day' : 'days'}), and exclusions, and commit to deliver the stated scope if selected by the client.
                      </span>
                    </label>

                    <button
                      type="submit"
                      disabled={
                        kycStatus !== 'VERIFIED' ||
                        submitting ||
                        !confirmBinding ||
                        Boolean(feeError) ||
                        Boolean(daysError)
                      }
                      className="w-full py-2.5 rounded-xl bg-[#C5F154] hover:bg-[#D2F772] text-[#111512] font-bold text-xs transition flex items-center justify-center gap-2 disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <Send className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {submitting
                          ? 'Submitting Proposal...'
                          : isStudent
                            ? 'Confirm & Submit Research Proposal'
                            : 'Confirm & Submit Advocate Proposal'}
                      </span>
                    </button>
                  </form>
                </div>
              )
            )}
          </div>
        ) : (
          <div className="p-12 text-center text-sm text-[#596058]">
            Choose a case from the list to review factual background, statutory tags, and attachments.
          </div>
        )}
      </main>
    </div>
  );
};
