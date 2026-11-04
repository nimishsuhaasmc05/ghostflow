import { test, expect } from '@playwright/test';
import * as path from 'path';

const SCREENSHOT_DIR = path.resolve('screenshots');

test.describe('Landing Page Enhancement Screenshot Suite', () => {
  test('Capture all enhanced landing page sections on Desktop and Mobile', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');

    // Ensure intro splash animation has completely exited and detached
    await page.locator('.intro-splash').waitFor({ state: 'detached', timeout: 6000 }).catch(() => {});
    await expect(page.locator('.intro-splash')).toHaveCount(0);

    // Confirm hero headline and content are fully loaded and visible
    const heroHeadline = page.getByRole('heading', { name: /Understand Your Codebase/i });
    await expect(heroHeadline).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);

    // 1. Hero section
    const hero = page.locator('.landing-hero');
    await expect(hero).toBeVisible();
    await hero.screenshot({ path: path.join(SCREENSHOT_DIR, 'enhanced_01_hero.png') });

    // 2. Problem section
    const problem = page.locator('#problem');
    await expect(problem).toBeVisible();
    await problem.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await problem.screenshot({ path: path.join(SCREENSHOT_DIR, 'enhanced_02_problem.png') });

    // 3. Capabilities section
    const capabilities = page.locator('#features');
    await expect(capabilities).toBeVisible();
    await capabilities.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await capabilities.screenshot({ path: path.join(SCREENSHOT_DIR, 'enhanced_03_capabilities.png') });

    // 4. How It Works (5 stages)
    const workflow = page.locator('#workflow');
    await expect(workflow).toBeVisible();
    await workflow.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await workflow.screenshot({ path: path.join(SCREENSHOT_DIR, 'enhanced_04_how_it_works.png') });

    // 5. Product Walkthrough
    const walkthrough = page.locator('#walkthrough');
    await expect(walkthrough).toBeVisible();
    await walkthrough.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await walkthrough.screenshot({ path: path.join(SCREENSHOT_DIR, 'enhanced_05_walkthrough.png') });

    // 6. Architecture & 3D Security Orbit
    const architecture = page.locator('#architecture');
    await expect(architecture).toBeVisible();
    await architecture.scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    await architecture.screenshot({ path: path.join(SCREENSHOT_DIR, 'enhanced_06_architecture.png') });

    // 7. FAQ section
    const faq = page.locator('#faq');
    await expect(faq).toBeVisible();
    await faq.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await faq.screenshot({ path: path.join(SCREENSHOT_DIR, 'enhanced_07_faq.png') });

    // 8. Final CTA
    const finalCta = page.locator('.final-cta');
    await expect(finalCta).toBeVisible();
    await finalCta.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await finalCta.screenshot({ path: path.join(SCREENSHOT_DIR, 'enhanced_08_final_cta.png') });

    // 9. Mobile viewport
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.locator('.intro-splash').waitFor({ state: 'detached', timeout: 6000 }).catch(() => {});
    await expect(heroHeadline).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'enhanced_09_mobile_landing.png'), fullPage: true });
  });
});

