import { useState, useEffect } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Code2,
  Database,
  Eye,
  GitBranch,
  GitPullRequest,
  LockKeyhole,
  Menu,
  Network,
  ScanSearch,
  Search,
  ShieldCheck,
  Sparkles,
  Workflow,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { UserMenu } from './components/auth/UserMenu';
import { HeroArchitecture3D } from './components/HeroArchitecture3D';
import { ArchitectureEngine3D } from './components/ArchitectureEngine3D';
import { InspectionNode3D } from './components/InspectionNode3D';
import { SecurityShield3D } from './components/SecurityShield3D';
import { StackedTwoCards } from './components/StackedTwoCards';

type Props = { onLaunch: () => void };

// Preview tabs for the hero code evidence window
const previewTabs = [
  {
    id: 'routes',
    label: 'Missing routes',
    icon: Workflow,
    title: 'Missing Backend Route Detected',
    detail: 'Frontend calls POST /api/orders/checkout, but no backend router declaration matches.',
    code: '// apps/storefront/src/checkout.ts:32\nconst res = await fetch("/api/orders/checkout", {\n  method: "POST",\n  headers: { "Content-Type": "application/json" },\n  body: JSON.stringify(orderData)\n});',
    file: 'frontend/src/checkout.ts:32',
    severity: 'HIGH',
    color: 'red',
  },
  {
    id: 'contracts',
    label: 'Contract drift',
    icon: GitPullRequest,
    title: 'Frontend/Backend Parameter Type Mismatch',
    detail: 'UI component sends userId as string, but FastAPI Pydantic schema expects int.',
    code: '// frontend/src/api.ts:18\nexport interface UserRequest {\n  userId: string; // <-- Expected int by backend schema\n}',
    file: 'frontend/src/api.ts:18',
    severity: 'HIGH',
    color: 'red',
  },
  {
    id: 'evidence',
    label: 'Source evidence',
    icon: ScanSearch,
    title: 'Trace Mismatch Directly to Source',
    detail: 'Review frontend call and backend route decorator side by side.',
    code: '# backend/routers/orders.py:45\n@router.post("/process", response_model=OrderResult)\nasync def checkout(order: OrderInput):\n    return await execute_order(order)',
    file: 'backend/routers/orders.py:45',
    severity: 'EVIDENCE',
    color: 'lime',
  },
];

// 4 Problem Scenarios (Section 2)
const problemScenarios = [
  {
    id: 'missing-route',
    title: 'Missing Backend Route',
    subtitle: 'Frontend calls an endpoint that does not exist',
    desc: 'A React component makes network calls to a URL that was renamed, moved, or never defined in the backend.',
    example: 'fetch("/api/orders/checkout") ➔ 404 Not Found (Missing Route)',
    icon: AlertTriangle,
    badge: 'Broken Endpoint',
    color: 'red',
  },
  {
    id: 'contract-mismatch',
    title: 'Data & Schema Mismatch',
    subtitle: 'Frontend and backend expect different data structures',
    desc: 'The client sends a payload or query parameter that violates FastAPI Pydantic schema validation.',
    example: 'Client sends { user_id: "123" } ➔ Backend expects { userId: int }',
    icon: GitPullRequest,
    badge: 'Contract Drift',
    color: 'cyan',
  },
  {
    id: 'db-drift',
    title: 'Database Schema Drift',
    subtitle: 'Database models and migrations do not match tables',
    desc: 'SQLAlchemy models have updated column types or relationships, but the Alembic migration script is missing.',
    example: 'Model Order.status exists, but PostgreSQL table column is missing',
    icon: Database,
    badge: 'DB Drift',
    color: 'violet',
  },
  {
    id: 'symptom-noise',
    title: 'Cascading Symptom Noise',
    subtitle: 'One root defect causes dozens of confusing error alerts',
    desc: 'A single unhandled endpoint cascades into retry loops, UI timeout spinners, and 20+ false alarm logs.',
    example: '1 Root Cause ➔ 18 downstream service failure logs',
    icon: Network,
    badge: 'Symptom Noise',
    color: 'lime',
  },
];

// 4 Core Capability Groups (Section 3)
const capabilityGroups = [
  {
    num: '01',
    group: 'Scan',
    title: 'Understand the Codebase',
    tagline: 'Deep AST extraction without code leaving your computer',
    desc: 'GhostFlow parses TypeScript, React JSX, and FastAPI Python code at the AST syntax level to understand exactly how every function, route, and component connects.',
    icon: Code2,
    badge: 'Local-First AST Engine',
    details: [
      'React & TypeScript caller analysis (fetch, Axios, custom API clients)',
      'FastAPI router trees, Pydantic schemas & dependencies',
      'Zero source code upload to external clouds or third-party AI',
    ],
  },
  {
    num: '02',
    group: 'Detect',
    title: 'Find Integration Problems',
    tagline: 'Spot contract drift and schema inconsistencies early',
    desc: 'Before code is deployed, GhostFlow cross-references frontend expectations against backend contracts and database schemas to catch silent breakages.',
    icon: Search,
    badge: 'Contract Drift Detection',
    details: [
      'API001 – API012 deterministic contract & parameter mismatch rules',
      'DB001 – DB003 SQLAlchemy model vs Alembic migration drift',
      'Automated pull request analysis with targeted test recommendations',
    ],
  },
  {
    num: '03',
    group: 'Explain',
    title: 'Trace the Root Cause',
    tagline: 'Cut through error noise to find the single true origin',
    desc: 'Instead of presenting hundreds of disconnected warnings, GhostFlow builds a causal graph that groups symptoms together and pinpoints the exact file that caused them.',
    icon: Network,
    badge: 'Deterministic Causal Graph',
    details: [
      'Cross-layer causal traversal connecting UI calls to DB columns',
      'Cascading symptom suppression to eliminate alert fatigue',
      'Interactive 2D ReactFlow and 3D Three.js visual dependency maps',
    ],
  },
  {
    num: '04',
    group: 'Repair & Verify',
    title: 'Review Safe Fixes & Verify',
    tagline: 'Human-in-the-loop patches with mathematical verification',
    desc: 'Review clean unified git diffs before anything is applied. GhostFlow dry-runs tests in an isolated sandbox to verify the problem is solved without any regressions.',
    icon: Wrench,
    badge: 'Invariant-Safe Repair Studio',
    details: [
      'Safe autofix engine restricted to deterministic rules (API002–API004)',
      'Pre-apply isolated dry-run verification guarantees 0 regressions',
      '1-click atomic rollback snapshot stored in local SQLite history',
    ],
  },
];

// Interactive walkthrough scenario (Section 5)
const walkthroughSteps = [
  {
    step: 1,
    id: 'detect',
    label: 'Detection',
    title: 'Unmapped Endpoint Detection',
    subtitle: 'Rule API001 · HTTP 404 Integration Risk',
    description:
      'GhostFlow statically traces all client network requests and compares them against FastAPI endpoint decorators. A checkout button invokes POST /api/v1/orders/checkout, which has no matching backend router declaration.',
    badge: 'API001 DETECTED',
    badgeType: 'danger',
    code: '// apps/storefront/src/checkout.ts:32\nconst res = await fetch("/api/v1/orders/checkout", {\n  method: "POST",\n  headers: { "Content-Type": "application/json" },\n  body: JSON.stringify(payload)\n});',
    codeFile: 'apps/storefront/src/checkout.ts:32',
    insight: 'Runtime Impact: Browser callers receive immediate HTTP 404 (Not Found). The checkout UI hangs or fails silently.',
  },
  {
    step: 2,
    id: 'evidence',
    label: 'Source Evidence',
    title: 'Cross-Layer Source Pinpointing',
    subtitle: 'Side-by-side frontend caller and backend router AST',
    description:
      'GhostFlow attaches exact file paths and source lines from both sides of the application layer. No guessing or inspecting distributed logs needed.',
    badge: 'CROSS-LAYER AST',
    badgeType: 'info',
    code: '# services/orders_service/main.py:45\n# Backend route was refactored under the checkout prefix:\n@router.post("/api/v1/checkout/process", response_model=OrderResult)\nasync def process_checkout(order: OrderInput):\n    return await execute_checkout(order)',
    codeFile: 'services/orders_service/main.py:45',
    insight: 'Evidence Attached: Frontend targets /api/v1/orders/checkout while backend router registers /api/v1/checkout/process.',
  },
  {
    step: 3,
    id: 'rootcause',
    label: 'Root Cause',
    title: 'Deterministic Causal Grouping',
    subtitle: 'Candidate #1 · Confirmed Origin (100% confidence)',
    description:
      'Rather than presenting 5 disconnected warnings across services, GhostFlow groups cascading symptoms into a single root cause: Route Path Renamed during v2 checkout refactor.',
    badge: 'ROOT CAUSE #1',
    badgeType: 'warning',
    code: 'Root Cause: Route Path Renamed in Orders Service\nOrigin: services/orders_service/main.py:45\nCascading Symptoms: 3 suppressed (frontend 404, mock test failure, types out of sync)\nConfidence: 1.0 (Deterministic path matching)',
    codeFile: 'GhostFlow Causal Graph Matrix',
    insight: 'Causal Intelligence: Fixing this single root origin automatically resolves 3 downstream failure symptoms.',
  },
  {
    step: 4,
    id: 'repair',
    label: 'Proposed Repair',
    title: 'Deterministic Unified Diff Preview',
    subtitle: 'Human-in-the-Loop Safe Repair Assistant',
    description:
      'GhostFlow generates a unified git diff patch to align the frontend call with the active backend route. The patch is staged in dry-run mode and requires developer approval before application.',
    badge: 'DETERMINISTIC PATCH',
    badgeType: 'success',
    code: '--- a/apps/storefront/src/checkout.ts\n+++ b/apps/storefront/src/checkout.ts\n@@ -32,3 +32,3 @@\n-const res = await fetch("/api/v1/orders/checkout", {\n+const res = await fetch("/api/v1/checkout/process", {\n   method: "POST",',
    codeFile: 'unified diff format (git compatible)',
    insight: 'Safe Autofix: Only whitelisted deterministic rules (API002, API003, API004) can be automatically applied.',
  },
  {
    step: 5,
    id: 'approval',
    label: 'Developer Approval',
    title: 'Explicit Developer Sign-Off Gate',
    subtitle: 'Atomic Transaction · One-Click Rollback Snapshot',
    description:
      'Zero autonomous code writes. The developer inspects the full context, verifies the safety boundary, and explicitly authorizes the change with an atomic backup snapshot created first.',
    badge: 'HUMAN APPROVAL GATE',
    badgeType: 'warning',
    code: '// GhostFlow Audit Trail\nAuthorization: Developer Confirmed\nAction: Apply Patch (API001 route alignment)\nSnapshot ID: snapshot_20261103_checkout_v2.db\nRollback Status: Ready (0ms latency)',
    codeFile: 'Developer Authorization Ledger',
    insight: 'Security Invariant: Code is never mutated without human authorization. Instant rollback is guaranteed.',
  },
  {
    step: 6,
    id: 'verify',
    label: 'Independent Verification',
    title: 'Post-Repair Regression Verification',
    subtitle: 'Zero Regressions · Isolated Dry-Run Re-Scan',
    description:
      'GhostFlow executes an isolated re-scan against the patched AST. The targeted defect is confirmed resolved, all contract tests pass, and zero secondary regressions were introduced.',
    badge: 'VERIFIED RESOLUTION',
    badgeType: 'verified',
    code: '✓ Independent Verification Engine\n✓ Rule API001: Resolved (Endpoint /api/v1/checkout/process matched)\n✓ Secondary Regressions: 0 detected\n✓ Atomic Transaction Log: Created with 1-click rollback snapshot',
    codeFile: 'VerificationEngine Output',
    insight: 'Reliability Guarantee: If anything unexpected occurs, a 1-click rollback instantly restores the pre-patch state.',
  },
];

// FAQ list (Section 8)
const faqItems = [
  {
    q: 'What is GhostFlow in simple terms?',
    a: 'GhostFlow is a software reliability tool that checks whether your frontend and backend talk to each other correctly. It scans your code locally, finds broken links (like missing API routes or mismatched data fields), explains what caused them, and helps you review and verify safe fixes.',
  },
  {
    q: 'Which frameworks and languages are supported?',
    a: 'GhostFlow currently analyzes React and TypeScript frontends (fetch, Axios, and custom API clients) paired with Python and FastAPI backends (Pydantic schemas, router decorators, and SQLAlchemy/Alembic database models), including monorepos.',
  },
  {
    q: 'Can I scan my project completely offline?',
    a: 'Yes. GhostFlow is 100% local-first by design. The scanner reads your local files and runs all AST analysis directly on your machine. Your source code is never uploaded to the cloud or third-party AI services.',
  },
  {
    q: 'Does GhostFlow modify my code automatically?',
    a: 'No. GhostFlow strictly follows an explicit human-in-the-loop safety principle. When a deterministic repair is available, GhostFlow prepares a unified git diff for you to review. No changes are applied without your explicit approval.',
  },
  {
    q: 'How does GhostFlow trace root causes?',
    a: 'GhostFlow builds a cross-layer dependency graph connecting frontend callers, backend route handlers, schemas, and database columns. Deterministic causal algorithms trace cascading symptoms back to their shared origin, suppressing symptom noise.',
  },
  {
    q: 'What happens during independent verification?',
    a: 'After an approved repair is applied, GhostFlow runs an isolated dry-run re-scan against the patched code to verify that the bug is resolved and that zero new regressions were created.',
  },
  {
    q: 'Can I undo a repair if I change my mind?',
    a: 'Yes. Every repair automatically records an atomic rollback snapshot in your local SQLite database. You can roll back any applied patch instantly with one click.',
  },
  {
    q: 'Do I need to connect GitHub to use GhostFlow?',
    a: 'No. Local scanning works completely offline without GitHub. Connecting GitHub is optional for scanning public repositories or adding automated checks to Pull Request workflows.',
  },
];

function Brand() {
  return (
    <a className="landing-brand" href="#top" aria-label="GhostFlow home">
      <span className="landing-brand-mark">
        <GitBranch size={19} />
      </span>
      <span>
        ghostflow<span className="brand-dot">.</span>
      </span>
    </a>
  );
}

export default function LandingPage({ onLaunch }: Props) {
  const [activeTab, setActiveTab] = useState('routes');
  const [activeWalkthrough, setActiveWalkthrough] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [faqOpen, setFaqOpen] = useState<number | null>(0);
  const [heroView, setHeroView] = useState<'3d' | 'code'>('3d');
  const [expandedPillar, setExpandedPillar] = useState<number | null>(null);

  // Comprehensive bidirectional IntersectionObserver for scroll animations
  useEffect(() => {
    if (typeof window === 'undefined' || !('IntersectionObserver' in window)) return;
    const isReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (isReduced) {
      document.querySelectorAll('.scroll-section, .scroll-reveal, .reveal-card, .problem-scenario-card, .capability-pillar-card, .security-pillar, .faq-item, .stagger-group').forEach((el) => {
        el.classList.add('in-view', 'revealed');
      });
      return;
    }

    const triggerHero = () => {
      const heroEl = document.querySelector('.landing-hero');
      if (heroEl) {
        heroEl.classList.add('in-view', 'revealed');
      }
    };

    // If intro splash is currently mounted in DOM, wait for its completion signal
    const splashEl = document.querySelector('.intro-splash');
    let heroTimer: ReturnType<typeof setTimeout> | null = null;
    let onIntroComplete: (() => void) | null = null;

    if (splashEl) {
      onIntroComplete = () => {
        setTimeout(triggerHero, 120);
      };
      window.addEventListener('intro-complete', onIntroComplete, { once: true });
      // Safety fallback in case intro was dismissed or skipped
      heroTimer = setTimeout(triggerHero, 4000);
    } else {
      heroTimer = setTimeout(triggerHero, 150);
    }

    // Reset hero when replaying intro
    const onReplayIntro = () => {
      const heroEl = document.querySelector('.landing-hero');
      if (heroEl) {
        heroEl.classList.remove('in-view', 'revealed');
      }
      const handleReplayDone = () => {
        setTimeout(triggerHero, 120);
      };
      window.addEventListener('intro-complete', handleReplayDone, { once: true });
    };
    window.addEventListener('replay-intro', onReplayIntro);

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('in-view', 'revealed');
          } else {
            // Re-trigger animation every time when scrolling away and back
            entry.target.classList.remove('in-view', 'revealed');
          }
        });
      },
      { threshold: 0.1, rootMargin: '0px 0px -20px 0px' }
    );

    const targets = document.querySelectorAll(
      '.scroll-section, .scroll-reveal, .reveal-card, .stagger-group, .problem-scenario-card, .capability-pillar-card, .security-pillar, .faq-item, .walkthrough-stage-card, .security-banner-layout, .cta-box, .section-heading-row, .problem-flow-visual, .capabilities-spotlight-row'
    );
    targets.forEach((target) => observer.observe(target));

    return () => {
      if (heroTimer) clearTimeout(heroTimer);
      if (onIntroComplete) window.removeEventListener('intro-complete', onIntroComplete);
      window.removeEventListener('replay-intro', onReplayIntro);
      observer.disconnect();
    };
  }, []);

  const preview = previewTabs.find((t) => t.id === activeTab) ?? previewTabs[0];
  const currentWalkthrough = walkthroughSteps[activeWalkthrough];

  return (
    <div className="landing" id="top">
      {/* Sticky Navigation Header */}
      <header className="landing-nav">
        <Brand />
        <nav className={menuOpen ? 'landing-links open' : 'landing-links'} aria-label="Main navigation">
          <a href="#problem" onClick={() => setMenuOpen(false)}>The Problem</a>
          <a href="#features" onClick={() => setMenuOpen(false)}>Capabilities</a>
          <a href="#workflow" onClick={() => setMenuOpen(false)}>How it works</a>
          <a href="#walkthrough" onClick={() => setMenuOpen(false)}>Walkthrough</a>
          <a href="#architecture" onClick={() => setMenuOpen(false)}>Architecture</a>
          <a href="#privacy" onClick={() => setMenuOpen(false)}>Security</a>
          <a href="#faq" onClick={() => setMenuOpen(false)}>FAQ</a>
        </nav>
        <div className="nav-actions">
          <UserMenu />
          <button
            type="button"
            className="replay-intro-btn"
            onClick={() => window.dispatchEvent(new CustomEvent('replay-intro'))}
            title="Replay Intro Animation"
          >
            <Sparkles size={13} />
            <span>Replay Intro</span>
          </button>
          <button className="nav-cta" onClick={onLaunch}>
            Explore GhostFlow <ArrowRight size={15} />
          </button>
        </div>
        <button
          className="mobile-menu"
          onClick={() => setMenuOpen((v) => !v)}
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
        >
          {menuOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
      </header>

      <main>
        {/* SECTION 1: HERO */}
        <section className="landing-hero scroll-section">
          <div className="hero-grid-lines" aria-hidden="true" />
          <div className="hero-glow" aria-hidden="true" />
          
          <div className="hero-layout-grid">
            <div className="hero-content">
              <div className="announcement reveal-overline">
                <span className="announcement-pulse" />
                <span>IMMERSIVE 3D DEVELOPER INTELLIGENCE</span>
                <span className="announcement-arrow">↗</span>
              </div>
              <h1>
                <span className="reveal-text-line delay-1">
                  <span>Understand Your Codebase.</span>
                </span>
                <span className="reveal-text-line delay-2">
                  <span className="highlight-text">Fix With Confidence.</span>
                </span>
              </h1>
              <p className="hero-subtitle reveal-paragraph">
                GhostFlow scans your frontend and backend, finds hidden integration problems, explains their causes and helps you verify safe fixes.
              </p>
              <div className="hero-actions reveal-paragraph">
                <button className="primary-cta" onClick={onLaunch}>
                  Explore GhostFlow <ArrowUpRight size={15} />
                </button>
                <a className="secondary-cta" href="#workflow">
                  See How It Works <ArrowDown size={14} />
                </a>
              </div>
              <div className="hero-trust reveal-paragraph">
                <span>
                  <ShieldCheck size={13} /> Local-first by design
                </span>
                <i />
                <span>
                  <Code2 size={13} /> React + FastAPI AST
                </span>
                <i />
                <span>
                  <Zap size={13} /> Evidence, not guesswork
                </span>
              </div>

              {/* Hero View Switcher: Interactive 3D Architecture vs Code Evidence */}
              <div className="hero-view-switcher reveal-overline">
                <button
                  type="button"
                  className={`hero-switcher-btn ${heroView === '3d' ? 'active' : ''}`}
                  onClick={() => setHeroView('3d')}
                >
                  <Sparkles size={13} /> 3D Architecture Topology
                </button>
                <button
                  type="button"
                  className={`hero-switcher-btn ${heroView === 'code' ? 'active' : ''}`}
                  onClick={() => setHeroView('code')}
                >
                  <Code2 size={13} /> Code Evidence Window
                </button>
              </div>
            </div>

            <div className="hero-stage">
              {heroView === '3d' ? (
                <HeroArchitecture3D />
              ) : (
                <div className="hero-product-wrap reveal-card">
                  <div className="product-window">
                    <div className="window-top">
                      <div className="window-dots">
                        <i />
                        <i />
                        <i />
                      </div>
                      <div className="window-tabs">
                        {previewTabs.map((t) => (
                          <button
                            key={t.id}
                            className={`window-tab ${activeTab === t.id ? 'active' : ''}`}
                            onClick={() => setActiveTab(t.id)}
                          >
                            <t.icon size={12} /> {t.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="window-body">
                      <div className="preview-header">
                        <div className="preview-title-row">
                          <span className={`preview-badge ${preview.color}`}>{preview.severity}</span>
                          <h4>{preview.title}</h4>
                        </div>
                        <p>{preview.detail}</p>
                      </div>
                      <div className="preview-code-block">
                        <div className="code-header">
                          <span className="file-name">{preview.file}</span>
                          <span className="code-tag">AST MATCH</span>
                        </div>
                        <pre>
                          <code>{preview.code}</code>
                        </pre>
                      </div>
                      <div className="preview-action-row">
                        <span className="action-hint">Deterministic root-cause traced in 12ms</span>
                        <button className="preview-cta" onClick={onLaunch}>
                          Inspect in workspace <ArrowRight size={13} />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* SECTION 2: THE PROBLEM */}
        <section className="problem-section scroll-section scroll-reveal" id="problem">
          <div className="section-block">
            <div className="section-overline reveal-overline">
              <span>01 / THE PROBLEM</span>
              <span>COMMON INTEGRATION BREAKAGES</span>
            </div>
            <div className="section-heading-row">
              <h2>
                <span className="reveal-text-line delay-1">
                  <span>Where Software Silently Breaks.</span>
                </span>
                <span className="reveal-text-line delay-2">
                  <span className="highlight-text">Between Frontend, API & Database.</span>
                </span>
              </h2>
              <p className="reveal-paragraph">
                Ordinary error logs only show where code crashed. Integration risks hide in the seams between client callers, backend routes, and database tables.
              </p>
            </div>

            {/* 4 Crisp 3D Problem Cards */}
            <div className="problem-scenarios-grid stagger-group">
              {problemScenarios.map((item) => {
                const Icon = item.icon;
                return (
                  <article key={item.id} className="problem-scenario-card reveal-card">
                    <div className="scenario-top">
                      <div className={`scenario-icon-wrap ${item.color}`}>
                        <Icon size={18} />
                      </div>
                      <span className={`scenario-badge ${item.color}`}>{item.badge}</span>
                    </div>
                    <h3>{item.title}</h3>
                    <p className="scenario-subtitle">{item.subtitle}</p>
                    <p className="scenario-desc">{item.desc}</p>
                    <div className="scenario-example-box">
                      <code>{item.example}</code>
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Flow Visual */}
            <div className="problem-flow-visual reveal-card">
              <div className="flow-step">
                <Code2 size={16} />
                <span>React Client</span>
              </div>
              <div className="flow-arrow">→</div>
              <div className="flow-drift-pill">
                <AlertTriangle size={15} />
                <span>Contract Drift Detected</span>
              </div>
              <div className="flow-arrow">→</div>
              <div className="flow-step">
                <Workflow size={16} />
                <span>FastAPI Router</span>
              </div>
              <div className="flow-arrow">→</div>
              <div className="flow-step">
                <Database size={16} />
                <span>Database Tables</span>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 3: WHAT GHOSTFLOW DOES (4 CLEAR GROUPS) */}
        <section className="section-block capabilities-section scroll-section scroll-reveal" id="features">
          <div className="section-overline reveal-overline">
            <span>02 / WHAT GHOSTFLOW DOES</span>
            <span>FOUR CORE CAPABILITY PILLARS</span>
          </div>
          <div className="section-heading-row">
            <h2>
              <span className="reveal-text-line delay-1">
                <span>Everything You Need for Reliability.</span>
              </span>
              <span className="reveal-text-line delay-2">
                <span className="highlight-text">Structured in 4 Simple Stages.</span>
              </span>
            </h2>
            <p className="reveal-paragraph">
              From scanning your AST locally to generating verified git diffs, GhostFlow organizes software intelligence into an intuitive workflow.
            </p>
          </div>

          {/* 3D Visual Spotlight */}
          <div className="capabilities-spotlight-row reveal-card">
            <div className="spotlight-visual">
              <InspectionNode3D />
            </div>
            <div className="spotlight-text">
              <span className="spotlight-tag">CROSS-SERVICE STATIC TRACING</span>
              <h3>Continuous Multi-Service Contract Inspection</h3>
              <p>
                GhostFlow links frontend HTTP request signatures with backend FastAPI routes, schemas, and database migrations into one dynamic contract verification plane.
              </p>
              <div className="spotlight-chips">
                <span className="chip">React AST</span>
                <span className="chip">FastAPI Routers</span>
                <span className="chip">Alembic Drift</span>
                <span className="chip">OpenAPI Sync</span>
              </div>
            </div>
          </div>

          {/* 4 Beginner-Friendly Capability Pillar Cards */}
          <div className="capability-pillars-grid stagger-group">
            {capabilityGroups.map((pillar, idx) => {
              const Icon = pillar.icon;
              const isExpanded = expandedPillar === idx;
              return (
                <article key={pillar.num} className="capability-pillar-card reveal-card">
                  <div className="pillar-header">
                    <span className="pillar-number">{pillar.num} / {pillar.group.toUpperCase()}</span>
                    <span className="pillar-badge">{pillar.badge}</span>
                  </div>
                  <div className="pillar-icon-box">
                    <Icon size={22} />
                  </div>
                  <h3>{pillar.title}</h3>
                  <div className="pillar-tagline">{pillar.tagline}</div>
                  <p className="pillar-desc">{pillar.desc}</p>

                  <div className="pillar-details-section">
                    <button
                      type="button"
                      className="pillar-toggle-btn"
                      onClick={() => setExpandedPillar(isExpanded ? null : idx)}
                    >
                      <span>{isExpanded ? 'Hide technical details' : 'View technical details'}</span>
                      {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    </button>

                    {isExpanded && (
                      <ul className="pillar-details-list">
                        {pillar.details.map((item, dIdx) => (
                          <li key={dIdx}>
                            <span className="dot" /> {item}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* SECTION 4: DUAL-PHASE STACKED CARDS SCROLL INTERACTION */}
        <div id="workflow">
          <StackedTwoCards onLaunch={onLaunch} />
        </div>

        {/* SECTION 5: PRODUCT WALKTHROUGH */}
        <section className="section-block walkthrough-section scroll-section scroll-reveal" id="walkthrough">
          <div className="section-overline reveal-overline">
            <span>03 / INTERACTIVE WALKTHROUGH</span>
            <span>REAL-WORLD END-TO-END DEMO</span>
          </div>
          <div className="section-heading-row">
            <h2>
              <span className="reveal-text-line delay-1">
                <span>See GhostFlow in Action.</span>
              </span>
              <span className="reveal-text-line delay-2">
                <span className="highlight-text">Detect. Explain. Repair. Verify.</span>
              </span>
            </h2>
            <p className="reveal-paragraph">
              Follow a real example: A checkout button calls an unmapped endpoint, GhostFlow pinpoints the source, prepares a safe git diff, waits for approval, and verifies resolution.
            </p>
          </div>

          <div className="walkthrough-container">
            {/* Step navigation tabs */}
            <div className="walkthrough-nav-bar" role="tablist">
              {walkthroughSteps.map((step, idx) => (
                <button
                  key={step.id}
                  role="tab"
                  aria-selected={activeWalkthrough === idx}
                  className={`walkthrough-step-tab ${activeWalkthrough === idx ? 'active' : ''}`}
                  onClick={() => setActiveWalkthrough(idx)}
                >
                  <span className="tab-number">0{step.step}</span>
                  <span className="tab-label">{step.label}</span>
                </button>
              ))}
            </div>

            {/* Step Content Display */}
            <div className="walkthrough-stage-card reveal-card">
              <div className="walkthrough-card-header">
                <div>
                  <div className="walkthrough-subtitle-badge">
                    <span className={`badge-pill ${currentWalkthrough.badgeType}`}>
                      {currentWalkthrough.badge}
                    </span>
                    <span className="subtitle-text">{currentWalkthrough.subtitle}</span>
                  </div>
                  <h3 className="walkthrough-title">{currentWalkthrough.title}</h3>
                </div>
                <div className="walkthrough-step-indicator">
                  Step <b>{activeWalkthrough + 1}</b> of <b>{walkthroughSteps.length}</b>
                </div>
              </div>

              <p className="walkthrough-desc">{currentWalkthrough.description}</p>

              {/* Code / Evidence Window */}
              <div className="walkthrough-code-pane">
                <div className="code-pane-bar">
                  <div className="code-pane-file">
                    <Code2 size={13} />
                    <span>{currentWalkthrough.codeFile}</span>
                  </div>
                  <span className="code-pane-tag">AST INSPECTOR</span>
                </div>
                <pre className="code-pane-body">{currentWalkthrough.code}</pre>
              </div>

              {/* Technical Insight Box */}
              <div className="walkthrough-insight-box">
                <Sparkles size={16} className="insight-icon" />
                <span>{currentWalkthrough.insight}</span>
              </div>

              {/* Interactive Next/Prev and Launch Controls */}
              <div className="walkthrough-footer-controls">
                <div className="step-arrows">
                  <button
                    type="button"
                    disabled={activeWalkthrough === 0}
                    onClick={() => setActiveWalkthrough((prev) => Math.max(0, prev - 1))}
                    className="step-nav-btn"
                  >
                    ← Previous Stage
                  </button>
                  <button
                    type="button"
                    disabled={activeWalkthrough === walkthroughSteps.length - 1}
                    onClick={() => setActiveWalkthrough((prev) => Math.min(walkthroughSteps.length - 1, prev + 1))}
                    className="step-nav-btn"
                  >
                    Next Stage →
                  </button>
                </div>
                <button
                  type="button"
                  className="walkthrough-cta-btn"
                  onClick={onLaunch}
                >
                  Inspect in Live Workspace <ArrowRight size={14} />
                </button>
              </div>
              <small className="walkthrough-disclaimer">
                * Illustrative real-world scenario based on GhostFlow's deterministic API001 detection rule.
              </small>
            </div>
          </div>
        </section>

        {/* SECTION 6: ARCHITECTURE INTELLIGENCE & 3D ENGINE */}
        <section className="section-block architecture-section scroll-section scroll-reveal" id="architecture">
          <div className="section-overline reveal-overline">
            <span>04 / ARCHITECTURE INTELLIGENCE</span>
            <span>MULTI-LAYER 3D ENGINE</span>
          </div>
          <div className="section-heading-row">
            <h2>
              <span className="reveal-text-line delay-1">
                <span>Interactive 3D Engine Architecture.</span>
              </span>
              <span className="reveal-text-line delay-2">
                <span className="highlight-text">Layered Reliability Matrix.</span>
              </span>
            </h2>
            <p className="reveal-paragraph">
              Inspect the five deterministic layers powering GhostFlow. Drag in 3D to explore how client AST callers, OpenAPI contract schemas, FastAPI routes, and database models are unified into a single causal graph.
            </p>
          </div>

          <ArchitectureEngine3D />
        </section>

        {/* SECTION 7: PRIVACY & SECURITY */}
        <section className="section-block security-section scroll-section scroll-reveal" id="privacy">
          <div className="section-overline reveal-overline">
            <span>05 / PRIVACY & SECURITY</span>
            <span>YOUR CODE STAYS YOURS</span>
          </div>

          <div className="section-heading-row">
            <h2>
              <span className="reveal-text-line delay-1">
                <span>Private by Default.</span>
              </span>
              <span className="reveal-text-line delay-2">
                <span className="highlight-text">Secure by Architecture.</span>
              </span>
            </h2>
            <p className="reveal-paragraph">
              GhostFlow is engineered around local-first, privacy-preserving static analysis. Code never leaves your workstation without your explicit authorization.
            </p>
          </div>

          <div className="security-banner-layout reveal-card">
            <div className="security-banner-visual">
              <SecurityShield3D />
            </div>
            <div className="security-banner-content">
              <div className="security-icon-large">
                <ShieldCheck size={32} />
              </div>
              <h3>Workstation Isolation & Deterministic Gates</h3>
              <p>
                The scanner reads AST structures locally and renders findings on your local dashboard. Automated repairs are strictly confined to deterministic invariants and require explicit approval before applying unified diffs.
              </p>
              <div className="security-banner-badges">
                <span className="sec-pill"><LockKeyhole size={12} /> Local AST Only</span>
                <span className="sec-pill"><Eye size={12} /> Read-Only Sandbox</span>
                <span className="sec-pill"><ShieldCheck size={12} /> Safe Invariants</span>
              </div>
            </div>
          </div>
          <div className="security-pillars stagger-group">
            <div className="security-pillar reveal-card">
              <LockKeyhole size={18} className="pillar-icon" />
              <h4>Zero Code Upload</h4>
              <p>Source files are analyzed locally by the FastAPI engine. Code is never sent to third-party AI APIs or external clouds.</p>
            </div>
            <div className="security-pillar reveal-card">
              <Eye size={18} className="pillar-icon" />
              <h4>Read-Only Sandbox</h4>
              <p>Scanners run in strict read-only mode. GhostFlow never executes arbitrary application code or untrusted scripts.</p>
            </div>
            <div className="security-pillar reveal-card">
              <Wrench size={18} className="pillar-icon" />
              <h4>Explicit Approval Gates</h4>
              <p>No automatic background code modifications. You review proposed patches and explicitly authorize each repair.</p>
            </div>
            <div className="security-pillar reveal-card">
              <ShieldCheck size={18} className="pillar-icon" />
              <h4>Safe Autofix Invariants</h4>
              <p>Autofix is strictly restricted to deterministic, mathematically safe rules (API002, API003, API004).</p>
            </div>
          </div>
        </section>

        {/* SECTION 8: FAQ */}
        <section className="faq-section scroll-section scroll-reveal" id="faq">
          <div className="section-overline reveal-overline">
            <span>06 / FAQ</span>
            <span>CLEAR & ACCURATE ANSWERS</span>
          </div>
          <div className="section-heading-row">
            <h2>
              <span className="reveal-text-line delay-1">
                <span>Frequently Asked Questions.</span>
              </span>
              <span className="reveal-text-line delay-2">
                <span className="highlight-text">Everything You Need to Know.</span>
              </span>
            </h2>
            <p className="reveal-paragraph">
              Clear, transparent answers about how GhostFlow works, how your source code is protected, and how safe repairs are verified.
            </p>
          </div>

          <div className="faq-list stagger-group">
            {faqItems.map((item, idx) => {
              const isOpen = faqOpen === idx;
              return (
                <div
                  key={idx}
                  className={`faq-item reveal-card ${isOpen ? 'open' : ''}`}
                  onClick={() => setFaqOpen(isOpen ? null : idx)}
                >
                  <button className="faq-question-btn" type="button" aria-expanded={isOpen}>
                    <span>{item.q}</span>
                    <span className="faq-chevron">{isOpen ? '−' : '+'}</span>
                  </button>
                  {isOpen && (
                    <div className="faq-answer">
                      <p>{item.a}</p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* SECTION 9: FINAL CTA */}
        <section className="final-cta scroll-section scroll-reveal">
          <div className="cta-box reveal-card">
            <div className="cta-glow" aria-hidden="true" />
            <div className="cta-badge">GET STARTED TODAY</div>
            <h2>
              <span>Ready to Catch Integration Risks</span>
              <span className="highlight-text"> Before They Reach Production?</span>
            </h2>
            <p>
              Launch the local analyzer right now. Experience deterministic contract verification, root-cause graphs, and invariant-safe repairs.
            </p>
            <div className="cta-actions">
              <button className="primary-cta" onClick={onLaunch}>
                Explore GhostFlow Workspace <ArrowRight size={16} />
              </button>
              <button
                type="button"
                className="secondary-cta"
                onClick={() => window.dispatchEvent(new CustomEvent('replay-intro'))}
              >
                <Sparkles size={14} /> Replay 3D Intro
              </button>
            </div>
            <div className="cta-trust">
              <span><ShieldCheck size={14} /> 100% Local-first</span>
              <span className="bullet">•</span>
              <span><LockKeyhole size={14} /> Zero code upload</span>
              <span className="bullet">•</span>
              <span><Zap size={14} /> Works offline</span>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="landing-footer">
        <div className="footer-top">
          <div className="footer-brand-col">
            <Brand />
            <p>Independent Software Intelligence and Reliability Platform for React and FastAPI applications.</p>
          </div>
          <div className="footer-links-col">
            <h5>Product</h5>
            <a href="#features">Capabilities</a>
            <a href="#workflow">How It Works</a>
            <a href="#walkthrough">Walkthrough</a>
            <a href="#architecture">3D Architecture</a>
          </div>
          <div className="footer-links-col">
            <h5>Reliability</h5>
            <a href="#privacy">Privacy & Security</a>
            <a href="#faq">FAQ</a>
            <button
              type="button"
              className="footer-replay-link"
              onClick={() => {
                window.scrollTo({ top: 0, behavior: 'smooth' });
                window.dispatchEvent(new CustomEvent('replay-intro'));
              }}
            >
              Replay Startup Animation
            </button>
          </div>
        </div>
        <div className="footer-bottom">
          <span>&copy; {new Date().getFullYear()} GhostFlow. Local-first software intelligence.</span>
          <a href="#top" className="back-to-top">
            Back to top ↑
          </a>
        </div>
      </footer>
    </div>
  );
}
