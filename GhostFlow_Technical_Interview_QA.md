# GhostFlow MVP v2 — Technical Interview Preparation & Defense Q&A

**Target Use:** Technical Job Interviews, Capstone Project Defense, Engineering Committee Review  
**Depth:** Deep architectural and algorithmic explanations conveyed in clear, conversational English  
**Number of Questions:** 27 In-Depth Questions with Interviewer Follow-Ups

---

### Q1: Why did you develop GhostFlow? What was the personal motivation?
**Answer:**  
In fullstack web development, frontend and backend codebases are developed concurrently. While TypeScript checks client-side types and Python linters check server-side types, the integration boundary between them is invisible to existing compilers. Renaming a backend route or changing an HTTP method from `POST` to `GET` breaks production, but both codebases compile with zero warnings locally. I built GhostFlow to bridge this visibility gap locally and statically before code reaches runtime or CI/CD.

*Interviewer Follow-Up:* "Why not just write more end-to-end integration tests?"  
*Response:* "E2E tests using Cypress or Playwright are valuable, but they require building both apps, seeding databases, and running browsers. They take minutes to execute and are often run late in the pipeline. GhostFlow runs via static AST parsing in under 500 milliseconds directly on the developer's workstation, catching contract drift as you code."

---

### Q2: What is the core problem statement GhostFlow addresses?
**Answer:**  
Cross-layer integration contract drift. Specifically:
1. Missing backend routes called by client code (HTTP 404).
2. HTTP method mismatches (e.g. client sends `POST`, server route expects `GET`, causing HTTP 405).
3. Path parameter naming and type discrepancies (e.g. `{order_id}` vs `{orderId}`).
4. Request/response payload schema drift (omitted required fields or mutated datatypes).
5. Unsynchronized database migrations drifting from declarative SQLAlchemy models.

*Interviewer Follow-Up:* "How does GhostFlow catch these without executing the code?"  
*Response:* "Through multi-parser Abstract Syntax Tree (AST) extraction. We extract call expressions from the frontend and route decorators from the backend into a normalized bipartite graph, then run deterministic relational rules across the graph edges."

---

### Q3: What are the limitations of existing approaches like OpenAPI (Swagger) generators?
**Answer:**  
OpenAPI specifications are descriptive, not prescriptive for client code. A FastAPI server can auto-generate an `openapi.json` from Pydantic schemas, but that doesn't guarantee that a React component's `fetch()` call actually adheres to that schema. Furthermore, schema generation tools don't inspect whether client query parameters or WebSocket paths match backend definitions. GhostFlow cross-references the actual source code ASTs on both sides.

---

### Q4: Can you walk me through the high-level system architecture?
**Answer:**  
GhostFlow has a three-tier architecture:
1. **Presentation Layer:** A Vite-bundled React 18 SPA featuring a multi-category defect matrix, side-by-side evidence viewer, interactive 2D DAG graph (`@xyflow/react`), and spatial 3D WebGL Orbit Canvas (`Three.js`).
2. **Local Service Layer:** A lightweight FastAPI server running locally on Uvicorn with dual-mode CORS enforcement and directory boundary checks.
3. **Core Static Engine:** Specialized parsers for TypeScript (Babel AST), Python (`ast` module), OpenAPI specs (PyYAML), and SQLAlchemy models. These feed into a Causal Dependency Engine, a Transactional Repair Manager, and an offline SQLite persistence store.

---

### Q5: How do the frontend and backend communicate? What protocols are used?
**Answer:**  
Communication is strictly over localhost HTTP/REST via JSON APIs. The frontend uses a resilient `safeFetch` wrapper with standard `AbortController` timeouts (30s default, 5s for health checks). All state changes (running scans, generating proposals, applying patches, rollback) map to standard REST endpoints (`POST /api/scan`, `POST /api/repair/apply`, etc.). No external cloud connectivity is required.

---

### Q6: How does GhostFlow parse source code using ASTs? Why not regex?
**Answer:**  
Regular expressions are brittle for source code because they cannot handle nested parentheses, multiline string templates, comments, or variable scopes.
- For Python, we use the standard library `ast` and `asttokens` modules. We walk the syntax tree looking for `FunctionDef` nodes decorated with `@router.<method>` or `@app.<method>`, extracting parameter names and Pydantic type annotations.
- For TypeScript/JavaScript, we parse AST call expressions to identify `fetch()` and `axios` calls, extracting the HTTP verb, URL string or template literal, and request payload shape.

*Interviewer Follow-Up:* "What happens if a URL is constructed dynamically at runtime?"  
*Response:* "If a URL is built with standard template literals (like `/api/users/${id}`), GhostFlow normalizes it into a parameter token `/api/users/{id}`. However, if a URL is computed through complex runtime functions (like `api.get(calculateEndpoint())`), static analysis cannot infer the path without static annotations. We document this as a known limitation."

---

### Q7: What are the 41 diagnostic rules? How are they categorized?
**Answer:**  
The 41 rules span 8 categories:
1. **Core API Contract Rules (`API001`–`API012`):** Missing routes, method mismatches, parameter drift, schema drift, unauthenticated calls.
2. **OpenAPI Cross-Validation (`OAS001`–`OAS006`):** Secondary spec drift against Swagger files.
3. **Backend Diagnostics (`BE001`–`BE003`):** Broken Python relative imports, missing handler arguments.
4. **Frontend Diagnostics (`FE001`–`FE004`):** Missing exports, broken imports, un-interpolated parameter literals.
5. **Configuration Diagnostics (`CFG001`–`CFG004`):** Missing `.env.example` keys, hardcoded localhost URLs, dangerous wildcard CORS with credentials.
6. **Cross-Layer Integration Diagnostics (`INT001`–`INT002`):** Base URL prefix drift (`/api/v1`), unmatched WebSockets.
7. **Build Manifest Diagnostics (`BLD001`–`BLD003`):** Missing `package.json` / `requirements.txt` dependencies, circular imports.
8. **Database Schema Diagnostics (`DB001`–`DB007`):** Unapplied Alembic revisions, column type mismatches, missing foreign keys.

---

### Q8: How does Database Schema and Alembic migration inspection work?
**Answer:**  
GhostFlow parses SQLAlchemy declarative model classes to inspect declared tables, columns, data types, and nullability constraints. It then parses the `alembic/versions/` migration files to reconstruct the directed acyclic graph of migration revisions. By cross-referencing model definitions against migration heads, GhostFlow detects unapplied migration steps (`DB001`) or column type drift (`DB002`) before database migrations fail in production.

---

### Q9: What is Root-Cause Analysis and Cascading Suppression in GhostFlow?
**Answer:**  
In distributed systems, a single breaking change causes cascading errors. For example, changing a backend route prefix from `/users` to `/api/v1/users` triggers:
1. Route not found (404)
2. Response schema missing
3. Client unhandled promise rejection
4. Query parameter mismatch

GhostFlow builds a Causal Dependency Graph. It identifies the base path mismatch (`INT001`) as the **Primary Root Cause** and suppresses the downstream schema and parameter alerts as **Derived Symptoms**. This reduces alert noise by up to 70%.

---

### Q10: How do Confidence and Severity scores work?
**Answer:**  
- **Severity (`critical`, `high`, `medium`, `low`):** Reflects the operational impact. An HTTP method mismatch (`API002`) is `high` because it guarantees a runtime 405 error. A missing `.env.example` key (`CFG001`) is `medium` because it affects developer onboarding.
- **Confidence (`0.0` to `1.0`):** Reflects static certainty. An exact string match in an AST has a confidence of `0.95`–`1.0`. A pattern extracted through heuristic template matching has a calibrated confidence of `0.70`–`0.85`.

---

### Q11: How does the Safe Repair Assistant generate proposals?
**Answer:**  
GhostFlow enforces a strict code safety invariant:
```python
SAFE_AUTOFIX_RULES = frozenset({"API002", "API003", "API004"})
```
Only deterministic, single-hunk fixes are allowed to generate automatic patches:
- `API002` (Method mismatch): Rewrites the HTTP verb.
- `API003` (Parameter name mismatch): Renames the parameter token.
- `API004` (Parameter type mismatch): Adds explicit parsing or casting.

For architectural defects (`API001`, `API005`–`API012`), GhostFlow generates **Architectural Guidance** explaining expected vs actual behavior, but refuses to guess code.

---

### Q12: Why is human approval mandatory before applying a patch?
**Answer:**  
Automated code modifications without developer consent introduce severe risks: unintended side effects, corrupted formatting, or accidental logic changes. GhostFlow displays an exact unified diff preview. The patch is applied only when the developer clicks "Approve & apply patch". Furthermore, developers can reject proposals with documented reasons.

---

### Q13: How does the Backup and Rollback mechanism guarantee zero data loss?
**Answer:**  
Before any file write occurs:
1. GhostFlow creates a bit-for-bit backup of target files in `.ghostflow/backups/bk_<timestamp>_<id>/` along with a cryptographic SHA-256 hash in `meta.json`.
2. The patch is applied atomically.
3. If the developer clicks "Roll back patch", the original file is restored bit-for-bit from backup.
4. **Conflict Protection:** If the file was modified externally after the patch was applied, the rollback engine detects the modification time conflict and refuses to overwrite developer edits.

---

### Q14: What is Independent Verification?
**Answer:**  
Most repair tools assume a patch worked once applied. GhostFlow does not trust the patch blindly. Immediately after writing to disk, GhostFlow executes a fresh static scan over the entire repository. The verification engine confirms that:
1. The targeted defect is in `resolved_finding_ids`.
2. The count of `introduced_finding_ids` is exactly zero.
Only then is the repair marked as verified.

---

### Q15: How does GhostFlow persist scan history offline?
**Answer:**  
GhostFlow uses an embedded SQLite database (`ghostflow.db` in `~/.ghostflow/` or project directory). It records scan summaries, timestamps, defect counts, and full finding payloads. The SQLite engine requires zero external server setup, runs offline, and allows instant reloading across browser sessions.

---

### Q16: How does the Historical Scan Comparator work?
**Answer:**  
The comparator takes two scan IDs—a baseline scan $S_1$ and a newer scan $S_2$—and computes set deltas across finding identities:
- **Resolved Defects:** Findings present in $S_1$ but absent in $S_2$.
- **Persistent Defects:** Findings present in both $S_1$ and $S_2$.
- **Introduced Regressions:** New findings present in $S_2$ that were not in $S_1$.
This provides quantitative regression tracking across commits.

---

### Q17: What is the Cloud Workspace architecture and Supabase integration?
**Answer:**  
While GhostFlow is local-first, it provides an optional Cloud Workspace for team sharing powered by Supabase:
- **Authentication:** Supabase Auth using the PKCE (Proof Key for Code Exchange) OAuth flow for secure browser-based login.
- **Fail-Closed Security:** If Supabase environment variables are missing, cloud endpoints fail closed gracefully. Local scanning remains 100% operational offline.
- **Data Boundary:** Only scan metadata (defect counts, timestamps, rule summaries) are synced to cloud storage; raw source code is never uploaded.

---

### Q18: What is the read-only sandboxed scanning for public GitHub repositories?
**Answer:**  
When a user provides a public GitHub URL (e.g. `https://github.com/fastapi/fastapi`), GhostFlow clones the repo into an ephemeral, isolated temporary directory (`tempfile.mkdtemp()`), executes static analysis, records findings, and cleans up the directory. Crucially, remote repositories are marked **Read-Only**: file write operations and repair patches are strictly disabled.

---

### Q19: Explain the dual-mode CORS policy in `backend/api/main.py`.
**Answer:**  
In development, frontend dev servers and preview runners use dynamic ports (e.g. 5173, 4173, 5189). We implemented a dual-mode CORS policy:
- **Development Mode:** Uses a strict loopback regex: `^https?://(localhost|127\.0\.0\.1)(:\d+)?$`. This allows dynamic local preview ports while strictly rejecting domain-spoofing attacks (like `http://localhost.attacker.com`).
- **Production Mode (`GHOSTFLOW_ENV=production`):** Dynamic loopback regex is disabled (`None`). The server strictly permits only explicit origins configured in `GHOSTFLOW_ALLOWED_ORIGINS`.

---

### Q20: How does the 2D DAG flow graph work in React?
**Answer:**  
The 2D graph is built with `@xyflow/react` (React Flow). It takes the extracted frontend files, backend routes, and database models as nodes, and API calls and foreign keys as directed edges. We apply a topological sorting layout so frontend components appear on the left, API gateways in the center, and backend services and databases on the right. Clicking a node highlights all its connected contract dependencies.

---

### Q21: How does the 3D WebGL Orbit Canvas work?
**Answer:**  
The 3D visualizer is built with Three.js and WebGL. It renders a 3D spatial orbit where:
- Nodes are represented by illuminated 3D spheres positioned across orbital radii.
- Node colors follow our brand identity: Cyan for frontend, Ice Blue for routes, Green for handlers, Violet for schemas, and Vibrant Red for contract defects.
- Orbit camera controls allow full 3D rotation, zooming, and spatial failure tracing.

---

### Q22: What were your evaluation metrics? What was the testing methodology?
**Answer:**  
We evaluated GhostFlow on two distinct tiers:
1. **Synthetic Controlled Benchmarks:** 374 evaluated defect points across 10 deterministic rules. Results: **100% Precision, 100% Recall, 1.00 F1**.
2. **Unfamiliar Real-World Codebases:** 4 distinct repositories (`unfamiliar-a-react-fastapi`, `unfamiliar-b-react-express`, `unfamiliar-c-python-service`, `unfamiliar-express-fullstack`) across 32 evaluated defect points. Results:
   - $TP = 29$, $FP = 2$, $FN = 3$
   - **Precision:** $29 / 31 = \mathbf{93.5\%}$
   - **Recall:** $29 / 32 = \mathbf{90.6\%}$
   - **F1 Score:** $2 \times \frac{0.935 \times 0.906}{0.935 + 0.906} = \mathbf{0.92}$

---

### Q23: Why is there a difference between synthetic and real-world accuracy?
**Answer:**  
In synthetic benchmarks, files adhere strictly to expected conventions (standard imports, clean directory layouts). In real-world codebases:
- Developers use dynamic URL concatenation (e.g. `const url = BASE_URL + '/users/' + id`), which can lead to partial path drift (False Positives).
- Highly abstracted Axios interceptor wrappers can obscure base URLs without explicit environment variables (False Negatives).
Being transparent about real-world empirical performance (93.5% precision / 90.6% recall) is vital for engineering credibility.

---

### Q24: What automated regression test suites exist in the repository?
**Answer:**  
- **Backend Test Suite:** 597 passing pytest tests covering AST parsers, contract rules, transaction managers, rollback handlers, and SQLite stores.
- **CORS Security Suite:** 7 passing unit tests verifying loopback regex, production gating, and spoofing rejection.
- **Frontend Vitest Suite:** 90 passing unit and integration tests across 13 test files covering React components, diff viewers, and health monitoring.
- **Browser E2E Battery:** 14 automated Playwright milestones verifying the full scan-to-rollback lifecycle on Chromium.

---

### Q25: What are the current limitations of GhostFlow?
**Answer:**  
1. **Frontend-Only Codebases:** Standalone React frontends without local backend route files require an OpenAPI/Swagger specification (`openapi.json`) to establish contract drift.
2. **Dynamic Runtime Endpoints:** Non-static endpoints constructed through complex runtime functions cannot be inferred without static annotations.
3. **Windows Symlinks:** Symlinks are safely bypassed on Windows to avoid privilege errors when Developer Mode is disabled.
4. **Framework Scope:** Currently optimized for React, TypeScript, FastAPI, Express, and SQLAlchemy.

---

### Q26: What are the future engineering milestones for GhostFlow?
**Answer:**  
- **v0.5.0:** Full support for Next.js App Router server actions and NestJS backend decorators.
- **v0.6.0:** GraphQL schema and query contract drift extraction.
- **v0.7.0:** Native IDE plugins for VS Code and JetBrains providing inline red squiggles for broken contracts.
- **v1.0.0:** GitHub Action / CI bot for automated Pull Request quality gating.

---

### Q27: If you had to redesign one component, what would it be and why?
**Answer:**  
"I would implement an incremental AST cache using filesystem watch events (`watchdog` in Python). Currently, GhostFlow parses all project files on each scan (~300-400ms). While that is already very fast, maintaining an in-memory dependency graph that only re-parses modified files on save would drop scan times to under 30ms, enabling real-time linting as the developer types."
