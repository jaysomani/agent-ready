import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser, Page } from 'playwright';
import { detectBlockers, locateSeen, matchElements, observe } from './observe.js';
import { verifyTask } from './tasks.js';
import { isPublicHost } from './url.js';
import type { AttemptResult, Blocker, FailureReason, PageElement, Provider, StepRecord, TaskDefinition } from './types.js';

export interface AttemptOptions {
  browser: Browser;
  url: string;
  task: TaskDefinition;
  attempt: number;
  provider: Provider;
  maxSteps: number;
  timeoutMs: number;
  outDir?: string;
  blockPrivateNetwork?: boolean;
  onStep?: (step: StepRecord) => void;
}

export interface AttemptOutcome {
  result: AttemptResult;
  blockers: Blocker[];
}

export async function runAttempt(o: AttemptOptions): Promise<AttemptOutcome> {
  const started = Date.now();
  const dir = o.outDir ? join(o.outDir, `${o.task.id}-${o.attempt}`) : undefined;
  if (dir) mkdirSync(dir, { recursive: true });
  const context = await o.browser.newContext({
    viewport: { width: 1280, height: 800 },
    recordVideo: dir ? { dir, size: { width: 960, height: 600 } } : undefined,
    // A normal desktop Chrome string with the real version, plus an honest bot tag.
    userAgent: `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${o.browser.version().split('.')[0]}.0.0.0 Safari/537.36 AgentReadyBot/0.1`,
  });
  // tsx/esbuild wraps named functions in __name(); define it so page.evaluate code runs.
  await context.addInitScript('window.__name = (f) => f;');
  if (o.task.blockFormSubmits || o.blockPrivateNetwork) {
    await context.route('**/*', (route) => {
      const req = route.request();
      if (o.blockPrivateNetwork && /^https?:/.test(req.url()) && !isPublicHost(req.url())) return route.abort('blockedbyclient');
      const write = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method());
      const isSubmit = o.task.blockFormSubmits && write && ['document', 'xhr', 'fetch'].includes(req.resourceType());
      return isSubmit ? route.abort('blockedbyclient') : route.continue();
    });
  }
  const page = await context.newPage();
  const steps: StepRecord[] = [];
  const blockers: Blocker[] = [];
  const filled = new Set<string>();
  let costUsd = 0;
  let success = false;
  let failure: AttemptResult['failure'];
  const fail = (reason: FailureReason, detail: string) => (failure = { reason, step: steps.length, detail });

  try {
    await page.goto(o.url, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await settle(page);
    // A page that stays empty is usually a failed load, not something the agent should be scored on.
    const isEmpty = async () => {
      const first = await observe(page).catch(() => null);
      return !!first && !first.elements.length && !first.text;
    };
    if (await isEmpty()) {
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 30_000 });
      await settle(page);
      if (await isEmpty()) fail('navigation-error', 'The page stayed empty');
    }
  } catch (e) {
    fail('navigation-error', (e as Error).message.split('\n')[0]);
  }

  let errorsInRow = 0;
  const seen = new Map<string, number>();
  while (!failure && !success) {
    if (steps.length >= o.maxSteps) {
      fail('timeout', `Hit the ${o.maxSteps}-step cap`);
      break;
    }
    if (Date.now() - started > o.timeoutMs) {
      fail('timeout', `Took longer than ${Math.round(o.timeoutMs / 1000)}s`);
      break;
    }
    const pageBlockers = await detectBlockers(page);
    blockers.push(...pageBlockers);
    let obs;
    try {
      obs = await observe(page);
    } catch (e) {
      await settle(page);
      obs = await observe(page).catch(() => null);
      if (!obs) {
        fail('navigation-error', (e as Error).message.split('\n')[0]);
        break;
      }
    }

    let decision;
    try {
      decision = await o.provider.decide({ task: o.task, observation: obs, history: steps });
    } catch (e) {
      fail('provider-error', (e as Error).message.slice(0, 300));
      break;
    }
    costUsd += decision.usage?.costUsd ?? 0;
    const step: StepRecord = { index: steps.length + 1, url: obs.url, action: decision.action, thought: decision.thought };
    const live = matchElements(obs.elements, (await observe(page).catch(() => obs)).elements);
    if (dir) {
      step.screenshot = join(dir, `step-${String(step.index).padStart(2, '0')}.jpg`);
      await page.screenshot({ path: step.screenshot, type: 'jpeg', quality: 55 }).catch(() => (step.screenshot = undefined));
      step.seen = await locateSeen(page, obs.elements, live).catch(() => undefined);
    }
    steps.push(step);

    const a = decision.action;
    const key = `${obs.url}|${JSON.stringify(a)}`;
    seen.set(key, (seen.get(key) ?? 0) + 1);
    if (seen.get(key)! >= 3) {
      fail('loop', `Repeated the same action 3 times: ${JSON.stringify(a)}`);
      break;
    }

    if (a.kind === 'done') {
      // Prices and forms often render a moment after the page loads.
      const recheck = async () => {
        await page.waitForTimeout(1500);
        return observe(page).catch(() => obs);
      };
      if (verifyTask(o.task.id, obs, filled) || verifyTask(o.task.id, await recheck(), filled)) success = true;
      else fail('not-verified', `Agent said done ("${a.reason}") but the page does not show the goal`);
      break;
    }
    if (a.kind === 'give_up') {
      fail(reasonFromBlockers(pageBlockers), a.reason);
      break;
    }

    try {
      await act(page, a, obs.elements, live, filled);
      errorsInRow = 0;
    } catch (e) {
      step.error = (e as Error).message.split('\n')[0].slice(0, 200);
      errorsInRow++;
      if (errorsInRow >= 3) {
        fail(reasonFromBlockers(pageBlockers, 'element-not-found'), step.error);
        break;
      }
    }
    o.onStep?.(step);
    await settle(page);

    const after = await observe(page).catch(() => null);
    if (after && verifyTask(o.task.id, after, filled) && o.task.id !== 'sign-up') success = true;
  }

  await context.close();
  const video = dir ? await page.video()?.path().catch(() => undefined) : undefined;
  return {
    result: { task: o.task.id, attempt: o.attempt, success, steps, durationMs: Date.now() - started, failure: success ? undefined : failure, video, costUsd },
    blockers,
  };
}

async function act(page: Page, a: StepRecord['action'], elements: PageElement[], live: Map<number, PageElement>, filled: Set<string>) {
  const target = (id: number) => {
    const el = elements.find((e) => e.id === id);
    if (!el) throw new Error(`No element with id ${id} on the page`);
    const now = live.get(id);
    if (!now) throw new Error(`"${el.name}" is no longer on the page`);
    const root = now.frame === undefined ? page : page.frames()[now.frame];
    if (!root) throw new Error(`"${el.name}" is no longer on the page`);
    return { el, loc: root.locator(`[data-ar-id="${now.id}"]`).first() };
  };
  switch (a.kind) {
    case 'click': {
      const { el, loc } = target(a.id);
      const before = page.url();
      await loc.click({ timeout: 5000 });
      // Client-side routers change the URL without a page load; give them a moment.
      if (el.tag === 'a') await page.waitForURL((u) => u.toString() !== before, { timeout: 2000 }).catch(() => {});
      return;
    }
    case 'type': {
      const { el, loc } = target(a.id);
      await loc.fill(a.text, { timeout: 5000 });
      const label = `${el.type ?? ''} ${el.name}`.toLowerCase();
      if (/e-?mail/.test(label) || a.text.includes('@')) filled.add('email');
      else if (/password/.test(label) || el.type === 'password') filled.add('password');
      else if (/name/.test(label)) filled.add('name');
      return;
    }
    case 'select': {
      const { loc } = target(a.id);
      await loc.selectOption(a.value, { timeout: 5000 });
      return;
    }
    case 'scroll':
      await page.mouse.wheel(0, a.direction === 'down' ? 700 : -700);
      return;
    case 'back':
      await page.goBack({ timeout: 10_000 });
      return;
  }
}

async function settle(page: Page) {
  await page.waitForLoadState('domcontentloaded', { timeout: 10_000 }).catch(() => {});
  await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {});
}

function reasonFromBlockers(b: Blocker[], fallback: FailureReason = 'gave-up'): FailureReason {
  if (b.some((x) => x.kind === 'captcha')) return 'captcha';
  if (b.some((x) => x.kind === 'modal-trap')) return 'modal-trap';
  if (b.some((x) => x.kind === 'cookie-wall')) return 'cookie-banner';
  return fallback;
}
