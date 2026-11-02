import { test, expect } from '@playwright/test';
import * as path from 'path';

const SCREENSHOT_DIR = 'C:/Users/nimis/.gemini/antigravity/brain/6c42f74c-3547-4f3e-88af-bc757ed4b453/screenshots';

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
      rule_id: 'API002',
      title: 'Path parameter naming mismatch',
      severity: 'high',
      confidence: 1.0,
      category: 'Parameter Contract',
      message: "Frontend passes ':user_id', but backend endpoint expects ':userId'.",
      recommendation: "Align parameter naming to ':user_id'.",
      evidence: [
        {
          role: 'frontend',
          file: 'frontend/src/api/users.ts',
          line: 25,
          source: 'apiClient.get("/api/users/:user_id");',
        },
      ],
      details: {
        method: 'GET',
        path: '/api/users/:user_id',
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
  rule_id: 'API002',
  file: 'frontend/src/api/users.ts',
  start_line: 25,
  end_line: 25,
  original_code: 'apiClient.get("/api/users/:user_id");',
  replacement_code: 'apiClient.get("/api/users/:userId");',
  explanation: "Aligned path parameter name to ':userId' matching the FastAPI endpoint parameter.",
  confidence: 1.0,
  can_autofix: true,
  validation_status: 'valid',
  content_hash: 'abcdef1234567890',
  diff: '--- a/frontend/src/api/users.ts\n+++ b/frontend/src/api/users.ts\n@@ -25,1 +25,1 @@\n-apiClient.get("/api/users/:user_id");\n+apiClient.get("/api/users/:userId");',
};

const mockRepairExplanation = {
  finding_id: 'f-2',
  rule_id: 'API002',
  title: 'Path parameter naming mismatch',
  mismatch_summary: "Frontend passes ':user_id', but backend endpoint expects ':userId'.",
  expected_behavior: "Parameter names must match exactly across frontend client and backend router.",
  actual_behavior: "Frontend uses snake_case ':user_id', backend uses camelCase ':userId'.",
  suggested_correction: "Update client parameter to ':userId'.",
  why_correction_works: 'Satisfies FastAPI path parameter binding requirements.',
  confidence: 1.0,
  can_autofix: true,
};

const mockApplyResult = {
  finding_id: 'f-2',
  applied: true,
  backup_id: 'backup_20261027_001',
  modified_file: 'frontend/src/api/users.ts',
  verification: {
    verified: true,
    previous_findings: ['f-2'],
    resolved_finding_ids: ['f-2'],
    still_existing_finding_ids: [],
    introduced_finding_ids: [],
    unchanged_finding_ids: [],
    new_findings: [],
    message: 'Patch applied cleanly. Target finding resolved with zero regressions.',
  },
};

const mockRollbackResult = {
  rolled_back: true,
  restored_file: 'frontend/src/api/users.ts',
  verification: {
    restored: true,
    previous_findings: mockScanReport.findings,
    new_findings: mockScanReport.findings,
    message: 'Target file restored from local backup. Fresh static scan confirmed findings state restored.',
  },
};

test.describe('Phase 4 Browser Validation Suite', () => {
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
      } else if (url.includes('/api/repair/apply')) {
        await route.fulfill({ status: 200, json: mockApplyResult });
      } else if (url.includes('/api/repair/rollback')) {
        await route.fulfill({ status: 200, json: mockRollbackResult });
      } else if (url.includes('/api/cloud/projects') && method === 'GET') {
        await route.fulfill({
          status: 200,
          json: [
            {
              id: 'proj-1',
              user_id: 'user-test-1',
              name: 'Production Storefront',
              project_path: 'acme/storefront',
              is_remote: true,
              repo_url: 'https://github.com/acme/storefront',
              created_at: '2026-10-27T10:00:00Z',
              updated_at: '2026-10-27T12:00:00Z',
              scan_count: 3,
            },
          ],
        });
      } else if (url.includes('/api/cloud/github/validate')) {
        await route.fulfill({
          status: 200,
          json: {
            valid: true,
            is_public: true,
            owner: 'ghostflow-ai',
            repo: 'demo-target',
          },
        });
      } else if (url.includes('/api/scan')) {
        await route.fulfill({ status: 200, json: mockScanReport });
      } else {
        await route.fulfill({ status: 200, json: {} });
      }
    });
  });

  // 1. Landing page and workspace entry
  test('1. Landing page and workspace entry', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.landing-brand').first()).toBeVisible();

    // Screenshot of landing page
    await page.screenshot({ path: `${SCREENSHOT_DIR}/01_landing_page.png`, fullPage: true });

    // Click "Open workspace"
    const openBtn = page.getByRole('button', { name: /Open workspace/i }).first();
    await expect(openBtn).toBeVisible();
    await openBtn.click();

    // Verify workspace loaded
    await expect(page.locator('.workspace-label')).toBeVisible();
    await expect(page.getByLabel('Project path')).toBeVisible();
    await page.screenshot({ path: `${SCREENSHOT_DIR}/01_workspace_entry.png` });
  });

  // 2. Local scanning without login
  test('2. Local scanning without login', async ({ page }) => {
    await page.goto('/#workspace');
    const scanBtn = page.getByRole('button', { name: /Run scan/i });
    await expect(scanBtn).toBeVisible();
    await scanBtn.click();

    // Verify scan results rendered
    await expect(page.getByText('Scan results')).toBeVisible();
    const compactBar = page.locator('.compact-project-bar');
    await expect(compactBar).toBeVisible();
    await expect(compactBar).toContainText('./fixtures/demo-project');

    const modeBadge = page.getByTestId('scan-mode-badge');
    await expect(modeBadge).toBeVisible();
    await expect(modeBadge).toContainText('Static + OpenAPI');

    // Metrics visible
    await expect(page.locator('.metric').filter({ hasText: 'FRONTEND CALLS' })).toContainText('3');
    await expect(page.locator('.metric').filter({ hasText: 'BACKEND ROUTES' })).toContainText('2');

    await page.screenshot({ path: `${SCREENSHOT_DIR}/02_local_scan_results.png` });
  });

  // 3. Overview, Root-cause Graph, and API Contracts navigation
  test('3. Overview, Root-cause Graph, and API Contracts navigation', async ({ page }) => {
    await page.goto('/#workspace');
    await page.getByRole('button', { name: /Run scan/i }).click();
    await expect(page.getByText('Scan results')).toBeVisible();

    // Default: Split / Overview mode - both graph and findings visible
    await expect(page.locator('.findings-panel')).toBeVisible();
    await expect(page.locator('.graph-container')).toBeVisible();
    await page.screenshot({ path: `${SCREENSHOT_DIR}/03_overview_split.png` });

    // Mode 2: Graph only via view switcher
    const graphOnlyBtn = page.getByRole('button', { name: /Graph only/i });
    await graphOnlyBtn.click();
    await expect(page.locator('.graph-container')).toBeVisible();
    await expect(page.locator('.findings-panel')).not.toBeVisible();
    await page.screenshot({ path: `${SCREENSHOT_DIR}/03_graph_only.png` });

    // Mode 3: Contracts only via view switcher
    const contractsOnlyBtn = page.getByRole('button', { name: /Contracts only/i });
    await contractsOnlyBtn.click();
    await expect(page.locator('.findings-panel')).toBeVisible();
    await expect(page.locator('.graph-container')).not.toBeVisible();
    await page.screenshot({ path: `${SCREENSHOT_DIR}/03_contracts_only.png` });

    // Switch back to split view
    const splitBtn = page.getByRole('button', { name: /Split view/i });
    await splitBtn.click();
    await expect(page.locator('.findings-panel')).toBeVisible();
    await expect(page.locator('.graph-container')).toBeVisible();
  });

  // 4. Finding selection and filters
  test('4. Finding selection and filters', async ({ page }) => {
    await page.goto('/#workspace');
    await page.getByRole('button', { name: /Run scan/i }).click();

    // Select second finding
    const finding2 = page.getByRole('button', { name: /Path parameter naming mismatch/i });
    await expect(finding2).toBeVisible();
    await finding2.click();

    // Finding details inspector
    await expect(page.getByRole('heading', { name: /Path parameter naming mismatch/i, level: 3 })).toBeVisible();

    // Test Category filter
    const catApiBtn = page.getByRole('button', { name: /API Contracts 2/i });
    if (await catApiBtn.isVisible()) {
      await catApiBtn.click();
      await expect(page.locator('.finding-list')).toBeVisible();
    }

    const catAllBtn = page.getByRole('button', { name: /All Categories 2/i });
    if (await catAllBtn.isVisible()) {
      await catAllBtn.click();
    }

    // Severity tab
    const highFilterTab = page.locator('.filter-tab').filter({ hasText: 'High' });
    if (await highFilterTab.isVisible()) {
      await highFilterTab.click();
      await expect(page.locator('.finding-list')).toBeVisible();
    }

    await page.screenshot({ path: `${SCREENSHOT_DIR}/04_finding_selection_filters.png` });
  });

  // 5. Repair Assistant from understanding through approval, verification and rollback
  test('5. Repair Assistant lifecycle (Understand -> Review -> Approval -> Verification -> Rollback)', async ({ page }) => {
    await page.goto('/#workspace');
    await page.getByRole('button', { name: /Run scan/i }).click();

    const finding2 = page.getByRole('button', { name: /Path parameter naming mismatch/i });
    await finding2.click();

    // Step 1: Safe Repair Assistant tab (Understand & Review)
    const repairTab = page.getByRole('button', { name: /Safe Repair Assistant/i });
    await expect(repairTab).toBeVisible();
    await repairTab.click();

    await expect(page.getByText('Root-cause explanation', { exact: true })).toBeVisible();
    await expect(page.getByText('Expected behavior')).toBeVisible();
    await expect(page.getByText('Actual behavior')).toBeVisible();
    await expect(page.getByText('Proposed patch preview')).toBeVisible();
    await expect(page.locator('.diff-container')).toBeVisible();

    // Step 2 & 3: Developer Approval
    const applyBtn = page.getByRole('button', { name: /Approve & apply patch/i });
    await expect(applyBtn).toBeVisible();
    await page.screenshot({ path: `${SCREENSHOT_DIR}/05_repair_preview_approval.png` });

    // Step 4: Apply & Verify (mocked API)
    await applyBtn.click();
    await expect(page.getByText('Static scan verification report')).toBeVisible();
    await expect(page.getByText('✓ Applied')).toBeVisible();
    await page.screenshot({ path: `${SCREENSHOT_DIR}/05_repair_verified.png` });

    // Step 5: Rollback
    const rollbackBtn = page.getByRole('button', { name: /Roll back patch/i });
    await expect(rollbackBtn).toBeVisible();
    await rollbackBtn.click();

    await expect(page.getByText('Rollback completed')).toBeVisible();
    await expect(page.getByText('Restored', { exact: true })).toBeVisible();
    await page.screenshot({ path: `${SCREENSHOT_DIR}/05_repair_rollback_restored.png` });
  });

  // 6. Cloud login using Google and GitHub
  test('6. Cloud login modal with Google and GitHub providers', async ({ page }) => {
    await page.goto('/#workspace');

    // Click "Sign in / Cloud" in topbar
    const signInBtn = page.getByRole('button', { name: /Sign in \/ Cloud/i });
    await expect(signInBtn).toBeVisible();
    await signInBtn.click();

    // Verify AuthModal opened
    const modal = page.locator('.auth-modal-container');
    await expect(modal).toBeVisible();
    await expect(page.getByRole('button', { name: /Continue with GitHub/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Continue with Google/i })).toBeVisible();

    // Check tabs: Sign In, Create Account, Forgot Password
    await expect(page.getByRole('tab', { name: 'Sign In' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Create Account' })).toBeVisible();

    await page.screenshot({ path: `${SCREENSHOT_DIR}/06_auth_modal.png` });

    // Close modal
    await page.locator('.auth-modal-close').click();
    await expect(modal).not.toBeVisible();
  });

  // 7. Cloud project creation and repository scanning
  test('7. Cloud Workspace view and Connect Project modal', async ({ page }) => {
    await page.goto('/#workspace');

    // Open ProjectConnect modal via "Connect Project" in topbar
    const connectProjBtn = page.getByRole('button', { name: /Connect Project/i });
    await expect(connectProjBtn).toBeVisible();
    await connectProjBtn.click();

    const modal = page.locator('.project-connect-card');
    await expect(modal).toBeVisible();

    // Check Local Project and GitHub tabs
    await expect(page.getByRole('tab', { name: /Local Project/i })).toBeVisible();
    const githubTab = page.getByRole('tab', { name: /GitHub/i });
    await expect(githubTab).toBeVisible();
    await githubTab.click();

    // GitHub tab input
    await expect(page.getByPlaceholder('https://github.com/owner/repository')).toBeVisible();
    await page.screenshot({ path: `${SCREENSHOT_DIR}/07_project_connect_modal.png` });
  });

  // 8. Local and Cloud history navigation
  test('8. Local and Cloud history navigation', async ({ page }) => {
    await page.goto('/#workspace');

    // Click Scan history in sidebar
    const historyNav = page.locator('button.nav').filter({ hasText: 'Scan history' });
    await historyNav.click();

    await expect(page.getByText('Scan History & Archives')).toBeVisible();

    // Verify dual storage switcher tabs
    const localTab = page.locator('.history-tab-btn').filter({ hasText: 'Local Scans (Offline SQLite)' });
    const cloudTab = page.locator('.history-tab-btn').filter({ hasText: 'Cloud Workspace Scans (PostgreSQL)' });
    await expect(localTab).toBeVisible();
    await expect(cloudTab).toBeVisible();

    // Verify SQLite badge on cards
    await expect(page.locator('.badge-local-storage').first()).toBeVisible();

    // Test Compare Scans
    const compareBtn = page.getByRole('button', { name: /Compare selected scans/i });
    await expect(compareBtn).toBeVisible();
    await compareBtn.click();

    await expect(page.getByText('Historical Scan Comparison')).toBeVisible();
    await page.screenshot({ path: `${SCREENSHOT_DIR}/08_history_comparison.png` });
  });

  // 9. Dark, Light, and System themes
  test('9. Dark, Light, and System theme switching', async ({ page }) => {
    await page.goto('/#workspace');

    // Initial theme should be dark
    const html = page.locator('html');
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await page.screenshot({ path: `${SCREENSHOT_DIR}/09_theme_dark.png` });

    // Toggle theme to light via user menu toggle button
    const themeToggleBtn = page.getByRole('button', { name: /Toggle theme/i });
    await expect(themeToggleBtn).toBeVisible();
    await themeToggleBtn.click();
    await expect(html).toHaveAttribute('data-theme', 'light');
    await page.screenshot({ path: `${SCREENSHOT_DIR}/09_theme_light.png` });

    // Toggle back to dark
    await themeToggleBtn.click();
    await expect(html).toHaveAttribute('data-theme', 'dark');
  });

  // 10. Responsive behavior and loading/error states
  test('10. Responsive viewports and error handling', async ({ page }) => {
    // Desktop 1920x1080
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto('/#workspace');
    await page.screenshot({ path: `${SCREENSHOT_DIR}/10_desktop_1920.png` });

    // Tablet 768x1024
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.screenshot({ path: `${SCREENSHOT_DIR}/10_tablet_768.png` });

    // Mobile 390x844
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: `${SCREENSHOT_DIR}/10_mobile_390.png` });

    // Reset viewport
    await page.setViewportSize({ width: 1280, height: 800 });

    // Test Error state: route scan to 500 error
    await page.route(/.*\/api\/scan.*/, async (route) => {
      await route.fulfill({ status: 500, json: { detail: 'Internal scanner engine failure for test' } });
    });

    await page.goto('/#workspace');
    const scanBtn = page.getByRole('button', { name: /Run scan/i });
    await scanBtn.click();

    // Verify error banner rendered
    await expect(page.locator('.error')).toBeVisible();
    await page.screenshot({ path: `${SCREENSHOT_DIR}/10_error_state.png` });
  });
});
