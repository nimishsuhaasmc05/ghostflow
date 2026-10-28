import { chromium } from 'playwright';
import * as path from 'path';

const ARTIFACT_DIR = 'C:/Users/nimis/.gemini/antigravity-ide/brain/b832dc80-3048-49b9-ae90-0037c506f143';

async function verify() {
  console.log('--- Verifying 3D Security Animation ---');
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });

  // 1. Normal browser context (reducedMotion: 'no-preference')
  console.log('Checking normal mode (reducedMotion: no-preference)...');
  const normalContext = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'no-preference',
  });
  const normalPage = await normalContext.newPage();

  // Navigate to landing page directly
  await normalPage.goto('http://localhost:5173/');
  
  // Wait for intro splash to finish and landing page to be visible
  await normalPage.waitForSelector('.landing-hero', { timeout: 10000 });
  await normalPage.waitForTimeout(5500); // Wait for intro-splash leave

  // Scroll to privacy section
  const privacySection = normalPage.locator('#privacy');
  await privacySection.scrollIntoViewIfNeeded();
  await normalPage.waitForTimeout(500);

  // Check computed animation styles
  const computedAnimations = await normalPage.evaluate(() => {
    const getAnim = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const s = window.getComputedStyle(el);
      return {
        name: s.animationName,
        duration: s.animationDuration,
        timingFunction: s.animationTimingFunction,
        iterationCount: s.animationIterationCount,
        pointerEvents: s.pointerEvents,
      };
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

  console.log('Computed animations in normal mode:');
  console.log(JSON.stringify(computedAnimations, null, 2));

  // Capture T0
  const sceneLocator = normalPage.locator('.privacy-3d-scene');
  await sceneLocator.scrollIntoViewIfNeeded();

  const t0State = await normalPage.evaluate(() => {
    const getRect = (sel) => {
      const el = document.querySelector(sel);
      return el ? el.getBoundingClientRect() : null;
    };
    const getMatrix = (sel) => {
      const el = document.querySelector(sel);
      return el ? window.getComputedStyle(el).transform : null;
    };
    return {
      platformRect: getRect('.platform-float-bob'),
      shieldRect: getRect('.chip-float-shield'),
      codeRect: getRect('.chip-float-code'),
      checkRect: getRect('.chip-float-check'),
      ringsMatrix: getMatrix('.rings-rotator'),
    };
  });

  const t0Shot = path.join(ARTIFACT_DIR, 'security_3d_animated_t0.png');
  await sceneLocator.screenshot({ path: t0Shot });
  console.log(`Saved T0 screenshot to: ${t0Shot}`);

  // Wait 2500ms
  console.log('Waiting 2500ms for continuous animation...');
  await normalPage.waitForTimeout(2500);

  const t1State = await normalPage.evaluate(() => {
    const getRect = (sel) => {
      const el = document.querySelector(sel);
      return el ? el.getBoundingClientRect() : null;
    };
    const getMatrix = (sel) => {
      const el = document.querySelector(sel);
      return el ? window.getComputedStyle(el).transform : null;
    };
    return {
      platformRect: getRect('.platform-float-bob'),
      shieldRect: getRect('.chip-float-shield'),
      codeRect: getRect('.chip-float-code'),
      checkRect: getRect('.chip-float-check'),
      ringsMatrix: getMatrix('.rings-rotator'),
    };
  });

  const t1Shot = path.join(ARTIFACT_DIR, 'security_3d_animated_t1.png');
  await sceneLocator.screenshot({ path: t1Shot });
  console.log(`Saved T1 screenshot to: ${t1Shot}`);

  // Compare position & transform changes
  console.log('\n--- Normal Mode Delta Measurements ---');
  console.log('Platform Y delta:', t1State.platformRect.top - t0State.platformRect.top);
  console.log('Shield Y delta:', t1State.shieldRect.top - t0State.shieldRect.top);
  console.log('Code Y delta:', t1State.codeRect.top - t0State.codeRect.top);
  console.log('Check Y delta:', t1State.checkRect.top - t0State.checkRect.top);
  console.log('Rings Matrix T0:', t0State.ringsMatrix);
  console.log('Rings Matrix T1:', t1State.ringsMatrix);
  console.log('Rings Matrix changed?:', t0State.ringsMatrix !== t1State.ringsMatrix);

  // Full page view in normal mode
  const fullPageShot = path.join(ARTIFACT_DIR, 'security_3d_animated_desktop.png');
  await normalPage.screenshot({ path: fullPageShot });
  console.log(`Saved full page screenshot to: ${fullPageShot}`);

  await normalContext.close();

  // 2. Reduced motion context (reducedMotion: 'reduce')
  console.log('\n--- Checking reduced motion mode (reducedMotion: reduce) ---');
  const reducedContext = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
  });
  const reducedPage = await reducedContext.newPage();
  await reducedPage.goto('http://localhost:5173/');
  await reducedPage.waitForSelector('.landing-hero', { timeout: 10000 });
  await reducedPage.waitForTimeout(300); // splash exits almost immediately in reduced motion

  const reducedSection = reducedPage.locator('#privacy');
  await reducedSection.scrollIntoViewIfNeeded();

  const reducedAnimations = await reducedPage.evaluate(() => {
    const getAnim = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const s = window.getComputedStyle(el);
      return {
        name: s.animationName,
        duration: s.animationDuration,
        transform: s.transform,
      };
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

  console.log('Computed animations in reduced-motion mode:');
  console.log(JSON.stringify(reducedAnimations, null, 2));

  const reducedSceneLocator = reducedPage.locator('.privacy-3d-scene');
  const reducedT0State = await reducedPage.evaluate(() => {
    const el = document.querySelector('.platform-float-bob');
    return el ? el.getBoundingClientRect().top : null;
  });

  const reducedShot = path.join(ARTIFACT_DIR, 'security_3d_reduced_motion.png');
  await reducedSceneLocator.screenshot({ path: reducedShot });
  console.log(`Saved reduced motion screenshot to: ${reducedShot}`);

  await reducedPage.waitForTimeout(1500);

  const reducedT1State = await reducedPage.evaluate(() => {
    const el = document.querySelector('.platform-float-bob');
    return el ? el.getBoundingClientRect().top : null;
  });

  console.log('Reduced motion Platform Y delta:', reducedT1State - reducedT0State);
  await reducedContext.close();

  await browser.close();
  console.log('Verification completed successfully!');
}

verify().catch((err) => {
  console.error('Error during verification:', err);
  process.exit(1);
});
