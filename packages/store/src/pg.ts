import pg from 'pg';
import type { ScanReport } from '@agentready/core';
import { urlVariants, type LeaderboardRow, type ScanRow, type Stats, type Store } from './types.js';

const MIGRATIONS = [
  `CREATE TABLE IF NOT EXISTS scans (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    url text NOT NULL,
    host text NOT NULL,
    status text NOT NULL DEFAULT 'queued',
    score int,
    report jsonb,
    progress jsonb,
    error text,
    cost_usd numeric(10,5),
    og_key text,
    ip_hash text,
    created_at timestamptz NOT NULL DEFAULT now(),
    started_at timestamptz,
    finished_at timestamptz
  );
  CREATE INDEX IF NOT EXISTS scans_url_idx ON scans (url, finished_at DESC);
  CREATE INDEX IF NOT EXISTS scans_host_idx ON scans (host, finished_at DESC);
  CREATE INDEX IF NOT EXISTS scans_ip_idx ON scans (ip_hash, created_at DESC);
  CREATE TABLE IF NOT EXISTS waitlist (
    email text PRIMARY KEY,
    source text,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS events (
    id bigserial PRIMARY KEY,
    kind text NOT NULL,
    path text,
    meta jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS events_kind_idx ON events (kind, created_at DESC);`,
  `ALTER TABLE scans ADD COLUMN IF NOT EXISTS attempts int NOT NULL DEFAULT 0;
  CREATE INDEX IF NOT EXISTS scans_status_idx ON scans (status, created_at);`,
];

export class PgStore implements Store {
  pool: pg.Pool;

  constructor(connectionString = process.env.DATABASE_URL) {
    if (!connectionString) throw new Error('DATABASE_URL is not set');
    this.pool = new pg.Pool({ connectionString, max: 10 });
  }

  async migrate() {
    await this.pool.query('CREATE TABLE IF NOT EXISTS schema_version (version int NOT NULL)');
    const { rows } = await this.pool.query<{ version: number }>('SELECT version FROM schema_version');
    const current = rows[0]?.version ?? 0;
    for (let v = current; v < MIGRATIONS.length; v++) {
      await this.pool.query(MIGRATIONS[v]);
    }
    if (rows.length === 0) await this.pool.query('INSERT INTO schema_version VALUES ($1)', [MIGRATIONS.length]);
    else await this.pool.query('UPDATE schema_version SET version = $1', [MIGRATIONS.length]);
  }

  async createScan(url: string, host: string, ipHash: string | null): Promise<ScanRow> {
    const { rows } = await this.pool.query<ScanRow>('INSERT INTO scans (url, host, ip_hash) VALUES ($1, $2, $3) RETURNING *', [url, host, ipHash]);
    return rows[0];
  }

  async getScan(id: string): Promise<ScanRow | null> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
    const { rows } = await this.pool.query<ScanRow>('SELECT * FROM scans WHERE id = $1', [id]);
    return rows[0] ?? null;
  }

  // A finished scan of the same URL in the last `hours` is reused instead of paying for a new run.
  async recentScan(url: string, hours = 24): Promise<ScanRow | null> {
    const { rows } = await this.pool.query<ScanRow>(
      `SELECT * FROM scans WHERE url = ANY($1::text[]) AND (status IN ('queued','running') OR (status = 'done' AND finished_at > now() - make_interval(hours => $2)))
       ORDER BY created_at DESC LIMIT 1`,
      [urlVariants(url), hours],
    );
    return rows[0] ?? null;
  }

  async latestForHost(host: string): Promise<ScanRow | null> {
    const { rows } = await this.pool.query<ScanRow>(`SELECT * FROM scans WHERE host = $1 AND status = 'done' ORDER BY finished_at DESC LIMIT 1`, [host]);
    return rows[0] ?? null;
  }

  async scansByIpSince(ipHash: string, hours: number): Promise<number> {
    const { rows } = await this.pool.query<{ n: string }>(`SELECT count(*) AS n FROM scans WHERE ip_hash = $1 AND created_at > now() - make_interval(hours => $2)`, [ipHash, hours]);
    return Number(rows[0].n);
  }

  async queuePosition(id: string): Promise<number> {
    const { rows } = await this.pool.query<{ n: string }>(
      `SELECT count(*) AS n FROM scans WHERE status IN ('queued','running') AND created_at < (SELECT created_at FROM scans WHERE id = $1)`,
      [id],
    );
    return Number(rows[0].n);
  }

  async claimNext(): Promise<ScanRow | null> {
    const { rows } = await this.pool.query<ScanRow>(
      `UPDATE scans SET status = 'running', started_at = now(), attempts = attempts + 1
       WHERE id = (SELECT id FROM scans WHERE status = 'queued' ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED)
       RETURNING *`,
    );
    return rows[0] ?? null;
  }

  async requeueStale(minutes: number): Promise<number> {
    const { rowCount } = await this.pool.query(
      `UPDATE scans SET status = CASE WHEN attempts < 2 THEN 'queued' ELSE 'failed' END,
         error = CASE WHEN attempts < 2 THEN error ELSE 'Worker stopped during the scan' END,
         finished_at = CASE WHEN attempts < 2 THEN NULL ELSE now() END
       WHERE status = 'running' AND started_at < now() - make_interval(mins => $1)`,
      [minutes],
    );
    return rowCount ?? 0;
  }

  async setProgress(id: string, progress: ScanRow['progress']) {
    await this.pool.query('UPDATE scans SET progress = $2 WHERE id = $1', [id, progress]);
  }

  async finishScan(id: string, report: ScanReport, ogKey: string | null) {
    await this.pool.query(
      `UPDATE scans SET status = 'done', report = $2, score = $3, cost_usd = $4, og_key = $5, finished_at = $6, progress = NULL WHERE id = $1`,
      [id, report, report.score.total, report.costUsd, ogKey, report.finishedAt],
    );
  }

  async failScan(id: string, error: string) {
    await this.pool.query(`UPDATE scans SET status = 'failed', error = $2, finished_at = now() WHERE id = $1`, [id, error.slice(0, 1000)]);
  }

  async leaderboard(limit = 100): Promise<LeaderboardRow[]> {
    const { rows } = await this.pool.query(
      `SELECT DISTINCT ON (host) id, host, url, score, finished_at FROM scans WHERE status = 'done' ORDER BY host, finished_at DESC`,
    );
    return rows.sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, limit);
  }

  async addWaitlist(email: string, source: string | null) {
    await this.pool.query('INSERT INTO waitlist (email, source) VALUES ($1, $2) ON CONFLICT (email) DO NOTHING', [email.toLowerCase(), source]);
  }

  async track(kind: string, path: string | null, meta: Record<string, unknown> | null = null) {
    await this.pool.query('INSERT INTO events (kind, path, meta) VALUES ($1, $2, $3)', [kind, path, meta]);
  }

  async stats(): Promise<Stats> {
    const q = async (sql: string) => (await this.pool.query(sql)).rows;
    return {
      eventsLast7Days: await q(`SELECT kind, count(*)::int AS n FROM events WHERE created_at > now() - interval '7 days' GROUP BY kind ORDER BY n DESC`),
      scansByStatus: await q(`SELECT status, count(*)::int AS n FROM scans GROUP BY status`),
      scansPerDay: await q(`SELECT to_char(date_trunc('day', created_at), 'YYYY-MM-DD') AS day, count(*)::int AS n FROM scans GROUP BY 1 ORDER BY 1 DESC LIMIT 14`),
      waitlist: (await q(`SELECT count(*)::int AS n FROM waitlist`))[0].n,
      modelCost: await q(`SELECT coalesce(sum(cost_usd),0)::float AS total, coalesce(avg(cost_usd),0)::float AS per_scan FROM scans WHERE status = 'done'`),
    };
  }

  async close() {
    await this.pool.end();
  }
}
