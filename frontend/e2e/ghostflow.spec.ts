import { test, expect } from '@playwright/test';

const mockScanReport = {
  project_path: './fixtures/demo-project',
  frontend_calls: 3,
  backend_routes: 2,
  scan_mode: 'static_and_openapi',
  scan_id: 'scan-demo-12345678',
  timestamp: '2026-10-27T10:00:00Z',
  openapi_info: {
    title: 'GhostFlow Demo API',
    version: '1.0.0',
    spec_version: '3.0.3',
    path: 'openapi.json',
    operations_count: 4,
  },
  findings: [
    {
      id: 'f-1',
      rule_id: 'API001',
      title: 'Missing Backend Route',
      severity: 'high',
      confidence: 1.0,
      category: 'Route Contract',
      message: "Frontend calls 'POST /api/v1/auth/login', but no backend route implements it.",
      recommendation: 'Implement route in backend/routers/auth.py or remove dead call.',
      evidence: [
        {
          role: 'frontend',
          file: 'frontend/src/api/auth.ts',
          line: 12,
          source: 'export const login = () => apiClient.post("/api/v1/auth/login");',
        },
      ],
      details: {
        method: 'POST',
        path: '/api/v1/auth/login',
      },
    },
    {
      id: 'f-2',
      rule_id: 'API005',
      title: 'Missing Required Request Field',
      severity: 'high',
      confidence: 1.0,
      category: 'Request Schema',
      message: "Backend model 'UserCreate' requires 'email', but frontend call does not provide it.",
      recommendation: "Add 'email' property to frontend payload.",
      evidence: [
        {
          role: 'frontend',
          file: 'frontend/src/api/users.ts',
          line: 25,
          source: 'apiClient.post("/api/users", { username: "alice" });',
        },
        {
          role: 'backend',
          file: 'backend/schemas.py',
          line: 8,
          source: 'class UserCreate(BaseModel): email: str',
        },
      ],
      details: {
        field: 'email',
        model: 'UserCreate',
      },
    },
  ],
  openapi_disagreements: [
    {
      id: 'oas-disagree-1',
      rule_id: 'OAS002',
      title: 'OpenAPI Operation Not Implemented in Backend',
      severity: 'high',
      confidence: 0.95,
      category: 'Missing Backend Implementation',
      message: "OpenAPI declares 'GET /api/v1/audit-logs', but no backend route implements it.",
      recommendation: 'Implement route in FastAPI or deprecate in OpenAPI spec.',
      uncertainty_note: 'OpenAPI specification may reflect future planned revisions.',
      evidence: [
        {
          role: 'specification',
          file: 'openapi.json',
          line: 45,
          source: 'paths: /api/v1/audit-logs:',
        },
      ],
      details: {
        method: 'GET',
        openapi_path: '/api/v1/audit-logs',
      },
    },
  ],
  graph: {
    nodes: [
      {
        id: 'node-fe-1',
        type: 'frontend_call',
        label: 'POST /api/v1/auth/login',
        sublabel: 'frontend/src/api/auth.ts:12',
        file: 'frontend/src/api/auth.ts',
        line: 12,
        role: 'frontend',
        severity: 'high',
        source: 'apiClient.post("/api/v1/auth/login")',
        metadata: { method: 'POST' },
        position: { x: 50, y: 50 },
      },
      {
        id: 'node-be-1',
        type: 'backend_route',
        label: 'POST /api/users',
        sublabel: 'backend/api/users.py:15',
        file: 'backend/api/users.py',
        line: 15,
        role: 'backend',
        severity: 'high',
        source: '@router.post("/api/users")',
        metadata: { method: 'POST', request_model: 'UserCreate' },
        position: { x: 250, y: 50 },
      },
    ],
    edges: [],
  },
};

const mockHistoryList = [
  {
    scan_id: 'scan-demo-12345678',
    timestamp: '2026-10-27T10:00:00Z',
    project_path: './fixtures/demo-project',
    frontend_calls: 3,
    backend_routes: 2,
    findings_count: 2,
    high_count: 2,
    medium_count: 0,
    low_count: 0,
    schema_version: 1,
  },
  {
    scan_id: 'scan-older-87654321',
    timestamp: '2026-10-26T08:30:00Z',
    project_path: './fixtures/demo-project',
    frontend_calls: 3,
    backend_routes: 1,
    findings_count: 4,
    high_count: 3,
    medium_count: 1,
    low_count: 0,
    schema_version: 1,
  },
];

const mockComparisonResult = {
  older_scan_id: 'scan-older-87654321',
  older_timestamp: '2026-10-26T08:30:00Z',
  older_project_path: './fixtures/demo-project',
  newer_scan_id: 'scan-demo-12345678',
  newer_timestamp: '2026-10-27T10:00:00Z',
  newer_project_path: './fixtures/demo-project',
  different_projects: false,
  older_findings_count: 4,
  newer_findings_count: 2,
  resolved_count: 2,
  still_existing_count: 2,
  new_count: 0,
  older_severity: { high: 3, medium: 1, low: 0 },
  newer_severity: { high: 2, medium: 0, low: 0 },
  resolved_findings: [
    {
      id: 'f-old-resolved',
      rule_id: 'API002',
      title: 'Resolved HTTP Method Mismatch',
      severity: 'medium',
      confidence: 1.0,
      message: 'Method mismatch was fixed',
      recommendation: 'None',
      evidence: [],
    },
  ],
  still_existing_findings: mockScanReport.findings,
  new_findings: [],
  identity_changes: [],
};

const mockPatchProposal = {
  finding_id: 'f-2',
  rule_id: 'API005',
  file: 'frontend/src/api/users.ts',
  start_line: 25,
  end_line: 25,
  original_code: 'apiClient.post("/api/users", { username: "alice" });',
  replacement_code: 'apiClient.post("/api/users", { username: "alice", email: "" });',
  explanation: "Added required 'email' property to frontend request payload to satisfy UserCreate model.",
  confidence: 1.0,
  can_autofix: true,
  validation_status: 'valid',
  content_hash: 'abcdef1234567890',
  diff: '--- a/frontend/src/api/users.ts\n+++ b/frontend/src/api/users.ts\n@@ -25,1 +25,1 @@\n-apiClient.post("/api/users", { username: "alice" });\n+apiClient.post("/api/users", { username: "alice", email: "" });',
};

const mockRepairExplanation = {
  finding_id: 'f-2',
  rule_id: 'API005',
  title: 'Missing Required Request Field',
  mismatch_summary: "Payload missing required field 'email'.",
  expected_behavior: "Backend expects 'email' field in UserCreate body.",
  actual_behavior: 'Frontend only provided username.',
  suggested_correction: "Supply email: '' in request object.",
  why_correction_works: 'Satisfies Pydantic UserCreate model requirement.',
  confidence: 1.0,
  can_autofix: true,
};

test.describe('GhostFlow End-to-End Browser Workflows', () => {
  test.beforeEach(async ({ page }) => {
    // Intercept all /api/ calls comprehensively via regex
    await page.route(/.*\/api\/.*/, async (route) => {
      const url = route.request().url();
      const method = route.request().method();

      if (url.includes('/api/history/compare')) {
        await route.fulfill({ status: 200, json: mockComparisonResult });
      } else if (url.includes('/api/history/scan-demo-12345678')) {
        await route.fulfill({
          status: 200,
          json: { ...mockHistoryList[0], report: mockScanReport },
        });
      } else if (url.includes('/api/history') && method === 'GET') {
        await route.fulfill({ status: 200, json: mockHistoryList });
      } else if (url.includes('/api/repair/explain')) {
        await route.fulfill({ status: 200, json: mockRepairExplanation });
      } else if (url.includes('/api/repair/propose')) {
        await route.fulfill({ status: 200, json: mockPatchProposal });
      } else if (url.includes('/api/scan')) {
        await route.fulfill({ status: 200, json: mockScanReport });
      } else {
        await route.fulfill({ status: 200, json: {} });
      }
    });
  });

  test('1. Dashboard loads cleanly without errors and renders initial hero state', async ({ page }) => {
    const pageErrors: Error[] = [];
    page.on('pageerror', (err) => pageErrors.push(err));

    // Verify entering via landing page button
    await page.goto('/');
    const openBtn = page.getByRole('button', { name: /Open workspace/i }).first();
    await expect(openBtn).toBeVisible();
    await openBtn.click();

    // Brand and eyebrow in workspace
    await expect(page.locator('.brand')).toContainText('ghostflow');
    await expect(page.locator('.eyebrow')).toContainText('EVIDENCE-BACKED REPAIR ASSISTANT');

    // Scan form inputs
    const projectInput = page.getByLabel('Project path');
    await expect(projectInput).toBeVisible();
    await expect(projectInput).toHaveValue('./fixtures/demo-project');

    // OpenAPI inputs
    const openapiInput = page.getByLabel('OpenAPI specification path');
    await expect(openapiInput).toBeVisible();
    const autoDetectCheck = page.getByLabel('Auto-detect specification');
    await expect(autoDetectCheck).toBeChecked();

    // Zero unhandled JavaScript errors
    expect(pageErrors).toEqual([]);
  });

  test('2. Starts a scan, displays results, and renders Scan Mode badge with title', async ({ page }) => {
    await page.goto('/#workspace');
    const scanBtn = page.getByRole('button', { name: /Run scan/i });
    await scanBtn.click();

    // Verify Scan Results header & Scan Mode Badge
    await expect(page.getByText('Scan results')).toBeVisible();
    const modeBadge = page.getByTestId('scan-mode-badge');
    await expect(modeBadge).toBeVisible();
    await expect(modeBadge).toContainText('Static + OpenAPI (GhostFlow Demo API)');

    // Verify metrics
    await expect(page.locator('.metric').filter({ hasText: 'FRONTEND CALLS' })).toContainText('3');
    await expect(page.locator('.metric').filter({ hasText: 'BACKEND ROUTES' })).toContainText('2');
    await expect(page.locator('.metric').filter({ hasText: 'HIGH DEFECTS' })).toContainText('2');
  });

  test('3. Separates Source Code Findings from OpenAPI Disagreements with group switcher', async ({ page }) => {
    await page.goto('/#workspace');
    await page.getByRole('button', { name: /Run scan/i }).click();

    // Both tabs should be present
    const sourceTab = page.getByRole('button', { name: /Source Code Findings/i });
    const openapiTab = page.getByRole('button', { name: /OpenAPI Disagreements/i });
    await expect(sourceTab).toBeVisible();
    await expect(openapiTab).toBeVisible();

    // In Source Code Findings: code findings are visible
    await expect(page.getByRole('button', { name: /Missing Backend Route/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Missing Required Request Field/i })).toBeVisible();

    // Switch to OpenAPI Disagreements tab
    await openapiTab.click();

    // Notice banner should be shown
    const notice = page.getByTestId('openapi-notice-banner');
    await expect(notice).toBeVisible();
    await expect(notice).toContainText('Secondary Specification Evidence');

    // OpenAPI disagreement item should be shown
    const oasItem = page.getByRole('button', { name: /OpenAPI Operation Not Implemented in Backend/i });
    await expect(oasItem).toBeVisible();

    // Detail panel displays disagreement details with uncertainty note
    const disagreementDetail = page.getByTestId('disagreement-detail');
    await expect(disagreementDetail).toBeVisible();
    await expect(disagreementDetail).toContainText('Specification Uncertainty:');
    await expect(disagreementDetail).toContainText('OpenAPI specification may reflect future planned revisions');
    await expect(disagreementDetail).toContainText('CONTRACT EVIDENCE');

    // Automated repair patch must NOT be available on specification disagreement
    await expect(page.getByText('Approve & apply patch')).not.toBeVisible();
  });

  test('4. Finding details and Safe Repair Assistant unified diff inspection', async ({ page }) => {
    await page.goto('/#workspace');
    await page.getByRole('button', { name: /Run scan/i }).click();

    // Select second finding (Missing Required Request Field)
    const finding2 = page.getByRole('button', { name: /Missing Required Request Field/i });
    await finding2.click();

    // Switch to Safe Repair Assistant tab
    const repairTab = page.getByRole('button', { name: /Safe Repair Assistant/i });
    await repairTab.click();

    // Unified diff preview should be rendered
    await expect(page.locator('.diff-container')).toBeVisible();
    await expect(page.locator('.diff-line.del')).toContainText('-apiClient.post("/api/users", { username: "alice" });');
    await expect(page.locator('.diff-line.add')).toContainText('+apiClient.post("/api/users", { username: "alice", email: "" });');

    // Safety guarantee notice
    await expect(page.locator('.safety-note')).toContainText('Code is never executed. Files are never modified automatically.');
    await expect(page.getByRole('button', { name: /Approve & apply patch/i })).toBeVisible();
  });

  test('5. Historical scan archive inspection and comparison view', async ({ page }) => {
    await page.goto('/#workspace');

    // Navigate to Scan History
    const historyNav = page.locator('button.nav').filter({ hasText: 'Scan history' });
    await historyNav.click();

    // History view should render scan entries
    await expect(page.getByText('Scan History & Archives')).toBeVisible();
    await expect(page.getByText('scan-demo-12345678')).toBeVisible();
    await expect(page.getByText('scan-older-87654321')).toBeVisible();

    // Execute comparison
    const compareBtn = page.getByRole('button', { name: 'Compare selected scans' });
    await expect(compareBtn).toBeVisible();
    await compareBtn.click();

    await expect(page.getByText('Historical Scan Comparison')).toBeVisible();
    await expect(page.locator('.comp-metric.resolved')).toContainText('2');
    await expect(page.locator('.comp-metric.existing')).toContainText('2');
    await expect(page.locator('.comp-metric.net')).toContainText('-2');
  });

  test('6. Displays understandable backend-error states when scan fails', async ({ page }) => {
    // Override route for this specific test to return error
    await page.route(/.*\/api\/scan.*/, async (route) => {
      await route.fulfill({
        status: 403,
        json: {
          detail: 'Project path is outside GHOSTFLOW_ALLOWED_ROOTS. Set that environment variable to a directory you trust.',
        },
      });
    });

    await page.goto('/#workspace');
    const scanBtn = page.getByRole('button', { name: /Run scan/i });
    await scanBtn.click();

    // Error banner should display understandable message
    const errorBanner = page.locator('.error');
    await expect(errorBanner).toBeVisible();
    await expect(errorBanner).toContainText('outside GHOSTFLOW_ALLOWED_ROOTS');
  });

  test('7. Responsive layouts at 1366x768, 1920x1080, 768x1024, and 390x844 without horizontal overflow', async ({ page }) => {
    const viewports = [
      { name: '1366x768 laptop', width: 1366, height: 768 },
      { name: '1920x1080 desktop', width: 1920, height: 1080 },
      { name: '768px tablet', width: 768, height: 1024 },
      { name: '390px mobile', width: 390, height: 844 },
    ];

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/#workspace');

      // Verify no horizontal overflow before scan
      const preScanHorizontalScroll = await page.evaluate(() => {
        return document.documentElement.scrollWidth > document.documentElement.clientWidth;
      });
      expect(preScanHorizontalScroll, `Horizontal overflow before scan at ${vp.name}`).toBe(false);

      // Verify essential buttons are clickable and visible
      const scanBtn = page.getByRole('button', { name: /Run scan/i });
      await expect(scanBtn).toBeVisible();

      // On tablet & mobile (<= 768px), sidebar should be cleanly hidden to maximize workspace width
      const sidebar = page.locator('.sidebar');
      if (vp.width <= 768) {
        await expect(sidebar).toBeHidden();
      } else {
        await expect(sidebar).toBeVisible();
      }

      // Run scan to inspect responsive results layout
      await scanBtn.click();
      await expect(page.getByText('Scan results')).toBeVisible();

      // Verify no horizontal overflow after scan
      const postScanHorizontalScroll = await page.evaluate(() => {
        return document.documentElement.scrollWidth > document.documentElement.clientWidth;
      });
      expect(postScanHorizontalScroll, `Horizontal overflow after scan at ${vp.name}`).toBe(false);
    }
  });

  test('8. 3D security graphic animates in normal mode and is disabled in reduced motion mode', async ({ page }) => {
    // Check normal mode
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/');

    const privacySection = page.locator('#privacy');
    await privacySection.scrollIntoViewIfNeeded();

    const normalAnim = await page.evaluate(() => {
      const getAnim = (sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const s = window.getComputedStyle(el);
        return { name: s.animationName, duration: s.animationDuration, pointerEvents: s.pointerEvents };
      };
      return {
        rings: getAnim('.rings-rotator'),
        platform: getAnim('.platform-float-bob'),
        glow: getAnim('.privacy-glow'),
        shield: getAnim('.chip-float-shield'),
        code: getAnim('.chip-float-code'),
        check: getAnim('.chip-float-check'),
        scenePointerEvents: window.getComputedStyle(document.querySelector('.privacy-3d-scene')).pointerEvents,
      };
    });

    expect(normalAnim.scenePointerEvents).toBe('none');
    expect(normalAnim.rings.name).toBe('orbitRingSpin');
    expect(normalAnim.rings.duration).toBe('38s');
    expect(normalAnim.platform.name).toBe('platformFloatBob');
    expect(normalAnim.platform.duration).toBe('5.4s');
    expect(normalAnim.glow.name).toBe('glowPulse');
    expect(normalAnim.glow.duration).toBe('6s');
    expect(normalAnim.shield.name).toBe('floatShieldBob');
    expect(normalAnim.shield.duration).toBe('4.8s');
    expect(normalAnim.code.name).toBe('floatCodeBob');
    expect(normalAnim.code.duration).toBe('5.7s');
    expect(normalAnim.check.name).toBe('floatCheckBob');
    expect(normalAnim.check.duration).toBe('5.1s');

    // Check reduced-motion mode disables decorative animations
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const reducedAnim = await page.evaluate(() => {
      const getAnim = (sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const s = window.getComputedStyle(el);
        return { name: s.animationName, duration: s.animationDuration };
      };
      return {
        rings: getAnim('.rings-rotator'),
        platform: getAnim('.platform-float-bob'),
        glow: getAnim('.privacy-glow'),
        shield: getAnim('.chip-float-shield'),
        code: getAnim('.chip-float-code'),
        check: getAnim('.chip-float-check'),
      };
    });

    expect(reducedAnim.rings.name).toBe('none');
    expect(reducedAnim.platform.name).toBe('none');
    expect(reducedAnim.glow.name).toBe('none');
    expect(reducedAnim.shield.name).toBe('none');
    expect(reducedAnim.code.name).toBe('none');
    expect(reducedAnim.check.name).toBe('none');
  });
});

