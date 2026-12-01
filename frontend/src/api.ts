import type {
  ChangeImpactReport,
  Finding,
  GitHubValidateResponse,
  IndependentVerificationReport,
  IntelligentRepairProposal,
  PatchProposal,
  ProposalExecutionResult,
  RepairApplyResult,
  RepairExplanation,
  RollbackResult,
  SampleProject,
  ScanComparisonResult,
  ScanHistoryDetail,
  ScanHistorySummary,
  ScanReport,
} from './types';

export const API_BASE =
  (typeof window !== 'undefined' && (window as any).__GHOSTFLOW_API_BASE__) ||
  import.meta.env.VITE_GHOSTFLOW_API ||
  'http://127.0.0.1:8000';
export const DEFAULT_TIMEOUT_MS = 30000;
export const HEALTH_TIMEOUT_MS = 5000;
export const REMOTE_SCAN_TIMEOUT_MS = 600_000; // 10 minutes total budget for async remote clone + AST analysis
export const SCAN_JOB_POLL_INTERVAL_MS = 2000;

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

interface AsyncScanJobStatus<T> {
  job_id: string;
  status: 'running' | 'completed' | 'failed';
  result?: T | null;
  error?: string | null;
  status_code?: number | null;
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new ApiError('Request was cancelled.', { isCancelled: true }));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new ApiError('Request was cancelled.', { isCancelled: true }));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export async function runAsyncScanJob<T>(
  startUrl: string,
  pollUrlForJob: (jobId: string) => string,
  init: RequestInit,
  fallbackError: string,
  totalTimeoutMs: number = REMOTE_SCAN_TIMEOUT_MS,
  signal?: AbortSignal,
): Promise<T> {
  const startRes = await safeFetch(startUrl, { ...init, signal }, DEFAULT_TIMEOUT_MS);
  const startData = await handleResponse<AsyncScanJobStatus<T>>(startRes, fallbackError);
  const jobId = startData.job_id;
  const deadline = Date.now() + totalTimeoutMs;

  while (Date.now() < deadline) {
    if (signal?.aborted) {
      throw new ApiError('Request was cancelled.', { isCancelled: true });
    }
    await sleepWithAbort(SCAN_JOB_POLL_INTERVAL_MS, signal);
    const pollRes = await safeFetch(
      pollUrlForJob(jobId),
      { method: 'GET', headers: init.headers, signal },
      DEFAULT_TIMEOUT_MS,
    );
    const job = await handleResponse<AsyncScanJobStatus<T>>(pollRes, fallbackError);
    if (job.status === 'completed' && job.result) {
      return job.result;
    }
    if (job.status === 'failed') {
      throw new ApiError(job.error || fallbackError, { status: job.status_code ?? 500 });
    }
  }

  throw new ApiError(
    `Scan timed out after ${Math.round(totalTimeoutMs / 1000)}s.`,
    { isTimeout: true },
  );
}

export async function scanProject(
  projectPath: string,
  openapiPath?: string,
  autoDetectOpenapi: boolean = true,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
  signal?: AbortSignal,
): Promise<ScanReport> {
  const payload = JSON.stringify({
    project_path: projectPath,
    openapi_path: openapiPath ? openapiPath.trim() : null,
    auto_detect_openapi: autoDetectOpenapi,
  });
  const init: RequestInit = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: payload,
    signal,
  };

  if (projectPath.trim().startsWith('https://github.com/')) {
    const remoteTimeout = Math.max(timeoutMs, REMOTE_SCAN_TIMEOUT_MS);
    return runAsyncScanJob<ScanReport>(
      `${API_BASE}/api/scan/jobs`,
      (jobId) => `${API_BASE}/api/scan/jobs/${encodeURIComponent(jobId)}`,
      init,
      'Remote GitHub scan failed',
      remoteTimeout,
      signal,
    );
  }

  const response = await safeFetch(`${API_BASE}/api/scan`, init, timeoutMs);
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

export async function scanGitHubRepo(
  repoUrl: string,
  openapiPath?: string,
  autoDetectOpenapi: boolean = true,
  timeoutMs: number = REMOTE_SCAN_TIMEOUT_MS,
  signal?: AbortSignal,
): Promise<ScanReport> {
  return runAsyncScanJob<ScanReport>(
    `${API_BASE}/api/scan/jobs`,
    (jobId) => `${API_BASE}/api/scan/jobs/${encodeURIComponent(jobId)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        project_path: repoUrl,
        openapi_path: openapiPath ? openapiPath.trim() : null,
        auto_detect_openapi: autoDetectOpenapi,
      }),
      signal,
    },
    'Remote GitHub scan failed',
    Math.max(timeoutMs, REMOTE_SCAN_TIMEOUT_MS),
    signal,
  );
}

export async function generateDeterministicProposal(
  projectPath: string,
  targetId: string,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<IntelligentRepairProposal> {
  const response = await safeFetch(
    `${API_BASE}/api/repair/proposals/generate`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        project_path: projectPath,
        target_id: targetId,
      }),
    },
    timeoutMs,
  );
  return handleResponse<IntelligentRepairProposal>(response, 'Failed to generate repair proposal');
}

export async function generateAiAdvisoryProposal(
  projectPath: string,
  targetId: string,
  optInExternal: boolean = false,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<IntelligentRepairProposal> {
  const response = await safeFetch(
    `${API_BASE}/api/repair/proposals/ai-advisory`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        project_path: projectPath,
        target_id: targetId,
        opt_in_external: optInExternal,
      }),
    },
    timeoutMs,
  );
  return handleResponse<IntelligentRepairProposal>(response, 'Failed to generate AI advisory proposal');
}

export async function getProposal(
  proposalId: string,
  projectPath: string,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<IntelligentRepairProposal> {
  const response = await safeFetch(
    `${API_BASE}/api/repair/proposals/${encodeURIComponent(proposalId)}?project_path=${encodeURIComponent(projectPath)}`,
    { method: 'GET' },
    timeoutMs,
  );
  return handleResponse<IntelligentRepairProposal>(response, 'Failed to retrieve proposal');
}

export async function approveProposal(
  proposalId: string,
  projectPath: string,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<IntelligentRepairProposal> {
  const response = await safeFetch(
    `${API_BASE}/api/repair/proposals/${encodeURIComponent(proposalId)}/approve`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project_path: projectPath }),
    },
    timeoutMs,
  );
  return handleResponse<IntelligentRepairProposal>(response, 'Failed to approve repair proposal');
}

export async function rejectProposal(
  proposalId: string,
  projectPath: string,
  reason: string = '',
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<IntelligentRepairProposal> {
  const response = await safeFetch(
    `${API_BASE}/api/repair/proposals/${encodeURIComponent(proposalId)}/reject`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project_path: projectPath, reason }),
    },
    timeoutMs,
  );
  return handleResponse<IntelligentRepairProposal>(response, 'Failed to reject repair proposal');
}

export async function applyApprovedProposal(
  proposalId: string,
  projectPath: string,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<ProposalExecutionResult> {
  const response = await safeFetch(
    `${API_BASE}/api/repair/proposals/${encodeURIComponent(proposalId)}/apply`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project_path: projectPath }),
    },
    timeoutMs,
  );
  return handleResponse<ProposalExecutionResult>(response, 'Failed to execute repair proposal');
}

export async function rollbackTransaction(
  transactionId: string,
  projectPath: string,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<ProposalExecutionResult> {
  const response = await safeFetch(
    `${API_BASE}/api/repair/transactions/${encodeURIComponent(transactionId)}/rollback`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project_path: projectPath }),
    },
    timeoutMs,
  );
  return handleResponse<ProposalExecutionResult>(response, 'Failed to rollback transaction');
}

export async function getChangeImpact(
  projectPath: string,
  baseRef?: string | null,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<ChangeImpactReport> {
  const response = await safeFetch(
    `${API_BASE}/api/impact`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project_path: projectPath, base_ref: baseRef || null }),
    },
    timeoutMs,
  );
  return handleResponse<ChangeImpactReport>(response, 'Failed to analyze change impact');
}

export async function verifyTransition(
  projectPath: string,
  options?: {
    beforeScanId?: string | null;
    afterScanId?: string | null;
    beforeFindings?: Finding[] | null;
    afterFindings?: Finding[] | null;
  },
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<IndependentVerificationReport> {
  const response = await safeFetch(
    `${API_BASE}/api/verify`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        project_path: projectPath,
        before_scan_id: options?.beforeScanId || null,
        after_scan_id: options?.afterScanId || null,
        before_findings: options?.beforeFindings || null,
        after_findings: options?.afterFindings || null,
      }),
    },
    timeoutMs,
  );
  return handleResponse<IndependentVerificationReport>(response, 'Failed to verify defect transition');
}
