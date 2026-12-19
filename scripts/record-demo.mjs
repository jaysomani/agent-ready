// Records raw demo clips of the site: landscape (X, LinkedIn) and vertical (Reels, Shorts).
// Usage: node scripts/record-demo.mjs [site url] [host to feature]
import { mkdirSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const SITE = process.argv[2] ?? 'http://localhost:3000';
const FEATURE = process.argv[3] ?? 'figma.com';
const OUT = join(import.meta.dirname, '..', 'launch');
mkdirSync(OUT, { recursive: true });

const pause = (p, ms) => p.waitForTimeout(ms);

async function smoothScroll(page, to) {
  await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'smooth' }), to);
  await pause(page, 1200);
}

async function record(name, viewport) {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport, deviceScaleFactor: 2, recordVideo: { dir: OUT, size: viewport } });
  const page = await context.newPage();

  await page.goto(SITE, { waitUntil: 'networkidle' });
  await pause(page, 1500);
  await page.locator('input[aria-label="Website address"]').first().pressSequentially(FEATURE, { delay: 90 });
  await pause(page, 800);

  await page.goto(`${SITE}/leaderboard`, { waitUntil: 'networkidle' });
  await pause(page, 1500);
  await smoothScroll(page, 600);
  await page.getByRole('link', { name: FEATURE, exact: true }).click();
  await page.waitForLoadState('networkidle');
  await pause(page, 2000);

  const failure = page.locator('video').first();
  if (await failure.count()) {
    await failure.scrollIntoViewIfNeeded();
    await pause(page, 600);
    await failure.evaluate((v) => {
      v.muted = true;
      return v.play();
    });
    await pause(page, 7000);
  }
  await page.getByText('Show your score').scrollIntoViewIfNeeded();
  await pause(page, 2000);

  const video = page.video();
  await context.close();
  await browser.close();
  const file = join(OUT, `${name}.webm`);
  renameSync(await video.path(), file);
  console.log(file);
}

await record('demo-landscape', { width: 1280, height: 720 });
await record('demo-vertical', { width: 405, height: 720 });
