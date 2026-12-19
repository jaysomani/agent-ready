// Loads CLI reports (launch-results/<site>/report.json) into the database and storage,
// so the public leaderboard starts with the hand-run sites. Usage: tsx src/import.ts <dir>
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { chromium } from 'playwright';
import type { ScanReport } from '@agentready/core';
import { createStore, storageFromEnv } from '@agentready/store';
import { renderOgImage } from './og.js';
import { uploadArtifacts } from './process.js';

const dir = resolve(process.argv[2] ?? 'launch-results');
const db = createStore();
await db.migrate();
const storage = storageFromEnv();
const browser = await chromium.launch();
const work = await mkdtemp(join(tmpdir(), 'import-'));
let n = 0;
try {
  for (const site of readdirSync(dir)) {
    const file = join(dir, site, 'report.json');
    if (!existsSync(file)) continue;
    const report = JSON.parse(readFileSync(file, 'utf8')) as ScanReport;
    localisePaths(report, join(dir, site));
    const scan = await db.createScan(report.url, report.host, null);
    await uploadArtifacts(scan.id, report, storage);
    const og = join(work, `${scan.id}.png`);
    await renderOgImage(browser, report, og);
    const ogKey = `scans/${scan.id}/og.png`;
    await storage.put(ogKey, og, 'image/png');
    await db.finishScan(scan.id, report, ogKey);
    console.log(`${report.host.padEnd(20)} ${report.score.total}  /r/${scan.id}`);
    n++;
  }
} finally {
  await browser.close();
  await rm(work, { recursive: true, force: true });
  await db.close();
}
console.log(`Imported ${n} reports from ${dir}`);

// Reports store paths relative to their folder; older ones have absolute paths from another location.
function localisePaths(report: ScanReport, siteDir: string) {
  const fix = (p: string) => {
    if (!isAbsolute(p)) return join(siteDir, p);
    if (existsSync(p)) return p;
    const i = p.indexOf('/replays/');
    return i >= 0 ? join(siteDir, p.slice(i + 1)) : p;
  };
  for (const a of report.tasks.flatMap((t) => t.attempts)) {
    if (a.video) a.video = fix(a.video);
    for (const s of a.steps) if (s.screenshot) s.screenshot = fix(s.screenshot);
  }
}
