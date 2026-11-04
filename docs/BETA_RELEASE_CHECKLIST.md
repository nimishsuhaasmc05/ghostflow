# GhostFlow Beta 1.0 — Release Packaging & Pre-Release Checklist

**Version:** 0.4.0 (Beta 1.0)  
**Classification:** Release Preparation & Hygiene Document  
**Status:** Pre-Release Checklist Completed (Internal Freeze)

---

## 1. Release Inclusions & Exclusions Matrix

When preparing a distribution package or repository archive for external testing, strict boundary rules must be observed:

### Files to Include in Beta Package
- [x] **Source Code:**
  - `backend/` (FastAPI endpoints, AST parser, causal graph engine, repair generator, transaction manager).
  - `frontend/` (Vite, React 18 dashboard, 2D DAG viewer, 3D WebGL Orbit canvas, components, context, styles).
- [x] **Documentation:**
  - `README.md` (Root documentation).
  - `docs/ARCHITECTURE.md` (System architecture and Mermaid specifications).
  - `docs/INSTALLATION.md` (Setup, startup, and troubleshooting guide).
  - `docs/DEMO_GUIDE.md` (Structured 10-part live presentation script).
  - `docs/EXTERNAL_TESTING.md` (Testing walkthrough and feedback questionnaire).
  - `docs/SECURITY_AND_LIMITATIONS.md` (Security model, invariants, and empirical accuracy).
  - `docs/BETA_RELEASE_CHECKLIST.md` (This packaging and hygiene checklist).
- [x] **Configuration Templates:**
  - `.env.example` (Sanitized template with zero real credentials).
  - `.gitignore` (Verified exclusion rules).
  - `requirements.txt` (Minimal Python package manifest).
  - `frontend/package.json` & `frontend/tsconfig.json` (Frontend package manifests).
- [x] **Test Fixtures & Suites:**
  - `fixtures/demo-project/` (Clean test fixture for demonstrations).
  - `tests/` (Automated pytest suite and CORS test suite).
  - `frontend/src/__tests__/` (Vitest frontend component test suites).

### Files Stricly Excluded from Distribution
- [x] **Active Environment Files:** `.env`, `.env.local`, `.env.*.local` (May contain real keys).
- [x] **Virtual Environments:** `.venv/`, `venv/`, `env/`.
- [x] **Node Dependencies:** `node_modules/`, `frontend/node_modules/`.
- [x] **Local Databases & State:** `*.db`, `*.sqlite`, `*.sqlite3`, `ghostflow.db`.
- [x] **User Backups & Staging:** `.ghostflow/`, `.ghostflow/backups/`, `scratch/`, `fixtures/disposable*`.
- [x] **Test & Build Artifacts:** `__pycache__/`, `.pytest_cache/`, `test-results/`, `playwright-report/`, `dist/`, `frontend/dist/`.
- [x] **Temporary Logs:** `*.log`, debug transcripts.
- [x] **Operating System Clutter:** `.DS_Store`, `Thumbs.db`.

---

## 2. Pre-Release Verification Checklist

Every item below must be independently verified before authorizing any external beta demonstration:

### A. Repository & Git Hygiene
- [x] `git status --short` verified: zero untracked credentials, zero staged production keys.
- [x] `git branch --show-current` confirmed: `master` (or designated release branch).
- [x] No Git tags (`v0.4.0-beta`, etc.) created prematurely.
- [x] No remote Git push or deployment executed.
- [x] `.gitignore` verified to block `.env`, `.ghostflow/`, `*.db`, `scratch/`.

### B. Security & Invariant Enforcement
- [x] Safe autofix rule invariant confirmed in `backend/scanner/ghostflow/repair.py`:
  `SAFE_AUTOFIX_RULES = frozenset({"API002", "API003", "API004"})`.
- [x] CORS dual-mode policy confirmed in `backend/api/main.py`: dynamic loopback regex disabled when `GHOSTFLOW_ENV=production`.
- [x] Filesystem path traversal protection confirmed in `_verify_allowed_project()`.
- [x] External AI cloud transmission disabled by default (`GHOSTFLOW_EXTERNAL_AI_ENABLED=false`).
- [x] Zero hardcoded internal test ports or API keys in source code.

### C. Automated Test Verification
- [x] **CORS Security Tests:** `pytest tests/test_cors_security.py -v` -> 7 passed.
- [x] **Backend Regression Tests:** `pytest -q` -> 597 passed, 2 skipped.
- [x] **Frontend Unit & Component Tests:** `npm test` -> 90 passed across 13 test files.
- [x] **Production Bundle Build:** `npm run build` -> `tsc -b && vite build` completed with zero errors.
- [x] **Live Browser E2E Workflows:** 14/14 milestones verified on running browser.

### D. Documentation & Demonstration Readiness
- [x] Root `README.md` structured with all 19 technical sections.
- [x] All internal documentation links in `docs/` point to valid existing files.
- [x] Demo script (`docs/DEMO_GUIDE.md`) validated against `./fixtures/demo-project`.
- [x] Accuracy claims accurately reflect 93.5% precision / 90.6% recall on unfamiliar projects vs 100% on controlled synthetic fixtures.

---

## 3. Distribution Rules

> [!WARNING]
> - **DO NOT** generate or distribute a ZIP archive containing credentials, private backups, or personal developer folders.
> - **DO NOT** create a Git release tag or push release packages until external beta authorization is formally signed off.
> - This repository is prepared for a **controlled, evidence-grounded developer demonstration**.

