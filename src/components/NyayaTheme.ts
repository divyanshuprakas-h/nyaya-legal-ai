export const NYAYA_THEME = {
  pageShell: 'bg-[#F7F7F3] text-[#111512]',
  topHeader: 'w-full min-h-[56px] bg-white/95 backdrop-blur-xs border-b border-stone-200 px-3 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0',
  card: 'rounded-2xl bg-white border border-stone-200',
  mutedCard: 'rounded-xl bg-[#F7F7F3] border border-stone-200',
  textPrimary: 'text-[#111512]',
  textSecondary: 'text-[#596058]',
  primaryBtn:
    'px-4 py-2 rounded-xl bg-[#C5F154] hover:bg-[#D2F772] text-[#111512] font-bold text-xs transition inline-flex items-center gap-1.5 disabled:opacity-50',
  secondaryBtn:
    'px-4 py-2 rounded-xl bg-[#ECECE5] hover:bg-stone-200/80 border border-stone-300 text-[#111512] font-semibold text-xs transition inline-flex items-center gap-1.5 disabled:opacity-50',
  darkBtn:
    'px-4 py-2 rounded-xl bg-[#111512] hover:bg-[#232924] text-white font-semibold text-xs transition inline-flex items-center gap-1.5 disabled:opacity-50',
  input:
    'w-full px-3.5 py-2 rounded-xl bg-[#F7F7F3] border border-stone-300 text-xs sm:text-sm text-[#111512] placeholder-[#596058] focus:outline-none focus:border-[#111512]',
  navTab: (active: boolean) =>
    `px-3 py-1.5 rounded-xl text-xs inline-flex items-center gap-1.5 transition ${
      active
        ? 'bg-[#111512] text-white font-semibold'
        : 'text-[#596058] hover:text-[#111512] hover:bg-[#ECECE5]/70 font-medium'
    }`,
  badgeVerified: 'bg-[#EAF4D3] text-[#24370A] border border-[#C5DF88]',
  badgePending: 'bg-amber-50 text-amber-900 border border-amber-200',
  badgeRejected: 'bg-red-50 text-red-800 border border-red-200',
  badgeMuted: 'bg-[#ECECE5] text-[#2F3630] border border-stone-300/80',
};
