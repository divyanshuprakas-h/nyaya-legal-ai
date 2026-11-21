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
