import os
import re
import sys
from pathlib import Path

# Ensure local scanner package is discoverable
_scanner_pkg = Path(__file__).resolve().parent.parent / "scanner"
if _scanner_pkg.is_dir() and str(_scanner_pkg) not in sys.path:
    sys.path.insert(0, str(_scanner_pkg))

# Load environment configuration (.env) from project root if present
try:
    from dotenv import load_dotenv
    _env_path = Path(__file__).resolve().parent.parent.parent / ".env"
    if _env_path.is_file():
        load_dotenv(_env_path)
    else:
        load_dotenv()
except ImportError:
    pass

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
    scan_remote_github_repository,
    ConcurrencyLimitError,
    get_remote_resource_limits,
    analyze_change_impact,
    ChangeImpactReport,
    verify_scan_transition,
    IndependentVerificationReport,
)
from dataclasses import asdict
from ghostflow.repair_models import (
    IntelligentRepairProposal,
    PatchHunk,
    ProposalFile,
    ProposalVerificationPlan,
    ProposalRevisionRequest,
    ServerProposalRecord,
    ProposalExecutionResult,
    ProposalVerificationResult,
)
from ghostflow.proposal_store import (
    ServerProposalStore,
    ProposalNotFoundError,
    ProposalExpiredError,
    ProposalStaleError,
    ProposalTamperedError,
    ProposalAlreadyAppliedError,
    ProposalStoreError,
)
from ghostflow.proposal_generator import (
    generate_deterministic_proposal,
    ProposalGenerationError,
    UnsupportedRepairRuleError,
    InsufficientEvidenceError,
)
from ghostflow.ai_advisory_generator import (
    generate_ai_advisory_proposal,
    AIAdvisoryGenerationError,
)
from ghostflow.proposal_executor import (
    apply_approved_proposal,
    rollback_proposal_transaction,
    ProposalExecutionError,
)
from ghostflow.transaction import (
    RepairTransactionManager,
    TransactionError,
)
from ghostflow.scan_jobs import (
    create_scan_job,
    get_scan_job,
)

app = FastAPI(title="GhostFlow Local Scanner", version="0.1.0", description="Local-first frontend/backend API contract analysis")

# Explicit base allowed origins for frontend development and standard preview
_DEFAULT_ALLOWED_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
]
_env_origins = [o.strip() for o in os.environ.get("GHOSTFLOW_ALLOWED_ORIGINS", "").split(",") if o.strip()]
_is_production = os.environ.get("GHOSTFLOW_ENV", "").lower() in ("production", "prod")

if _is_production:
    # In production cloud deployments, enforce an explicit separately controlled allowlist.
    # Dynamic loopback regex is disabled to prevent accidental loopback cross-origin access in cloud environments.
    _allowed_origins = _env_origins if _env_origins else _DEFAULT_ALLOWED_ORIGINS
    _loopback_regex = None
else:
    # In local development and developer preview environments, allow standard dev origins plus
    # tightly controlled loopback preview regex (strictly localhost/127.0.0.1 on any port).
    _allowed_origins = list(dict.fromkeys(_DEFAULT_ALLOWED_ORIGINS + _env_origins))
    _loopback_regex = r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$"

app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins,
    allow_origin_regex=_loopback_regex,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)

from ghostflow.auth import (
    auth_router,
    validate_cloud_auth_configuration,
)
from ghostflow.cloud import (
    cloud_projects_router,
    cloud_scans_router,
    cloud_comparisons_router,
)
app.include_router(auth_router)
app.include_router(cloud_projects_router)
app.include_router(cloud_scans_router)
app.include_router(cloud_comparisons_router)

# Perform startup validation of cloud authentication fail-closed posture
for _auth_diag in validate_cloud_auth_configuration():
    print(f"[GhostFlow Auth Diagnostic] {_auth_diag}", file=sys.stderr)


def _verify_allowed_project(project_path: str) -> tuple[Path, list[Path]]:
    if project_path.startswith("http://") or project_path.startswith("https://") or "ghostflow_remote_" in project_path:
        raise HTTPException(
            status_code=403,
            detail="Remote or temporary repositories cannot be modified or repaired. Remote analysis is strictly read-only."
        )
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


class GitHubScanRequest(BaseModel):
    repo_url: str = Field(min_length=1, max_length=500)
    openapi_path: str | None = Field(default=None, max_length=1000)
    auto_detect_openapi: bool = Field(default=True)
    timeout_seconds: int = Field(default=45, ge=5, le=120)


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


@app.get("/api/database/health")
def database_health():
    """Safe database health check endpoint.

    Verifies active database connection (PostgreSQL via DATABASE_URL or SQLite).
    Guarantees zero password exposure and modifies no tables.
    """
    from ghostflow.database import check_database_health
    return check_database_health()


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


@app.get("/api/scan/limits")
def get_limits():
    """Retrieve active remote scan resource limits and concurrency quotas."""
    return get_remote_resource_limits()


@app.post("/api/scan/github")
def scan_github(request: GitHubScanRequest):
    """Securely scan a public GitHub repository in an isolated temporary workspace."""
    try:
        report_data = scan_remote_github_repository(
            repo_url=request.repo_url,
            openapi_path=request.openapi_path,
            auto_detect_openapi=request.auto_detect_openapi,
            timeout_seconds=request.timeout_seconds,
        )
        summary = save_scan(report_data)
        report_data["scan_id"] = summary.scan_id
        report_data["timestamp"] = summary.timestamp
        return report_data
    except ConcurrencyLimitError as exc:
        raise HTTPException(status_code=429, detail=str(exc), headers={"Retry-After": "5"}) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except TimeoutError as exc:
        raise HTTPException(status_code=504, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Remote scan failed: {exc}") from exc


def _execute_scan_request(request: ScanRequest) -> dict:
    """Execute a remote or local scan request and persist summary to local history."""
    if request.project_path.strip().startswith("https://github.com/"):
        report_data = scan_remote_github_repository(
            repo_url=request.project_path.strip(),
            openapi_path=request.openapi_path,
            auto_detect_openapi=request.auto_detect_openapi,
        )
        summary = save_scan(report_data)
        report_data["scan_id"] = summary.scan_id
        report_data["timestamp"] = summary.timestamp
        return report_data

    target, allowed_roots = _verify_allowed_project(request.project_path)
    report_data = scan_project(
        str(target),
        openapi_path=request.openapi_path,
        auto_detect_openapi=request.auto_detect_openapi,
        allowed_roots=allowed_roots,
    )
    summary = save_scan(report_data)
    report_data["scan_id"] = summary.scan_id
    report_data["timestamp"] = summary.timestamp
    return report_data


@app.post("/api/scan")
def scan(request: ScanRequest):
    is_remote = request.project_path.strip().startswith("https://github.com/")
    try:
        return _execute_scan_request(request)
    except ConcurrencyLimitError as exc:
        raise HTTPException(status_code=429, detail=str(exc), headers={"Retry-After": "5"}) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except TimeoutError as exc:
        raise HTTPException(status_code=504, detail=str(exc)) from exc
    except HTTPException:
        raise
    except Exception as exc:
        if is_remote:
            raise HTTPException(status_code=500, detail=f"Remote scan failed: {exc}") from exc
        raise HTTPException(status_code=500, detail=f"Scan failed: {exc}") from exc


@app.post("/api/scan/jobs", status_code=202)
def start_scan_job(request: ScanRequest):
    """Start a local or remote GitHub scan asynchronously and return a pollable job ID."""
    if not request.project_path.strip().startswith("https://github.com/"):
        _verify_allowed_project(request.project_path)
    return create_scan_job(lambda: _execute_scan_request(request))


@app.get("/api/scan/jobs/{job_id}")
def poll_scan_job(job_id: str):
    """Poll the status and result of an asynchronous scan job."""
    job = get_scan_job(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Scan job not found.")
    return job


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


class GenerateProposalRequest(BaseModel):
    project_path: str = Field(min_length=1, max_length=1000)
    target_id: str = Field(min_length=1, max_length=200)
    opt_in_external: bool = Field(default=False)


class ProposalActionRequest(BaseModel):
    project_path: str = Field(min_length=1, max_length=1000)


class ProposalRejectRequest(BaseModel):
    project_path: str = Field(min_length=1, max_length=1000)
    reason: str = Field(default="", max_length=1000)


@app.post("/api/repair/proposals/generate")
def generate_proposal_endpoint(request: GenerateProposalRequest):
    """Generate an evidence-backed deterministic repair proposal for a finding or root cause.

    Zero project files are modified. Rejects remote or unauthorized paths.
    """
    if request.project_path.strip().startswith("https://github.com/") or "github.com" in request.project_path:
        raise HTTPException(
            status_code=403,
            detail="Remote or temporary repositories cannot be modified or repaired. Repair proposal generation is strictly prohibited for remote repositories. Remote scans are read-only.",
        )
    target, allowed_roots = _verify_allowed_project(request.project_path)
    try:
        # Run scan on project to obtain fresh findings and root causes
        scan_result = scan_project(target, allowed_roots=allowed_roots)
        raw_findings = scan_result.findings if hasattr(scan_result, "findings") else scan_result.get("findings", [])
        findings = [Finding(**f) if isinstance(f, dict) else f for f in raw_findings]
        root_causes = scan_result.root_causes if hasattr(scan_result, "root_causes") else scan_result.get("root_causes", [])

        proposal = generate_deterministic_proposal(
            project_root=target,
            target_id=request.target_id,
            findings=findings,
            root_causes=root_causes,
            allowed_roots=allowed_roots,
        )
        return asdict(proposal)
    except UnsupportedRepairRuleError as exc:
        raise HTTPException(status_code=400, detail=f"Unsupported repair rule: {exc}") from exc
    except InsufficientEvidenceError as exc:
        raise HTTPException(status_code=422, detail=f"Insufficient evidence: {exc}") from exc
    except ProposalGenerationError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Proposal generation failed: {exc}") from exc


@app.post("/api/repair/proposals/ai-advisory")
def generate_ai_advisory_endpoint(request: GenerateProposalRequest):
    """Generate an evidence-grounded AI advisory proposal for a finding or root cause.

    Zero source files are modified. Remote repositories are strictly rejected with HTTP 403.
    """
    if request.project_path.strip().startswith("https://github.com/") or "github.com" in request.project_path:
        raise HTTPException(
            status_code=403,
            detail="Remote or temporary repositories cannot be modified or repaired. Repair proposal generation is strictly prohibited for remote repositories. Remote scans are read-only.",
        )

    target, allowed_roots = _verify_allowed_project(request.project_path)
    try:
        scan_result = scan_project(target, allowed_roots=allowed_roots)
        raw_findings = scan_result.findings if hasattr(scan_result, "findings") else scan_result.get("findings", [])
        findings = [Finding(**f) if isinstance(f, dict) else f for f in raw_findings]
        root_causes = scan_result.root_causes if hasattr(scan_result, "root_causes") else scan_result.get("root_causes", [])

        proposal = generate_ai_advisory_proposal(
            project_root=target,
            target_id=request.target_id,
            findings=findings,
            root_causes=root_causes,
            opt_in_external=request.opt_in_external,
            allowed_roots=allowed_roots,
        )
        return asdict(proposal)
    except AIAdvisoryGenerationError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"AI advisory generation failed: {exc}") from exc


@app.get("/api/repair/proposals/{proposal_id}")
def get_proposal_endpoint(proposal_id: str, project_path: str = Query(min_length=1, max_length=1000)):
    """Retrieve an existing proposal record from the server proposal store."""
    target, allowed_roots = _verify_allowed_project(project_path)
    try:
        record = ServerProposalStore.get_proposal_record(target, proposal_id, allowed_roots=allowed_roots)
        return asdict(record.proposal)
    except ProposalNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ProposalExpiredError as exc:
        raise HTTPException(status_code=410, detail=str(exc)) from exc
    except ProposalStaleError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except ProposalTamperedError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/repair/proposals/{proposal_id}/approve")
def approve_proposal_endpoint(proposal_id: str, request: ProposalActionRequest):
    """Explicitly approve a pending repair proposal.

    Verifies cryptographic signature, non-expiration, and current file hashes on disk.
    Remote repositories are strictly rejected with HTTP 403.
    """
    if request.project_path.strip().startswith("https://github.com/") or "github.com" in request.project_path:
        raise HTTPException(
            status_code=403,
            detail="Repair proposal approval is strictly prohibited for remote repositories. Remote scans are read-only.",
        )
    target, allowed_roots = _verify_allowed_project(request.project_path)
    try:
        record = ServerProposalStore.approve_proposal(
            project_root=target,
            proposal_id=proposal_id,
            allowed_roots=allowed_roots,
        )
        return asdict(record.proposal)
    except ProposalNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ProposalExpiredError as exc:
        raise HTTPException(status_code=410, detail=str(exc)) from exc
    except ProposalStaleError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except ProposalTamperedError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except ProposalAlreadyAppliedError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except ProposalStoreError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/repair/proposals/{proposal_id}/reject")
def reject_proposal_endpoint(proposal_id: str, request: ProposalRejectRequest):
    """Explicitly reject a repair proposal with an optional explanation.

    Remote repositories are strictly rejected with HTTP 403.
    """
    if request.project_path.strip().startswith("https://github.com/") or "github.com" in request.project_path:
        raise HTTPException(
            status_code=403,
            detail="Repair proposal rejection is strictly prohibited for remote repositories. Remote scans are read-only.",
        )
    target, allowed_roots = _verify_allowed_project(request.project_path)
    try:
        record = ServerProposalStore.reject_proposal(
            project_root=target,
            proposal_id=proposal_id,
            reason=request.reason,
            allowed_roots=allowed_roots,
        )
        return asdict(record.proposal)
    except ProposalNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ProposalAlreadyAppliedError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except ProposalStoreError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/repair/proposals/{proposal_id}/apply")
def apply_proposal_endpoint(proposal_id: str, request: ProposalActionRequest):
    """Apply an approved multi-file repair proposal transactionally.

    Stages replacements, verifies hashes, validates syntax, records journal,
    executes atomic replacements, and performs post-apply verification scan.
    Remote repositories are strictly rejected with HTTP 403.
    """
    if request.project_path.strip().startswith("https://github.com/") or "github.com" in request.project_path:
        raise HTTPException(
            status_code=403,
            detail="Repair execution is strictly prohibited for remote repositories. Remote scans are read-only.",
        )
    target, allowed_roots = _verify_allowed_project(request.project_path)
    try:
        result = apply_approved_proposal(
            project_root=target,
            proposal_id=proposal_id,
            allowed_roots=allowed_roots,
        )
        return asdict(result)
    except ProposalNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ProposalExpiredError as exc:
        raise HTTPException(status_code=410, detail=str(exc)) from exc
    except ProposalStaleError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except ProposalAlreadyAppliedError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except (ProposalTamperedError, ProposalExecutionError, ProposalStoreError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Repair execution failed: {exc}") from exc


@app.get("/api/repair/transactions/{transaction_id}")
def get_transaction_manifest_endpoint(transaction_id: str, project_path: str = Query(min_length=1, max_length=1000)):
    """Retrieve transaction journal and state manifest for a repair transaction."""
    target, allowed_roots = _verify_allowed_project(project_path)
    manifest = RepairTransactionManager.get_manifest(target, transaction_id, allowed_roots=allowed_roots)
    if not manifest:
        raise HTTPException(status_code=404, detail=f"Transaction manifest '{transaction_id}' not found.")
    return asdict(manifest)


@app.post("/api/repair/transactions/{transaction_id}/rollback")
def rollback_transaction_endpoint(transaction_id: str, request: ProposalActionRequest):
    """Roll back an applied repair transaction safely.

    Restores original bytes with hash verification and conflict detection.
    Remote repositories are strictly rejected with HTTP 403.
    """
    if request.project_path.strip().startswith("https://github.com/") or "github.com" in request.project_path:
        raise HTTPException(
            status_code=403,
            detail="Transaction rollback is strictly prohibited for remote repositories. Remote scans are read-only.",
        )
    target, allowed_roots = _verify_allowed_project(request.project_path)
    try:
        result = rollback_proposal_transaction(
            project_root=target,
            transaction_id=transaction_id,
            allowed_roots=allowed_roots,
        )
        return asdict(result)
    except (ProposalExecutionError, TransactionError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Rollback failed: {exc}") from exc


class ChangeImpactRequest(BaseModel):
    project_path: str = Field(min_length=1, max_length=1000)
    base_ref: str | None = None


class VerificationRequest(BaseModel):
    project_path: str = Field(min_length=1, max_length=1000)
    before_scan_id: str | None = None
    after_scan_id: str | None = None
    before_findings: list[Finding | dict] | None = None
    after_findings: list[Finding | dict] | None = None


@app.post("/api/impact", response_model=ChangeImpactReport)
def change_impact_endpoint(request: ChangeImpactRequest):
    """Analyze change impact using Git status/diff and static project structure.

    Identifies candidate affected routes, calls, models, tests, and contract risks.
    Candidate risks are marked as potential impact, NEVER confirmed defects.
    """
    target, allowed_roots = _verify_allowed_project(request.project_path)
    try:
        from ghostflow.frontend import extract_frontend_models, extract_frontend_calls
        from ghostflow.backend import extract_backend_models, extract_backend_routes

        fe_models = extract_frontend_models(target)
        be_models = extract_backend_models(target)
        all_models = {**fe_models, **be_models}
        calls = extract_frontend_calls(target, fe_models)
        routes = extract_backend_routes(target, be_models)

        return analyze_change_impact(
            root=target,
            base_ref=request.base_ref,
            calls=calls,
            routes=routes,
            models=all_models,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Change impact analysis failed: {exc}") from exc


@app.post("/api/verify", response_model=IndependentVerificationReport)
def verify_endpoint(request: VerificationRequest):
    """Independently verify defect resolutions and regressions between scans.

    Zero trust in external LLM claims. Distinguishes verified resolution from possible resolution.
    Strictly read-only; never triggers auto-repairs.
    """
    target, allowed_roots = _verify_allowed_project(request.project_path)
    before_list = request.before_findings
    after_list = request.after_findings

    if request.before_scan_id and not before_list:
        scan_a = get_scan(request.before_scan_id)
        if not scan_a:
            raise HTTPException(status_code=404, detail=f"Before scan '{request.before_scan_id}' not found.")
        before_list = scan_a.findings

    if request.after_scan_id and not after_list:
        scan_b = get_scan(request.after_scan_id)
        if not scan_b:
            raise HTTPException(status_code=404, detail=f"After scan '{request.after_scan_id}' not found.")
        after_list = scan_b.findings

    if before_list is None:
        before_list = []
    if after_list is None:
        scan_res = scan_project(target, allowed_roots=allowed_roots)
        after_list = scan_res.get("findings", []) if isinstance(scan_res, dict) else getattr(scan_res, "findings", [])

    try:
        return verify_scan_transition(before_list, after_list)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Verification failed: {exc}") from exc
