import { mkdirSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { createProvider, DEFAULT_TASKS, scanSite, TASKS, type ScanReport, type TaskId } from '@agentready/core';
import { renderHtml } from './html.js';

const HELP = `agent-ready: can AI agents use your website?

Usage:
  agent-ready scan <url> [options]

Options:
  --provider <name>   claude-cli (default), anthropic or heuristic
  --model <id>        model for the provider (claude-cli: haiku; anthropic: claude-opus-5-5)
  --tasks <list>      comma list of ${Object.keys(TASKS).join(', ')}
  --attempts <n>      attempts per task (default 3)
  --max-steps <n>     step cap per attempt (default 30)
  --out <dir>         where to write report.json, report.html and replays (default ./agent-ready-report)
  --json              print the report as JSON
  --headed            show the browser
  --min-score <n>     exit with code 1 if the score is below n (for CI)
`;

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      provider: { type: 'string', default: 'claude-cli' },
      model: { type: 'string' },
      tasks: { type: 'string' },
      attempts: { type: 'string', default: '3' },
      'max-steps': { type: 'string', default: '30' },
      out: { type: 'string', default: 'agent-ready-report' },
      json: { type: 'boolean', default: false },
      headed: { type: 'boolean', default: false },
      'min-score': { type: 'string' },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  const [cmd, url] = positionals;
  if (values.help || cmd !== 'scan' || !url) {
    process.stdout.write(HELP);
    process.exit(values.help ? 0 : 2);
  }
  const tasks = (values.tasks?.split(',').map((t) => t.trim()) ?? DEFAULT_TASKS) as TaskId[];
  for (const t of tasks) if (!TASKS[t]) throw new Error(`Unknown task "${t}"`);

  const out = resolve(values.out!);
  mkdirSync(out, { recursive: true });
  const provider = createProvider(values.provider!, values.model);
  const log = (s: string) => {
    if (!values.json) process.stderr.write(s);
  };
  log(`Scanning ${url} with ${provider.name}${provider.model ? ` (${provider.model})` : ''}\n`);

  const report = await scanSite(url, {
    provider,
    tasks,
    attempts: Number(values.attempts),
    maxSteps: Number(values['max-steps']),
    outDir: join(out, 'replays'),
    headless: !values.headed,
    onProgress: (e) => {
      if (e.step) log('.');
      if (e.result) log(` ${TASKS[e.task].title} #${e.attempt}: ${e.result.success ? 'ok' : `failed (${e.result.failure?.reason})`}\n`);
    },
  });

  writeFileSync(join(out, 'report.html'), renderHtml(report, out));
  writeFileSync(join(out, 'report.json'), JSON.stringify(withRelativePaths(report, out), null, 2));
  if (values.json) process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  else printSummary(report, out);

  const min = values['min-score'];
  if (min !== undefined && report.score.total < Number(min)) process.exit(1);
}

// Keeps report.json portable: file paths are relative to the report folder.
function withRelativePaths(r: ScanReport, base: string): ScanReport {
  const copy = structuredClone(r);
  for (const a of copy.tasks.flatMap((t) => t.attempts)) {
    if (a.video) a.video = relative(base, a.video);
    for (const s of a.steps) if (s.screenshot) s.screenshot = relative(base, s.screenshot);
  }
  return copy;
}

function printSummary(r: ScanReport, out: string) {
  const lines = [
    '',
    `Agent-Ready Score for ${r.host}: ${r.score.total}/100`,
    `  completion ${r.score.completion}/60 · efficiency ${r.score.efficiency}/20 · blockers ${r.score.blockers}/20`,
    '',
    ...r.tasks.map((t) => {
      const fail = t.attempts.find((a) => !a.success)?.failure;
      const steps = t.avgSteps ? `, ${t.avgSteps.toFixed(1)} steps` : '';
      const stuck = fail ? `  (stuck at step ${fail.step}: ${fail.reason})` : '';
      return `  ${TASKS[t.task].title.padEnd(26)} ${Math.round(t.completionRate * 100)}% done${steps}${stuck}`;
    }),
    ...(r.blockers.length ? ['', '  Blockers:', ...r.blockers.map((b) => `   - ${b.detail}`)] : []),
    '',
    `  Model cost: $${r.costUsd.toFixed(4)}`,
    `  Report: ${join(out, 'report.html')}`,
    '',
  ];
  process.stdout.write(lines.join('\n'));
}

main().catch((e) => {
  const msg = (e as Error).message;
  if (/Executable doesn't exist|browserType\.launch/.test(msg)) {
    process.stderr.write('agent-ready: Chromium is not installed. Run: npx playwright install chromium\n');
    process.exit(1);
  }
  process.stderr.write(`agent-ready: ${msg}\n`);
  process.exit(1);
});
