import type { Browser } from 'playwright';
import { TASKS, type ScanReport } from '@agentready/core';

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ESCAPES[c]);

export function scoreColor(score: number): string {
  if (score >= 80) return '#16a34a';
  if (score >= 50) return '#d97706';
  return '#dc2626';
}

export function ogHtml(r: ScanReport): string {
  const rows = r.tasks
    .map((t) => `<div class="row"><span>${TASKS[t.task].title}</span><b style="color:${scoreColor(t.completionRate * 100)}">${Math.round(t.completionRate * 100)}%</b></div>`)
    .join('');
  return `<!doctype html><html><head><style>
body{margin:0;width:1200px;height:630px;font-family:system-ui,-apple-system,sans-serif;background:#0b0b0f;color:#fafafa;display:flex}
.l{flex:1;padding:64px;display:flex;flex-direction:column;justify-content:space-between}
.r{width:420px;padding:64px 64px 64px 0;display:flex;flex-direction:column;justify-content:center;gap:18px}
.k{font-size:26px;color:#a1a1aa}.host{font-size:56px;font-weight:700;word-break:break-all}
.score{font-size:180px;font-weight:800;line-height:1;color:${scoreColor(r.score.total)}}.score small{font-size:48px;color:#71717a}
.row{display:flex;justify-content:space-between;font-size:30px;border-bottom:1px solid #27272a;padding-bottom:12px}
</style></head><body><div class="l"><div><div class="k">Agent-Ready Score</div><div class="host">${esc(r.host)}</div></div>
<div class="score">${r.score.total}<small>/100</small></div><div class="k">Can AI agents use this website?</div></div>
<div class="r">${rows}</div></body></html>`;
}

export async function renderOgImage(browser: Browser, report: ScanReport, file: string) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  try {
    await page.setContent(ogHtml(report));
    await page.screenshot({ path: file, type: 'png' });
  } finally {
    await page.close();
  }
}
