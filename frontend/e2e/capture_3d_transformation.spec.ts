import { test, expect } from '@playwright/test';
import * as path from 'path';

const SCREENSHOT_DIR = path.resolve('screenshots');

test.describe('GhostFlow 3D Transformation Before & After Suite', () => {
  test('Capture all required after-transformation screenshots', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    // 1. Landing Page Root with 3D Architecture Topology
    await page.goto('/');
    await page.locator('.intro-splash').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
    const heroTitle = page.getByRole('heading', { name: /Understand Your Codebase/i });
    await expect(heroTitle).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(600);

    // Save after_01_landing_page.png
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'after_01_landing_page.png') });

    // Save after_3d_01_hero_topology.png
    const heroSection = page.locator('.landing-hero');
    await heroSection.screenshot({ path: path.join(SCREENSHOT_DIR, 'after_3d_01_hero_topology.png') });

    // Save after_3d_02_architecture_engine.png
    const archSection = page.locator('#architecture');
    await archSection.scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    await archSection.screenshot({ path: path.join(SCREENSHOT_DIR, 'after_3d_02_architecture_engine.png') });

    // 2. Workspace Overview (#workspace)
    await page.goto('/#workspace');
    await expect(page.locator('.breadcrumb')).toBeVisible();
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'after_02_workspace_overview.png') });

    // 3. Scanner View
    // Ensure form is visible
    const scanBtn = page.getByRole('button', { name: /Start local scan/i });
    if (await scanBtn.isVisible()) {
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'after_03_scanner.png') });
    } else {
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'after_03_scanner.png') });
    }

    // Trigger scan to populate findings if needed
    if (await scanBtn.isVisible()) {
      await scanBtn.click().catch(() => {});
      await page.waitForTimeout(1000);
    }

    // 4. Findings View
    const findingsList = page.locator('.findings, .card-list, .finding-card, .finding-item').first();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'after_04_findings.png') });

    // 5. Architecture View (Click "Root-cause graph" or viewMode=graph)
    const graphNav = page.getByRole('button', { name: /Root-cause graph/i });
    if (await graphNav.isVisible()) {
      await graphNav.click();
      await page.waitForTimeout(800);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'after_05_architecture.png') });
    }

    // 6. Repair Workflow View (Back to overview, select a finding with repair proposal)
    const overviewNav = page.getByRole('button', { name: /Overview/i });
    if (await overviewNav.isVisible()) {
      await overviewNav.click();
      await page.waitForTimeout(500);
      const findingItem = page.locator('.finding-card, .finding-item, button:has-text("API")').first();
      if (await findingItem.isVisible()) {
        await findingItem.click().catch(() => {});
        await page.waitForTimeout(400);
      }
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'after_06_repair_workflow.png') });
    }

    // 7. History View
    const historyNav = page.getByRole('button', { name: /Scan history/i });
    if (await historyNav.isVisible()) {
      await historyNav.click();
      await page.waitForTimeout(600);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'after_07_history.png') });
    }

    // 8. Mobile Landing Page
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.locator('.intro-splash').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
    await expect(heroTitle).toBeVisible();
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'after_3d_03_mobile_landing.png'), fullPage: true });
  });
});

