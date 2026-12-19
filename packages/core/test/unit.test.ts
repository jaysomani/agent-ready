import { describe, expect, it } from 'vitest';
import { isPublicHost, normalizeUrl, parseDecision, score, summarise, verifyTask, AnthropicProvider, TASKS } from '../src/index.js';
import type { AttemptResult, Observation } from '../src/index.js';

const attempt = (success: boolean, steps: number): AttemptResult => ({
  task: 'find-pricing',
  attempt: 1,
  success,
  steps: Array.from({ length: steps }, (_, i) => ({ index: i + 1, url: 'x', action: { kind: 'scroll', direction: 'down' } })),
  durationMs: 1000,
  costUsd: 0,
});

describe('scoring', () => {
  it('gives 100 when every task passes at human speed with no blockers', () => {
    const tasks = [summarise('find-pricing', [attempt(true, 2), attempt(true, 2)])];
    expect(score(tasks, [])).toEqual({ total: 100, completion: 60, efficiency: 20, blockers: 20 });
  });

  it('gives 0 completion and efficiency when nothing passes', () => {
    const s = score([summarise('find-pricing', [attempt(false, 30)])], [{ kind: 'captcha', detail: '' }]);
    expect(s).toEqual({ total: 12, completion: 0, efficiency: 0, blockers: 12 });
  });

  it('scales efficiency by steps against the human baseline', () => {
    const s = score([summarise('find-pricing', [attempt(true, 4)])], []);
    expect(s.efficiency).toBe(10);
  });

  it('caps the unlabeled-buttons penalty and never goes below zero', () => {
    const s = score([], [
      { kind: 'captcha', detail: '' },
      { kind: 'cookie-wall', detail: '' },
      { kind: 'modal-trap', detail: '' },
      { kind: 'unlabeled-buttons', detail: '', count: 500 },
    ]);
    expect(s.blockers).toBe(0);
  });
});

describe('parseDecision', () => {
  it('reads JSON wrapped in prose or code fences', () => {
    const d = parseDecision('Sure!\n```json\n{"thought":"go","action":{"kind":"click","id":"4"}}\n```');
    expect(d).toEqual({ thought: 'go', action: { kind: 'click', id: 4 } });
  });
  it('rejects unknown actions', () => {
    expect(() => parseDecision('{"action":{"kind":"hack"}}')).toThrow(/Unknown action/);
  });
  it('rejects replies with no JSON', () => {
    expect(() => parseDecision('I cannot help')).toThrow(/No JSON/);
  });
});

describe('urls', () => {
  it('adds https and drops trailing slash and hash', () => {
    expect(normalizeUrl('Example.com/#top')).toBe('https://example.com');
    expect(normalizeUrl('https://a.io/pricing?x=1')).toBe('https://a.io/pricing?x=1');
  });
  it('refuses non-http schemes', () => {
    expect(() => normalizeUrl('file:///etc/passwd')).toThrow();
  });
  it('flags private hosts', () => {
    for (const u of ['http://localhost:3000', 'http://127.0.0.1', 'http://10.0.0.5', 'http://192.168.1.1', 'http://169.254.169.254', 'http://db.internal']) {
      expect(isPublicHost(u), u).toBe(false);
    }
    expect(isPublicHost('https://stripe.com')).toBe(true);
  });
});

describe('verifyTask', () => {
  const obs = (o: Partial<Observation>): Observation => ({ url: 'https://a.io', title: '', text: '', elements: [], ...o });
  it('needs a pricing page with prices', () => {
    expect(verifyTask('find-pricing', obs({ url: 'https://a.io/pricing', text: 'Pro $12 / month' }), new Set())).toBe(true);
    expect(verifyTask('find-pricing', obs({ url: 'https://a.io/pricing', text: 'Enterprise: contact sales' }), new Set())).toBe(true);
    expect(verifyTask('find-pricing', obs({ url: 'https://a.io/pricing', text: 'Loading…' }), new Set())).toBe(false);
    expect(verifyTask('find-pricing', obs({ url: 'https://a.io/', text: 'Pricing Sign up Start free trial' }), new Set())).toBe(false);
    expect(verifyTask('find-pricing', obs({ url: 'https://a.io/blog', text: '$12' }), new Set())).toBe(false);
  });
  it('needs filled email plus password or name for sign-up', () => {
    const page = obs({ title: 'Create your account', elements: [{ id: 1, tag: 'input', role: '', name: 'Email', type: 'email' }, { id: 2, tag: 'input', role: '', name: 'Password', type: 'password' }] });
    expect(verifyTask('sign-up', page, new Set(['email']))).toBe(false);
    expect(verifyTask('sign-up', page, new Set(['email', 'password']))).toBe(true);
  });
  it('accepts plain text email boxes, like Supabase and Asana use', () => {
    const page = obs({ url: 'https://supabase.com/dashboard/sign-up', elements: [{ id: 6, tag: 'input', role: '', name: 'you@example.com', type: 'text' }, { id: 7, tag: 'input', role: '', name: '••••', type: 'password' }] });
    expect(verifyTask('sign-up', page, new Set(['email', 'password']))).toBe(true);
  });
  it('accepts email-first sign-up once the email is filled', () => {
    const page = obs({ url: 'https://a.io/signup', elements: [{ id: 1, tag: 'input', role: '', name: 'Email address', type: 'email' }] });
    expect(verifyTask('sign-up', page, new Set())).toBe(false);
    const newsletter = obs({ text: 'Join our newsletter. Sign up for tips.', elements: [...page.elements, { id: 2, tag: 'button', role: '', name: 'Subscribe' }] });
    expect(verifyTask('sign-up', newsletter, new Set(['email']))).toBe(false);
    expect(verifyTask('sign-up', page, new Set(['email']))).toBe(true);
  });
});

describe('AnthropicProvider', () => {
  it('sends the prompt, enables fallback on Opus, and prices the reply', async () => {
    let sent: Record<string, unknown> = {};
    const client = {
      beta: {
        messages: {
          create: async (p: Record<string, unknown>) => {
            sent = p;
            return { model: 'claude-opus-5-5', stop_reason: 'end_turn', content: [{ type: 'text', text: '{"action":{"kind":"scroll","direction":"down"}}' }], usage: { input_tokens: 1000, output_tokens: 100 } };
          },
        },
      },
    };
    const p = new AnthropicProvider({ client: client as never });
    const d = await p.decide({ task: TASKS['find-pricing'], observation: { url: 'https://a.io', title: 'A', text: '', elements: [] }, history: [] });
    expect(d.action).toEqual({ kind: 'scroll', direction: 'down' });
    expect(d.usage?.costUsd).toBeCloseTo((1000 * 4 + 100 * 20) / 1e6);
    expect(sent.model).toBe('claude-opus-5-5');
    expect(sent.fallbacks).toBe('default');
  });

  it('turns a refusal into an error', async () => {
    const client = { beta: { messages: { create: async () => ({ stop_reason: 'refusal', content: [], usage: { input_tokens: 1, output_tokens: 0 } }) } } };
    const p = new AnthropicProvider({ client: client as never });
    await expect(p.decide({ task: TASKS['find-pricing'], observation: { url: 'x', title: '', text: '', elements: [] }, history: [] })).rejects.toThrow(/declined/);
  });
});
