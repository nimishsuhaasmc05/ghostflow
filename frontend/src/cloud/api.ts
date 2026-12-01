import { API_BASE, ApiError, REMOTE_SCAN_TIMEOUT_MS, runAsyncScanJob, safeFetch } from '../api';
import type { CloudComparison, CloudProject, CloudScanDetail, CloudScanSummary } from './types';

async function handleCloudResponse<T>(response: Response, defaultErrorMsg: string): Promise<T> {
  if (!response.ok) {
    let detail: string | undefined;
    try {
      const body = await response.json();
      if (body && typeof body === 'object') {
        detail = body.detail ?? body.message;
      }
    } catch {
      // Non-JSON error body
    }
    throw new ApiError(detail ?? `${defaultErrorMsg} (${response.status})`, { status: response.status });
  }

  try {
    return (await response.json()) as T;
  } catch {
    throw new ApiError('Invalid response received from cloud backend: malformed or empty JSON payload.');
  }
}

function authHeaders(token: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export async function createCloudProject(
  token: string,
  payload: {
    name: string;
    description?: string;
    repository_url?: string;
    project_type?: string;
    default_openapi_path?: string;
  }
): Promise<CloudProject> {
  const res = await safeFetch(`${API_BASE}/api/cloud/projects`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  return handleCloudResponse<CloudProject>(res, 'Failed to create cloud project');
}

export async function listCloudProjects(token: string): Promise<CloudProject[]> {
  const res = await safeFetch(`${API_BASE}/api/cloud/projects`, {
    method: 'GET',
    headers: authHeaders(token),
  });
  return handleCloudResponse<CloudProject[]>(res, 'Failed to list cloud projects');
}

export async function getCloudProject(token: string, projectId: string): Promise<CloudProject> {
  const res = await safeFetch(`${API_BASE}/api/cloud/projects/${encodeURIComponent(projectId)}`, {
    method: 'GET',
    headers: authHeaders(token),
  });
  return handleCloudResponse<CloudProject>(res, 'Failed to retrieve cloud project');
}

export async function updateCloudProject(
  token: string,
  projectId: string,
  payload: {
    name?: string;
    description?: string;
    repository_url?: string;
    project_type?: string;
    default_openapi_path?: string;
  }
): Promise<CloudProject> {
  const res = await safeFetch(`${API_BASE}/api/cloud/projects/${encodeURIComponent(projectId)}`, {
    method: 'PUT',
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  return handleCloudResponse<CloudProject>(res, 'Failed to update cloud project');
}

export async function deleteCloudProject(token: string, projectId: string): Promise<{ status: string; project_id: string }> {
  const res = await safeFetch(`${API_BASE}/api/cloud/projects/${encodeURIComponent(projectId)}`, {
    method: 'DELETE',
    headers: authHeaders(token),
  });
  return handleCloudResponse<{ status: string; project_id: string }>(res, 'Failed to delete cloud project');
}

export async function listProjectScans(token: string, projectId: string, limit = 50): Promise<CloudScanSummary[]> {
  const res = await safeFetch(`${API_BASE}/api/cloud/projects/${encodeURIComponent(projectId)}/scans?limit=${limit}`, {
    method: 'GET',
    headers: authHeaders(token),
  });
  return handleCloudResponse<CloudScanSummary[]>(res, 'Failed to list project scans');
}

export async function triggerCloudScan(
  token: string,
  projectId: string,
  options?: {
    repo_url?: string;
    openapi_path?: string;
    auto_detect_openapi?: boolean;
    scan_mode?: string;
    timeout_seconds?: number;
  }
): Promise<CloudScanDetail> {
  return runAsyncScanJob<CloudScanDetail>(
    `${API_BASE}/api/cloud/projects/${encodeURIComponent(projectId)}/scan-jobs`,
    (jobId) => `${API_BASE}/api/cloud/scan-jobs/${encodeURIComponent(jobId)}`,
    {
      method: 'POST',
      headers: authHeaders(token),
      body: JSON.stringify(options ?? {}),
    },
    'Cloud scan execution failed',
    REMOTE_SCAN_TIMEOUT_MS,
  );
}

export async function getCloudScan(token: string, scanId: string): Promise<CloudScanDetail> {
  const res = await safeFetch(`${API_BASE}/api/cloud/scans/${encodeURIComponent(scanId)}`, {
    method: 'GET',
    headers: authHeaders(token),
  });
  return handleCloudResponse<CloudScanDetail>(res, 'Failed to load cloud scan details');
}

export async function deleteCloudScan(token: string, scanId: string): Promise<{ status: string; scan_id: string }> {
  const res = await safeFetch(`${API_BASE}/api/cloud/scans/${encodeURIComponent(scanId)}`, {
    method: 'DELETE',
    headers: authHeaders(token),
  });
  return handleCloudResponse<{ status: string; scan_id: string }>(res, 'Failed to delete cloud scan');
}

export async function createCloudComparison(
  token: string,
  baseScanId: string,
  targetScanId: string
): Promise<CloudComparison> {
  const res = await safeFetch(`${API_BASE}/api/cloud/comparisons`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ base_scan_id: baseScanId, target_scan_id: targetScanId }),
  });
  return handleCloudResponse<CloudComparison>(res, 'Failed to compare cloud scans');
}

export async function getCloudComparison(token: string, comparisonId: string): Promise<CloudComparison> {
  const res = await safeFetch(`${API_BASE}/api/cloud/comparisons/${encodeURIComponent(comparisonId)}`, {
    method: 'GET',
    headers: authHeaders(token),
  });
  return handleCloudResponse<CloudComparison>(res, 'Failed to retrieve comparison record');
}
