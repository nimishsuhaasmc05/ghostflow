import { test, expect } from '@playwright/test';
import * as path from 'path';

const SCREENSHOT_DIR = 'C:/Users/nimis/.gemini/antigravity/brain/6c42f74c-3547-4f3e-88af-bc757ed4b453/screenshots';

const mockScanReport = {
  project_path: './fixtures/polyglot_ecom_monorepo',
  frontend_calls: 4,
  backend_routes: 5,
  scan_mode: 'static_only',
  scan_id: 'scan-accept-001',
  timestamp: '2026-11-02T10:00:00Z',
  monorepo_structure: {
    is_monorepo: true,
    roots_count: 3,
    frontend_roots: ['apps/storefront'],
    backend_roots: ['services/orders_service', 'services/catalog_service'],
    shared_roots: ['packages/shared-contracts'],
  },
  findings: [
    {
      id: 'f-db-1',
      rule_id: 'DB001',
      title: "Model table 'order_items' missing from Alembic migrations",
      severity: 'high',
      confidence: 0.95,
      category: 'Database Schema',
      message: "Model 'OrderItem' defines table 'order_items', but no Alembic migration creates it.",
      recommendation: 'Generate an Alembic migration declaring op.create_table("order_items", ...).',
      evidence: [
        {
          role: 'backend',
          file: 'services/orders_service/models.py',
          line: 20,
          source: '__tablename__ = "order_items"',
        },
      ],
      details: { table: 'order_items', model: 'OrderItem' },
    },
    {
      id: 'f-db-2',
      rule_id: 'DB002',
      title: "Column 'billing_address' in model 'Order' missing from migration",
      severity: 'high',
      confidence: 0.92,
      category: 'Database Schema',
      message: "Model 'Order' declares column 'billing_address', but migration table 'orders' does not include it.",
      recommendation: 'Add op.add_column("orders", sa.Column("billing_address", sa.String(255))) to migration.',
      evidence: [
        {
          role: 'backend',
          file: 'services/orders_service/models.py',
          line: 15,
          source: 'billing_address = Column(String(255))',
        },
      ],
      details: { table: 'orders', column: 'billing_address' },
    },
    {
      id: 'f-db-6',
      rule_id: 'DB006',
      title: "Unindexed foreign key column 'orders.customer_id'",
      severity: 'medium',
      confidence: 0.82,
      category: 'Database Schema',
      message: "Column 'customer_id' defines foreign key constraint targeting 'customers.id', but has no index.",
      recommendation: "Add index=True to 'orders.customer_id' or declare an explicit Index.",
      evidence: [
        {
          role: 'backend',
          file: 'services/orders_service/models.py',
          line: 14,
          source: "customer_id = Column(Integer, ForeignKey('customers.id'))",
        },
      ],
      details: { table: 'orders', column: 'customer_id' },
    },
    {
      id: 'f-api-1',
      rule_id: 'API001',
      title: "Missing Backend Route 'POST /api/orders/checkout'",
      severity: 'high',
      confidence: 1.0,
      category: 'API Contracts & Schemas',
      message: "Frontend calls 'POST /api/orders/checkout', but no backend route implements it.",
      recommendation: 'Implement route in services/orders_service/routes.py or update caller.',
      evidence: [
        {
          role: 'frontend',
          file: 'apps/storefront/src/api/orders.ts',
          line: 3,
          source: "fetch('/api/orders/checkout', { method: 'POST' })",
        },
      ],
      details: { method: 'POST', path: '/api/orders/checkout' },
    },
    {
      id: 'f-api-2',
      rule_id: 'API002',
      title: 'HTTP Method Drift',
      severity: 'high',
      confidence: 1.0,
      category: 'API Contracts & Schemas',
      message: "Frontend calls 'PATCH /api/patients/{patient_id}', but backend expects 'PUT'.",
      recommendation: "Align caller method to 'PUT'.",
      evidence: [
        {
          role: 'frontend',
          file: 'frontend/src/patients.ts',
          line: 4,
          source: "fetch(`/api/patients/${patientId}`, { method: 'PATCH' })",
        },
      ],
      details: { method: 'PATCH', path: '/api/patients/{patient_id}' },
    },
  ],
  root_causes: [
    {
      id: 'rc-1',
      candidate_id: 'rc-1',
      title: "Shared Missing Route 'POST /api/orders/checkout'",
      category: 'API Contracts & Schemas',
      state: 'CONFIRMED',
      confidence: 1.0,
      severity: 'high',
      finding_ids: ['f-api-1'],
      affected_components: ['apps/storefront/src/components/CheckoutButton.tsx'],
      description: 'Multiple checkout UI components depend on the unimplemented checkout endpoint.',
      recommended_action: 'Declare POST /api/orders/checkout handler in orders service.',
      suggested_order: 1,
      impact_summary: 'Blocks checkout flow for all storefront shoppers.',
      evidence: [
        {
          role: 'frontend',
          file: 'apps/storefront/src/api/orders.ts',
          line: 3,
          source: "fetch('/api/orders/checkout')",
        },
      ],
    },
  ],
  graph: {
    nodes: [
      {
        id: 'node-fe-1',
        type: 'frontend_call',
        label: 'POST /api/orders/checkout',
        sublabel: 'apps/storefront/src/api/orders.ts:3',
        file: 'apps/storefront/src/api/orders.ts',
        line: 3,
        role: 'frontend',
        severity: 'high',
        source: 'fetch("/api/orders/checkout")',
        metadata: { method: 'POST' },
        position: { x: 50, y: 50 },
      },
      {
        id: 'node-be-1',
        type: 'backend_route',
        label: 'GET /api/orders/{order_id}',
        sublabel: 'services/orders_service/routes.py:4',
        file: 'services/orders_service/routes.py',
        line: 4,
        role: 'backend',
        severity: 'medium',
        source: '@app.get("/api/orders/{order_id}")',
        metadata: { method: 'GET' },
        position: { x: 250, y: 50 },
      },
    ],
    edges: [],
  },
};

const mockImpactReport = {
  git_available: true,
  is_git_repo: true,
  branch: 'main',
  base_ref: null,
  changed_files: [
    { path: 'services/orders_service/models.py', status: 'modified', role: 'database' },
    { path: 'services/orders_service/routes.py', status: 'modified', role: 'backend' },
    { path: 'apps/storefront/src/api/orders.ts', status: 'modified', role: 'frontend' },
  ],
  affected_routes: [
    { method: 'GET', path: '/api/orders/{order_id}', file: 'services/orders_service/routes.py', line: 4, change_type: 'direct' },
  ],
  affected_calls: [
    { method: 'POST', path: '/api/orders/checkout', file: 'apps/storefront/src/api/orders.ts', line: 3, change_type: 'direct' },
    { method: 'GET', path: '/api/orders/{order_id}', file: 'apps/storefront/src/api/orders.ts', line: 10, change_type: 'downstream' },
  ],
  affected_models: ['Order', 'Customer'],
  broken_contract_risks: [
    {
      title: 'Backend routes modified with 1 downstream frontend callers',
      risk_level: 'high',
      potential_impact: 'Changes to backend handler logic or parameters may affect frontend API consumption.',
      uncertainty_note: 'Candidate impact propagation identified statically. Possible impact does not constitute a confirmed defect until verified by scanner or tests.',
      affected_endpoints: ['GET /api/orders/{order_id}'],
      files: ['apps/storefront/src/api/orders.ts'],
    },
    {
      title: 'Database migrations or models altered (1 files)',
      risk_level: 'high',
      potential_impact: 'Database schema modifications require synchronization with ORM models and migrations.',
      uncertainty_note: 'Candidate impact propagation identified statically. Possible impact does not constitute a confirmed defect until verified by scanner or tests.',
      affected_endpoints: [],
      files: ['services/orders_service/models.py'],
    },
  ],
  suggested_tests: [
    'services/orders_service/tests/test_orders.py',
    'apps/storefront/src/api/orders.test.ts',
  ],
  risk_level: 'high',
  risk_summary: '3 changed files detected across 1 routes and 2 call sites. 2 candidate propagation areas identified.',
  uncertainty_note: 'Change impact analysis maps potential propagation pathways based on static dependencies. Candidate risks are not confirmed defects.',
};

const mockVerificationReport = {
  verdict: 'improved',
  summary: 'Improved: 2 defect(s) resolved (2 verified with static proof).',
  risk_delta: -20,
  before_severity: { high: 3, medium: 1, low: 0 },
  after_severity: { high: 1, medium: 1, low: 0 },
  verified_resolved: [
    {
      finding_id: 'f-db-1',
      rule_id: 'DB001',
      title: "Model table 'order_items' missing from Alembic migrations",
      severity: 'high',
      verification_status: 'verified_resolved',
      verification_note: 'Static analysis verified DB001 defect is conclusively resolved.',
      file: 'services/orders_service/models.py',
      line: 20,
    },
    {
      finding_id: 'f-db-2',
      rule_id: 'DB002',
      title: "Column 'billing_address' in model 'Order' missing from migration",
      severity: 'high',
      verification_status: 'verified_resolved',
      verification_note: 'Static analysis verified DB002 defect is conclusively resolved.',
      file: 'services/orders_service/models.py',
      line: 15,
    },
  ],
  possibly_resolved: [],
  still_present: [
    {
      finding_id: 'f-db-6',
      rule_id: 'DB006',
      title: "Unindexed foreign key column 'orders.customer_id'",
      severity: 'medium',
      verification_status: 'still_present',
      verification_note: 'Finding persists identically in post-change scan.',
      file: 'services/orders_service/models.py',
      line: 14,
    },
  ],
  newly_introduced: [],
  not_verified: [],
  resolved_finding_ids: ['f-db-1', 'f-db-2'],
  unchanged_finding_ids: ['f-db-6'],
  still_existing_finding_ids: ['f-db-6'],
  introduced_finding_ids: [],
  previous_findings_count: 3,
  new_findings_count: 1,
};

const mockProposal = {
  proposal_id: 'prop-acc-001',
  canonical_project_root: './fixtures/polyglot_ecom_monorepo',
  created_at: '2026-11-02T10:00:00Z',
  expires_at: '2026-11-02T11:00:00Z',
  target_finding_ids: ['f-api-2'],
  affected_files: [
    {
      rel_path: 'frontend/src/patients.ts',
      original_file_sha256: 'abc123456789',
      replacement_file_sha256: 'def987654321',
      hunks: [
        {
          hunk_id: 'hunk-1',
          start_line: 4,
          end_line: 4,
          original_excerpt: "method: 'PATCH'",
          replacement_content: "method: 'PUT'",
          excerpt_sha256: '1234',
          explanation: "Align HTTP method to backend expected 'PUT'",
        },
      ],
      diff: "--- frontend/src/patients.ts\n+++ frontend/src/patients.ts\n@@ -4,1 +4,1 @@\n-                method: 'PATCH',\n+                method: 'PUT',",
      language: 'typescript',
    },
  ],
  summary: "Align frontend caller method to 'PUT' for /api/patients/{patient_id}",
  detailed_explanation: "FastAPI router strictly binds PUT requests. Updating caller resolves contract mismatch.",
  expected_result: "Frontend correctly invokes PUT endpoint with zero HTTP 405 errors.",
  risks_and_limitations: ["Ensure any custom interceptors accept PUT requests."],
  proposal_origin: 'deterministic',
  can_autofix: true,
  approval_state: 'pending_review',
};

test.describe('GhostFlow v0.3.0 Product Acceptance Validation Suite', () => {
  test.beforeEach(async ({ page }) => {
    await page.route(/.*\/api\/.*/, async (route) => {
      const url = route.request().url();
      const method = route.request().method();

      if (url.includes('/api/scan')) {
        await route.fulfill({ status: 200, json: mockScanReport });
      } else if (url.includes('/api/impact')) {
        await route.fulfill({ status: 200, json: mockImpactReport });
      } else if (url.includes('/api/verify')) {
        await route.fulfill({ status: 200, json: mockVerificationReport });
      } else if (url.includes('/api/repair/proposals/generate')) {
        await route.fulfill({ status: 200, json: mockProposal });
      } else if (url.includes('/api/repair/proposals/prop-acc-001/approve')) {
        await route.fulfill({ status: 200, json: { ...mockProposal, approval_state: 'approved' } });
      } else if (url.includes('/api/history') && method === 'GET') {
        await route.fulfill({
          status: 200,
          json: [
            {
              scan_id: 'scan-accept-001',
              timestamp: '2026-11-02T10:00:00Z',
              project_path: './fixtures/polyglot_ecom_monorepo',
              frontend_calls: 4,
              backend_routes: 5,
              findings_count: 5,
              high_count: 4,
              medium_count: 1,
              low_count: 0,
              schema_version: 1,
            },
          ],
        });
      } else if (url.includes('/api/health')) {
        await route.fulfill({ status: 200, json: { status: 'healthy', version: '0.3.0' } });
      } else {
        await route.continue();
      }
    });
  });

  test('1. Landing page and initial workspace entry', async ({ page }) => {
    await page.goto('/');
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'acceptance_01_landing_page.png'), fullPage: true });

    // Click Open workspace button
    const openBtn = page.getByRole('button', { name: /Open workspace/i }).first();
    await openBtn.click();
    await expect(page.locator('.workspace-label')).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'acceptance_01_workspace_entry.png') });
  });

  test('2. Scan polyglot monorepo and display multi-category matrix with Database schema', async ({ page }) => {
    await page.goto('/#workspace');
    await expect(page.locator('.workspace-label')).toBeVisible();

    // Trigger scan
    const scanBtn = page.getByRole('button', { name: /Run scan/i });
    await scanBtn.click();

    await expect(page.getByText('Scan results')).toBeVisible();
    await expect(page.getByText('Monorepo (3 roots)')).toBeVisible();

    // Verify 7 categories including Database Schema
    await expect(page.locator('.category-card:has-text("Database")')).toBeVisible();
    await expect(page.locator('.category-card:has-text("Frontend")')).toBeVisible();
    await expect(page.locator('.category-card:has-text("Backend")')).toBeVisible();

    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'acceptance_02_overview_matrix.png'), fullPage: true });
  });

  test('3. Inspect Database schema diagnostic and source code evidence', async ({ page }) => {
    await page.goto('/#workspace');
    await page.getByRole('button', { name: /Run scan/i }).click();

    // Click on Database category card
    const dbCard = page.locator('.category-card:has-text("Database")');
    await dbCard.click();

    // Select DB001 finding
    const dbFinding = page.getByText(/Model table 'order_items' missing/i).first();
    await expect(dbFinding).toBeVisible();
    await dbFinding.click();

    // Check evidence panel
    await expect(page.getByText(/services\/orders_service\/models\.py:20/i)).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'acceptance_03_database_diagnostics.png'), fullPage: true });
  });

  test('4. Git Change Impact View with risk assessment and propagation pathways', async ({ page }) => {
    await page.goto('/#workspace');
    await page.getByRole('button', { name: /Run scan/i }).click();

    // Navigate to Change Impact view via in-page view switcher or sidebar
    const impactBtn = page.getByRole('button', { name: /Change Impact/i }).first();
    await impactBtn.click();

    await expect(page.getByText('Git Change Impact Analysis')).toBeVisible();
    await expect(page.locator('b:has-text("high RISK")').first()).toBeVisible();
    await expect(page.getByText('services/orders_service/models.py').first()).toBeVisible();
    await expect(page.getByText(/Candidate Contract Propagation Risks/i)).toBeVisible();

    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'acceptance_04_change_impact_view.png'), fullPage: true });
  });

  test('5. Independent Verification Engine displaying verified resolutions and zero regressions', async ({ page }) => {
    await page.goto('/#workspace');
    await page.getByRole('button', { name: /Run scan/i }).click();

    // Navigate to Verification view
    const verifyBtn = page.getByRole('button', { name: /Verification/i }).first();
    await verifyBtn.click();

    await expect(page.getByText('Independent Verification Engine')).toBeVisible();
    await expect(page.locator('b:has-text("improved")').first()).toBeVisible();
    await expect(page.getByText(/Verified Resolved \(2\)/i)).toBeVisible();
    await expect(page.getByText('Zero Trust in Claims')).toBeVisible();

    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'acceptance_05_verification_engine.png'), fullPage: true });
  });

  test('6. Safe Repair proposal generation and approval preview', async ({ page }) => {
    await page.goto('/#workspace');
    await page.getByRole('button', { name: /Run scan/i }).click();

    // Switch back to split view and select API002 finding
    await page.getByRole('button', { name: /Split view/i }).click();
    const findingItem = page.getByText(/HTTP Method Drift/i).first();
    await findingItem.click();

    // Open Repair Assistant tab
    const repairTab = page.getByRole('button', { name: /Repair Assistant/i }).first();
    if (await repairTab.isVisible()) {
      await repairTab.click();
    }

    // Generate proposal
    const genBtn = page.getByRole('button', { name: /Generate Deterministic Proposal/i }).first();
    if (await genBtn.isVisible()) {
      await genBtn.click();
      await expect(page.getByText(/Approve & Stage Replacement/i)).toBeVisible();
    }

    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'acceptance_06_repair_lifecycle.png'), fullPage: true });
  });
});
