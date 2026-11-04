# GhostFlow MVP v2 — Installation & Setup Guide

**Version:** 0.4.0 (Beta 1.0)  
**Target Environment:** Local Developer Machine (Windows, macOS, Linux)

---

## 1. System Prerequisites

Before installing GhostFlow, ensure your workstation meets the following requirements:

| Tool | Minimum Version | Recommended Version | Verification Command |
| :--- | :--- | :--- | :--- |
| **Python** | 3.10+ | 3.12+ | `python --version` |
| **Node.js** | 18.0+ | 20.0+ LTS | `node --version` |
| **npm** | 9.0+ | 10.0+ | `npm --version` |
| **Git** | 2.30+ | Latest | `git --version` |

> [!NOTE]
> GhostFlow does not require Docker, external databases, or cloud accounts for local analysis. The local scanner runs completely offline with an embedded SQLite database.

---

## 2. Step-by-Step Installation

### Step 1: Clone the Repository
Clone the GhostFlow repository to your local drive:
```bash
git clone https://github.com/your-org/ghostflow.git
cd ghostflow
```

### Step 2: Set Up Python Virtual Environment
It is strongly recommended to use an isolated Python virtual environment:

**On Windows (PowerShell):**
```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
```
*(If PowerShell blocks script execution, run: `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass`)*

**On macOS / Linux (Bash/Zsh):**
```bash
python3 -m venv .venv
source .venv/bin/activate
```

### Step 3: Install Backend Python Dependencies
Install the required Python packages into your active virtual environment:
```bash
pip install -r requirements.txt
```
Verified core packages installed:
- `fastapi` (API service)
- `uvicorn` (ASGI web server)
- `pydantic` (Data models & AST serialization)
- `pytest` & `httpx` (Testing & HTTP transport)
- `PyYAML` (OpenAPI specification parser)

### Step 4: Install Frontend Node Dependencies
Navigate into the `frontend/` directory and install the JavaScript dependencies:
```bash
cd frontend
npm install
cd ..
```
Verified core packages installed:
- `react` 18 / 19 & `react-dom`
- `vite` (Bundler & dev server)
- `@xyflow/react` (2D DAG flow graph)
- `three` & `@types/three` (3D WebGL Orbit canvas)
- `lucide-react` (Interface iconography)
- `vitest` (Frontend unit testing)

---

## 3. Environment Configuration

GhostFlow works out of the box with default settings. No configuration files are required for local scanning.

If you wish to customize security boundaries, port bindings, or allowlists:

1. Copy the example configuration template:
   ```bash
   # Windows (PowerShell)
   Copy-Item .env.example .env

   # Linux / macOS
   cp .env.example .env
   ```

2. Key Configuration Variables:

| Variable | Default Value | Description |
| :--- | :--- | :--- |
| `GHOSTFLOW_ALLOWED_ROOTS` | `.` (Current directory) | Semicolon (Windows) or colon (Unix) separated paths permitted for scanning and repair. Rejects paths outside these roots with HTTP 403. |
| `GHOSTFLOW_ALLOWED_ORIGINS`| *(Empty)* | Additional explicit trusted origins for CORS (e.g. `http://custom-domain.local`). |
| `GHOSTFLOW_ENV` | `development` | Set to `production` in cloud container deployments to disable dynamic loopback regex. |
| `GHOSTFLOW_HISTORY_DIR` | `~/.ghostflow` | Storage path for local SQLite database and transaction backups. |
| `VITE_GHOSTFLOW_API` | `http://127.0.0.1:8000` | Frontend API connection string (set in `frontend/.env` if backend runs on a non-standard port). |

> [!WARNING]
> Never put actual production credentials, database passwords, or private keys into `.env`. GhostFlow never requests or requires production credentials for static contract scanning.

---

## 4. Starting the Application

Running GhostFlow requires two concurrent processes: the FastAPI backend service and the Vite frontend dashboard.

### Process 1: Start the Backend Service
Open your first terminal in the repository root (with your `.venv` activated):
```bash
python -m uvicorn backend.api.main:app --port 8000 --host 127.0.0.1 --reload
```
You should see:
```text
INFO:     Started server process [PID]
INFO:     Waiting for application startup.
INFO:     Application startup complete.
INFO:     Uvicorn running on http://127.0.0.1:8000 (Press CTRL+C to quit)
```
Verify backend health in your browser or with curl:
```bash
curl http://127.0.0.1:8000/api/health
# Returns: {"status":"ok","service":"ghostflow-local-scanner"}
```

### Process 2: Start the Frontend Dashboard
Open a second terminal, navigate to `frontend/`, and launch the Vite dev server:
```bash
cd frontend
npm run dev
```
You should see:
```text
  VITE v8.3.5  ready in 180 ms

  ➜  Local:   http://localhost:5173/
  ➜  Network: use --host to expose
  ➜  press h + enter to show help
```

### Process 3: Open the Workspace
Open your web browser and navigate to:
- **Interactive Overview & Product Tour:** [http://localhost:5173/](http://localhost:5173/)
- **Direct Workspace:** [http://localhost:5173/#workspace](http://localhost:5173/#workspace)

The green status indicator in the top-right corner should display **Connected**.

---

## 5. Running the Test Batteries

To independently verify your installation:

### 1. Backend Regression Suite
```bash
pytest -q
# Expected: 597 passed, 2 skipped in ~110-120s
```

### 2. CORS Security Suite
```bash
python -m pytest tests/test_cors_security.py -v
# Expected: 7 passed in ~1-2s
```

### 3. Frontend Unit & Component Tests
```bash
cd frontend
npm test
# Expected: 13 test files passed, 90 passed in ~12s
cd ..
```

### 4. Production Web Bundle Build
```bash
cd frontend
npm run build
# Expected: tsc -b && vite build finishes in ~1-2s with zero errors
cd ..
```

---

## 6. Troubleshooting & Common Issues

### Issue 1: Port 8000 Is Already in Use (`WinError 10048` or `EADDRINUSE`)
- **Cause:** Another local service or previous python process is bound to port 8000.
- **Solution:**
  1. Identify and terminate the occupying process, or:
  2. Launch GhostFlow on port 8008:
     ```bash
     python -m uvicorn backend.api.main:app --port 8008 --host 127.0.0.1
     ```
  3. Start the frontend with the custom port override:
     ```bash
     cd frontend
     # Windows PowerShell
     $env:VITE_GHOSTFLOW_API="http://127.0.0.1:8008"; npm run dev
     # Linux / macOS
     VITE_GHOSTFLOW_API="http://127.0.0.1:8008" npm run dev
     ```

### Issue 2: Frontend Shows "Backend: Disconnected"
- **Cause:** The frontend is unable to reach `http://127.0.0.1:8000/api/health`.
- **Solution:**
  1. Verify the backend terminal is running and did not exit with an error.
  2. Test `curl http://127.0.0.1:8000/api/health` directly.
  3. Check browser developer console (F12) for CORS or network connection errors.

### Issue 3: Project Path Rejection (HTTP 403 Forbidden)
- **Error:** `Project path is outside GHOSTFLOW_ALLOWED_ROOTS.`
- **Cause:** GhostFlow's security boundary prevents scanning directories outside permitted root folders.
- **Solution:** Add the directory you want to scan to `GHOSTFLOW_ALLOWED_ROOTS` in `.env`:
  ```bash
  # Windows: semicolon-separated
  GHOSTFLOW_ALLOWED_ROOTS=.;C:\Users\username\Projects
  # Linux / macOS: colon-separated
  GHOSTFLOW_ALLOWED_ROOTS=.:/home/username/projects
  ```

### Issue 4: PowerShell Script Execution Error
- **Error:** `File ... cannot be loaded because running scripts is disabled on this system.`
- **Solution:** Run this one-time command in your PowerShell session:
  ```powershell
  Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
  ```

