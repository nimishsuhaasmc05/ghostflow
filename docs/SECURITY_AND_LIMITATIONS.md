# GhostFlow Beta 1.0 — Security Model, Safeguards & Known Limitations

**Version:** 0.4.0 (Beta 1.0)  
**Security Invariant:** `SAFE_AUTOFIX_RULES = frozenset({"API002", "API003", "API004"})` strictly preserved  
**Data Transmission Policy:** Local-first, zero code transmission by default

---

## 1. Security Architecture & Core Safeguards

### 1.1 Local-First Architecture
GhostFlow is engineered around a local-first security boundary. Source code parsing, AST extraction, contract cross-validation, causal graph generation, and repair proposal diffing execute entirely on the developer's local machine inside the local Python and Node runtime.
- Source code is never uploaded to external servers, cloud databases, or AI platforms during standard operation.
- Analysis is read-only and static; target project code is never imported as an executable Python module or executed in a Node.js process.

### 1.2 Filesystem Root Boundary Enforcement (`GHOSTFLOW_ALLOWED_ROOTS`)
To prevent arbitrary path traversal or unauthorized directory scanning:
- The backend validates all scan and repair targets using `_verify_allowed_project()`.
- Projects must reside within directories explicitly authorized in `GHOSTFLOW_ALLOWED_ROOTS` (default: current working directory).
- Attempts to target paths outside the allowed roots are rejected with HTTP 403 Forbidden.

### 1.3 Strict Repair Safety Boundary (`SAFE_AUTOFIX_RULES`)
Automatic patch generation and application are strictly restricted by an immutable code invariant:
```python
SAFE_AUTOFIX_RULES = frozenset({"API002", "API003", "API004"})
```
- **Only 3 deterministic, single-hunk rules** are permitted to generate executable patches:
  - `API002` (HTTP Method Mismatch): Replaces mismatched HTTP verb (e.g. `POST` -> `GET`).
  - `API003` (Path Parameter Name Mismatch): Renames parameter placeholder to align frontend with backend signature.
  - `API004` (Path Parameter Type Mismatch): Adjusts path parameter type annotation or parsing.
- **Architectural Rules (`API001`, `API005`–`API012`, etc.):** When multiple valid architectural resolutions exist (such as creating a new backend route versus deleting a frontend call), GhostFlow **refuses to fabricate code**. These are classified as **Diagnostic-Only Guidance**, requiring human developer implementation.

### 1.4 Human-in-the-Loop Approval & Transactional Rollback
- GhostFlow never modifies project files silently or automatically.
- Every patch requires explicit developer review of a syntax-highlighted unified diff.
- Before modifying any file on disk, a bit-for-bit backup is saved to `.ghostflow/backups/bk_<timestamp>_<id>/`.
- Rollback can be triggered with one click. If a file was manually modified after a patch was applied, the rollback engine detects the timestamp conflict and refuses to overwrite developer edits.
- Every patch application and rollback triggers an immediate fresh static scan to verify contract resolution and confirm zero introduced regressions.

### 1.5 Cloud Authentication & Fail-Closed Boundaries
- **Local Scanner:** Requires zero authentication and runs 100% offline.
- **Cloud Workspaces:** Optional collaboration features use Supabase Auth (PKCE flow). If Supabase credentials are not configured, cloud endpoints fail closed gracefully while local scanning remains entirely functional.
- **GitHub Public Scanning:** Remote GitHub repositories are cloned into isolated, temporary read-only sandboxes. File modification and repair assistant operations are disabled for remote repositories.

### 1.6 Dual-Mode CORS Hardening
- **Development Mode:** Permissive loopback regex (`^https?://(localhost|127\.0\.0\.1)(:\d+)?$`) enables dynamic preview servers and test runners. Hostname spoofing attempts (`localhost.evil.com`) and untrusted external origins are rejected with HTTP 400 Bad Request.
- **Production Mode (`GHOSTFLOW_ENV=production`):** Dynamic loopback regex is disabled. The server strictly permits origins declared in `GHOSTFLOW_ALLOWED_ORIGINS`.

---

## 2. Empirical Scanner Accuracy & Evaluation Methodology

GhostFlow maintains transparency regarding detection accuracy. We clearly distinguish synthetic controlled fixture results from unfamiliar real-world codebase evaluations.

### 2.1 Synthetic Controlled Benchmarks
On controlled synthetic benchmark fixtures (`tests/test_accuracy_dataset.py`) covering 374 evaluated defect points across 10 deterministic contract rules:
- **Precision:** 1.00 (100%)
- **Recall:** 1.00 (100%)
- **F1 Score:** 1.00 (100%)
- *Explanation:* In controlled fixtures with explicit syntax patterns and clean directory structures, the AST parser correctly identifies all true positives without false alarms.

### 2.2 Unfamiliar Real-World Codebase Evaluation
When evaluated against 4 unfamiliar repositories with novel directory structures and diverse developer patterns (`unfamiliar-a-react-fastapi`, `unfamiliar-b-react-express`, `unfamiliar-c-python-service`, `unfamiliar-express-fullstack` across 32 evaluated points):
- **True Positives ($TP$):** 29
- **False Positives ($FP$):** 2
- **False Negatives ($FN$):** 3
- **Precision:** **93.5%** ($\frac{29}{29+2}$)
- **Recall:** **90.6%** ($\frac{29}{29+3}$)
- **F1 Score:** **0.92** ($2 \times \frac{0.935 \times 0.906}{0.935 + 0.906}$)

> [!CAUTION]
> **GhostFlow does not claim 100% accuracy on arbitrary production codebases.** Developers must verify findings against their project context.

---

## 3. Known Limitations & Technical Gaps

### 3.1 Frontend-Only Projects Require OpenAPI Specification
- If a repository contains frontend React client code but no local backend route definitions (e.g. consuming a third-party microservice or external REST API), GhostFlow cannot cross-reference calls against backend ASTs.
- *Mitigation:* Supply an OpenAPI/Swagger JSON or YAML file via the scan form or check **Auto-detect specification**.

### 3.2 Dynamic Runtime URLs
- Static AST parsing resolves string literals, template literals with variable substitution, and standard API client configurations.
- Endpoints constructed via complex runtime logic (e.g. `api.get(calculateDynamicEndpoint(user.role))`) cannot be statically determined without static type annotations or explicit route constants.

### 3.3 Highly Abstracted Client Wrappers
- Custom HTTP client factories that heavily wrap Axios or Fetch across multiple layers of indirection require standard naming conventions or `VITE_` / `REACT_APP_` environment variable patterns to resolve baseUrl prefixes.

### 3.4 Windows Symlink Traversal
- On Windows systems without Developer Mode enabled, non-admin accounts cannot create or traverse filesystem symlinks. GhostFlow safely ignores symlinks on Windows to prevent `OSError: [WinError 1314] A required privilege is not held by the client`.

### 3.5 AI Advisory Layer Boundaries
- The optional AI Advisory Layer (`GHOSTFLOW_AI_ENABLED`) provides natural language remediation explanations.
- External AI transmission is **disabled by default** (`GHOSTFLOW_EXTERNAL_AI_ENABLED=false`).
- If opted into by the developer, credentials and sensitive tokens are scrubbed (`[REDACTED]`) before transmission.
- AI suggestions are purely advisory and cannot bypass the `SAFE_AUTOFIX_RULES` restriction or human approval gate.

