import { relative } from 'node:path';
import { TASKS, type ScanReport } from '@agentready/core';

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ESCAPES[c]);

export function renderHtml(r: ScanReport, base: string): string {
  const rel = (p?: string) => (p ? esc(relative(base, p)) : '');
  const tasks = r.tasks
    .map((t) => {
      const attempts = t.attempts
        .map((a) => {
          const strip = a.steps
            .map((s) => (s.screenshot ? `<img src="${rel(s.screenshot)}" title="${esc(`${s.index}. ${JSON.stringify(s.action)}`)}">` : ''))
            .join('');
          const failure = a.failure ? `<p>Stuck at step ${a.failure.step}: <b>${esc(a.failure.reason)}</b>, ${esc(a.failure.detail)}</p>` : '';
          const video = !a.success && a.video ? `<video controls src="${rel(a.video)}"></video>` : '';
          return `<div class="attempt ${a.success ? 'ok' : 'fail'}"><b>Attempt ${a.attempt}: ${a.success ? 'done' : 'failed'}</b> · ${a.steps.length} steps · ${(a.durationMs / 1000).toFixed(1)}s
${failure}${video}<div class="strip">${strip}</div></div>`;
        })
        .join('');
      return `<section><h2>${TASKS[t.task].title}: ${Math.round(t.completionRate * 100)}%</h2>${attempts}</section>`;
    })
    .join('');
  const blockers = r.blockers.length ? `<h3>Blockers</h3><ul>${r.blockers.map((b) => `<li>${esc(b.detail)}</li>`).join('')}</ul>` : '';
  return `<!doctype html><html><head><meta charset="utf-8"><title>Agent-Ready Score: ${esc(r.host)}</title>
<style>body{font:15px/1.5 system-ui;max-width:960px;margin:32px auto;padding:0 16px;color:#18181b}.score{font-size:56px;font-weight:700}.attempt{border-left:4px solid #16a34a;padding:8px 12px;margin:12px 0;background:#fafafa}.fail{border-color:#dc2626}.strip{display:flex;gap:6px;overflow-x:auto}.strip img{height:90px;border:1px solid #e4e4e7}video{max-width:100%;margin:8px 0}</style></head><body>
<p>Agent-Ready Score for <b>${esc(r.url)}</b></p><div class="score">${r.score.total}/100</div>
<p>Completion ${r.score.completion}/60 · Efficiency ${r.score.efficiency}/20 · Blockers ${r.score.blockers}/20 · ${esc(r.provider)}${r.model ? ` (${esc(r.model)})` : ''}</p>
${blockers}
${tasks}</body></html>`;
}
