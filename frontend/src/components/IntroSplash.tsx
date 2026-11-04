import { useState, useEffect } from 'react';

const BRAND_LETTERS = ['g', 'h', 'o', 's', 't', 'f', 'l', 'o', 'w'];

interface IntroSplashProps {
  onComplete?: () => void;
}

export function IntroSplash({ onComplete }: IntroSplashProps) {
  const [visible, setVisible] = useState(() => {
    if (typeof window === 'undefined') return false;
    const hash = window.location.hash;
    const search = window.location.search;
    if (
      hash === '#workspace' ||
      search.includes('workspace=true') ||
      search.includes('code=') ||
      search.includes('nosplash')
    ) {
      return false;
    }
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return false;
    }
    return true;
  });
  const [leaving, setLeaving] = useState(false);

  // Allow replaying the intro via custom event
  useEffect(() => {
    const handleReplay = () => {
      setLeaving(false);
      setVisible(true);
    };
    window.addEventListener('replay-intro', handleReplay);
    return () => window.removeEventListener('replay-intro', handleReplay);
  }, []);

  useEffect(() => {
    if (!visible) return;
    const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const leaveTimer = window.setTimeout(() => setLeaving(true), reducedMotion ? 80 : 3200);
    const hideTimer = window.setTimeout(() => {
      setVisible(false);
      onComplete?.();
      window.dispatchEvent(new CustomEvent('intro-complete'));
    }, reducedMotion ? 160 : 3800);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        setLeaving(true);
        window.setTimeout(() => {
          setVisible(false);
          onComplete?.();
          window.dispatchEvent(new CustomEvent('intro-complete'));
        }, 300);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearTimeout(leaveTimer);
      window.clearTimeout(hideTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [visible, onComplete]);

  if (!visible) return null;

  return (
    <div
      className={`intro-splash${leaving ? ' intro-splash-leave' : ''}`}
      role="status"
      aria-label="Loading GhostFlow"
      onClick={() => {
        setLeaving(true);
        window.setTimeout(() => {
          setVisible(false);
          onComplete?.();
          window.dispatchEvent(new CustomEvent('intro-complete'));
        }, 300);
      }}
      title="Click or press Space to skip"
    >
      <div className="intro-ambient intro-ambient-one" />
      <div className="intro-ambient intro-ambient-two" />
      <div className="intro-sequence">
        {/* FIRST: G LOGO ARRIVES */}
        <div className="intro-glyph" aria-hidden="true">
          <svg viewBox="0 0 100 100" role="presentation">
            <defs>
              <linearGradient id="ghostflowG" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#e0ffb2" />
                <stop offset="100%" stopColor="#a4e65b" />
              </linearGradient>
            </defs>
            <path
              className="intro-g-stroke"
              d="M72 28 A31 31 0 1 0 81 51 L53 51"
              fill="none"
              stroke="url(#ghostflowG)"
              strokeWidth="10"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle className="intro-g-node" cx="81" cy="51" r="5" fill="#dfffaa" />
          </svg>
          <span className="intro-g-glow" />
        </div>

        {/* SECOND: GHOSTFLOW WORDMARK LETTERS ARRIVE */}
        <div className="intro-wordline" aria-label="ghostflow.">
          {BRAND_LETTERS.map((letter, index) => (
            <span
              key={`${letter}-${index}`}
              className={`intro-letter ${index === 0 ? 'intro-g-letter' : ''}`}
              style={{ animationDelay: `${0.90 + index * 0.08}s` }}
            >
              {letter}
            </span>
          ))}
          <span
            className="intro-word-dot"
            style={{ animationDelay: `${0.90 + BRAND_LETTERS.length * 0.08}s` }}
            aria-hidden="true"
          >
            .
          </span>
        </div>

        {/* TAGLINE & PROGRESS BAR */}
        <div className="intro-tagline">
          SEE WHAT CONNECTS. <span>FIND WHAT BREAKS.</span>
        </div>
        <div className="intro-underbar">
          <span />
        </div>
      </div>
      <div className="intro-corner-label">
        <span className="intro-live-dot" /> LOCAL-FIRST DEVELOPER INTELLIGENCE
      </div>
      <div className="intro-skip-hint">Click or press Space to skip</div>
    </div>
  );
}
