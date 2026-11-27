import React, { useState, useEffect, useRef } from 'react';
import {
  ArrowRight,
  Captions,
  FileText,
  GraduationCap,
  Lock,
  Menu,
  Pause,
  Play,
  RotateCcw,
  Scale,
  User,
  X,
} from 'lucide-react';
import { LegalInfoTopic, UserRole } from '../types';

interface LandingHomePageProps {
  onOpenAuth: (mode: 'login' | 'register', preselectedRole?: UserRole) => void;
  onOpenLegalInfo: (topic: LegalInfoTopic) => void;
}

type ActiveNav = 'top' | 'how-it-works' | 'roles' | 'trust-limits';

export const LandingHomePage: React.FC<LandingHomePageProps> = ({
  onOpenAuth,
  onOpenLegalInfo,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeNav, setActiveNav] = useState<ActiveNav>('top');
  const [isVideoPlaying, setIsVideoPlaying] = useState(false);
  const [hasVideoEnded, setHasVideoEnded] = useState(false);
  const [showTranscript, setShowTranscript] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileMenuOpen]);

  // Restrained reveal observer for key elements only
  useEffect(() => {
    const nodes = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'));
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reduced || !('IntersectionObserver' in window)) {
      nodes.forEach((el) => el.classList.add('is-visible'));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.14, rootMargin: '0px 0px -30px 0px' }
    );

    nodes.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  // Pause walkthrough video when scrolled off-screen
  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl || !('IntersectionObserver' in window)) return;

    const obs = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting && !videoEl.paused) {
          videoEl.pause();
        }
      },
      { threshold: 0.15 }
    );
    obs.observe(videoEl);
    return () => obs.disconnect();
  }, []);

  // Scroll spy for sticky navbar
  useEffect(() => {
    const updateActive = () => {
      const trustEl = document.getElementById('trust-limits');
      const rolesEl = document.getElementById('roles');
      const howEl = document.getElementById('how-it-works');
      const scrollY = window.scrollY + 140;

      if (trustEl && scrollY >= trustEl.offsetTop) {
        setActiveNav('trust-limits');
      } else if (rolesEl && scrollY >= rolesEl.offsetTop) {
        setActiveNav('roles');
      } else if (howEl && scrollY >= howEl.offsetTop) {
        setActiveNav('how-it-works');
      } else {
        setActiveNav('top');
      }
    };

    updateActive();
    window.addEventListener('scroll', updateActive, { passive: true });
    return () => window.removeEventListener('scroll', updateActive);
  }, []);

  const scrollToSection = (id: ActiveNav, autoPlayVideo = false) => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const behavior: ScrollBehavior = reduced ? 'auto' : 'smooth';
    setMobileMenuOpen(false);
    setActiveNav(id);

    requestAnimationFrame(() => {
      if (id === 'top') {
        window.scrollTo({ top: 0, behavior });
        return;
      }
      const el = document.getElementById(id);
      if (el) {
        const y = el.getBoundingClientRect().top + window.scrollY - 68;
        window.scrollTo({ top: Math.max(0, y), behavior });
        if (autoPlayVideo && !reduced && videoRef.current) {
          videoRef.current.muted = true;
          videoRef.current.play().catch(() => {});
        }
      }
    });
  };

  const togglePlayVideo = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused || v.ended) {
      if (v.ended) v.currentTime = 0;
      v.muted = true;
      v.play().catch(() => {});
    } else {
      v.pause();
    }
  };

  const replayVideo = () => {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = 0;
    v.muted = true;
    setHasVideoEnded(false);
    v.play().catch(() => {});
  };

  return (
    <div
      id="top"
      className="min-h-screen flex flex-col bg-[#F7F7F3] text-[#111512] overflow-x-clip font-['Plus_Jakarta_Sans','Inter',sans-serif]"
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[80] focus:px-4 focus:py-2 focus:bg-[#C5F154] focus:text-[#0F1210] focus:rounded-lg focus:text-sm focus:font-bold"
      >
        Skip to main content
      </a>

      {/* FULL-WIDTH OPAQUE STICKY NAVBAR */}
      <header className="sticky top-0 z-50 w-full bg-[#111512] border-b border-white/10 text-white">
        <div className="w-full h-16 px-4 sm:px-8 lg:px-12 grid grid-cols-2 md:grid-cols-3 items-center">
          {/* Far Left: Logo */}
          <div className="justify-self-start">
            <button
              type="button"
              onClick={() => scrollToSection('top')}
              aria-label="NYAYA Home"
              className="flex items-center gap-2.5 text-left rounded-lg transition hover:opacity-90"
            >
              <span className="w-8 h-8 rounded-lg bg-[#C5F154] text-[#111512] flex items-center justify-center shrink-0">
                <Scale className="w-4 h-4 stroke-[2.25]" aria-hidden="true" />
              </span>
              <span className="text-lg font-bold tracking-tight font-['Bricolage_Grotesque','Space_Grotesk',sans-serif]">
                NYAYA
              </span>
            </button>
          </div>

          {/* Center: Navigation Links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center justify-center gap-7 text-sm whitespace-nowrap"
          >
            {[
              { id: 'top' as const, label: 'Home' },
              { id: 'how-it-works' as const, label: 'How it Works' },
              { id: 'roles' as const, label: 'Roles' },
              { id: 'trust-limits' as const, label: 'Trust & Limits' },
            ].map((item) => {
              const isActive = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => scrollToSection(item.id)}
                  aria-current={isActive ? 'location' : undefined}
                  className={`relative py-1.5 transition ${
                    isActive ? 'text-white font-semibold' : 'text-white/70 hover:text-white'
                  }`}
                >
                  {item.label}
                  <span
                    aria-hidden="true"
                    className={`absolute inset-x-0 -bottom-0.5 h-0.5 rounded-full bg-white transition-opacity ${
                      isActive ? 'opacity-100' : 'opacity-0'
                    }`}
                  />
                </button>
              );
            })}
          </nav>

          {/* Far Right: Desktop Login + Sign up OR Mobile Menu */}
          <div className="justify-self-end flex items-center gap-3">
            <div className="hidden md:flex items-center gap-3">
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="px-3.5 py-2 rounded-lg text-sm font-medium text-white/85 hover:text-white hover:bg-white/10 transition whitespace-nowrap"
              >
                Login
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('register', 'CLIENT')}
                className="px-4 py-2 rounded-lg bg-[#C5F154] text-[#111512] text-sm font-bold hover:bg-[#d4f878] transition whitespace-nowrap"
              >
                Sign up
              </button>
            </div>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-expanded={mobileMenuOpen}
              aria-controls="landing-mobile-drawer"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="md:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/20 text-xs font-medium text-white hover:bg-white/10 transition"
            >
              {mobileMenuOpen ? (
                <X className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Menu className="w-4 h-4" aria-hidden="true" />
              )}
              <span>Menu</span>
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <nav
            id="landing-mobile-drawer"
            aria-label="Mobile navigation"
            className="md:hidden border-t border-white/10 bg-[#171C18] px-4 py-4 space-y-1 text-sm"
          >
            {[
              { id: 'top' as const, label: 'Home' },
              { id: 'how-it-works' as const, label: 'How it Works' },
              { id: 'roles' as const, label: 'Roles' },
              { id: 'trust-limits' as const, label: 'Trust & Limits' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => scrollToSection(item.id)}
                className={`w-full text-left px-3 py-2.5 rounded-lg transition ${
                  activeNav === item.id
                    ? 'bg-white/10 text-white font-semibold'
                    : 'text-white/80 hover:bg-white/10'
                }`}
              >
                {item.label}
              </button>
            ))}

            <div className="pt-3 mt-2 border-t border-white/10 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenAuth('login');
                }}
                className="py-2.5 rounded-lg border border-white/20 text-white font-medium text-center hover:bg-white/10 transition"
              >
                Login
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenAuth('register', 'CLIENT');
                }}
                className="py-2.5 rounded-lg bg-[#C5F154] text-[#111512] font-bold text-center hover:bg-[#d4f878] transition"
              >
                Sign up
              </button>
            </div>
          </nav>
        )}
      </header>

      <main id="main-content" className="flex-1">
        {/* 1. EDITORIAL HERO */}
        <section className="bg-[#111512] text-white">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
            <div className="lg:col-span-6 space-y-6">
              <h1 className="text-4xl sm:text-5xl lg:text-[3.4rem] font-bold tracking-tight leading-[1.07] font-['Bricolage_Grotesque','Space_Grotesk',sans-serif]">
                Legal clarity before your next step.
              </h1>

              <p className="text-base sm:text-lg text-white/75 leading-relaxed max-w-lg">
                Share a legal issue or notice, read a plain-language brief, and decide whether to compare proposals from advocates or supervised student researchers.
              </p>

              <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenAuth('register', 'CLIENT')}
                  className="px-6 py-3.5 rounded-lg bg-[#C5F154] text-[#111512] font-bold text-sm hover:bg-[#d4f878] transition inline-flex items-center justify-center gap-2"
                >
                  <span>Get started</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection('how-it-works', true)}
                  className="px-6 py-3.5 rounded-lg border border-white/25 text-white font-medium text-sm hover:bg-white/10 transition inline-flex items-center justify-center gap-2"
                >
                  <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                  <span>Watch how it works</span>
                </button>
              </div>

              <div className="pt-1 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-white/60">
                <button
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="text-white/85 hover:text-white underline underline-offset-4 transition"
                >
                  Login to your account
                </button>
                <button
                  type="button"
                  onClick={() => onOpenLegalInfo('disclaimer')}
                  className="hover:text-white underline underline-offset-4 transition"
                >
                  Educational brief only — not legal advice
                </button>
              </div>
            </div>

            {/* Clean Unencumbered Editorial Photograph */}
            <div data-reveal="" className="nyaya-reveal lg:col-span-6">
              <figure className="space-y-2.5">
                <img
                  src="/images/hero-consultation.jpg"
                  width={1200}
                  height={900}
                  alt="Citizen calmly reviewing a printed notice with an advisor at a sunlit desk in India"
                  className="w-full aspect-[4/3] object-cover rounded-xl block"
                />
                <figcaption className="text-xs text-white/50">
                  Understand your situation privately before committing to legal fees.
                </figcaption>
              </figure>
            </div>
          </div>
        </section>

        {/* 2. HOW IT WORKS + PRODUCT WALKTHROUGH VIDEO */}
        <section
          id="how-it-works"
          aria-labelledby="how-it-works-heading"
          className="scroll-mt-20 py-16 sm:py-24 bg-[#F7F7F3] border-b border-stone-200"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-12">
            <div className="max-w-xl space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#3B5611]">
                How it works
              </div>
              <h2
                id="how-it-works-heading"
                className="text-2xl sm:text-4xl font-bold text-[#111512] tracking-tight font-['Bricolage_Grotesque','Space_Grotesk',sans-serif]"
              >
                Three steps at your own pace
              </h2>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
              {/* Numbered Editorial Sequence */}
              <ol className="lg:col-span-5 divide-y divide-stone-200 border-y border-stone-200">
                {[
                  {
                    num: '01',
                    title: 'Share a case',
                    desc: 'Describe your issue or upload PDF, DOCX, or TXT notices privately with personal IDs masked.',
                  },
                  {
                    num: '02',
                    title: 'Review the brief',
                    desc: 'Read an automated plain-language summary of relevant Indian statutes and notice timelines.',
                  },
                  {
                    num: '03',
                    title: 'Compare proposals',
                    desc: 'Review transparent fees, exclusions, and timelines before choosing whether to engage.',
                  },
                ].map((step, idx) => (
                  <li
                    key={step.num}
                    data-reveal=""
                    style={{ transitionDelay: `${idx * 90}ms` }}
                    className="nyaya-reveal py-5 flex items-start gap-4"
                  >
                    <span className="text-sm font-bold text-[#3B5611] pt-0.5 tabular-nums">
                      {step.num}
                    </span>
                    <div className="space-y-1">
                      <h3 className="text-base font-bold text-[#111512]">{step.title}</h3>
                      <p className="text-sm text-[#4A524C] leading-relaxed">{step.desc}</p>
                    </div>
                  </li>
                ))}
              </ol>

              {/* Real Product Walkthrough Video */}
              <div data-reveal="" className="nyaya-reveal lg:col-span-7 space-y-3">
                <div className="rounded-xl overflow-hidden bg-[#111512] border border-stone-300">
                  <video
                    ref={videoRef}
                    src="/media/nyaya-walkthrough.mp4"
                    poster="/media/walkthrough-poster.png"
                    width={1280}
                    height={720}
                    muted
                    playsInline
                    controls
                    preload="metadata"
                    onPlay={() => {
                      setIsVideoPlaying(true);
                      setHasVideoEnded(false);
                    }}
                    onPause={() => setIsVideoPlaying(false)}
                    onEnded={() => {
                      setIsVideoPlaying(false);
                      setHasVideoEnded(true);
                    }}
                    aria-label="Example product walkthrough showing case intake, plain-language brief, and proposal comparison"
                    className="w-full aspect-video block bg-[#111512]"
                  >
                    <track
                      kind="captions"
                      src="/media/nyaya-walkthrough.vtt"
                      srcLang="en"
                      label="English captions"
                      default
                    />
                  </video>

                  <div className="px-4 py-3 bg-[#171C18] border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs text-white/80">
                    <span>Example product walkthrough (silent, with captions)</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={togglePlayVideo}
                        className="px-3 py-1.5 rounded-lg bg-[#C5F154] text-[#111512] font-bold inline-flex items-center gap-1.5 hover:bg-[#d4f878] transition"
                      >
                        {isVideoPlaying ? (
                          <>
                            <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Pause</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                            <span>{hasVideoEnded ? 'Replay' : 'Play'}</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={replayVideo}
                        aria-label="Restart walkthrough video"
                        className="p-1.5 rounded-lg border border-white/20 text-white hover:bg-white/10 transition"
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowTranscript((v) => !v)}
                        aria-expanded={showTranscript}
                        className="px-2.5 py-1.5 rounded-lg border border-white/20 text-white hover:bg-white/10 inline-flex items-center gap-1.5 transition"
                      >
                        <Captions className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Transcript</span>
                      </button>
                    </div>
                  </div>
                </div>

                {showTranscript && (
                  <div className="p-4 rounded-xl bg-white border border-stone-200 text-xs text-[#434A45] space-y-1.5 leading-relaxed">
                    <div className="font-bold text-[#111512]">Walkthrough Transcript (Example Workflow)</div>
                    <p><strong>0:00 – 0:05:</strong> Share a dispute or upload a notice privately with personal identifiers masked.</p>
                    <p><strong>0:05 – 0:10:</strong> Read the educational plain-language brief outlining relevant statutes and timelines.</p>
                    <p><strong>0:10 – 0:15:</strong> Compare fixed-fee Advocate consultations and Student Research memos (capped at ₹999).</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* 3. SERVICES (Clean Typographic Distinction — No Extra Image Clutter) */}
        <section
          aria-labelledby="services-heading"
          className="bg-white py-16 sm:py-20 border-b border-stone-200"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-10">
            <div className="max-w-xl space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#3B5611]">
                Services
              </div>
              <h2
                id="services-heading"
                className="text-2xl sm:text-3xl font-bold text-[#111512] font-['Bricolage_Grotesque','Space_Grotesk',sans-serif]"
              >
                Clear separation between AI briefs, legal practice, and student research
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-0 md:divide-x md:divide-stone-200">
              <div className="md:pr-8 space-y-2.5">
                <FileText className="w-5 h-5 text-[#3B5611]" aria-hidden="true" />
                <h3 className="text-base font-bold text-[#111512]">Plain-language case understanding</h3>
                <p className="text-sm text-[#4A524C] leading-relaxed">
                  Automated summaries of notices and timelines for educational clarity—not formal legal advice.
                </p>
              </div>

              <div className="md:px-8 space-y-2.5">
                <Scale className="w-5 h-5 text-[#3B5611]" aria-hidden="true" />
                <h3 className="text-base font-bold text-[#111512]">Enrolled advocate services</h3>
                <p className="text-sm text-[#4A524C] leading-relaxed">
                  Consultations, notice replies, and legal representation offered transparently by Bar Council advocates.
                </p>
              </div>

              <div className="md:pl-8 space-y-2.5">
                <GraduationCap className="w-5 h-5 text-[#3B5611]" aria-hidden="true" />
                <h3 className="text-base font-bold text-[#111512]">Supervised student research</h3>
                <p className="text-sm text-[#4A524C] leading-relaxed">
                  Academic statute and precedent summaries capped at ₹999—strictly without legal advice or court appearance.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 4. ROLES */}
        <section
          id="roles"
          aria-labelledby="roles-heading"
          className="scroll-mt-20 py-16 sm:py-20 bg-[#F2F1EC] border-b border-stone-200"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-8">
            <div className="max-w-xl space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-[#3B5611]">
                Roles
              </div>
              <h2
                id="roles-heading"
                className="text-2xl sm:text-3xl font-bold text-[#111512] font-['Bricolage_Grotesque','Space_Grotesk',sans-serif]"
              >
                Select your role
              </h2>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              {/* Main Visitor Entry: Citizen Client */}
              <article className="lg:col-span-5 p-6 sm:p-8 rounded-xl bg-[#111512] text-white flex flex-col justify-between gap-6">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <User className="w-5 h-5 text-[#C5F154]" aria-hidden="true" />
                    <span className="text-xs text-white/65">Primary entry for citizens</span>
                  </div>
                  <h3 className="text-2xl font-bold font-['Bricolage_Grotesque','Space_Grotesk',sans-serif]">
                    Citizen Client
                  </h3>
                  <p className="text-sm text-white/80 leading-relaxed">
                    Read a plain-language brief privately, redact personal identifiers, and compare proposals before choosing counsel.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={() => onOpenAuth('register', 'CLIENT')}
                    className="px-5 py-2.5 rounded-lg bg-[#C5F154] text-[#111512] text-sm font-bold hover:bg-[#d4f878] transition inline-flex items-center gap-1.5"
                  >
                    <span>Explore role</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenAuth('login', 'CLIENT')}
                    className="text-xs text-white/80 hover:text-white underline underline-offset-4 transition"
                  >
                    Sign in
                  </button>
                </div>
              </article>

              {/* Bar Advocate & Law Student Intern */}
              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-5">
                <article className="p-6 rounded-xl bg-white border border-stone-200 flex flex-col justify-between gap-5">
                  <div className="space-y-2.5">
                    <Scale className="w-5 h-5 text-[#3B5611]" aria-hidden="true" />
                    <h3 className="text-lg font-bold text-[#111512]">Bar Advocate</h3>
                    <p className="text-sm text-[#4A524C] leading-relaxed">
                      Submit consultation and drafting proposals after Bar Council credential review.
                    </p>
                  </div>
                  <div className="flex items-center gap-4 pt-1">
                    <button
                      type="button"
                      onClick={() => onOpenAuth('login', 'ADVOCATE')}
                      className="px-4 py-2 rounded-lg bg-[#111512] text-white text-xs font-semibold hover:bg-[#232a25] transition"
                    >
                      Sign in
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenAuth('register', 'ADVOCATE')}
                      className="text-xs text-[#4A524C] hover:text-[#111512] underline underline-offset-4 transition"
                    >
                      Register Bar ID
                    </button>
                  </div>
                </article>

                <article className="p-6 rounded-xl bg-white border border-stone-200 flex flex-col justify-between gap-5">
                  <div className="space-y-2.5">
                    <GraduationCap className="w-5 h-5 text-[#3B5611]" aria-hidden="true" />
                    <h3 className="text-lg font-bold text-[#111512]">Law Student Intern</h3>
                    <p className="text-sm text-[#4A524C] leading-relaxed">
                      Prepare supervised academic research memos capped at ₹999—no legal advice.
                    </p>
                  </div>
                  <div className="flex items-center gap-4 pt-1">
                    <button
                      type="button"
                      onClick={() => onOpenAuth('login', 'STUDENT_INTERN')}
                      className="px-4 py-2 rounded-lg bg-[#111512] text-white text-xs font-semibold hover:bg-[#232a25] transition"
                    >
                      Sign in
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenAuth('register', 'STUDENT_INTERN')}
                      className="text-xs text-[#4A524C] hover:text-[#111512] underline underline-offset-4 transition"
                    >
                      Register Student ID
                    </button>
                  </div>
                </article>
              </div>
            </div>

            {/* Note on internal admin access without exposing public sign-up */}
            <p className="text-xs text-[#4A524C]">
              Internal platform administrators sign in at <a href="/admin" className="underline underline-offset-4 hover:text-[#111512]">/admin</a> using provisioned credentials; public admin registration is disabled.
            </p>
          </div>
        </section>

        {/* 5. TRUST AND LIMITS */}
        <section
          id="trust-limits"
          aria-labelledby="trust-limits-heading"
          className="scroll-mt-20 bg-white py-16 sm:py-20 border-b border-stone-200"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-[#3B5611]">
                  Trust &amp; Limits
                </div>
                <h2
                  id="trust-limits-heading"
                  className="text-2xl sm:text-3xl font-bold text-[#111512] mt-1 font-['Bricolage_Grotesque','Space_Grotesk',sans-serif]"
                >
                  Clear boundaries and disclosures
                </h2>
              </div>
              <div className="flex flex-wrap gap-5 text-xs font-semibold text-[#2A3E0A]">
                <button type="button" onClick={() => onOpenLegalInfo('disclaimer')} className="hover:underline underline-offset-4">
                  AI &amp; Legal Disclaimer
                </button>
                <button type="button" onClick={() => onOpenLegalInfo('privacy')} className="hover:underline underline-offset-4">
                  Privacy &amp; Data
                </button>
                <button type="button" onClick={() => onOpenLegalInfo('terms')} className="hover:underline underline-offset-4">
                  Role Boundaries
                </button>
                <button type="button" onClick={() => onOpenLegalInfo('escrow')} className="hover:underline underline-offset-4">
                  Demo Escrow Terms
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 pt-2">
              <div className="space-y-2 border-l-2 border-[#3B5611] pl-4">
                <h3 className="text-sm font-bold text-[#111512]">Privacy &amp; Role Safeguards</h3>
                <p className="text-sm text-[#4A524C] leading-relaxed">
                  Draft documents remain private until you review and publish. Open listings mask phone numbers, emails, and Aadhaar/PAN IDs, while Student Interns are blocked from exceeding ₹999 or offering legal representation.
                </p>
              </div>

              <div className="space-y-2 border-l-2 border-stone-300 pl-4">
                <h3 className="text-sm font-bold text-[#111512]">AI &amp; Prototype Boundaries</h3>
                <p className="text-sm text-[#4A524C] leading-relaxed">
                  AI briefs are educational information only—never legal advice or outcome guarantees. Escrow runs as a demo ledger without live payments, and consultation rooms provide local camera preview plus persistent room chat.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 6. CLOSING ACTION */}
        <section className="bg-[#111512] text-white py-16 sm:py-20">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 text-center space-y-5">
            <h2 className="text-3xl sm:text-4xl font-bold tracking-tight font-['Bricolage_Grotesque','Space_Grotesk',sans-serif]">
              Start with clarity before deciding.
            </h2>
            <p className="text-sm sm:text-base text-white/75 max-w-lg mx-auto">
              Create an account to review a plain-language brief privately and compare proposals on your terms.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-1">
              <button
                type="button"
                onClick={() => onOpenAuth('register', 'CLIENT')}
                className="w-full sm:w-auto px-7 py-3.5 rounded-lg bg-[#C5F154] text-[#111512] font-bold text-sm hover:bg-[#d4f878] transition inline-flex items-center justify-center gap-2"
              >
                <span>Create an account</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="text-sm font-medium text-white/85 hover:text-white underline underline-offset-4 transition py-2"
              >
                Login
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* FOOTER */}
      <footer className="bg-[#0B0D0C] text-white/75 border-t border-white/10 py-12 px-4 sm:px-6 text-sm">
        <div className="max-w-6xl mx-auto space-y-10">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
            <div className="md:col-span-5 space-y-3">
              <div className="flex items-center gap-2 text-white">
                <span className="w-7 h-7 rounded-lg bg-[#C5F154] text-[#111512] flex items-center justify-center">
                  <Scale className="w-4 h-4" aria-hidden="true" />
                </span>
                <span className="text-base font-bold font-['Bricolage_Grotesque','Space_Grotesk',sans-serif]">
                  NYAYA
                </span>
              </div>
              <p className="text-xs sm:text-sm text-white/65 leading-relaxed max-w-sm">
                Educational legal briefs and transparent proposal workflows for citizens and legal practitioners in India.
              </p>
              <button
                type="button"
                onClick={() => onOpenLegalInfo('contact')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-white hover:underline underline-offset-4 pt-1"
              >
                <span>Contact support</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="md:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-6 text-xs sm:text-sm">
              <div className="space-y-2.5">
                <h2 className="text-xs font-bold uppercase tracking-wider text-white">Navigate</h2>
                <ul className="space-y-2">
                  <li><button type="button" onClick={() => scrollToSection('top')} className="hover:text-white transition">Home</button></li>
                  <li><button type="button" onClick={() => scrollToSection('how-it-works')} className="hover:text-white transition">How it Works</button></li>
                  <li><button type="button" onClick={() => scrollToSection('roles')} className="hover:text-white transition">Roles</button></li>
                  <li><button type="button" onClick={() => scrollToSection('trust-limits')} className="hover:text-white transition">Trust &amp; Limits</button></li>
                </ul>
              </div>

              <div className="space-y-2.5">
                <h2 className="text-xs font-bold uppercase tracking-wider text-white">Legal &amp; Terms</h2>
                <ul className="space-y-2">
                  <li><button type="button" onClick={() => onOpenLegalInfo('disclaimer')} className="hover:text-white transition text-left">Legal Disclaimer</button></li>
                  <li><button type="button" onClick={() => onOpenLegalInfo('terms')} className="hover:text-white transition text-left">Role Boundaries</button></li>
                  <li><button type="button" onClick={() => onOpenLegalInfo('escrow')} className="hover:text-white transition text-left">Escrow Guidance</button></li>
                </ul>
              </div>

              <div className="space-y-2.5">
                <h2 className="text-xs font-bold uppercase tracking-wider text-white">Privacy &amp; Support</h2>
                <ul className="space-y-2">
                  <li><button type="button" onClick={() => onOpenLegalInfo('privacy')} className="hover:text-white transition text-left">Privacy &amp; Data</button></li>
                  <li><button type="button" onClick={() => onOpenLegalInfo('grievance')} className="hover:text-white transition text-left">Grievance Policy</button></li>
                  <li><button type="button" onClick={() => onOpenLegalInfo('contact')} className="hover:text-white transition text-left">Contact Desk</button></li>
                </ul>
              </div>
            </div>
          </div>

          <div className="pt-6 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-white/55">
            <span>&copy; 2026 NYAYA. Educational information only — not a substitute for qualified legal advice.</span>
            <span>Emergency Helplines (India): 112 &bull; Cyber 1930 &bull; NALSA 15100</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
