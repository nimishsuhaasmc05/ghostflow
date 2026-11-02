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
  is_symptom?: boolean;
  parent_root_cause_id?: string | null;
  suppression_reason?: string | null;
};

export type NodeType = 'frontend_call' | 'backend_route' | 'schema_model' | 'finding' | 'root_cause' | 'component_file';
export type EdgeType = 'calls_route' | 'uses_request_schema' | 'uses_response_schema' | 'references_model' | 'flags_issue' | 'causes_finding' | 'affects_component' | 'declared_in_file';

export type RelationshipState = 'CONFIRMED' | 'LIKELY' | 'POSSIBLE';

export type RelationshipType =
  | 'shared_missing_module'
  | 'shared_missing_dependency'
  | 'shared_prefix_drift'
  | 'shared_endpoint_defects'
  | 'shared_schema_model'
  | 'shared_configuration_defect'
  | 'dependent_call_chain';

export interface FindingRelationship {
  source_finding_id: string;
  target_finding_id: string;
  relationship_type: RelationshipType;
  state: RelationshipState;
  confidence: number;
  shared_entity?: string | null;
  related_files: string[];
  explanation: string;
}

export interface RootCauseCandidate {
  id: string;
  title: string;
  category: string;
  state: RelationshipState;
  confidence: number;
  severity: 'high' | 'medium' | 'low';
  finding_ids: string[];
  affected_components: string[];
  evidence: Evidence[];
  description: string;
  recommended_action: string;
  suggested_order: number;
  node_ids: string[];
  edge_ids: string[];
  impact_summary: string;
  shared_entity?: string | null;
}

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
  is_inferred?: boolean;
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
  root_causes?: RootCauseCandidate[];
  finding_relationships?: FindingRelationship[];
  graph?: DependencyGraph;
  scan_id?: string | null;
  timestamp?: string | null;
  scan_mode?: 'static_only' | 'static_and_openapi';
  openapi_info?: OpenApiSpecInfo | null;
  openapi_disagreements?: OpenApiDisagreement[];
  is_remote_github?: boolean;
  read_only?: boolean;
  repo_url?: string;
  owner?: string;
  repo?: string;
  clone_duration_seconds?: number;
  monorepo_structure?: Record<string, unknown>;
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
}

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
  | 'build'
  | 'database';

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

export interface TripartiteAnalysis {
  confirmed_evidence: string[];
  ai_inferences: string[];
  unknown_information: string[];
}

export interface AIAdvisoryMetadata {
  problem_summary: string;
  root_cause_explanation: string;
  suggested_changes: string[];
  risks_and_side_effects: string[];
  confidence_score: number;
  confidence_explanation: string;
  unsupported_assumptions: string[];
  analysis: TripartiteAnalysis;
}

export interface PatchHunk {
  hunk_id: string;
  start_line: number;
  end_line: number;
  original_excerpt: string;
  replacement_content: string;
  excerpt_sha256: string;
  explanation: string;
}

export interface ProposalFile {
  rel_path: string;
  original_file_sha256: string;
  replacement_file_sha256: string;
  hunks: PatchHunk[];
  diff: string;
  language: string;
}

export interface IntelligentRepairProposal {
  proposal_id: string;
  canonical_project_root: string;
  created_at: string;
  expires_at: string;
  root_cause_id?: string | null;
  target_finding_ids: string[];
  affected_files: ProposalFile[];
  summary: string;
  detailed_explanation: string;
  expected_result: string;
  risks_and_limitations: string[];
  proposal_origin: 'deterministic' | 'ai_advisory';
  can_autofix: boolean;
  approval_state: 'pending_review' | 'approved' | 'rejected' | 'applied' | 'expired' | 'stale';
  ai_advisory?: AIAdvisoryMetadata | null;
}

export interface ProposalVerificationResult {
  proposal_id: string;
  transaction_id: string;
  status: 'verified' | 'partial' | 'failed' | 'unverified';
  resolved_finding_ids: string[];
  still_existing_finding_ids: string[];
  introduced_finding_ids: string[];
  unrelated_findings_count: number;
  message: string;
  verified_at: string;
}

export interface ProposalExecutionResult {
  proposal_id: string;
  transaction_id: string;
  success: boolean;
  state: string;
  modified_files: string[];
  restored_files: string[];
  conflicts: string[];
  verification?: ProposalVerificationResult | null;
  error_message?: string | null;
  backup_id?: string | null;
}

export interface ChangedFile {
  path: string;
  status: 'modified' | 'added' | 'deleted' | 'renamed' | 'untracked';
  old_path?: string | null;
  role: 'frontend' | 'backend' | 'database' | 'config' | 'test' | 'docs' | 'other';
}

export interface AffectedRoute {
  method: string;
  path: string;
  file: string;
  line: number;
  change_type: 'direct' | 'indirect';
}

export interface AffectedCall {
  method: string;
  path: string;
  file: string;
  line: number;
  change_type: 'direct' | 'downstream';
}

export interface ContractRisk {
  title: string;
  risk_level: 'high' | 'medium' | 'low';
  potential_impact: string;
  uncertainty_note: string;
  affected_endpoints: string[];
  files: string[];
}

export interface ChangeImpactReport {
  git_available: boolean;
  is_git_repo: boolean;
  branch?: string | null;
  base_ref?: string | null;
  changed_files: ChangedFile[];
  affected_routes: AffectedRoute[];
  affected_calls: AffectedCall[];
  affected_models: string[];
  broken_contract_risks: ContractRisk[];
  suggested_tests: string[];
  risk_level: 'high' | 'medium' | 'low';
  risk_summary: string;
  uncertainty_note: string;
}

export interface CategorizedFinding {
  finding_id: string;
  rule_id: string;
  title: string;
  severity: 'high' | 'medium' | 'low';
  verification_status: 'verified_resolved' | 'possibly_resolved' | 'still_present' | 'newly_introduced' | 'not_verified';
  verification_note: string;
  file: string;
  line: number;
}

export interface IndependentVerificationReport {
  verdict: 'improved' | 'regressed' | 'unchanged' | 'mixed';
  summary: string;
  risk_delta: number;
  before_severity: SeverityBreakdown;
  after_severity: SeverityBreakdown;
  verified_resolved: CategorizedFinding[];
  possibly_resolved: CategorizedFinding[];
  still_present: CategorizedFinding[];
  newly_introduced: CategorizedFinding[];
  not_verified: CategorizedFinding[];
  resolved_finding_ids: string[];
  unchanged_finding_ids: string[];
  still_existing_finding_ids: string[];
  introduced_finding_ids: string[];
  previous_findings_count: number;
  new_findings_count: number;
}
