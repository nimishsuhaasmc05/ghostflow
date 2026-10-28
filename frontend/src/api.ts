import type {
  Finding,
  PatchProposal,
  RepairApplyResult,
  RepairExplanation,
  RollbackResult,
  ScanComparisonResult,
  ScanHistoryDetail,
  ScanHistorySummary,
  ScanReport,
} from './types';

const API_BASE = import.meta.env.VITE_GHOSTFLOW_API ?? 'http://127.0.0.1:8000';

export async function scanProject(
  projectPath: string,
  openapiPath?: string,
  autoDetectOpenapi: boolean = true,
): Promise<ScanReport> {
  const response = await fetch(`${API_BASE}/api/scan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      project_path: projectPath,
      openapi_path: openapiPath ? openapiPath.trim() : null,
      auto_detect_openapi: autoDetectOpenapi,
    }),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.detail ?? `Scan failed (${response.status})`);
  }
  return response.json() as Promise<ScanReport>;
}

export async function explainFinding(projectPath: string, finding: Finding): Promise<RepairExplanation> {
  const response = await fetch(`${API_BASE}/api/repair/explain`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ project_path: projectPath, finding }),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.detail ?? `Explanation failed (${response.status})`);
  }
  return response.json() as Promise<RepairExplanation>;
}

export async function proposePatch(projectPath: string, finding: Finding): Promise<PatchProposal> {
  const response = await fetch(`${API_BASE}/api/repair/propose`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ project_path: projectPath, finding }),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.detail ?? `Patch proposal failed (${response.status})`);
  }
  return response.json() as Promise<PatchProposal>;
}

export async function applyPatch(
  projectPath: string,
  proposal: PatchProposal,
  previousFindings: Finding[],
): Promise<RepairApplyResult> {
  const response = await fetch(`${API_BASE}/api/repair/apply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      project_path: projectPath,
      proposal,
      previous_findings: previousFindings,
    }),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.detail ?? `Patch application failed (${response.status})`);
  }
  return response.json() as Promise<RepairApplyResult>;
}

export async function rollbackPatch(
  projectPath: string,
  backupId: string,
  previousFindings: Finding[],
): Promise<RollbackResult> {
  const response = await fetch(`${API_BASE}/api/repair/rollback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      project_path: projectPath,
      backup_id: backupId,
      previous_findings: previousFindings,
    }),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.detail ?? `Rollback failed (${response.status})`);
  }
  return response.json() as Promise<RollbackResult>;
}

export async function listScanHistory(limit = 100, projectPath?: string): Promise<ScanHistorySummary[]> {
  const url = new URL(`${API_BASE}/api/history`);
  url.searchParams.set('limit', String(limit));
  if (projectPath) {
    url.searchParams.set('project_path', projectPath);
  }
  const response = await fetch(url.toString());
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.detail ?? `Failed to fetch scan history (${response.status})`);
  }
  return response.json() as Promise<ScanHistorySummary[]>;
}

export async function getScanHistory(scanId: string): Promise<ScanHistoryDetail> {
  const response = await fetch(`${API_BASE}/api/history/${encodeURIComponent(scanId)}`);
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.detail ?? `Failed to load scan record (${response.status})`);
  }
  return response.json() as Promise<ScanHistoryDetail>;
}

export async function deleteScanHistory(scanId: string): Promise<{ status: string; scan_id: string }> {
  const response = await fetch(`${API_BASE}/api/history/${encodeURIComponent(scanId)}`, {
    method: 'DELETE',
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.detail ?? `Failed to delete scan record (${response.status})`);
  }
  return response.json() as Promise<{ status: string; scan_id: string }>;
}

export async function compareScanHistory(
  olderScanId: string,
  newerScanId: string,
): Promise<ScanComparisonResult> {
  const url = new URL(`${API_BASE}/api/history/compare`);
  url.searchParams.set('older_scan_id', olderScanId);
  url.searchParams.set('newer_scan_id', newerScanId);
  const response = await fetch(url.toString());
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.detail ?? `Failed to compare scans (${response.status})`);
  }
  return response.json() as Promise<ScanComparisonResult>;
}

