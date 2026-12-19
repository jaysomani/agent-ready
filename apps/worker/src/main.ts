import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright';
import { createProvider } from '@agentready/core';
import { createStore, storageFromEnv } from '@agentready/store';
import { processScan } from './process.js';

const env = process.env;
const db = createStore();
await db.migrate();
const browser = await chromium.launch({ headless: true });
const provider = createProvider(env.PROVIDER ?? 'claude-cli', env.MODEL || undefined);
const deps = {
  db,
  storage: storageFromEnv(),
  browser,
  provider,
  attempts: Number(env.ATTEMPTS ?? 3),
  maxSteps: Number(env.MAX_STEPS ?? 30),
  blockPrivateNetwork: env.BLOCK_PRIVATE_NETWORK !== 'false',
};
const concurrency = Number(env.CONCURRENCY ?? 2);
// Each empty poll costs one database read; on the Appwrite free plan 15s keeps that near 175k a month.
const pollMs = Number(env.POLL_SECONDS ?? 15) * 1000;
const STALE_MINUTES = Number(env.STALE_MINUTES ?? 45);

const running = new Set<Promise<void>>();
let stopping = false;
let lastStaleCheck = 0;

async function stop() {
  stopping = true;
  await Promise.race([Promise.all(running), sleep(30_000)]);
  await browser.close();
  await db.close();
  process.exit(0);
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);

console.log(`[worker] ready: provider=${provider.name} model=${provider.model ?? '-'} concurrency=${concurrency}`);
while (!stopping) {
  try {
    if (Date.now() - lastStaleCheck > 5 * 60_000) {
      lastStaleCheck = Date.now();
      const n = await db.requeueStale(STALE_MINUTES);
      if (n) console.log(`[worker] requeued or failed ${n} stuck scan(s)`);
    }
    const scan = running.size < concurrency ? await db.claimNext() : null;
    if (!scan) {
      await Promise.race([sleep(pollMs), ...running]);
      continue;
    }
    console.log(`[worker] scan ${scan.id} ${scan.url}`);
    const job: Promise<void> = processScan(scan.id, deps)
      .then(() => console.log(`[worker] scan ${scan.id} finished`))
      .catch((e) => console.error(`[worker] scan ${scan.id}`, e))
      .finally(() => running.delete(job));
    running.add(job);
  } catch (e) {
    console.error('[worker] poll failed', e);
    await sleep(pollMs);
  }
}
