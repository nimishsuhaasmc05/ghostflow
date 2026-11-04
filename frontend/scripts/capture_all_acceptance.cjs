const { preview } = require('vite');
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const LOCAL_OUT = path.resolve(__dirname, '../screenshots/after');
const ARTIFACT_OUT = 'C:\\Users\\nimis\\.gemini\\antigravity\\brain\\6c42f74c-3547-4f3e-88af-bc757ed4b453\\screenshots\\after';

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
  console.log(`Saved: ${filename} (${fs.statSync(localPath).size} bytes)`);
}

async function run() {
  console.log('Starting Vite preview server...');
  const server = await preview({
    root: path.resolve(__dirname, '..'),
    preview: { port: 5188, host: '127.0.0.1' },
    logLevel: 'error'
  });
  console.log('Preview server running at http://127.0.0.1:5188');

  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
  });

  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();

    // 1. CAPTURE STARTUP STAGES
    console.log('--- 1. Capturing Startup Stages ---');
    await page.goto('http://127.0.0.1:5188/');
    // Stage 1: G logo arrival & contour drawing (at 450ms)
    await page.waitForTimeout(450);
    await saveScreenshot(page, '01_startup_stage1_3d_architecture.png');

    // Stage 2: GhostFlow wordmark sequential letter reveal (at 1400ms)
    await page.waitForTimeout(950);
    await saveScreenshot(page, '02_startup_stage2_g_logo.png');

    // Stage 3: Tagline reveal and progress underbar (at 2300ms)
    await page.waitForTimeout(900);
    await saveScreenshot(page, '03_startup_stage3_brand_text.png');

    // Wait for splash to complete and hero to reveal
    await page.waitForTimeout(1600);
    await page.locator('.intro-splash').waitFor({ state: 'detached', timeout: 6000 }).catch(() => {});
    await page.waitForTimeout(900);

    // 2. HERO DARK
    console.log('--- 2. Capturing Hero Dark ---');
    await saveScreenshot(page, '04_landing_hero_dark.png');

    // 3. SECTION 2: 3D PROBLEM SCENARIOS
    console.log('--- 3. Capturing Problem Scenarios ---');
    await page.locator('#problem').scrollIntoViewIfNeeded();
    await page.waitForTimeout(700);
    await saveScreenshot(page, '05_landing_problem_scenarios_3d.png');

    // 4. SECTION 3: 4 CORE CAPABILITY PILLARS
    console.log('--- 4. Capturing 4 Capability Pillars ---');
    await page.locator('#features').scrollIntoViewIfNeeded();
    await page.waitForTimeout(800);
    await saveScreenshot(page, '06_landing_capabilities_4pillars.png');

    // 5. SECTION 4: ZENBRIX STACKED TWO-CARD INTERACTION (5 STATES & ZERO GAP VERIFICATION)
    console.log('--- 5. Capturing Stacked Two-Cards 5 States ---');
    const section = page.locator('#stacked-flow');
    await section.waitFor({ state: 'attached' });

    // State A: Before reaching section (zero premature overlap, normal sequential flow)
    await page.evaluate(() => {
      const el = document.getElementById('stacked-flow');
      if (el) {
        const top = el.getBoundingClientRect().top + window.scrollY;
        window.scrollTo({ top: Math.max(0, top - 600), behavior: 'instant' });
      }
    });
    await page.waitForTimeout(500);
    await saveScreenshot(page, '07_two_cards_stateA_before_section.png');

    // State B: Card 1 reaches sticky position at top: 105px, Card 2 remains below
    await page.evaluate(() => {
      const el = document.getElementById('stacked-flow');
      if (el) {
        const top = el.getBoundingClientRect().top + window.scrollY;
        window.scrollTo({ top: top - 105, behavior: 'instant' });
      }
    });
    await page.waitForTimeout(500);
    await saveScreenshot(page, '08_two_cards_stateB_card1_sticky.png');

    // State C: Card 2 ascends and overlaps Card 1 midway
    await page.evaluate(() => {
      const el = document.getElementById('stacked-flow');
      if (el) {
        const top = el.getBoundingClientRect().top + window.scrollY;
        window.scrollTo({ top: top - 105 + 160, behavior: 'instant' });
      }
    });
    await page.waitForTimeout(500);
    await saveScreenshot(page, '09_two_cards_stateC_card2_overlap.png');

    // State D: Both cards fully stacked, Card 1 header partially visible behind Card 2
    await page.evaluate(() => {
      const el = document.getElementById('stacked-flow');
      if (el) {
        const top = el.getBoundingClientRect().top + window.scrollY;
        window.scrollTo({ top: top - 105 + 320, behavior: 'instant' });
      }
    });
    await page.waitForTimeout(500);
    await saveScreenshot(page, '10_two_cards_stateD_fully_stacked.png');

    // State E: Stacked cards move together into document flow into Walkthrough with zero gap!
    await page.evaluate(() => {
      const el = document.getElementById('stacked-flow');
      if (el) {
        const rect = el.getBoundingClientRect();
        const top = el.getBoundingClientRect().top + window.scrollY;
        window.scrollTo({ top: top + rect.height - 80, behavior: 'instant' });
      }
    });
    await page.waitForTimeout(500);
    await saveScreenshot(page, '11_two_cards_stateE_natural_release.png');

    // 6. SECTION 5: WALKTHROUGH SECTION (#walkthrough)
    console.log('--- 6. Capturing Walkthrough ---');
    await page.locator('#walkthrough').scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    await saveScreenshot(page, '12_landing_interactive_walkthrough.png');

    // 7. SECTION 6: ARCHITECTURE 3D SECTION (#architecture)
    console.log('--- 7. Capturing Architecture 3D ---');
    await page.locator('#architecture').scrollIntoViewIfNeeded();
    await page.waitForTimeout(700);
    await saveScreenshot(page, '13_landing_architecture_3d_engine.png');

    // 8. SECTION 7: SECURITY 3D SHIELD SECTION (#privacy)
    console.log('--- 8. Capturing Security 3D Shield ---');
    await page.locator('#privacy').scrollIntoViewIfNeeded();
    await page.waitForTimeout(700);
    await saveScreenshot(page, '14_landing_security_3d_shield.png');

    // 9. SECTION 8 & 9: FAQ AND FINAL CTA (#faq)
    console.log('--- 9. Capturing FAQ & CTA ---');
    await page.locator('#faq').scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    await saveScreenshot(page, '15_landing_faq_and_cta.png');

    // 10. RESPONSIVE VIEWPORTS
    console.log('--- 10. Capturing Responsive Viewports ---');
    // Tablet (768x1024)
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(600);
    await saveScreenshot(page, '16_landing_tablet_768.png');

    // Mobile (390x844)
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(600);
    await saveScreenshot(page, '17_landing_mobile_390.png');

    // Reset to Desktop 1440
    await page.setViewportSize({ width: 1440, height: 900 });

    // 11. LIGHT MODE LANDING HERO & SECTIONS
    console.log('--- 11. Capturing Landing Light Mode ---');
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'light');
      localStorage.setItem('ghostflow_theme', 'light');
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(600);
    await saveScreenshot(page, '18_landing_hero_light.png');

    await page.locator('#features').scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    await saveScreenshot(page, '19_landing_capabilities_light.png');

    // Architecture 3D Canvas in Light Mode
    await page.locator('#architecture').scrollIntoViewIfNeeded();
    await page.waitForTimeout(700);
    await saveScreenshot(page, '25_landing_architecture_3d_light.png');

    // Security 3D Shield in Light Mode
    await page.locator('#privacy').scrollIntoViewIfNeeded();
    await page.waitForTimeout(700);
    await saveScreenshot(page, '26_landing_security_3d_light.png');

    // Two Cards in Light Mode
    await page.locator('#stacked-flow').scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    await saveScreenshot(page, '27_landing_two_cards_light.png');

    // Test Re-Animation on Scroll Up: Scroll back to the top and verify hero/problem animate again!
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.waitForTimeout(700);
    await saveScreenshot(page, '28_landing_reanimated_on_scroll_up.png');

    // 12. WORKSPACE VIEWS
    console.log('--- 12. Capturing Workspace Views ---');
    // Workspace Dark
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'dark');
      localStorage.setItem('ghostflow_theme', 'dark');
    });
    await page.goto('http://127.0.0.1:5188/#workspace');
    await page.waitForTimeout(1000);
    await saveScreenshot(page, '20_workspace_overview_dark.png');

    // Workspace Light
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'light');
      localStorage.setItem('ghostflow_theme', 'light');
    });
    await page.waitForTimeout(600);
    await saveScreenshot(page, '21_workspace_overview_light.png');

    // Workspace Root-cause graph View (Dark & Light)
    const graphNavBtn = page.locator('button.nav').filter({ hasText: 'Root-cause graph' }).first();
    if (await graphNavBtn.isVisible().catch(() => false)) {
      await graphNavBtn.click();
      await page.waitForTimeout(800);
      await saveScreenshot(page, '23_workspace_architecture_graph_light.png');

      await page.evaluate(() => {
        document.documentElement.setAttribute('data-theme', 'dark');
        localStorage.setItem('ghostflow_theme', 'dark');
      });
      await page.waitForTimeout(800);
      await saveScreenshot(page, '22_workspace_architecture_graph_dark.png');
    }

    // Workspace Auth Modal Light
    await page.evaluate(() => {
      document.documentElement.setAttribute('data-theme', 'light');
      localStorage.setItem('ghostflow_theme', 'light');
    });
    await page.waitForTimeout(300);
    const authBtn = page.locator('.btn-auth-action, button:has-text("Sign In"), button:has-text("Cloud")').first();
    if (await authBtn.isVisible().catch(() => false)) {
      await authBtn.click();
      await page.waitForTimeout(500);
      await saveScreenshot(page, '24_workspace_auth_modal_light.png');
    }

    console.log('All acceptance screenshots captured successfully!');
  } finally {
    await browser.close();
    server.httpServer.close();
  }
}

run().catch((err) => {
  console.error('Error running capture script:', err);
  process.exit(1);
});
