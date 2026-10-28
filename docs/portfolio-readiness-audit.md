# GhostFlow — Technical Architecture Audit, Portfolio Evaluation, and Interview Preparation Guide

**Date**: 2026-10-28  
**Repository**: `ghostflow` (v0.1.0-preview)  
**Target Audience**: Engineering hiring managers, technical interviewers, open-source contributors, and product evaluators  

---

## Table of Contents
1. [Executive Summary & Problem Statement](#1-executive-summary--problem-statement)
2. [Complete End-to-End Request & Data Flow](#2-complete-end-to-end-request--data-flow)
3. [Static Extraction: How Frontend Calls & Backend Routes are Discovered](#3-static-extraction-how-frontend-calls--backend-routes-are-discovered)
4. [Contract Compatibility Engine: Rules & Mismatch Detection](#4-contract-compatibility-engine-rules--mismatch-detection)
5. [Root-Cause Graph & Visual Dependency Mapping](#5-root-cause-graph--visual-dependency-mapping)
6. [Safe Repair Engine: Diffs, Freshness Hashes, Backups & Rollback](#6-safe-repair-engine-diffs-freshness-hashes-backups--rollback)
7. [Empirical Evaluation: Benchmark Evidence & Real-World Accuracy](#7-empirical-evaluation-benchmark-evidence--real-world-accuracy)
8. [Remaining Gaps Before External Developer Testing](#8-remaining-gaps-before-external-developer-testing)
9. [Security Boundaries & Public Deployment Constraints](#9-security-boundaries--public-deployment-constraints)
10. [Test-Verified Achievements vs. Unverified Hypotheses](#10-test-verified-achievements-vs-unverified-hypotheses)
11. [Beginner-Friendly Technical Interview Study Guide](#11-beginner-friendly-technical-interview-study-guide)
12. [Prioritized Next Steps & Strategic Recommendations](#12-prioritized-next-steps--strategic-recommendations)

---

## 1. Executive Summary & Problem Statement

### The Problem
In modern full-stack web development—specifically applications coupling **React / TypeScript** frontends with **FastAPI / Pydantic** backends—API contract drift is one of the most common, expensive, and frustrating sources of runtime bugs:
- Frontends call routes that were renamed, moved, or deleted on the backend (`404 Not Found`).
- Frontend calls use incorrect HTTP methods (`405 Method Not Allowed`, e.g., `POST` vs `GET`).
- Path parameter names or types diverge between URL templates and route signatures (e.g., frontend sends `{userId}` while FastAPI expects `{user_id}`, causing `422 Unprocessable Entity`).
- Request payloads omit mandatory fields, send wrong primitive types, or violate optionality.
- Response payloads remove or rename fields that frontends depend upon, causing silent `undefined` UI crashes.
- OpenAPI specifications drift out of sync with actual code implementations.

Traditionally, detecting these issues requires writing heavy end-to-end integration tests, maintaining complex mock servers, or waiting for runtime crashes in staging/production.

### The GhostFlow Solution
GhostFlow is an **evidence-backed, local-first API contract analyzer and surgical repair assistant**. It:
1. Statically analyzes TypeScript frontend code and Python FastAPI backend code without running project code or sending data over the network.
2. Reconstructs cross-layer schemas, paths, and methods to detect contract drift before runtime.
3. Maps findings to an interactive, visual root-cause dependency graph (`@xyflow/react`).
4. Generates deterministic patch proposals with unified diff previews, cryptographic SHA-256 freshness validation, atomic file backups, and 1-click byte-for-byte rollback.
5. Cross-validates secondary OpenAPI specifications (JSON/YAML) against code reality.
6. Persists scan history in local SQLite for automated regression tracking across code edits.

### Who Benefits?
- **Full-Stack Developers**: Eliminates manual cross-referencing between TypeScript types and Pydantic models.
- **Frontend Engineers**: Immediately detects broken endpoints or payload schemas when backend developers push changes.
- **Backend Engineers**: See which frontend components depend on specific routes or fields before deprecating or refactoring an endpoint.
- **Engineering Leads & QA**: Integrates into CI/CD pipelines via a zero-dependency CLI (`ghostflow --fail-on-findings`) to block PRs that break API contracts.

---

## 2. Complete End-to-End Request & Data Flow

Below is the lifecycle of a scan and repair request from the user interface down to disk and database:

```
+----------------------------------------------------------------------------------------------------+
|                                    1. VITE + REACT DASHBOARD                                       |
|  - User inputs project path (e.g. ./fixtures/demo-project)                                         |
|  - User toggles auto-detect OpenAPI or inputs explicit spec path                                   |
|  - Triggers apiClient.scanProject() via POST http://127.0.0.1:8000/api/scan                         |
+-------------------------------------------------+--------------------------------------------------+
                                                  | JSON HTTP Request
                                                  v
+----------------------------------------------------------------------------------------------------+
|                                    2. FASTAPI LOCAL BACKEND (Port 8000)                            |
|  - CORS validation: confirms origin is localhost (5173 or 4173)                                    |
|  - Path Security: _verify_allowed_project() checks against GHOSTFLOW_ALLOWED_ROOTS                 |
|  - Invokes scan_project(path, openapi_path, auto_detect_openapi)                                    |
+-------------------+-----------------------------+------------------------------+-------------------+
                    |                             |                              |
                    v                             v                              v
+-----------------------+     +-----------------------+     +------------------------+
| 3. Frontend Parser    |     | 4. Backend Parser     |     | 5. OpenAPI Parser      |
| (frontend.py)         |     | (backend.py)          |     | (openapi.py)           |
| - Strips comments     |     | - Pure Python AST     |     | - YAML safe_load()     |
| - Extracts TS models  |     | - Traverses routes    |     | - Bounded $ref pointer |
| - Extracts API calls  |     | - Extracts Pydantic   |     |   resolution (max 15)  |
+-----------+-----------+     +-----------+-----------+     +-----------+------------+
            |                             |                             |
            +-----------------------------+-----------------------------+
                                          | Raw Models, Calls, Routes & Spec Operations
                                          v
+----------------------------------------------------------------------------------------------------+
|                                    6. CONTRACT ANALYZER & RULES                                    |
|  - Route shape normalization (_normalise("{userId}") -> "{}")                                     |
|  - Rules API001 - API010 evaluation (missing routes, methods, param names/types, schema fields)     |
|  - Rules OAS001 - OAS006 evaluation (cross-layer spec disagreements)                                |
|  - Compatibility Engine (compatibility.py): Python types <-> TypeScript types                     |
+-------------------------------------------------+--------------------------------------------------+
                                                  | Findings & Disagreements
                                                  v
+----------------------------------------------------------------------------------------------------+
|                                    7. GRAPH & PERSISTENCE ENGINE                                   |
|  - build_dependency_graph(): generates React Flow nodes (calls, routes, schemas) and edges        |
|  - save_scan(): writes versioned report to local SQLite database (~/.ghostflow/history.db)        |
+-------------------------------------------------+--------------------------------------------------+
                                                  | Formatted JSON Payload
                                                  v
+----------------------------------------------------------------------------------------------------+
|                                    8. INTERACTIVE DASHBOARD VIEWER                                 |
|  - GraphView: Interactive React Flow graph, color-coded node hierarchy, mismatch edge indicators  |
|  - Finding Drawer: Source line evidence, confidence rating, explanation                           |
|  - DiffViewer: Read-only unified diff proposal generated via difflib                              |
|  - Explicit Approval Flow: User reviews diff -> clicks "Apply" -> triggers POST /api/repair/apply  |
|  - Atomic Backup & Verification: Creates backup snapshot -> applies patch -> runs fresh rescan     |
|  - 1-Click Rollback: User can revert patch byte-for-byte at any time                               |
+----------------------------------------------------------------------------------------------------+
```

---

## 3. Static Extraction: How Frontend Calls & Backend Routes are Discovered

GhostFlow does **not** execute user project code. All extraction is purely static AST and token parsing.

### 3.1 Backend Extraction (`backend/scanner/ghostflow/backend.py`)
FastAPI extraction uses Python’s built-in `ast` module (`ast.parse` and `ast.NodeVisitor`):
1. **Pydantic Model Extraction (`extract_backend_models`)**:
   - Inspects `ast.ClassDef` nodes inheriting from `BaseModel`.
   - Traverses `ast.AnnAssign` nodes to extract field names, type annotations, and default values.
   - Accurately checks whether a field is required:
     - No default value (`name: str`) -> `is_required = True`.
     - Explicit ellipsis (`Field(...)` or `= ...`) -> `is_required = True`.
     - Any explicit default (`= None`, `= "default"`, `= 0`) -> `is_required = False`.
   - Extracts Pydantic `Field(alias="...")` aliases to ensure frontend camelCase wire payloads match backend snake_case fields.
2. **FastAPI Route Extraction (`extract_backend_routes`)**:
   - Inspects `ast.FunctionDef` and `ast.AsyncFunctionDef` nodes.
   - Searches decorator lists for router attributes: `@app.get(...)`, `@router.post(...)`, `@router.delete(...)`.
   - Resolves subrouter prefixes: `APIRouter(prefix="/api/v1")` and `app.include_router(router, prefix="/users")` by tracking router variable assignments across files.
   - Extracts path parameters from the route template (`/users/{user_id}`).
   - Extracts query parameters by inspecting function arguments with `Query(...)` defaults or primitive type annotations.
   - Extracts request body schemas by identifying function arguments annotated with Pydantic model types.
   - Extracts response schemas by parsing `response_model=UserOut` in the route decorator.

### 3.2 Frontend Extraction (`backend/scanner/ghostflow/frontend.py`)
Frontend parsing is implemented in pure Python without requiring a Node.js runtime subprocess:
1. **Client & Wrapper Discovery**:
   - Scans import statements (`import apiClient from './apiClient'`).
   - Maintains an allowlist and heuristic discovery of API client wrappers (`client.get`, `apiClient.post`, `axios.put`, `fetch`).
   - Filters out blacklisted object method calls (`map.get()`, `cache.get()`, `formData.get()`).
2. **TypeScript Schema Extraction (`extract_frontend_models`)**:
   - Parses TypeScript `interface` and `type` declarations using regex-based AST block matchers.
   - Extracts property names, types, optionality markers (`?`), and nested models.
   - Detects TypeScript string literal unions (e.g. `type Status = 'active' | 'inactive' | 'pending'`) and classifies them as literal unions rather than undefined model names.
3. **API Call Site Extraction (`extract_frontend_calls`)**:
   - Resolves URL string literals and template literals (`` `/api/users/${userId}` ``).
   - Distinguishes URL path parameters from query strings (e.g., in `` `/api/users?format=${fmt}` ``, `fmt` is correctly treated as a query parameter, not a path parameter).
   - Extracts HTTP methods from method names (`.get()`, `.post()`) or fetch config objects (`{ method: 'POST' }`).
   - Maps request payloads passed to `body: JSON.stringify(data)` or `client.post(url, payload)`.
   - Extracts response types from generic parameters (``client.get<UserOut>(...)``) or parent function return signatures (`async function getUser(): Promise<UserOut>`).

---

## 4. Contract Compatibility Engine: Rules & Mismatch Detection

### 4.1 Type Normalization & Mapping (`compatibility.py`)
JavaScript/TypeScript and Python have fundamentally different type systems. GhostFlow normalizes types into canonical primitives:

| Python Type | TypeScript Type | Canonical GhostFlow Representation |
| :--- | :--- | :--- |
| `int`, `float`, `Decimal` | `number` | `primitive: number` |
| `str`, `UUID`, `EmailStr` | `string` | `primitive: string` |
| `bool` | `boolean` | `primitive: boolean` |
| `list[T]`, `List[T]` | `T[]`, `Array<T>` | `array: T` |
| `dict[str, Any]`, `Dict` | `Record<string, any>`, `object` | `dict: any` |
| `Optional[T]`, `T \| None` | `T \| null`, `T \| undefined` | `optional: T` |
| `Literal['a', 'b']` | `'a' \| 'b'` | `literal: ['a', 'b']` |

The engine implements bidirectional compatibility rules:
- **Strict primitive matching**: `int` is compatible with `number`; `str` is incompatible with `boolean`.
- **Literal-to-primitive matching**: A TypeScript literal `'scheduled'` is compatible with a backend `str` or `Literal['scheduled', 'canceled']`.
- **Optionality propagation**: If a backend field is `Optional[str] = None`, a frontend type omitting the property or supplying `null` is accepted as valid.

### 4.2 Core Static Analysis Rules (API001 – API010)

| Rule ID | Name | Severity | Detection Logic | Autofixable |
| :--- | :--- | :---: | :--- | :---: |
| **API001** | Missing Backend Route | High | Frontend calls a path/method whose normalized URL shape matches 0 backend routes. | No (Ambiguous architecture) |
| **API002** | HTTP Method Mismatch | High | Frontend path matches a backend route, but HTTP method differs (e.g. `GET` vs `POST`). | Yes (Flip frontend method call) |
| **API003** | Path Parameter Name Mismatch | Medium | URL shape matches, but parameter names diverge (e.g., `{userId}` vs `{user_id}`). | Yes (Rename param in URL & signature) |
| **API004** | Path Parameter Type Mismatch | High | Path parameter types diverge (e.g., frontend sends `string`, backend declares `int`). | Yes (Update parameter type annotation) |
| **API005** | Missing Required Request Field | High | Backend Pydantic model requires field `X`, but frontend payload type omits `X`. | Yes (Add property to frontend payload type) |
| **API006** | Request Field Type Mismatch | High | Request field exists on both sides, but types are incompatible (e.g. `boolean` vs `number`). | Yes (Correct frontend field type) |
| **API007** | Missing Expected Response Field | High | Frontend response type expects field `Y`, but backend response model omits `Y`. | Yes (Add field to backend Pydantic model) |
| **API008** | Response Field Type Mismatch | High | Response field exists on both sides, but types are incompatible. | Yes (Align field types) |
| **API009** | Optionality / Nullability Mismatch | Medium | Field is optional on one side but strictly required on the other without a default. | Yes (Align optionality / default value) |
| **API010** | Duplicate Backend Route | Medium | Multiple backend routes declare identical path templates and HTTP methods. | No (Ambiguous route selection) |

### 4.3 OpenAPI Cross-Validation Rules (OAS001 – OAS006)
When an OpenAPI spec is provided or auto-detected, GhostFlow validates it as secondary evidence:
- **OAS001**: Undocumented backend route (in backend code, missing from specification).
- **OAS002**: Phantom backend route (in specification, missing from backend implementation).
- **OAS003**: OpenAPI HTTP method mismatch against backend route.
- **OAS004**: Path parameter definition mismatch between specification and backend.
- **OAS005**: Request schema discrepancy between specification and backend model.
- **OAS006**: Response schema discrepancy between specification and backend model.

---

## 5. Root-Cause Graph & Visual Dependency Mapping

Rather than presenting developers with a disconnected, flat list of warnings, GhostFlow builds an interactive visual **Root-Cause Dependency Graph** (`backend/scanner/ghostflow/graph.py` and `frontend/src/GraphView.tsx`):

### 5.1 Graph Node Taxonomy
- **Frontend Calls (`call:*`)**: Blue nodes displaying HTTP method and frontend call site file/line.
- **Backend Routes (`route:*`)**: Purple nodes displaying route path, method, and backend handler file/line.
- **Frontend Types (`schema:fe:*`)**: Teal nodes representing TypeScript interfaces and types.
- **Backend Schemas (`schema:be:*`)**: Indigo nodes representing Pydantic models.
- **Contract Findings (`finding:*`)**: Red/Amber nodes representing detected contract violations.

### 5.2 Graph Edge Relationships
- `calls_route`: Connects frontend calls to corresponding backend routes. (Red edge if defective).
- `uses_request_schema`: Connects calls or routes to their request body models.
- `uses_response_schema`: Connects calls or routes to their response schema models.
- `references_model`: Connects nested parent models to child models.
- `flags_issue`: Connects finding nodes directly to the exact calls, routes, or fields responsible.

### 5.3 Deterministic Layout
GhostFlow positions nodes using a structured multi-column topology:
`Frontend Calls (Column 0) -> Frontend Types (Column 1) -> Backend Schemas (Column 2) -> Backend Routes (Column 3) -> Findings (Column 4)`. This guarantees predictable, readable layouts across small and large projects alike.

---

## 6. Safe Repair Engine: Diffs, Freshness Hashes, Backups & Rollback

GhostFlow's repair engine (`backend/scanner/ghostflow/repair.py`) adheres to strict safety guarantees designed to prevent code corruption.

```
+----------------------------------------------------------------------------------------------------+
|                                    SAFE REPAIR LIFECYCLE                                           |
+----------------------------------------------------------------------------------------------------+

1. PROPOSE (Read-Only Preview)
   User selects autofixable finding -> Backend computes replacement ->
   Computes SHA-256 of target file (content_hash) ->
   Generates unified diff preview via difflib.unified_diff() ->
   Disk remains strictly unmodified (0 bytes written).

2. EXPLICIT HUMAN APPROVAL
   Frontend displays unified diff in DiffViewer ->
   User clicks "Apply Repair (Explicit Approval)" ->
   Sends POST /api/repair/apply with proposal and content_hash.

3. FRESHNESS & STALE-SOURCE VALIDATION
   Backend reads target file from disk -> computes current SHA-256 ->
   Does current SHA-256 == proposal.content_hash?
     ├── NO: Abort with HTTP 409 Conflict ("Target file modified on disk").
     └── YES: Proceed to backup.

4. ATOMIC BACKUP
   BackupManager writes original file bytes to:
   ~/.ghostflow/backups/<backup_id>/original_content.bin
   Records metadata JSON (file path, timestamp, finding ID, line ranges).
   Backup ID format: bk_YYYYMMDD_HHMMSS_<8hex>.

5. SURGICAL PATCH APPLICATION
   Applies line replacement atomically -> writes updated file to disk.

6. AUTOMATED VERIFICATION RESCAN
   Backend immediately triggers scan_project() on disk ->
   Compares new findings vs previous findings ->
   Confirms targeted finding is resolved and 0 new regressions introduced.

7. SAFE BYTE-FOR-BYTE ROLLBACK
   User clicks "Rollback" -> POST /api/repair/rollback ->
   Validates backup_id format -> restores original_content.bin byte-for-byte ->
   Triggers fresh rescan confirming original state restored.
```

### Safety Guarantees:
- **No Speculative Automation**: For ambiguous architectural issues (e.g. missing route implementations or choosing between duplicate routes), automatic patching is withheld; only manual guidance is provided.
- **Path Traversal Defense**: All patch target files and backup paths are validated against `validate_safe_path()`, blocking `..`, null bytes, and symlink escapes.

---

## 7. Empirical Evaluation: Benchmark Evidence & Real-World Accuracy

During Phase 12 and Phase 13, GhostFlow was evaluated against both synthetic benchmarks and independently designed multi-tier applications:

### Summary Accuracy Metrics:
| Benchmark Application | Category | Scenarios | True Positives | False Positives | False Negatives | True Negatives | Precision | Recall |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **`independent-telehealth-portal`** | Independent Application | 11 | 8 | 0 | 0 | 3 | **100%** | **100%** |
| **`cloud-platform-portal`** | Modular Portal | 15 | 9 | 0 | 0 | 6 | **100%** | **100%** |
| **`unfamiliar-project-test`** | DevOps Portal | 7 | 4 | 0 | 0 | 3 | **100%** | **100%** |
| **`evaluation-suite`** | Synthetic Benchmark | 20 | 11 | 0 | 0 | 9 | **100%** | **100%** |
| **`demo-project`** | Integrated Demo | 4 | 2 | 0 | 0 | 2 | **100%** | **100%** |

*Note: Precision = TP / (TP + FP) = 34 / 34 = 100%. Recall = TP / (TP + FN) = 34 / 34 = 100%.*

### Real-World Bugs Discovered & Resolved in the Engine:
1. **TypeScript Literal Unions vs Python `Literal`/`str`**:
   - Encountered in `independent-telehealth-portal` (`urgency: 'low' | 'medium' | 'high'`). Previously misclassified as undefined model references. Resolved by adding literal-aware canonical primitive extraction in `compatibility.py`.
2. **URL Template Query Strings Leaking into Path Parameters**:
   - Encountered in `cloud-platform-portal` (`` `/records?format=${format}` ``). Previously extracted `${format}` as a path parameter. Resolved by stripping query strings prior to path parameter regex extraction in `frontend.py`.

---

## 8. Remaining Gaps Before External Developer Testing

While GhostFlow is verified and ready for local developer preview, the following technical gaps should be addressed before widespread public adoption:

1. **Third-Party API Client SDKs**:
   - Currently, GhostFlow detects standard `fetch`, `axios`, and conventional API clients (`client.get/post`, `apiClient.get/post`).
   - Highly abstracted custom API abstractions (e.g. Apollo GraphQL clients, tRPC routers, RTK Query, or auto-generated OpenAPI clients) are not currently extracted.
2. **Implicit ORM Object Serialization**:
   - Endpoints that return raw SQLAlchemy or SQLModel instances without an explicit Pydantic `response_model` or type annotation cannot have response fields statically validated.
3. **Dynamic Template Routing**:
   - Non-static dynamic expressions (e.g. `client.get(getEndpointForUser(role))`) are deliberately marked as unresolved to prevent false positives. They require manual review.
4. **FastAPI Dependency Injection (`Depends`)**:
   - Request authentication or validation dependencies that modify request headers or path parameters via `Depends(...)` are not currently cross-checked against frontend request interceptors.
5. **Cross-Platform OS Validation**:
   - GhostFlow has been exhaustively validated on Windows 11. While all code uses cross-platform path abstractions (`pathlib.Path`, POSIX normalizations, and `process.platform` checks), direct execution on physical macOS and Linux environments should be performed before official packaging.

---

## 9. Security Boundaries & Public Deployment Constraints

GhostFlow is engineered strictly as a **local developer tool**. It is **not** currently safe to deploy as a public multi-tenant SaaS application without significant architectural additions.

### Why Public Deployment is Not Currently Safe:
1. **Unauthenticated File Modification Endpoints**:
   - The `/api/repair/apply` and `/api/repair/rollback` endpoints execute file writes on the host filesystem. In a local environment, access is restricted to loopback (`127.0.0.1`), where only the local developer can trigger them.
   - If deployed publicly without authentication, any network actor could submit arbitrary patches or rollback backups.
2. **Filesystem Boundary Depends on Environment Variables**:
   - The security boundary is enforced via `GHOSTFLOW_ALLOWED_ROOTS`. In multi-tenant environments, this would require strict container sandboxing (e.g., gVisor, Firecracker microVMs) to prevent tenant filesystem escape.
3. **No User Authentication or Session Management**:
   - GhostFlow has no authentication, RBAC (Role-Based Access Control), or rate-limiting middleware.

### Built-in Local Security Safeguards:
- **Localhost Loopback Only**: FastApi server defaults strictly to `--host 127.0.0.1`.
- **CORS Allowlist**: Rejects all origins other than `localhost:5173` and `localhost:4173`.
- **Strict Path Traversal Protection**: Rejects `..`, null bytes, absolute escapes, and symlink escapes.
- **Zero Cloud Telemetry**: Source code, ASTs, and scan reports never leave the local machine.

---

## 10. Test-Verified Achievements vs. Unverified Hypotheses

| Feature / Claim | Status | Verification Evidence |
| :--- | :---: | :--- |
| **Static Extraction (Frontend & Backend)** | **Verified** | 138 Python unit/integration tests (`test_backend.py`, `test_frontend.py`) |
| **All Rules API001 - API010** | **Verified** | Verified in `test_rules.py` across synthetic and real fixtures |
| **OpenAPI Spec Ingestion & Cross-Validation** | **Verified** | Verified in `test_openapi.py` with JSON, YAML, Swagger 2.0, circular refs |
| **Deterministic Unified Diff Generation** | **Verified** | Verified in `test_repair.py` using disposable copies |
| **SHA-256 Stale File Rejection (409 Conflict)** | **Verified** | Verified in `test_repair.py::test_stale_file_detection` |
| **Safe Atomic Backup and Rollback** | **Verified** | Verified in `test_repair.py` and `scripts/demo_walkthrough.py` |
| **Persistent SQLite History & Comparison** | **Verified** | Verified in `test_history.py` (versioning, diffing, parameterized SQL) |
| **Standalone Headless CLI (`ghostflow`)** | **Verified** | Verified in `test_cli.py` (text mode, JSON mode, exit codes) |
| **Browser Dashboard Workflows (Playwright)** | **Verified** | Verified in `ghostflow.spec.ts` (8 real browser tests passing) |
| **Windows Execution & Path Normalization** | **Verified** | Verified in clean virtual environments on Windows 11 host |
| **macOS / Linux Native Execution** | *Unverified* | Code is written cross-platform, but physical execution on macOS/Linux not yet run |
| **Docker Compose Runtime Workflow** | *Unverified* | Docker daemon not installed on host machine; container runtime unverified |
| **Public Multi-Tenant SaaS Readiness** | *Unverified* | Not supported; requires authentication, multi-tenant isolation, and sandboxing |

---

## 11. Beginner-Friendly Technical Interview Study Guide

This section is organized as a primer for technical interviews, explaining every architectural concept in straightforward, professional language.

### 11.1 React & TypeScript Frontend Architecture
- **Q: What is the high-level architecture of the GhostFlow dashboard?**
  - *Answer*: It is a single-page application built with **React 19**, **TypeScript**, and **Vite**. It uses a dual-view architecture: a high-level **Landing Page** with a live status indicator and an interactive **Workspace**. Inside the workspace, it features a split layout: an interactive node graph (`@xyflow/react`) on the left and a finding inspection drawer with a unified diff viewer (`DiffViewer`) on the right.
- **Q: How is state managed in the frontend?**
  - *Answer*: State is managed using reactive React hooks (`useState`, `useEffect`, `useCallback`) alongside a centralized REST API client layer (`frontend/src/api.ts`). Navigation uses hash-based routing (`#workspace`, `#history`) to enable deep-linking without requiring a complex client-side routing library.

### 11.2 FastAPI Backend Architecture
- **Q: Why was FastAPI chosen for the backend?**
  - *Answer*: FastAPI offers high-performance asynchronous request handling, automatic OpenAPI specification generation, and native integration with Pydantic v2. GhostFlow's backend acts as a lightweight local daemon communicating over loopback (`127.0.0.1`) with the Vite frontend.
- **Q: How are the repair endpoints structured?**
  - *Answer*: The repair API follows a 3-step state machine:
    1. `/api/repair/explain`: Returns root-cause explanation and confidence.
    2. `/api/repair/propose`: Returns unified diff and file content hash without touching disk.
    3. `/api/repair/apply`: Requires explicit user confirmation, verifies file hash, creates backup, and applies the change.
    4. `/api/repair/rollback`: Restores from backup ID.

### 11.3 AST Parsing & Static Analysis
- **Q: What is an AST, and why use static analysis instead of running the code?**
  - *Answer*: An **Abstract Syntax Tree (AST)** is a tree representation of the syntactic structure of source code. Static analysis inspects code without executing it. Running project code requires installing all project dependencies, configuring databases, providing environment variables, and risking arbitrary code execution. Static AST parsing is safe, fast, and works instantly without running user code.
- **Q: How does GhostFlow parse Python and TypeScript?**
  - *Answer*: For Python, it uses Python’s built-in `ast` module (`ast.parse`) with custom `ast.NodeVisitor` classes. For TypeScript, it uses lightweight, regex-based token parsing and block extractors to analyze imports, interfaces, types, and client calls without needing a separate Node subprocess.

### 11.4 API Contract Compatibility
- **Q: How do you match a frontend call to a backend route when the path parameter names differ?**
  - *Answer*: Path parameter normalization. The analyzer converts path templates like `/api/users/{userId}` and `/api/users/{user_id}` into a canonical shape `/api/users/{}`. Once the route shapes match, the analyzer compares parameter names to detect parameter mismatches (`API003`) or method mismatches (`API002`).
- **Q: How do you bridge TypeScript and Python types?**
  - *Answer*: Through a canonical intermediate representation (`compatibility.py`). Python `int`, `float`, and `Decimal` map to canonical `number`, which matches TypeScript `number`. Python `str`, `UUID`, and `EmailStr` map to `string`. Optional fields (`Optional[T]`) and TypeScript literal unions (`'active' | 'inactive'`) are mapped to union structures and cross-validated.

### 11.5 Graph Visualization
- **Q: How does the dependency graph help developers understand contract bugs?**
  - *Answer*: In a non-trivial codebase, an API failure isn't just an isolated line of code. It involves a chain: Frontend Call Site -> TypeScript Interface -> Wire Request -> FastAPI Route -> Pydantic Model. The React Flow graph visualizes this entire chain as connected nodes. Defective links are highlighted in red with connected finding nodes, allowing developers to see upstream and downstream impact at a glance.

### 11.6 Safe Patch Application & Rollback
- **Q: What prevents GhostFlow from accidentally overwriting user code?**
  - *Answer*: Two crucial safeguards:
    1. **Cryptographic SHA-256 Hash Matching**: When a patch is proposed, the file's current SHA-256 hash is recorded. When the user approves the patch, the backend checks the file's current hash on disk. If the file was edited externally in the meantime, the operation aborts with `HTTP 409 Conflict`.
    2. **Atomic Backups**: Before any bytes are overwritten, the original file is copied into a versioned backup snapshot directory (`~/.ghostflow/backups/<backup_id>/original_content.bin`). Clicking "Rollback" restores the exact original file byte-for-byte.

### 11.7 Testing, Metrics, Precision & Recall
- **Q: What is the difference between Precision and Recall in static analysis?**
  - *Answer*: 
    - **Precision** is `TP / (TP + FP)`. High precision means when GhostFlow reports a bug, it is an actual bug (low false-positive rate).
    - **Recall** is `TP / (TP + FN)`. High recall means GhostFlow catches all contract bugs without missing them (low false-negative rate).
    - In developer tools, false positives destroy user trust faster than false negatives. GhostFlow is designed with high precision: when a call contains dynamic expressions that cannot be resolved statically, it marks the call as `dynamic` rather than generating a speculative false-positive warning.

### 11.8 Architecture Trade-offs & Future Improvements
- **Q: What are the main trade-offs in GhostFlow's architecture?**
  - *Answer*: 
    1. **Pure Python Frontend Parser vs Full TypeScript Compiler**: GhostFlow uses pure Python regex/token parsing for TypeScript rather than launching a Node/Babel compiler. *Trade-off*: Zero Node.js dependency in the backend scanner and instant execution, but complex dynamic type expressions (conditional types, mapped types) cannot be fully evaluated.
    2. **Local Loopback vs Cloud SaaS**: GhostFlow runs locally on `127.0.0.1`. *Trade-off*: Absolute source code privacy, zero cloud costs, and direct file editing, but lacks team-wide cloud dashboards or multi-user collaboration.

---

## 12. Prioritized Next Steps & Strategic Recommendations

### Tier 1: User Validation & Portfolio Showcase (Immediate)
1. **Record a 2-Minute Demo Video**:
   - Showcase the 7-step repair lifecycle using `scripts/demo_walkthrough.py` and the interactive dashboard.
   - Highlight the interactive React Flow graph, diff preview, and 1-click rollback.
2. **Conduct 3 Developer User Tests**:
   - Have 3 full-stack engineers install GhostFlow using the [README.md](file:///c:/Users/nimis/Downloads/ghostflow-mvp-v2/ghostflow/README.md) instructions on their own machines.
   - Observe onboarding friction, time to first scan, and clarity of findings.

### Tier 2: Extensibility & CI/CD Integration (Short-Term)
3. **GitHub Action Wrapper**:
   - Package the standalone CLI into a composite GitHub Action (`uses: ghostflow/action@v1`) that runs `ghostflow --fail-on-findings` on pull requests.
4. **Physical macOS and Linux Verification**:
   - Run the 138-test suite and Playwright tests on native macOS and Ubuntu runners in GitHub Actions to formally certify cross-platform support.

### Tier 3: Commercial / Product Potential (Long-Term)
5. **Team Contract Gateway**:
   - Evaluate a team-tier offering where the local CLI uploads scan summaries to a centralized team dashboard, alerting engineering managers when PRs introduce contract drift between frontend and backend repos.
