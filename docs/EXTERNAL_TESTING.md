# GhostFlow Beta 1.0 — External Developer Testing Guide

Welcome to the GhostFlow Beta testing program! This guide is written for software engineers, tech leads, and QA practitioners who are trying GhostFlow for the first time.

GhostFlow is an evidence-backed static analyzer that detects API contract drift, parameter mismatches, and schema discrepancies between frontends (React, TypeScript) and backends (FastAPI, Express, SQLAlchemy) before runtime.

---

## 1. Quick Setup (Under 3 Minutes)

### Prerequisites
- Python 3.10+ (Check with `python --version`)
- Node.js 18+ (Check with `node --version`)
- Git

### Installation Steps

1. **Clone and enter the workspace:**
   ```bash
   git clone https://github.com/your-org/ghostflow.git
   cd ghostflow
   ```

2. **Set up Python environment:**
   ```bash
   # Windows PowerShell:
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt

   # macOS / Linux Bash:
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   ```

3. **Install Frontend dependencies:**
   ```bash
   cd frontend
   npm install
   cd ..
   ```

4. **Launch Backend Service:**
   ```bash
   # In terminal 1 (with .venv active):
   python -m uvicorn backend.api.main:app --port 8000 --host 127.0.0.1
   ```

5. **Launch Frontend Dashboard:**
   ```bash
   # In terminal 2:
   cd frontend
   npm run dev
   ```

6. Open your browser at: **[http://localhost:5173/#workspace](http://localhost:5173/#workspace)**

---

## 2. Your First Test Walkthrough

### Step A: Test with the Embedded Demo Fixture
To familiarize yourself with GhostFlow without using your own codebase:
1. In the **Scan a local project** form, click the quick link: **Run demo project** (or type `./fixtures/demo-project`).
2. Click **Run scan**.
3. **What to observe:**
   - Analysis completes in less than 500ms.
   - The Compact Project Bar displays **5 findings · 5 calls · 5 routes**.
   - Defect categories show **API Contracts** (3) and **Configuration** (2).

### Step B: Inspect Finding Evidence
1. Click the first defect: `[API002] HTTP Method Mismatch`.
2. Look at the right-hand panel under **SOURCE EVIDENCE**.
3. **What to observe:**
   - Both the frontend file (`src/api.ts`) and backend file (`backend/main.py`) are cited with exact line numbers.
   - The mismatch is clearly highlighted: client sends `POST`, but backend endpoint expects `GET`.

### Step C: Test the Safe Repair Assistant
1. In the right panel, click the tab **Safe Repair Assistant**.
2. Review the proposed unified diff preview.
3. Click **Approve & apply patch**.
4. **What to observe:**
   - GhostFlow creates an automatic backup in `.ghostflow/backups/`.
   - The file is patched.
   - An independent re-scan automatically verifies the fix: `Resolved: 1 finding · New: 0`.
5. Click **Roll back patch**.
6. **What to observe:**
   - The original file is restored immediately. The baseline 5 findings reappear.

### Step D: Test with Your Own Fullstack Project
1. Enter the absolute path to your own local repository (e.g. `C:\Users\you\dev\my-app` or `/home/you/dev/my-app`).
2. *Note: If your project directory is outside the GhostFlow folder, add your project folder to `GHOSTFLOW_ALLOWED_ROOTS` in `.env` (e.g. `GHOSTFLOW_ALLOWED_ROOTS=.;C:\Users\you\dev`).*
3. Click **Run scan**.
4. If your project has an OpenAPI specification (Swagger `openapi.json`), you can specify its path in the scan form or check **Auto-detect specification**.

---

## 3. External Tester Practical Checklist

Please complete and check off the following items during your evaluation:

- [ ] **Installation:** Backend dependencies installed without compilation errors.
- [ ] **Installation:** Frontend dependencies installed without `npm ERR!`.
- [ ] **Startup:** Backend started and confirmed healthy on `http://127.0.0.1:8000/api/health`.
- [ ] **Startup:** Frontend started and connected cleanly (green "Connected" pill).
- [ ] **Demo Scan:** Demo project scanned in under 1 second.
- [ ] **Evidence:** Line numbers and source citations matched actual fixture files.
- [ ] **Safe Repair:** Unified diff preview was legible and accurate.
- [ ] **Approval:** Explicit approval requirement functioned properly.
- [ ] **Rollback:** 1-Click Rollback successfully restored the file without corruption.
- [ ] **Architecture:** 2D DAG Graph rendered nodes and edges.
- [ ] **3D Orbit:** 3D Orbit view rendered WebGL canvas with camera navigation.
- [ ] **Scan History:** Re-scanning populated historical records in the history tab.
- [ ] **Personal Project:** Attempted scanning at least one custom repository.

---

## 4. Structured Tester Feedback Questionnaire

Please copy the template below and share your findings with the GhostFlow engineering team:

```markdown
### GhostFlow Beta 1.0 — Tester Feedback Form

**Tester Name / GitHub Handle:** 
**Operating System:** [e.g. Windows 11 / macOS Sonoma / Ubuntu 22.04]
**Python Version:** [e.g. 3.12.2]
**Node Version:** [e.g. 20.11.0]
**Tested Frameworks:** [e.g. FastAPI + React, Express + Vue, etc.]

1. What worked smoothly?
- 

2. What failed, threw an error, or broke?
- 

3. What was confusing or non-intuitive in the UI?
- 

4. Did you experience any false positives (GhostFlow reported an error that wasn't an actual bug)?
- 

5. Did you experience any false negatives (GhostFlow missed an integration bug)?
- 

6. Did you encounter any installation or environment difficulties?
- 

7. What essential features are currently missing for your daily workflow?
- 

8. General impressions & overall rating (1 to 10):
- 
```

---

## 5. Privacy & Data Boundary Commitment

> [!IMPORTANT]
> **GhostFlow is local-first by design.**
> - GhostFlow **never** sends your source code, file contents, or database credentials to a remote cloud or LLM service by default.
> - When reporting bugs or feedback, **do not paste proprietary source code, secrets, API keys, or private internal URLs**.
> - Sanitize all log outputs before submitting feedback tickets.

