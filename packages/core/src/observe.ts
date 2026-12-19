import type { Page } from 'playwright';
import type { Blocker, Observation, PageElement } from './types.js';

const MAX_ELEMENTS = 80;
// The prompt uses only the start; verification needs prices further down the page.
const MAX_TEXT = 20_000;

// Runs inside the page. Kept self-contained because Playwright serialises it.
function collect(max: number): { elements: PageElement[]; text: string } {
  const selector = 'a[href], button, input:not([type=hidden]), select, textarea, [role=button], [role=link], [role=tab], [role=menuitem], [role=checkbox], [onclick]';
  const visible = (el: Element) => {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const s = getComputedStyle(el);
    if (s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) <= 0.05) return false;
    // Skip elements hidden under an overlay: the agent cannot click them either.
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return true;
    const root = el.getRootNode() as Document | ShadowRoot;
    const top = root.elementFromPoint(x, y);
    return !top || el === top || el.contains(top) || top.contains(el);
  };
  const labelFor = (el: Element): string => {
    const aria = el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('placeholder') || '';
    if (aria) return aria;
    const id = el.getAttribute('id');
    if (id) {
      const label = document.querySelector(`label[for="${CSS.escape(id)}"]`);
      if (label?.textContent) return label.textContent;
    }
    const wrapping = el.closest('label');
    if (wrapping?.textContent) return wrapping.textContent;
    const alt = el.querySelector('img[alt]')?.getAttribute('alt');
    return (el as HTMLElement).innerText || alt || el.getAttribute('name') || (el as HTMLInputElement).value || '';
  };
  // Walks open shadow roots too: many sign-up forms are web components.
  const all = (root: Document | ShadowRoot, sel: string): Element[] => {
    const found = Array.from(root.querySelectorAll(sel));
    for (const host of Array.from(root.querySelectorAll('*'))) if (host.shadowRoot) found.push(...all(host.shadowRoot, sel));
    return found;
  };
  all(document, '[data-ar-id]').forEach((el) => el.removeAttribute('data-ar-id'));
  const out: PageElement[] = [];
  for (const el of all(document, selector)) {
    if (out.length >= max) break;
    if (!visible(el)) continue;
    const id = out.length + 1;
    el.setAttribute('data-ar-id', String(id));
    const input = el as HTMLInputElement;
    out.push({
      id,
      tag: el.tagName.toLowerCase(),
      role: el.getAttribute('role') || '',
      name: labelFor(el).replace(/\s+/g, ' ').trim().slice(0, 80),
      type: el.tagName === 'INPUT' ? input.type : undefined,
      href: el.getAttribute('href')?.slice(0, 120) || undefined,
      value: el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' ? input.value.slice(0, 40) || undefined : undefined,
    });
  }
  return { elements: out, text: (document.body?.innerText || '').replace(/\s+/g, ' ').trim() };
}

export async function observe(page: Page): Promise<Observation> {
  const { elements, text } = await page.evaluate(collect, MAX_ELEMENTS);
  return { url: page.url(), title: await page.title(), text: text.slice(0, MAX_TEXT), elements };
}

function scan(): Blocker[] {
  const found: Blocker[] = [];
  const html = document.documentElement.innerHTML.toLowerCase();
  const body = (document.body?.innerText || '').toLowerCase();
  const isShown = (el: Element) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 2 && r.height > 2 && s.display !== 'none' && s.visibility !== 'hidden';
  };

  const snippet = (el: Element) => el.outerHTML.replace(/\s+/g, ' ').slice(0, 160);
  const captcha =
    Array.from(document.querySelectorAll('iframe')).find((f) => /recaptcha|hcaptcha|turnstile|challenges\.cloudflare|captcha-delivery|datadome|perimeterx|px-captcha|arkoselabs|funcaptcha/.test(f.src) && isShown(f)) ||
    Array.from(document.querySelectorAll('.g-recaptcha, .h-captcha, .cf-turnstile')).find(isShown);
  const humanCheck = /verify (that )?you are (a )?human|are you a robot|i'?m not a robot|checking (if the site connection is secure|your browser)|press (&|and) hold/.exec(body) || (/^just a moment/i.test(document.title) ? ['Cloudflare "Just a moment" check'] : null);
  if (captcha || humanCheck) {
    found.push({ kind: 'captcha', detail: 'A captcha or human check is on the page', evidence: captcha ? snippet(captcha) : humanCheck![0] });
  }

  const overlays = Array.from(document.querySelectorAll('body *')).filter((el) => {
    const s = getComputedStyle(el);
    if (s.position !== 'fixed' && s.position !== 'sticky') return false;
    if (!isShown(el)) return false;
    const r = el.getBoundingClientRect();
    return r.width * r.height > window.innerWidth * window.innerHeight * 0.08;
  });
  const cookie = overlays.find((el) => /cookie|consent|gdpr|privacy preferences/i.test((el as HTMLElement).innerText || ''));
  if (cookie) {
    const r = cookie.getBoundingClientRect();
    const share = (r.width * r.height) / (window.innerWidth * window.innerHeight);
    found.push({ kind: 'cookie-wall', detail: `A cookie banner covers ${Math.round(share * 100)}% of the screen`, evidence: ((cookie as HTMLElement).innerText || '').slice(0, 160) });
  }

  // Only real dialogs count: marked as a dialog, on top of the page, with text, and no way to close.
  // Login and sign-up screens built as dialogs are the destination, not a trap.
  const isAuthPage = /sign[-_]?(up|in)|login|register|auth|account/.test(location.href.toLowerCase());
  const cx = innerWidth / 2;
  const cy = innerHeight / 2;
  const topAtCenter = document.elementFromPoint(cx, cy);
  const dialogs = Array.from(document.querySelectorAll('[aria-modal=true], dialog[open], [role=dialog]')).filter((d) => {
    if (!isShown(d)) return false;
    const r = d.getBoundingClientRect();
    if (r.width * r.height < innerWidth * innerHeight * 0.25) return false;
    if (!((d as HTMLElement).innerText || '').trim()) return false;
    // The click can land on the dialog itself or on its fixed backdrop wrapper.
    const parent = d.parentElement;
    const backdrop = parent && parent !== document.body && getComputedStyle(parent).position === 'fixed' ? parent : null;
    return !!topAtCenter && (d.contains(topAtCenter) || !!backdrop?.contains(topAtCenter));
  });
  if (!isAuthPage) {
    for (const d of dialogs) {
      if (cookie && (d === cookie || cookie.contains(d) || d.contains(cookie))) continue;
      if (d.querySelector('input[type=password]')) continue;
      const closers = Array.from(d.querySelectorAll('button, a, [role=button]')).filter((b) => {
        const label = `${b.getAttribute('aria-label') || ''} ${(b as HTMLElement).innerText || ''}`.toLowerCase();
        return /close|dismiss|no thanks|not now|skip|cancel|continue|×|✕|x$/.test(label.trim());
      });
      if (closers.length === 0) {
        found.push({ kind: 'modal-trap', detail: 'A pop-up has no clear way to close it', evidence: ((d as HTMLElement).innerText || '').replace(/\s+/g, ' ').slice(0, 160) });
        break;
      }
    }
  }

  const unlabeled = Array.from(document.querySelectorAll('button, [role=button], a[href]')).filter((el) => {
    if (!isShown(el)) return false;
    const name = `${el.getAttribute('aria-label') || ''}${el.getAttribute('title') || ''}${(el as HTMLElement).innerText || ''}${el.querySelector('img[alt]')?.getAttribute('alt') || ''}`;
    return name.trim() === '';
  });
  if (unlabeled.length > 0) {
    found.push({ kind: 'unlabeled-buttons', detail: unlabeled.length === 1 ? '1 button or link has no text label' : `${unlabeled.length} buttons or links have no text label`, count: unlabeled.length, evidence: snippet(unlabeled[0]) });
  }
  return found;
}

export async function detectBlockers(page: Page): Promise<Blocker[]> {
  try {
    const url = page.url();
    return (await page.evaluate(scan)).map((b) => ({ ...b, url }));
  } catch {
    return [];
  }
}

export function mergeBlockers(all: Blocker[]): Blocker[] {
  const byKind = new Map<string, Blocker>();
  for (const b of all) {
    const prev = byKind.get(b.kind);
    if (!prev || (b.count ?? 0) > (prev.count ?? 0)) byKind.set(b.kind, b);
  }
  return [...byKind.values()];
}
