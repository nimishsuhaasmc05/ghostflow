"""Background Scan Job Manager for long-running remote repository scans.

Prevents reverse-proxy and browser HTTP timeouts (e.g., Render/Cloudflare 100s limit
and client 30s/60s request timeouts) by executing scans asynchronously in daemon
threads and exposing lightweight polling endpoints.
"""

from __future__ import annotations

import threading
import time
import uuid
from typing import Any, Callable

from fastapi import HTTPException

from .remote_scanner import ConcurrencyLimitError

_MAX_JOBS = 100
_JOB_TTL_SECONDS = 3600.0

_JOBS_LOCK = threading.Lock()
_JOBS: dict[str, dict[str, Any]] = {}


def _prune_old_jobs_locked(now: float) -> None:
    """Remove expired completed/failed jobs and cap total stored job entries."""
    expired = [
        jid
        for jid, job in _JOBS.items()
        if job["status"] in ("completed", "failed") and (now - job["updated_at"]) > _JOB_TTL_SECONDS
    ]
    for jid in expired:
        _JOBS.pop(jid, None)

    if len(_JOBS) >= _MAX_JOBS:
        finished = sorted(
            ((jid, job["updated_at"]) for jid, job in _JOBS.items() if job["status"] in ("completed", "failed")),
            key=lambda item: item[1],
        )
        for jid, _ in finished[: max(1, len(_JOBS) - _MAX_JOBS + 1)]:
            _JOBS.pop(jid, None)


def create_scan_job(
    worker_fn: Callable[[], Any],
    owner_key: str | None = None,
) -> dict[str, Any]:
    """Schedule a scan job in a background thread and return its initial metadata."""
    job_id = f"job_{uuid.uuid4().hex[:12]}"
    now = time.time()

    with _JOBS_LOCK:
        _prune_old_jobs_locked(now)
        _JOBS[job_id] = {
            "job_id": job_id,
            "owner_key": owner_key,
            "status": "running",
            "created_at": now,
            "updated_at": now,
            "result": None,
            "error": None,
            "status_code": None,
        }

    def _runner() -> None:
        try:
            result = worker_fn()
            with _JOBS_LOCK:
                job = _JOBS.get(job_id)
                if job is not None:
                    job["status"] = "completed"
                    job["result"] = result
                    job["updated_at"] = time.time()
        except ConcurrencyLimitError as exc:
            _mark_failed(job_id, 429, str(exc))
        except ValueError as exc:
            _mark_failed(job_id, 400, str(exc))
        except TimeoutError as exc:
            _mark_failed(job_id, 504, str(exc))
        except HTTPException as exc:
            _mark_failed(job_id, exc.status_code, str(exc.detail))
        except Exception as exc:
            _mark_failed(job_id, 500, f"Remote scan failed: {exc}")

    thread = threading.Thread(target=_runner, name=f"ghostflow-{job_id}", daemon=True)
    thread.start()

    return {"job_id": job_id, "status": "running"}


def _mark_failed(job_id: str, status_code: int, error: str) -> None:
    with _JOBS_LOCK:
        job = _JOBS.get(job_id)
        if job is not None:
            job["status"] = "failed"
            job["status_code"] = status_code
            job["error"] = error
            job["updated_at"] = time.time()


def get_scan_job(job_id: str, owner_key: str | None = None) -> dict[str, Any] | None:
    """Retrieve a snapshot of a scan job, enforcing owner isolation when owner_key is set."""
    with _JOBS_LOCK:
        job = _JOBS.get(job_id)
        if job is None:
            return None
        if owner_key is not None and job.get("owner_key") != owner_key:
            return None
        return {
            "job_id": job["job_id"],
            "status": job["status"],
            "result": job["result"],
            "error": job["error"],
            "status_code": job["status_code"],
        }
