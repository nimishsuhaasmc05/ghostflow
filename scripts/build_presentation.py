import os
import sys
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE

def build_presentation():
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    blank_layout = prs.slide_layouts[6]

    # Palette
    BG_DARK = RGBColor(8, 12, 20)        # #080c14 Midnight Navy
    CARD_BG = RGBColor(15, 23, 42)      # #0f172a Deep Slate
    CARD_BORDER = RGBColor(30, 41, 59)  # #1e293b Subtle Slate Border
    TEXT_WHITE = RGBColor(248, 250, 252)# #f8fafc Crisp White
    TEXT_SLATE = RGBColor(148, 163, 184)# #94a3b8 Slate Gray
    TEXT_MUTED = RGBColor(100, 116, 139)# #64748b Muted Slate
    CYAN = RGBColor(0, 240, 255)        # #00f0ff Electric Cyan
    SKY = RGBColor(56, 189, 248)        # #38bdf8 Ice Sky Blue
    LIME = RGBColor(163, 230, 53)       # #a3e635 Lime Accent
    VIOLET = RGBColor(192, 132, 252)    # #c084fc Violet Accent
    ROSE = RGBColor(244, 63, 94)        # #f43f5e Alert Rose
    AMBER = RGBColor(251, 191, 36)      # #fbbf24 Amber Warning

    ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    SCREENSHOT_DIR = os.path.join(ROOT_DIR, "frontend", "screenshots", "beta_hardening")

    def create_slide():
        slide = prs.slides.add_slide(blank_layout)
        bg = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, 0, 0, prs.slide_width, prs.slide_height)
        bg.fill.solid()
        bg.fill.fore_color.rgb = BG_DARK
        bg.line.fill.background()
        return slide

    def add_header(slide, badge_text, title_text, subtitle_text, badge_color=CYAN):
        header_box = slide.shapes.add_textbox(Inches(0.8), Inches(0.4), Inches(11.733), Inches(1.1))
        tf = header_box.text_frame
        tf.word_wrap = True
        tf.margin_left = tf.margin_top = tf.margin_right = tf.margin_bottom = 0
        
        p0 = tf.paragraphs[0]
        p0.text = f"●  {badge_text.upper()}"
        p0.font.size = Pt(10)
        p0.font.bold = True
        p0.font.color.rgb = badge_color
        p0.font.name = "Segoe UI"
        p0.space_after = Pt(2)
        
        p1 = tf.add_paragraph()
        p1.text = title_text
        p1.font.size = Pt(22)
        p1.font.bold = True
        p1.font.color.rgb = TEXT_WHITE
        p1.font.name = "Segoe UI"
        p1.space_after = Pt(2)
        
        p2 = tf.add_paragraph()
        p2.text = subtitle_text
        p2.font.size = Pt(11)
        p2.font.color.rgb = TEXT_SLATE
        p2.font.name = "Segoe UI"

    def add_footer(slide, current_slide, total_slides=12):
        footer_box = slide.shapes.add_textbox(Inches(0.8), Inches(7.05), Inches(8.0), Inches(0.35))
        tf = footer_box.text_frame
        tf.margin_left = tf.margin_top = tf.margin_right = tf.margin_bottom = 0
        p = tf.paragraphs[0]
        p.text = "GhostFlow MVP v2  |  Beta 1.0 Release Specification & Technical Architecture"
        p.font.size = Pt(9)
        p.font.color.rgb = TEXT_MUTED
        p.font.name = "Segoe UI"
        
        num_box = slide.shapes.add_textbox(Inches(9.533), Inches(7.05), Inches(3.0), Inches(0.35))
        ntf = num_box.text_frame
        ntf.margin_left = ntf.margin_top = ntf.margin_right = ntf.margin_bottom = 0
        np = ntf.paragraphs[0]
        np.alignment = PP_ALIGN.RIGHT
        np.text = f"Slide {current_slide} of {total_slides}"
        np.font.size = Pt(9)
        np.font.color.rgb = TEXT_MUTED
        np.font.name = "Segoe UI"

    def add_card(slide, left, top, width, height, bg_color=CARD_BG, border_color=CARD_BORDER):
        shape = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, left, top, width, height)
        shape.fill.solid()
        shape.fill.fore_color.rgb = bg_color
        if border_color:
            shape.line.color.rgb = border_color
            shape.line.width = Pt(1)
        else:
            shape.line.fill.background()
        return shape

    def set_speaker_notes(slide, notes_text):
        notes_slide = slide.notes_slide
        tf = notes_slide.notes_text_frame
        tf.text = notes_text.strip()

    # ==========================================
    # SLIDE 1: TITLE SLIDE
    # ==========================================
    s1 = create_slide()
    
    # Hero Title Box
    title_box = s1.shapes.add_textbox(Inches(1.0), Inches(1.0), Inches(11.333), Inches(2.2))
    tf1 = title_box.text_frame
    tf1.word_wrap = True
    tf1.margin_left = tf1.margin_top = tf1.margin_right = tf1.margin_bottom = 0
    
    p0 = tf1.paragraphs[0]
    p0.text = "●  CAPSTONE PROJECT PRESENTATION  |  BETA 1.0 RELEASE"
    p0.font.size = Pt(11)
    p0.font.bold = True
    p0.font.color.rgb = CYAN
    p0.font.name = "Segoe UI"
    p0.space_after = Pt(8)
    
    p1 = tf1.add_paragraph()
    p1.text = "GhostFlow"
    p1.font.size = Pt(44)
    p1.font.bold = True
    p1.font.color.rgb = TEXT_WHITE
    p1.font.name = "Segoe UI"
    p1.space_after = Pt(6)
    
    p2 = tf1.add_paragraph()
    p2.text = "Intelligent Software Integration Analysis & Safe Repair Platform"
    p2.font.size = Pt(18)
    p2.font.color.rgb = SKY
    p2.font.name = "Segoe UI"

    # Core Value Prop Card
    c_vp = add_card(s1, Inches(1.0), Inches(3.4), Inches(11.333), Inches(1.4))
    vp_box = s1.shapes.add_textbox(Inches(1.3), Inches(3.55), Inches(10.733), Inches(1.1))
    vptf = vp_box.text_frame
    vptf.word_wrap = True
    vptf.margin_left = vptf.margin_top = vptf.margin_right = vptf.margin_bottom = 0
    
    vp_p1 = vptf.paragraphs[0]
    vp_p1.text = "Zero-execution static AST analysis, causal root-cause isolation, and human-in-the-loop atomic verified remediation for modern fullstack architectures."
    vp_p1.font.size = Pt(14)
    vp_p1.font.color.rgb = TEXT_WHITE
    vp_p1.font.name = "Segoe UI"
    vp_p1.space_after = Pt(6)
    
    vp_p2 = vptf.add_paragraph()
    vp_p2.text = "Presenter: Nimish (Lead Software Architect & Engineer)  |  Target: Microservices, Monorepos & Distributed Web APIs"
    vp_p2.font.size = Pt(11)
    vp_p2.font.color.rgb = TEXT_SLATE
    vp_p2.font.name = "Segoe UI"

    # 4 Key Metrics Badges
    badges = [
        ("41 Diagnostic Rules", "8 Integration Categories", CYAN),
        ("100% Synthetic F1", "148 TP / 226 TN / 0 FP", LIME),
        ("93.5% Benchmark Precision", "Empirical Unfamiliar Repos", SKY),
        ("Zero Arbitrary Exec", "Pure AST Static Parsing", VIOLET)
    ]
    badge_w = Inches(2.65)
    badge_gap = Inches(0.24)
    for i, (b_title, b_sub, b_color) in enumerate(badges):
        bx = Inches(1.0) + i * (badge_w + badge_gap)
        add_card(s1, bx, Inches(5.1), badge_w, Inches(1.4))
        bb = s1.shapes.add_textbox(bx + Inches(0.2), Inches(5.25), badge_w - Inches(0.4), Inches(1.1))
        btf = bb.text_frame
        btf.word_wrap = True
        btf.margin_left = btf.margin_top = btf.margin_right = btf.margin_bottom = 0
        bp1 = btf.paragraphs[0]
        bp1.text = b_title
        bp1.font.size = Pt(13)
        bp1.font.bold = True
        bp1.font.color.rgb = b_color
        bp1.font.name = "Segoe UI"
        bp1.space_after = Pt(4)
        bp2 = btf.add_paragraph()
        bp2.text = b_sub
        bp2.font.size = Pt(10)
        bp2.font.color.rgb = TEXT_SLATE
        bp2.font.name = "Segoe UI"

    add_footer(s1, 1)
    set_speaker_notes(s1, """Hello everyone, and thank you for being here today. My name is Nimish, and I'm excited to present my project: GhostFlow—an intelligent software integration analysis and safe repair platform for modern fullstack applications.

In today's software industry, teams build frontends and backends in parallel. GhostFlow was built to solve the silent, frustrating bugs that happen right at the boundary where the frontend talks to the backend. Let me show you why this is such a common and expensive problem.""")

    # ==========================================
    # SLIDE 2: PROBLEM STATEMENT
    # ==========================================
    s2 = create_slide()
    add_header(s2, "Problem Statement", "The Cross-Layer Integration Blindspot", 
               "Modern tooling is completely siloed: frontend linters and backend compilers ignore the contract between them.")
    
    col_w = Inches(5.7)
    # Left Column: The Problem Breakdown
    add_card(s2, Inches(0.8), Inches(1.7), col_w, Inches(2.45))
    tb_l1 = s2.shapes.add_textbox(Inches(1.05), Inches(1.85), col_w - Inches(0.5), Inches(2.15))
    tfl1 = tb_l1.text_frame
    tfl1.word_wrap = True
    tfl1.margin_left = tfl1.margin_top = tfl1.margin_right = tfl1.margin_bottom = 0
    p = tfl1.paragraphs[0]
    p.text = "Siloed Compilers & Disconnected Type Checkers"
    p.font.size = Pt(13)
    p.font.bold = True
    p.font.color.rgb = CYAN
    p.space_after = Pt(6)
    bullets_l1 = [
        "TypeScript checks frontend component props and local types; it gives a clean pass even if a target backend route has changed or was deleted.",
        "Python FastAPI & Pydantic strictly validate backend models, but have zero visibility into frontend fetch calls or payload structures.",
        "Database migrations (Alembic/SQLAlchemy) drift silently from running schemas without compile-time warnings."
    ]
    for b in bullets_l1:
        bp = tfl1.add_paragraph()
        bp.text = f"•  {b}"
        bp.font.size = Pt(10.5)
        bp.font.color.rgb = TEXT_SLATE
        bp.space_after = Pt(4)

    add_card(s2, Inches(0.8), Inches(4.35), col_w, Inches(2.45))
    tb_l2 = s2.shapes.add_textbox(Inches(1.05), Inches(4.5), col_w - Inches(0.5), Inches(2.15))
    tfl2 = tb_l2.text_frame
    tfl2.word_wrap = True
    tfl2.margin_left = tfl2.margin_top = tfl2.margin_right = tfl2.margin_bottom = 0
    p = tfl2.paragraphs[0]
    p.text = "The Cascading Symptom Trap & Alert Fatigue"
    p.font.size = Pt(13)
    p.font.bold = True
    p.font.color.rgb = ROSE
    p.space_after = Pt(6)
    bullets_l2 = [
        "A single breaking change (e.g. renaming /api/orders to /api/v1/orders) triggers 10+ cascading test failures and uncaught promise rejections.",
        "Developers are overwhelmed by secondary symptoms instead of the primary breaking root cause.",
        "Debugging requires jumping across 4+ repositories, terminal windows, and log aggregation streams."
    ]
    for b in bullets_l2:
        bp = tfl2.add_paragraph()
        bp.text = f"•  {b}"
        bp.font.size = Pt(10.5)
        bp.font.color.rgb = TEXT_SLATE
        bp.space_after = Pt(4)

    # Right Column: The Cost & Developer Friction
    add_card(s2, Inches(6.833), Inches(1.7), col_w, Inches(2.45))
    tb_r1 = s2.shapes.add_textbox(Inches(7.083), Inches(1.85), col_w - Inches(0.5), Inches(2.15))
    tfr1 = tb_r1.text_frame
    tfr1.word_wrap = True
    tfr1.margin_left = tfr1.margin_top = tfr1.margin_right = tfr1.margin_bottom = 0
    p = tfr1.paragraphs[0]
    p.text = "Massive Cost of Late Integration Failures"
    p.font.size = Pt(13)
    p.font.bold = True
    p.font.color.rgb = AMBER
    p.space_after = Pt(6)
    bullets_r1 = [
        "Unit tests pass 100% in isolation because each layer mocks out the other.",
        "Integration defects escape local machines and only surface during CI/CD staging runs or production deployment.",
        "Industry studies demonstrate post-deploy defect remediation costs 15x to 30x more engineering hours than local detection."
    ]
    for b in bullets_r1:
        bp = tfr1.add_paragraph()
        bp.text = f"•  {b}"
        bp.font.size = Pt(10.5)
        bp.font.color.rgb = TEXT_SLATE
        bp.space_after = Pt(4)

    add_card(s2, Inches(6.833), Inches(4.35), col_w, Inches(2.45))
    tb_r2 = s2.shapes.add_textbox(Inches(7.083), Inches(4.5), col_w - Inches(0.5), Inches(2.15))
    tfr2 = tb_r2.text_frame
    tfr2.word_wrap = True
    tfr2.margin_left = tfr2.margin_top = tfr2.margin_right = tfr2.margin_bottom = 0
    p = tfr2.paragraphs[0]
    p.text = "Developer Experience (DX) & Velocity Drain"
    p.font.size = Pt(13)
    p.font.bold = True
    p.font.color.rgb = SKY
    p.space_after = Pt(6)
    bullets_r2 = [
        "Existing E2E test suites (Playwright, Cypress) are notoriously slow (10-30 min) and flaky.",
        "Developers lose flow state waiting for heavy integration test suites to complete.",
        "Engineers need instant, sub-second, line-level feedback directly on their local workstation during active coding."
    ]
    for b in bullets_r2:
        bp = tfr2.add_paragraph()
        bp.text = f"•  {b}"
        bp.font.size = Pt(10.5)
        bp.font.color.rgb = TEXT_SLATE
        bp.space_after = Pt(4)

    add_footer(s2, 2)
    set_speaker_notes(s2, """Here is the core problem: modern tools are completely siloed.

On the frontend, TypeScript checks component types and props. If a developer calls POST /api/orders with an object, TypeScript gives a green checkmark—even if the backend route was recently changed to GET /api/orders or renamed to /api/v1/orders.

On the backend, Python type hints and Pydantic validators inspect incoming server models, but they have zero visibility into how frontend components actually structure network calls.

Database migrations in Alembic or SQLAlchemy drift from running schemas, and a single broken endpoint often triggers dozens of cascading test failures. These bugs slip right past compilers and linters, only showing up as 404 or 500 runtime crashes in staging or production.""")

    # ==========================================
    # SLIDE 3: EXISTING APPROACHES & LIMITATIONS
    # ==========================================
    s3 = create_slide()
    add_header(s3, "Competitive Landscape", "Existing Approaches and Limitations", 
               "Why conventional developer tooling fails to bridge cross-stack integration boundaries.")
    
    col4_w = Inches(2.75)
    col4_gap = Inches(0.24)
    approaches = [
        ("Manual Review & Postman", "Human-Driven Spot Checks", [
            ("Execution", "Manual / Ad-hoc"),
            ("Speed", "Hours to days"),
            ("Coverage", "Spot-checks only; misses subtle schema drifts"),
            ("Flakiness", "High human error rate"),
            ("Key Flaw", "Unscalable as API surface area grows beyond a dozen endpoints")
        ], ROSE),
        ("End-to-End (E2E) Testing", "Cypress / Playwright", [
            ("Execution", "Runtime browser execution"),
            ("Speed", "5 to 30 minutes"),
            ("Coverage", "Only pre-scripted golden user journeys"),
            ("Flakiness", "High network/UI race condition flakiness"),
            ("Key Flaw", "Runs late in CI pipeline; provides opaque failure stacks without exact line citations")
        ], AMBER),
        ("Siloed Linters", "ESLint / Flake8 / Pylint", [
            ("Execution", "Single-file AST parsing"),
            ("Speed", "Sub-second (<1s)"),
            ("Coverage", "Syntax and stylistic conventions"),
            ("Flakiness", "Deterministic (Zero flakiness)"),
            ("Key Flaw", "Strictly single-language; zero cross-layer contract awareness across client and server")
        ], SKY),
        ("GhostFlow Platform", "Cross-Layer Intelligence", [
            ("Execution", "Multi-language static AST"),
            ("Speed", "Sub-second (<500ms)"),
            ("Coverage", "41 integration rules across 8 architectural layers"),
            ("Flakiness", "100% deterministic (0% flakiness)"),
            ("Key Advantage", "Zero execution, causal root-cause grouping, unified diff preview & 1-click rollback")
        ], LIME)
    ]
    for i, (name, tag, points, color) in enumerate(approaches):
        ax = Inches(0.8) + i * (col4_w + col4_gap)
        add_card(s3, ax, Inches(1.7), col4_w, Inches(5.1))
        tb = s3.shapes.add_textbox(ax + Inches(0.2), Inches(1.85), col4_w - Inches(0.4), Inches(4.8))
        tf = tb.text_frame
        tf.word_wrap = True
        tf.margin_left = tf.margin_top = tf.margin_right = tf.margin_bottom = 0
        
        p = tf.paragraphs[0]
        p.text = name
        p.font.size = Pt(13)
        p.font.bold = True
        p.font.color.rgb = color
        p.space_after = Pt(2)
        
        pt = tf.add_paragraph()
        pt.text = tag
        pt.font.size = Pt(9.5)
        pt.font.color.rgb = TEXT_MUTED
        pt.space_after = Pt(10)
        
        for k, v in points:
            pk = tf.add_paragraph()
            pk.text = f"{k}:"
            pk.font.size = Pt(10)
            pk.font.bold = True
            pk.font.color.rgb = TEXT_WHITE
            pk.space_after = Pt(1)
            
            pv = tf.add_paragraph()
            pv.text = v
            pv.font.size = Pt(9.5)
            pv.font.color.rgb = TEXT_SLATE
            pv.space_after = Pt(6)

    add_footer(s3, 3)
    set_speaker_notes(s3, """Currently, developers rely on three main approaches, each with clear limitations:

First, Manual Code Reviews and Postman Testing. This is slow, error-prone, and relies entirely on human memory. As APIs scale to dozens of endpoints, manual checks inevitably miss edge cases.

Second, End-to-End Testing with tools like Cypress or Playwright. E2E tests are valuable, but they are heavy and slow. They require compiling both codebases, spinning up databases, and executing mock user flows. They catch bugs late in the CI/CD cycle rather than during active development.

Third, Isolated Linters and OpenAPI Spec Generators. Tools like ESLint and Flake8 operate within single language boundaries. Schema generators like Swagger documentation describe what the API ought to be, but they don't verify whether client source code actually conforms to it.

What developers actually need is immediate, cross-layer intelligence right on their local machine.""")

    # ==========================================
    # SLIDE 4: PROPOSED SOLUTION
    # ==========================================
    s4 = create_slide()
    add_header(s4, "Proposed Solution", "The GhostFlow Unified Workflow", 
               "A four-stage deterministic pipeline delivering instant detection, causal isolation, and verified repair.")
    
    stages = [
        ("01", "Zero-Execution Static AST Scanning", CYAN, [
            "Analyzes TypeScript, JavaScript, Python, Dockerfile, and .env simultaneously.",
            "Zero configuration required; runs in under 500ms on typical monorepos.",
            "Executes zero untrusted code; safe to run on unvetted codebases without sandbox overhead."
        ]),
        ("02", "Deterministic Contract Detection", SKY, [
            "Evaluates 41 deterministic diagnostic rules spanning 8 integration domains.",
            "Validates route existence, HTTP verbs, payload keys, path parameters, and env variables.",
            "Pinpoints line-level evidence citations for caller and target simultaneously."
        ]),
        ("03", "Causal Root-Cause Grouping", VIOLET, [
            "Constructs a Directed Acyclic Graph (DAG) of architectural dependencies.",
            "Isolates primary breaking root causes from downstream cascading symptoms.",
            "Suppresses up to 70% of alert noise, preventing developer alert fatigue."
        ]),
        ("04", "Safe, Verified Human-in-the-Loop Repair", LIME, [
            "Enforces strict code invariant SAFE_AUTOFIX_RULES (API002, API003, API004).",
            "Generates side-by-side unified diffs requiring explicit human approval.",
            "Creates bit-for-bit backups, applies patches atomically, and re-scans to verify zero regressions."
        ])
    ]
    sw = Inches(2.75)
    sgap = Inches(0.24)
    for i, (num, title, color, pts) in enumerate(stages):
        sx = Inches(0.8) + i * (sw + sgap)
        add_card(s4, sx, Inches(1.7), sw, Inches(5.1))
        tb = s4.shapes.add_textbox(sx + Inches(0.2), Inches(1.85), sw - Inches(0.4), Inches(4.8))
        tf = tb.text_frame
        tf.word_wrap = True
        tf.margin_left = tf.margin_top = tf.margin_right = tf.margin_bottom = 0
        
        pnum = tf.paragraphs[0]
        pnum.text = num
        pnum.font.size = Pt(28)
        pnum.font.bold = True
        pnum.font.color.rgb = color
        pnum.space_after = Pt(4)
        
        pt = tf.add_paragraph()
        pt.text = title
        pt.font.size = Pt(13)
        pt.font.bold = True
        pt.font.color.rgb = TEXT_WHITE
        pt.space_after = Pt(12)
        
        for pt_text in pts:
            pp = tf.add_paragraph()
            pp.text = f"•  {pt_text}"
            pp.font.size = Pt(10)
            pp.font.color.rgb = TEXT_SLATE
            pp.space_after = Pt(8)

    add_footer(s4, 4)
    set_speaker_notes(s4, """GhostFlow introduces a unified, four-stage workflow:

1. Zero-Execution Static Scanning: GhostFlow analyzes both frontend and backend source code simultaneously using Abstract Syntax Trees. It requires zero configuration, runs in under 500 milliseconds, and executes zero untrusted code.
2. Cross-Layer Contract Detection: It evaluates 41 deterministic diagnostic rules across API routes, parameters, payloads, configurations, and database schemas.
3. Causal Root-Cause Grouping: Instead of flooding the developer with 20 alerts, it maps dependencies to isolate the primary breaking change and suppress cascading symptoms.
4. Safe, Verified Repair: For deterministic issues, GhostFlow generates verified unified diffs. It enforces human-in-the-loop approval, creates bit-for-bit backups, applies the patch atomically, and immediately re-scans to verify resolution and ensure zero regressions.""")

    # ==========================================
    # SLIDE 5: SYSTEM ARCHITECTURE
    # ==========================================
    s5 = create_slide()
    add_header(s5, "System Topology", "End-to-End System Architecture", 
               "Modular four-tier architecture separating presentation, security gateway, static analysis, and repair transactions.")
    
    tiers = [
        ("Presentation Layer", "React 18 SPA + Vite 8 + Three.js + React Flow", CYAN, [
            "Dual-mode architecture visualizer: 2D Directed Acyclic Graph (@xyflow/react) and 3D WebGL Orbit Canvas (Three.js).",
            "Interactive findings matrix with severity filtering, line-level code inspectors, and unified diff approval modals.",
            "Sub-second local hot module replacement and responsive dark-theme design system."
        ]),
        ("Security & API Gateway", "FastAPI + Dual-Mode CORS Guard + Auth Middleware", SKY, [
            "Hardened CORS Origin Policy: Strict regex validation for dynamic loopback preview ports (127.0.0.1 / localhost).",
            "Automatic production lockdown: Rejects arbitrary wildcards and restricts credentials to verified origins.",
            "Granular role-based authentication and sanitization of file system scanning paths."
        ]),
        ("Static Intelligence Engine", "Multi-Language AST Parsers + 41 Rules + Causal DAG", VIOLET, [
            "TypeScript/JavaScript Babel-based AST extractor for client network calls (fetch, axios, custom hooks).",
            "Native Python ast extractor for FastAPI, Flask, and Express endpoint definitions and Pydantic schemas.",
            "Topological causal dependency analyzer for primary root-cause isolation and symptom suppression."
        ]),
        ("Storage & Repair Transactions", "Transactional Repair Manager + SQLite Database", LIME, [
            "Deterministic patch engine enforcing SAFE_AUTOFIX_RULES invariants.",
            "Atomic timestamped file backups (.ghostflow/backups/) with byte-level rollback guarantees.",
            "Local SQLite database for offline historical scan baselines and regression tracking."
        ])
    ]
    th = Inches(1.15)
    tgap = Inches(0.18)
    for i, (tname, tsub, tcolor, tpts) in enumerate(tiers):
        ty = Inches(1.7) + i * (th + tgap)
        add_card(s5, Inches(0.8), ty, Inches(11.733), th)
        tb = s5.shapes.add_textbox(Inches(1.05), ty + Inches(0.12), Inches(11.233), th - Inches(0.24))
        tf = tb.text_frame
        tf.word_wrap = True
        tf.margin_left = tf.margin_top = tf.margin_right = tf.margin_bottom = 0
        
        p = tf.paragraphs[0]
        p.text = f"{tname.upper()}  —  {tsub}"
        p.font.size = Pt(12)
        p.font.bold = True
        p.font.color.rgb = tcolor
        p.space_after = Pt(3)
        
        for pt_text in tpts:
            pp = tf.add_paragraph()
            pp.text = f"•  {pt_text}"
            pp.font.size = Pt(9.5)
            pp.font.color.rgb = TEXT_SLATE
            pp.space_after = Pt(1)

    add_footer(s5, 5)
    set_speaker_notes(s5, """Here is the actual architecture of GhostFlow:

At the top is the Presentation Layer: a single-page React 18 dashboard bundled with Vite. It includes an interactive 2D Directed Acyclic Graph using React Flow and a spatial 3D WebGL Orbit Canvas powered by Three.js.

The frontend communicates over strictly local HTTP with our FastAPI Backend Service. The backend implements a hardened dual-mode CORS policy that supports dynamic loopback preview ports during development while strictly locking down cloud environments.

Inside the Static Engine, we have specialized parsers: a TypeScript/JavaScript Babel-based extractor for frontend calls, a native Python AST extractor for FastAPI and Express routes, an OpenAPI cross-validator, and a SQLAlchemy schema inspector.

The results feed into our Causal Dependency Engine, which connects to our Transactional Repair Manager and local SQLite database for offline persistence.""")

    # ==========================================
    # SLIDE 6: TECHNOLOGY STACK
    # ==========================================
    s6 = create_slide()
    add_header(s6, "Engineering Decisions", "Production-Ready Technology Stack", 
               "Purpose-chosen libraries and frameworks optimized for speed, safety, and zero external runtime dependencies.")
    
    stacks = [
        ("Frontend Technologies", CYAN, [
            ("React 18 & TypeScript", "Strict type safety across UI components and scan payload contracts."),
            ("Vite 8 & Tailwind CSS", "Sub-second dev server startup, instant HMR, and clean responsive CSS."),
            ("Three.js & @xyflow/react", "Hardware-accelerated 3D WebGL node orbit and 2D DAG dependency flow."),
            ("Vitest & Testing Library", "Fast in-memory unit testing achieving 90/90 passed tests.")
        ]),
        ("Backend & Analysis", SKY, [
            ("Python 3.12 & FastAPI", "High-throughput asynchronous endpoints with automatic OpenAPI generation."),
            ("Pydantic v2", "High-performance data validation and serialization for AST findings."),
            ("Native Python ast Module", "Zero-overhead, sandboxed parsing of Python source code without execution."),
            ("Babel AST Tooling", "Precision parsing of JSX/TSX syntax and dynamic network call expressions.")
        ]),
        ("Persistence & Transactions", VIOLET, [
            ("SQLite 3 Engine", "Serverless, zero-configuration local database for scan baselines and history."),
            ("Difflib Patch Engine", "Deterministic unified diff synthesis matching git-style hunk formatting."),
            ("Atomic File IO Manager", "Guarantees atomic file writes and isolated timestamped backup snapshots."),
            ("Rollback Controller", "Byte-for-byte state restoration with zero residual file drift.")
        ]),
        ("Testing & Quality Assurance", LIME, [
            ("Pytest & Pytest-Asyncio", "Comprehensive backend test suite spanning 597 passed automated tests."),
            ("Dedicated CORS Test Harness", "7/7 security tests verifying regex loopback protection and origin gating."),
            ("Playwright Automation", "14/14 automated browser E2E milestones verified on live Chromium instances."),
            ("Flake8 & Type Linters", "Strict code style, clean imports, and zero circular dependency verification.")
        ])
    ]
    c_w = Inches(5.7)
    c_h = Inches(2.45)
    positions = [
        (Inches(0.8), Inches(1.7)),
        (Inches(6.833), Inches(1.7)),
        (Inches(0.8), Inches(4.35)),
        (Inches(6.833), Inches(4.35))
    ]
    for i, (cat_name, cat_col, items) in enumerate(stacks):
        cx, cy = positions[i]
        add_card(s6, cx, cy, c_w, c_h)
        tb = s6.shapes.add_textbox(cx + Inches(0.25), cy + Inches(0.15), c_w - Inches(0.5), c_h - Inches(0.3))
        tf = tb.text_frame
        tf.word_wrap = True
        tf.margin_left = tf.margin_top = tf.margin_right = tf.margin_bottom = 0
        
        p = tf.paragraphs[0]
        p.text = cat_name
        p.font.size = Pt(13)
        p.font.bold = True
        p.font.color.rgb = cat_col
        p.space_after = Pt(6)
        
        for lib, desc in items:
            pp = tf.add_paragraph()
            pp.text = f"•  {lib}: {desc}"
            pp.font.size = Pt(9.5)
            pp.font.color.rgb = TEXT_SLATE
            pp.space_after = Pt(3)

    add_footer(s6, 6)
    set_speaker_notes(s6, """To keep GhostFlow fast, lightweight, and deployable anywhere, we used a focused stack:

On the frontend: React 18 with TypeScript for type-safe UI logic, Vite 8 for sub-second hot reloading, @xyflow/react for 2D node graphs, Three.js for 3D WebGL rendering, and Vitest for component testing.

On the backend: Python 3.12 and FastAPI for high-performance async endpoints, Uvicorn as the ASGI server, and Pydantic v2 for robust data modeling and AST serialization.

For analysis and storage: the standard library ast module for zero-overhead parsing, SQLite3 for offline local persistence, and Supabase Auth for optional cloud workspace collaboration.

Crucially, GhostFlow has minimal dependencies—no heavyweight JVM runtimes, no external Docker requirements.""")

    # ==========================================
    # SLIDE 7: INTELLIGENT SCANNING ENGINE
    # ==========================================
    s7 = create_slide()
    add_header(s7, "Diagnostic Coverage", "Intelligent Static Scanning Engine", 
               "41 deterministic diagnostic rules spanning 8 critical integration failure domains.")
    
    rules = [
        ("API Contracts & Routes", "Detects missing endpoints, route typos, and path prefix divergences (/api vs /api/v1).", CYAN),
        ("HTTP Verbs & Methods", "Flags client calling GET on a POST endpoint or PUT instead of PATCH.", SKY),
        ("Path & Query Parameters", "Catches missing required path params, parameter name typos, and type drifts.", SKY),
        ("Request/Response Schemas", "Detects missing payload keys, unhandled response models, and nullability errors.", VIOLET),
        ("OpenAPI / Swagger Drift", "Cross-validates live code against OpenAPI JSON/YAML contract specifications.", VIOLET),
        ("Config & Environment (.env)", "Identifies missing environment keys, port mismatches, and URL protocol conflicts.", AMBER),
        ("CORS & Security Policies", "Flags dangerous wildcard origins (*) paired with credentials and missing preflights.", ROSE),
        ("Database & Migrations", "Catches unapplied Alembic migration heads and ORM column type mismatches.", LIME)
    ]
    rw = Inches(2.75)
    rh = Inches(2.15)
    rgap = Inches(0.24)
    for i, (rtitle, rdesc, rcolor) in enumerate(rules):
        row = i // 4
        col = i % 4
        rx = Inches(0.8) + col * (rw + rgap)
        ry = Inches(1.7) + row * (rh + Inches(0.2))
        add_card(s7, rx, ry, rw, rh)
        tb = s7.shapes.add_textbox(rx + Inches(0.2), ry + Inches(0.18), rw - Inches(0.4), rh - Inches(0.36))
        tf = tb.text_frame
        tf.word_wrap = True
        tf.margin_left = tf.margin_top = tf.margin_right = tf.margin_bottom = 0
        
        p = tf.paragraphs[0]
        p.text = rtitle
        p.font.size = Pt(12)
        p.font.bold = True
        p.font.color.rgb = rcolor
        p.space_after = Pt(6)
        
        pd = tf.add_paragraph()
        pd.text = rdesc
        pd.font.size = Pt(9.5)
        pd.font.color.rgb = TEXT_SLATE
        pd.space_after = Pt(6)
        
        pc = tf.add_paragraph()
        pc.text = "Deterministic AST Check"
        pc.font.size = Pt(8.5)
        pc.font.bold = True
        pc.font.color.rgb = TEXT_MUTED

    # Bottom Callout Card
    add_card(s7, Inches(0.8), Inches(6.3), Inches(11.733), Inches(0.65), bg_color=CARD_BG, border_color=CYAN)
    call_tb = s7.shapes.add_textbox(Inches(1.05), Inches(6.38), Inches(11.233), Inches(0.5))
    ctf = call_tb.text_frame
    ctf.word_wrap = True
    ctf.margin_left = ctf.margin_top = ctf.margin_right = ctf.margin_bottom = 0
    cp = ctf.paragraphs[0]
    cp.text = "Exact Line-Level Citations: GhostFlow never outputs generic warnings. Every finding cites exact caller file:line side-by-side with target endpoint:line, backed by an empirical confidence score."
    cp.font.size = Pt(10)
    cp.font.color.rgb = TEXT_WHITE

    add_footer(s7, 7)
    set_speaker_notes(s7, """GhostFlow implements 41 deterministic diagnostic rules organized into 8 distinct categories:

- API Contracts: Missing backend routes, HTTP method mismatches, path parameter naming and type drift, and schema payload mismatches.
- OpenAPI Cross-Validation: Checking code against Swagger/OpenAPI specs.
- Configuration & CORS: Catching missing .env.example keys and dangerous wildcard CORS with credentials.
- Integration & WebSockets: Detecting base path drift like /api/v1 and unmatched WebSocket endpoints.
- Database Diagnostics: Catching unapplied Alembic revisions and column type discrepancies.

Most importantly: GhostFlow never gives vague warnings. Every finding is backed by exact evidence citations: frontend filename and line number side-by-side with backend endpoint and line number, accompanied by a calibrated confidence score.""")

    # ==========================================
    # SLIDE 8: ROOT-CAUSE ANALYSIS
    # ==========================================
    s8 = create_slide()
    add_header(s8, "Causal Analysis", "Root-Cause Analysis & Causal Graph", 
               "Eliminating alert fatigue by separating primary breaking changes from cascading downstream symptoms.")
    
    # Left Card: Theoretical Architecture
    add_card(s8, Inches(0.8), Inches(1.7), Inches(5.7), Inches(5.1))
    tb_rc1 = s8.shapes.add_textbox(Inches(1.05), Inches(1.9), Inches(5.2), Inches(4.7))
    tfrc1 = tb_rc1.text_frame
    tfrc1.word_wrap = True
    tfrc1.margin_left = tfrc1.margin_top = tfrc1.margin_right = tfrc1.margin_bottom = 0
    
    p = tfrc1.paragraphs[0]
    p.text = "The Causal DAG Architecture"
    p.font.size = Pt(14)
    p.font.bold = True
    p.font.color.rgb = CYAN
    p.space_after = Pt(8)
    
    rc_points = [
        ("Directed Acyclic Graph (DAG)", "GhostFlow models callers, endpoints, schemas, and configurations as nodes, with call/import relationships as directed edges."),
        ("Root Cause vs Symptom Isolation", "Nodes with high out-degree error propagation are classified as Primary Causes. Downstream nodes failing due to upstream breaks are tagged as Derived Symptoms."),
        ("Topological Sorting", "Defects are sorted topologically. Developers resolve the root node first, automatically clearing all dependent errors."),
        ("70% Noise Reduction", "Instead of showing 15 disconnected error cards across 8 components, GhostFlow clusters them into 1 actionable root issue card.")
    ]
    for title, desc in rc_points:
        p1 = tfrc1.add_paragraph()
        p1.text = f"•  {title}"
        p1.font.size = Pt(11)
        p1.font.bold = True
        p1.font.color.rgb = SKY
        p1.space_after = Pt(2)
        p2 = tfrc1.add_paragraph()
        p2.text = f"    {desc}"
        p2.font.size = Pt(9.5)
        p2.font.color.rgb = TEXT_SLATE
        p2.space_after = Pt(6)

    # Right Card: Real-World Demonstration Walkthrough
    add_card(s8, Inches(6.833), Inches(1.7), Inches(5.7), Inches(5.1))
    tb_rc2 = s8.shapes.add_textbox(Inches(7.083), Inches(1.9), Inches(5.2), Inches(4.7))
    tfrc2 = tb_rc2.text_frame
    tfrc2.word_wrap = True
    tfrc2.margin_left = tfrc2.margin_top = tfrc2.margin_right = tfrc2.margin_bottom = 0
    
    p = tfrc2.paragraphs[0]
    p.text = "Real-World Cascading Walkthrough"
    p.font.size = Pt(14)
    p.font.bold = True
    p.font.color.rgb = LIME
    p.space_after = Pt(8)
    
    ex_steps = [
        ("Developer Action", "Backend developer updates route definition from /api/users to /api/v1/users.", TEXT_WHITE),
        ("Conventional Tooling (The Trap)", "Triggers 4 separate alerts:\n  1. Frontend fetch: 404 Not Found\n  2. JSON parser: Unexpected token < in JSON at pos 0\n  3. UI Component: Cannot read properties of undefined (reading 'map')\n  4. Linter: Unhandled Promise rejection", ROSE),
        ("GhostFlow Causal Analysis (The Fix)", "Identifies API001 (Route Prefix Drift) as PRIMARY ROOT CAUSE.\nSuppresses secondary parsing and rendering exceptions as derived symptoms.\nProposes clean 1-line update to API base URL configuration.", LIME)
    ]
    for stitle, sdesc, scol in ex_steps:
        p1 = tfrc2.add_paragraph()
        p1.text = f"▶  {stitle}"
        p1.font.size = Pt(11)
        p1.font.bold = True
        p1.font.color.rgb = scol
        p1.space_after = Pt(2)
        p2 = tfrc2.add_paragraph()
        p2.text = f"    {sdesc}"
        p2.font.size = Pt(9.5)
        p2.font.color.rgb = TEXT_SLATE
        p2.space_after = Pt(8)

    add_footer(s8, 8)
    set_speaker_notes(s8, """One of GhostFlow's strongest capabilities is Cascading Suppression.

When a developer renames a backend endpoint from /api/orders to /api/v1/orders, traditional tools trigger three or four separate errors: route not found, broken response schema, unhandled client promise rejection, and missing parameter.

GhostFlow constructs a Causal Dependency Graph. It identifies the missing base prefix as the Primary Root Cause, and automatically classifies the missing schema and parameter errors as Derived Symptoms.

By grouping these symptoms under the root cause, developers see exactly one actionable card instead of four confusing alerts, reducing noise by up to 70%.""")

    # ==========================================
    # SLIDE 9: SAFE REPAIR ASSISTANT
    # ==========================================
    s9 = create_slide()
    add_header(s9, "Safe Remediation", "Safe Repair Assistant & Safety Invariants", 
               "Guaranteed deterministic repairs with strict rule white-listing, human approval, atomic backups, and 1-click rollback.")
    
    # 5-Step Repair Pipeline Cards
    pipe_steps = [
        ("1. Invariant Gating", "Strict Code Invariant", "SAFE_AUTOFIX_RULES = frozenset({'API002', 'API003', 'API004'}). Only single-hunk deterministic fixes can propose automated code patches. Complex architectural flaws offer advice, never speculative code.", CYAN),
        ("2. Unified Diff Preview", "Human-in-the-Loop", "Exact git-style unified diff is generated and presented in an interactive review modal. The developer inspects green additions and red deletions before any disk changes.", SKY),
        ("3. Atomic Snapshot Backup", "Bit-for-Bit Backup", "Before applying any change, GhostFlow writes an immutable snapshot to .ghostflow/backups/<timestamp>_<file>.bak ensuring 100% reversible file operations.", VIOLET),
        ("4. In-Memory AST Pre-Flight", "Syntax Integrity Check", "The proposed patch is compiled in-memory through AST validation before touching the disk. If a patch introduces a syntax error, application is aborted.", AMBER),
        ("5. Verify & Instant Rollback", "Dual-Layer Safety", "GhostFlow triggers an immediate re-scan to verify that the defect is resolved and zero regressions were created. One click restores original state bit-for-bit.", LIME)
    ]
    p_w = Inches(2.18)
    p_gap = Inches(0.2)
    for i, (p_title, p_sub, p_desc, p_col) in enumerate(pipe_steps):
        px = Inches(0.8) + i * (p_w + p_gap)
        add_card(s9, px, Inches(1.7), p_w, Inches(5.1))
        tb = s9.shapes.add_textbox(px + Inches(0.15), Inches(1.85), p_w - Inches(0.3), Inches(4.8))
        tf = tb.text_frame
        tf.word_wrap = True
        tf.margin_left = tf.margin_top = tf.margin_right = tf.margin_bottom = 0
        
        p = tf.paragraphs[0]
        p.text = f"STEP {i+1}"
        p.font.size = Pt(10)
        p.font.bold = True
        p.font.color.rgb = p_col
        p.space_after = Pt(2)
        
        p1 = tf.add_paragraph()
        p1.text = p_title
        p1.font.size = Pt(12)
        p1.font.bold = True
        p1.font.color.rgb = TEXT_WHITE
        p1.space_after = Pt(2)
        
        p2 = tf.add_paragraph()
        p2.text = p_sub
        p2.font.size = Pt(9.5)
        p2.font.color.rgb = TEXT_MUTED
        p2.space_after = Pt(10)
        
        p3 = tf.add_paragraph()
        p3.text = p_desc
        p3.font.size = Pt(9.5)
        p3.font.color.rgb = TEXT_SLATE

    add_footer(s9, 9)
    set_speaker_notes(s9, """Repair safety was our number one design constraint. We established a strict code invariant:
SAFE_AUTOFIX_RULES = frozenset({'API002', 'API003', 'API004'}).

Only deterministic, single-hunk fixes—like fixing an HTTP method mismatch or parameter naming—can generate automatic code patches. For complex architectural issues where multiple valid solutions exist, GhostFlow provides architectural guidance rather than guessing code.

When a patch is proposed, the developer inspects an exact unified diff. If approved, GhostFlow:
1. Creates an immutable bit-for-bit backup in .ghostflow/backups/.
2. Applies the patch atomically.
3. Runs an immediate fresh static scan to verify the fix and confirm zero new regressions.
4. If the developer wants to undo, one click restores the file bit-for-bit from backup.""")

    # ==========================================
    # SLIDE 10: DASHBOARD & VISUALIZATION (REAL SCREENSHOTS)
    # ==========================================
    s10 = create_slide()
    add_header(s10, "Visual Experience", "Dashboard & Architecture Visualization", 
               "Interactive dual-mode interface featuring real-time 2D DAG flow, spatial 3D WebGL orbit, and line-level diff reviews.")
    
    # We display real screenshots:
    # Top-Left: Workflow A1 (Overview Workspace)
    # Bottom-Left: Workflow B1 (Repair Proposal Diff)
    # Top-Right: Workflow C1 (2D Architecture Graph)
    # Bottom-Right: Workflow C2 (3D Architecture Orbit)
    img_a1 = os.path.join(SCREENSHOT_DIR, "workflow_A1_local_scan_completed.png")
    img_b1 = os.path.join(SCREENSHOT_DIR, "workflow_B1_repair_proposal_diff.png")
    img_c1 = os.path.join(SCREENSHOT_DIR, "workflow_C1_2d_architecture_graph.png")
    img_c2 = os.path.join(SCREENSHOT_DIR, "workflow_C2_3d_architecture_orbit.png")

    img_w = Inches(5.6)
    img_h = Inches(2.4)
    
    # Slot 1: Top-Left (Overview)
    add_card(s10, Inches(0.8), Inches(1.7), Inches(5.7), Inches(2.5))
    if os.path.exists(img_a1):
        s10.shapes.add_picture(img_a1, Inches(0.85), Inches(1.75), width=img_w, height=img_h)
    
    # Slot 2: Top-Right (2D Graph)
    add_card(s10, Inches(6.833), Inches(1.7), Inches(5.7), Inches(2.5))
    if os.path.exists(img_c1):
        s10.shapes.add_picture(img_c1, Inches(6.883), Inches(1.75), width=img_w, height=img_h)

    # Slot 3: Bottom-Left (Diff Review)
    add_card(s10, Inches(0.8), Inches(4.4), Inches(5.7), Inches(2.5))
    if os.path.exists(img_b1):
        s10.shapes.add_picture(img_b1, Inches(0.85), Inches(4.45), width=img_w, height=img_h)

    # Slot 4: Bottom-Right (3D Orbit)
    add_card(s10, Inches(6.833), Inches(4.4), Inches(5.7), Inches(2.5))
    if os.path.exists(img_c2):
        s10.shapes.add_picture(img_c2, Inches(6.883), Inches(4.45), width=img_w, height=img_h)

    add_footer(s10, 10)
    set_speaker_notes(s10, """Here are actual screenshots from the running GhostFlow dashboard:

On the top-left, you see the Overview Workspace: compact project statistics, multi-category filter cards, and the findings list with color-coded severity badges.

On the top-right, the 2D Flow Graph renders an interactive DAG of callers, routes, and schemas with pan and zoom.

On the bottom-left, the Safe Repair Dialog presents exact line-by-line unified diffs with Reject, Approve, and Rollback actions.

On the bottom-right, developers can toggle into the 3D WebGL Orbit Canvas, where client nodes glow in cyan, backend routes in blue, services in green, schemas in violet, and contract defects in vibrant red. Developers can orbit, zoom, and inspect failure paths spatially.""")

    # ==========================================
    # SLIDE 11: TESTING & EVALUATION
    # ==========================================
    s11 = create_slide()
    add_header(s11, "Validation & Quality", "Testing & Evaluation Metrics", 
               "Extensive automated test suite coupled with empirical benchmark validation across synthetic and real-world repositories.")
    
    # 4 Automated Test Badges (Top Row)
    test_metrics = [
        ("Backend Test Suite", "597 Passed  |  2 Skipped", "Pytest suite across 25 test files executed in <2 mins with 0 failures.", LIME),
        ("Frontend Test Suite", "90 Passed  |  0 Failed", "Vitest component & store test suite across 13 test files.", CYAN),
        ("CORS Security Suite", "7 / 7 Tests Passed", "Strict loopback regex, credential validation, origin spoofing rejection.", SKY),
        ("Browser E2E Milestones", "14 / 14 Verified", "Complete scan-to-rollback workflows automated with Playwright on Chromium.", VIOLET)
    ]
    tw = Inches(2.75)
    tgap = Inches(0.24)
    for i, (tm_title, tm_score, tm_desc, tm_col) in enumerate(test_metrics):
        tx = Inches(0.8) + i * (tw + tgap)
        add_card(s11, tx, Inches(1.7), tw, Inches(1.8))
        tb = s11.shapes.add_textbox(tx + Inches(0.2), Inches(1.85), tw - Inches(0.4), Inches(1.5))
        tf = tb.text_frame
        tf.word_wrap = True
        tf.margin_left = tf.margin_top = tf.margin_right = tf.margin_bottom = 0
        
        p = tf.paragraphs[0]
        p.text = tm_title
        p.font.size = Pt(11)
        p.font.bold = True
        p.font.color.rgb = TEXT_WHITE
        p.space_after = Pt(2)
        
        ps = tf.add_paragraph()
        ps.text = tm_score
        ps.font.size = Pt(14)
        ps.font.bold = True
        ps.font.color.rgb = tm_col
        ps.space_after = Pt(4)
        
        pd = tf.add_paragraph()
        pd.text = tm_desc
        pd.font.size = Pt(9)
        pd.font.color.rgb = TEXT_SLATE

    # Benchmark Comparison Card (Bottom Half)
    add_card(s11, Inches(0.8), Inches(3.7), Inches(11.733), Inches(3.1))
    bench_tb = s11.shapes.add_textbox(Inches(1.05), Inches(3.85), Inches(11.233), Inches(2.8))
    btf = bench_tb.text_frame
    btf.word_wrap = True
    btf.margin_left = btf.margin_top = btf.margin_right = btf.margin_bottom = 0
    
    bp0 = btf.paragraphs[0]
    bp0.text = "EMPIRICAL ACCURACY AUDIT: SYNTHETIC FIXTURES VS UNFAMILIAR REAL-WORLD CODEBASES"
    bp0.font.size = Pt(12)
    bp0.font.bold = True
    bp0.font.color.rgb = CYAN
    bp0.space_after = Pt(8)
    
    bench_sections = [
        ("Controlled Synthetic Fixtures (374 data points)", 
         "148 True Positives, 226 True Negatives, 0 False Positives, 0 False Negatives.\nAchieved 100% Precision, 100% Recall, and 1.00 F1-Score on clean synthetic benchmark cases.", LIME),
        ("Unfamiliar Real-World Repositories (4 novel open-source projects)", 
         "Evaluated on diverse stacks: FastAPI + React, Flask + Vue, Node + Express, Django REST.\nAchieved 93.5% Precision, 90.6% Recall, and 0.92 F1-Score.\nGhostFlow does not claim 100% real-world accuracy—these represent independently audited empirical results.", SKY)
    ]
    for b_title, b_body, b_col in bench_sections:
        p1 = btf.add_paragraph()
        p1.text = f"▶  {b_title}"
        p1.font.size = Pt(11)
        p1.font.bold = True
        p1.font.color.rgb = b_col
        p1.space_after = Pt(2)
        p2 = btf.add_paragraph()
        p2.text = b_body
        p2.font.size = Pt(9.5)
        p2.font.color.rgb = TEXT_SLATE
        p2.space_after = Pt(8)

    add_footer(s11, 11)
    set_speaker_notes(s11, """We put GhostFlow through extensive automated testing across all layers:

- 597 Backend Pytest Tests: 597 passed, 2 skipped, 0 failed in under 2 minutes.
- 90 Frontend Vitest Tests: 90/90 passed across 13 test files.
- 7 Dedicated CORS Security Tests: Verifying loopback regex, production gating, and spoofing defense.
- 14 Live Browser E2E Milestones: Full scan-to-rollback workflows verified on Chromium.

For accuracy, we evaluated GhostFlow on both synthetic benchmarks and unfamiliar real-world codebases:
On 374 controlled fixture points, GhostFlow scored 100% precision and recall.
On 4 unfamiliar real-world repositories with novel layouts, GhostFlow achieved 93.5% Precision, 90.6% Recall, and an F1-Score of 0.92. We do not claim 100% real-world accuracy—these are measured, empirical results.""")

    # ==========================================
    # SLIDE 12: CONCLUSION & FUTURE SCOPE
    # ==========================================
    s12 = create_slide()
    add_header(s12, "Summary & Roadmap", "Conclusion and Future Scope", 
               "Core engineering achievements, honest architectural boundaries, and the Beta 2.0 evolution roadmap.")
    
    col3_w = Inches(3.75)
    col3_gap = Inches(0.24)
    c_cards = [
        ("Engineering Value", CYAN, [
            ("Proven Local Viability", "Demonstrated that cross-stack integration defects can be detected and safely repaired in under 500ms without heavy container or CI overhead."),
            ("Zero-Noise Causal Grouping", "Proved that graph topological sorting successfully collapses cascading symptom cascades, giving developers a single actionable fix."),
            ("Safety-First Remediation", "Established that strict rule invariant gating (SAFE_AUTOFIX_RULES) and atomic backups build developer trust in automated repairs.")
        ]),
        ("Current Beta Boundaries", AMBER, [
            ("Standalone Frontends", "When backend source code is unavailable, GhostFlow requires an OpenAPI/Swagger spec to infer target contracts accurately."),
            ("Dynamic URL Concatenation", "Endpoints constructed via runtime string concatenation (e.g. host + '/' + segment) cannot be statically resolved without annotations."),
            ("Monorepo Boundary", "Optimized for single monorepo file structures; multi-repo distributed setups currently require local repository checkouts.")
        ]),
        ("Production Roadmap (Beta 2.0)", LIME, [
            ("CI/CD GitHub Action", "Automated Pull Request scanning bot providing line-level diff reviews directly in GitHub and GitLab."),
            ("Native IDE Extensions", "Real-time cross-language diagnostic underlines in VS Code and JetBrains IDEs during active typing."),
            ("Expanded Ecosystem", "Support for Next.js App Router Server Actions, NestJS decorators, and GraphQL schema validation.")
        ])
    ]
    for i, (c_name, c_col, c_items) in enumerate(c_cards):
        cx = Inches(0.8) + i * (col3_w + col3_gap)
        add_card(s12, cx, Inches(1.7), col3_w, Inches(5.1))
        tb = s12.shapes.add_textbox(cx + Inches(0.2), Inches(1.85), col3_w - Inches(0.4), Inches(4.8))
        tf = tb.text_frame
        tf.word_wrap = True
        tf.margin_left = tf.margin_top = tf.margin_right = tf.margin_bottom = 0
        
        p = tf.paragraphs[0]
        p.text = c_name
        p.font.size = Pt(13)
        p.font.bold = True
        p.font.color.rgb = c_col
        p.space_after = Pt(8)
        
        for ititle, idesc in c_items:
            p1 = tf.add_paragraph()
            p1.text = f"•  {ititle}"
            p1.font.size = Pt(10.5)
            p1.font.bold = True
            p1.font.color.rgb = TEXT_WHITE
            p1.space_after = Pt(2)
            p2 = tf.add_paragraph()
            p2.text = f"    {idesc}"
            p2.font.size = Pt(9.5)
            p2.font.color.rgb = TEXT_SLATE
            p2.space_after = Pt(6)

    add_footer(s12, 12)
    set_speaker_notes(s12, """In conclusion, GhostFlow proves that fullstack integration errors can be caught and safely repaired locally, statically, and in milliseconds—without slow CI pipelines or heavy runtime setups.

Current Beta Boundaries: Standalone frontend codebases require an OpenAPI spec to infer contracts, and dynamic runtime URLs built via complex string concatenation cannot be inferred without static annotations.

Future Roadmap:
- Support for Next.js App Router server actions and NestJS decorators.
- GraphQL schema and query contract validation.
- Native IDE extensions for VS Code and JetBrains.
- Automated GitHub Action quality gates for Pull Request reviews.

Thank you very much for your time. I would now love to take your questions and demonstrate the application live.""")

    output_path = os.path.join(ROOT_DIR, "GhostFlow_Project_Presentation.pptx")
    prs.save(output_path)
    print(f"Presentation saved successfully to: {output_path}")
    print(f"Total slides generated: {len(prs.slides)}")

if __name__ == "__main__":
    build_presentation()
