import { chromium } from 'playwright';
import { createProvider } from '@agentready/core';
import { Db, SCAN_QUEUE, startQueue, storageFromEnv, type ScanJob } from '@agentready/store';
import { processScan } from './process.js';

const env = process.env;
const db = new Db();
await db.migrate();
const boss = await startQueue();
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

await boss.work<ScanJob>(SCAN_QUEUE, { localConcurrency: Number(env.CONCURRENCY ?? 2) }, async ([job]) => {
  console.log(`[worker] scan ${job.data.scanId}`);
  await processScan(job.data.scanId, deps);
  console.log(`[worker] scan ${job.data.scanId} finished`);
});
console.log(`[worker] ready: provider=${provider.name} model=${provider.model ?? '-'}`);

const stop = async () => {
  await boss.stop({ graceful: true, timeout: 30_000 });
  await browser.close();
  await db.close();
  process.exit(0);
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
