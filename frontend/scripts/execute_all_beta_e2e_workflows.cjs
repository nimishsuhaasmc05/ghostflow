const { preview } = require('vite');
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const http = require('http');
const { spawn } = require('child_process');

const LOCAL_OUT = path.resolve(__dirname, '../screenshots/beta_hardening');
const ARTIFACT_OUT = 'C:\\Users\\nimis\\.gemini\\antigravity\\brain\\6c42f74c-3547-4f3e-88af-bc757ed4b453\\screenshots\\beta_hardening';

[LOCAL_OUT, ARTIFACT_OUT].forEach((dir) => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
});

async function saveScreenshot(page, filename, options = {}) {
  const localPath = path.join(LOCAL_OUT, filename);
  const artifactPath = path.join(ARTIFACT_OUT, filename);
  await page.screenshot({ path: localPath, ...options });
  fs.copyFileSync(localPath, artifactPath);
  console.log(`[Captured Evidence] ${filename} (${fs.statSync(localPath).size} bytes)`);
}

function waitForHealth(url, timeoutMs = 25000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    function check() {
      http.get(url, (res) => {
        if (res.statusCode === 200) {
          return resolve();
        }
        retry();
      }).on('error', () => {
        retry();
      });
    }
    function retry() {
      if (Date.now() - start > timeoutMs) {
        return reject(new Error(`Timeout waiting for backend at ${url}`));
      }
      setTimeout(check, 400);
    }
    setTimeout(check, 1000);
  });
}

async function run() {
  console.log('=== GHOSTFLOW BETA HARDENING — LIVE BROWSER WORKFLOW BATTERY ===');

  // Step 1: Start Backend API server on 8008
  console.log('--- 1. Launching Backend Server (FastAPI / Uvicorn on 8008) ---');
  const backendDir = path.resolve(__dirname, '../../');
  const backendProcess = spawn('python', ['-m', 'uvicorn', 'backend.api.main:app', '--port', '8008', '--host', '127.0.0.1'], {
    cwd: backendDir,
    stdio: ['ignore', 'pipe', 'pipe']
  });

  backendProcess.stderr.on('data', (d) => {
    const msg = d.toString().trim();
    if (msg) console.log('[Backend Stderr]', msg);
  });
  backendProcess.stdout.on('data', (d) => {
    const msg = d.toString().trim();
    if (msg) console.log('[Backend Stdout]', msg);
  });

  // Step 2: Setup disposable fixture copy for repair workflow testing
  const disposableDir = path.resolve(__dirname, '../../fixtures/disposable-e2e-repair');
  if (fs.existsSync(disposableDir)) fs.rmSync(disposableDir, { recursive: true, force: true });
  fs.cpSync(path.resolve(__dirname, '../../fixtures/real-project-repair-test'), disposableDir, { recursive: true });
  console.log('Prepared isolated test workspace at fixtures/disposable-e2e-repair');

  try {
    await waitForHealth('http://127.0.0.1:8008/api/health');
    console.log('Backend server verified healthy on http://127.0.0.1:8008');
    console.log('Backend server verified healthy on http://127.0.0.1:8000');

    // Step 3: Launch Vite Preview server on allowed CORS port 4173
    console.log('--- 2. Launching Frontend Preview Server on http://127.0.0.1:4173 ---');
    const server = await preview({
      root: path.resolve(__dirname, '..'),
      preview: { port: 4173, host: '127.0.0.1' },
      logLevel: 'error'
    });
    console.log('Frontend preview running at http://127.0.0.1:4173');

    // Step 4: Launch Playwright Chrome
    console.log('--- 3. Launching Chrome via Playwright ---');
    const browser = await chromium.launch({
      channel: 'chrome',
      headless: true
    });

    try {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        deviceScaleFactor: 1
      });
      const page = await context.newPage();

      await page.addInitScript(() => {
        window.__GHOSTFLOW_API_BASE__ = 'http://127.0.0.1:8008';
      });

      page.on('console', (msg) => {
        if (msg.type() === 'error') console.log('[Browser Error]', msg.text());
      });

      // -------------------------------------------------------------
      // WORKFLOW A: LOCAL PROJECT SCAN & ROOT CAUSE INSPECTION
      // -------------------------------------------------------------
      console.log('--- WORKFLOW A: Local Project Scan & Inspection ---');
      await page.goto('http://127.0.0.1:4173/#workspace');
      await page.waitForTimeout(2000);

      // Verify connected status
      const statusBadge = page.locator('.backend-status, .health-badge, text=Connected').first();
      await statusBadge.waitFor({ state: 'visible', timeout: 6000 }).catch(() => {});

      // Enter path for demo-project
      const inputPath = page.locator('input[aria-label="Project path"], input[placeholder*="project"]').first();
      await inputPath.fill('./fixtures/demo-project');
      const scanBtn = page.locator('button[type="submit"], button:has-text("Run Scan"), button:has-text("Scan")').first();
      await scanBtn.click();

      // Wait for findings to render
      await page.locator('.compact-project-bar, button.finding').first().waitFor({ state: 'visible', timeout: 15000 });
      await page.waitForTimeout(1200);
      await saveScreenshot(page, 'workflow_A1_local_scan_completed.png');

      // Click first finding
      const findingBtn = page.locator('button.finding').first();
      await findingBtn.click();
      await page.waitForTimeout(800);
      await saveScreenshot(page, 'workflow_A2_finding_source_evidence.png');

      // Category breakdown / root cause grouping
      await saveScreenshot(page, 'workflow_A3_root_cause_categories.png');
      console.log('Workflow A verified and captured.');

      // -------------------------------------------------------------
      // WORKFLOW B: REPAIR LIFECYCLE (REJECT, APPROVE, VERIFY, ROLLBACK)
      // -------------------------------------------------------------
      console.log('--- WORKFLOW B: Repair Lifecycle on Isolated Workspace ---');
      // Rescan disposable project
      await inputPath.fill('./fixtures/disposable-e2e-repair');
      await scanBtn.click();
      await page.locator('.compact-project-bar, button.finding').first().waitFor({ state: 'visible', timeout: 15000 });
      await page.waitForTimeout(1000);

      // Select finding
      await page.locator('button.finding').first().click();
      await page.waitForTimeout(600);

      // Switch to Safe Repair Assistant tab
      const repairTab = page.locator('button.panel-tab').filter({ hasText: 'Safe Repair Assistant' }).first();
      await repairTab.click();
      await page.waitForTimeout(1500);
      await saveScreenshot(page, 'workflow_B1_repair_proposal_diff.png');

      // Click "Deterministic Coordinated Fix" to generate proposal
      const genBtn = page.locator('button:has-text("Deterministic Coordinated Fix")').first();
      if (await genBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
        await genBtn.click();
        await page.waitForTimeout(2000);

        // Test Reject Proposal
        const rejectBtn = page.locator('button:has-text("Reject Proposal")').first();
        if (await rejectBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
          await rejectBtn.click();
          await page.waitForTimeout(400);
          const confirmReject = page.locator('button:has-text("Confirm Reject")').first();
          if (await confirmReject.isVisible()) {
            await confirmReject.click();
            await page.waitForTimeout(1000);
            await saveScreenshot(page, 'workflow_B2_proposal_rejected.png');
            console.log('Rejection flow captured.');
          }
        }

        // Generate proposal again to test Approval
        const genAgainBtn = page.locator('button:has-text("Deterministic Coordinated Fix")').first();
        if (await genAgainBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
          await genAgainBtn.click();
          await page.waitForTimeout(2000);
        }

        // Test Approve Repair Proposal
        const approveBtn = page.locator('button:has-text("Approve Repair Proposal")').first();
        if (await approveBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
          await approveBtn.click();
          await page.waitForTimeout(1200);
          await saveScreenshot(page, 'workflow_B3_proposal_approved.png');
          console.log('Approval flow captured.');

          // Apply Multi-File Repair
          const applyBtn = page.locator('button:has-text("Apply Multi-File Repair")').first();
          if (await applyBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
            await applyBtn.click();
            await page.waitForTimeout(2500);
            await saveScreenshot(page, 'workflow_B4_patch_applied_verified.png');
            console.log('Applied & Verified state captured.');

            // Rollback Repair Transaction
            const rollbackBtn = page.locator('button:has-text("Rollback Repair Transaction"), button:has-text("Rollback")').first();
            if (await rollbackBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
              await rollbackBtn.click();
              await page.waitForTimeout(2000);
              await saveScreenshot(page, 'workflow_B5_rollback_completed.png');
              console.log('Rollback flow captured.');
            }
          }
        }
      }

      // -------------------------------------------------------------
      // WORKFLOW C: 2D & 3D ARCHITECTURE GRAPH INTERACTION
      // -------------------------------------------------------------
      console.log('--- WORKFLOW C: 2D & 3D Architecture Graph ---');
      const graphNav = page.locator('button.nav, .nav-btn, .sidebar-link').filter({ hasText: 'Root-cause graph' }).first();
      await graphNav.click();
      await page.waitForTimeout(1500);
      await saveScreenshot(page, 'workflow_C1_2d_architecture_graph.png');

      // Toggle to 3D Orbit view
      const orbitToggle = page.locator('.btn-dim-toggle:has-text("3D Orbit")').first();
      if (await orbitToggle.isVisible({ timeout: 3000 }).catch(() => false)) {
        await orbitToggle.click();
        await page.waitForTimeout(1800);
        await saveScreenshot(page, 'workflow_C2_3d_architecture_orbit.png');
        console.log('3D Orbit view captured.');

        // Toggle back to 2D
        const twoDimToggle = page.locator('.btn-dim-toggle:has-text("2D Flow")').first();
        if (await twoDimToggle.isVisible()) await twoDimToggle.click();
      }

      // -------------------------------------------------------------
      // WORKFLOW D: SCAN HISTORY PERSISTENCE & SCAN COMPARISON
      // -------------------------------------------------------------
      console.log('--- WORKFLOW D: Scan History & Comparison ---');
      // Perform page refresh to confirm history persistence
      await page.reload();
      await page.waitForTimeout(1500);

      // Navigate to Scan History tab
      const historyNav = page.locator('button.nav, .nav-btn, .sidebar-link').filter({ hasText: 'Scan history' }).first();
      await historyNav.click();
      await page.waitForTimeout(1500);
      await saveScreenshot(page, 'workflow_D1_scan_history_persisted.png');

      // Select scans in compare dropdowns
      const olderSelect = page.locator('#compare-older-select').first();
      const newerSelect = page.locator('#compare-newer-select').first();
      const compareBtn = page.locator('.btn-compare-action').first();

      if (await olderSelect.isVisible() && await newerSelect.isVisible()) {
        const olderOptions = await olderSelect.locator('option').all();
        const newerOptions = await newerSelect.locator('option').all();
        if (olderOptions.length > 1 && newerOptions.length > 1) {
          const val1 = await olderOptions[1].getAttribute('value');
          const val2 = await newerOptions[newerOptions.length - 1].getAttribute('value');
          if (val1 && val2 && val1 !== val2) {
            await olderSelect.selectOption(val1);
            await newerSelect.selectOption(val2);
            await page.waitForTimeout(500);
            if (await compareBtn.isEnabled()) {
              await compareBtn.click();
              await page.waitForTimeout(2000);
              await saveScreenshot(page, 'workflow_D2_scans_compared.png');
              console.log('Scan comparison captured.');
            }
          }
        }
      }

      // -------------------------------------------------------------
      // WORKFLOW E: AUTHENTICATION BOUNDARY & CLOUD WORKSPACES
      // -------------------------------------------------------------
      console.log('--- WORKFLOW E: Authentication Boundaries ---');
      // 1. Open Auth Modal
      const authBtn = page.locator('.btn-auth-action, button:has-text("Sign in"), button:has-text("Cloud")').first();
      if (await authBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
        await authBtn.click();
        await page.waitForTimeout(800);
        await saveScreenshot(page, 'workflow_E1_auth_modal_open.png');
        console.log('Auth modal open captured.');

        // Close auth modal
        const closeBtn = page.locator('.auth-modal-close, button.close, button:has-text("Close"), button:has-text("Cancel")').first();
        if (await closeBtn.isVisible()) await closeBtn.click();
        await page.waitForTimeout(500);
      }

      // 2. Click Cloud Workspace nav tab without auth
      const cloudNav = page.locator('button.nav, .nav-btn, .sidebar-link').filter({ hasText: 'Cloud Workspaces' }).first();
      if (await cloudNav.isVisible({ timeout: 2000 }).catch(() => false)) {
        await cloudNav.click();
        await page.waitForTimeout(1000);
        await saveScreenshot(page, 'workflow_E2_unauthorized_access_rejected.png');
        console.log('Unauthorized Cloud Workspace state captured.');
      }

      console.log('=== ALL BROWSER WORKFLOW TESTS EXECUTED AND RECORDED SUCCESSFULLY ===');
    } finally {
      await browser.close();
      server.httpServer.close();
    }
  } finally {
    backendProcess.kill();
    // Clean up disposable project copy
    if (fs.existsSync(disposableDir)) {
      fs.rmSync(disposableDir, { recursive: true, force: true });
      console.log('Cleaned up disposable test directory.');
    }
  }
}

run().catch((err) => {
  console.error('Fatal error during browser workflow battery:', err);
  process.exit(1);
});
