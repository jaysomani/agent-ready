import { PgBoss } from 'pg-boss';

export const SCAN_QUEUE = 'scan';

export interface ScanJob {
  scanId: string;
}

export async function startQueue(connectionString = process.env.DATABASE_URL): Promise<PgBoss> {
  if (!connectionString) throw new Error('DATABASE_URL is not set');
  const boss = new PgBoss(connectionString);
  boss.on('error', (e) => console.error('[queue]', e));
  await boss.start();
  await boss.createQueue(SCAN_QUEUE);
  return boss;
}

export async function enqueueScan(boss: PgBoss, scanId: string) {
  // A scan takes minutes; retry once if the worker dies mid-run.
  await boss.send(SCAN_QUEUE, { scanId } satisfies ScanJob, { retryLimit: 1, expireInSeconds: 20 * 60 });
}
