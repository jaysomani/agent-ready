import type { AttemptResult, SeenElement } from '@agentready/core';

export interface ReplayFrame {
  image: string;
  text: string;
  /** What the agent could see on this screen. Empty for reports made before this was recorded. */
  seen: SeenElement[];
  /** The element it clicked or typed into. */
  target: number | null;
}

/** One attempt, ready to be played on the stage. */
export interface Run {
  key: string;
  label: string;
  task: string;
  success: boolean;
  reason: string | null;
  frames: ReplayFrame[];
  score?: number | null;
  href?: string;
}

const MAX_CARD_FRAMES = 8;

// Thoughts mention the element numbers the agent was given; readers never see those numbers.
export function cleanThought(thought: string, max = 130): string {
  const text = thought
    .replace(/\s*[([](?:(?:id|element)s? )?\[?\d+\]?[)\]]/gi, '')
    .replace(/\s+(?:at|with|on) (?:id|element) \d+/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length <= max) return text;
  return `${text.slice(0, max).replace(/\s+\S*$/, '').replace(/[,;:.]$/, '')}…`;
}

export function toFrames(attempt: AttemptResult, short = false): ReplayFrame[] {
  const steps = attempt.steps.filter((s) => s.screenshot);
  // Keep the start and the end of a long run: the end shows where it got stuck.
  const kept = short && steps.length > MAX_CARD_FRAMES ? [...steps.slice(0, 3), ...steps.slice(3 - MAX_CARD_FRAMES)] : steps;
  return kept.map((s) => ({
    image: `/files/${s.screenshot}`,
    text: cleanThought(s.thought ?? '', short ? 130 : 220),
    seen: s.seen ?? [],
    target: 'id' in s.action ? s.action.id : null,
  }));
}
