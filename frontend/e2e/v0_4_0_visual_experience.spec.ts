import { test, expect } from '@playwright/test';
import * as path from 'path';

const SCREENSHOT_DIR = 'C:/Users/nimis/.gemini/antigravity/brain/6c42f74c-3547-4f3e-88af-bc757ed4b453/screenshots';

const mockScanReport = {
  project_path: './fixtures/polyglot_ecom_monorepo',
  frontend_calls: 5,
  backend_routes: 6,
  scan_mode: 'static_only',
  scan_id: 'scan-v4-001',
  timestamp: '2026-11-02T12:00:00Z',
  monorepo_structure: {
    is_monorepo: true,
    roots_count: 3,
    frontend_roots: ['apps/storefront'],
    backend_roots: ['services/orders_service', 'services/catalog_service'],
    shared_roots: ['packages/shared-contracts'],
  },
  findings: [
    {
      id: 'f-api-1',
      rule_id: 'API001',
      title: "Frontend calls missing route 'POST /api/v1/orders/checkout'",
      severity: 'high',
      confidence: 1.0,
      category: 'API Contract',
      message: "Frontend fetch targets '/api/v1/orders/checkout' which is not registered in FastAPI routers.",
      recommendation: "Register @router.post('/api/v1/orders/checkout') in services/orders_service/main.py.",
      evidence: [
        {
          role: 'frontend',
          file: 'apps/storefront/src/checkout.ts',
          line: 32,
          source: "fetch('/api/v1/orders/checkout', { method: 'POST' })",
        },
      ],
      details: { url: '/api/v1/orders/checkout', method: 'POST' },
    },
    {
      id: 'f-db-1',
      rule_id: 'DB002',
      title: "Column 'tracking_number' missing from table 'orders' migration",
      severity: 'high',
      confidence: 1.0,
      category: 'Database Schema',
      message: "SQLAlchemy Order model declares Column('tracking_number', String), but migration does not create it.",
      recommendation: 'Add op.add_column("orders", sa.Column("tracking_number", sa.String())) in Alembic revision.',
      evidence: [
        {
          role: 'backend',
          file: 'services/orders_service/models.py',
          line: 45,
          source: 'tracking_number = Column(String(64), nullable=True)',
        },
      ],
      details: { table: 'orders', column: 'tracking_number' },
    },
  ],
  graph: {
    nodes: [
      {
        id: 'call_1',
        type: 'frontend_call',
        role: 'frontend',
        label: 'POST /api/v1/orders/checkout',
        sublabel: 'apps/storefront/src/checkout.ts:32',
        position: { x: 50, y: 150 },
        metadata: { method: 'POST', path: '/api/v1/orders/checkout' },
        file: 'apps/storefront/src/checkout.ts',
        line: 32,
      },
      {
        id: 'route_1',
        type: 'backend_route',
        role: 'backend',
        label: 'GET /api/v1/catalog/products',
        sublabel: 'services/catalog_service/main.py:24',
        position: { x: 350, y: 150 },
        metadata: { method: 'GET', path: '/api/v1/catalog/products' },
        file: 'services/catalog_service/main.py',
        line: 24,
      },
      {
        id: 'schema_1',
        type: 'schema_model',
        role: 'backend',
        label: 'Order Model (SQLAlchemy)',
        sublabel: 'services/orders_service/models.py',
        position: { x: 650, y: 150 },
        metadata: { model: 'Order' },
        file: 'services/orders_service/models.py',
        line: 12,
      },
      {
        id: 'finding:f-api-1',
        type: 'finding',
        role: 'system',
        severity: 'high',
        label: 'API001: Missing Route',
        sublabel: '/api/v1/orders/checkout',
        position: { x: 200, y: 280 },
        metadata: { finding_id: 'f-api-1' },
      },
    ],
    edges: [
      {
        id: 'e1',
        source: 'call_1',
        target: 'finding:f-api-1',
        type: 'dependency',
        is_mismatch: true,
        label: 'Missing 404',
      },
      {
        id: 'e2',
        source: 'route_1',
        target: 'schema_1',
        type: 'dependency',
        is_mismatch: false,
        label: 'Queries',
      },
      {
        id: 'e3_inferred',
        source: 'schema_1',
        target: 'call_1',
        type: 'dependency',
        is_mismatch: false,
        is_inferred: true,
        label: 'Inferred Cascade',
      },
    ],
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

const mockHistoryList = [
  {
    scan_id: 'scan-20261102-120000',
    timestamp: '2026-11-02T12:00:00Z',
    project_path: '/workspace/polyglot-monorepo',
    frontend_calls: 5,
    backend_routes: 6,
    findings_count: 2,
    high_count: 2,
    medium_count: 0,
    low_count: 0,
    schema_version: 1,
  },
  {
    scan_id: 'scan-20261102-100000',
    timestamp: '2026-11-02T10:00:00Z',
    project_path: '/workspace/polyglot-monorepo',
    frontend_calls: 5,
    backend_routes: 6,
    findings_count: 5,
    high_count: 4,
    medium_count: 1,
    low_count: 0,
    schema_version: 1,
  },
];

test.describe('GhostFlow v0.4.0 Visual Experience & Usability Showcase', () => {
  test.beforeEach(async ({ page }) => {
    // Intercept health, scan, impact, and history APIs
    await page.route(/.*\/api\/.*/, async (route) => {
      const url = route.request().url();
      if (url.includes('/api/scan')) {
        await route.fulfill({ status: 200, json: mockScanReport });
      } else if (url.includes('/api/impact')) {
        await route.fulfill({ status: 200, json: mockImpactReport });
      } else if (url.includes('/api/history/list') || url.includes('/api/history')) {
        await route.fulfill({ status: 200, json: mockHistoryList });
      } else if (url.includes('/api/health')) {
        await route.fulfill({ status: 200, json: { status: 'healthy', version: '0.4.0' } });
      } else {
        await route.continue();
      }
    });
  });

  test('01: Visual Themes (Obsidian Dark, Calm Neutral, Deep Blue, Clean Light) & Accents', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/#workspace');
    await expect(page.locator('.workspace-label')).toBeVisible();

    // Trigger scan
    const scanBtn = page.getByRole('button', { name: /Run scan/i });
    await scanBtn.click();
    await expect(page.getByText('Scan results')).toBeVisible();

    // 1. Default Obsidian Dark
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'v040_01_theme_obsidian_dark.png'),
      fullPage: true,
    });

    // Open Theme dropdown
    await page.click('button[aria-label="Theme settings"]');
    await page.waitForSelector('.theme-dropdown-menu');

    // 2. Switch to Calm Neutral
    await page.click('.theme-option-btn:has-text("Calm Neutral")');
    await page.waitForTimeout(300);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'v040_02_theme_calm_neutral.png'),
      fullPage: true,
    });

    // 3. Switch to Deep Blue
    await page.click('.theme-option-btn:has-text("Deep Blue")');
    await page.waitForTimeout(300);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'v040_03_theme_deep_blue.png'),
      fullPage: true,
    });

    // 4. Switch to Clean Light
    await page.click('.theme-option-btn:has-text("Clean Light")');
    await page.waitForTimeout(300);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'v040_04_theme_clean_light.png'),
      fullPage: true,
    });

    // 5. Select Emerald Accent and back to Obsidian Dark
    await page.click('button[aria-label="Select Emerald accent"]');
    await page.click('.theme-option-btn:has-text("Obsidian Dark")');
    await page.waitForTimeout(300);
  });

  test('02: 2D Architecture Graph with Search, Component Filters, Focus Mode & Node Inspector', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/#workspace');
    await expect(page.locator('.workspace-label')).toBeVisible();

    const scanBtn = page.getByRole('button', { name: /Run scan/i });
    await scanBtn.click();
    await expect(page.getByText('Scan results')).toBeVisible();

    // Switch to Root-Cause Graph view
    await page.click('button:has-text("Root-cause graph")');
    await expect(page.locator('.graph-container')).toBeVisible();

    // 1. Full 2D graph with filter bar
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'v040_05_graph_2d_overview.png'),
    });

    // 2. Search filtering
    await page.fill('input[placeholder="Search nodes or endpoints..."]', 'checkout');
    await page.waitForTimeout(300);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'v040_06_graph_search_highlight.png'),
    });

    // Clear search
    await page.fill('input[placeholder="Search nodes or endpoints..."]', '');

    // 3. Filter by Backend
    await page.click('button:has-text("Backend")');
    await page.waitForTimeout(300);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'v040_07_graph_backend_filter.png'),
    });

    // Reset to All
    await page.click('button:has-text("All")');

    // 4. Click a node to reveal Node Inspector Drawer
    const nodeEl = page.locator('.rf-call-node').first();
    if (await nodeEl.isVisible()) {
      await nodeEl.click();
      await expect(page.locator('.node-inspector-drawer')).toBeVisible();
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, 'v040_08_graph_node_inspector.png'),
      });

      // 5. Toggle Focus Mode
      await page.click('button:has-text("Focus Node")');
      await page.waitForTimeout(300);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, 'v040_09_graph_focus_mode_active.png'),
      });
      await page.click('button:has-text("Exit Focus")');
      await page.waitForTimeout(200);
    }

    // 6. Switch to 3D Orbit view and capture screenshot
    await page.click('button[title="3D WebGL Architecture Space"]');
    await page.waitForTimeout(600);
    await expect(page.locator('.canvas-3d-wrapper')).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'v040_05b_graph_3d_orbit.png'),
    });

    // 7. Verify Return to 2D works
    const returnBtn = page.locator('button:has-text("Return to 2D")').first();
    if (await returnBtn.isVisible()) {
      await returnBtn.click();
      await page.waitForTimeout(300);
      await expect(page.locator('.react-flow')).toBeVisible();
    }
  });

  test('03: Release Readiness Scorecard Modal', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/#workspace');
    await expect(page.locator('.workspace-label')).toBeVisible();

    const scanBtn = page.getByRole('button', { name: /Run scan/i });
    await scanBtn.click();
    await expect(page.getByText('Scan results')).toBeVisible();

    // Open Release Readiness Scorecard
    await page.click('button:has-text("Scorecard")');
    await expect(page.locator('.scorecard-modal')).toBeVisible();

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'v040_10_release_scorecard_modal.png'),
    });

    // Close modal
    await page.click('button:has-text("Done")');
  });

  test('04: Shareable Diagnostic Report Modal', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/#workspace');
    await expect(page.locator('.workspace-label')).toBeVisible();

    const scanBtn = page.getByRole('button', { name: /Run scan/i });
    await scanBtn.click();
    await expect(page.getByText('Scan results')).toBeVisible();

    // Open Share Report modal
    await page.click('button:has-text("Share Report")');
    await expect(page.locator('.shareable-modal')).toBeVisible();

    // 1. Markdown Format Preview
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'v040_11_shareable_report_markdown.png'),
    });

    // 2. Structured JSON Preview
    await page.click('button:has-text("Structured JSON")');
    await page.waitForTimeout(200);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'v040_12_shareable_report_json.png'),
    });

    // Close modal
    await page.click('button:has-text("Done")');
  });

  test('05: Git Change Impact with Recommended Test Selection', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/#workspace');
    await expect(page.locator('.workspace-label')).toBeVisible();

    const scanBtn = page.getByRole('button', { name: /Run scan/i });
    await scanBtn.click();
    await expect(page.getByText('Scan results')).toBeVisible();

    // Navigate to Change Impact tab
    const impactBtn = page.getByRole('button', { name: /Change Impact/i }).first();
    await impactBtn.click();
    await expect(page.getByText('Git Change Impact Analysis')).toBeVisible();

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'v040_13_change_impact_recommended_tests.png'),
      fullPage: true,
    });
  });

  test('06: Scan History with Project Health Timeline', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/#workspace');
    await expect(page.locator('.workspace-label')).toBeVisible();

    const scanBtn = page.getByRole('button', { name: /Run scan/i });
    await scanBtn.click();
    await expect(page.getByText('Scan results')).toBeVisible();

    // Navigate to Scan History
    await page.click('button:has-text("Scan history")');
    await expect(page.locator('.history-view')).toBeVisible();

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'v040_14_history_health_timeline.png'),
      fullPage: true,
    });
  });

  test('07: Plain-English Beginner Breakdown on Finding Detail', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/#workspace');
    await expect(page.locator('.workspace-label')).toBeVisible();

    const scanBtn = page.getByRole('button', { name: /Run scan/i });
    await scanBtn.click();
    await expect(page.getByText('Scan results')).toBeVisible();

    // Select the first finding
    await page.click('.finding:first-child');
    await expect(page.locator('.detail-panel')).toBeVisible();

    // Click Plain-English Breakdown toggle
    await page.click('button:has-text("Plain-English Breakdown")');
    await expect(page.locator('.plain-english-card')).toBeVisible();

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'v040_15_plain_english_breakdown.png'),
    });
  });
});
