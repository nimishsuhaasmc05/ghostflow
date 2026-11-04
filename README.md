# GhostFlow MVP v2 — Local-First API Contract, Database Schema & Safe Repair Platform

[![Beta Release](https://img.shields.io/badge/Release-v0.4.0--Beta%201.0-cyan.svg)](https://github.com/your-org/ghostflow)
[![License](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](LICENSE)
[![Tests](https://img.shields.io/badge/Tests-597%20Passed-green.svg)](#17-test-instructions)
[![Frontend](https://img.shields.io/badge/Frontend-React%2018%20%2F%20Vite-61dafb.svg)](frontend/)
[![Backend](https://img.shields.io/badge/Backend-FastAPI%20%2F%20Python%203.12-009688.svg)](backend/)

GhostFlow is an evidence-backed, local-first static analyzer that detects API contract drift, parameter mismatches, and database schema discrepancies between frontend clients (**React, TypeScript, JavaScript**) and backend services (**FastAPI, Express, SQLAlchemy, Alembic**) before runtime. It generates deterministic code patches with human approval, enforces bit-for-bit rollback verification, and renders spatial 2D and 3D WebGL architecture graphs—all with zero execution of untrusted project code.

---

## Table of Contents
1. [GhostFlow Introduction](#1-ghostflow-introduction)
2. [Problem Statement](#2-problem-statement)
3. [Why GhostFlow Is Useful](#3-why-ghostflow-is-useful)
4. [Main Features](#4-main-features)
5. [How GhostFlow Works](#5-how-ghostflow-works)
6. [Technology Stack](#6-technology-stack)
7. [Architecture Overview](#7-architecture-overview)
8. [Installation Instructions](#8-installation-instructions)
9. [Backend Startup](#9-backend-startup)
10. [Frontend Startup](#10-frontend-startup)
11. [How to Scan a Project](#11-how-to-scan-a-project)
12. [How to Inspect Findings](#12-how-to-inspect-findings)
13. [How to Use the Repair Assistant](#13-how-to-use-the-repair-assistant)
14. [How Verification and Rollback Work](#14-how-verification-and-rollback-work)
15. [Security and Privacy](#15-security-and-privacy)
16. [Known Limitations](#16-known-limitations)
17. [Test Instructions](#17-test-instructions)
18. [Screenshots & Visual Evidence](#18-screenshots--visual-evidence)
19. [Future Scope & Roadmap](#19-future-scope--roadmap)

---

## 1. GhostFlow Introduction
Modern web applications are built across independent codebases: client-side single-page applications and backend microservices. While each repository may pass its own compiler checks, linters, and unit tests, the **integration contract** connecting them often breaks silently during daily development. 

GhostFlow provides continuous contract intelligence by parsing frontend and backend source code simultaneously. It identifies mismatched HTTP methods, missing endpoints, altered parameters, and drifted database models in milliseconds, directly on your local workstation.

---

## 2. Problem Statement
In fullstack software engineering, cross-layer integration failures remain one of the primary causes of runtime production incidents:
- **TypeScript cannot verify backend endpoints:** A TypeScript client calling `POST /api/orders` compiles successfully even if the backend route was refactored to `GET /api/orders` or renamed to `/api/v1/orders`.
- **Backend linters cannot verify client callers:** Python linters and Pydantic validators have no visibility into how frontend components structure request bodies.
- **Integration tests are slow and brittle:** End-to-end browser tests or integration environments often take minutes to spin up and only catch broken contracts late in the CI/CD pipeline.
- **Cascading alert fatigue:** A single route change frequently cascades into dozens of broken integration tests, obscuring the primary root cause.

---

## 3. Why GhostFlow Is Useful
- **Instant Local Feedback:** Runs in under 500ms on typical monorepos or fullstack folders without spinning up Docker containers or launching servers.
- **Zero Code Execution:** Completely static AST parsing ensures that untrusted or malicious repository code is never executed.
- **Evidence-Backed Citations:** Every defect is cited with exact filenames, line numbers, and syntax snippets for both frontend and backend.
- **Safe, Deterministic Autofix:** Provides unified diffs for deterministic fixes (such as HTTP method or parameter naming mismatches) with mandatory developer approval.
- **Instant Rollback Safety:** Creates automatic bit-for-bit backups before modifying any file, verifying restoration via independent static scans.
- **Spatial Architecture Insights:** Automatically renders 2D DAG flowcharts and 3D WebGL orbit models of your entire fullstack topology.

---

## 4. Main Features
1. **Cross-Layer Contract Analyzer (41 Rules Across 8 Categories):**
   - Core API contracts (`API001`–`API012`)
   - OpenAPI/Swagger cross-validation (`OAS001`–`OAS006`)
   - Backend diagnostics (`BE001`–`BE003`)
   - Frontend diagnostics (`FE001`–`FE004`)
   - Configuration & CORS validation (`CFG001`–`CFG004`)
   - Integration & WebSocket checks (`INT001`–`INT002`)
   - Build manifest checks (`BLD001`–`BLD003`)
   - Database schema & Alembic migration diagnostics (`DB001`–`DB007`)
2. **Causal Root-Cause Engine:** Groups cascading defects and isolates the primary breaking change.
3. **Safe Repair Assistant:** Bounded patch generator restricted by code invariant `SAFE_AUTOFIX_RULES = frozenset({"API002", "API003", "API004"})`.
4. **Independent Verification Engine:** Re-scans the repository post-repair to confirm contract resolution and verify zero introduced regressions.
5. **Interactive 2D & 3D WebGL Visualizers:** Toggle between a topological 2D DAG flow and an interactive 3D orbit model.
6. **Offline SQLite History & Scan Comparator:** Track contract drift over time and diff scans to inspect resolved vs introduced issues.
7. **Read-Only Sandboxed GitHub Scanning:** Safely inspect public repositories in ephemeral isolated workspaces.

---

## 5. How GhostFlow Works
GhostFlow operates as a deterministic static analysis pipeline:

```mermaid
flowchart LR
    A["Source Code (TS/React & Python/FastAPI)"] --> B["AST Parsers (Babel & Python ast)"]
    B --> C["Contract Matrix & Schema Graph"]
    C --> D["41 Diagnostic Rules"]
    D --> E["Causal Dependency Engine"]
    E --> F["Interactive UI & Verified Patch Generator"]
```

1. **Extraction:** Discovers frontend API call expressions (`fetch`, `axios`) and backend route declarations (`@router.get`, `@app.post`).
2. **Normalization:** Resolves parameter templates (e.g. `/users/{id}` vs `/users/:id`) and base path prefixes (`/api/v1`).
3. **Graph Construction:** Builds a bipartite graph connecting client callers to endpoint handlers and database models.
4. **Rule Evaluation:** Evaluates 41 deterministic rules to identify missing routes, method mismatches, and schema drift.
5. **Causal Suppression:** Distinguishes primary root causes from downstream cascading symptoms.
6. **Proposal & Verification:** Generates AST-verified patch diffs, applies backups upon explicit approval, and validates the repair with a fresh re-scan.

---

## 6. Technology Stack

### Frontend Dashboard
- **Framework:** React 18 / 19 with TypeScript
- **Build Tool:** Vite 8.3
- **2D Architecture Graph:** `@xyflow/react` (React Flow)
- **3D WebGL Orbit Canvas:** Three.js & React Three Fiber
- **Icons & Styling:** Lucide React & Modular CSS with CSS Variables
- **Testing:** Vitest & Playwright

### Backend Service & Engine
- **Web Framework:** FastAPI with Starlette
- **Server:** Uvicorn (ASGI)
- **Data Validation & Modeling:** Pydantic v2
- **Static AST Extraction:** Python standard library `ast`, `asttokens`, Babel/TypeScript regex grammar
- **Persistence:** SQLite3 embedded database
- **Testing:** Pytest & HTTPX TestClient

---

## 7. Architecture Overview
Detailed architectural documentation and component flow diagrams are maintained in [`docs/ARCHITECTURE.md`](file:///c:/Users/nimis/Downloads/ghostflow-mvp-v2/ghostflow/docs/ARCHITECTURE.md).

```text
+-------------------------------------------------------------+
|               React 18 Dashboard (Vite SPA)                 |
|  - Multi-Category Matrix      - 2D DAG Flow Graph           |
|  - Side-by-Side Evidence      - 3D WebGL Orbit Canvas       |
|  - Safe Repair Assistant      - SQLite History Comparator   |
+------------------------------+------------------------------+
                               | HTTP (Strictly Localhost)
                               v
+-------------------------------------------------------------+
|              FastAPI Local Service (Port 8000)              |
|  - Hardened Dual-Mode CORS    - Path Traversal Boundary     |
|  - SQLite History Engine      - Transaction Manager         |
+------------------------------+------------------------------+
                               |
                               v
+-------------------------------------------------------------+
|                 Core Static Engine & Parsers                |
|  - Frontend TS/JS AST Parser  - Backend Python/Express AST  |
|  - SQLAlchemy/Alembic Models  - OpenAPI Spec Cross-Validator|
|  - 41 Diagnostic Rules        - Causal Root-Cause Engine    |
+-------------------------------------------------------------+
```

---

## 8. Installation Instructions
Comprehensive installation and troubleshooting steps are available in [`docs/INSTALLATION.md`](file:///c:/Users/nimis/Downloads/ghostflow-mvp-v2/ghostflow/docs/INSTALLATION.md).

### Quick Install (Windows PowerShell)
```powershell
# 1. Clone repository
git clone https://github.com/your-org/ghostflow.git
cd ghostflow

# 2. Set up Python virtual environment
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt

# 3. Install frontend dependencies
cd frontend
npm install
cd ..
```

### Quick Install (macOS / Linux)
```bash
# 1. Clone repository
git clone https://github.com/your-org/ghostflow.git
cd ghostflow

# 2. Set up Python virtual environment
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# 3. Install frontend dependencies
cd frontend
npm install
cd ..
```

---

## 9. Backend Startup
In your first terminal (with the virtual environment activated):
```bash
python -m uvicorn backend.api.main:app --port 8000 --host 127.0.0.1 --reload
```
Verify backend health:
```bash
curl http://127.0.0.1:8000/api/health
# Returns: {"status":"ok","service":"ghostflow-local-scanner"}
```

---

## 10. Frontend Startup
In a second terminal:
```bash
cd frontend
npm run dev
```
Open your browser at **[http://localhost:5173/#workspace](http://localhost:5173/#workspace)**. The backend pill in the topbar will display **Connected**.

---

## 11. How to Scan a Project
1. In the workspace header, locate the **Scan a local project** form.
2. Enter the path to your fullstack project (e.g. `./fixtures/demo-project`).
   - *Tip: Click **Run demo project** to immediately scan the embedded test fixture.*
3. (Optional) Provide a path to an OpenAPI specification file or leave **Auto-detect specification** checked.
4. Click **Run scan** (or press Enter).
5. The scan finishes in milliseconds, reactively updating the finding matrix, stats, and graph.

---

## 12. How to Inspect Findings
1. The **Findings Panel** lists detected issues grouped by rule and severity.
2. Click any finding (e.g. `[API002] HTTP Method Mismatch`).
3. The right-hand panel displays:
   - **Severity & Confidence:** (e.g. `high severity`, confidence `0.95`).
   - **Recommendation:** Clear remedial action.
   - **Source Evidence:** Frontend file and line number side-by-side with backend endpoint declaration and line number.
   - **Causal Analysis:** Expected behavior vs actual behavior.

---

## 13. How to Use the Repair Assistant
For deterministic, autofixable defects (`API002`, `API003`, `API004`):
1. Select the defect and click the **Safe Repair Assistant** tab in the right panel.
2. Review the **Proposed patch preview** and unified diff viewer.
3. If you reject the proposal, click **Reject Proposal** and optionally enter a reason.
4. If you approve the proposal, click **Approve & apply patch**.

---

## 14. How Verification and Rollback Work
- **Automatic Backup:** When applying a patch, GhostFlow writes an exact copy of the target file to `.ghostflow/backups/bk_<timestamp>_<id>/`.
- **Independent Verification:** GhostFlow immediately triggers an automated static re-scan. The verification banner confirms:
  `Static scan verification report · ✓ Applied (Resolved: 1, Still Existing: 4, New: 0)`.
- **1-Click Rollback:** Click **Roll back patch** at any time. GhostFlow restores the original file bit-for-bit from backup and runs a fresh scan to confirm the baseline state is restored.

---

## 15. Security and Privacy
Detailed security architecture is documented in [`docs/SECURITY_AND_LIMITATIONS.md`](file:///c:/Users/nimis/Downloads/ghostflow-mvp-v2/ghostflow/docs/SECURITY_AND_LIMITATIONS.md).
- **100% Local-First:** No source code is sent to cloud servers by default.
- **Directory Traversal Defense:** Scans are strictly restricted to paths authorized under `GHOSTFLOW_ALLOWED_ROOTS`.
- **Strict Repair Invariant:** Only 3 verified deterministic rules can generate patches (`SAFE_AUTOFIX_RULES = frozenset({"API002", "API003", "API004"})`). Architectural defects are strictly diagnostic.
- **Dual-Mode CORS:** Hardened loopback regex for development; dynamic loopback is disabled in production cloud deployments.
- **Remote Repositories Read-Only:** Public GitHub scans execute in isolated temporary folders with repair operations disabled.

---

## 16. Known Limitations
- **Frontend-Only Codebases:** Standalone React apps without local backend route files require an OpenAPI/Swagger specification (`openapi.json`) for contract extraction.
- **Dynamic Runtime URLs:** Endpoints constructed via complex runtime string concatenation (e.g. `api.get(computeUrl(id))`) cannot be statically determined without static annotations.
- **Windows Symlinks:** Symlinks are safely ignored on Windows to prevent privilege exceptions without Developer Mode.
- **Real-World Empirical Accuracy:** While scoring 100% precision on controlled synthetic fixtures, empirical testing on unfamiliar real-world repositories demonstrates **93.5% Precision, 90.6% Recall, and 0.92 F1**.

---

## 17. Test Instructions
To execute the automated regression test battery:

```bash
# 1. Backend regression suite (597 tests)
pytest -q

# 2. CORS security test battery (7 tests)
python -m pytest tests/test_cors_security.py -v

# 3. Frontend Vitest component suite (90 tests)
cd frontend
npm test
cd ..

# 4. Production Web Bundle Build
cd frontend
npm run build
cd ..
```

---

## 18. Screenshots & Visual Evidence

| View | Screenshot Reference | Description |
| :--- | :--- | :--- |
| **Workspace Overview** | [`frontend/screenshots/beta_hardening/workflow_A1_local_scan_completed.png`](file:///c:/Users/nimis/Downloads/ghostflow-mvp-v2/ghostflow/frontend/screenshots/beta_hardening/workflow_A1_local_scan_completed.png) | Compact project bar, defect matrix, and category pills |
| **Evidence Inspection** | [`frontend/screenshots/beta_hardening/workflow_A2_finding_source_evidence.png`](file:///c:/Users/nimis/Downloads/ghostflow-mvp-v2/ghostflow/frontend/screenshots/beta_hardening/workflow_A2_finding_source_evidence.png) | Side-by-side frontend vs backend source code lines |
| **Safe Repair Diff** | [`frontend/screenshots/beta_hardening/workflow_B1_repair_proposal_diff.png`](file:///c:/Users/nimis/Downloads/ghostflow-mvp-v2/ghostflow/frontend/screenshots/beta_hardening/workflow_B1_repair_proposal_diff.png) | Unified diff preview with explicit human approval controls |
| **Verified Patch Banner**| [`frontend/screenshots/beta_hardening/workflow_B4_patch_applied_verified.png`](file:///c:/Users/nimis/Downloads/ghostflow-mvp-v2/ghostflow/frontend/screenshots/beta_hardening/workflow_B4_patch_applied_verified.png) | Static re-scan verification report and rollback button |
| **2D DAG Architecture**| [`frontend/screenshots/beta_hardening/workflow_C1_2d_architecture_graph.png`](file:///c:/Users/nimis/Downloads/ghostflow-mvp-v2/ghostflow/frontend/screenshots/beta_hardening/workflow_C1_2d_architecture_graph.png) | Interactive topological graph connecting clients and endpoints |
| **3D WebGL Orbit Canvas**| [`frontend/screenshots/beta_hardening/workflow_C2_3d_architecture_orbit.png`](file:///c:/Users/nimis/Downloads/ghostflow-mvp-v2/ghostflow/frontend/screenshots/beta_hardening/workflow_C2_3d_architecture_orbit.png) | Spatial WebGL model with illuminated nodes and camera controls |
| **Scan History Compare**| [`frontend/screenshots/beta_hardening/workflow_D2_scans_compared.png`](file:///c:/Users/nimis/Downloads/ghostflow-mvp-v2/ghostflow/frontend/screenshots/beta_hardening/workflow_D2_scans_compared.png) | Historical delta comparison between baseline and target scans |

---

## 19. Future Scope & Roadmap
- **v0.5.0:** Support for Next.js App Router server actions and NestJS backend decorators.
- **v0.6.0:** GraphQL schema and query contract drift extraction.
- **v0.7.0:** Native IDE extensions for VS Code and JetBrains IDEs providing inline contract diagnostics.
- **v1.0.0:** GitHub Action & GitLab CI integration for automated Pull Request quality gating.

---

## Additional Documentation
- [System Architecture Specification](docs/ARCHITECTURE.md)
- [Installation & Setup Guide](docs/INSTALLATION.md)
- [Live Demonstration Script (7-10 Min)](docs/DEMO_GUIDE.md)
- [External Developer Testing Guide](docs/EXTERNAL_TESTING.md)
- [Security Model & Known Limitations](docs/SECURITY_AND_LIMITATIONS.md)
- [Beta Release Packaging Checklist](docs/BETA_RELEASE_CHECKLIST.md)
