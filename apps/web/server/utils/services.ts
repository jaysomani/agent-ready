import type { H3Event } from 'h3';
import { createStore, hashIp, storageFromEnv, type ScanRow, type Storage, type Store } from '@agentready/store';

let db: Store | undefined;
let storage: Storage | undefined;
let migrated: Promise<void> | undefined;

export async function useDb(): Promise<Store> {
  db ??= createStore();
  migrated ??= db.migrate();
  await migrated;
  return db;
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
