import type { Finding, RootCauseCandidate, DependencyGraph, ScanComparisonResult } from '../types';

export interface CloudProject {
  id: string;
  user_id: string;
  name: string;
  description?: string | null;
  repository_url?: string | null;
  project_type: string;
  is_remote: boolean;
  default_openapi_path?: string | null;
  created_at: string;
  updated_at?: string;
  scans_count: number;
  last_scan_at?: string | null;
  recent_scans?: CloudScanSummary[];
}

export interface CloudScanSummary {
  id: string;
  scan_id: string;
  project_id: string;
  user_id: string;
  scan_mode: string;
  status: string;
  scanner_version?: string | null;
  project_path: string;
  commit_hash?: string | null;
  branch?: string | null;
  frontend_calls: number;
  backend_routes: number;
  findings_count: number;
  high_count: number;
  medium_count: number;
  low_count: number;
  duration_ms?: number | null;
  error_message?: string | null;
  created_at: string;
  completed_at?: string | null;
}

export interface CloudScanDetail extends CloudScanSummary {
  findings: Finding[];
  root_causes: RootCauseCandidate[];
  graph?: DependencyGraph | null;
  resource_limits?: Record<string, unknown>;
}

export interface CloudComparison {
  id: string;
  user_id: string;
  project_id: string;
  base_scan_id: string;
  target_scan_id: string;
  new_findings_count: number;
  resolved_findings_count: number;
  unresolved_findings_count: number;
  comparison_data: ScanComparisonResult;
  created_at: string;
}
