import React, { useState } from 'react';
import { Search, ExternalLink, AlertTriangle, BookOpen, Calendar, CheckCircle2 } from 'lucide-react';
import { VERIFIED_STATUTES } from '../data/statutes';
import { NYAYA_THEME } from './NyayaTheme';

interface StatutoryRAGViewProps {
  initialQuery?: string;
}

export const StatutoryRAGView: React.FC<StatutoryRAGViewProps> = ({ initialQuery = '' }) => {
  const [filter, setFilter] = useState(initialQuery);
  const [selectedAct, setSelectedAct] = useState<string>('ALL');

  const actOptions = [
    'ALL',
    'Bharatiya Nyaya Sanhita, 2023',
    'Bharatiya Nagarik Suraksha Sanhita, 2023',
    'Bharatiya Sakshya Adhiniyam, 2023',
    'Civil & Property Acts',
  ];

  const filtered = VERIFIED_STATUTES.filter((s) => {
    const q = filter.trim().toLowerCase();
    const cleanQ = q.replace(/section\s*/i, '');
    const cleanCode = s.code.toLowerCase().replace(/section\s*/i, '');
    const matchesSearch =
      !q ||
      s.code.toLowerCase().includes(q) ||
      cleanCode.includes(cleanQ) ||
      s.title.toLowerCase().includes(q) ||
      s.legacyMapping.toLowerCase().includes(q) ||
      s.act.toLowerCase().includes(q) ||
      s.summary.toLowerCase().includes(q);

    const matchesAct =
      selectedAct === 'ALL'
        ? true
        : selectedAct === 'Civil & Property Acts'
          ? ![
              'Bharatiya Nyaya Sanhita, 2023',
              'Bharatiya Nagarik Suraksha Sanhita, 2023',
              'Bharatiya Sakshya Adhiniyam, 2023',
            ].includes(s.act)
          : s.act === selectedAct;

    return matchesSearch && matchesAct;
  });

  return (
    <div className={`flex-1 w-full overflow-y-auto ${NYAYA_THEME.pageShell}`}>
      <div className="max-w-5xl mx-auto p-4 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-stone-200 gap-4">
          <div>
            <div className="flex items-center flex-wrap gap-2">
              <h1 className="font-display text-2xl font-bold text-[#111512] tracking-tight">
                Verified Bare Acts &amp; Statutory Reference
              </h1>
              <span className={`text-[11px] px-2.5 py-0.5 rounded-full font-semibold inline-flex items-center gap-1 ${NYAYA_THEME.badgeVerified}`}>
                <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                <span>India Code Audited</span>
              </span>
            </div>
            <p className="text-xs text-[#596058] mt-1">
              Authoritative reference comparing BNS, BNSS, and BSA (effective 1 July 2024) against legacy IPC/CrPC/IEA provisions, plus NI Act, RERA, Consumer, Property, and Contract rules.
            </p>
          </div>

          <div className="flex flex-col gap-1.5 w-full sm:w-80 shrink-0">
            <div className="relative w-full">
              <label htmlFor="bare-act-search" className="sr-only">
                Filter statutes by section, IPC/CrPC mapping, or topic
              </label>
              <Search className="w-4 h-4 text-[#596058] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                id="bare-act-search"
                type="search"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Filter e.g. BNS 316, BNS 318, 420, 138..."
                className="w-full bg-white border border-stone-300 focus:border-[#111512] rounded-xl pl-9 pr-3 py-2 text-xs text-[#111512] placeholder-[#596058] focus:outline-none transition"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
              <span className="text-[#596058]">Quick:</span>
              {['BNS 316', 'BNS 318', '138', 'BNSS 35'].map((quickTag) => (
                <button
                  key={quickTag}
                  type="button"
                  onClick={() => setFilter(quickTag)}
                  className={`px-1.5 py-0.5 rounded border transition ${filter === quickTag ? 'bg-[#111512] text-white border-[#111512]' : 'bg-white text-[#596058] border-stone-200 hover:border-stone-400'}`}
                >
                  {quickTag}
                </button>
              ))}
              {filter && (
                <button
                  type="button"
                  onClick={() => setFilter('')}
                  className="px-1.5 py-0.5 rounded text-rose-600 hover:underline font-semibold"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Educational Notice */}
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <strong>Reference Summary Disclaimer:</strong> Always verify state-specific amendments, schedules, and complete Gazette statutory wording before filing pleadings or giving formal opinions. Note that <strong>BNS Sec. 316</strong> is Criminal Breach of Trust (old IPC 405–409) and <strong>BNS Sec. 318</strong> is Cheating (old IPC 415–420).
          </div>
        </div>

        {/* Wrapped Accessible Act Filters */}
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter statutes by Act">
          {actOptions.map((act) => (
            <button
              key={act}
              type="button"
              onClick={() => setSelectedAct(act)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                selectedAct === act
                  ? 'bg-[#111512] text-white border-[#111512]'
                  : 'bg-white text-[#596058] border-stone-200 hover:text-[#111512] hover:border-stone-300'
              }`}
            >
              {act}
            </button>
          ))}
        </div>

        <div className="text-xs text-[#596058]">
          Showing <strong className="text-[#111512]">{filtered.length}</strong> verified statutory entries
        </div>

        {filtered.length === 0 ? (
          <div className={`${NYAYA_THEME.card} p-10 text-center text-sm text-[#596058]`}>
            No statutory sections match &ldquo;{filter}&rdquo;. Clear search or choose another Act filter.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pb-6">
            {filtered.map((item) => (
              <article
                key={item.id}
                className={`${NYAYA_THEME.card} p-5 space-y-3 hover:border-stone-300 transition flex flex-col justify-between`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2 flex-wrap">
                    <div className="flex items-center flex-wrap gap-2">
                      <span className="font-display text-sm font-bold text-[#111512]">{item.code}</span>
                      <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${NYAYA_THEME.badgeVerified}`}>
                        {item.legacyMapping}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] text-[#596058]">
                      <Calendar className="w-3 h-3" aria-hidden="true" />
                      <span>Eff. {item.effectiveDate}</span>
                    </span>
                  </div>

                  <div>
                    <h2 className="text-sm font-bold text-[#111512]">{item.title}</h2>
                    <div className="text-[11px] text-[#596058]">{item.act}</div>
                  </div>

                  <p className="text-xs text-[#2F3630] leading-relaxed">{item.summary}</p>

                  <div className="p-3 rounded-xl bg-[#F7F7F3] border border-stone-200 text-xs">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#3B5611] mb-0.5">
                      Punishment / Statutory Scope
                    </div>
                    <div className="text-[#111512] leading-relaxed">{item.punishment}</div>
                  </div>

                  <p className="text-[11px] text-[#596058] leading-relaxed">
                    <strong className="text-[#111512]">Practice Note:</strong> {item.procedureNote}
                  </p>
                </div>

                <div className="pt-3 border-t border-stone-200 flex items-center justify-between gap-2 text-[11px] text-[#596058]">
                  <span className="inline-flex items-center gap-1 truncate">
                    <BookOpen className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.source}</span>
                  </span>
                  <a
                    href={item.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#3B5611] hover:underline shrink-0 font-semibold"
                  >
                    <span>India Code</span>
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </a>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
