import type { H3Event } from 'h3';
import { Db, hashIp, startQueue, storageFromEnv, type ScanRow, type Storage } from '@agentready/store';
import type { PgBoss } from 'pg-boss';

let db: Db | undefined;
let boss: Promise<PgBoss> | undefined;
let storage: Storage | undefined;
let migrated: Promise<void> | undefined;

export async function useDb(): Promise<Db> {
  db ??= new Db();
  migrated ??= db.migrate();
  await migrated;
  return db;
}

export function useQueue(): Promise<PgBoss> {
  boss ??= startQueue();
  return boss;
}

export function useStorage2(): Storage {
  storage ??= storageFromEnv();
  return storage;
}

export function clientIpHash(event: H3Event): string {
  const ip = getRequestIP(event, { xForwardedFor: true }) ?? 'unknown';
  return hashIp(ip);
}

export function publicScan(s: ScanRow, queuePosition: number | null = null) {
  return {
    id: s.id,
    url: s.url,
    host: s.host,
    status: s.status,
    score: s.score,
    report: s.report,
    progress: s.progress,
    error: s.status === 'failed' ? 'The scan could not finish. Try again later.' : null,
    queuePosition,
    createdAt: s.created_at,
    finishedAt: s.finished_at,
  };
}
