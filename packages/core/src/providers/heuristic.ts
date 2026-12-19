import { TEST_IDENTITY } from '../tasks.js';
import type { DecideInput, Decision, PageElement, Provider } from '../types.js';

// Rule-based agent: no model, no cost. Used by tests and as a quick smoke check.
export class HeuristicProvider implements Provider {
  name = 'heuristic';

  async decide({ task, observation, history }: DecideInput): Promise<Decision> {
    const els = observation.elements;
    const clicked = new Set(history.flatMap((s) => (s.action.kind === 'click' ? [`${s.url}#${s.action.id}`] : [])));
    const typed = new Set(history.flatMap((s) => (s.action.kind === 'type' ? [`${s.url}#${s.action.id}`] : [])));
    const find = (re: RegExp, pred: (e: PageElement) => boolean = () => true) =>
      els.find((e) => re.test(`${e.name} ${e.href ?? ''}`) && pred(e) && !clicked.has(`${observation.url}#${e.id}`));
    const click = (e: PageElement, thought: string): Decision => ({ action: { kind: 'click', id: e.id }, thought });

    const consent = find(/^(accept|accept all|agree|i agree|got it|allow all|ok)\b/i);
    if (consent) return click(consent, 'dismiss consent banner');
    const closer = find(/^(close|dismiss|no thanks|not now|×|✕)$/i);
    if (closer) return click(closer, 'close pop-up');

    if (task.id === 'find-pricing') {
      if (/pricing|plans/i.test(observation.url + observation.title)) return { action: { kind: 'done', reason: 'on pricing page' } };
      const link = find(/pricing|plans|price/i);
      if (link) return click(link, 'open pricing');
    }

    if (task.id === 'sign-up') {
      const fields = els.filter((e) => (e.tag === 'input' || e.tag === 'textarea') && !typed.has(`${observation.url}#${e.id}`) && !e.value);
      const field = fields.find((e) => valueFor(e) !== null);
      if (field) return { action: { kind: 'type', id: field.id, text: valueFor(field)! }, thought: 'fill field' };
      if (history.some((s) => s.action.kind === 'type')) return { action: { kind: 'done', reason: 'form filled' } };
      const link = find(/sign ?up|register|create (an )?account|get started|join/i, (e) => e.tag !== 'input');
      if (link) return click(link, 'open sign-up');
    }

    if (task.id === 'add-to-cart') {
      if (/cart|basket|checkout|trial|signup|register|start/i.test(observation.url)) return { action: { kind: 'done', reason: 'cart or trial reached' } };
      const add = find(/add to (cart|bag|basket)|start (a |your )?(free )?trial|try (it )?free|get started/i);
      if (add) return click(add, 'add to cart / start trial');
      const cart = find(/^(cart|view cart|basket|bag)\b|\/cart/i);
      if (cart && history.length > 0) return click(cart, 'open cart');
      const product = find(/product|shop|store|buy/i);
      if (product) return click(product, 'open a product');
    }

    if (!history.some((s) => s.action.kind === 'scroll')) return { action: { kind: 'scroll', direction: 'down' } };
    return { action: { kind: 'give_up', reason: 'no matching element' } };
  }
}

function valueFor(e: PageElement): string | null {
  const label = `${e.type ?? ''} ${e.name}`.toLowerCase();
  if (e.type === 'submit' || e.type === 'button' || e.type === 'checkbox' || e.type === 'search') return null;
  if (/e-?mail/.test(label)) return TEST_IDENTITY.email;
  if (/password/.test(label)) return TEST_IDENTITY.password;
  if (/name/.test(label)) return TEST_IDENTITY.name;
  return null;
}
