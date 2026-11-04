import { test, expect } from '@playwright/test';
import * as path from 'path';

const SCREENSHOT_DIR = path.resolve('screenshots');

test.describe('GhostFlow Runtime Delivery & Routing Verification', () => {
  test('1. Root URL "/" loads the updated landing page', async ({ page }) => {
    await page.goto('/');

    // Intro splash must exit cleanly
    await page.locator('.intro-splash').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
    await expect(page.locator('.intro-splash')).toHaveCount(0);

    // Verify headline and key elements of the landing page
    const heroTitle = page.getByRole('heading', { name: /Understand Your Codebase/i });
    await expect(heroTitle).toBeVisible();

    const openWorkspaceBtn = page.getByRole('button', { name: /Open workspace/i }).first();
    await expect(openWorkspaceBtn).toBeVisible();

    // Verify workspace is NOT visible on root
    await expect(page.locator('.main')).toHaveCount(0);

    // Capture proof screenshot
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'runtime_01_landing_root.png') });
  });

  test('2. Direct URL "/#workspace" loads the active workspace directly', async ({ page }) => {
    await page.goto('/#workspace');

    // Verify workspace UI is rendered
    const workspaceBreadcrumb = page.locator('.breadcrumb');
    await expect(workspaceBreadcrumb).toBeVisible();
    await expect(workspaceBreadcrumb).toContainText('Workspace');

    // Verify theme selector was removed from workspace topbar
    await expect(page.locator('.btn-theme-trigger')).toHaveCount(0);

    // Capture proof screenshot
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'runtime_02_workspace_direct.png') });
  });

  test('3. CTA navigation, Back button, and Browser Back/Forward history', async ({ page }) => {
    // Start at root
    await page.goto('/');
    await page.locator('.intro-splash').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});

    // Click "Open workspace" CTA
    const openWorkspaceBtn = page.getByRole('button', { name: /Open workspace/i }).first();
    await openWorkspaceBtn.click();

    // Verify workspace opened and URL updated
    await expect(page).toHaveURL(/#workspace/);
    await expect(page.locator('.breadcrumb')).toBeVisible();

    // Test Browser Back
    await page.goBack();
    await expect(page.getByRole('heading', { name: /Understand Your Codebase/i })).toBeVisible();
    await expect(page.locator('.main')).toHaveCount(0);

    // Test Browser Forward
    await page.goForward();
    await expect(page).toHaveURL(/#workspace/);
    await expect(page.locator('.breadcrumb')).toBeVisible();

    // Click Brand "GhostFlow" logo/button to go back home
    const brandBtn = page.getByRole('button', { name: /Back to GhostFlow home/i });
    await expect(brandBtn).toBeVisible();
    await brandBtn.click();

    // Verify returned to landing page and workspace is removed
    await expect(page.getByRole('heading', { name: /Understand Your Codebase/i })).toBeVisible();
    await expect(page.locator('.main')).toHaveCount(0);
  });
});

