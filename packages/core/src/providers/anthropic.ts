import Anthropic from '@anthropic-ai/sdk';
import type { DecideInput, Decision, Provider } from '../types.js';
import { SYSTEM_PROMPT, buildUserPrompt, parseDecision } from './prompt.js';

// USD per million tokens [input, output]. Update when prices change.
const PRICES: Record<string, [number, number]> = {
  'claude-opus-5-5': [4, 20],
  'claude-sonnet-5-5': [2, 10],
  'claude-haiku-5-5': [0.1, 0.5],
};

export interface AnthropicOptions {
  model?: string;
  client?: Pick<Anthropic, 'beta'>;
}

export class AnthropicProvider implements Provider {
  name = 'anthropic';
  model: string;
  private client: Pick<Anthropic, 'beta'>;

  constructor(opts: AnthropicOptions = {}) {
    this.model = opts.model ?? 'claude-opus-5-5';
    // Zero-arg client reads ANTHROPIC_API_KEY or an `ant auth login` profile.
    this.client = opts.client ?? new Anthropic();
  }

  async decide(input: DecideInput): Promise<Decision> {
    const params = {
      model: this.model,
      max_tokens: 16000,
      system: SYSTEM_PROMPT,
      output_config: { effort: 'low' },
      messages: [{ role: 'user', content: buildUserPrompt(input) }],
      // Opus/Sonnet 5.5 only: re-run on a fallback model if the first one refuses.
      ...(/opus|sonnet/.test(this.model) ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } : {}),
    };
    const res = await this.client.beta.messages.create(params as unknown as Anthropic.Beta.MessageCreateParamsNonStreaming);
    if (res.stop_reason === 'refusal') throw new Error('anthropic: the model declined this step');
    const text = res.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
    return { ...parseDecision(text), usage: { costUsd: costOf(res.model ?? this.model, res.usage) } };
  }
}

function costOf(model: string, u: { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null }): number {
  const [pin, pout] = PRICES[model] ?? PRICES['claude-opus-5-5'];
  const input = u.input_tokens + (u.cache_creation_input_tokens ?? 0) * 1.25 + (u.cache_read_input_tokens ?? 0) * 0.1;
  return (input * pin + u.output_tokens * pout) / 1_000_000;
}
