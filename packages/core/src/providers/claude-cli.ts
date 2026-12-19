import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DecideInput, Decision, Provider } from '../types.js';
import { SYSTEM_PROMPT, buildUserPrompt, parseDecision } from './prompt.js';

export interface ClaudeCliOptions {
  bin?: string;
  model?: string;
  timeoutMs?: number;
}

// Uses the local Claude Code CLI and its existing login, so no API key is needed.
export class ClaudeCliProvider implements Provider {
  name = 'claude-cli';
  model: string;
  private bin: string;
  private timeoutMs: number;
  private cwd = mkdtempSync(join(tmpdir(), 'agentready-'));

  constructor(opts: ClaudeCliOptions = {}) {
    this.bin = opts.bin ?? process.env.AGENTREADY_CLAUDE_BIN ?? 'claude';
    this.model = opts.model ?? 'haiku';
    this.timeoutMs = opts.timeoutMs ?? 90_000;
  }

  async decide(input: DecideInput): Promise<Decision> {
    const args = ['-p', '--output-format', 'json', '--model', this.model, '--system-prompt', SYSTEM_PROMPT, '--tools', '', '--no-session-persistence', '--strict-mcp-config', '--setting-sources', ''];
    const stdout = await run(this.bin, args, buildUserPrompt(input), this.cwd, this.timeoutMs);
    const envelope = JSON.parse(stdout);
    if (envelope.is_error) throw new Error(`claude-cli: ${envelope.result ?? envelope.subtype}`);
    return { ...parseDecision(String(envelope.result ?? '')), usage: { costUsd: Number(envelope.total_cost_usd ?? 0) } };
  }
}

function run(bin: string, args: string[], stdin: string, cwd: string, timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const env = { ...process.env };
    for (const k of Object.keys(env)) if (k.startsWith('CLAUDE_CODE_') || k === 'CLAUDECODE') delete env[k];
    const child = spawn(bin, args, { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`claude-cli timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0 || out.trim().startsWith('{')) resolve(out);
      else reject(new Error(`claude-cli exited ${code}: ${err.slice(0, 300)}`));
    });
    child.stdin.end(stdin);
  });
}
