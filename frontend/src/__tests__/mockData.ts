import type {
  Finding,
  PatchProposal,
  RepairApplyResult,
  RepairExplanation,
  RollbackResult,
  ScanReport,
} from '../types';

export const mockFinding1: Finding = {
  id: 'f101',
  rule_id: 'API003',
  title: 'Path parameter naming mismatch',
  severity: 'high',
  confidence: 0.95,
  message: "Frontend uses '${userId}' but backend expects '{user_id}'.",
  recommendation: "Align frontend path parameter to match backend '{user_id}'.",
  category: 'Routing & Parameters',
  details: {
    parameter: 'userId',
    expected: 'user_id',
    frontend_type: 'string',
    backend_type: 'int',
  },
  evidence: [
    {
      role: 'frontend',
      file: 'frontend/src/api.ts',
      line: 38,
      source: "const res = await fetch(`/api/users/${userId}`);",
    },
    {
      role: 'backend',
      file: 'backend/main.py',
      line: 43,
      source: "@app.get('/api/users/{user_id}')",
    },
  ],
  node_ids: ['call:1', 'route:1', 'find:1'],
  edge_ids: ['edge:1', 'edge:2'],
};

export const mockFinding2: Finding = {
  id: 'f102',
  rule_id: 'API005',
  title: 'Missing required payload field',
  severity: 'medium',
  confidence: 0.92,
  message: "Frontend payload is missing required field 'total_cents'.",
  recommendation: "Include 'total_cents' in frontend payload.",
  category: 'Request Schema',
  details: {
    field: 'total_cents',
    model: 'OrderCreate',
    frontend_type: 'undefined',
    expected_type: 'int',
  },
  evidence: [
    {
      role: 'frontend',
      file: 'frontend/src/api.ts',
      line: 45,
      source: "fetch('/api/orders', { method: 'POST', body: JSON.stringify(order) })",
    },
  ],
};

export const mockScanReport: ScanReport = {
  project_path: './fixtures/demo-project',
  frontend_calls: 8,
  backend_routes: 6,
  findings: [mockFinding1, mockFinding2],
  graph: {
    nodes: [
      {
        id: 'call:1',
        type: 'frontend_call',
        label: 'GET /api/users/{userId}',
        sublabel: 'frontend/src/api.ts:38',
        file: 'frontend/src/api.ts',
        line: 38,
        source: "const res = await fetch(`/api/users/${userId}`);",
        role: 'frontend',
        metadata: { method: 'GET', path: '/api/users/{userId}' },
        position: { x: 50, y: 100 },
      },
      {
        id: 'route:1',
        type: 'backend_route',
        label: 'GET /api/users/{user_id}',
        sublabel: 'backend/main.py:43',
        file: 'backend/main.py',
        line: 43,
        source: "@app.get('/api/users/{user_id}')",
        role: 'backend',
        metadata: { method: 'GET', path: '/api/users/{user_id}' },
        position: { x: 350, y: 100 },
      },
      {
        id: 'find:1',
        type: 'finding',
        label: 'API003: Path parameter naming mismatch',
        severity: 'high',
        role: 'shared',
        metadata: { finding_id: 'f101', rule_id: 'API003' },
        position: { x: 200, y: 250 },
      },
    ],
    edges: [
      {
        id: 'edge:1',
        source: 'call:1',
        target: 'route:1',
        type: 'calls_route',
        label: 'calls',
        is_mismatch: true,
      },
      {
        id: 'edge:2',
        source: 'find:1',
        target: 'call:1',
        type: 'flags_issue',
        is_mismatch: true,
      },
    ],
  },
};

export const mockExplanation: RepairExplanation = {
  finding_id: 'f101',
  rule_id: 'API003',
  title: 'Path parameter naming mismatch',
  mismatch_summary: "Frontend uses '${userId}' while FastAPI declares '{user_id}'.",
  expected_behavior: "Backend router expects URL pattern '/api/users/{user_id}'.",
  actual_behavior: "Frontend issues requests with placeholder '${userId}'.",
  suggested_correction: "Replace '${userId}' with '${user_id}'.",
  why_correction_works: "Aligning parameter names allows FastAPI route matcher to bind the path variable directly.",
  confidence: 0.95,
  can_autofix: true,
};

export const mockValidProposal: PatchProposal = {
  finding_id: 'f101',
  rule_id: 'API003',
  file: 'frontend/src/api.ts',
  start_line: 38,
  end_line: 38,
  original_code: "  const res = await fetch(`/api/users/${userId}`);",
  replacement_code: "  const res = await fetch(`/api/users/${user_id}`);",
  explanation: "Align frontend template expression with backend parameter name.",
  confidence: 0.95,
  can_autofix: true,
  validation_status: 'valid',
  content_hash: 'abc123hash',
  diff: "--- frontend/src/api.ts\n+++ frontend/src/api.ts\n@@ -38,1 +38,1 @@\n-  const res = await fetch(`/api/users/${userId}`);\n+  const res = await fetch(`/api/users/${user_id}`);",
};

export const mockAmbiguousProposal: PatchProposal = {
  finding_id: 'f101',
  rule_id: 'API001',
  file: 'backend/main.py',
  start_line: 1,
  end_line: 1,
  original_code: '',
  replacement_code: '',
  explanation: "No backend route was found. Automatic patching withheld because creating business logic requires developer intent.",
  confidence: 0.85,
  can_autofix: false,
  validation_status: 'ambiguous',
  content_hash: 'def456',
  diff: '',
};

export const mockStaleProposal: PatchProposal = {
  finding_id: 'f101',
  rule_id: 'API003',
  file: 'frontend/src/api.ts',
  start_line: 38,
  end_line: 38,
  original_code: "fetch('/old')",
  replacement_code: "fetch('/new')",
  explanation: "Stale proposal.",
  confidence: 0.9,
  can_autofix: true,
  validation_status: 'stale',
  content_hash: 'stale789',
  diff: '',
};

export const mockApplyResult: RepairApplyResult = {
  status: 'applied',
  message: 'Patch successfully applied to frontend/src/api.ts',
  backup_id: 'backup_20261027_001',
  file: 'frontend/src/api.ts',
  verification: {
    resolved_finding_ids: ['f101'],
    unchanged_finding_ids: ['f102'],
    still_existing_finding_ids: ['f102'],
    introduced_finding_ids: [],
    identity_changes: [],
    previous_findings_count: 2,
    new_findings_count: 1,
    new_findings: [mockFinding2],
  },
};

export const mockRollbackResult: RollbackResult = {
  status: 'rolled_back',
  message: 'Successfully rolled back backup_20261027_001',
  file: 'frontend/src/api.ts',
  verification: {
    resolved_finding_ids: [],
    unchanged_finding_ids: ['f101', 'f102'],
    still_existing_finding_ids: ['f101', 'f102'],
    introduced_finding_ids: [],
    identity_changes: [],
    previous_findings_count: 1,
    new_findings_count: 2,
    new_findings: [mockFinding1, mockFinding2],
  },
};
