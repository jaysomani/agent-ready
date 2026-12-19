import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import type { Browser } from 'playwright';
import { scanSite, TASKS, type Provider, type ScanReport } from '@agentready/core';
import { contentTypeFor, type Db, type Storage } from '@agentready/store';
import { renderOgImage } from './og.js';

export interface WorkerDeps {
  db: Db;
  storage: Storage;
  browser: Browser;
  provider: Provider;
  attempts: number;
  maxSteps: number;
  blockPrivateNetwork: boolean;
}

export async function processScan(scanId: string, d: WorkerDeps): Promise<void> {
  const scan = await d.db.getScan(scanId);
  if (!scan || scan.status === 'done') return;
  await d.db.markRunning(scanId);
  const work = await mkdtemp(join(tmpdir(), `scan-${scanId}-`));
  let steps = 0;
  let lastWrite = 0;
  try {
    const report = await scanSite(scan.url, {
      provider: d.provider,
      browser: d.browser,
      attempts: d.attempts,
      maxSteps: d.maxSteps,
      outDir: join(work, 'replays'),
      blockPrivateNetwork: d.blockPrivateNetwork,
      onProgress: (e) => {
        if (e.step) steps++;
        const now = Date.now();
        if (now - lastWrite < 1000 && !e.result) return;
        lastWrite = now;
        void d.db.setProgress(scanId, { task: TASKS[e.task].title, attempt: e.attempt, steps, message: e.result ? (e.result.success ? 'done' : `failed: ${e.result.failure?.reason}`) : undefined });
      },
    });
    await uploadArtifacts(scanId, report, d.storage);
    const ogFile = join(work, 'og.png');
    await renderOgImage(d.browser, report, ogFile);
    const ogKey = `scans/${scanId}/og.png`;
    await d.storage.put(ogKey, ogFile, 'image/png');
    await d.db.finishScan(scanId, report, ogKey);
  } catch (e) {
    await d.db.failScan(scanId, (e as Error).message);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

export async function uploadArtifacts(scanId: string, report: ScanReport, storage: Storage) {
  for (const t of report.tasks) {
    for (const a of t.attempts) {
      const prefix = `scans/${scanId}/${a.task}-${a.attempt}`;
      if (a.video) {
        const key = `${prefix}.webm`;
        // Only failures get a replay on the report page; skip uploading the rest to save storage.
        if (!a.success) await storage.put(key, a.video, 'video/webm');
        a.video = a.success ? undefined : key;
      }
      for (const s of a.steps) {
        if (!s.screenshot) continue;
        const key = `${prefix}/${basename(s.screenshot)}`;
        await storage.put(key, s.screenshot, contentTypeFor(key));
        s.screenshot = key;
      }
    }
  }
}
