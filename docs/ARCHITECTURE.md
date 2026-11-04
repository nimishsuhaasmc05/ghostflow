# GhostFlow MVP v2 — System Architecture & Technical Specifications

**Version:** 0.4.0 (Beta 1.0)  
**Classification:** Core System Architecture Specification  
**Execution Environment:** Local Developer Machine (Node.js v20+, Python 3.12, Windows / macOS / Linux)

---

## 1. Executive System Overview

GhostFlow is a **local-first static analysis, API contract verification, database schema inspection, and evidence-grounded repair system** designed for modern fullstack applications. It bridges the gap between frontend client code (React, TypeScript, JavaScript) and backend service implementations (FastAPI, Express, SQLAlchemy, Alembic).

GhostFlow operates without executing untrusted project code. All analysis is performed via static Abstract Syntax Tree (AST) parsing, lexical pattern matching, schema graph construction, and causal dependency analysis.

```mermaid
graph TD
    subgraph ClientLayer["Developer Client & Presentation"]
        UI["React 18 Dashboard<br/>(Vite, TypeScript, Lucide Icons)"]
        Graph2D["2D Interactive DAG Flow<br/>(Canvas / SVG Flow)"]
        Graph3D["3D WebGL Orbit Canvas<br/>(Three.js / React Three Fiber)"]
        DiffView["Unified Diff & Evidence Viewer"]
    end

    subgraph ServiceLayer["Local Service Layer (FastAPI)"]
        API["FastAPI Local Server<br/>(Port 8000 / Dynamic Loopback)"]
        CORS["Hardened Dual-Mode CORS<br/>(Loopback Regex & Production Gate)"]
        AuthRouter["Supabase Auth & Session Router<br/>(PKCE Flow, Fail-Closed)"]
        HistoryDB["SQLite Scan History Store<br/>(Persistence, Scans & Compares)"]
    end

    subgraph CoreEngine["Static Analysis & Diagnostics Engine"]
        FEP["Frontend AST Parser<br/>(Babel / TS Compiler API)"]
        BEP["Backend AST Parser<br/>(Python ast / Express JS Parser)"]
        DBP["Database Schema Inspector<br/>(SQLAlchemy & Alembic Graph)"]
        OASP["OpenAPI Spec Cross-Validator<br/>(YAML / JSON Schema Parser)"]
        RuleEngine["Cross-Layer Contract Analyzer<br/>(41 Rules Across 8 Categories)"]
        RootCause["Causal Graph & Cascading Suppression"]
    end

    subgraph SafetyLayer["Transactional Repair & Safety Guard"]
        PropGen["Proposal Generator<br/>(SAFE_AUTOFIX_RULES Invariant)"]
        TxMgr["Repair Transaction Manager<br/>(Atomic Staging & Manifest)"]
        BackupStore[".ghostflow/backups/<br/>(Bit-for-Bit Immutable Backup)"]
        VerifEngine["Independent Verification Engine<br/>(Fresh Re-scan Comparison)"]
    end

    UI --> API
    Graph2D --> API
    Graph3D --> API
    DiffView --> API

    API --> CORS
    API --> AuthRouter
    API --> HistoryDB

    API --> CoreEngine
    FEP --> RuleEngine
    BEP --> RuleEngine
    DBP --> RuleEngine
    OASP --> RuleEngine
    RuleEngine --> RootCause

    RootCause --> PropGen
    PropGen --> TxMgr
    TxMgr --> BackupStore
    TxMgr --> VerifEngine
```

---

## 2. Component Specifications

### 2.1 React Frontend Dashboard
The user interface is built as a single-page React 18 application bundled with Vite. It features two primary operational modes:
1. **Interactive Marketing & Product Visualizer (`LandingPage.tsx`):**
   - 3D interactive hero canvas ([`HeroArchitecture3D.tsx`](file:///c:/Users/nimis/Downloads/ghostflow-mvp-v2/ghostflow/frontend/src/components/HeroArchitecture3D.tsx)) visualizing the 5-node distributed architecture (Frontend, API Gateway, Backend Services, Database, Contract Drift Node).
   - Animated ZenBrix sticky overlapping card stack demonstrating real-time lifecycle stages.
   - 3D Security Shield ([`SecurityShield3D.tsx`](file:///c:/Users/nimis/Downloads/ghostflow-mvp-v2/ghostflow/frontend/src/components/SecurityShield3D.tsx)) and 3D Inspection Engine ([`ArchitectureEngine3D.tsx`](file:///c:/Users/nimis/Downloads/ghostflow-mvp-v2/ghostflow/frontend/src/components/ArchitectureEngine3D.tsx)).
   - Responsive dark midnight theme (`#080c14`) and calm neutral light theme (`#f4f6fa`).
2. **Workspace Analyzer (`App.tsx`):**
   - Multi-category contract matrix dashboard displaying defects categorized by severity and rule type.
   - Side-by-side failure path inspector with syntax-highlighted source code evidence.
   - Safe Repair Assistant panel with unified diff viewer and approval controls.
   - Dual-mode architecture graph viewer (2D Flow and 3D WebGL Orbit).
   - Offline SQLite scan history browser and comparative regression diff viewer.

### 2.2 FastAPI Backend Service
The backend service ([`backend/api/main.py`](file:///c:/Users/nimis/Downloads/ghostflow-mvp-v2/ghostflow/backend/api/main.py)) runs locally via Uvicorn. Key responsibilities include:
- **Local Scanner Endpoints:** `/api/scan`, `/api/history`, `/api/history/compare`, `/api/repair/explain`, `/api/repair/propose`, `/api/repair/apply`, `/api/repair/rollback`.
- **Dual-Mode CORS Enforcement:** Allows dynamic loopback development origins (`localhost`, `127.0.0.1` on any port) during developer testing, but gates strictly to `GHOSTFLOW_ALLOWED_ORIGINS` when `GHOSTFLOW_ENV=production`.
- **Filesystem Security Boundary:** Enforces `_verify_allowed_project()` to ensure scanning and repair operations remain bounded within trusted directories (`GHOSTFLOW_ALLOWED_ROOTS`).

```mermaid
sequenceDiagram
    autonumber
    actor Dev as Developer (Browser)
    participant UI as Vite + React Workspace
    participant API as FastAPI Backend (main.py)
    participant Engine as Scanner Engine
    participant Store as SQLite & Backup Store

    Dev->>UI: Enters Project Path & clicks "Run scan"
    UI->>API: POST /api/scan { project_path }
    API->>API: Validate directory boundary (GHOSTFLOW_ALLOWED_ROOTS)
    API->>Engine: Run multi-parser static analysis
    Engine->>Engine: Parse frontend AST (Fetch / Axios calls)
    Engine->>Engine: Parse backend AST (Routes, Handlers, Params)
    Engine->>Engine: Inspect DB models (SQLAlchemy / Alembic)
    Engine->>Engine: Cross-validate contracts (41 diagnostic rules)
    Engine->>Engine: Build Causal Dependency Graph
    Engine-->>API: ScanReport (findings, stats, causal nodes)
    API->>Store: save_scan() -> SQLite DB
    API-->>UI: 200 OK (Report payload)
    UI-->>Dev: Reactive dashboard update (Matrix, Graph, Findings)
```

---

## 3. Core Engine Mechanics

### 3.1 AST-Based Analysis & Extraction
GhostFlow relies entirely on static Abstract Syntax Tree parsers:
- **Frontend Parser:** Scans `.ts`, `.tsx`, `.js`, and `.jsx` files. It identifies standard `fetch()`, `axios.get()`, `axios.post()`, custom API service wrappers, path strings, query parameters, request payload shapes, and TypeScript type declarations.
- **Backend Parser:** Analyzes Python ASTs (`ast` module) to extract FastAPI routers (`@router.get`, `@app.post`), handler parameters, path templates (`/api/items/{id}`), response models, and Pydantic schema schemas. For Express.js, it extracts JavaScript route definitions (`app.get`, `router.post`).
- **Database Schema Inspector:** Parses SQLAlchemy declarative base classes (`class Item(Base): ...`) and Alembic revision migration chains to detect column mismatches, missing migrations, and schema drift.

### 3.2 Cross-Layer Contract Detection
GhostFlow evaluates 41 deterministic rules across 8 major categories:
1. **API Contracts (`API001`–`API012`):** Missing routes, HTTP method mismatches, path parameter mismatches, request/response schema drift, missing query parameters, unauthenticated access.
2. **OpenAPI Cross-Validation (`OAS001`–`OAS006`):** Secondary specification drift detection against OpenAPI/Swagger specs.
3. **Backend Diagnostics (`BE001`–`BE003`):** Unresolved Python imports, missing handler arguments, missing module symbols.
4. **Frontend Diagnostics (`FE001`–`FE004`):** Broken imports, missing exports, un-interpolated parameter literals (`/api/users/:id`).
5. **Configuration Diagnostics (`CFG001`–`CFG004`):** Missing `.env.example` keys, hardcoded localhost URLs, incompatible CORS combinations.
6. **Cross-Layer Integration Diagnostics (`INT001`–`INT002`):** Base URL prefix drift (`/api/v1` vs `/`), unmatched WebSocket endpoints.
7. **Build & Manifest Diagnostics (`BLD001`–`BLD003`):** Missing `package.json` / `requirements.txt` dependencies, circular imports.
8. **Database Schema & Migration Diagnostics (`DB001`–`DB007`):** Unapplied Alembic revisions, column type discrepancies, missing foreign keys.

### 3.3 Root-Cause Analysis & Cascade Suppression
When an API contract breaks, multiple downstream errors often trigger simultaneously (e.g. a renamed backend route causes a 404 in frontend, missing response schema, and an unhandled client error).
GhostFlow constructs a **Causal Dependency Graph**:
- Root causes are classified as **Primary Defects** (e.g. backend route renamed).
- Secondary cascading symptoms are classified as **Derived Defects** and visually suppressed under the root cause.
- This prevents notification fatigue and guides the developer directly to the remediation point.

---

## 4. Transactional Repair Assistant & Safety Guarantees

### 4.1 Strict Safety Invariant
Automatic patch generation is restricted to a strictly bounded subset of verified deterministic rules:
```python
SAFE_AUTOFIX_RULES = frozenset({"API002", "API003", "API004"})
```
- **API002 (HTTP Method Mismatch):** Single-hunk replacement of frontend HTTP verb or backend decorator.
- **API003 (Path Parameter Name Mismatch):** Single-hunk parameter renaming to align frontend call with backend signature.
- **API004 (Path Parameter Type Mismatch):** Cast or type annotation correction.
- **All other rules (`API001`, `API005`–`API012`, etc.):** Classified as **Architectural Guidance**. Code is never automatically fabricated or guessed when multiple valid resolutions exist.

### 4.2 Explicit Developer Approval & Transaction Lifecycle
No file on disk is modified without explicit developer approval:

```mermaid
stateDiagram-v2
    [*] --> FindingSelected: Developer selects finding
    FindingSelected --> ProposalGenerated: Safe Repair Assistant loads proposal
    ProposalGenerated --> PendingReview: Proposal verified via AST
    
    PendingReview --> Rejected: Developer clicks "Reject Proposal"
    Rejected --> [*]: Rejection recorded with explanation

    PendingReview --> Approved: Developer clicks "Approve Repair Proposal"
    Approved --> BackupCreated: Server creates .ghostflow/backups/
    BackupCreated --> PatchApplied: Atomic file write executed
    PatchApplied --> FreshScanVerified: Automated re-scan of workspace
    
    FreshScanVerified --> RepairComplete: Verified (1 Resolved, 0 Regressions)
    FreshScanVerified --> ManualRollback: Regressions or conflict detected
    RepairComplete --> ManualRollback: Developer clicks "Roll back patch"
    
    ManualRollback --> Restored: File restored bit-for-bit from backup
    Restored --> [*]: Re-scan confirms baseline restored
```

1. **Backup Creation:** Before writing, a bit-for-bit backup of target files is saved in `.ghostflow/backups/bk_<timestamp>_<id>/` with an immutable `meta.json`.
2. **Transaction Manifest:** File modifications are logged in a transaction manifest.
3. **Independent Verification:** Immediately following patch application, a fresh static scan is run against the repository. The verification engine confirms that the targeted defect is resolved and that zero new regressions were introduced.
4. **1-Click Rollback:** If the developer rolls back, the backup is restored, timestamp conflict checks are evaluated, and another static scan verifies complete restoration.

---

## 5. Offline Persistence & Historical Comparison

- **SQLite Local Database:** GhostFlow persists scan reports, project configurations, and timestamps locally in SQLite (`ghostflow.db` / offline mode).
- **Historical Scan Comparator:** Developers can select any baseline historical scan and compare it against a newer scan. The comparator calculates:
  - Resolved Defects ($D_{\text{baseline}} \setminus D_{\text{current}}$)
  - Persistent Defects ($D_{\text{baseline}} \cap D_{\text{current}}$)
  - Newly Introduced Regressions ($D_{\text{current}} \setminus D_{\text{baseline}}$)

---

## 6. Architecture Visualizers: 2D DAG & 3D WebGL Orbit

GhostFlow provides dual-representation architecture visualization:
- **2D DAG Flow Canvas:** Implemented via SVG/HTML5 Canvas with automatic hierarchical layout (topological sort). Nodes represent frontend files, API routes, database tables, and external integrations. Edge lines indicate calls and schema associations.
- **3D WebGL Orbit Canvas:** Built with Three.js / React Three Fiber.
  - Nodes rendered as glowing 3D spheres positioned across orbital layers.
  - Node color palette follows the GhostFlow visual identity:
    - Frontend client nodes: **Electric Cyan** (`#00f0ff`)
    - API gateway & routes: **Ice Blue** (`#00a8ff`)
    - Backend services & handlers: **Lime Green** (`#b9f36b`)
    - Database models & schemas: **Restrained Violet** (`#a855f7`)
    - Contract drift / detected defects: **Vibrant Red** (`#f43f5e`)
  - Interactive camera controls allow orbit rotation, pan, zoom, and node click inspection.

---

## 7. Cloud Workspaces & GitHub Integration Boundary

- **Local-First Design:** By default, GhostFlow runs 100% offline. No source code or telemetry is transmitted to external servers.
- **Cloud Workspace (Optional):** Powered by Supabase Auth (PKCE flow). Allows teams to sync historical scan metrics and share read-only project scorecards across devices.
- **GitHub Read-Only Sandboxed Scanning:** When scanning public GitHub repositories (`https://github.com/...`), GhostFlow clones into an isolated temporary directory, runs static analysis, saves report metrics, and cleans up the sandbox. Remote analysis is strictly read-only; repair modifications and file writes are disabled.

