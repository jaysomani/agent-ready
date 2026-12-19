import { chromium, type Browser } from 'playwright';
import { runAttempt } from './agent.js';
import { mergeBlockers } from './observe.js';
import { score, summarise } from './scoring.js';
import { DEFAULT_TASKS, TASKS } from './tasks.js';
import type { AttemptResult, Blocker, Provider, ScanReport, StepRecord, TaskId } from './types.js';
import { hostOf, normalizeUrl } from './url.js';

export interface ScanOptions {
  provider: Provider;
  tasks?: TaskId[];
  attempts?: number;
  maxSteps?: number;
  attemptTimeoutMs?: number;
  outDir?: string;
  headless?: boolean;
  browser?: Browser;
  blockPrivateNetwork?: boolean;
  onProgress?: (e: { task: TaskId; attempt: number; step?: StepRecord; result?: AttemptResult }) => void;
}

export async function scanSite(input: string, o: ScanOptions): Promise<ScanReport> {
  const url = normalizeUrl(input);
  const startedAt = new Date().toISOString();
  const browser = o.browser ?? (await chromium.launch({ headless: o.headless ?? true }));
  const allBlockers: Blocker[] = [];
  const summaries = [];
  try {
    for (const taskId of o.tasks ?? DEFAULT_TASKS) {
      const attempts: AttemptResult[] = [];
      for (let i = 1; i <= (o.attempts ?? 3); i++) {
        const { result, blockers } = await runAttempt({
          browser,
          url,
          task: TASKS[taskId],
          attempt: i,
          provider: o.provider,
          maxSteps: o.maxSteps ?? 30,
          timeoutMs: o.attemptTimeoutMs ?? 5 * 60_000,
          outDir: o.outDir,
          blockPrivateNetwork: o.blockPrivateNetwork,
          onStep: (step) => o.onProgress?.({ task: taskId, attempt: i, step }),
        });
        attempts.push(result);
        allBlockers.push(...blockers);
        o.onProgress?.({ task: taskId, attempt: i, result });
      }
      summaries.push(summarise(taskId, attempts));
    }
  } finally {
    if (!o.browser) await browser.close();
  }
  const blockers = mergeBlockers(allBlockers);
  return {
    url,
    host: hostOf(url),
    startedAt,
    finishedAt: new Date().toISOString(),
    provider: o.provider.name,
    model: o.provider.model,
    score: score(summaries, blockers),
    tasks: summaries,
    blockers,
    costUsd: summaries.flatMap((s) => s.attempts).reduce((s, a) => s + a.costUsd, 0),
  };
}
