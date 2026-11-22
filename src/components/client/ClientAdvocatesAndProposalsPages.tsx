import React, { useState } from 'react';
import {
  Search,
  ShieldCheck,
  MapPin,
  Languages,
  Clock,
  ArrowLeft,
  CheckCircle2,
  Bookmark,
  Columns,
  List,
  Info,
  MessageSquare,
} from 'lucide-react';
import { LegalCase, AdvocateQuote } from '../../types';
import { DirectoryAdvocate } from './clientTypes';
import { ClientEmptyState, ConfirmDialog, NoticeBanner, StatusPill } from './ClientUI';

// ==========================================
// PAGE 7: FIND AN ADVOCATE
// ==========================================

interface FindAdvocatePageProps {
  advocates: DirectoryAdvocate[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onViewProfile: (advocateId: string) => void;
  onRequestConsultation: (advocate: DirectoryAdvocate) => void;
}

export const FindAdvocatePage: React.FC<FindAdvocatePageProps> = ({
  advocates,
  loading = false,
  error = null,
  onRetry,
  onViewProfile,
  onRequestConsultation,
}) => {
  const [query, setQuery] = useState('');
  const [practiceFilter, setPracticeFilter] = useState('ALL');
  const [languageFilter, setLanguageFilter] = useState('ALL');
  const [consultTypeFilter, setConsultTypeFilter] = useState('ALL');
  const [availabilityFilter, setAvailabilityFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState<'relevance' | 'fee-asc' | 'fee-desc'>('relevance');

  const allPractices = Array.from(new Set(advocates.flatMap((a) => a.practiceAreas)));
  const allLanguages = Array.from(new Set(advocates.flatMap((a) => a.languages)));

  const filtered = advocates
    .filter((a) => {
      if (practiceFilter !== 'ALL' && !a.practiceAreas.includes(practiceFilter)) return false;
      if (languageFilter !== 'ALL' && !a.languages.includes(languageFilter)) return false;
      if (consultTypeFilter !== 'ALL' && !a.consultationTypes.includes(consultTypeFilter as any)) return false;
      if (availabilityFilter !== 'ALL' && a.availability !== availabilityFilter) return false;
      if (query.trim()) {
        const q = query.trim().toLowerCase();
        const hay = `${a.name} ${a.city} ${a.jurisdiction} ${a.practiceAreas.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'fee-asc') return a.consultationFeeInr - b.consultationFeeInr;
      if (sortBy === 'fee-desc') return b.consultationFeeInr - a.consultationFeeInr;
      return 0;
    });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#111512]">Find a registered advocate</h1>
        <p className="text-sm text-[#4F564F]">
          Browse Bar-verified profiles. No private case details are shared until you explicitly submit a case or consultation request.
        </p>
      </div>

      <NoticeBanner tone="info" title="What the verification badge means">
        Verified advocates have submitted a State Bar Council enrollment number reviewed by NYAYA. NYAYA does not publish star ratings, endorsements, or win-rate claims. Matching suggestions show visible practice area, jurisdiction, or language overlap only.
      </NoticeBanner>

      {/* Search & Filters */}
      <div className="rounded-2xl bg-white border border-stone-200 p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="relative md:col-span-2">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by advocate name, practice area, or city..."
              aria-label="Search advocates"
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#F7F7F3] border border-stone-300 text-xs text-[#111512]"
            />
          </div>
          <select
            aria-label="Sort advocates"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="px-3 py-2 rounded-xl bg-[#F7F7F3] border border-stone-300 text-xs text-[#111512]"
          >
            <option value="relevance">Sort: Relevance</option>
            <option value="fee-asc">Consultation fee: Low to high</option>
            <option value="fee-desc">Consultation fee: High to low</option>
          </select>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <select
            aria-label="Filter by practice area"
            value={practiceFilter}
            onChange={(e) => setPracticeFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-[#F7F7F3] border border-stone-300 text-xs text-[#111512]"
          >
            <option value="ALL">All practice areas</option>
            {allPractices.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by language"
            value={languageFilter}
            onChange={(e) => setLanguageFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-[#F7F7F3] border border-stone-300 text-xs text-[#111512]"
          >
            <option value="ALL">All languages</option>
            {allLanguages.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by consultation type"
            value={consultTypeFilter}
            onChange={(e) => setConsultTypeFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-[#F7F7F3] border border-stone-300 text-xs text-[#111512]"
          >
            <option value="ALL">All consultation types</option>
            <option value="Video">Video</option>
            <option value="Phone">Phone</option>
            <option value="In-person">In-person</option>
          </select>

          <select
            aria-label="Filter by availability"
            value={availabilityFilter}
            onChange={(e) => setAvailabilityFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-[#F7F7F3] border border-stone-300 text-xs text-[#111512]"
          >
            <option value="ALL">Any availability</option>
            <option value="Available this week">Available this week</option>
            <option value="Next week">Next week</option>
          </select>
        </div>

        <div className="text-xs text-[#596058]">
          Showing <strong className="text-[#111512]">{filtered.length}</strong> registered advocate{filtered.length === 1 ? '' : 's'} (sample directory profiles)
        </div>
      </div>

      {loading && advocates.length === 0 ? (
        <ClientEmptyState
          icon={<Search className="w-5 h-5" />}
          title="Loading verified advocates"
          description="Fetching Bar-verified advocate profiles from the NYAYA directory."
        />
      ) : error && advocates.length === 0 ? (
        <ClientEmptyState
          icon={<Search className="w-5 h-5" />}
          title="Unable to load advocate directory"
          description={error}
          action={
            onRetry ? (
              <button
                type="button"
                onClick={onRetry}
                className="px-4 py-2 rounded-xl bg-[#ECECE5] text-xs font-semibold text-[#111512]"
              >
                Retry
              </button>
            ) : undefined
          }
        />
      ) : advocates.length === 0 ? (
        <ClientEmptyState
          icon={<Search className="w-5 h-5" />}
          title="No verified advocates available yet"
          description="Verified advocate profiles will appear here once Bar Council enrollments are approved."
        />
      ) : filtered.length === 0 ? (
        <ClientEmptyState
          icon={<Search className="w-5 h-5" />}
          title="No advocates match these filters"
          description="Clear one or more filters to broaden your search."
          action={
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setPracticeFilter('ALL');
                setLanguageFilter('ALL');
                setConsultTypeFilter('ALL');
                setAvailabilityFilter('ALL');
              }}
              className="px-4 py-2 rounded-xl bg-[#ECECE5] text-xs font-semibold text-[#111512]"
            >
              Reset filters
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((adv) => (
            <article key={adv.id} className="rounded-2xl bg-white border border-stone-200 p-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3.5">
                    <div
                      style={{ backgroundColor: adv.portraitBg }}
                      className="w-12 h-12 rounded-xl text-white font-display font-bold text-base flex items-center justify-center shrink-0"
                      aria-hidden="true"
                    >
                      {adv.portraitInitials}
                    </div>
                    <div>
                      <h2 className="font-display text-base font-bold text-[#111512]">{adv.name}</h2>
                      <div className="inline-flex items-center gap-1 text-[11px] font-medium text-[#3B5611]">
                        <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Bar enrollment verified · {adv.enrollmentId}</span>
                      </div>
                    </div>
                  </div>
                  <span className="text-xs font-bold text-[#111512] bg-[#F7F7F3] border border-stone-200 px-2.5 py-1 rounded-lg shrink-0">
                    ₹{adv.consultationFeeInr.toLocaleString('en-IN')} / {adv.consultationDurationMin}m
                  </span>
                </div>

                {adv.matchFactors && adv.matchFactors.length > 0 && (
                  <div className="text-[11px] text-[#3B5611] bg-[#F3F6EC] border border-[#DCE7C5] rounded-lg px-2.5 py-1.5">
                    <strong>Potentially relevant match:</strong> {adv.matchFactors.join(' · ')}
                  </div>
                )}

                <p className="text-xs text-[#464D45] leading-relaxed">{adv.bio}</p>

                <div className="flex flex-wrap gap-1.5">
                  {adv.practiceAreas.map((area) => (
                    <span key={area} className="px-2.5 py-0.5 rounded-full bg-[#ECECE5] text-[11px] font-medium text-[#111512]">
                      {area}
                    </span>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-[#596058]">
                  <div className="inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    <span>{adv.city} · {adv.experienceYears} yrs verified practice</span>
                  </div>
                  <div className="inline-flex items-center gap-1.5">
                    <Languages className="w-3.5 h-3.5 shrink-0" />
                    <span>{adv.languages.join(', ')}</span>
                  </div>
                  <div className="inline-flex items-center gap-1.5 sm:col-span-2">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {adv.consultationTypes.join(' / ')} · {adv.availability} · {adv.responseTime}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-stone-200">
                <button
                  type="button"
                  onClick={() => onViewProfile(adv.id)}
                  className="px-3.5 py-2 rounded-xl bg-[#F7F7F3] border border-stone-300 text-xs font-semibold text-[#111512] hover:bg-stone-200/70"
                >
                  View profile
                </button>
                <button
                  type="button"
                  onClick={() => onRequestConsultation(adv)}
                  className="px-4 py-2 rounded-xl bg-[#C5F154] text-[#111512] text-xs font-bold hover:bg-[#d2f772]"
                >
                  Request consultation
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};

// ==========================================
// PAGE 8: ADVOCATE PROFILE
// ==========================================

interface AdvocateProfilePageProps {
  advocate: DirectoryAdvocate;
  onBack: () => void;
  onRequestConsultation: (advocate: DirectoryAdvocate) => void;
}

export const AdvocateProfilePage: React.FC<AdvocateProfilePageProps> = ({
  advocate,
  onBack,
  onRequestConsultation,
}) => (
  <div className="max-w-4xl mx-auto space-y-5">
    <button
      type="button"
      onClick={onBack}
      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#111512] hover:underline"
    >
      <ArrowLeft className="w-3.5 h-3.5" />
      <span>Back to directory</span>
    </button>

    <div className="rounded-2xl bg-white border border-stone-200 p-6 sm:p-7 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div
            style={{ backgroundColor: advocate.portraitBg }}
            className="w-16 h-16 rounded-2xl text-white font-display font-bold text-xl flex items-center justify-center shrink-0"
          >
            {advocate.portraitInitials}
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold text-[#111512]">{advocate.name}</h1>
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#3B5611] mt-0.5">
              <ShieldCheck className="w-4 h-4" />
              <span>Verified with {advocate.barCouncil} ({advocate.enrollmentId})</span>
            </div>
            <div className="text-xs text-[#596058] mt-1">
              {advocate.jurisdiction} · {advocate.experienceYears} years of practice · {advocate.languages.join(', ')}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onRequestConsultation(advocate)}
          className="px-5 py-3 rounded-xl bg-[#C5F154] text-[#111512] font-bold text-xs hover:bg-[#d2f772] shrink-0"
        >
          Request consultation (₹{advocate.consultationFeeInr.toLocaleString('en-IN')})
        </button>
      </div>

      <p className="text-sm text-[#2F3630] leading-relaxed">{advocate.bio}</p>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="p-4 rounded-xl bg-[#F7F7F3] border border-stone-200 space-y-2">
          <h2 className="font-display text-sm font-bold text-[#111512]">What this consultation includes</h2>
          <ul className="space-y-1.5 text-xs text-[#434A45]">
            {advocate.serviceScope.map((s) => (
              <li key={s} className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#3B5611] shrink-0 mt-0.5" />
                <span>{s}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="p-4 rounded-xl bg-[#F7F7F3] border border-stone-200 space-y-2">
          <h2 className="font-display text-sm font-bold text-[#111512]">Exclusions &amp; boundaries</h2>
          <ul className="space-y-1.5 text-xs text-[#434A45]">
            {advocate.exclusions.map((ex) => (
              <li key={ex} className="flex items-start gap-2">
                <Info className="w-3.5 h-3.5 text-[#596058] shrink-0 mt-0.5" />
                <span>{ex}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <NoticeBanner tone="privacy">
        Requesting a consultation does not share your private drafts or documents automatically. You choose what to share before the meeting. No legal outcome is promised.
      </NoticeBanner>
    </div>
  </div>
);

// ==========================================
// PAGE 9: PROPOSALS & COMPARISON
// ==========================================

interface ProposalsPageProps {
  cases: LegalCase[];
  shortlistedIds: string[];
  onToggleShortlist: (quoteId: string) => void;
  onAcceptQuote: (caseId: string, quoteId: string) => Promise<void>;
  onAskQuestion: (quoteId: string, question: string) => void;
  onOpenRoom: (caseId: string) => void;
}

export const ProposalsPage: React.FC<ProposalsPageProps> = ({
  cases,
  shortlistedIds,
  onToggleShortlist,
  onAcceptQuote,
  onAskQuestion,
  onOpenRoom,
}) => {
  const [viewMode, setViewMode] = useState<'list' | 'compare'>('list');
  const [confirmAccept, setConfirmAccept] = useState<{ caseId: string; caseTitle: string; quote: AdvocateQuote } | null>(null);
  const [busyAccept, setBusyAccept] = useState(false);
  const [questionForQuote, setQuestionForQuote] = useState<string | null>(null);
  const [questionText, setQuestionText] = useState('');
  const [sentQuestionIds, setSentQuestionIds] = useState<Record<string, string>>({});

  const casesWithQuotes = cases.filter((c) => (c.quotes || []).length > 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#111512]">Proposals &amp; comparison</h1>
          <p className="text-sm text-[#4F564F]">
            Compare scope, deliverables, fees, and exclusions side-by-side before accepting.
          </p>
        </div>

        <div className="inline-flex p-1 rounded-xl bg-white border border-stone-200 self-start">
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
              viewMode === 'list' ? 'bg-[#111512] text-white' : 'text-[#434A45]'
            }`}
          >
            <List className="w-3.5 h-3.5" />
            <span>Grouped list</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('compare')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
              viewMode === 'compare' ? 'bg-[#111512] text-white' : 'text-[#434A45]'
            }`}
          >
            <Columns className="w-3.5 h-3.5" />
            <span>Side-by-side</span>
          </button>
        </div>
      </div>

      <NoticeBanner tone="info" title="Demo Escrow & Fee Transparency">
        Escrow ledger entries shown after proposal acceptance are a simulated demo only — NYAYA does not process live card or UPI charges on this environment. Law Student Intern proposals are strictly for supervised academic research (capped at ₹999) and do not include legal advice or court representation.
      </NoticeBanner>

      {casesWithQuotes.length === 0 ? (
        <ClientEmptyState
          icon={<BriefcaseIcon />}
          title="No proposals received yet"
          description="Once you share a case with verified advocates, their scope, timeline, and fee proposals appear here for side-by-side comparison."
        />
      ) : (
        <div className="space-y-6">
          {casesWithQuotes.map((c) => (
            <section key={c.id} className="rounded-2xl bg-white border border-stone-200 p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-stone-200">
                <div>
                  <div className="text-xs text-[#596058]">{c.domain} · {c.clientCity}</div>
                  <h2 className="font-display text-lg font-bold text-[#111512]">{c.title}</h2>
                </div>
                <div className="flex items-center gap-2">
                  <StatusPill status={c.status} />
                  {c.status === 'COUNSEL_ASSIGNED' && (
                    <button
                      type="button"
                      onClick={() => onOpenRoom(c.id)}
                      className="px-3.5 py-1.5 rounded-xl bg-[#111512] text-white text-xs font-semibold"
                    >
                      Open private room
                    </button>
                  )}
                </div>
              </div>

              {viewMode === 'compare' ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-stone-200 text-[#596058]">
                        <th className="py-2.5 pr-4 font-semibold">Provider</th>
                        <th className="py-2.5 pr-4 font-semibold">Fee</th>
                        <th className="py-2.5 pr-4 font-semibold">Timeline</th>
                        <th className="py-2.5 pr-4 font-semibold">Scope &amp; deliverables</th>
                        <th className="py-2.5 pr-4 font-semibold">Exclusions</th>
                        <th className="py-2.5 font-semibold">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-200">
                      {c.quotes.map((q) => {
                        const isAccepted = c.acceptedQuoteId === q.id;
                        const isStudent = q.counselType === 'STUDENT_INTERN';
                        return (
                          <tr key={q.id}>
                            <td className="py-3 pr-4 align-top">
                              <div className="font-bold text-[#111512]">{q.counselName}</div>
                              <div className="text-[11px] text-[#596058]">
                                {isStudent ? 'Supervised student research (≤ ₹999)' : 'Verified Advocate'}
                              </div>
                            </td>
                            <td className="py-3 pr-4 align-top font-bold text-[#111512]">
                              ₹{q.proposedFee.toLocaleString('en-IN')}
                            </td>
                            <td className="py-3 pr-4 align-top text-[#434A45]">{q.turnaroundDays} days</td>
                            <td className="py-3 pr-4 align-top text-[#434A45] max-w-xs">{q.scopeOfWork}</td>
                            <td className="py-3 pr-4 align-top text-[#596058] max-w-xs">
                              {q.exclusions || 'Court representation / outside-scope filings quoted separately.'}
                            </td>
                            <td className="py-3 align-top">
                              {isAccepted ? (
                                <StatusPill status="ACCEPTED" />
                              ) : c.status === 'OPEN_FOR_QUOTES' ? (
                                <button
                                  type="button"
                                  onClick={() => setConfirmAccept({ caseId: c.id, caseTitle: c.title, quote: q })}
                                  className="px-3 py-1.5 rounded-lg bg-[#C5F154] text-[#111512] font-bold hover:bg-[#d2f772]"
                                >
                                  Accept
                                </button>
                              ) : (
                                <StatusPill status="DECLINED" />
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {c.quotes.map((q) => {
                    const isAccepted = c.acceptedQuoteId === q.id;
                    const isShortlisted = shortlistedIds.includes(q.id);
                    const isStudent = q.counselType === 'STUDENT_INTERN';
                    const state = isAccepted
                      ? 'ACCEPTED'
                      : c.status !== 'OPEN_FOR_QUOTES'
                        ? 'DECLINED'
                        : isShortlisted
                          ? 'SHORTLISTED'
                          : 'NEW';

                    return (
                      <div key={q.id} className="rounded-xl bg-[#F7F7F3] border border-stone-200 p-4 space-y-3 flex flex-col justify-between">
                        <div className="space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="font-display text-sm font-bold text-[#111512]">{q.counselName}</div>
                              <div className="text-[11px] text-[#596058]">
                                {isStudent
                                  ? 'Law Student Intern · Supervised academic research only (capped at ₹999)'
                                  : `Verified Advocate · ${q.barOrCollege || 'Bar Enrolled'}`}
                              </div>
                            </div>
                            <StatusPill status={state} />
                          </div>

                          {isStudent && (
                            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-950">
                              Academic research memo only. Does not include legal advice, representation, or court appearance.
                            </div>
                          )}

                          <div className="flex items-baseline justify-between bg-white border border-stone-200 rounded-lg px-3 py-2">
                            <span className="text-xs text-[#596058]">Proposed fee (Demo escrow)</span>
                            <span className="font-display text-base font-bold text-[#111512]">
                              ₹{q.proposedFee.toLocaleString('en-IN')}
                            </span>
                          </div>

                          <div className="text-xs text-[#2F3630] space-y-1">
                            <div><strong>Scope &amp; deliverables:</strong> {q.scopeOfWork}</div>
                            <div><strong>Timeline:</strong> {q.turnaroundDays} days</div>
                            <div>
                              <strong>Exclusions:</strong>{' '}
                              {q.exclusions || 'Court appearance and statutory filing fees quoted separately if needed.'}
                            </div>
                          </div>

                          {sentQuestionIds[q.id] && (
                            <div className="text-[11px] text-[#3B5611] bg-[#F3F6EC] border border-[#DCE7C5] rounded-lg px-2.5 py-1.5">
                              Follow-up question noted: “{sentQuestionIds[q.id]}”
                            </div>
                          )}

                          {questionForQuote === q.id && (
                            <div className="space-y-2 pt-1">
                              <input
                                type="text"
                                value={questionText}
                                onChange={(e) => setQuestionText(e.target.value)}
                                placeholder="Ask a clarifying question about scope or timeline..."
                                className="w-full px-3 py-1.5 rounded-lg bg-white border border-stone-300 text-xs"
                              />
                              <div className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setQuestionForQuote(null)}
                                  className="text-xs text-[#596058]"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (questionText.trim()) {
                                      onAskQuestion(q.id, questionText.trim());
                                      setSentQuestionIds((prev) => ({ ...prev, [q.id]: questionText.trim() }));
                                    }
                                    setQuestionText('');
                                    setQuestionForQuote(null);
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-[#111512] text-white text-xs font-semibold"
                                >
                                  Send note
                                </button>
                              </div>
                            </div>
                          )}
                        </div>

                        {c.status === 'OPEN_FOR_QUOTES' && (
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-200">
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => onToggleShortlist(q.id)}
                                className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 ${
                                  isShortlisted
                                    ? 'bg-[#111512] text-white border-[#111512]'
                                    : 'bg-white text-[#111512] border-stone-300'
                                }`}
                              >
                                <Bookmark className="w-3 h-3" />
                                <span>{isShortlisted ? 'Shortlisted' : 'Shortlist'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setQuestionForQuote(q.id)}
                                className="px-2.5 py-1.5 rounded-lg bg-white border border-stone-300 text-xs font-semibold text-[#111512] inline-flex items-center gap-1"
                              >
                                <MessageSquare className="w-3 h-3" />
                                <span>Ask</span>
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => setConfirmAccept({ caseId: c.id, caseTitle: c.title, quote: q })}
                              className="px-3.5 py-1.5 rounded-lg bg-[#C5F154] text-[#111512] font-bold text-xs hover:bg-[#d2f772]"
                            >
                              Select &amp; accept
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmAccept)}
        title="Confirm proposal acceptance"
        description={
          confirmAccept
            ? `Accept proposal from ${confirmAccept.quote.counselName} for ₹${confirmAccept.quote.proposedFee.toLocaleString('en-IN')} on "${confirmAccept.caseTitle}"?`
            : ''
        }
        consequenceNote={
          confirmAccept
            ? `Scope: ${confirmAccept.quote.scopeOfWork}. Exclusions: ${confirmAccept.quote.exclusions || 'Standard exclusions apply.'} 100% of the professional fee (₹${confirmAccept.quote.proposedFee.toLocaleString('en-IN')}) is allocated to counsel with a flat ${confirmAccept.quote.proposedFee === 0 ? '₹0 (Pro Bono)' : '₹99'} software facilitation fee in demo escrow.`
            : undefined
        }
        confirmLabel="Accept proposal & open room"
        busy={busyAccept}
        onCancel={() => setConfirmAccept(null)}
        onConfirm={async () => {
          if (!confirmAccept) return;
          setBusyAccept(true);
          await onAcceptQuote(confirmAccept.caseId, confirmAccept.quote.id);
          setBusyAccept(false);
          setConfirmAccept(null);
        }}
      />
    </div>
  );
};

const BriefcaseIcon = () => (
  <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
    <path strokeLinecap="round" strokeLinejoin="round" d="M20 7H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2ZM16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2" />
  </svg>
);
