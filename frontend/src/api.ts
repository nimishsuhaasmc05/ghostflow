import type {
  Finding,
  GitHubValidateResponse,
  PatchProposal,
  RepairApplyResult,
  RepairExplanation,
  RollbackResult,
  SampleProject,
  ScanComparisonResult,
  ScanHistoryDetail,
  ScanHistorySummary,
  ScanReport,
} from './types';

export const API_BASE = import.meta.env.VITE_GHOSTFLOW_API ?? 'http://127.0.0.1:8000';
export const DEFAULT_TIMEOUT_MS = 30000;
export const HEALTH_TIMEOUT_MS = 5000;

export class ApiError extends Error {
  status?: number;
  isTimeout?: boolean;
  isOffline?: boolean;
  isCancelled?: boolean;

  constructor(
    message: string,
    options?: { status?: number; isTimeout?: boolean; isOffline?: boolean; isCancelled?: boolean }
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = options?.status;
    this.isTimeout = options?.isTimeout;
    this.isOffline = options?.isOffline;
    this.isCancelled = options?.isCancelled;
  }
}

export async function safeFetch(
  url: string,
  options: RequestInit = {},
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<Response> {
  let timedOut = false;
  const controller = new AbortController();
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onCallerAbort = () => {
    clearTimeout(timer);
    controller.abort();
  };

  if (options.signal) {
    if (options.signal.aborted) {
      clearTimeout(timer);
      controller.abort();
    } else {
      options.signal.addEventListener('abort', onCallerAbort, { once: true });
    }
  }

  try {
    const res = await fetch(url, {
      ...options,
      signal: controller.signal,
    });
    return res;
  } catch (err: unknown) {
    if (err instanceof Error) {
      // 1. Intentional cancellation by caller signal
      if (options.signal?.aborted && !timedOut) {
        throw new ApiError('Request was cancelled.', { isCancelled: true });
      }
      // 2. Request timeout
      if (timedOut || err.name === 'AbortError') {
        throw new ApiError(
          `Request timed out after ${Math.round(timeoutMs / 1000)}s. The backend scanner may be busy or unresponsive.`,
          { isTimeout: true }
        );
      }
      // 3. Network or offline error
      throw new ApiError(
        `Backend scanner is unavailable at ${API_BASE}. Please ensure the backend server is running (e.g. uvicorn backend.api.main:app).`,
        { isOffline: true }
      );
    }
    throw new ApiError(String(err));
  } finally {
    clearTimeout(timer);
    if (options.signal) {
      options.signal.removeEventListener('abort', onCallerAbort);
    }
  }
}

async function handleResponse<T>(response: Response, defaultErrorMsg: string): Promise<T> {
  if (!response.ok) {
    let detail: string | undefined;
    try {
      const body = await response.json();
      if (body && typeof body === 'object') {
        detail = body.detail ?? body.message;
      }
    } catch {
      // response was not JSON
    }
    throw new ApiError(detail ?? `${defaultErrorMsg} (${response.status})`, { status: response.status });
  }

  try {
    return (await response.json()) as T;
  } catch {
    throw new ApiError('Invalid response received from backend: malformed or empty JSON payload.');
  }
}

export interface HealthStatus {
  status: string;
  service: string;
}

export async function checkHealth(timeoutMs = HEALTH_TIMEOUT_MS): Promise<HealthStatus> {
  const response = await safeFetch(`${API_BASE}/api/health`, { method: 'GET' }, timeoutMs);
  return handleResponse<HealthStatus>(response, 'Health check failed');
}

export async function scanProject(
  projectPath: string,
  openapiPath?: string,
  autoDetectOpenapi: boolean = true,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
  signal?: AbortSignal,
): Promise<ScanReport> {
  const response = await safeFetch(
    `${API_BASE}/api/scan`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        project_path: projectPath,
        openapi_path: openapiPath ? openapiPath.trim() : null,
        auto_detect_openapi: autoDetectOpenapi,
      }),
      signal,
    },
    timeoutMs,
  );
  return handleResponse<ScanReport>(response, 'Scan failed');
}

export async function explainFinding(
  projectPath: string,
  finding: Finding,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<RepairExplanation> {
  const response = await safeFetch(
    `${API_BASE}/api/repair/explain`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project_path: projectPath, finding }),
    },
    timeoutMs,
  );
  return handleResponse<RepairExplanation>(response, 'Explanation failed');
}

export async function proposePatch(
  projectPath: string,
  finding: Finding,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<PatchProposal> {
  const response = await safeFetch(
    `${API_BASE}/api/repair/propose`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project_path: projectPath, finding }),
    },
    timeoutMs,
  );
  return handleResponse<PatchProposal>(response, 'Patch proposal failed');
}

export async function applyPatch(
  projectPath: string,
  proposal: PatchProposal,
  previousFindings: Finding[],
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<RepairApplyResult> {
  const response = await safeFetch(
    `${API_BASE}/api/repair/apply`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        project_path: projectPath,
        proposal,
        previous_findings: previousFindings,
      }),
    },
    timeoutMs,
  );
  return handleResponse<RepairApplyResult>(response, 'Patch application failed');
}

export async function rollbackPatch(
  projectPath: string,
  backupId: string,
  previousFindings: Finding[],
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<RollbackResult> {
  const response = await safeFetch(
    `${API_BASE}/api/repair/rollback`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        project_path: projectPath,
        backup_id: backupId,
        previous_findings: previousFindings,
      }),
    },
    timeoutMs,
  );
  return handleResponse<RollbackResult>(response, 'Rollback failed');
}

export async function listScanHistory(
  limit = 100,
  projectPath?: string,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<ScanHistorySummary[]> {
  const url = new URL(`${API_BASE}/api/history`);
  url.searchParams.set('limit', String(limit));
  if (projectPath) {
    url.searchParams.set('project_path', projectPath);
  }
  const response = await safeFetch(url.toString(), {}, timeoutMs);
  return handleResponse<ScanHistorySummary[]>(response, 'Failed to fetch scan history');
}

export async function getScanHistory(
  scanId: string,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<ScanHistoryDetail> {
  const response = await safeFetch(`${API_BASE}/api/history/${encodeURIComponent(scanId)}`, {}, timeoutMs);
  return handleResponse<ScanHistoryDetail>(response, 'Failed to load scan record');
}

export async function deleteScanHistory(
  scanId: string,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<{ status: string; scan_id: string }> {
  const response = await safeFetch(
    `${API_BASE}/api/history/${encodeURIComponent(scanId)}`,
    { method: 'DELETE' },
    timeoutMs,
  );
  return handleResponse<{ status: string; scan_id: string }>(response, 'Failed to delete scan record');
}

export async function compareScanHistory(
  olderScanId: string,
  newerScanId: string,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<ScanComparisonResult> {
  const url = new URL(`${API_BASE}/api/history/compare`);
  url.searchParams.set('older_scan_id', olderScanId);
  url.searchParams.set('newer_scan_id', newerScanId);
  const response = await safeFetch(url.toString(), {}, timeoutMs);
  return handleResponse<ScanComparisonResult>(response, 'Failed to compare scans');
}

export async function validateGitHubRepo(
  repoUrl: string,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<GitHubValidateResponse> {
  const response = await safeFetch(
    `${API_BASE}/api/projects/validate-github`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ repo_url: repoUrl }),
    },
    timeoutMs,
  );
  return handleResponse<GitHubValidateResponse>(response, 'Failed to validate GitHub repository');
}

export async function getSampleProjects(
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<SampleProject[]> {
  const response = await safeFetch(`${API_BASE}/api/projects/sample-list`, {}, timeoutMs);
  return handleResponse<SampleProject[]>(response, 'Failed to load sample projects');
}
