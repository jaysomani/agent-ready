import { TASKS } from './tasks.js';
import type { AttemptResult, Blocker, ScoreBreakdown, TaskId, TaskSummary } from './types.js';

export const WEIGHTS = { completion: 60, efficiency: 20, blockers: 20 };

const BLOCKER_PENALTY: Record<Blocker['kind'], (b: Blocker) => number> = {
  captcha: () => 8,
  'cookie-wall': () => 4,
  'modal-trap': () => 4,
  'unlabeled-buttons': (b) => Math.min(4, Math.ceil((b.count ?? 1) / 5)),
};

export function summarise(task: TaskId, attempts: AttemptResult[]): TaskSummary {
  const ok = attempts.filter((a) => a.success);
  const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);
  return {
    task,
    completionRate: attempts.length ? ok.length / attempts.length : 0,
    avgSteps: ok.length ? avg(ok.map((a) => a.steps.length)) : null,
    avgDurationMs: Math.round(avg(attempts.map((a) => a.durationMs))),
    attempts,
  };
}

export function score(tasks: TaskSummary[], blockers: Blocker[]): ScoreBreakdown {
  const n = tasks.length || 1;
  const completion = (tasks.reduce((s, t) => s + t.completionRate, 0) / n) * WEIGHTS.completion;
  const efficiency =
    (tasks.reduce((s, t) => {
      if (t.avgSteps === null) return s;
      return s + t.completionRate * Math.min(1, TASKS[t.task].humanBaselineSteps / Math.max(1, t.avgSteps));
    }, 0) / n) * WEIGHTS.efficiency;
  const penalty = blockers.reduce((s, b) => s + BLOCKER_PENALTY[b.kind](b), 0);
  const blockerScore = Math.max(0, WEIGHTS.blockers - penalty);
  const round = (x: number) => Math.round(x * 10) / 10;
  return {
    total: Math.round(completion + efficiency + blockerScore),
    completion: round(completion),
    efficiency: round(efficiency),
    blockers: round(blockerScore),
  };
}
