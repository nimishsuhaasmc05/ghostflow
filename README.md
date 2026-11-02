# GhostFlow v0.4.0 — Local-First API Contract, Database Schema & GitHub PR Intelligence Platform

GhostFlow is an evidence-backed, local-first API contract analyzer, database schema inspector, GitHub Pull Request quality gate, and safe repair assistant for **React / TypeScript** frontends and **FastAPI / Express / Python / SQLAlchemy** backends. It detects cross-layer integration gaps, parameter mismatches, database schema drift, and configuration discrepancies statically before runtime, discovers multi-root monorepos, resolves TypeScript path aliases, performs Git-aware change impact analysis, delivers an interactive 3D WebGL architecture visualization, and publishes in-place deduplicated PR diagnostic reports with zero execution of untrusted project code.

---

## Architecture Overview

```
                                      +-----------------------------------+
                                      |     Vite + React Dashboard        |
                                      |  (Overview, Matrix, 2D Graph,     |
                                      |   Change Impact, Verification)    |
                                      +-----------------+-----------------+
                                                        |  HTTP (Strictly Localhost)
                                                        v
                                      +-----------------------------------+
                                      |    FastAPI Local Backend Service  |
                                      |    (backend/api/main.py, Port 8000)
                                      +-----------------+-----------------+
                                                        |
                         +------------------------------+------------------------------+
                         |                              |                              |
                         v                              v                              v
             +----------------------+       +----------------------+       +----------------------+
             |   Frontend Parser    |       |    Backend Parser    |       |   Database Inspector |
             | TypeScript / Babel   |       | Python AST Extractor |       | SQLAlchemy & Alembic |
             | (Fetch, Axios, etc.) |       | (FastAPI, Express)   |       | Schema & Rev Graph   |
             +-----------+----------+       +-----------+----------+       +-----------+----------+
                         |                              |                              |
                         +------------------------------+------------------------------+
                                                        |
                                                        v
                                      +-----------------------------------+
                                      |   Cross-Layer Contract Analyzer   |
                                      |  41 Rules Across 8 Categories     |
                                      +-----------------+-----------------+
                                                        |
                         +------------------------------+------------------------------+
                         |                              |                              |
                         v                              v                              v
             +----------------------+       +----------------------+       +----------------------+
             |  Root-Cause Engine   |       |  Change Impact &     |       |  Transaction Engine  |
             | Cascade Suppression  |       |  Independent Verify  |       | Atomic File Staging, |
             | Primary vs Derived   |       | Git Diff Propagation |       | Journal, & Rollback  |
             +----------------------+       +----------------------+       +----------------------+
```

### Supported Detection Rules (41 Rules Across 8 Categories)

GhostFlow implements **41 deterministic diagnostic rules** covering API contracts, OpenAPI cross-validation, backend diagnostics, frontend diagnostics, environment configuration, cross-layer integration drift, build manifests, and database schema alignment:

#### 1. Core API Contract Rules (API001 – API012)
| Rule ID | Severity | Description | Autofixable | Category |
| :--- | :--- | :--- | :---: | :--- |
| **API001** | High | No matching backend route for frontend API call | No (Diagnostic-only) | Missing Route |
| **API002** | High | HTTP method mismatch (e.g. `GET` vs `POST`, `PATCH` vs `PUT`) | **Yes** | Method Mismatch |
| **API003** | Medium | Path parameter name mismatch (e.g. `{userId}` vs `{user_id}`) | **Yes** | Path Parameter |
| **API004** | High | Path parameter type mismatch (e.g. `string` vs `int`) | **Yes** | Path Parameter |
| **API005** | High | Request payload missing required backend field | No (Diagnostic-only) | Schema Drift |
| **API006** | High | Request payload field type mismatch | No (Diagnostic-only) | Schema Drift |
| **API007** | High | Response payload missing expected frontend field | No (Diagnostic-only) | Schema Drift |
| **API008** | High | Response payload field type mismatch | No (Diagnostic-only) | Schema Drift |
| **API009** | Medium | Request/response payload optionality or nullability mismatch | No (Diagnostic-only) | Schema Drift |
| **API010** | Medium | Duplicate backend route declarations | No (Diagnostic-only) | Ambiguous Route |
| **API011** | Medium | Missing required query parameter in frontend call | No (Diagnostic-only) | Query Parameters |
| **API012** | High | Secured backend endpoint called without authentication header | No (Diagnostic-only) | Authentication |

#### 2. OpenAPI Cross-Validation Rules (OAS001 – OAS006)
When an OpenAPI specification is provided or auto-detected, GhostFlow cross-validates it as secondary contract evidence (all diagnostic-only):
- **OAS001**: Frontend call missing from OpenAPI specification.
- **OAS002**: Specification operation not implemented in backend.
- **OAS003**: HTTP method disagreement with OpenAPI specification.
- **OAS004**: Backend request schema missing field required by specification.
- **OAS005**: Backend response schema missing field documented in specification.
- **OAS006**: Path parameter naming inconsistency with specification.

#### 3. Backend Diagnostics (BE001 – BE003)
- **BE001**: Unresolved local Python import (broken relative path or missing module).
- **BE002**: Missing symbol imported from local Python module.
- **BE003**: Path parameter in backend route not declared in handler function parameters.

#### 4. Frontend Diagnostics (FE001 – FE004)
- **FE001**: Unresolved frontend local import (missing file or case-sensitivity mismatch in JS/TS).
- **FE002**: Missing named export imported by frontend file.
- **FE003**: Missing default export in imported frontend file.
- **FE004**: Un-interpolated path parameter placeholder in frontend API call (e.g. `/api/users/:id`).

#### 5. Configuration Diagnostics (CFG001 – CFG004)
- **CFG001**: Environment variable declaration drift (detects keys accessed via `process.env` or `os.environ` absent from `.env.example`).
- **CFG002**: Hardcoded development URL (`http://localhost:...` or `http://127.0.0.1:...`) in frontend application source code.
- **CFG003**: Incompatible CORS configuration (wildcard origin combined with credentials).
- **CFG004**: Missing TypeScript configuration (`tsconfig.json`).

#### 6. Cross-Layer Integration Diagnostics (INT001 – INT002)
- **INT001**: API base path prefix drift (detects when frontend call paths and backend routes differ only by a common prefix like `/api`, `/api/v1`, `/v1`).
- **INT002**: Unmatched WebSocket endpoint (frontend initiates WebSocket connection to path with no matching backend WebSocket handler).

#### 7. Build & Dependency Diagnostics (BLD001 – BLD003)
- **BLD001**: Missing package manifest or dependency specification in `package.json`.
- **BLD002**: Missing / undeclared dependency in requirements manifest.
- **BLD003**: Circular or unused module dependency in project structure.

#### 8. Database Schema Diagnostics (DB001 – DB007)
Pure static analysis of SQLAlchemy Declarative models and Alembic migrations without executing project code:
- **DB001**: Model table missing in Alembic migrations.
- **DB002**: Model column missing in Alembic migration table.
- **DB003**: Column type discrepancy between model definition and migration schema.
- **DB004**: Column nullability or default value conflict.
- **DB005**: Foreign key definition targets nonexistent table or column.
- **DB006**: Foreign key column lacks an index in both model and migration.
- **DB007**: Broken or orphaned Alembic migration revision chain.

---

### Strict Automatic Repair Allowlist

To protect codebase integrity and prevent accidental code corruption, GhostFlow strictly separates diagnostic rules from automatic repair generation:
- **Exact Allowlist**: `SAFE_AUTOFIX_RULES = frozenset({"API002", "API003", "API004"})`.
- **Diagnostic-Only Rules**: All other 38 rules (`API001`, `API005`–`API012`, `OAS001`–`OAS006`, `BE001`–`BE003`, `FE001`–`FE004`, `CFG001`–`CFG004`, `INT001`–`INT002`, `BLD001`–`BLD003`, `DB001`–`DB007`) provide actionable human-readable explanations, evidence snippets, and recommendations, but **never generate automatic patches**.
- **Enforced Boundary**: The backend repair endpoint (`POST /api/repair/apply`) rejects any proposal outside `SAFE_AUTOFIX_RULES` with `HTTP 400 Bad Request`. Database schema changes require developer-authored migrations and are strictly excluded from automated patching.

---

## Security & Privacy Design

> [!CAUTION]
> **CRITICAL SECURITY NOTICE — LOCALHOST-ONLY EXECUTION**
> GhostFlow's backend contains file modification and patch rollback endpoints (`/api/repair/apply`, `/api/repair/rollback`) designed solely for local developer workstation use with explicit human approval.
> The backend server **MUST REMAIN BOUND TO `127.0.0.1` (localhost)** and **MUST NOT BE PUBLICLY EXPOSED** to the internet, 0.0.0.0, or untrusted shared networks without an authenticated reverse proxy.

GhostFlow is engineered from the ground up for strict privacy and local execution:

1. **Zero External Telemetry or Network Transmission**:
   - Source code, ASTs, and scan reports **never leave your local machine**.
   - No cloud LLMs, remote telemetry, or external analytics are contacted.
   - All network traffic is strictly bound to `localhost` / `127.0.0.1`.
2. **Project-Root Allowlists & Path Traversal Protections**:
   - Requests are validated against `GHOSTFLOW_ALLOWED_ROOTS` (defaults to the working directory).
   - Rejects path traversal (`..`), absolute path escapes, null bytes (`\0`), and symlink escapes.
3. **Safe File Handling & Repair Guarantees**:
   - **Never executes project code**: Analysis is 100% static AST parsing.
   - **Read-only preview**: Proposing repairs generates a unified diff and preview without touching files.
   - **Explicit user approval**: Files are modified only upon explicit approval requests.
   - **Stale-source protection**: Cryptographic SHA-256 hash checks reject patch application if the file changed on disk after proposal generation.
   - **Atomic backup & rollback**: Full file backups are created before modifications, allowing 1-click byte-for-byte rollback.
4. **Safe OpenAPI Parsing**:
   - Strict 10 MB maximum file size prevents memory exhaustion.
   - YAML files are parsed strictly via `yaml.safe_load()`.
   - Circular `$ref` pointers are bounded (recursion depth limit of 15).
   - Remote external URI references (`http://...`) are rejected.
5. **Persistent History Storage**:
   - Stored in a local SQLite database (`~/.ghostflow/history.db` or configured `GHOSTFLOW_HISTORY_DB`).
   - All queries use parameterized statements (`?`) to prevent SQL injection.
   - Scan IDs and Backup IDs are validated against strict regex character sets.

---

## Clean Setup & Installation Guide

### System Prerequisites & Supported Operating Systems
GhostFlow is engineered for cross-platform local developer environments. Supported operating systems:
- **Windows**: Windows 10 or 11 (PowerShell 5.1/7+ or Command Prompt `cmd.exe`).
- **macOS**: macOS 12 Monterey, 13 Ventura, 14 Sonoma, 15 Sequoia (Apple Silicon M-series & Intel x86_64).
- **Linux**: Ubuntu 20.04+, Debian 11+, Fedora 38+, Arch Linux, and other modern distributions.

**Required Software Runtimes:**
- **Python**: 3.10, 3.11, or 3.12 (standard CPython). Verify with `python --version` or `python3 --version`.
- **Node.js**: v18.0.0+ (Tested on Node 20 LTS and 24 LTS). Verify with `node -v`.
- **npm**: v9.0.0+. Verify with `npm -v`.
- **Modern Web Browser**: Google Chrome, Chromium, Microsoft Edge, Mozilla Firefox, or Apple Safari.

---

### Step-by-Step Installation

#### 1. Backend Installation & Virtual Environment Setup

From the repository root (`ghostflow`):

**Windows (PowerShell):**
```powershell
# Create virtual environment
python -m venv .venv

# Activate virtual environment
.\.venv\Scripts\Activate.ps1
# (If script execution is disabled, run: Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass)

# Install dependencies and editable scanner package
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
python -m pip install -e .\backend\scanner
```

**Windows (Command Prompt `cmd.exe`):**
```cmd
python -m venv .venv
call .venv\Scripts\activate.bat
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
python -m pip install -e backend\scanner
```

**Linux / macOS (Bash or Zsh):**
```bash
# Create virtual environment
python3 -m venv .venv

# Activate virtual environment
source .venv/bin/activate

# Install dependencies and editable scanner package
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
python -m pip install -e ./backend/scanner
```

#### 2. Frontend Setup

From the repository root:

```bash
cd frontend
npm install
cd ..
```
*(On Windows systems where PowerShell restricts `.ps1` execution, invoke npm via `cmd /c npm install` or run in Command Prompt).*

---

## Configuration & Environment Variables

GhostFlow comes with a reference configuration template: [`.env.example`](file:///c:/Users/nimis/Downloads/ghostflow-mvp-v2/ghostflow/.env.example). You can copy it to `.env` if custom overrides are needed:

```bash
cp .env.example .env
```

| Variable | Default Value | Description & Security Boundary |
| :--- | :--- | :--- |
| `GHOSTFLOW_ALLOWED_ROOTS` | Current working directory (`pwd`) | **Crucial Security Boundary.** Semicolon-separated (Windows) or colon-separated (POSIX) list of directory roots that GhostFlow is permitted to scan or modify. Any scan or repair request targeting paths outside these roots is rejected with `HTTP 403 Forbidden`. |
| `GHOSTFLOW_HISTORY_DIR` | `~/.ghostflow` | Base directory on the host machine where the persistent SQLite scan database and file repair backups are stored. |
| `GHOSTFLOW_HISTORY_DB` | `~/.ghostflow/history.db` | Explicit file path for the SQLite history database. Parameterized SQL queries prevent injection. |
| `VITE_GHOSTFLOW_API` | `http://127.0.0.1:8000` | Target URL where the Vite frontend communicates with the FastAPI scanner backend. |

> [!SECURITY NOTE]
> Never commit `.env` files containing secrets or project credentials. GhostFlow never transmits source code over the network; all network traffic is strictly bound to local loopback (`127.0.0.1`).

---

## Running GhostFlow

### 1. Start the Backend API Server

Start the local FastAPI service on port 8000. Ensure `GHOSTFLOW_ALLOWED_ROOTS` includes the projects you intend to scan:

**Windows (PowerShell):**
```powershell
$env:GHOSTFLOW_ALLOWED_ROOTS = (Get-Location).Path
.\.venv\Scripts\uvicorn backend.api.main:app --host 127.0.0.1 --port 8000 --reload
```

**Windows (Command Prompt):**
```cmd
set GHOSTFLOW_ALLOWED_ROOTS=%cd%
.venv\Scripts\uvicorn backend.api.main:app --host 127.0.0.1 --port 8000 --reload
```

**Linux / macOS (Bash / Zsh):**
```bash
export GHOSTFLOW_ALLOWED_ROOTS="$(pwd)"
uvicorn backend.api.main:app --host 127.0.0.1 --port 8000 --reload
```

#### Checking Backend Health
Verify the backend is responsive by querying the health endpoint:
```bash
curl http://127.0.0.1:8000/api/health
```
Expected response:
```json
{"status":"ok","service":"ghostflow-local-scanner"}
```

---

### 2. Start the Frontend Dashboard

In a separate terminal window:

```bash
cd frontend
npm run dev
```
*(On Windows, `cmd /c npm run dev` if PowerShell scripts are disabled).*

Open the printed URL in your web browser:
- **Interactive UI**: [http://localhost:5173](http://localhost:5173)
- **Direct Workspace View**: [http://localhost:5173#workspace](http://localhost:5173#workspace)
- **Direct Historical Archive**: [http://localhost:5173#history](http://localhost:5173#history)

#### Running in Production Mode (Optimized Build):
```bash
cd frontend
npm run build
npm run preview
```
The production preview server will be accessible at [http://localhost:4173](http://localhost:4173).

---

## How to Select a Project Directory for Scanning

1. **Enter Project Path**:
   In the dashboard scan form, specify the project directory path.
   - **Relative paths** (e.g., `./fixtures/demo-project`) resolve against the backend server's working directory.
   - **Absolute paths** (e.g., `C:\Users\username\projects\my-app` or `/home/user/projects/my-app`) are fully supported.
   - *Security Requirement*: The path must reside inside one of the directories configured in `GHOSTFLOW_ALLOWED_ROOTS`.
2. **Optional OpenAPI Specification**:
   - Provide an explicit path to an OpenAPI / Swagger file (`.json`, `.yaml`, or `.yml`), or
   - Leave **"Auto-detect OpenAPI spec"** checked to discover conventional specs automatically (`openapi.json`, `openapi.yaml`, `swagger.json`, `docs/openapi.json`, etc.).
3. **Execute Scan**:
   Click **"Run Scan"** or **"Analyze API Contract"**.
4. **Inspect Findings & Dependency Graph**:
   - Filter by **Source Code Findings** (API001–API010) or **OpenAPI Disagreements** (OAS001–OAS006).
   - Click any finding node to view source line evidence, confidence scoring, and root-cause explanations.
5. **Apply Safe Repairs**:
   - Click **"Propose Safe Repair"** to view a surgical unified diff preview. No files on disk are modified until you click **"Apply Repair (Explicit Approval)"**.
   - If needed, restore original source files at any time via 1-click **Rollback**.

---

## Standalone CLI (Headless & CI/CD Scanning)

For terminal-first workflows, git pre-commit hooks, or continuous integration pipelines, GhostFlow includes a standalone CLI that executes without starting a browser or web server.

### CLI Usage:
```bash
# Scan a project in human-readable text format
ghostflow fixtures/demo-project

# Or run via Python module directly:
python -m ghostflow.cli fixtures/demo-project

# Output machine-readable JSON:
ghostflow fixtures/demo-project --format json

# Cross-validate against an explicit OpenAPI specification:
ghostflow fixtures/cloud-platform-portal --openapi fixtures/cloud-platform-portal/openapi.json

# Fail with non-zero exit code (1) if contract findings exist (ideal for CI/CD):
ghostflow fixtures/demo-project --fail-on-findings
```

### CLI Command Options:
| Flag | Description |
| :--- | :--- |
| `project_path` | Positional argument: path to directory to scan (default: current directory `.`) |
| `--openapi <path>` | Path to OpenAPI / Swagger JSON or YAML specification file |
| `--no-auto-detect-openapi` | Disable automatic discovery of conventional OpenAPI specification files |
| `--format [text\|json]` | Output format (`text` default, or `json`) |
| `--fail-on-findings` | Exit with code `1` if any contract mismatches or OpenAPI disagreements are detected; exit `0` if clean |

---

## Evaluation of Distribution Options

When packaging GhostFlow for external developer distribution, three primary distribution options were evaluated:

| Distribution Option | Setup Complexity | Developer Experience | Security & Filesystem Handling | Recommended Release |
| :--- | :--- | :--- | :--- | :---: |
| **1. Local Development Setup** | Low (Python 3.10+ & Node 18+) | **Highest**: Full interactive React Flow graph, diff preview, 1-click approvals, byte-for-byte rollback. | **Safest**: Native filesystem access without container bind-mount UID/GID permission conflicts. Strict localhost loopback (`127.0.0.1`). | **Recommended First Release** |
| **2. Standalone Python CLI** | Lowest (`pip install -e backend/scanner`) | **High for CI/CD**: Immediate text/JSON reports, exit codes, zero frontend dependencies. | **Safe**: Pure static Python AST analysis, respects local user file permissions. | **Complementary Tool** (Included) |
| **3. Docker Compose** | Medium-High (Requires Docker Desktop / daemon) | **Mixed**: Single command startup, but web UI cannot easily browse host paths without complex volume mounts. | **Complex**: Host filesystem mounts (`-v /path:/workspace`) can cause permission issues on Windows/macOS. Binding `0.0.0.0` exposes repair endpoints across local networks without authentication. | Future / Advanced Only |

### Recommendation Rationale
The **Local Development Setup** is recommended as the primary first release for GhostFlow because:
1. **Interactive Experience**: GhostFlow is primarily an interactive developer assistant designed to visualize cross-layer contracts and review surgical diffs with explicit human approval.
2. **Native Host Filesystem Access**: Contract repair requires atomic backups (`.ghostflow/backups`) and cryptographic SHA-256 validation against files actively edited by the developer. Running natively eliminates Docker bind-mount latency, stale inode caching, and Windows/Linux file permission mismatches.
3. **Zero Container Overhead**: Target users are TypeScript and Python developers who already maintain local Python and Node environments.
4. **Strict Security Posture**: Running locally on `127.0.0.1` ensures that file repair endpoints and scanner APIs are never inadvertently exposed to local network neighbors.

*(Note: Docker runtime validation could not be executed on the validation test machine because the Docker engine / CLI was not installed in this environment. Therefore, local installation and CLI execution remain the tested and supported distribution methods).*

---

## Preserving Security & Boundaries

1. **Localhost Only**: Backend endpoints bind strictly to `127.0.0.1` and reject cross-origin requests outside `localhost:5173` and `localhost:4173`.
2. **Path Traversal Defense**: All target project paths and OpenAPI paths are validated against `GHOSTFLOW_ALLOWED_ROOTS`. Symlink escapes, null bytes (`\0`), and parent directory traversal (`..`) are blocked with `HTTP 403`.
3. **No Project Execution**: GhostFlow never imports or executes scanned Python or JavaScript code. All parsing is pure static AST analysis.
4. **Stale Source Protection**: Before applying any repair patch, the target file's current SHA-256 hash is compared against the proposal hash. Stale modifications are rejected with `HTTP 409 Conflict`.
5. **No Embedded Secrets**: Never bake tokens or credentials into images or committed environment files.

---

## Common Startup & Configuration Errors (Troubleshooting)

| Symptom / Error | Root Cause | Solution |
| :--- | :--- | :--- |
| **`403 Forbidden: Project path is outside GHOSTFLOW_ALLOWED_ROOTS`** | Scanned path is outside the allowed directory tree. | Set `GHOSTFLOW_ALLOWED_ROOTS` to the parent folder containing your projects before starting `uvicorn` (e.g. `$env:GHOSTFLOW_ALLOWED_ROOTS = "C:\Users\username\projects"`). |
| **`409 Conflict: Target file was modified on disk`** | The file was edited externally between patch proposal and user approval. | Run a fresh scan to generate an updated patch proposal with current line numbers and content hashes. |
| **PowerShell script execution disabled (`PSSecurityException`)** | Windows default execution policy restricts `.ps1` script execution. | Run `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass` in your PowerShell window, or run npm commands via `cmd /c npm <command>`. |
| **`Program 'pip.exe' failed to run: Application Control policy`** | Windows Application Control restricts running binary `pip.exe` in virtual environments. | Run pip via Python directly: `python -m pip install -r requirements.txt`. |
| **`Connection Refused` on scan request** | Backend API is not running on port 8000. | Verify that `uvicorn` is running and reachable at `http://localhost:8000/api/health`. |
| **`EADDRINUSE: address already in use` (Port 8000 or 5173)** | Another service is using port 8000 or 5173. | Stop the conflicting process, or run uvicorn on an alternate port (`--port 8001`) and pass `VITE_GHOSTFLOW_API=http://127.0.0.1:8001 npm run dev`. |
| **`ModuleNotFoundError: No module named 'ghostflow'`** | Scanner package not installed in editable mode in active `.venv`. | Activate your virtual environment and run `python -m pip install -e ./backend/scanner`. |

---

## Automated Demonstration Workflow

GhostFlow includes an automated 7-step demonstration script verifying the entire detection, repair, and rollback lifecycle on an isolated disposable fixture:

```bash
python scripts/demo_walkthrough.py
```

### The 7-Step Lifecycle:
1. **Contract Mismatch Detection**: Discovers `API003` parameter mismatch (`userId` vs `user_id`) in `fixtures/demo-project`.
2. **Evidence & Root-Cause Explanation**: Extracts source lines, expected vs. actual parameter definitions, and 82% confidence scoring.
3. **Proposed Repair & Unified Diff**: Generates a unified diff previewing the exact TypeScript parameter rename.
4. **Explicit Approval Requirement**: Verifies that source files on disk remain strictly unmodified until explicit approval is sent.
5. **Verification by Fresh Scan**: Applies the patch, runs an automated rescan, and confirms finding count drops from 4 to 3.
6. **Safe Rollback**: Restores the original file byte-for-byte from the automatic backup ID and confirms the finding returns.
7. **Historical Comparison**: Compares the pre-repair and post-repair scans in SQLite, confirming 1 resolved finding and 0 regressions.

---

## Running the Complete Test Suites

### 1. Complete Python Backend Test Suite (490 Tests across 27 Test Files)
Runs all rule tests, AST extractors, root-cause engine, multi-hunk proposal generation, HMAC signing security, atomic transaction execution, crash recovery, AI advisory filters, remote GitHub scanner security, and real-world regression tests:
```bash
pytest -v
```

### 2. Frontend Unit & Component Tests (60 Tests across 8 Test Suites)
Runs Vitest unit and integration tests for dashboard components, 3D WebGL orbit view, 2D React Flow graph, proposal review modal, triage rail, resilience boundaries, OpenAPI parameters, and offline health checks:
```bash
cd frontend
npm run test
```

### 3. Playwright End-to-End Browser Workflows
Validates real browser workflows, scan submissions, graph rendering, responsive viewports, and diff views:
```bash
cd frontend
npm run test:e2e
```

### 4. Production Build Verification
Ensures TypeScript compiles cleanly without errors and generates production bundle:
```bash
cd frontend
npm run build
```

---

## Important Technical Limitations

- **Pure Static Analysis**: GhostFlow does not execute project code. Runtime values, dynamically computed object keys, and database query results are not verified at runtime.
- **Dynamic Routing**: Complex dynamic route builders (such as `app.include_router(get_dynamic_router())`) or template strings with non-statically-resolvable expressions are marked as dynamic rather than generating false positives.
- **Ambiguous Repairs Withheld**: For architectural ambiguities (e.g. implementing missing endpoint business logic or choosing between duplicate routes), automatic patch generation is withheld and actionable manual guidance is returned.
- **Distinction Between Contract Layers**:
  - **Static AST Findings**: Verified structural mismatches between frontend code and backend route handlers.
  - **OpenAPI Disagreements**: Drift between source code and API documentation specifications.
  - **Runtime Guarantees**: Static contract correctness does not guarantee runtime server availability, authentication status, or network connectivity.

---

## Architectural Separation: Local Repair vs. Cloud Scanning

| Capability | Local Workstation Execution | Cloud / Hosted Service |
| :--- | :--- | :--- |
| **AST Contract Scanning** | Full support (native local directories) | Full support (shallow-cloned public GitHub repos) |
| **Root-Cause Analysis** | Full support | Full support |
| **Advisory Proposals** | Full support (Deterministic + AI Advisory) | Read-only guidance preview |
| **Atomic File Patching** | **Full support** with `.ghostflow/backups` | **Strictly Prohibited (`HTTP 403 Forbidden`)** |
| **Multi-File Rollback** | **Full support** (byte-for-byte journal restore) | **Strictly Prohibited (`HTTP 403 Forbidden`)** |
| **Filesystem Safety** | Validated against `GHOSTFLOW_ALLOWED_ROOTS` | In-memory / ephemeral workspace with guaranteed cleanup |

---

## License

GhostFlow is licensed under the [MIT License](LICENSE). Copyright (c) 2026 GhostFlow Contributors.

