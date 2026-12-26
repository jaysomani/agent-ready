import type { AttemptResult, ScanReport } from '@agentready/core';
import type { LeaderboardRow } from '@agentready/store';
import { toFrames, type ReplayFrame } from '../../shared/utils/replay';

export interface SiteCard {
  id: string;
  host: string;
  score: number | null;
  testedAt: string;
  tasks: { task: string; passed: number; attempts: number }[];
  replay: { task: string; success: boolean; reason: string | null; steps: number; frames: ReplayFrame[] } | null;
}

// The most telling attempt: a failure on the weakest task, or a finished sign-up when nothing failed.
function pickAttempt(report: ScanReport): AttemptResult | undefined {
  const shown = (a: AttemptResult) => a.steps.some((s) => s.screenshot);
  const weakest = [...report.tasks].sort((a, b) => a.completionRate - b.completionRate)[0];
  const failed = weakest?.attempts.find((a) => !a.success && a.failure?.reason !== 'provider-error' && shown(a));
  if (failed) return failed;
  const attempts = report.tasks.flatMap((t) => t.attempts).filter((a) => a.success && shown(a));
  return attempts.find((a) => a.task === 'sign-up') ?? attempts[0];
}

export function toCard(row: LeaderboardRow, report: ScanReport | null): SiteCard {
  const attempt = report ? pickAttempt(report) : undefined;
  return {
    id: row.id,
    host: row.host,
    score: row.score,
    testedAt: report?.finishedAt ?? new Date(row.finished_at ?? Date.now()).toISOString(),
    tasks: report?.tasks.map((t) => ({ task: t.task, passed: t.attempts.filter((a) => a.success).length, attempts: t.attempts.length })) ?? [],
    replay: attempt
      ? {
          task: attempt.task,
          success: attempt.success,
          reason: attempt.failure?.reason ?? null,
          steps: attempt.steps.length,
          frames: toFrames(attempt, true),
        }
      : null,
  };
}
