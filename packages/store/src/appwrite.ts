import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { InputFile } from 'node-appwrite/file';
import { AppwriteException, Client, ID, Query, Storage as AwStorage, TablesDB, TablesDBIndexType, type Models } from 'node-appwrite';
import type { ScanReport } from '@agentready/core';
import { EVENT_KINDS, urlVariants, type LeaderboardRow, type ScanRow, type Stats, type Store } from './types.js';
import type { Storage } from './storage.js';

export interface AppwriteConfig {
  endpoint: string;
  projectId: string;
  apiKey: string;
  databaseId: string;
  bucketId: string;
}

export function appwriteConfigFromEnv(env = process.env): AppwriteConfig | null {
  if (!env.APPWRITE_PROJECT_ID) return null;
  if (!env.APPWRITE_API_KEY) throw new Error('APPWRITE_API_KEY is not set');
  return {
    endpoint: env.APPWRITE_ENDPOINT ?? 'https://cloud.appwrite.io/v1',
    projectId: env.APPWRITE_PROJECT_ID,
    apiKey: env.APPWRITE_API_KEY,
    databaseId: env.APPWRITE_DATABASE_ID ?? 'agentready',
    bucketId: env.APPWRITE_BUCKET_ID ?? 'files',
  };
}

function clientFor(c: AppwriteConfig) {
  return new Client().setEndpoint(c.endpoint).setProject(c.projectId).setKey(c.apiKey);
}

// Row and file IDs allow at most 36 characters, so long natural keys are hashed.
const idFor = (value: string) => createHash('sha256').update(value).digest('hex').slice(0, 32);
const urlHash = (url: string) => idFor(urlVariants(url).find((u) => !u.endsWith('/')) ?? url);
const isNotFound = (e: unknown) => e instanceof AppwriteException && e.code === 404;
const isConflict = (e: unknown) => e instanceof AppwriteException && e.code === 409;
const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();

type Row = Models.DefaultRow;

function toScan(r: Row): ScanRow {
  const date = (v: unknown) => (v ? new Date(String(v)) : null);
  return {
    id: r.$id,
    url: r.url,
    host: r.host,
    status: r.status,
    score: r.score ?? null,
    report: r.report ? JSON.parse(r.report) : null,
    progress: r.progress ? JSON.parse(r.progress) : null,
    error: r.error ?? null,
    cost_usd: r.cost_usd ?? null,
    og_key: r.og_key ?? null,
    created_at: new Date(r.$createdAt),
    started_at: date(r.started_at),
    finished_at: date(r.finished_at),
  };
}

export class AppwriteStore implements Store {
  private db: TablesDB;
  private dbId: string;

  constructor(config = appwriteConfigFromEnv()) {
    if (!config) throw new Error('APPWRITE_PROJECT_ID is not set');
    this.db = new TablesDB(clientFor(config));
    this.dbId = config.databaseId;
  }

  // Schema is created once by `npm run appwrite:setup`, so the web key needs no schema scopes.
  async migrate() {}

  private list(tableId: string, queries: string[], total = false) {
    return this.db.listRows({ databaseId: this.dbId, tableId, queries, total });
  }

  private async count(tableId: string, queries: string[]) {
    return (await this.list(tableId, [...queries, Query.limit(1), Query.select(['$id'])], true)).total;
  }

  private update(tableId: string, rowId: string, data: Record<string, unknown>) {
    return this.db.updateRow({ databaseId: this.dbId, tableId, rowId, data });
  }

  private async *all(tableId: string, queries: string[]) {
    let cursor: string | undefined;
    for (;;) {
      const page = await this.list(tableId, [...queries, Query.limit(100), ...(cursor ? [Query.cursorAfter(cursor)] : [])]);
      yield* page.rows;
      if (page.rows.length < 100) return;
      cursor = page.rows[page.rows.length - 1].$id;
    }
  }

  async createScan(url: string, host: string, ipHash: string | null) {
    const row = await this.db.createRow({
      databaseId: this.dbId,
      tableId: 'scans',
      rowId: ID.unique(),
      data: { url, url_hash: urlHash(url), host, status: 'queued', ip_hash: ipHash, attempts: 0 },
    });
    return toScan(row);
  }

  async getScan(id: string) {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,35}$/.test(id)) return null;
    try {
      return toScan(await this.db.getRow({ databaseId: this.dbId, tableId: 'scans', rowId: id }));
    } catch (e) {
      if (isNotFound(e)) return null;
      throw e;
    }
  }

  async recentScan(url: string, hours = 24) {
    const { rows } = await this.list('scans', [Query.equal('url_hash', urlHash(url)), Query.orderDesc('$createdAt'), Query.limit(3)]);
    const cutoff = Date.parse(hoursAgo(hours));
    const hit = rows.find((r) => r.status === 'queued' || r.status === 'running' || (r.status === 'done' && Date.parse(r.finished_at) > cutoff));
    return hit ? toScan(hit) : null;
  }

  async latestForHost(host: string) {
    try {
      const s = await this.db.getRow({ databaseId: this.dbId, tableId: 'sites', rowId: idFor(host) });
      return { id: s.scan_id, url: s.url, host: s.host, status: 'done', score: s.score, report: null, progress: null, error: null, cost_usd: null, og_key: null, created_at: new Date(s.$createdAt), started_at: null, finished_at: new Date(s.finished_at) } satisfies ScanRow;
    } catch (e) {
      if (isNotFound(e)) return null;
      throw e;
    }
  }

  scansByIpSince(ipHash: string, hours: number) {
    return this.count('scans', [Query.equal('ip_hash', ipHash), Query.greaterThan('$createdAt', hoursAgo(hours))]);
  }

  async queuePosition(id: string) {
    const scan = await this.getScan(id);
    if (!scan) return 0;
    return this.count('scans', [Query.equal('status', ['queued', 'running']), Query.lessThan('$createdAt', scan.created_at.toISOString())]);
  }

  // Not atomic: run one worker process per project (it can still scan several sites at once).
  async claimNext() {
    const { rows } = await this.list('scans', [Query.equal('status', 'queued'), Query.orderAsc('$createdAt'), Query.limit(1)]);
    if (!rows[0]) return null;
    const row = await this.update('scans', rows[0].$id, { status: 'running', started_at: new Date().toISOString(), attempts: (rows[0].attempts ?? 0) + 1 });
    return toScan(row);
  }

  async requeueStale(minutes: number) {
    let n = 0;
    for await (const r of this.all('scans', [Query.equal('status', 'running'), Query.lessThan('started_at', new Date(Date.now() - minutes * 60_000).toISOString())])) {
      const retry = (r.attempts ?? 0) < 2;
      await this.update('scans', r.$id, retry ? { status: 'queued' } : { status: 'failed', error: 'Worker stopped during the scan', finished_at: new Date().toISOString() });
      n++;
    }
    return n;
  }

  async setProgress(id: string, progress: ScanRow['progress']) {
    await this.update('scans', id, { progress: progress ? JSON.stringify(progress) : null });
  }

  async finishScan(id: string, report: ScanReport, ogKey: string | null) {
    // The report's own time, so imported reports keep the day they were tested.
    const finished_at = report.finishedAt;
    await this.update('scans', id, { status: 'done', report: JSON.stringify(report), score: report.score.total, cost_usd: report.costUsd, og_key: ogKey, finished_at, progress: null });
    await this.db.upsertRow({
      databaseId: this.dbId,
      tableId: 'sites',
      rowId: idFor(report.host),
      data: { host: report.host, scan_id: id, url: report.url, score: report.score.total, finished_at },
    });
  }

  async failScan(id: string, error: string) {
    await this.update('scans', id, { status: 'failed', error: error.slice(0, 1000), finished_at: new Date().toISOString() });
  }

  async leaderboard(limit = 100): Promise<LeaderboardRow[]> {
    const { rows } = await this.list('sites', [Query.orderDesc('score'), Query.limit(Math.min(limit, 500))]);
    return rows.map((s) => ({ id: s.scan_id, host: s.host, url: s.url, score: s.score, finished_at: new Date(s.finished_at) }));
  }

  async addWaitlist(email: string, source: string | null) {
    const e = email.toLowerCase();
    try {
      await this.db.createRow({ databaseId: this.dbId, tableId: 'waitlist', rowId: idFor(e), data: { email: e, source } });
    } catch (err) {
      if (!isConflict(err)) throw err;
    }
  }

  async track(kind: string, path: string | null, meta: Record<string, unknown> | null = null) {
    await this.db.createRow({ databaseId: this.dbId, tableId: 'events', rowId: ID.unique(), data: { kind, path: path?.slice(0, 512) ?? null, meta: meta ? JSON.stringify(meta) : null } });
  }

  // Counts with `total` so the admin page reads a handful of rows, not every event.
  async stats(): Promise<Stats> {
    const week = hoursAgo(24 * 7);
    const eventsLast7Days = await Promise.all(EVENT_KINDS.map(async (kind) => ({ kind, n: await this.count('events', [Query.equal('kind', kind), Query.greaterThan('$createdAt', week)]) })));
    const scansByStatus = await Promise.all(['queued', 'running', 'done', 'failed'].map(async (status) => ({ status, n: await this.count('scans', [Query.equal('status', status)]) })));
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const scansPerDay = await Promise.all(
      Array.from({ length: 14 }, async (_, i) => {
        const from = new Date(today.getTime() - i * 86_400_000);
        const to = new Date(from.getTime() + 86_400_000);
        return { day: from.toISOString().slice(0, 10), n: await this.count('scans', [Query.greaterThanEqual('$createdAt', from.toISOString()), Query.lessThan('$createdAt', to.toISOString())]) };
      }),
    );
    let total = 0;
    let done = 0;
    for await (const r of this.all('scans', [Query.equal('status', 'done'), Query.select(['$id', 'cost_usd'])])) {
      total += r.cost_usd ?? 0;
      done++;
    }
    return {
      eventsLast7Days: eventsLast7Days.filter((e) => e.n > 0).sort((a, b) => b.n - a.n),
      scansByStatus: scansByStatus.filter((s) => s.n > 0),
      scansPerDay: scansPerDay.filter((d) => d.n > 0),
      waitlist: await this.count('waitlist', []),
      modelCost: [{ total, per_scan: done ? total / done : 0 }],
    };
  }

  async close() {}
}

export class AppwriteStorage implements Storage {
  private storage: AwStorage;
  private bucketId: string;

  constructor(config = appwriteConfigFromEnv()) {
    if (!config) throw new Error('APPWRITE_PROJECT_ID is not set');
    this.storage = new AwStorage(clientFor(config));
    this.bucketId = config.bucketId;
  }

  async put(key: string, file: string) {
    const fileId = idFor(key);
    const upload = () => this.storage.createFile({ bucketId: this.bucketId, fileId, file: InputFile.fromPath(file, key.split('/').pop() ?? fileId) });
    try {
      await upload();
    } catch (e) {
      if (!isConflict(e)) throw e;
      await this.storage.deleteFile({ bucketId: this.bucketId, fileId });
      await upload();
    }
  }

  async get(key: string) {
    try {
      const buf = Buffer.from(await this.storage.getFileDownload({ bucketId: this.bucketId, fileId: idFor(key) }));
      return { body: Readable.from(buf), size: buf.length };
    } catch (e) {
      if (isNotFound(e)) return null;
      throw e;
    }
  }
}

type ColumnSpec =
  | { key: string; type: 'varchar'; size: number; required?: boolean }
  | { key: string; type: 'text' | 'longtext' | 'datetime' | 'float'; required?: boolean }
  | { key: string; type: 'integer'; required?: boolean; xdefault?: number };

const SCHEMA: { id: string; name: string; columns: ColumnSpec[]; indexes: { key: string; columns: string[]; unique?: boolean }[] }[] = [
  {
    id: 'scans',
    name: 'Scans',
    columns: [
      { key: 'url', type: 'varchar', size: 2048, required: true },
      { key: 'url_hash', type: 'varchar', size: 64, required: true },
      { key: 'host', type: 'varchar', size: 255, required: true },
      { key: 'status', type: 'varchar', size: 16, required: true },
      { key: 'score', type: 'integer' },
      { key: 'report', type: 'longtext' },
      { key: 'progress', type: 'text' },
      { key: 'error', type: 'text' },
      { key: 'cost_usd', type: 'float' },
      { key: 'og_key', type: 'varchar', size: 255 },
      { key: 'ip_hash', type: 'varchar', size: 64 },
      { key: 'attempts', type: 'integer', xdefault: 0 },
      { key: 'started_at', type: 'datetime' },
      { key: 'finished_at', type: 'datetime' },
    ],
    indexes: [
      { key: 'by_url', columns: ['url_hash'] },
      { key: 'by_status', columns: ['status'] },
      { key: 'by_ip', columns: ['ip_hash'] },
    ],
  },
  {
    id: 'sites',
    name: 'Sites (latest score per host)',
    columns: [
      { key: 'host', type: 'varchar', size: 255, required: true },
      { key: 'scan_id', type: 'varchar', size: 36, required: true },
      { key: 'url', type: 'varchar', size: 2048, required: true },
      { key: 'score', type: 'integer', required: true },
      { key: 'finished_at', type: 'datetime', required: true },
    ],
    indexes: [{ key: 'by_score', columns: ['score'] }],
  },
  {
    id: 'waitlist',
    name: 'Waitlist',
    columns: [
      { key: 'email', type: 'varchar', size: 320, required: true },
      { key: 'source', type: 'varchar', size: 100 },
    ],
    indexes: [],
  },
  {
    id: 'events',
    name: 'Events',
    columns: [
      { key: 'kind', type: 'varchar', size: 32, required: true },
      { key: 'path', type: 'varchar', size: 512 },
      { key: 'meta', type: 'text' },
    ],
    indexes: [{ key: 'by_kind', columns: ['kind'] }],
  },
];

// Idempotent: creates whatever is missing, so it is safe to run again after a schema change.
export async function setupAppwrite(config: AppwriteConfig, log: (m: string) => void = console.log) {
  const client = clientFor(config);
  const db = new TablesDB(client);
  const storage = new AwStorage(client);
  const databaseId = config.databaseId;
  const ignoreConflict = async (what: string, fn: () => Promise<unknown>) => {
    try {
      await fn();
      log(`created ${what}`);
    } catch (e) {
      if (!isConflict(e)) throw e;
    }
  };

  // At the plan's limit, creating one that exists fails with 403 instead of 409, so look first.
  const createIfMissing = async (what: string, get: () => Promise<unknown>, create: () => Promise<unknown>) => {
    try {
      await get();
    } catch (e) {
      if (!isNotFound(e)) throw e;
      await ignoreConflict(what, create);
    }
  };

  await createIfMissing(
    `database ${databaseId}`,
    () => db.get({ databaseId }),
    () => db.create({ databaseId, name: 'Agent Ready' }),
  );
  for (const t of SCHEMA) {
    const tableId = t.id;
    await ignoreConflict(`table ${tableId}`, () => db.createTable({ databaseId, tableId, name: t.name, permissions: [], rowSecurity: false }));
    for (const c of t.columns) {
      const base = { databaseId, tableId, key: c.key, required: c.required ?? false };
      await ignoreConflict(`column ${tableId}.${c.key}`, () => {
        switch (c.type) {
          case 'varchar': return db.createVarcharColumn({ ...base, size: c.size });
          case 'text': return db.createTextColumn(base);
          case 'longtext': return db.createLongtextColumn(base);
          case 'integer': return db.createIntegerColumn({ ...base, xdefault: c.required ? undefined : c.xdefault });
          case 'float': return db.createFloatColumn(base);
          case 'datetime': return db.createDatetimeColumn(base);
        }
      });
    }
    // Indexes can only be built once their columns finish processing.
    for (let i = 0; i < 60; i++) {
      const { columns } = await db.listColumns({ databaseId, tableId });
      const pending = (columns as { key: string; status: string }[]).filter((c) => c.status !== 'available');
      if (pending.some((c) => c.status === 'failed' || c.status === 'stuck')) throw new Error(`Column failed in ${tableId}: ${pending.map((c) => c.key).join(', ')}`);
      if (pending.length === 0) break;
      await new Promise((r) => setTimeout(r, 1000));
    }
    for (const ix of t.indexes) {
      await ignoreConflict(`index ${tableId}.${ix.key}`, () =>
        db.createIndex({ databaseId, tableId, key: ix.key, type: ix.unique ? TablesDBIndexType.Unique : TablesDBIndexType.Key, columns: ix.columns }),
      );
    }
  }
  await createIfMissing(`bucket ${config.bucketId}`, () => storage.getBucket({ bucketId: config.bucketId }), () =>
    storage.createBucket({
      bucketId: config.bucketId,
      name: 'Agent Ready files',
      permissions: [],
      fileSecurity: false,
      maximumFileSize: 30 * 1024 * 1024,
      allowedFileExtensions: ['png', 'jpg', 'webm', 'json'],
    }),
  );
}
