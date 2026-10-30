import os
import re
import sys
from pathlib import Path

# Ensure local scanner package is discoverable
_scanner_pkg = Path(__file__).resolve().parent.parent / "scanner"
if _scanner_pkg.is_dir() and str(_scanner_pkg) not in sys.path:
    sys.path.insert(0, str(_scanner_pkg))

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from ghostflow.models import (
    Finding,
    PatchProposal,
    RepairExplanation,
    RepairApplyResult,
    RollbackResult,
    ScanHistorySummary,
    ScanHistoryDetail,
    ScanComparisonResult,
)
from ghostflow.service import (
    scan_project,
    explain_finding,
    propose_patch,
    apply_patch,
    rollback_patch,
    save_scan,
    list_scans,
    get_scan,
    delete_scan,
    compare_historical_scans,
    SCAN_ID_RE,
    BACKUP_ID_RE,
)

app = FastAPI(title="GhostFlow Local Scanner", version="0.1.0", description="Local-first frontend/backend API contract analysis")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
    ],
    allow_credentials=False,
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)


def _verify_allowed_project(project_path: str) -> tuple[Path, list[Path]]:
    target = Path(project_path).expanduser().resolve()
    allowed_raw = os.environ.get("GHOSTFLOW_ALLOWED_ROOTS", str(Path.cwd().resolve()))
    allowed_roots = [Path(p).expanduser().resolve() for p in allowed_raw.split(os.pathsep) if p.strip()]
    if not any(target == root or root in target.parents for root in allowed_roots):
        raise HTTPException(status_code=403, detail="Project path is outside GHOSTFLOW_ALLOWED_ROOTS. Set that environment variable to a directory you trust.")
    return target, allowed_roots


class ScanRequest(BaseModel):
    project_path: str = Field(min_length=1, max_length=1000)
    openapi_path: str | None = Field(default=None, max_length=1000)
    auto_detect_openapi: bool = Field(default=True)


class CompareRequest(BaseModel):
    older_scan_id: str = Field(min_length=8, max_length=64)
    newer_scan_id: str = Field(min_length=8, max_length=64)


class GitHubValidateRequest(BaseModel):
    repo_url: str = Field(min_length=1, max_length=500)


class GitHubValidateResponse(BaseModel):
    valid: bool
    owner: str | None = None
    repo: str | None = None
    normalized_url: str | None = None
    is_read_only: bool = True
    message: str
    suggested_local_path: str | None = None
    can_scan_immediately: bool = False


class SampleProject(BaseModel):
    id: str
    name: str
    path: str
    description: str
    stack: str
    has_openapi: bool = False


GITHUB_REPO_RE = re.compile(r"^https://github\.com/([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+?)(?:\.git)?/?$")


@app.get("/api/health")
def health():
    return {"status": "ok", "service": "ghostflow-local-scanner"}


@app.get("/api/projects/sample-list", response_model=list[SampleProject])
def get_sample_projects():
    """Return available sample and benchmark fixtures that can be scanned locally."""
    return [
        SampleProject(
            id="demo-project",
            name="Demo Project (Starter)",
            path="./fixtures/demo-project",
            description="Reference React + FastAPI project with intentional method and parameter drift.",
            stack="React / TS + FastAPI / Pydantic",
            has_openapi=False,
        ),
        SampleProject(
            id="ecommerce-app",
            name="Ecommerce Application",
            path="./fixtures/ecommerce-app",
            description="Multi-service retail scenario with cart method and path parameter mismatches.",
            stack="React + Axios + FastAPI",
            has_openapi=False,
        ),
        SampleProject(
            id="cloud-platform-portal",
            name="Cloud Platform Portal",
            path="./fixtures/cloud-platform-portal",
            description="Deployment orchestration portal with complex Pydantic request/response schemas.",
            stack="React + TypeScript + FastAPI",
            has_openapi=True,
        ),
        SampleProject(
            id="independent-telehealth-portal",
            name="Telehealth Portal",
            path="./fixtures/independent-telehealth-portal",
            description="Healthcare portal with Literal and Union type constraints across layers.",
            stack="React + TypeScript + FastAPI",
            has_openapi=True,
        ),
        SampleProject(
            id="unfamiliar-project-test",
            name="Unfamiliar Project Benchmark",
            path="./fixtures/unfamiliar-project-test",
            description="Complex synthetic project for testing unfamiliar codebases with zero prior schema hints.",
            stack="React + Vite + FastAPI",
            has_openapi=False,
        ),
    ]


@app.post("/api/projects/validate-github", response_model=GitHubValidateResponse)
def validate_github_repository(request: GitHubValidateRequest):
    """Validate a public GitHub repository URL, enforce read-only boundary, and detect existing local clone."""
    url = request.repo_url.strip()
    match = GITHUB_REPO_RE.match(url)
    if not match:
        raise HTTPException(
            status_code=400,
            detail="Invalid GitHub repository URL. Must be in the format: https://github.com/owner/repository"
        )
    owner, repo_name = match.group(1), match.group(2)
    normalized_url = f"https://github.com/{owner}/{repo_name}"

    # Search for an already-cloned local copy in external_repos or fixtures
    suggested_path: str | None = None
    can_scan = False
    possible_dirs = [
        Path.cwd().parent / "external_repos" / repo_name,
        Path.cwd() / "external_repos" / repo_name,
        Path.cwd() / "fixtures" / repo_name,
    ]
    for p in possible_dirs:
        try:
            if p.is_dir():
                suggested_path = str(p.resolve())
                can_scan = True
                break
        except Exception:
            pass

    msg = (
        f"Public repository '{owner}/{repo_name}' connected (read-only mode). "
        + ("Local clone detected and ready for isolated scanning." if can_scan else "To scan, ensure the repository is cloned locally in an allowed workspace directory.")
    )

    return GitHubValidateResponse(
        valid=True,
        owner=owner,
        repo=repo_name,
        normalized_url=normalized_url,
        is_read_only=True,
        can_scan_immediately=can_scan,
        suggested_local_path=suggested_path,
        message=msg,
    )


@app.post("/api/scan")
def scan(request: ScanRequest):
    target, allowed_roots = _verify_allowed_project(request.project_path)
    try:
        report_data = scan_project(
            str(target),
            openapi_path=request.openapi_path,
            auto_detect_openapi=request.auto_detect_openapi,
            allowed_roots=allowed_roots,
        )
        # Auto-persist to persistent scan history
        summary = save_scan(report_data)
        report_data["scan_id"] = summary.scan_id
        report_data["timestamp"] = summary.timestamp
        return report_data
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/history", response_model=list[ScanHistorySummary])
def history_list(
    limit: int = Query(default=100, ge=1, le=500),
    project_path: str | None = Query(default=None),
):
    try:
        return list_scans(limit=limit, project_path=project_path)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to query scan history: {exc}") from exc


@app.get("/api/history/compare", response_model=ScanComparisonResult)
def history_compare(
    older_scan_id: str = Query(..., description="Older or baseline scan ID"),
    newer_scan_id: str = Query(..., description="Newer or target scan ID"),
):
    if not SCAN_ID_RE.match(older_scan_id):
        raise HTTPException(status_code=400, detail=f"Invalid scan ID format for older_scan_id: '{older_scan_id}'")
    if not SCAN_ID_RE.match(newer_scan_id):
        raise HTTPException(status_code=400, detail=f"Invalid scan ID format for newer_scan_id: '{newer_scan_id}'")
    try:
        return compare_historical_scans(older_scan_id, newer_scan_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc).strip("'\"")) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to compare scans: {exc}") from exc


@app.post("/api/history/compare", response_model=ScanComparisonResult)
def history_compare_post(request: CompareRequest):
    return history_compare(older_scan_id=request.older_scan_id, newer_scan_id=request.newer_scan_id)


@app.get("/api/history/{scan_id}", response_model=ScanHistoryDetail)
def history_detail(scan_id: str):
    if not SCAN_ID_RE.match(scan_id):
        raise HTTPException(status_code=400, detail=f"Invalid scan ID format: '{scan_id}'")
    try:
        item = get_scan(scan_id)
        if not item:
            raise HTTPException(status_code=404, detail=f"Scan history entry '{scan_id}' not found")
        return item
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to load scan history entry: {exc}") from exc


@app.delete("/api/history/{scan_id}")
def history_delete(scan_id: str):
    if not SCAN_ID_RE.match(scan_id):
        raise HTTPException(status_code=400, detail=f"Invalid scan ID format: '{scan_id}'")
    try:
        deleted = delete_scan(scan_id)
        if not deleted:
            raise HTTPException(status_code=404, detail=f"Scan history entry '{scan_id}' not found")
        return {"status": "deleted", "scan_id": scan_id}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to delete scan history entry: {exc}") from exc



class ExplainRequest(BaseModel):
    project_path: str = Field(min_length=1, max_length=1000)
    finding: Finding


class ProposeRequest(BaseModel):
    project_path: str = Field(min_length=1, max_length=1000)
    finding: Finding


class ApplyRequest(BaseModel):
    project_path: str = Field(min_length=1, max_length=1000)
    proposal: PatchProposal
    previous_findings: list[Finding] = Field(default_factory=list)


class RollbackRequest(BaseModel):
    project_path: str = Field(min_length=1, max_length=1000)
    backup_id: str = Field(min_length=1, max_length=200)
    previous_findings: list[Finding] = Field(default_factory=list)


@app.post("/api/repair/explain", response_model=RepairExplanation)
def explain(request: ExplainRequest):
    target, _ = _verify_allowed_project(request.project_path)
    try:
        return explain_finding(request.finding, target)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/repair/propose", response_model=PatchProposal)
def propose(request: ProposeRequest):
    target, allowed_roots = _verify_allowed_project(request.project_path)
    try:
        return propose_patch(request.finding, target, allowed_roots=allowed_roots)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/repair/apply", response_model=RepairApplyResult)
def apply(request: ApplyRequest):
    target, allowed_roots = _verify_allowed_project(request.project_path)
    try:
        result = apply_patch(request.proposal, target, request.previous_findings, allowed_roots)
        if result.status == "stale":
            raise HTTPException(status_code=409, detail=result.message)
        if result.status == "failed":
            raise HTTPException(status_code=400, detail=result.message)
        return result
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/repair/rollback", response_model=RollbackResult)
def rollback(request: RollbackRequest):
    if not BACKUP_ID_RE.match(request.backup_id):
        raise HTTPException(status_code=400, detail=f"Invalid backup ID format: '{request.backup_id}'")
    target, allowed_roots = _verify_allowed_project(request.project_path)
    try:
        result = rollback_patch(request.backup_id, target, request.previous_findings, allowed_roots)
        if result.status == "failed":
            raise HTTPException(status_code=400, detail=result.message)
        return result
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
