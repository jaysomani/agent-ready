import type { Action, DecideInput, Decision } from '../types.js';

export const SYSTEM_PROMPT = `You are testing whether an AI agent can use a website. You control a real browser by choosing ONE action per turn.
Reply with a single JSON object and nothing else:
{"thought": "<one short sentence>", "action": <action>}
Actions:
{"kind":"click","id":N}
{"kind":"type","id":N,"text":"..."}
{"kind":"select","id":N,"value":"..."}
{"kind":"scroll","direction":"down"|"up"}
{"kind":"back"}
{"kind":"done","reason":"..."}   when the goal is reached
{"kind":"give_up","reason":"..."} when the site makes the goal impossible (for example a captcha)
Rules: only use ids from the element list. Never submit sign-up or payment forms. Dismiss cookie banners or pop-ups if they are in the way.`;

export function buildUserPrompt({ task, observation, history }: DecideInput): string {
  const elements = observation.elements
    .map((e) => {
      const bits = [`[${e.id}]`, e.tag + (e.type ? `:${e.type}` : ''), e.role && `role=${e.role}`, JSON.stringify(e.name)];
      if (e.href) bits.push(`href=${e.href}`);
      if (e.value) bits.push(`value=${JSON.stringify(e.value)}`);
      return bits.filter(Boolean).join(' ');
    })
    .join('\n');
  const past = history
    .slice(-8)
    .map((s) => `${s.index}. ${JSON.stringify(s.action)}${s.error ? ` -> ERROR: ${s.error}` : ''}`)
    .join('\n');
  return `GOAL: ${task.goal}

URL: ${observation.url}
TITLE: ${observation.title}

${observation.popup ? 'A pop-up covers the page and only its elements are listed. If it is what the goal needs, such as the sign-up form, use it. Otherwise close it.\n\n' : ''}PAGE TEXT (start):
${observation.text.slice(0, 1200)}

ELEMENTS:
${elements || '(none visible)'}

PREVIOUS ACTIONS:
${past || '(none)'}

Your JSON:`;
}

const KINDS = new Set(['click', 'type', 'select', 'scroll', 'back', 'done', 'give_up']);

export function parseDecision(raw: string): Pick<Decision, 'action' | 'thought'> {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error(`No JSON in model reply: ${raw.slice(0, 200)}`);
  const parsed = JSON.parse(raw.slice(start, end + 1));
  const action = (parsed.action ?? parsed) as Action;
  if (!action || !KINDS.has(action.kind)) throw new Error(`Unknown action: ${JSON.stringify(parsed).slice(0, 200)}`);
  if ((action.kind === 'click' || action.kind === 'type' || action.kind === 'select') && typeof action.id !== 'number') {
    action.id = Number(action.id);
  }
  return { action, thought: typeof parsed.thought === 'string' ? parsed.thought : undefined };
}
