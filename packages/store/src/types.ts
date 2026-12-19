import type { ScanReport } from '@agentready/core';

export type ScanStatus = 'queued' | 'running' | 'done' | 'failed';

export interface ScanRow {
  id: string;
  url: string;
  host: string;
  status: ScanStatus;
  score: number | null;
  report: ScanReport | null;
  progress: { task?: string; attempt?: number; steps?: number; message?: string } | null;
  error: string | null;
  cost_usd: number | null;
  og_key: string | null;
  created_at: Date;
  started_at: Date | null;
  finished_at: Date | null;
}

export type LeaderboardRow = Pick<ScanRow, 'id' | 'host' | 'url' | 'score' | 'finished_at'>;

export interface Stats {
  eventsLast7Days: { kind: string; n: number }[];
  scansByStatus: { status: string; n: number }[];
  scansPerDay: { day: string; n: number }[];
  waitlist: number;
  modelCost: { total: number; per_scan: number }[];
}

// The scans table doubles as the job queue: the worker claims the oldest queued row.
export interface Store {
  migrate(): Promise<void>;
  createScan(url: string, host: string, ipHash: string | null): Promise<ScanRow>;
  getScan(id: string): Promise<ScanRow | null>;
  recentScan(url: string, hours?: number): Promise<ScanRow | null>;
  // May come back without `report`; callers only need id and score.
  latestForHost(host: string): Promise<ScanRow | null>;
  scansByIpSince(ipHash: string, hours: number): Promise<number>;
  queuePosition(id: string): Promise<number>;
  claimNext(): Promise<ScanRow | null>;
  // Puts scans stuck in "running" (worker died) back in the queue once, then fails them.
  requeueStale(minutes: number): Promise<number>;
  setProgress(id: string, progress: ScanRow['progress']): Promise<void>;
  finishScan(id: string, report: ScanReport, ogKey: string | null): Promise<void>;
  failScan(id: string, error: string): Promise<void>;
  leaderboard(limit?: number): Promise<LeaderboardRow[]>;
  addWaitlist(email: string, source: string | null): Promise<void>;
  track(kind: string, path: string | null, meta?: Record<string, unknown> | null): Promise<void>;
  stats(): Promise<Stats>;
  close(): Promise<void>;
}

// "https://a.io/x" and "https://a.io/x/" are the same page for caching.
export function urlVariants(url: string): string[] {
  return url.endsWith('/') ? [url, url.slice(0, -1)] : [url, `${url}/`];
}

export const EVENT_KINDS = ['page_view', 'scan_requested', 'scan_cached', 'waitlist_signup', 'badge_view'];
