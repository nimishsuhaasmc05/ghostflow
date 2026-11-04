# GhostFlow MVP v2 — Live Demonstration & Presentation Script

**Target Duration:** 7–10 minutes  
**Target Audience:** Engineering Leads, Product Managers, Fullstack Developers, QA Engineers  
**Demonstration Fixture:** `./fixtures/demo-project` (Embedded React + FastAPI integration workspace)  
**Host Application:** Running on `http://localhost:5173/#workspace` (Backend on `http://127.0.0.1:8000`)

---

## Demonstration Overview & Schedule

| Time | Segment | Focus Area | Key Visual |
| :---: | :--- | :--- | :--- |
| **0:00 - 1:00** | Part 1: Introduction | The Fullstack Contract Problem | Architecture Slide & Landing Canvas |
| **1:00 - 2:00** | Part 2: Project Scanning | Instant Local Static Analysis | Scan Progress Bar & Reactive Update |
| **2:00 - 3:00** | Part 3: Findings Inspection | Multi-Category Defect Matrix | Source Evidence & Line Numbers |
| **3:00 - 4:00** | Part 4: Root-Cause Analysis | Primary vs Cascading Defects | Causal Graph Relationships |
| **4:00 - 5:00** | Part 5: Safe Repair Assistant | Deterministic Proposal & Diff | Side-by-side Unified Diff Viewer |
| **5:00 - 6:00** | Part 6: Human Approval Gate | Rejection & Explicit Approval | Developer Approval Modal & Status |
| **6:00 - 7:00** | Part 7: Verification & Rollback | Fresh Scan Check & Instant Undo | Static Verification Box & Backup Tag |
| **7:00 - 8:30** | Part 8: 2D & 3D Visualizer | Spatial Architecture Inspection | Interactive DAG & Three.js 3D Orbit |
| **8:30 - 9:30** | Part 9: Scan History Diffing | SQLite Persistence & Regression | Historical Comparator Delta Metrics |
| **9:30 - 10:00**| Part 10: Conclusion & Q&A | Value Summary & Current Boundaries | Release Scorecard & Next Steps |

---

## Detailed Step-by-Step Script

### Part 1 — Introduction (0:00 – 1:00)
- **Goal:** Contextualize why runtime integration errors happen in modern fullstack teams.
- **Presenter Notes:**
  > *"Modern teams build frontends and backends in parallel. When a backend engineer renames a route or changes an HTTP method from POST to GET, TypeScript on the frontend doesn't catch it, Python type hints on the backend don't catch it, and linters don't catch it. The bug escapes into staging or production as a 404 or 405 error.*
  >
  > *GhostFlow solves this problem. It is a local-first static analyzer that inspects both frontend calls and backend routes simultaneously, detects cross-layer drift without executing code, and provides verified, one-click repairs."*
- **Action:** Open `http://localhost:5173/` and scroll briefly through the 3D interactive hero, showcasing the 5-node distributed architecture visualizer. Click **Launch Workspace** (or navigate to `#workspace`).

---

### Part 2 — Project Scanning (1:00 – 2:00)
- **Goal:** Show how fast and non-invasive static analysis is on a real project.
- **Presenter Notes:**
  > *"GhostFlow does not compile your project, run Docker containers, or execute untrusted code. It analyzes Abstract Syntax Trees in milliseconds."*
- **Action:**
  1. In the **Scan a local project** form, enter: `./fixtures/demo-project`
     *(Or simply click the quick link: **Run demo project**)*.
  2. Click **Run scan**.
- **Expected Output:**
  - The scan status bar pulses briefly: *Validating repository... -> Scanning project... -> Building findings graph...*
  - Within ~200-400ms, the dashboard reactively populates without reloading.
  - The Compact Project Bar displays: **./fixtures/demo-project** with **5 findings · 5 calls · 5 routes**.

---

### Part 3 — Inspecting Findings & Evidence (2:00 – 3:00)
- **Goal:** Demonstrate that every finding is backed by concrete, verifiable source code lines.
- **Presenter Notes:**
  > *"Notice that GhostFlow does not give vague warnings. Every defect is categorized with severity, rule ID, confidence score, and exact file line citations for both frontend and backend."*
- **Action:**
  1. Click on the first defect: **`[API002] HTTP Method Mismatch`**.
  2. Point out the **SOURCE EVIDENCE** panel on the right.
- **Expected Output:**
  - Finding Title: *HTTP Method Mismatch on `/api/orders`*
  - Severity: **High** | Confidence: **0.95**
  - Frontend Evidence: `src/api.ts:14` calling `method: 'POST'`
  - Backend Evidence: `backend/main.py:22` declaring `@router.get('/api/orders')`
  - Recommended Action: *Align frontend HTTP method to GET or update backend route to accept POST.*

---

### Part 4 — Root-Cause Analysis (3:00 – 4:00)
- **Goal:** Show how GhostFlow suppresses cascading noise to pinpoint the primary issue.
- **Presenter Notes:**
  > *"In a large system, one contract defect can trigger dozens of downstream linter and type warnings. GhostFlow uses causal dependency analysis to distinguish root causes from derived symptoms."*
- **Action:**
  1. Click the **Root-Cause Filter** pills above the findings list.
  2. Filter by **API Contracts** (3 defects) vs **Configuration** (2 defects: `CFG001` missing `.env.example` key, `CFG003` wildcard CORS with credentials).
- **Expected Output:**
  - Findings list instantly filters without latency.
  - Primary causes are visually marked with high-contrast pills.

---

### Part 5 — Safe Repair Assistant & Diff Preview (4:00 – 5:00)
- **Goal:** Show how deterministic proposals are generated with AST verification.
- **Presenter Notes:**
  > *"GhostFlow follows a strict safety invariant: code is never modified automatically. For deterministic issues like API002, GhostFlow generates an exact unified diff for human inspection."*
- **Action:**
  1. In the right panel, click the tab **Safe Repair Assistant** (or the button *Open Repair Assistant & proposed patch*).
  2. Inspect the **Proposed patch preview** and unified diff viewer.
- **Expected Output:**
  - The diff viewer displays:
    ```diff
    --- src/api.ts
    +++ src/api.ts
    @@ -13,3 +13,3 @@
    -    method: 'POST',
    +    method: 'GET',
    ```
  - Safety guarantee banner: *Safety guarantee: Code is never executed. GhostFlow creates a restorable backup before applying any change.*

---

### Part 6 — Human Developer Approval Gate (5:00 – 6:00)
- **Goal:** Demonstrate rejection and explicit approval controls.
- **Presenter Notes:**
  > *"Let's test developer control. First, what happens if the developer disagrees with a proposal?"*
- **Action:**
  1. Click **Deterministic Coordinated Fix** to trigger the review flow.
  2. Click **Reject Proposal**. Type *"Backend should be changed instead"* and click **Confirm Reject**.
  3. Notice the proposal state immediately flips to `rejected`.
  4. Now, generate the fix again or click **Approve & apply patch** on the deterministic patch card.
- **Expected Output:**
  - Proposal is cryptographically verified and signed.
  - Server confirms approval state.

---

### Part 7 — Independent Verification & 1-Click Rollback (6:00 – 7:00)
- **Goal:** Prove transactional safety, automatic verification, and zero-risk rollback.
- **Presenter Notes:**
  > *"Watch what happens when I click Apply. GhostFlow takes an immutable backup, writes the patch, and immediately runs an independent fresh static scan to verify that the defect is truly gone."*
- **Action:**
  1. Click **Approve & apply patch**.
  2. Observe the verification result banner.
  3. Click **Roll back patch**.
- **Expected Output:**
  - **After Apply:**
    - Green verification banner: `Static scan verification report · ✓ Applied`
    - Stats: `Resolved: 1` | `Still Existing: 4` | `New Regressions: 0`
    - Backup tag displayed: `Backup: bk_202611...`
  - **After Rollback:**
    - Banner displays: `Rollback completed · Restored`
    - Target file `src/api.ts` restored bit-for-bit to original state. Fresh re-scan confirms 5 findings active again.

---

### Part 8 — Architecture Visualization (2D DAG & 3D WebGL Orbit) (7:00 – 8:30)
- **Goal:** Provide spatial understanding of fullstack relationships.
- **Presenter Notes:**
  > *"Developers often can't visualize how frontend components connect to backend endpoints and database schemas. GhostFlow builds interactive 2D and 3D architectural graphs automatically."*
- **Action:**
  1. In the left navigation sidebar, click **Root-cause graph**.
  2. Explore the 2D DAG flow. Click on a node to see its contract connections.
  3. In the toolbar, click **3D Orbit**.
  4. Left-click and drag to rotate the 3D WebGL space. Scroll to zoom in and out.
- **Expected Output:**
  - 2D DAG renders clean hierarchical flowchart with nodes for `api.ts`, `backend/main.py`, and endpoint routes.
  - 3D Orbit displays glowing spheres: Cyan for frontend, Ice Blue for routes, Green for backend handlers, Red for broken contracts.

---

### Part 9 — Scan History & Regression Comparison (8:30 – 9:30)
- **Goal:** Show offline SQLite persistence and comparative diffing across scans.
- **Presenter Notes:**
  > *"Every scan is recorded in an offline SQLite database. Teams can track whether contract debt is growing or shrinking over time."*
- **Action:**
  1. Click **Scan history** in the left sidebar.
  2. Point out the persisted scan list with timestamps, scan IDs, and defect counts.
  3. In the comparison bar at the top, select a Baseline scan and a Target scan.
  4. Click **Compare Scans**.
- **Expected Output:**
  - History view lists previous scans.
  - Comparison panel displays exact delta metrics: Resolved Defects, Persistent Defects, and Introduced Regressions.

---

### Part 10 — Conclusion & Boundaries (9:30 – 10:00)
- **Goal:** Summarize GhostFlow's core value and clarify current beta boundaries.
- **Presenter Notes:**
  > *"To summarize: GhostFlow catches integration bugs before runtime, requires zero configuration, executes zero untrusted code, and provides safe, verified repairs with instant rollback.*
  >
  > *During our current Beta 1.0 phase, GhostFlow operates with 100% precision on controlled fixtures and 93.5% precision on unfamiliar real-world codebases. It is designed for TypeScript, React, Python, FastAPI, Express, and SQLAlchemy. Frontend-only projects require an OpenAPI specification for contract extraction.*
  >
  > *Thank you. We're now opening for questions and external beta feedback."*

