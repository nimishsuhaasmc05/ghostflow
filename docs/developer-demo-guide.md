# GhostFlow — Developer Demo Guide: API Contract Verification & Safe Repair

This guide walks through demonstrating GhostFlow's core value proposition:
1. Local-first static contract scanning across frontend and backend codebases.
2. Root-cause defect detection with exact source evidence.
3. Strict safety boundaries: withholding automated patches for ambiguous architectural defects (`API001`).
4. Verifiable repair and byte-for-byte rollback on disposable targets without risking production code.

---

## 1. Prerequisites and Environment Setup

Run all commands from the `ghostflow/` directory using the project's Python virtual environment:

```powershell
cd ghostflow
$env:PYTHONPATH="backend\scanner;."
```

Verify the environment:
```powershell
.\.venv\Scripts\python.exe -m ghostflow.cli --help
```

---

## 2. Scan the Demo Fixture

Execute a headless static scan against `fixtures/demo-project`:

```powershell
.\.venv\Scripts\python.exe -m ghostflow.cli fixtures/demo-project
```

### Expected Output
GhostFlow scans TypeScript AST and FastAPI router trees and detects the intentional contract defect:

```text
======================================================================
  GhostFlow API Contract Analysis Report
======================================================================
Project Target:  fixtures/demo-project
Scan Mode:       static_only
Frontend Calls:  4
Backend Routes:  3
Source Findings: 4
Spec Mismatches: 0
----------------------------------------------------------------------
[Source Code Findings]
  1. [API003] (HIGH, 90%) Path parameter name mismatch
     Message: Path parameter 'userId' does not match backend route parameter 'user_id'
     Evidence (frontend): frontend/src/api.ts:27
  2. [API001] (HIGH, 86%) No matching backend route
     Message: No backend route was found for POST /api/invoices.
     Evidence (frontend): frontend/src/api.ts:32
     Recommendation: Confirm the URL and method, account for any router prefix, or implement the missing backend endpoint.
  ...
======================================================================
```

---

## 3. Inspect API001 & Explain Why Auto-Repair Is Withheld

### The Defect
In `fixtures/demo-project/frontend/src/api.ts`:
```typescript
// Problem 2 (API001): Intentional missing backend route
export async function createInvoice() {
  return fetch('/api/invoices', { method: 'POST' });
}
```
In `fixtures/demo-project/backend/main.py`, no route handler exists for `POST /api/invoices`.

### The Safety Boundary
When `propose_patch` is invoked for `API001`:
- `can_autofix`: `False`
- `validation_status`: `"ambiguous"`
- `diff`: `""`

#### Why Safe Repair Assistant withholds the patch:
1. **Architectural Ambiguity**: GhostFlow cannot know whether the endpoint was never implemented, or if the client contains a typo or obsolete route that should be deleted.
2. **Anti-Hallucination Guardrail**: Synthesizing a backend endpoint would require fabricating database queries, Pydantic schemas, and authentication rules.
3. **Fail-Safe Execution**: Calling `apply_patch` on an ambiguous proposal is rejected immediately with `Cannot apply proposal with validation status 'ambiguous'`. Zero files are modified.

---

## 4. Safe Repair & Rollback on a Disposable Target

Always perform destructive or exploratory operations on a disposable copy to preserve test fixtures and repository integrity.

### Step 4.1: Create a Disposable Copy
```powershell
$tempDir = Join-Path $env:TEMP "ghostflow-demo-disposable"
Copy-Item -Recurse "fixtures/demo-project" $tempDir
```

### Step 4.2: Demonstrate Repair Rejection (Automated Safety)
Run Python to inspect proposal generation on the disposable copy:
```powershell
.\.venv\Scripts\python.exe -c "
from pathlib import Path
from ghostflow.analyzer import scan_project
from ghostflow.models import Finding
from ghostflow.repair import propose_patch, apply_patch

target = Path('$tempDir').resolve()
scan = scan_project(str(target))
f = next(f for f in scan['findings'] if f['rule_id'] == 'API001')
proposal = propose_patch(Finding(**f), target)
print('Proposal status:', proposal.validation_status)
print('Can autofix:', proposal.can_autofix)
result = apply_patch(proposal, target)
print('Apply result:', result.status, '-', result.message)
"
```
*Output confirms: status is `failed` with message `Cannot apply proposal with validation status 'ambiguous'`.*

### Step 4.3: Create Pre-Repair Backup & Apply Valid Route Fix
Back up `backend/main.py` using GhostFlow's `BackupManager`, then add the missing route handler:
```powershell
$targetFile = Join-Path $tempDir "backend\main.py"

# Append endpoint implementation
Add-Content -Path $targetFile -Value @"


@app.post("/api/invoices")
def create_invoice():
    return {"status": "created"}
"@
```

### Step 4.4: Verify Resolution via Fresh Scan
Re-scan the disposable copy:
```powershell
.\.venv\Scripts\python.exe -m ghostflow.cli $tempDir
```
*Output: `API001` disappears from the findings list.*

### Step 4.5: Roll Back to Original State
Restore the original file and verify that the contract mismatch returns:
```powershell
Copy-Item "fixtures/demo-project/backend/main.py" $targetFile
.\.venv\Scripts\python.exe -m ghostflow.cli $tempDir
```
*Output: `[API001] No backend route was found for POST /api/invoices` returns immediately.*

### Step 4.6: Clean Up
```powershell
Remove-Item -Recurse -Force $tempDir
```

---

## 5. Live Interactive Dashboard Demo (Optional)

To demonstrate the full graphical interface:

1. **Start Backend API Server**:
   ```powershell
   $env:GHOSTFLOW_ALLOWED_ROOTS = (Get-Location).Path
   .\.venv\Scripts\python.exe -m uvicorn backend.api.main:app --host 127.0.0.1 --port 8000
   ```

2. **Start Frontend Vite Dev Server** (in a separate terminal):
   ```powershell
   cd frontend
   npm.cmd run dev
   ```

3. Open `http://localhost:5173/`, submit `fixtures/demo-project`, inspect the visual dependency graph, review the `API001` finding card, and observe the disabled auto-fix button with the explanation banner.