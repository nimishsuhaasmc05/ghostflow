export type Evidence = {
  role: 'frontend' | 'backend' | 'specification';
  file: string;
  line: number;
  source: string;
};

export type OpenApiSpecInfo = {
  title: string;
  version: string;
  spec_version: string;
  path: string;
  operations_count: number;
};

export type OpenApiDisagreement = {
  id: string;
  rule_id: string;
  title: string;
  severity: 'high' | 'medium' | 'low';
  confidence: number;
  category: string;
  message: string;
  recommendation: string;
  uncertainty_note: string;
  evidence: Evidence[];
  details?: Record<string, unknown>;
};

export type Finding = {
  id: string;
  rule_id: string;
  title: string;
  severity: 'high' | 'medium' | 'low';
  confidence: number;
  message: string;
  recommendation: string;
  evidence: Evidence[];
  category?: string;
  details?: Record<string, unknown>;
  node_ids?: string[];
  edge_ids?: string[];
};

export type NodeType = 'frontend_call' | 'backend_route' | 'schema_model' | 'finding';
export type EdgeType = 'calls_route' | 'uses_request_schema' | 'uses_response_schema' | 'references_model' | 'flags_issue';

export type GraphNode = {
  id: string;
  type: NodeType;
  label: string;
  sublabel?: string;
  file?: string;
  line?: number;
  source?: string;
  severity?: 'high' | 'medium' | 'low';
  role: 'frontend' | 'backend' | 'shared';
  metadata: Record<string, unknown>;
  position: { x: number; y: number };
};

export type GraphEdge = {
  id: string;
  source: string;
  target: string;
  type: EdgeType;
  label?: string;
  is_mismatch: boolean;
  metadata?: Record<string, unknown>;
};

export type DependencyGraph = {
  nodes: GraphNode[];
  edges: GraphEdge[];
};

export type ScanReport = {
  project_path: string;
  frontend_calls: number;
  backend_routes: number;
  findings: Finding[];
  graph?: DependencyGraph;
  scan_id?: string | null;
  timestamp?: string | null;
  scan_mode?: 'static_only' | 'static_and_openapi';
  openapi_info?: OpenApiSpecInfo | null;
  openapi_disagreements?: OpenApiDisagreement[];
};

export type ScanHistorySummary = {
  scan_id: string;
  timestamp: string;
  project_path: string;
  frontend_calls: number;
  backend_routes: number;
  findings_count: number;
  high_count: number;
  medium_count: number;
  low_count: number;
  schema_version: number;
};

export type ScanHistoryDetail = {
  scan_id: string;
  timestamp: string;
  project_path: string;
  frontend_calls: number;
  backend_routes: number;
  findings_count: number;
  high_count: number;
  medium_count: number;
  low_count: number;
  schema_version: number;
  report: ScanReport;
};

export type PatchProposal = {
  finding_id: string;
  rule_id: string;
  file: string;
  start_line: number;
  end_line: number;
  original_code: string;
  replacement_code: string;
  explanation: string;
  confidence: number;
  can_autofix: boolean;
  validation_status: 'valid' | 'stale' | 'ambiguous' | 'unsupported';
  content_hash: string;
  diff: string;
  backup_id?: string | null;
};

export type RepairExplanation = {
  finding_id: string;
  rule_id: string;
  title: string;
  mismatch_summary: string;
  frontend_evidence?: Evidence | null;
  backend_evidence?: Evidence | null;
  expected_behavior: string;
  actual_behavior: string;
  suggested_correction: string;
  why_correction_works: string;
  confidence: number;
  can_autofix: boolean;
};

export type IdentityChange = {
  old_id: string;
  new_id: string;
  rule_id: string;
  reason: string;
  details?: Record<string, any>;
};

export type SeverityBreakdown = {
  high: number;
  medium: number;
  low: number;
};

export type ScanComparisonResult = {
  older_scan_id: string;
  older_timestamp: string;
  older_project_path: string;
  newer_scan_id: string;
  newer_timestamp: string;
  newer_project_path: string;
  different_projects: boolean;
  older_findings_count: number;
  newer_findings_count: number;
  resolved_count: number;
  still_existing_count: number;
  new_count: number;
  older_severity: SeverityBreakdown;
  newer_severity: SeverityBreakdown;
  resolved_findings: Finding[];
  still_existing_findings: Finding[];
  new_findings: Finding[];
  identity_changes: IdentityChange[];
};

export type VerificationReport = {
  resolved_finding_ids: string[];
  unchanged_finding_ids: string[];
  still_existing_finding_ids: string[];
  introduced_finding_ids: string[];
  identity_changes: IdentityChange[];
  previous_findings_count: number;
  new_findings_count: number;
  new_findings: Finding[];
};

export type RepairApplyResult = {
  status: 'applied' | 'failed' | 'stale';
  message: string;
  backup_id?: string | null;
  file: string;
  verification?: VerificationReport | null;
};

export type RollbackResult = {
  status: 'rolled_back' | 'failed';
  message: string;
  file: string;
  verification?: VerificationReport | null;
};

export type FindingCategory =
  | 'frontend'
  | 'backend'
  | 'api'
  | 'configuration'
  | 'integration'
  | 'build';

export type GitHubValidateResponse = {
  valid: boolean;
  owner?: string | null;
  repo?: string | null;
  normalized_url?: string | null;
  is_read_only: boolean;
  message: string;
  suggested_local_path?: string | null;
  can_scan_immediately: boolean;
};

export type SampleProject = {
  id: string;
  name: string;
  path: string;
  description: string;
  stack: string;
  has_openapi: boolean;
};
