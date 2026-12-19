import type { Provider } from '../types.js';
import { AnthropicProvider } from './anthropic.js';
import { ClaudeCliProvider } from './claude-cli.js';
import { HeuristicProvider } from './heuristic.js';

export { AnthropicProvider, ClaudeCliProvider, HeuristicProvider };

export function createProvider(name: string, model?: string): Provider {
  switch (name) {
    case 'heuristic':
      return new HeuristicProvider();
    case 'claude-cli':
      return new ClaudeCliProvider({ model });
    case 'anthropic':
      return new AnthropicProvider({ model });
    default:
      throw new Error(`Unknown provider "${name}". Use heuristic, claude-cli or anthropic.`);
  }
}
