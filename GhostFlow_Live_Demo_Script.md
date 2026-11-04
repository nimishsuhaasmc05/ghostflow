# GhostFlow MVP v2 — Live Demonstration Script & Presenter Guide

**Target Duration:** 7–10 minutes  
**Target Fixture:** `./fixtures/demo-project` (Embedded React + FastAPI fullstack workspace)  
**Host Application URLs:**
- Frontend: `http://localhost:5173/#workspace`
- Backend Service: `http://127.0.0.1:8000/api/health`

---

## Demonstration Setup & Pre-Flight Checklist

Before beginning the presentation, verify in two separate terminals:
1. **Backend Terminal:**
   ```bash
   python -m uvicorn backend.api.main:app --port 8000 --host 127.0.0.1
   ```
   *Check: `curl http://127.0.0.1:8000/api/health` returns status `ok`.*
2. **Frontend Terminal:**
   ```bash
   cd frontend && npm run dev
   ```
   *Check: Browser loaded at `http://localhost:5173/#workspace` displays green "Connected" status pill.*

---

## Step-by-Step Demonstration Execution (15 Steps)

### Step 1: Introduction & Context Setting
- **User Action:** Presenter stands at browser showing the GhostFlow Workspace overview.
- **Expected Screen:** Clean workspace header with "Local Analyzer", breadcrumb `Workspace / Overview`, and empty scan input.
- **What to Explain:**  
  *"Modern fullstack engineering has a blindspot: frontends and backends are built in parallel, and their connection contracts break silently. GhostFlow is a local-first static analyzer that inspects TypeScript frontends and Python backends simultaneously, catching integration drift in milliseconds with zero code execution."*
- **Possible Failure & Recovery:**  
  *Failure:* Status pill in topbar shows "Disconnected".  
  *Recovery:* Confirm backend terminal is running on port 8000; click "Retry" on the status pill.

---

### Step 2: Open Test Project
- **User Action:** In the scan form input (`placeholder="/path/to/your/project"`), click the convenient link **Run demo project** or type `./fixtures/demo-project`.
- **Expected Screen:** Input field populated with `./fixtures/demo-project`. The blue **Run scan** button activates.
- **What to Explain:**  
  *"We will scan an integration fixture containing real React calls and FastAPI route handlers. GhostFlow needs no Docker containers, no active server, and no build step."*
- **Possible Failure & Recovery:**  
  *Failure:* Input text is cleared accidentally.  
  *Recovery:* Click the blue link `Run demo project` again.

---

### Step 3: Start the Scan
- **User Action:** Click the **Run scan** button (or press Enter).
- **Expected Screen:** Progress strip briefly indicates *Scanning project... -> Building findings graph...* and in under 400ms renders the populated dashboard.
- **What to Explain:**  
  *"Notice how fast that was. Within 400 milliseconds, GhostFlow parsed the AST of both client and server files, cross-referenced every HTTP call against route declarations, and built the full defect matrix."*
- **Possible Failure & Recovery:**  
  *Failure:* Scan times out or throws 403 Forbidden.  
  *Recovery:* Verify `GHOSTFLOW_ALLOWED_ROOTS=.` in `.env` or project root.

---

### Step 4: Inspect Actual Findings
- **User Action:** Direct audience attention to the Compact Project Bar and Findings Panel.
- **Expected Screen:** Compact project bar displays: `./fixtures/demo-project` with **5 findings · 5 calls · 5 routes**. Findings list shows 5 cards with severity badges:
  - `[API002] HTTP Method Mismatch` (High)
  - `[API001] No matching backend route` (High)
  - `[API003] Path parameter name mismatch` (Medium)
  - `[CFG001] Missing .env.example variable` (Medium)
  - `[CFG003] Incompatible CORS configuration` (High)
- **What to Explain:**  
  *"GhostFlow detected five real contract defects spanning API routes, parameter naming, and security configuration. Each finding has an explicit severity rating and confidence level."*
- **Possible Failure & Recovery:**  
  *Failure:* Finding list is filtered out.  
  *Recovery:* Click "All Categories" pill to reset filters.

---

### Step 5: Open Source Evidence
- **User Action:** Click on the finding `[API002] HTTP Method Mismatch`.
- **Expected Screen:** Right-hand detail panel loads the finding. Under **SOURCE EVIDENCE**, two side-by-side citations appear:
  - Frontend: `src/api.ts:14` with code snippet `method: 'POST'`
  - Backend: `backend/main.py:22` with code snippet `@router.get('/api/orders')`
- **What to Explain:**  
  *"GhostFlow doesn't just guess—it cites exact source code evidence. Here, our frontend is sending a POST request to `/api/orders`, but our backend route only accepts GET. This would have caused an HTTP 405 Method Not Allowed crash at runtime."*
- **Possible Failure & Recovery:**  
  *Failure:* Code snippet is clipped.  
  *Recovery:* Scroll down the right detail panel slightly.

---

### Step 6: Explain Root-Cause Grouping & Cascading Suppression
- **User Action:** Click the category filter pill **API Contracts** (3 defects) and point out the root-cause badges.
- **Expected Screen:** Findings filtered to API contracts. Primary defects are clearly distinguished from derived symptoms.
- **What to Explain:**  
  *"When a route breaks, compilers usually throw multiple errors: 404, unhandled promise rejection, missing response shape. GhostFlow's causal dependency engine links these together, highlighting the primary breaking change and suppressing secondary cascading noise."*
- **Possible Failure & Recovery:**  
  *Failure:* Category pill doesn't register click.  
  *Recovery:* Click directly on the label text or border of the category card.

---

### Step 7: Inspect Repair Proposal & Diff
- **User Action:** In the right detail panel, click the tab **Safe Repair Assistant**.
- **Expected Screen:** Safe Repair Assistant view loads. Shows:
  - Root-cause explanation card with Expected vs Actual behavior.
  - Unified diff preview:
    ```diff
    --- src/api.ts
    +++ src/api.ts
    @@ -13,3 +13,3 @@
    -    method: 'POST',
    +    method: 'GET',
    ```
- **What to Explain:**  
  *"GhostFlow adheres to strict safety invariants. Under rule `SAFE_AUTOFIX_RULES = frozenset({'API002', 'API003', 'API004'})`, only deterministic fixes generate code patches. Here, GhostFlow produced an exact, verified diff."*
- **Possible Failure & Recovery:**  
  *Failure:* Spinner persists on repair analysis.  
  *Recovery:* Click "Retry repair analysis" button on the card.

---

### Step 8: Reject a Repair Proposal (Human Control Demo)
- **User Action:** Click **Deterministic Coordinated Fix**, then click **Reject Proposal**. Type *"Backend should accept POST instead"* and click **Confirm Reject**.
- **Expected Screen:** Proposal state changes to red `rejected` status with text: *This repair proposal was rejected.*
- **What to Explain:**  
  *"Human developer control is paramount. GhostFlow never modifies code silently. If an architectural decision calls for changing the backend instead of the frontend, the developer simply rejects the proposal."*
- **Possible Failure & Recovery:**  
  *Failure:* Reject input doesn't accept typing.  
  *Recovery:* Click "Cancel / Reject" toggle to reopen text input.

---

### Step 9: Explicitly Approve a Supported Repair
- **User Action:** On the single-file deterministic repair card, click **Approve & apply patch**.
- **Expected Screen:** Button changes to *Applying & re-scanning...* for ~300ms.
- **What to Explain:**  
  *"Now we approve the verified patch. Watch what happens behind the scenes: GhostFlow generates an immutable backup, stages the patch atomically, writes the file, and triggers a fresh static scan."*
- **Possible Failure & Recovery:**  
  *Failure:* Button is disabled because repository is read-only.  
  *Recovery:* Ensure you scanned `./fixtures/demo-project` (local writable workspace), not a remote GitHub URL.

---

### Step 10: Verify Backup Creation & Patch Application
- **User Action:** Observe the green verification card that appears post-application.
- **Expected Screen:** Green banner displays:
  - `Static scan verification report · ✓ Applied`
  - Stats: `Resolved: 1` | `Still Existing: 4` | `New: 0`
  - Backup identifier: `Backup: bk_202611...`
- **What to Explain:**  
  *"The patch was applied. GhostFlow saved a bit-for-bit backup in `.ghostflow/backups/`. Notice the defect count dropped from 5 to 4 findings, and the HTTP method mismatch is resolved."*
- **Possible Failure & Recovery:**  
  *Failure:* Still Existing count shows unexpected number.  
  *Recovery:* Point out that other intentional defects (`API001`, `API003`, `CFG001`, `CFG003`) remain active as intended.

---

### Step 11: Run Independent Verification
- **User Action:** Point out the stat `New: 0` on the verification card.
- **Expected Screen:** Zero introduced regressions badge clearly visible.
- **What to Explain:**  
  *"This is Independent Verification. Rather than trusting that a patch works, GhostFlow immediately re-ran the full static scanner engine over the repository. It verified that the target defect was resolved and that zero regressions were introduced."*
- **Possible Failure & Recovery:**  
  *Failure:* Audience asks about manual re-scan.  
  *Recovery:* Click "Rescan" in the compact project bar to prove the same 4 findings persist.

---

### Step 12: Demonstrate 1-Click Rollback
- **User Action:** Click the button **Roll back patch** on the verification card.
- **Expected Screen:** Banner updates to: `Rollback completed · Restored`. Target file `src/api.ts` is restored from backup, and finding count returns to 5.
- **What to Explain:**  
  *"If anything goes wrong, rollback is instant and lossless. GhostFlow restored the original file bit-for-bit from the backup snapshot and verified the baseline with another static scan."*
- **Possible Failure & Recovery:**  
  *Failure:* Rollback throws conflict error.  
  *Recovery:* Occurs only if external manual edits touched the file; backup remains intact in `.ghostflow/backups/`.

---

### Step 13: Show 2D and 3D Architecture Graphs
- **User Action:** In the left sidebar, click **Root-cause graph**. Explore the 2D flow graph, then click **3D Orbit** in the toolbar. Drag with mouse to orbit.
- **Expected Screen:**
  - 2D DAG flow renders interactive nodes for `api.ts`, route endpoints, and defect lines.
  - 3D WebGL Orbit view displays glowing spheres: Cyan for client, Blue for routes, Green for handlers, Red for defects.
- **What to Explain:**  
  *"GhostFlow provides spatial visualization. The 2D DAG shows topological call hierarchies. Switching to 3D Orbit gives full architectural awareness, highlighting where broken contracts live in 3D space."*
- **Possible Failure & Recovery:**  
  *Failure:* 3D canvas is black (WebGL context loss in VM).  
  *Recovery:* Click "2D Flow" button in toolbar to return to the interactive SVG DAG.

---

### Step 14: Show Scan History & Comparative Diffing
- **User Action:** Click **Scan history** in the left sidebar.
- **Expected Screen:** Historical scan list loaded from SQLite with dates, scan IDs, and defect counts.
- **What to Explain:**  
  *"Every scan is persisted in a local SQLite database. We can select an older baseline scan and a newer scan, click 'Compare Scans', and see exact delta metrics tracking contract drift over time."*
- **Possible Failure & Recovery:**  
  *Failure:* Compare dropdowns disabled.  
  *Recovery:* Ensure at least two scans exist in history (our demo scan plus rollback provides two scans).

---

### Step 15: Conclude with Product Value
- **User Action:** Navigate back to Overview.
- **Expected Screen:** Full dashboard in clean operational state.
- **What to Explain:**  
  *"To summarize: GhostFlow catches integration bugs before runtime, requires zero configuration, executes zero untrusted code, and provides safe, verified repairs with instant rollback. Thank you, and I look forward to your questions."*
