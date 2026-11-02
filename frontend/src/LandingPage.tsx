import { useState } from 'react';
import { ArrowDown, ArrowRight, ArrowUpRight, Activity, AlertTriangle, Check, ChevronDown, Code2, GitBranch, GitPullRequest, LockKeyhole, Menu, ScanSearch, ShieldCheck, Sparkles, Workflow, X, Zap } from 'lucide-react';
import { UserMenu } from './components/auth/UserMenu';

type Props = { onLaunch: () => void };
const previewTabs = [
  { id: 'contracts', label: 'Contract drift', icon: GitPullRequest, title: 'Frontend expects a different field', detail: 'userId is read by the UI, but the API schema exposes user_id.', code: 'const userId = response.userId', file: 'frontend/src/profile.tsx:18', severity: 'HIGH', color: 'red' },
  { id: 'routes', label: 'Missing routes', icon: Workflow, title: 'No matching backend route', detail: 'The frontend calls POST /api/invoices, but no supported route matches.', code: 'fetch("/api/invoices", { method: "POST" })', file: 'frontend/src/api.ts:42', severity: 'HIGH', color: 'red' },
  { id: 'evidence', label: 'Source evidence', icon: ScanSearch, title: 'Trace the mismatch to its source', detail: 'Review the frontend call and backend declaration side by side.', code: 'class UserOut(BaseModel):\n    user_id: int', file: 'backend/schemas.py:12', severity: 'EVIDENCE', color: 'lime' },
];

function Brand() { return <a className="landing-brand" href="#top" aria-label="GhostFlow home"><span className="landing-brand-mark"><GitBranch size={19}/></span><span>ghostflow<span className="brand-dot">.</span></span></a>; }

export default function LandingPage({ onLaunch }: Props) {
  const [activeTab, setActiveTab] = useState('contracts');
  const [menuOpen, setMenuOpen] = useState(false);
  const [faqOpen, setFaqOpen] = useState<number | null>(0);
  const preview = previewTabs.find(t => t.id === activeTab) ?? previewTabs[0];
  const PreviewIcon = preview.icon;
  return <div className="landing" id="top">
    <header className="landing-nav">
      <Brand />
      <nav className={menuOpen ? 'landing-links open' : 'landing-links'} aria-label="Main navigation">
        <a href="#workflow" onClick={() => setMenuOpen(false)}>How it works</a>
        <a href="#features" onClick={() => setMenuOpen(false)}>Capabilities</a>
        <a href="#privacy" onClick={() => setMenuOpen(false)}>Privacy</a>
        <a href="#faq" onClick={() => setMenuOpen(false)}>FAQ</a>
      </nav>
      <div className="nav-actions">
        <UserMenu />
        <button className="nav-text-button" onClick={onLaunch}>Open workspace <ArrowUpRight size={14}/></button>
        <button className="nav-cta" onClick={onLaunch}>Try the demo <ArrowRight size={15}/></button>
      </div>
      <button className="mobile-menu" onClick={() => setMenuOpen(v => !v)} aria-label={menuOpen ? 'Close menu' : 'Open menu'}>{menuOpen ? <X size={20}/> : <Menu size={20}/>}</button>
    </header>

    <main>
      <section className="landing-hero">
        <div className="hero-grid-lines" aria-hidden="true"/><div className="hero-glow" aria-hidden="true"/>
        <div className="hero-content">
          <div className="announcement"><span className="announcement-pulse"/> LOCAL-FIRST CODE ANALYSIS <span className="announcement-arrow">↗</span></div>
          <h1>Your app breaks<br/>between the <span>layers.</span></h1>
          <p className="hero-subtitle">GhostFlow connects the dots between your frontend and backend—so integration bugs don't hide across files.</p>
          <div className="hero-actions"><button className="primary-cta" onClick={onLaunch}>Explore the live demo <ArrowUpRight size={17}/></button><a className="secondary-cta" href="#workflow">See how it works <ArrowDown size={15}/></a></div>
          <div className="hero-trust"><span><ShieldCheck size={14}/> Local-first by design</span><i/> <span><Code2 size={14}/> React + FastAPI</span><i/> <span><Zap size={14}/> Evidence, not guesswork</span></div>
        </div>
        <div className="hero-product-wrap">
          <div className="product-window">
            <div className="window-top"><div className="window-dots"><i/><i/><i/></div><div className="window-title"><span className="window-mini-mark"><GitBranch size={12}/></span> ghostflow <span className="window-path">/ scan / api-contracts</span></div><div className="window-local"><span/> LOCAL SCAN</div></div>
            <div className="product-layout">
              <aside className="product-sidebar"><div className="product-side-label">PROJECT</div><div className="product-side-item active"><Activity size={14}/> Overview</div><div className="product-side-item"><GitPullRequest size={14}/> API contracts <span>2</span></div><div className="product-side-item"><ScanSearch size={14}/> Evidence</div><div className="product-sidebar-bottom"><ShieldCheck size={16}/><b>Private by default</b><span>Source stays local.</span></div></aside>
              <div className="product-main"><div className="product-main-top"><div><div className="product-kicker">SCAN OVERVIEW <span>·</span> demo-project</div><h3>Integration health</h3></div><div className="scan-complete"><Check size={12}/> SCAN COMPLETE</div></div>
                <div className="preview-stats"><div><span>API calls</span><b>08</b><small>Frontend</small></div><div><span>Routes</span><b>06</b><small>Backend</small></div><div className="stat-alert"><span>Findings</span><b>02</b><small>Need review</small></div></div>
                <div className="preview-detail"><div className="preview-detail-head"><div className="preview-icon"><PreviewIcon size={15}/></div><div><span className="preview-rule">{activeTab === 'routes' ? 'API001' : activeTab === 'evidence' ? 'EVIDENCE VIEW' : 'API003'}</span><b>{preview.title}</b></div><span className={`preview-severity ${preview.color}`}>{preview.severity}</span></div><p>{preview.detail}</p><div className="preview-code"><div><span className="code-dot"/> SOURCE EVIDENCE <span>{preview.file}</span></div><pre>{preview.code}</pre></div></div>
                <div className="preview-bottom"><span><span className="online-dot"/> Analysis completed locally</span><span>View finding <ArrowUpRight size={12}/></span></div>
              </div>
            </div>
          </div>
          <div className="floating-note note-left"><span className="floating-icon"><GitBranch size={15}/></span><span><b>Cross-layer context</b><small>Trace the whole path</small></span></div>
          <div className="floating-note note-right"><span className="floating-icon lime"><Check size={15}/></span><span><b>Evidence attached</b><small>File · line · source</small></span></div>
        </div>
        <div className="hero-bottom-note"><span>BUILT FOR DEVELOPERS WHO SHIP</span><span className="note-line"/><span>React / TypeScript <b>×</b> FastAPI / Pydantic</span></div>
      </section>

      <section className="problem-strip"><div className="problem-label">THE PROBLEM</div><p>Frontend looks fine. Backend runs fine.<br/><span>Somewhere between them, things break.</span></p><div className="problem-symbols"><span><Code2 size={16}/> UI</span><b>→</b><span className="problem-broken"><AlertTriangle size={16}/> mismatch</span><b>→</b><span><Workflow size={16}/> API</span></div></section>

      <section className="section-block workflow-section" id="workflow"><div className="section-overline"><span>01 / WORKFLOW</span><span>FROM GUESSING TO KNOWING</span></div><div className="section-heading-row"><h2>Find the gap.<br/><span>See the evidence.</span></h2><p>No black-box verdicts. GhostFlow shows the source code behind each finding, so you can verify the diagnosis and decide what to fix.</p></div>
        <div className="workflow-grid"><article className="workflow-card"><div className="workflow-num">01</div><div className="workflow-icon"><Code2 size={20}/></div><h3>Map both sides</h3><p>Extract frontend requests and backend route definitions from your local project.</p><div className="mini-code-lines"><span><i/> fetch('/api/users')</span><span><i/> @app.get('/api/users')</span><span><i/> UserOut(BaseModel)</span></div></article><article className="workflow-card featured"><div className="workflow-num">02</div><div className="workflow-icon"><GitBranch size={20}/></div><h3>Connect the contract</h3><p>Compare methods, paths, parameters and supported schema fields to find likely mismatches.</p><div className="mini-graph"><div className="graph-node">React UI</div><span/><div className="graph-node graph-node-active">API route</div><span/><div className="graph-node">Pydantic</div></div></article><article className="workflow-card"><div className="workflow-num">03</div><div className="workflow-icon"><ScanSearch size={20}/></div><h3>Inspect the proof</h3><p>Every supported finding includes source locations, a recommended next step and a confidence estimate.</p><div className="mini-proof"><Check size={14}/><span>Evidence attached</span><span className="proof-lines">2 files · 2 locations</span></div></article></div>
      </section>

      <section className="section-block demo-section" id="features"><div className="section-overline"><span>02 / INTERACTIVE PREVIEW</span><span>CLICK TO EXPLORE</span></div><div className="section-heading-row"><h2>Not just a warning.<br/><span>A trail you can follow.</span></h2><p>Explore the kinds of findings GhostFlow is designed to surface. The live scanner currently supports a focused subset of route and parameter checks.</p></div><div className="interactive-demo"><div className="demo-tabs">{previewTabs.map(tab => { const Icon = tab.icon; return <button key={tab.id} className={activeTab === tab.id ? 'demo-tab active' : 'demo-tab'} onClick={() => setActiveTab(tab.id)}><Icon size={15}/>{tab.label}<ArrowUpRight size={13}/></button>; })}<div className="demo-tab-note"><LockKeyhole size={14}/> Local analysis. No source upload by default.</div></div><div className="demo-showcase"><div className="demo-showcase-top"><span>GHOSTFLOW / FINDING PREVIEW</span><span className={`preview-severity ${preview.color}`}>{preview.severity}</span></div><div className="demo-showcase-body"><div className="demo-big-icon"><PreviewIcon size={23}/></div><div className="demo-result-copy"><span className="preview-rule">{activeTab === 'routes' ? 'API001' : activeTab === 'evidence' ? 'EVIDENCE VIEW' : 'API003'} · STATIC ANALYSIS</span><h3>{preview.title}</h3><p>{preview.detail}</p><div className="demo-code-block"><div><span>◈</span> {preview.file}</div><pre>{preview.code}</pre></div><div className="demo-action"><Sparkles size={15}/><span><b>Recommended next step</b> · {activeTab === 'routes' ? 'Verify the intended route or implement the missing endpoint.' : activeTab === 'evidence' ? 'Compare both declarations before changing the contract.' : 'Align the frontend field mapping with the backend response schema.'}</span></div></div></div></div></div></section>

      <section className="privacy-section" id="privacy">
        <div className="privacy-orbit privacy-3d-scene" aria-label="GhostFlow 3D Security Visualization">
          <div className="privacy-glow" aria-hidden="true" />
          <div className="privacy-stage" aria-hidden="true">
            {/* 3D Tilted Orbital Rings with Rotating Sub-Plane */}
            <div className="orbit-rings-plane">
              <div className="rings-rotator">
                <svg className="rings-svg" viewBox="0 0 320 320" fill="none">
                  <defs>
                    <linearGradient id="ringGradOuter" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#b9f36b" stopOpacity="0.5" />
                      <stop offset="35%" stopColor="#2c4030" stopOpacity="0.2" />
                      <stop offset="70%" stopColor="#141c16" stopOpacity="0.05" />
                      <stop offset="100%" stopColor="#c4f477" stopOpacity="0.4" />
                    </linearGradient>
                    <linearGradient id="ringGradInner" x1="100%" y1="0%" x2="0%" y2="100%">
                      <stop offset="0%" stopColor="#a6caff" stopOpacity="0.45" />
                      <stop offset="50%" stopColor="#1b2533" stopOpacity="0.1" />
                      <stop offset="100%" stopColor="#b9f36b" stopOpacity="0.35" />
                    </linearGradient>
                    <radialGradient id="stageOcclusion" cx="50%" cy="50%" r="50%">
                      <stop offset="0%" stopColor="#05070a" stopOpacity="0.95" />
                      <stop offset="50%" stopColor="#080c10" stopOpacity="0.5" />
                      <stop offset="100%" stopColor="#080c10" stopOpacity="0" />
                    </radialGradient>
                    <filter id="ringGlow" x="-20%" y="-20%" width="140%" height="140%">
                      <feGaussianBlur stdDeviation="3" result="blur" />
                      <feComposite in="SourceGraphic" in2="blur" operator="over" />
                    </filter>
                  </defs>
                  <ellipse cx="160" cy="160" rx="84" ry="80" fill="url(#stageOcclusion)" />
                  <circle cx="160" cy="160" r="144" stroke="url(#ringGradOuter)" strokeWidth="1.5" strokeDasharray="6 4" opacity="0.85" />
                  <circle cx="160" cy="160" r="144" stroke="#b9f36b" strokeWidth="2.5" strokeDasharray="32 270" strokeDashoffset="45" filter="url(#ringGlow)" opacity="0.75" />
                  <circle cx="160" cy="160" r="106" stroke="url(#ringGradInner)" strokeWidth="1.25" opacity="0.75" />
                  <circle cx="160" cy="160" r="106" stroke="#a6caff" strokeWidth="2" strokeDasharray="18 200" strokeDashoffset="120" opacity="0.6" />
                  <circle cx="160" cy="160" r="70" stroke="#253528" strokeWidth="1" opacity="0.5" />
                </svg>
              </div>
            </div>

            {/* Central Platform Floor Shadow */}
            <div className="platform-contact-shadow" />

            {/* 3D Extruded Central Platform with Vertical Float */}
            <div className="platform-3d privacy-orbit-inner">
              <div className="platform-float-bob">
                <div className="platform-extrusion-base" />
                <div className="platform-face">
                  <div className="platform-bevel-highlight" />
                  <div className="lock-3d-glyph">
                    <div className="lock-shackle">
                      <div className="lock-shackle-inner" />
                    </div>
                    <div className="lock-body">
                      <div className="lock-body-glint" />
                      <div className="lock-keyhole">
                        <div className="keyhole-dot" />
                        <div className="keyhole-slot" />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Floating 3D Tiles with Independent Floats */}
            <div className="chip-3d chip-3d-shield orbit-chip orbit-chip-a">
              <div className="chip-float-bob chip-float-shield">
                <div className="chip-shadow" />
                <div className="chip-extrusion">
                  <div className="chip-face">
                    <div className="chip-bevel" />
                    <ShieldCheck size={16} className="chip-icon shield-icon" />
                  </div>
                </div>
              </div>
            </div>

            <div className="chip-3d chip-3d-code orbit-chip orbit-chip-b">
              <div className="chip-float-bob chip-float-code">
                <div className="chip-shadow" />
                <div className="chip-extrusion">
                  <div className="chip-face">
                    <div className="chip-bevel" />
                    <Code2 size={16} className="chip-icon code-icon" />
                  </div>
                </div>
              </div>
            </div>

            <div className="chip-3d chip-3d-check orbit-chip orbit-chip-c">
              <div className="chip-float-bob chip-float-check">
                <div className="chip-shadow" />
                <div className="chip-extrusion">
                  <div className="chip-face">
                    <div className="chip-bevel" />
                    <Check size={16} className="chip-icon check-icon" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="privacy-copy"><div className="section-overline"><span>03 / PRIVACY BY DEFAULT</span></div><h2>Your code is yours.<br/><span>Keep it that way.</span></h2><p>GhostFlow is designed around local analysis. The scanner reads the project you point it at and returns findings to your local dashboard. No cloud account is needed for the demo.</p><div className="privacy-points"><div><Check size={15}/> No repository upload by default</div><div><Check size={15}/> No execution of scanned application code</div><div><Check size={15}/> Review findings before taking action</div></div><button className="text-link" onClick={onLaunch}>Try the local demo <ArrowRight size={15}/></button></div></section>

      <section className="section-block principles-section"><div className="section-overline"><span>04 / PRODUCT PRINCIPLES</span><span>BUILT FOR TRUST</span></div><div className="principles-grid"><div><div className="principle-icon"><ScanSearch size={19}/></div><h3>Evidence over vibes</h3><p>Findings point back to source locations. Confidence is a heuristic, not a made-up guarantee.</p></div><div><div className="principle-icon"><Workflow size={19}/></div><h3>Connections matter</h3><p>Look across frontend and backend boundaries, not just inside a single file.</p></div><div><div className="principle-icon"><ShieldCheck size={19}/></div><h3>Developer stays in control</h3><p>GhostFlow recommends what to inspect. You decide what changes and when.</p></div></div></section>

      <section className="faq-section" id="faq"><div className="section-overline"><span>05 / FAQ</span><span>STRAIGHT ANSWERS</span></div><div className="faq-layout"><h2>Good questions.<br/><span>Clear answers.</span></h2><div className="faq-list">{[{q:'Does GhostFlow upload my code?',a:'The intended workflow is local-first: the scanner reads a project path accessible to your local scanner service. The MVP does not require a cloud account or external AI service.'},{q:'What stacks does the MVP support?',a:'The first scanner targets common React/TypeScript fetch and Axios calls and direct FastAPI route decorators. Support is intentionally limited; unsupported patterns may be missed.'},{q:'Does it automatically fix my code?',a:'Not in the current MVP. It reports findings and recommended actions. A reviewed patch-and-verify workflow is planned for a later version.'},{q:'Does a clean scan prove my app is bug-free?',a:'No. Static analysis can miss dynamic routes, indirect API clients, runtime behavior and unsupported code patterns. Treat results as evidence to investigate, not a guarantee.'}].map((faq, i) => <div className="faq-item" key={faq.q}><button onClick={() => setFaqOpen(faqOpen === i ? null : i)} aria-expanded={faqOpen === i}><span>{faq.q}</span><ChevronDown className={faqOpen === i ? 'faq-chevron open' : 'faq-chevron'} size={17}/></button>{faqOpen === i && <p>{faq.a}</p>}</div>)}</div></div></section>

      <section className="final-cta"><div className="cta-glow"/><div className="section-overline"><span>READY WHEN YOU ARE</span></div><h2>Stop debugging<br/><span>in the dark.</span></h2><p>Run the demo. Inspect the findings. See if GhostFlow belongs in your workflow.</p><button className="primary-cta" onClick={onLaunch}>Open GhostFlow workspace <ArrowUpRight size={17}/></button><div className="cta-micro"><LockKeyhole size={13}/> Local-first demo · No sign-up required</div></section>
    </main>
    <footer className="landing-footer"><Brand/><span>Understand the gaps between your layers.</span><div><a href="#workflow">How it works</a><a href="#features">Capabilities</a><a href="#privacy">Privacy</a><button onClick={onLaunch}>Open workspace <ArrowUpRight size={13}/></button></div><small>© 2026 GhostFlow · Early MVP. Findings are static-analysis suggestions, not runtime guarantees.</small></footer>
  </div>;
}
