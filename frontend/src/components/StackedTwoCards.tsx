import { useRef, useEffect, useState } from 'react';
import { Search, ShieldAlert, GitCommit, CheckCircle, ArrowRight } from 'lucide-react';

interface Props {
  onLaunch?: () => void;
}

export function StackedTwoCards({ onLaunch }: Props) {
  const sectionRef = useRef<HTMLElement>(null);
  const runwayRef = useRef<HTMLDivElement>(null);
  const card1Ref = useRef<HTMLDivElement>(null);
  const card2Ref = useRef<HTMLDivElement>(null);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [isMobileOrReduced, setIsMobileOrReduced] = useState(false);

  useEffect(() => {
    const checkMotion = () => {
      const isReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const isMobile = window.innerWidth <= 768;
      setIsMobileOrReduced(Boolean(isReduced || isMobile));
    };

    checkMotion();
    window.addEventListener('resize', checkMotion);

    const handleScroll = () => {
      const runway = runwayRef.current;
      if (!runway) return;
      const rect = runway.getBoundingClientRect();
      const stickyTop = 105;

      // The runway has 800px total height, frame has 480px height.
      // Scroll travel is exactly 320px.
      const scrollDistance = 320;
      const scrolled = stickyTop - rect.top;

      if (scrolled <= 0) {
        setScrollProgress(0);
      } else if (scrolled >= scrollDistance) {
        setScrollProgress(1);
      } else {
        setScrollProgress(scrolled / scrollDistance);
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();

    return () => {
      window.removeEventListener('resize', checkMotion);
      window.removeEventListener('scroll', handleScroll);
    };
  }, []);

  // ZenBrix Overlap Calculation:
  // Card 2 travels upward from 340px below Card 1 to overlap Card 1 at top: 58px.
  // Card 1 scales subtly to 0.96 and dims slightly to 0.88 brightness as Card 2 overlaps.
  const card2Offset = isMobileOrReduced ? 0 : Math.max(58, 340 - scrollProgress * (340 - 58));
  const card1Scale = isMobileOrReduced ? 1 : 1 - scrollProgress * 0.04;
  const card1Brightness = isMobileOrReduced ? 1 : 1 - scrollProgress * 0.12;
  const card1Opacity = isMobileOrReduced ? 1 : 1 - scrollProgress * 0.12;
  const isOverlapping = !isMobileOrReduced && scrollProgress > 0.15;

  return (
    <section className="stacked-cards-section scroll-section scroll-reveal" id="stacked-flow" ref={sectionRef}>
      <div className="stacked-cards-container">
        <div className="stacked-cards-header">
          <div className="section-overline reveal-overline">
            <span className="overline-dot" /> DUAL-PHASE RELIABILITY LIFECYCLE
          </div>
          <h2>
            <span className="reveal-text-line delay-1">
              <span>From <span className="highlight-text">Causal Detection</span> to <span className="highlight-cyan">Verified Fixes</span>.</span>
            </span>
          </h2>
          <p className="stacked-sub reveal-paragraph">
            GhostFlow maps causal graphs from client call to database column and produces verified, disposable repairs.
          </p>
        </div>

        {/* Dedicated ZenBrix Stacking Runway Container */}
        <div className="zenbrix-stack-runway" ref={runwayRef}>
          <div className="zenbrix-sticky-frame">
            {/* CARD 1: DETECT & UNDERSTAND */}
            <div
              className={`stacked-card card-one ${isOverlapping ? 'card-under' : ''}`}
              ref={card1Ref}
              style={{
                transform: `scale(${card1Scale})`,
                filter: `brightness(${card1Brightness})`,
                opacity: card1Opacity,
              }}
              data-testid="stacked-card-1"
            >
              <div className="stacked-card-badge">
                <Search size={14} /> PHASE 01: CAUSAL DETECTION
              </div>
              <h3>Find & Understand Problems</h3>
              <p>
                GhostFlow scans your frontend components, backend routers, and database migrations. It clusters hundreds of cascading symptoms into isolated root causes so you know exactly which file started the break.
              </p>

              <div className="card-metrics-row">
                <div className="metric-chip">
                  <span className="metric-label">Rules Evaluated</span>
                  <span className="metric-val">API001 – API012</span>
                </div>
                <div className="metric-chip">
                  <span className="metric-label">Database Models</span>
                  <span className="metric-val">DB001 – DB003</span>
                </div>
                <div className="metric-chip">
                  <span className="metric-label">Root Cause Graph</span>
                  <span className="metric-val green">100% Deterministic</span>
                </div>
              </div>

              <div className="card-diagnostic-preview">
                <div className="diag-header">
                  <ShieldAlert size={14} className="diag-icon red" />
                  <span className="diag-title">API001: Missing Backend Route Detected</span>
                  <span className="diag-badge high">HIGH SEVERITY</span>
                </div>
                <div className="diag-body">
                  <code>client/src/api/orders.ts:84 → POST /api/orders/checkout [UNRESOLVED]</code>
                </div>
              </div>
            </div>

            {/* CARD 2: REPAIR & VERIFY */}
            <div
              className="stacked-card card-two"
              ref={card2Ref}
              style={{
                transform: `translateY(${card2Offset}px)`,
              }}
              data-testid="stacked-card-2"
            >
              <div className="stacked-card-badge cyan">
                <GitCommit size={14} /> PHASE 02: INVARIANT-SAFE REPAIR STUDIO
              </div>
              <h3>Repair & Verify Safely</h3>
              <p>
                Never apply black-box changes. GhostFlow builds deterministic source patches strictly governed by safety invariants. Review the unified git diff, run dry-run verification tests before approving, and rollback with one click anytime.
              </p>

              <div className="card-metrics-row">
                <div className="metric-chip">
                  <span className="metric-label">Autofix Safety</span>
                  <span className="metric-val cyan">SAFE_AUTOFIX_RULES</span>
                </div>
                <div className="metric-chip">
                  <span className="metric-label">Verification</span>
                  <span className="metric-val green">Pre-Apply Testing</span>
                </div>
                <div className="metric-chip">
                  <span className="metric-label">Rollback</span>
                  <span className="metric-val">Instant 1-Click</span>
                </div>
              </div>

              <div className="card-diagnostic-preview repair">
                <div className="diag-header">
                  <CheckCircle size={14} className="diag-icon green" />
                  <span className="diag-title">Verified Invariant Patch: router.post("/checkout")</span>
                  <span className="diag-badge verified">VERIFIED DRY-RUN</span>
                </div>
                <div className="diag-body diff">
                  <span className="diff-line plus">+ @router.post("/checkout", response_model=OrderResponse)</span>
                  <span className="diff-line plus">+ async def checkout(req: CheckoutRequest): return process(req)</span>
                </div>
              </div>

              {onLaunch && (
                <div className="stacked-card-action">
                  <button className="primary-cta small" onClick={onLaunch}>
                    Try Safe Repair Studio <ArrowRight size={14} />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
