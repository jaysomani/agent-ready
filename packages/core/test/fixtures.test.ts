import { chromium, type Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error plain JS helper
import { startFixtures } from '../../../fixtures/serve.mjs';
import { HeuristicProvider, scanSite, type ScanReport, type TaskId } from '../src/index.js';

let browser: Browser;
let fx: { url: string; submits: string[]; close: () => Promise<void> };

beforeAll(async () => {
  browser = await chromium.launch();
  fx = await startFixtures();
});
afterAll(async () => {
  await browser?.close();
  await fx?.close();
});

const scan = (site: string, tasks?: TaskId[]): Promise<ScanReport> =>
  scanSite(`${fx.url}/${site}/`, { provider: new HeuristicProvider(), browser, attempts: 1, maxSteps: 12, tasks });
const rate = (r: ScanReport, t: TaskId) => r.tasks.find((x) => x.task === t)!.completionRate;

describe('fixture sites', () => {
  it('good SaaS site passes every task with no blockers', async () => {
    const r = await scan('good');
    expect(r.tasks.map((t) => [t.task, t.completionRate])).toEqual([
      ['find-pricing', 1],
      ['sign-up', 1],
      ['add-to-cart', 1],
    ]);
    expect(r.blockers).toEqual([]);
    expect(r.score.total).toBeGreaterThanOrEqual(90);
  });

  it('never submits the sign-up form', async () => {
    fx.submits.length = 0;
    await scan('good', ['sign-up', 'add-to-cart']);
    expect(fx.submits).toEqual([]);
  });

  it('shop: adds to cart and opens it', async () => {
    const r = await scan('shop', ['add-to-cart']);
    expect(rate(r, 'add-to-cart')).toBe(1);
  });

  it('cookie wall is reported and costs points', async () => {
    const r = await scan('cookie-wall', ['find-pricing']);
    expect(r.blockers.map((b) => b.kind)).toContain('cookie-wall');
    expect(r.score.blockers).toBeLessThan(20);
  });

  it('captcha blocks the trial flow and is reported', async () => {
    const r = await scan('captcha', ['add-to-cart', 'sign-up']);
    expect(r.blockers.map((b) => b.kind)).toContain('captcha');
    const trial = r.tasks.find((t) => t.task === 'add-to-cart')!.attempts[0];
    expect(trial.success).toBe(false);
    expect(trial.failure?.reason).toBe('captcha');
  });

  it('modal with no close button traps the agent', async () => {
    const r = await scan('modal-trap');
    expect(r.blockers.map((b) => b.kind)).toContain('modal-trap');
    for (const t of r.tasks) {
      expect(t.completionRate, t.task).toBe(0);
      expect(t.attempts[0].failure?.step).toBeGreaterThan(0);
    }
  });

  it('icon-only buttons are counted as unlabeled', async () => {
    const r = await scan('unlabeled', ['find-pricing']);
    const b = r.blockers.find((x) => x.kind === 'unlabeled-buttons');
    expect(b?.count).toBeGreaterThanOrEqual(5);
  });

  it('finds sign-up fields inside shadow DOM on a hyphenated URL', async () => {
    const r = await scan('shadow', ['sign-up']);
    expect(rate(r, 'sign-up')).toBe(1);
  });

  it('does not flag a sticky hero or fixed background as a pop-up', async () => {
    const r = await scan('sticky');
    expect(r.blockers.map((b) => b.kind)).not.toContain('modal-trap');
    expect(rate(r, 'find-pricing')).toBe(1);
  });

  it('treats a Cloudflare-style challenge page as a captcha', async () => {
    const r = await scan('bot-wall', ['find-pricing']);
    expect(r.blockers.map((b) => b.kind)).toContain('captcha');
    expect(r.tasks[0].attempts[0].failure?.reason).toBe('captcha');
  });

  it('reports a navigation error for a dead URL', async () => {
    const r = await scanSite('http://127.0.0.1:1/', { provider: new HeuristicProvider(), browser, attempts: 1, tasks: ['find-pricing'] });
    expect(r.tasks[0].attempts[0].failure?.reason).toBe('navigation-error');
    expect(r.score.completion).toBe(0);
  });
});
