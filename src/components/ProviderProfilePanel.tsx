import React, { useState, useEffect } from 'react';
import { ShieldCheck, CheckCircle2, AlertCircle, GraduationCap, Scale } from 'lucide-react';
import { AuthUser } from './AuthModal';
import { NYAYA_THEME } from './NyayaTheme';

interface ProviderProfilePanelProps {
  user: AuthUser;
}

export const ProviderProfilePanel: React.FC<ProviderProfilePanelProps> = ({ user }) => {
  const isAdvocate = user.role === 'ADVOCATE';
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [fullName, setFullName] = useState(user.full_name);
  const [phone, setPhone] = useState(user.phone || '');
  const [city, setCity] = useState('');
  const [jurisdiction, setJurisdiction] = useState('');
  const [bio, setBio] = useState('');
  const [practiceAreasText, setPracticeAreasText] = useState('');
  const [languagesText, setLanguagesText] = useState('English, Hindi');
  const [consultationFee, setConsultationFee] = useState(1500);
  const [availability, setAvailability] = useState('Available this week');
  const [isPublicListed, setIsPublicListed] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadProfile() {
      try {
        const res = await fetch('/api/profile/me');
        const data = await res.json();
        if (active && res.ok && data.success && data.profile) {
          const p = data.profile;
          setFullName(p.full_name || user.full_name);
          setPhone(p.phone || '');
          setCity(p.city || '');
          setJurisdiction(p.jurisdiction || '');
          setBio(p.bio || '');
          setPracticeAreasText((p.practiceAreas || []).join(', '));
          setLanguagesText((p.languages || ['English', 'Hindi']).join(', '));
          setConsultationFee(p.consultation_fee || 1500);
          setAvailability(p.availability || 'Available this week');
          setIsPublicListed(Boolean(p.isPublicListed));
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    loadProfile();
    return () => {
      active = false;
    };
  }, [user.full_name]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setSaving(true);
    try {
      const payload: Record<string, any> = {
        fullName: fullName.trim(),
        phone: phone.trim(),
        city: city.trim(),
      };
      if (isAdvocate) {
        payload.jurisdiction = jurisdiction.trim();
        payload.bio = bio.trim();
        payload.practiceAreas = practiceAreasText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        payload.languages = languagesText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        payload.consultationFee = Number(consultationFee) || 0;
        payload.availability = availability;
        payload.isPublicListed = isPublicListed;
      }
      const res = await fetch('/api/profile/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setMsg({ type: 'error', text: data.error?.message || 'Unable to save profile.' });
      } else {
        setMsg({ type: 'success', text: 'Your profile settings were updated.' });
      }
    } catch {
      setMsg({ type: 'error', text: 'Network error saving profile.' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex-1 p-8 text-xs text-[#596058]">Loading your profile...</div>
    );
  }

  return (
    <div className={`flex-1 w-full overflow-y-auto ${NYAYA_THEME.pageShell}`}>
      <div className="max-w-4xl mx-auto p-4 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-stone-200">
          <div>
            <h1 className="font-display text-2xl font-bold text-[#111512] flex items-center gap-2">
              {isAdvocate ? (
                <Scale className="w-5 h-5 text-[#3B5611]" aria-hidden="true" />
              ) : (
                <GraduationCap className="w-5 h-5 text-[#3B5611]" aria-hidden="true" />
              )}
              <span>{isAdvocate ? 'Advocate Profile & Public Directory' : 'Student Intern Profile & Verification'}</span>
            </h1>
            <p className="text-xs text-[#596058] mt-1">
              Only you can view or edit your private account details.
            </p>
          </div>

          <span
            className={`text-xs px-3 py-1 rounded-full font-semibold inline-flex items-center gap-1.5 self-start ${
              user.kyc_status === 'VERIFIED'
                ? NYAYA_THEME.badgeVerified
                : user.kyc_status === 'REJECTED'
                  ? NYAYA_THEME.badgeRejected
                  : NYAYA_THEME.badgePending
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            <span>KYC: {user.kyc_status}</span>
          </span>
        </div>

        {!isAdvocate && (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 leading-relaxed">
            <strong>Student Intern Boundary:</strong> Law Student Intern profiles are never listed in the public Advocate directory. Research memos are capped at ₹999 and cannot include legal advice or court representation.
          </div>
        )}

        {msg && (
          <div
            role={msg.type === 'error' ? 'alert' : 'status'}
            className={`p-3.5 rounded-xl border text-xs flex items-center gap-2 ${
              msg.type === 'success'
                ? NYAYA_THEME.badgeVerified
                : NYAYA_THEME.badgeRejected
            }`}
          >
            {msg.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
            <span>{msg.text}</span>
          </div>
        )}

        <form onSubmit={handleSave} className={`${NYAYA_THEME.card} p-6 space-y-4`}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="prov-fullname" className="block text-xs font-semibold text-[#111512] mb-1">
                Full name
              </label>
              <input
                id="prov-fullname"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className={NYAYA_THEME.input}
              />
            </div>
            <div>
              <label htmlFor="prov-phone" className="block text-xs font-semibold text-[#111512] mb-1">
                Phone (Private)
              </label>
              <input
                id="prov-phone"
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className={NYAYA_THEME.input}
              />
            </div>
            <div>
              <label htmlFor="prov-cred" className="block text-xs font-semibold text-[#111512] mb-1">
                Credential / Roll ID
              </label>
              <input
                id="prov-cred"
                type="text"
                disabled
                value={user.credential_id || 'Pending'}
                className="w-full px-3.5 py-2 rounded-xl bg-[#ECECE5] border border-stone-200 text-xs sm:text-sm text-[#596058]"
              />
            </div>
            <div>
              <label htmlFor="prov-city" className="block text-xs font-semibold text-[#111512] mb-1">
                City
              </label>
              <input
                id="prov-city"
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className={NYAYA_THEME.input}
              />
            </div>
          </div>

          {isAdvocate && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-stone-200">
                <div>
                  <label htmlFor="prov-juris" className="block text-xs font-semibold text-[#111512] mb-1">
                    Jurisdiction
                  </label>
                  <input
                    id="prov-juris"
                    type="text"
                    value={jurisdiction}
                    onChange={(e) => setJurisdiction(e.target.value)}
                    className={NYAYA_THEME.input}
                  />
                </div>
                <div>
                  <label htmlFor="prov-fee" className="block text-xs font-semibold text-[#111512] mb-1">
                    Consultation fee (INR)
                  </label>
                  <input
                    id="prov-fee"
                    type="number"
                    min={0}
                    value={consultationFee}
                    onChange={(e) => setConsultationFee(Number(e.target.value) || 0)}
                    className={NYAYA_THEME.input}
                  />
                </div>
                <div>
                  <label htmlFor="prov-areas" className="block text-xs font-semibold text-[#111512] mb-1">
                    Practice areas (comma-separated)
                  </label>
                  <input
                    id="prov-areas"
                    type="text"
                    value={practiceAreasText}
                    onChange={(e) => setPracticeAreasText(e.target.value)}
                    className={NYAYA_THEME.input}
                  />
                </div>
                <div>
                  <label htmlFor="prov-langs" className="block text-xs font-semibold text-[#111512] mb-1">
                    Languages (comma-separated)
                  </label>
                  <input
                    id="prov-langs"
                    type="text"
                    value={languagesText}
                    onChange={(e) => setLanguagesText(e.target.value)}
                    className={NYAYA_THEME.input}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="prov-bio" className="block text-xs font-semibold text-[#111512] mb-1">
                  Public biography
                </label>
                <textarea
                  id="prov-bio"
                  rows={3}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className={NYAYA_THEME.input}
                />
              </div>

              <label className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[#F7F7F3] border border-stone-200 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={user.kyc_status !== 'VERIFIED'}
                  checked={isPublicListed}
                  onChange={(e) => setIsPublicListed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-stone-300 text-[#111512]"
                />
                <span className="text-xs text-[#464D45] leading-relaxed">
                  <strong className="text-[#111512] block">List my verified profile in the Client Advocate Directory</strong>
                  Only approved public fields (name, enrollment ID, practice areas, city, bio, fee) are visible to signed-in clients. Email and phone remain private.
                </span>
              </label>
            </>
          )}

          <button type="submit" disabled={saving} className={NYAYA_THEME.primaryBtn}>
            {saving ? 'Saving...' : 'Save profile'}
          </button>
        </form>
      </div>
    </div>
  );
};
