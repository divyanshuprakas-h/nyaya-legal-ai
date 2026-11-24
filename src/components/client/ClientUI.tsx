import React, { useEffect, useRef } from 'react';
import { Lock, Share2, AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

export const formatBytes = (bytes: number): string => {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

export const PrivacyBadge: React.FC<{
  status: 'PRIVATE' | 'SHARED';
  sharedCount?: number;
  labelOverride?: string;
}> = ({ status, sharedCount, labelOverride }) => {
  if (status === 'PRIVATE') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[#ECECE5] text-[#2F3630] border border-stone-300/80">
        <Lock className="w-3 h-3 text-[#465146]" aria-hidden="true" />
        <span>{labelOverride || 'Private draft — not shared'}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[#EAF4D3] text-[#2F460D] border border-[#C5DF88]">
      <Share2 className="w-3 h-3 text-[#3B5611]" aria-hidden="true" />
      <span>
        {labelOverride ||
          (sharedCount ? `Shared with ${sharedCount} advocate${sharedCount === 1 ? '' : 's'}` : 'Shared with selected advocates')}
      </span>
    </span>
  );
};

const STATUS_MAP: Record<string, { label: string; classes: string }> = {
  DRAFT: { label: 'Private draft', classes: 'bg-[#ECECE5] text-[#2F3630] border-stone-300' },
  OPEN: { label: 'Shared · Awaiting proposals', classes: 'bg-[#EAF4D3] text-[#2F460D] border-[#C5DF88]' },
  OPEN_FOR_QUOTES: { label: 'Shared · Awaiting proposals', classes: 'bg-[#EAF4D3] text-[#2F460D] border-[#C5DF88]' },
  COUNSEL_ASSIGNED: { label: 'Advocate selected', classes: 'bg-[#111512] text-[#F7F7F3] border-[#111512]' },
  COMPLETED: { label: 'Completed', classes: 'bg-stone-100 text-stone-700 border-stone-300' },
  WITHDRAWN: { label: 'Withdrawn', classes: 'bg-stone-100 text-stone-500 border-stone-200' },
  NEW: { label: 'New', classes: 'bg-[#EAF4D3] text-[#2F460D] border-[#C5DF88]' },
  VIEWED: { label: 'Viewed', classes: 'bg-stone-100 text-stone-700 border-stone-300' },
  SHORTLISTED: { label: 'Shortlisted', classes: 'bg-[#111512] text-[#F7F7F3] border-[#111512]' },
  ACCEPTED: { label: 'Accepted', classes: 'bg-[#C5F154] text-[#111512] border-[#9EC936]' },
  DECLINED: { label: 'Declined', classes: 'bg-stone-100 text-stone-500 border-stone-200' },
  EXPIRED: { label: 'Expired', classes: 'bg-amber-50 text-amber-800 border-amber-200' },
  SCHEDULED: { label: 'Requested', classes: 'bg-amber-50 text-amber-800 border-amber-200' },
  CONFIRMED: { label: 'Confirmed', classes: 'bg-[#EAF4D3] text-[#2F460D] border-[#C5DF88]' },
  RESCHEDULED: { label: 'Rescheduled', classes: 'bg-stone-100 text-stone-700 border-stone-300' },
  CANCELLED: { label: 'Cancelled', classes: 'bg-stone-100 text-stone-500 border-stone-200' },
};

export const StatusPill: React.FC<{ status: string; customLabel?: string }> = ({ status, customLabel }) => {
  const cfg = STATUS_MAP[status] || {
    label: status,
    classes: 'bg-stone-100 text-stone-700 border-stone-300',
  };
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${cfg.classes}`}>
      {customLabel || cfg.label}
    </span>
  );
};

export const NoticeBanner: React.FC<{
  tone?: 'info' | 'privacy' | 'warning' | 'success' | 'error';
  title?: string;
  children: React.ReactNode;
  className?: string;
}> = ({ tone = 'info', title, children, className = '' }) => {
  const styles = {
    info: 'bg-white border-stone-200 text-[#3B423C]',
    privacy: 'bg-[#F3F6EC] border-[#D6E3BC] text-[#2B3A18]',
    warning: 'bg-amber-50/80 border-amber-200 text-amber-950',
    success: 'bg-[#EAF4D3] border-[#C5DF88] text-[#24370A]',
    error: 'bg-red-50 border-red-200 text-red-900',
  }[tone];

  const Icon =
    tone === 'error' ? AlertCircle : tone === 'success' ? CheckCircle2 : tone === 'privacy' ? Lock : Info;

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed flex items-start gap-2.5 ${styles} ${className}`}
    >
      <Icon className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {title && <div className="font-semibold text-[#111512] mb-0.5">{title}</div>}
        <div>{children}</div>
      </div>
    </div>
  );
};

export const ConfirmDialog: React.FC<{
  open: boolean;
  title: string;
  description: string;
  consequenceNote?: string;
  confirmLabel: string;
  destructive?: boolean;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}> = ({
  open,
  title,
  description,
  consequenceNote,
  confirmLabel,
  destructive = false,
  busy = false,
  onCancel,
  onConfirm,
}) => {
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    cancelBtnRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F1210]/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-[#F7F7F3] border border-stone-200 shadow-2xl p-6 text-[#111512]">
        <div className="flex items-start justify-between gap-3">
          <h3 id="confirm-dialog-title" className="font-display text-lg font-bold tracking-tight">
            {title}
          </h3>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label="Close confirmation dialog"
            className="p-1.5 rounded-lg text-stone-500 hover:text-[#111512] hover:bg-stone-200/60 focus-visible:outline-2 focus-visible:outline-[#111512]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="mt-2 text-sm text-[#434A45] leading-relaxed">{description}</p>
        {consequenceNote && (
          <div className="mt-3 p-3 rounded-xl bg-white border border-stone-200 text-xs text-[#434A45]">
            {consequenceNote}
          </div>
        )}
        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button
            ref={cancelBtnRef}
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="px-4 py-2 rounded-xl border border-stone-300 bg-white text-xs font-semibold text-[#111512] hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-[#111512]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition focus-visible:outline-2 focus-visible:outline-[#111512] disabled:opacity-50 ${
              destructive
                ? 'bg-red-700 text-white hover:bg-red-800'
                : 'bg-[#C5F154] text-[#111512] hover:bg-[#d2f772]'
            }`}
          >
            {busy ? 'Working...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

export const ClientEmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ icon, title, description, action }) => (
  <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center max-w-xl mx-auto">
    <div className="w-11 h-11 rounded-xl bg-[#ECECE5] text-[#111512] flex items-center justify-center mx-auto mb-3">
      {icon}
    </div>
    <h3 className="font-display text-base font-bold text-[#111512]">{title}</h3>
    <p className="text-sm text-[#4F564F] mt-1.5 leading-relaxed">{description}</p>
    {action && <div className="mt-5 flex justify-center">{action}</div>}
  </div>
);
