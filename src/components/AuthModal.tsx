import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Lock,
  Mail,
  User,
  Scale,
  GraduationCap,
  Shield,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Info,
  Eye,
  EyeOff,
} from 'lucide-react';
import { UserRole } from '../types';

export interface AuthUser {
  id: string;
  email: string;
  phone?: string;
  full_name: string;
  role: UserRole;
  credential_id?: string;
  institution?: string;
  experience_years?: number;
  kyc_status: 'PENDING' | 'VERIFIED' | 'REJECTED';
  rejection_reason?: string;
  auth_provider?: string;
  email_verified?: number | boolean;
  is_demo?: boolean | number;
}

interface AuthModalProps {
  isOpen: boolean;
  initialMode: 'login' | 'register';
  preselectedRole?: UserRole;
  adminOnly?: boolean;
  initialError?: string | null;
  pendingLinkToken?: string | null;
  onClearPendingLink?: () => void;
  onClose: () => void;
  onAuthSuccess: (token: string, user: AuthUser) => void;
}

const DEMO_AUTH_ENABLED =
  import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEMO_AUTH === 'true';

const GoogleBrandMark: React.FC = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
    />
  </svg>
);

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  initialMode,
  preselectedRole,
  adminOnly = false,
  initialError = null,
  pendingLinkToken = null,
  onClearPendingLink,
  onClose,
  onAuthSuccess,
}) => {
  const [authMode, setAuthMode] = useState<'login' | 'register'>(
    adminOnly ? 'login' : initialMode
  );
  const [selectedRole, setSelectedRole] = useState<UserRole>(
    adminOnly ? 'ADMIN' : preselectedRole && preselectedRole !== 'ADMIN' ? preselectedRole : 'CLIENT'
  );

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [keepSignedIn, setKeepSignedIn] = useState(false);
  const [credentialId, setCredentialId] = useState('');
  const [institution, setInstitution] = useState('');
  const [experienceYears, setExperienceYears] = useState(2);

  const [googleConfigured, setGoogleConfigured] = useState<boolean | null>(null);
  const [linkMaskedEmail, setLinkMaskedEmail] = useState<string | null>(null);
  const [linkPassword, setLinkPassword] = useState('');

  const [errorMsg, setErrorMsg] = useState<string | null>(initialError);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [verificationToken, setVerificationToken] = useState('');
  const [devVerifyHint, setDevVerifyHint] = useState<string | null>(null);
  const [forgotPasswordOpen, setForgotPasswordOpen] = useState(false);
  const [resetTokenInput, setResetTokenInput] = useState('');
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [devResetHint, setDevResetHint] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setAuthMode(adminOnly ? 'login' : initialMode);
    if (!adminOnly) {
      if (preselectedRole && preselectedRole !== 'ADMIN') {
        setSelectedRole(preselectedRole);
      } else if (selectedRole === 'ADMIN') {
        setSelectedRole('CLIENT');
      }
    }
    setErrorMsg(initialError);
    setSuccessMsg(null);
    setShowPassword(false);
  }, [initialMode, preselectedRole, adminOnly, initialError, isOpen]);

  // Check Google OAuth availability when modal opens
  useEffect(() => {
    if (!isOpen || adminOnly) return;
    let active = true;
    fetch('/api/auth/google/status')
      .then((r) => r.json())
      .then((d) => {
        if (active) setGoogleConfigured(Boolean(d.configured));
      })
      .catch(() => {
        if (active) setGoogleConfigured(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen, adminOnly]);

  // Load masked email if returning from Google callback needing password link
  useEffect(() => {
    if (!isOpen || !pendingLinkToken) {
      setLinkMaskedEmail(null);
      return;
    }
    let active = true;
    fetch(`/api/auth/google/pending-link/${encodeURIComponent(pendingLinkToken)}`)
      .then((r) => r.json())
      .then((d) => {
        if (!active) return;
        if (d.success) {
          setLinkMaskedEmail(d.maskedEmail);
        } else {
          setErrorMsg(d.error?.message || 'Account-linking session expired.');
          onClearPendingLink?.();
        }
      })
      .catch(() => {
        if (active) setErrorMsg('Unable to verify linking request.');
      });
    return () => {
      active = false;
    };
  }, [isOpen, pendingLinkToken, onClearPendingLink]);

  // Focus trap, Escape dismissal, and return focus on close
  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const focusTimer = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 10);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !adminOnly) {
        onClose();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [isOpen, onClose, adminOnly]);

  if (!isOpen) return null;

  const fillDevDemoAccount = (role: UserRole) => {
    if (!DEMO_AUTH_ENABLED) return;
    setAuthMode('login');
    setSelectedRole(role);
    setErrorMsg(null);
    setSuccessMsg(`Loaded development demo credentials (${role.toLowerCase()}).`);
    const demoCreds: Record<UserRole, { e: string; p: string }> = {
      CLIENT: { e: 'client@nyaya.legal', p: 'Client@123' },
      ADVOCATE: { e: 'advocate@nyaya.legal', p: 'Lawyer@123' },
      STUDENT_INTERN: { e: 'student@nyaya.legal', p: 'Student@123' },
      ADMIN: { e: 'admin@nyaya.legal', p: 'Admin@123' },
    };
    setEmail(demoCreds[role].e);
    setPassword(demoCreds[role].p);
  };

  const handleGoogleContinue = () => {
    setErrorMsg(null);
    if (googleConfigured === false) {
      setErrorMsg(
        'Google Sign-In is not configured on this server yet (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET). Please continue with email and password below.'
      );
      return;
    }

    if (
      authMode === 'register' &&
      (selectedRole === 'ADVOCATE' || selectedRole === 'STUDENT_INTERN') &&
      (!credentialId.trim() || !institution.trim())
    ) {
      setErrorMsg(
        selectedRole === 'ADVOCATE'
          ? 'Please enter your Bar Council Enrollment Number and State Bar Council before continuing with Google.'
          : 'Please enter your University Roll ID and Law School before continuing with Google.'
      );
      return;
    }

    const params = new URLSearchParams({
      mode: authMode,
      role: authMode === 'register' && selectedRole !== 'ADMIN' ? selectedRole : 'CLIENT',
      returnTo: '/',
      keepSignedIn: keepSignedIn ? 'true' : 'false',
    });

    if (authMode === 'register' && (selectedRole === 'ADVOCATE' || selectedRole === 'STUDENT_INTERN')) {
      params.set('credentialId', credentialId.trim());
      params.set('institution', institution.trim());
      if (selectedRole === 'ADVOCATE') {
        params.set('experienceYears', String(experienceYears));
      }
    }

    window.location.href = `/api/auth/google/start?${params.toString()}`;
  };

  const handleLinkAccountSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingLinkToken) return;
    setErrorMsg(null);
    if (!linkPassword) {
      setErrorMsg('Enter your existing account password to link Google sign-in.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await fetch('/api/auth/google/link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ linkToken: pendingLinkToken, password: linkPassword, keepSignedIn }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error?.message || 'Unable to verify password and link account.');
        return;
      }
      onClearPendingLink?.();
      onAuthSuccess(data.token || 'cookie-session', data.user);
      onClose();
    } catch {
      setErrorMsg('Unable to reach authentication server.');
    } finally {
      setIsLoading(false);
    }
  };

  const validateClientSide = (): string | null => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      return 'Please enter a valid email address.';
    }
    if (authMode === 'login') {
      if (!password) return 'Please enter your password.';
      return null;
    }
    if (fullName.trim().length < 2) {
      return 'Please enter your full name (at least 2 characters).';
    }
    if (password.length < 8) {
      return 'Password must be at least 8 characters long.';
    }
    if (selectedRole === 'ADVOCATE' && (!credentialId.trim() || !institution.trim())) {
      return 'Bar Council Enrollment Number and State Bar Council are required for Advocate KYC.';
    }
    if (selectedRole === 'STUDENT_INTERN' && (!credentialId.trim() || !institution.trim())) {
      return 'University Roll Number and Law School name are required for Student KYC.';
    }
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const validationError = validateClientSide();
    if (validationError) {
      setErrorMsg(validationError);
      return;
    }

    setIsLoading(true);
    try {
      const endpoint = authMode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const payload =
        authMode === 'login'
          ? { email: email.trim(), password, keepSignedIn: adminOnly ? false : keepSignedIn }
          : {
              fullName: fullName.trim(),
              email: email.trim(),
              phone: phone.trim() || undefined,
              password,
              role: selectedRole === 'ADMIN' ? 'CLIENT' : selectedRole,
              credentialId: credentialId.trim() || undefined,
              institution: institution.trim() || undefined,
              experienceYears: selectedRole === 'ADVOCATE' ? experienceYears : 0,
              keepSignedIn,
            };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        if (data.error?.code === 'EMAIL_NOT_VERIFIED') {
          setNeedsVerification(true);
        }
        setErrorMsg(data.error?.message || 'Authentication failed. Please check your details.');
        setIsLoading(false);
        return;
      }

      if (data.requiresEmailVerification) {
        setNeedsVerification(true);
        if (data.devVerificationToken) {
          setDevVerifyHint(data.devVerificationToken);
          setVerificationToken(data.devVerificationToken);
        }
        setSuccessMsg(data.message || 'Account created. Please verify your email address.');
        setIsLoading(false);
        return;
      }

      if (adminOnly && data.user?.role !== 'ADMIN') {
        await fetch('/api/auth/logout', { method: 'POST' });
        setErrorMsg('This /admin entry is restricted to provisioned administrator accounts.');
        setIsLoading(false);
        return;
      }

      setSuccessMsg(
        authMode === 'register' && data.user?.kyc_status === 'PENDING'
          ? 'Account created with KYC status PENDING. Opening workspace...'
          : 'Signed in successfully.'
      );
      onAuthSuccess(data.token || 'cookie-session', data.user);
      onClose();
    } catch {
      setErrorMsg('Unable to reach authentication server. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-[#0F1210]/70 backdrop-blur-sm font-['Plus_Jakarta_Sans','Inter',sans-serif]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-heading"
      onClick={(e) => {
        if (e.target === e.currentTarget && !adminOnly) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="w-full max-w-md bg-[#F7F7F3] text-[#111512] border border-stone-300 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between bg-white shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-[#C5F154] text-[#111512] flex items-center justify-center shrink-0">
              <Scale className="w-4 h-4 stroke-[2.25]" aria-hidden="true" />
            </span>
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#3B5611]">
                {adminOnly ? 'Restricted /admin Console' : 'NYAYA Account'}
              </div>
              <h2
                id="auth-modal-heading"
                className="text-lg font-bold text-[#111512] leading-tight font-['Bricolage_Grotesque','Space_Grotesk',sans-serif]"
              >
                {pendingLinkToken
                  ? 'Link Your Google Account'
                  : adminOnly
                    ? 'Administrator Sign In'
                    : authMode === 'login'
                      ? 'Welcome back'
                      : 'Create your account'}
              </h2>
            </div>
          </div>

          {!adminOnly && (
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label="Close sign in dialog"
              className="p-2 text-stone-500 hover:text-[#111512] rounded-lg hover:bg-stone-100 transition"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Scrollable Content */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-4 text-sm flex-1">
          {errorMsg && (
            <div
              role="alert"
              aria-live="assertive"
              className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-start gap-2.5 text-xs"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              aria-live="polite"
              className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-start gap-2.5 text-xs"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" aria-hidden="true" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Secure Password Verification View for Linking Existing Email Account to Google */}
          {pendingLinkToken ? (
            <form onSubmit={handleLinkAccountSubmit} className="space-y-4">
              <div className="p-3.5 rounded-xl bg-white border border-stone-200 text-xs text-[#434A45] space-y-1.5 leading-relaxed">
                <p className="font-semibold text-[#111512]">
                  Existing account detected ({linkMaskedEmail || 'matching email'})
                </p>
                <p>
                  For your security, NYAYA does not automatically merge password accounts with Google sign-in. Enter your existing account password once to verify ownership and link Google.
                </p>
              </div>

              <div>
                <label htmlFor="link-password" className="block text-xs font-semibold text-[#111512] mb-1">
                  Existing Account Password *
                </label>
                <input
                  id="link-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={linkPassword}
                  onChange={(e) => setLinkPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-stone-300 text-[#111512] text-sm focus:outline-none focus:border-[#111512]"
                />
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClearPendingLink?.();
                    setLinkPassword('');
                  }}
                  className="px-4 py-2.5 rounded-xl border border-stone-300 text-xs font-semibold text-[#434A45] hover:bg-stone-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isLoading}
                  className="px-5 py-2.5 rounded-xl bg-[#C5F154] text-[#111512] font-bold text-xs hover:bg-[#d4f878] transition inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  {isLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Verify &amp; Link Google</span>
                </button>
              </div>
            </form>
          ) : (
            <>
              {/* Sign In / Create Account Tabs (hidden on /admin) */}
              {!adminOnly && (
                <div
                  className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#ECECE5] border border-stone-200"
                  role="tablist"
                  aria-label="Authentication mode"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={authMode === 'login'}
                    onClick={() => {
                      setAuthMode('login');
                      setErrorMsg(null);
                      setSuccessMsg(null);
                    }}
                    className={`py-2 rounded-lg text-xs font-bold transition ${
                      authMode === 'login'
                        ? 'bg-white text-[#111512] shadow-sm'
                        : 'text-[#59605B] hover:text-[#111512]'
                    }`}
                  >
                    Sign in
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={authMode === 'register'}
                    onClick={() => {
                      setAuthMode('register');
                      if (selectedRole === 'ADMIN') setSelectedRole('CLIENT');
                      setErrorMsg(null);
                      setSuccessMsg(null);
                    }}
                    className={`py-2 rounded-lg text-xs font-bold transition ${
                      authMode === 'register'
                        ? 'bg-white text-[#111512] shadow-sm'
                        : 'text-[#59605B] hover:text-[#111512]'
                    }`}
                  >
                    Create account
                  </button>
                </div>
              )}

              {/* Role Selection on Create Account (Public Roles Only — Never Admin) */}
              {!adminOnly && authMode === 'register' && (
                <div className="space-y-2.5">
                  <div className="text-xs font-semibold text-[#111512]">Account role</div>
                  <div className="grid grid-cols-3 gap-2">
                    {([
                      { id: 'CLIENT', label: 'Citizen / Client', desc: 'Private briefs', icon: User },
                      { id: 'ADVOCATE', label: 'Advocate', desc: 'Bar KYC check', icon: Scale },
                      { id: 'STUDENT_INTERN', label: 'Law Student', desc: 'Research ≤ ₹999', icon: GraduationCap },
                    ] as const).map((r) => {
                      const Icon = r.icon;
                      const active = selectedRole === r.id;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => {
                            setSelectedRole(r.id);
                            setErrorMsg(null);
                          }}
                          className={`p-2.5 rounded-xl border text-left transition flex flex-col gap-1 ${
                            active
                              ? 'bg-[#111512] border-[#111512] text-white'
                              : 'bg-white border-stone-200 text-[#4A524C] hover:border-stone-400'
                          }`}
                        >
                          <Icon className={`w-4 h-4 ${active ? 'text-[#C5F154]' : 'text-[#3B5611]'}`} aria-hidden="true" />
                          <span className="text-xs font-bold leading-tight">{r.label}</span>
                          <span className={`text-[10px] leading-tight ${active ? 'text-white/70' : 'text-stone-500'}`}>
                            {r.desc}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {(selectedRole === 'ADVOCATE' || selectedRole === 'STUDENT_INTERN') && (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                      <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" aria-hidden="true" />
                      <span>
                        {selectedRole === 'ADVOCATE'
                          ? 'New Advocate accounts start as KYC PENDING until Admin reviews your Bar Council credentials.'
                          : 'New Student accounts start as KYC PENDING and are restricted to supervised academic memos capped at ₹999.'}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Official Google Identity Button (Not shown on /admin) */}
              {!adminOnly && (
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={handleGoogleContinue}
                    disabled={googleConfigured === false}
                    className="w-full py-2.5 px-4 rounded-xl bg-white border border-stone-300 hover:bg-stone-50 text-[#1F1F1F] font-medium text-sm transition flex items-center justify-center gap-3 shadow-sm disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    <GoogleBrandMark />
                    <span>Continue with Google</span>
                  </button>

                  {googleConfigured === false && (
                    <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                      Google Sign-In is unavailable until <code>GOOGLE_CLIENT_ID</code>, <code>GOOGLE_CLIENT_SECRET</code>, and <code>GOOGLE_REDIRECT_URI</code> are configured on the backend.
                    </p>
                  )}

                  <div className="relative flex items-center py-0.5">
                    <div className="flex-grow border-t border-stone-300" />
                    <span className="shrink mx-3 text-xs text-stone-500">or continue with email</span>
                    <div className="flex-grow border-t border-stone-300" />
                  </div>
                </div>
              )}

              {/* Admin /admin notice */}
              {adminOnly && (
                <div className="p-3 rounded-xl bg-white border border-stone-300 text-xs text-[#434A45]">
                  Provisioned administrator credentials required. Public signup and Google Sign-In are disabled for admin accounts.
                </div>
              )}

              {/* Dev-Only Quick-Fill (Excluded in production builds) */}
              {DEMO_AUTH_ENABLED && authMode === 'login' && (
                <div className="p-3 rounded-xl bg-[#ECECE5] border border-stone-300 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                    <span className="font-bold uppercase tracking-wider text-[#3B5611]">
                      Dev Demo Quick-Fill
                    </span>
                    <span className="text-stone-500">Excluded in production</span>
                  </div>
                  <div className={`grid gap-1.5 ${adminOnly ? 'grid-cols-1' : 'grid-cols-3'}`}>
                    {(adminOnly
                      ? [{ id: 'ADMIN' as const, label: 'Admin Demo', icon: Shield }]
                      : [
                          { id: 'CLIENT' as const, label: 'Client', icon: User },
                          { id: 'ADVOCATE' as const, label: 'Advocate', icon: Scale },
                          { id: 'STUDENT_INTERN' as const, label: 'Student', icon: GraduationCap },
                        ]
                    ).map((r) => {
                      const Icon = r.icon;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => fillDevDemoAccount(r.id)}
                          className="p-2 rounded-lg bg-white border border-stone-300 hover:border-[#111512] text-[#111512] flex items-center justify-center gap-1.5 transition text-xs font-medium"
                        >
                          <Icon className="w-3.5 h-3.5 text-[#3B5611]" aria-hidden="true" />
                          <span>{r.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Email & Password Form */}
              <form onSubmit={handleSubmit} className="space-y-3" noValidate>
                {!adminOnly && authMode === 'register' && (
                  <>
                    <div>
                      <label htmlFor="auth-fullname" className="block text-xs font-semibold text-[#111512] mb-1">
                        Full Name *
                      </label>
                      <div className="relative">
                        <User className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                        <input
                          id="auth-fullname"
                          type="text"
                          required
                          autoComplete="name"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder={selectedRole === 'ADVOCATE' ? 'Adv. Priya Deshmukh' : 'Aarav Sharma'}
                          className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-white border border-stone-300 text-[#111512] text-sm placeholder-stone-400 focus:outline-none focus:border-[#111512]"
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="auth-phone" className="block text-xs font-semibold text-[#111512] mb-1">
                        Phone Number (Optional)
                      </label>
                      <input
                        id="auth-phone"
                        type="tel"
                        autoComplete="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+91 98XXXXXXXX"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-stone-300 text-[#111512] text-sm placeholder-stone-400 focus:outline-none focus:border-[#111512]"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label htmlFor="auth-email" className="block text-xs font-semibold text-[#111512] mb-1">
                    Email Address *
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                    <input
                      id="auth-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-white border border-stone-300 text-[#111512] text-sm placeholder-stone-400 focus:outline-none focus:border-[#111512]"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="auth-password" className="block text-xs font-semibold text-[#111512] mb-1">
                    Password {authMode === 'register' && <span className="font-normal text-stone-500">(Min 8 chars)</span>} *
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={authMode === 'register' ? 8 : 1}
                      autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter password"
                      className="w-full pl-9 pr-10 py-2.5 rounded-xl bg-white border border-stone-300 text-[#111512] text-sm placeholder-stone-400 focus:outline-none focus:border-[#111512]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-stone-500 hover:text-[#111512] rounded"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Eye className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                {!adminOnly && authMode === 'register' && (selectedRole === 'ADVOCATE' || selectedRole === 'STUDENT_INTERN') && (
                  <div className="p-3.5 rounded-xl bg-white border border-stone-300 space-y-3">
                    <div className="text-xs font-bold text-[#3B5611]">
                      {selectedRole === 'ADVOCATE'
                        ? 'Bar Council KYC Details'
                        : 'University KYC Details'}
                    </div>
                    <div>
                      <label htmlFor="auth-cred-id" className="block text-xs font-medium text-[#111512] mb-1">
                        {selectedRole === 'ADVOCATE' ? 'Bar Council Enrollment Number *' : 'University Roll / Enrollment ID *'}
                      </label>
                      <input
                        id="auth-cred-id"
                        type="text"
                        required
                        value={credentialId}
                        onChange={(e) => setCredentialId(e.target.value)}
                        placeholder={selectedRole === 'ADVOCATE' ? 'e.g., D/1420/2018' : 'e.g., NLUD/2023/041'}
                        className="w-full px-3 py-2 rounded-lg bg-[#F7F7F3] border border-stone-300 text-[#111512] text-sm focus:outline-none focus:border-[#111512]"
                      />
                    </div>
                    <div>
                      <label htmlFor="auth-institution" className="block text-xs font-medium text-[#111512] mb-1">
                        {selectedRole === 'ADVOCATE' ? 'State Bar Council *' : 'BCI-Approved Law School *'}
                      </label>
                      <input
                        id="auth-institution"
                        type="text"
                        required
                        value={institution}
                        onChange={(e) => setInstitution(e.target.value)}
                        placeholder={selectedRole === 'ADVOCATE' ? 'e.g., Bar Council of Delhi' : 'e.g., National Law University, Delhi'}
                        className="w-full px-3 py-2 rounded-lg bg-[#F7F7F3] border border-stone-300 text-[#111512] text-sm focus:outline-none focus:border-[#111512]"
                      />
                    </div>
                    {selectedRole === 'ADVOCATE' && (
                      <div>
                        <label htmlFor="auth-exp" className="block text-xs font-medium text-[#111512] mb-1">
                          Years of Practice
                        </label>
                        <input
                          id="auth-exp"
                          type="number"
                          min={0}
                          max={65}
                          value={experienceYears}
                          onChange={(e) => setExperienceYears(Number(e.target.value) || 0)}
                          className="w-full px-3 py-2 rounded-lg bg-[#F7F7F3] border border-stone-300 text-[#111512] text-sm focus:outline-none focus:border-[#111512]"
                        />
                      </div>
                    )}
                  </div>
                )}

                {!adminOnly ? (
                  <label className="flex items-start gap-2.5 p-3 rounded-xl bg-white border border-stone-200 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={keepSignedIn}
                      onChange={(e) => setKeepSignedIn(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-stone-300 text-[#111512] focus:ring-[#111512]"
                    />
                    <span className="text-xs leading-relaxed text-[#464D45]">
                      <span className="font-semibold text-[#111512] block">Keep me signed in</span>
                      Extends session up to 30 days (7-day inactivity limit) instead of 24 hours. Avoid on shared devices.
                    </span>
                  </label>
                ) : (
                  <p className="text-[11px] leading-relaxed text-[#5C635B] px-1">
                    Administrator sessions automatically expire after 30 minutes of inactivity or 8 hours maximum. Sensitive actions require password reauthentication.
                  </p>
                )}

                {!adminOnly && authMode === 'login' && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setForgotPasswordOpen((v) => !v);
                        setErrorMsg(null);
                        setSuccessMsg(null);
                      }}
                      className="text-xs font-medium text-[#3B5611] hover:underline"
                    >
                      {forgotPasswordOpen ? 'Hide password reset' : 'Forgot password?'}
                    </button>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full py-3 rounded-xl bg-[#C5F154] text-[#111512] font-bold text-sm hover:bg-[#d4f878] transition flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>{authMode === 'login' ? 'Signing in...' : 'Creating account...'}</span>
                    </>
                  ) : (
                    <>
                      <span>{authMode === 'login' ? 'Sign in' : 'Create account'}</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </>
                  )}
                </button>
              </form>

              {needsVerification && (
                <div className="p-4 rounded-xl bg-white border border-stone-300 space-y-3">
                  <div className="text-xs font-bold text-[#111512]">Verify your email address</div>
                  <p className="text-xs text-[#4A524C]">
                    Enter your verification token to activate your account and sign in.
                  </p>
                  {devVerifyHint && (
                    <p className="text-[11px] text-[#3B5611] bg-[#EAF4D3] border border-[#C5DF88] rounded-lg px-2.5 py-1.5 break-all">
                      Dev verification token: <code>{devVerifyHint}</code>
                    </p>
                  )}
                  <input
                    type="text"
                    value={verificationToken}
                    onChange={(e) => setVerificationToken(e.target.value)}
                    placeholder="Paste verification token"
                    className="w-full px-3 py-2 rounded-lg bg-[#F7F7F3] border border-stone-300 text-xs text-[#111512]"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        setErrorMsg(null);
                        setIsLoading(true);
                        try {
                          const r = await fetch('/api/auth/verify-email', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ token: verificationToken.trim(), keepSignedIn }),
                          });
                          const d = await r.json();
                          if (!r.ok || !d.success) {
                            setErrorMsg(d.error?.message || 'Verification failed.');
                            return;
                          }
                          onAuthSuccess(d.token || 'cookie-session', d.user);
                          onClose();
                        } catch {
                          setErrorMsg('Network error during email verification.');
                        } finally {
                          setIsLoading(false);
                        }
                      }}
                      className="px-3.5 py-2 rounded-lg bg-[#111512] text-white text-xs font-bold"
                    >
                      Verify &amp; sign in
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        setErrorMsg(null);
                        const r = await fetch('/api/auth/resend-verification', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ email: email.trim() }),
                        });
                        const d = await r.json();
                        if (d.devVerificationToken) {
                          setDevVerifyHint(d.devVerificationToken);
                          setVerificationToken(d.devVerificationToken);
                        }
                        setSuccessMsg(d.message || 'Verification token refreshed.');
                      }}
                      className="px-3 py-2 rounded-lg bg-stone-100 text-[#111512] text-xs font-semibold"
                    >
                      Resend token
                    </button>
                  </div>
                </div>
              )}

              {forgotPasswordOpen && !adminOnly && (
                <div className="p-4 rounded-xl bg-white border border-stone-300 space-y-3">
                  <div className="text-xs font-bold text-[#111512]">Reset password</div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        setErrorMsg(null);
                        const r = await fetch('/api/auth/forgot-password', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ email: email.trim() }),
                        });
                        const d = await r.json();
                        if (!r.ok) {
                          setErrorMsg(d.error?.message || 'Unable to request reset.');
                          return;
                        }
                        if (d.devResetToken) {
                          setDevResetHint(d.devResetToken);
                          setResetTokenInput(d.devResetToken);
                        }
                        setSuccessMsg(d.message || 'Reset instructions prepared.');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-stone-100 border border-stone-300 text-xs font-semibold text-[#111512]"
                    >
                      Request reset token
                    </button>
                  </div>
                  {devResetHint && (
                    <p className="text-[11px] text-[#3B5611] bg-[#EAF4D3] border border-[#C5DF88] rounded-lg px-2.5 py-1.5 break-all">
                      Dev reset token: <code>{devResetHint}</code>
                    </p>
                  )}
                  <input
                    type="text"
                    value={resetTokenInput}
                    onChange={(e) => setResetTokenInput(e.target.value)}
                    placeholder="Reset token"
                    className="w-full px-3 py-2 rounded-lg bg-[#F7F7F3] border border-stone-300 text-xs text-[#111512]"
                  />
                  <input
                    type="password"
                    value={newPasswordInput}
                    onChange={(e) => setNewPasswordInput(e.target.value)}
                    placeholder="New password (min 8 chars)"
                    className="w-full px-3 py-2 rounded-lg bg-[#F7F7F3] border border-stone-300 text-xs text-[#111512]"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      setErrorMsg(null);
                      const r = await fetch('/api/auth/reset-password', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          token: resetTokenInput.trim(),
                          newPassword: newPasswordInput,
                        }),
                      });
                      const d = await r.json();
                      if (!r.ok || !d.success) {
                        setErrorMsg(d.error?.message || 'Password reset failed.');
                        return;
                      }
                      setForgotPasswordOpen(false);
                      setSuccessMsg(d.message || 'Password updated. You can now sign in.');
                    }}
                    className="px-3.5 py-2 rounded-lg bg-[#111512] text-white text-xs font-bold"
                  >
                    Update password
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
