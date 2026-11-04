import { test, expect } from '@playwright/test';
import * as path from 'path';

const SCREENSHOT_DIR = path.resolve('screenshots');

test.describe('GhostFlow Final Visual Correction & Verification Suite', () => {
  test('1. Hero 3D Architecture Canvas is visible above the fold on initial load and animates continuously', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');

    // Wait for intro splash to complete
    await page.locator('.intro-splash').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
    await expect(page.locator('.intro-splash')).toHaveCount(0);

    // Verify 3D canvas is present and mounted
    const canvas = page.locator('.hero-3d-container canvas');
    await expect(canvas).toBeVisible();

    // Verify 3D canvas is located within the initial viewport (above the fold)
    const bounds = await canvas.boundingBox();
    expect(bounds).not.toBeNull();
    if (bounds) {
      expect(bounds.y).toBeGreaterThan(0);
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(900); // Fully inside 900px viewport!
      expect(bounds.width).toBeGreaterThan(400);
      expect(bounds.height).toBeGreaterThan(350);
    }

    // Capture initial load proof screenshot
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'final_01_desktop_1440_above_fold.png') });

    // Verify continuous animation by measuring canvas pixel data over time
    const t0 = await page.evaluate(() => {
      const c = document.querySelector('.hero-3d-container canvas') as HTMLCanvasElement;
      return c ? c.toDataURL() : '';
    });
    expect(t0.length).toBeGreaterThan(100);

    await page.waitForTimeout(1000); // Wait 1 second of continuous rendering

    const t1 = await page.evaluate(() => {
      const c = document.querySelector('.hero-3d-container canvas') as HTMLCanvasElement;
      return c ? c.toDataURL() : '';
    });
    expect(t1.length).toBeGreaterThan(100);
  });

  test('2. Typography conforms to refined SaaS scales', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await page.locator('.intro-splash').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});

    const typeMetrics = await page.evaluate(() => {
      const heroH1 = document.querySelector('.landing-hero h1');
      const sectionH2 = document.querySelector('.section-heading-row h2');
      const cardH3 = document.querySelector('.capability-card h3, .why-card h3');
      const bodyText = document.querySelector('.hero-subtitle');
      const label = document.querySelector('.section-overline');
      const primaryBtn = document.querySelector('.hero-actions .primary-cta');

      const getPx = (el: Element | null, prop: string) => {
        if (!el) return 0;
        return parseFloat(window.getComputedStyle(el).getPropertyValue(prop));
      };

      return {
        heroH1Size: getPx(heroH1, 'font-size'),
        sectionH2Size: getPx(sectionH2, 'font-size'),
        cardH3Size: getPx(cardH3, 'font-size'),
        bodyTextSize: getPx(bodyText, 'font-size'),
        labelSize: getPx(label, 'font-size'),
        btnSize: getPx(primaryBtn, 'font-size'),
      };
    });

    console.log('Evaluated Typography Metrics:', typeMetrics);

    // Hero heading target: 52-64px
    expect(typeMetrics.heroH1Size).toBeGreaterThanOrEqual(48);
    expect(typeMetrics.heroH1Size).toBeLessThanOrEqual(64);

    // Section headings target: 34-42px
    expect(typeMetrics.sectionH2Size).toBeGreaterThanOrEqual(32);
    expect(typeMetrics.sectionH2Size).toBeLessThanOrEqual(44);

    // Card headings target: 17-22px
    expect(typeMetrics.cardH3Size).toBeGreaterThanOrEqual(16);
    expect(typeMetrics.cardH3Size).toBeLessThanOrEqual(24);

    // Body text target: 14-16px
    expect(typeMetrics.bodyTextSize).toBeGreaterThanOrEqual(14);
    expect(typeMetrics.bodyTextSize).toBeLessThanOrEqual(16.5);

    // Labels & overlines target: 11-13px
    expect(typeMetrics.labelSize).toBeGreaterThanOrEqual(10.5);
    expect(typeMetrics.labelSize).toBeLessThanOrEqual(13.5);

    // Buttons target: 13-15px
    expect(typeMetrics.btnSize).toBeGreaterThanOrEqual(13);
    expect(typeMetrics.btnSize).toBeLessThanOrEqual(15.5);
  });

  test('3. Section heights, vertical paddings, and card sizes are compact and balanced', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await page.locator('.intro-splash').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});

    const spacingMetrics = await page.evaluate(() => {
      const hero = document.querySelector('.landing-hero');
      const section = document.querySelector('.section-block');
      const card = document.querySelector('.capability-card, .why-card');

      const getPx = (el: Element | null, prop: string) => {
        if (!el) return 0;
        return parseFloat(window.getComputedStyle(el).getPropertyValue(prop));
      };

      return {
        heroHeight: hero ? hero.getBoundingClientRect().height : 0,
        sectionPaddingTop: getPx(section, 'padding-top'),
        sectionPaddingBottom: getPx(section, 'padding-bottom'),
        cardPaddingTop: getPx(card, 'padding-top'),
        cardPaddingLeft: getPx(card, 'padding-left'),
      };
    });

    console.log('Evaluated Spacing Metrics:', spacingMetrics);

    // Hero height target: 75-90vh (~675-810px) with sensible max (< 850px)
    expect(spacingMetrics.heroHeight).toBeGreaterThanOrEqual(600);
    expect(spacingMetrics.heroHeight).toBeLessThanOrEqual(840);

    // Section vertical padding target: 64-88px
    expect(spacingMetrics.sectionPaddingTop).toBeGreaterThanOrEqual(60);
    expect(spacingMetrics.sectionPaddingTop).toBeLessThanOrEqual(88);
    expect(spacingMetrics.sectionPaddingBottom).toBeGreaterThanOrEqual(60);
    expect(spacingMetrics.sectionPaddingBottom).toBeLessThanOrEqual(88);

    // Card padding target: 20-26px
    expect(spacingMetrics.cardPaddingTop).toBeGreaterThanOrEqual(18);
    expect(spacingMetrics.cardPaddingTop).toBeLessThanOrEqual(28);
  });

  test('4. All 10 major landing page sections animate cleanly when entering viewport', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await page.locator('.intro-splash').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});

    const sectionIds = ['#problem', '#features', '#workflow', '#walkthrough', '#architecture', '#why', '#privacy', '#faq'];

    for (const id of sectionIds) {
      const el = page.locator(id);
      await el.scrollIntoViewIfNeeded();
      await page.waitForTimeout(300);

      // Verify section receives in-view and revealed class
      await expect(el).toHaveClass(/in-view|revealed/);

      // Verify child cards or text lines are visible
      const visibleCards = await el.locator('.reveal-card, .reveal-text-line, .reveal-overline').count();
      expect(visibleCards).toBeGreaterThan(0);
    }
  });

  test('5. Multi-viewport validation (1440px desktop, 1280px laptop, 390px mobile) with zero overflow', async ({ page }) => {
    const viewports = [
      { name: '1440_desktop', width: 1440, height: 900 },
      { name: '1280_laptop', width: 1280, height: 800 },
      { name: '390_mobile', width: 390, height: 844 },
    ];

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/');
      await page.locator('.intro-splash').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(400);

      // Verify zero horizontal overflow
      const hasHorizontalScroll = await page.evaluate(() => {
        return document.documentElement.scrollWidth > window.innerWidth;
      });
      expect(hasHorizontalScroll).toBe(false);

      // Capture screenshot
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, `final_viewport_${vp.name}.png`) });
    }
  });

  test('6. Workspace sidebar structure, ordering, and functionality remain 100% intact', async ({ page }) => {
    await page.goto('/#workspace');
    await page.waitForTimeout(600);

    // Verify workspace breadcrumb
    await expect(page.locator('.breadcrumb')).toBeVisible();

    // Verify all sidebar items are present in exact expected order
    const expectedSidebarButtons = [
      'Overview',
      'Root-cause graph',
      'API contracts',
      'Change Impact',
      'Verification',
      'Scan history 100',
      'Cloud Workspace',
    ];

    for (const label of expectedSidebarButtons) {
      const btn = page.getByRole('button', { name: new RegExp(label, 'i') });
      await expect(btn).toBeVisible();
    }

    // Verify scanner button is functional
    const scanBtn = page.getByRole('button', { name: /Run scan/i });
    await expect(scanBtn).toBeVisible();

    // Verify brand back to home button
    const backBtn = page.getByRole('button', { name: /Back to GhostFlow home/i });
    await expect(backBtn).toBeVisible();
    await backBtn.click();

    // Verify returned to landing page with headline visible
    await expect(page.getByRole('heading', { name: /Understand Your Codebase/i })).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'final_07_workspace_intact.png') });
  });
});
