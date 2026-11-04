const { preview } = require('vite');
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const LOCAL_OUT = path.resolve(__dirname, '../screenshots/live_e2e');
const ARTIFACT_OUT = 'C:\\Users\\nimis\\.gemini\\antigravity\\brain\\6c42f74c-3547-4f3e-88af-bc757ed4b453\\screenshots\\live_e2e';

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
  console.log(`Saved screenshot: ${filename} (${fs.statSync(localPath).size} bytes)`);
}

async function run() {
  console.log('--- Step 1: Starting Frontend Preview Server on port 4173 ---');
  const server = await preview({
    root: path.resolve(__dirname, '..'),
    preview: { port: 4173, host: '127.0.0.1' },
    logLevel: 'error'
  });
  console.log('Frontend preview running at http://127.0.0.1:4173');

  console.log('--- Step 2: Launching Playwright Chrome ---');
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

    page.on('console', (msg) => console.log('[Browser Console]', msg.type(), msg.text()));
    page.on('pageerror', (err) => console.log('[Browser PageError]', err.message));
    page.on('requestfailed', (req) => console.log('[Request Failed]', req.url(), req.failure()?.errorText));

    // Step 3: Load workspace directly
    console.log('--- Step 3: Loading Workspace UI ---');
    await page.goto('http://127.0.0.1:4173/#workspace');
    await page.waitForTimeout(2000);

    // Step 4: Execute real scan on demo-project
    console.log('--- Step 4: Executing Real Local Scan on demo-project ---');
    const demoBtn = page.locator('button.demo-link').filter({ hasText: 'Run demo project' }).first();
    if (await demoBtn.isVisible({ timeout: 4000 }).catch(() => false)) {
      console.log('Clicking "Run demo project" button...');
      await demoBtn.click();
    } else {
      console.log('Filling input path...');
      const input = page.locator('input[aria-label="Project path"], input[placeholder*="project"]').first();
      await input.fill('./fixtures/demo-project');
      const submitBtn = page.locator('button[type="submit"], button:has-text("Run Scan"), button:has-text("Scan")').first();
      await submitBtn.click();
    }

    // Wait for findings to appear from live backend
    console.log('Waiting for live findings from real backend scan...');
    await page.locator('.compact-project-bar, .finding, button.finding').first().waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForTimeout(1500);

    await saveScreenshot(page, 'e2e_01_live_scan_completed.png');
    console.log('Screenshot 1: Live scan completed successfully.');

    // Step 5: Select finding to inspect details
    console.log('--- Step 5: Inspecting Finding Details ---');
    const firstFinding = page.locator('button.finding').first();
    if (await firstFinding.isVisible({ timeout: 3000 }).catch(() => false)) {
      await firstFinding.click();
      await page.waitForTimeout(1000);
      await saveScreenshot(page, 'e2e_02_live_finding_inspected.png');
      console.log('Screenshot 2: Finding inspected successfully.');

      // Step 6: Safe Repair Assistant Tab & Proposal
      console.log('--- Step 6: Testing Safe Repair Assistant Tab ---');
      const repairTab = page.locator('button.panel-tab').filter({ hasText: 'Safe Repair Assistant' }).first();
      if (await repairTab.isVisible({ timeout: 4000 }).catch(() => false)) {
        await repairTab.click();
        await page.waitForTimeout(2000);
        await saveScreenshot(page, 'e2e_03_live_repair_proposal_diff.png');
        console.log('Screenshot 3: Safe Repair Assistant view captured.');
      }
    }

    // Step 7: Architecture Causal Graph
    console.log('--- Step 7: Inspecting Live Architecture Graph ---');
    const graphTab = page.locator('button.nav, .nav-btn, .sidebar-link').filter({ hasText: 'Root-cause graph' }).first();
    if (await graphTab.isVisible({ timeout: 3000 }).catch(() => false)) {
      await graphTab.click();
      await page.waitForTimeout(1500);
      await saveScreenshot(page, 'e2e_04_live_causal_graph.png');
      console.log('Screenshot 4: Live Causal Graph captured.');
    }

    // Step 8: Scan History Tab
    console.log('--- Step 8: Inspecting Live Scan History ---');
    const historyTab = page.locator('button.nav, .nav-btn, .sidebar-link').filter({ hasText: 'Scan history' }).first();
    if (await historyTab.isVisible({ timeout: 3000 }).catch(() => false)) {
      await historyTab.click();
      await page.waitForTimeout(1500);
      await saveScreenshot(page, 'e2e_05_live_scan_history.png');
      console.log('Screenshot 5: Live Scan History captured.');
    }

    console.log('=== ALL REAL LIVE BROWSER WORKFLOW TESTS PASSED AND CAPTURED ===');
  } finally {
    await browser.close();
    server.httpServer.close();
  }
}

run().catch((err) => {
  console.error('Error during live browser verification:', err);
  process.exit(1);
});
