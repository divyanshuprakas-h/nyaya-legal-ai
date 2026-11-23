import React, { useState, useEffect, useCallback } from 'react';
import {
  Users,
  FileText,
  Lock,
  Check,
  X,
  Video,
  History,
  AlertTriangle,
  ShieldCheck,
} from 'lucide-react';
import { AuditLogEntry, LegalCase } from '../types';
import { NYAYA_THEME } from './NyayaTheme';

interface AdminUser {
  id: string;
  email: string;
  phone?: string;
  full_name: string;
  role: string;
  credential_id?: string;
  institution?: string;
  experience_years?: number;
  kyc_status: 'PENDING' | 'VERIFIED' | 'REJECTED';
  rejection_reason?: string;
  is_demo?: number;
  created_at: string;
}

interface AdminEscrow {
  id: string;
  caseId: string;
  amount: number;
  platformFee: number;
  counselPayout: number;
  status: 'DEMO_HELD' | 'RELEASED' | 'DISPUTED' | 'REFUNDED';
  isDemo: boolean;
  note?: string;
  createdAt?: string;
}

interface AdminPortalViewProps {
  token: string;
  onJoinAnyVideoRoom: (caseItem: LegalCase) => void;
  onRefreshCases: () => Promise<void>;
}

export const AdminPortalView: React.FC<AdminPortalViewProps> = ({
  token,
  onJoinAnyVideoRoom,
  onRefreshCases,
}) => {
  const [adminSubTab, setAdminSubTab] = useState<'overview' | 'kyc' | 'escrow' | 'audit'>('overview');
  const [cases, setCases] = useState<LegalCase[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [escrows, setEscrows] = useState<AdminEscrow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Modal state for KYC / Escrow reason & confirmation
  const [kycDecision, setKycDecision] = useState<{
    user: AdminUser;
    status: 'VERIFIED' | 'REJECTED';
  } | null>(null);
  const [decisionReason, setDecisionReason] = useState('');

  const [escrowDecision, setEscrowDecision] = useState<{
    escrow: AdminEscrow;
    action: 'RELEASE' | 'DISPUTE' | 'REFUND';
  } | null>(null);
  const [escrowReason, setEscrowReason] = useState('');

  const [exceptionalTarget, setExceptionalTarget] = useState<LegalCase | null>(null);
  const [exceptionalReason, setExceptionalReason] = useState('');

  const loadAdminOverview = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/overview', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data.success) {
        setCases(data.cases || []);
        setUsers(data.users || []);
        setEscrows(data.escrows || []);
        setAuditLogs(data.auditLogs || []);
      }
    } catch (err) {
      console.error('Failed loading admin overview:', err);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadAdminOverview();
  }, [loadAdminOverview]);

  const submitKycDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kycDecision) return;
    setFeedback(null);

    if (kycDecision.status === 'REJECTED' && decisionReason.trim().length < 5) {
      setFeedback({ type: 'error', text: 'Please enter a specific reason (at least 5 characters) when rejecting KYC.' });
      return;
    }

    try {
      const res = await fetch(`/api/admin/kyc/${kycDecision.user.id}/verify`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          status: kycDecision.status,
          reason:
            decisionReason.trim() ||
            'Reviewed credential ID and institution details in Admin console.',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setFeedback({ type: 'error', text: data.error?.message || 'KYC decision failed.' });
        return;
      }

      setFeedback({
        type: 'success',
        text: `Updated ${kycDecision.user.full_name} KYC status to ${kycDecision.status} and recorded audit log.`,
      });
      setKycDecision(null);
      setDecisionReason('');
      await loadAdminOverview();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Network error updating KYC.' });
    }
  };

  const submitEscrowDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!escrowDecision) return;
    setFeedback(null);

    if (escrowReason.trim().length < 5) {
      setFeedback({ type: 'error', text: 'Please enter a written audit reason (at least 5 characters).' });
      return;
    }

    try {
      const res = await fetch(`/api/admin/escrow/${escrowDecision.escrow.caseId}/action`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: escrowDecision.action,
          reason: escrowReason.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setFeedback({ type: 'error', text: data.error?.message || 'Escrow update failed.' });
        return;
      }

      setFeedback({
        type: 'success',
        text: `Demo ledger updated (${data.status}) and recorded in audit log.`,
      });
      setEscrowDecision(null);
      setEscrowReason('');
      await loadAdminOverview();
      await onRefreshCases();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message || 'Network error updating escrow.' });
    }
  };

  const kycApplicants = users.filter((u) => u.role === 'ADVOCATE' || u.role === 'STUDENT_INTERN');
  const pendingKycs = kycApplicants.filter((k) => k.kyc_status === 'PENDING');
  const liveUsersCount = users.filter((u) => !u.is_demo).length;
  const liveCasesCount = cases.filter((c) => !c.isDemo).length;
  const activeConsultations = cases.filter((c) => c.status === 'COUNSEL_ASSIGNED');
  const heldDemoEscrow = escrows
    .filter((e) => e.status === 'DEMO_HELD')
    .reduce((sum, e) => sum + e.amount, 0);

  return (
    <div className={`flex-1 w-full overflow-y-auto ${NYAYA_THEME.pageShell}`}>
      <div className="max-w-6xl mx-auto p-4 sm:p-8 space-y-6">
        {/* Header */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between pb-4 border-b border-stone-200 gap-4">
          <div className="min-w-0">
            <div className="flex items-center flex-wrap gap-2">
              <h1 className="font-display text-2xl font-bold text-[#111512] tracking-tight">Admin Governance Console</h1>
              <span className={`text-[11px] px-2.5 py-0.5 rounded-full font-semibold ${NYAYA_THEME.badgeVerified}`}>
                Live SQLite Backend &bull; Privacy-Safe Operational View
              </span>
            </div>
            <p className="text-xs text-[#596058] mt-1">
              Review Advocate/Student credentials, moderate published listings, manage demo escrow disputes, and audit every decision.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 bg-white p-1 rounded-xl border border-stone-200 shrink-0 self-start xl:self-auto" role="tablist" aria-label="Admin sections">
            {[
              { id: 'overview', label: `Cases (${cases.length})` },
              { id: 'kyc', label: `KYC Queue (${pendingKycs.length})` },
              { id: 'escrow', label: `Demo Ledger (${escrows.length})` },
              { id: 'audit', label: `Audit Log (${auditLogs.length})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={adminSubTab === tab.id}
                onClick={() => setAdminSubTab(tab.id as any)}
                className={NYAYA_THEME.navTab(adminSubTab === tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {feedback && (
          <div
            role={feedback.type === 'error' ? 'alert' : 'status'}
            className={`p-3.5 rounded-xl text-xs flex items-start gap-2.5 border ${
              feedback.type === 'success'
                ? NYAYA_THEME.badgeVerified
                : NYAYA_THEME.badgeRejected
            }`}
          >
            {feedback.type === 'success' ? (
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#3B5611]" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Operational Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className={`${NYAYA_THEME.card} p-4 space-y-1`}>
            <div className="text-[11px] text-[#596058] flex items-center justify-between">
              <span>Cases ({liveCasesCount} real)</span>
              <FileText className="w-3.5 h-3.5 text-[#3B5611]" aria-hidden="true" />
            </div>
            <div className="font-display text-2xl font-bold text-[#111512]">{cases.length}</div>
            <div className="text-[11px] text-[#596058]">{cases.length - liveCasesCount} seeded demo</div>
          </div>

          <div className={`${NYAYA_THEME.card} p-4 space-y-1`}>
            <div className="text-[11px] text-[#596058] flex items-center justify-between">
              <span>Pending KYC ({liveUsersCount} real users)</span>
              <Users className="w-3.5 h-3.5 text-amber-700" aria-hidden="true" />
            </div>
            <div className="font-display text-2xl font-bold text-[#111512]">{pendingKycs.length}</div>
            <div className="text-[11px] text-[#596058]">Requires written reason if rejected</div>
          </div>

          <div className={`${NYAYA_THEME.card} p-4 space-y-1`}>
            <div className="text-[11px] text-[#596058] flex items-center justify-between">
              <span>Active Rooms</span>
              <Video className="w-3.5 h-3.5 text-[#3B5611]" aria-hidden="true" />
            </div>
            <div className="font-display text-2xl font-bold text-[#111512]">{activeConsultations.length}</div>
            <div className="text-[11px] text-[#596058]">Exceptional access only</div>
          </div>

          <div className={`${NYAYA_THEME.card} p-4 space-y-1`}>
            <div className="text-[11px] text-[#596058] flex items-center justify-between">
              <span>Demo Escrow Held</span>
              <Lock className="w-3.5 h-3.5 text-[#3B5611]" aria-hidden="true" />
            </div>
            <div className="font-display text-2xl font-bold text-[#111512]">₹{heldDemoEscrow.toLocaleString()}</div>
            <div className="text-[11px] text-amber-800">Simulated ledger (no real cash)</div>
          </div>
        </div>

        {loading ? (
          <div className="py-12 text-center text-xs text-[#596058]">Loading SQLite admin overview...</div>
        ) : adminSubTab === 'overview' ? (
          <section className={`${NYAYA_THEME.card} overflow-hidden`}>
            <div className="p-4 border-b border-stone-200 flex items-center justify-between">
              <h2 className="font-display text-sm font-bold text-[#111512]">Platform Cases (Operational Metadata Only)</h2>
              <span className="text-xs text-[#596058]">{cases.length} Total</span>
            </div>

            <div className="divide-y divide-stone-200">
              {cases.map((c) => {
                return (
                  <div key={c.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex items-center flex-wrap gap-2">
                        <span className="text-sm font-semibold text-[#111512]">{c.title}</span>
                        <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${c.isDemo ? NYAYA_THEME.badgeMuted : NYAYA_THEME.badgeVerified}`}>
                          {c.isDemo ? 'DEMO RECORD' : 'REAL USER DATA'}
                        </span>
                        <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono ${NYAYA_THEME.badgeMuted}`}>
                          {c.status}
                        </span>
                      </div>
                      <div className="text-xs text-[#596058]">
                        {c.clientCity} &bull; {c.domain} &bull; {(c as any).quoteCount ?? c.quotes.length} proposals &bull; Private narrative hidden
                      </div>
                    </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={async () => {
                        const isHidden = Boolean((c as any).isModeratedHidden);
                        const reason = window.prompt(
                          `${isHidden ? 'Restore' : 'Hide'} case from marketplace — enter audit reason (min 5 chars):`
                        );
                        if (!reason || reason.trim().length < 5) return;
                        const res = await fetch(`/api/admin/cases/${c.id}/moderate`, {
                          method: 'PATCH',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ hidden: !isHidden, reason: reason.trim() }),
                        });
                        const data = await res.json();
                        if (res.ok && data.success) {
                          setFeedback({ type: 'success', text: `Case moderation updated and audited.` });
                          await loadAdminOverview();
                        } else {
                          setFeedback({ type: 'error', text: data.error?.message || 'Moderation failed.' });
                        }
                      }}
                      className={NYAYA_THEME.secondaryBtn}
                    >
                      {(c as any).isModeratedHidden ? 'Restore' : 'Moderate / Hide'}
                    </button>

                    {c.status !== 'OPEN_FOR_QUOTES' && (
                      <button
                        type="button"
                        onClick={() => {
                          setExceptionalTarget(c);
                          setExceptionalReason('');
                        }}
                        className="px-3.5 py-2 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 hover:bg-amber-100 text-xs font-semibold inline-flex items-center gap-1.5 transition"
                      >
                        <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Exceptional Support Access</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : adminSubTab === 'kyc' ? (
        <section className={`${NYAYA_THEME.card} overflow-hidden`}>
          <div className="p-4 border-b border-stone-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-bold text-[#111512]">Submitted Counsel &amp; Student KYC Queue</h2>
              <p className="text-xs text-[#596058]">
                Inspect submitted credential IDs and institutions before verification. Rejection requires a written reason.
              </p>
            </div>
          </div>

          <div className="divide-y divide-stone-200">
            {kycApplicants.map((k) => (
              <div key={k.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center flex-wrap gap-2">
                    <span className="text-sm font-bold text-[#111512]">{k.full_name}</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${NYAYA_THEME.badgeMuted}`}>
                      {k.role === 'ADVOCATE' ? 'Enrolled Advocate' : 'Law Student Intern'}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${k.is_demo ? NYAYA_THEME.badgeMuted : NYAYA_THEME.badgeVerified}`}>
                      {k.is_demo ? 'Demo Account' : 'Live Registration'}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${
                        k.kyc_status === 'VERIFIED'
                          ? NYAYA_THEME.badgeVerified
                          : k.kyc_status === 'REJECTED'
                            ? NYAYA_THEME.badgeRejected
                            : NYAYA_THEME.badgePending
                      }`}
                    >
                      {k.kyc_status}
                    </span>
                  </div>

                  <div className="text-[#464D45] grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    <div>
                      <span className="text-[#596058]">Submitted Credential ID: </span>
                      <span className="font-mono font-semibold text-[#111512]">{k.credential_id || 'Missing'}</span>
                    </div>
                    <div>
                      <span className="text-[#596058]">Bar / Law School: </span>
                      <span className="font-medium text-[#111512]">{k.institution || 'Missing'}</span>
                    </div>
                  </div>

                  {k.rejection_reason && (
                    <div className="text-red-700 text-[11px]">
                      Rejection Note: {k.rejection_reason}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {k.kyc_status !== 'VERIFIED' && (
                    <button
                      type="button"
                      onClick={() => {
                        setKycDecision({ user: k, status: 'VERIFIED' });
                        setDecisionReason('Credential ID and institution verified against submitted details.');
                      }}
                      className={NYAYA_THEME.primaryBtn}
                    >
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Verify</span>
                    </button>
                  )}
                  {k.kyc_status !== 'REJECTED' && (
                    <button
                      type="button"
                      onClick={() => {
                        setKycDecision({ user: k, status: 'REJECTED' });
                        setDecisionReason('');
                      }}
                      className="px-3.5 py-2 rounded-xl border border-red-200 bg-red-50 text-red-800 hover:bg-red-100 text-xs font-semibold inline-flex items-center gap-1 transition"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Reject</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : adminSubTab === 'escrow' ? (
        <section className={`${NYAYA_THEME.card} overflow-hidden`}>
          <div className="p-4 border-b border-stone-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-bold text-[#111512]">Demo Escrow Ledger (No Real Bank Funds)</h2>
              <p className="text-xs text-[#596058]">
                Simulates fund holds/releases upon proposal acceptance. Every status change logs actor, timestamp, and reason.
              </p>
            </div>
          </div>

          {escrows.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#596058]">
              No demo escrow transactions recorded yet. Records appear after a client selects a proposal.
            </div>
          ) : (
            <div className="divide-y divide-stone-200">
              {escrows.map((e) => (
                <div key={e.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1 text-xs">
                    <div className="flex items-center flex-wrap gap-2">
                      <span className="font-mono font-semibold text-[#111512]">{e.id}</span>
                      <span className="text-[#596058]">Case: {e.caseId}</span>
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${NYAYA_THEME.badgePending}`}>
                        DEMO LEDGER ({e.status})
                      </span>
                    </div>
                    <div className="text-[#111512] font-medium">
                      Gross: ₹{e.amount.toLocaleString()} &bull; Provider (100%): ₹{e.counselPayout.toLocaleString()} &bull; Platform Tech Fee: ₹{e.platformFee.toLocaleString()}
                    </div>
                    {e.note && <div className="text-[11px] text-[#596058]">{e.note}</div>}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {e.status !== 'RELEASED' && (
                      <button
                        type="button"
                        onClick={() => {
                          setEscrowDecision({ escrow: e, action: 'RELEASE' });
                          setEscrowReason('Verified completion/delivery in Admin review.');
                        }}
                        className={NYAYA_THEME.primaryBtn}
                      >
                        Mark Released
                      </button>
                    )}
                    {e.status === 'DEMO_HELD' && (
                      <button
                        type="button"
                        onClick={() => {
                          setEscrowDecision({ escrow: e, action: 'DISPUTE' });
                          setEscrowReason('');
                        }}
                        className="px-3 py-2 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 text-xs font-semibold transition"
                      >
                        Flag Dispute
                      </button>
                    )}
                    {e.status !== 'REFUNDED' && e.status !== 'RELEASED' && (
                      <button
                        type="button"
                        onClick={() => {
                          setEscrowDecision({ escrow: e, action: 'REFUND' });
                          setEscrowReason('');
                        }}
                        className="px-3 py-2 rounded-xl border border-red-200 bg-red-50 text-red-800 hover:bg-red-100 text-xs font-semibold transition"
                      >
                        Mark Refunded
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : (
        <section className={`${NYAYA_THEME.card} overflow-hidden`}>
          <div className="p-4 border-b border-stone-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-[#3B5611]" aria-hidden="true" />
              <h2 className="font-display text-sm font-bold text-[#111512]">Governance Audit Log</h2>
            </div>
            <span className="text-xs text-[#596058]">Latest 100 actions</span>
          </div>
          <div className="divide-y divide-stone-200">
            {auditLogs.map((log) => (
              <div key={log.id} className="p-4 text-xs space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`font-mono font-semibold px-2 py-0.5 rounded-full text-[11px] ${NYAYA_THEME.badgeVerified}`}>{log.action}</span>
                    <span className="text-[#111512] font-medium">Target: {log.targetType} ({log.targetId})</span>
                  </div>
                  <span className="text-[#596058] font-mono">{new Date(log.createdAt).toLocaleString()}</span>
                </div>
                <div className="text-[#464D45]">
                  Actor: <strong className="text-[#111512]">{log.actorName}</strong> ({log.actorRole})
                </div>
                {log.reason && <div className="text-[#596058]">Reason: {log.reason}</div>}
              </div>
            ))}
          </div>
        </section>
      )}
      </div>

      {/* KYC Decision Reason Confirmation Modal */}
      {kycDecision && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-[#0F1210]/60 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="kyc-decision-title"
        >
          <form
            onSubmit={submitKycDecision}
            className="w-full max-w-md bg-[#F7F7F3] border border-stone-200 shadow-2xl rounded-2xl p-6 space-y-4 text-xs text-[#111512]"
          >
            <h3 id="kyc-decision-title" className="font-display text-base font-bold text-[#111512]">
              Confirm KYC {kycDecision.status === 'VERIFIED' ? 'Approval' : 'Rejection'}
            </h3>
            <p className="text-[#464D45]">
              Applicant: <strong className="text-[#111512]">{kycDecision.user.full_name}</strong> ({kycDecision.user.credential_id || 'No ID'} — {kycDecision.user.institution || 'No Institution'}).
            </p>
            <div>
              <label htmlFor="kyc-reason-input" className="block text-[#111512] font-semibold mb-1">
                Audit Log Reason {kycDecision.status === 'REJECTED' ? '(Required, min 5 chars) *' : '(Recorded in audit log)'}
              </label>
              <textarea
                id="kyc-reason-input"
                rows={3}
                required={kycDecision.status === 'REJECTED'}
                value={decisionReason}
                onChange={(e) => setDecisionReason(e.target.value)}
                placeholder="State credential verification findings or reason for rejection..."
                className={`${NYAYA_THEME.input} resize-none`}
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setKycDecision(null)}
                className={NYAYA_THEME.secondaryBtn}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={
                  kycDecision.status === 'REJECTED'
                    ? 'px-4 py-2 rounded-xl bg-red-700 hover:bg-red-800 text-white font-semibold'
                    : NYAYA_THEME.primaryBtn
                }
              >
                Confirm {kycDecision.status}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Escrow Override Reason Confirmation Modal */}
      {escrowDecision && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-[#0F1210]/60 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="escrow-decision-title"
        >
          <form
            onSubmit={submitEscrowDecision}
            className="w-full max-w-md bg-[#F7F7F3] border border-stone-200 shadow-2xl rounded-2xl p-6 space-y-4 text-xs text-[#111512]"
          >
            <h3 id="escrow-decision-title" className="font-display text-base font-bold text-[#111512]">
              Confirm Demo Escrow Action ({escrowDecision.action})
            </h3>
            <p className="text-[#464D45]">
              Record: <strong className="text-[#111512]">{escrowDecision.escrow.id}</strong> (₹{escrowDecision.escrow.amount.toLocaleString()}). This updates the prototype demo ledger and audit log.
            </p>
            <div>
              <label htmlFor="escrow-reason-input" className="block text-[#111512] font-semibold mb-1">
                Mandatory Audit Reason (min 5 chars) *
              </label>
              <textarea
                id="escrow-reason-input"
                rows={3}
                required
                value={escrowReason}
                onChange={(e) => setEscrowReason(e.target.value)}
                placeholder="Explain resolution, dispute evidence, or refund decision..."
                className={`${NYAYA_THEME.input} resize-none`}
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEscrowDecision(null)}
                className={NYAYA_THEME.secondaryBtn}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={NYAYA_THEME.primaryBtn}
              >
                Confirm Action
              </button>
            </div>
          </form>
        </div>
      )}

      {exceptionalTarget && (
        <div className="fixed inset-0 z-50 bg-[#0F1210]/60 backdrop-blur-[2px] flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (exceptionalReason.trim().length < 10) {
                setFeedback({ type: 'error', text: 'Please enter a specific support reason (min 10 characters).' });
                return;
              }
              const res = await fetch('/api/admin/exceptional-access', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  targetType: 'CASE',
                  targetId: exceptionalTarget.id,
                  reason: exceptionalReason.trim(),
                }),
              });
              const data = await res.json();
              if (res.ok && data.success) {
                const target = exceptionalTarget;
                setExceptionalTarget(null);
                setFeedback({
                  type: 'success',
                  text: '15-minute exceptional support access granted and logged to audit trail.',
                });
                onJoinAnyVideoRoom(target);
              } else {
                setFeedback({ type: 'error', text: data.error?.message || 'Unable to grant exceptional access.' });
              }
            }}
            className="w-full max-w-md bg-[#F7F7F3] border border-stone-200 shadow-2xl rounded-2xl p-6 space-y-4 text-xs text-[#111512]"
          >
            <h3 className="font-display text-base font-bold text-[#111512] flex items-center gap-2">
              <Lock className="w-4 h-4 text-amber-700" />
              <span>Exceptional Support Access (15m Window)</span>
            </h3>
            <p className="text-[#464D45] leading-relaxed">
              Private consultation rooms are hidden from routine Admin access. Granting temporary access to case{' '}
              <strong className="text-[#111512]">{exceptionalTarget.id}</strong> requires password reauthentication and creates a permanent audit entry.
            </p>
            <div>
              <label htmlFor="exceptional-reason" className="block text-[#111512] font-semibold mb-1">
                Mandatory support reason (min 10 characters) *
              </label>
              <textarea
                id="exceptional-reason"
                rows={3}
                required
                minLength={10}
                value={exceptionalReason}
                onChange={(e) => setExceptionalReason(e.target.value)}
                placeholder="e.g., Investigating participant-reported technical or conduct ticket #402"
                className={`${NYAYA_THEME.input} resize-none`}
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setExceptionalTarget(null)}
                className={NYAYA_THEME.secondaryBtn}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={NYAYA_THEME.primaryBtn}
              >
                Grant 15m Access &amp; Open
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
