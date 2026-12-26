import type { Frame, Page } from 'playwright';
import type { Blocker, Observation, PageElement, SeenElement } from './types.js';

const MAX_ELEMENTS = 80;
const MAX_FRAME_ELEMENTS = 30;
// The prompt uses only the start; verification needs prices further down the page.
const MAX_TEXT = 20_000;
const CAPTCHA_FRAME = /recaptcha|hcaptcha|turnstile|challenges\.cloudflare|captcha-delivery|datadome|perimeterx|px-captcha|arkoselabs|funcaptcha/;

// Runs inside the page. Kept self-contained because Playwright serialises it.
function collect({ max, firstId }: { max: number; firstId: number }): { elements: PageElement[]; text: string; popup: boolean } {
  const selector = 'a[href], button, input:not([type=hidden]), select, textarea, [role=button], [role=link], [role=tab], [role=menuitem], [role=checkbox], [onclick]';
  const isFixed = (el: Element | null) => {
    for (let e: Element | null = el; e; e = e.parentElement ?? ((e.getRootNode() as ShadowRoot).host || null)) {
      if (getComputedStyle(e).position === 'fixed' || e.tagName === 'DIALOG') return true;
    }
    return false;
  };
  // A pop-up with a backdrop is on top everywhere: in the middle and in all four corners.
  const popup = [[0.5, 0.5], [0.02, 0.04], [0.98, 0.04], [0.02, 0.96], [0.98, 0.96]].every(([x, y]) => isFixed(document.elementFromPoint(innerWidth * x, innerHeight * y)));
  const visible = (el: Element) => {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || el.closest('[inert]')) return false;
    const s = getComputedStyle(el);
    if (s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) <= 0.05) return false;
    // Skip elements hidden under an overlay: the agent cannot click them either.
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return !popup || isFixed(el);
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
  // Long pages have more elements than fit: keep what is on screen first, like a pop-up at the end of the page.
  const candidates = all(document, selector).filter(visible);
  const onScreen = (el: Element) => {
    const r = el.getBoundingClientRect();
    return r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
  };
  const kept = [...candidates.filter(onScreen), ...candidates.filter((el) => !onScreen(el))].slice(0, max);
  for (const el of kept) {
    const id = firstId + out.length;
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
  return { elements: out, text: (document.body?.innerText || '').replace(/\s+/g, ' ').trim(), popup };
}

// Block pages often print the visitor's network address. Reports are public, so it must never reach them.
function hideAddresses() {
  const address = /\b(?:\d{1,3}\.){3}\d{1,3}\b|\b(?:[0-9a-f]{1,4}:){4,7}[0-9a-f]{1,4}\b|\b(?:[0-9a-f]{1,4}:){2,6}:[0-9a-f:]*[0-9a-f]\b/gi;
  const walk = (root: Node) => {
    const nodes = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    for (let n: Node | null = nodes.currentNode; n; n = nodes.nextNode()) {
      if (n instanceof Element && n.shadowRoot) walk(n.shadowRoot);
      if (n.nodeType === Node.TEXT_NODE && n.nodeValue && n.nodeValue.search(address) >= 0) n.nodeValue = n.nodeValue.replace(address, '[address hidden]');
    }
  };
  if (document.body) walk(document.body);
}

// Embedded frames a visitor can see and use, such as a sign-up form in a pop-up. Captchas are left alone.
async function usableFrames(page: Page): Promise<{ frame: Frame; index: number }[]> {
  const found = await Promise.all(
    page.frames().map(async (frame, index) => {
      if (frame.parentFrame() !== page.mainFrame() || CAPTCHA_FRAME.test(frame.url())) return null;
      try {
        const el = await frame.frameElement();
        const usable = await el.evaluate((node) => {
          const f = node as Element;
          const r = f.getBoundingClientRect();
          const x = r.left + r.width / 2;
          const y = r.top + r.height / 2;
          return r.width >= 120 && r.height >= 60 && document.elementFromPoint(x, y) === f;
        });
        return usable ? { frame, index } : null;
      } catch {
        return null; // The frame went away.
      }
    }),
  );
  return found.filter((f) => f !== null);
}

export async function observe(page: Page): Promise<Observation> {
  await Promise.all(page.frames().map((f) => f.evaluate(hideAddresses).catch(() => {})));
  const main = await page.evaluate(collect, { max: MAX_ELEMENTS, firstId: 1 });
  const elements = main.elements;
  const texts = [main.text];
  const frames: string[] = [];
  for (const { frame, index } of await usableFrames(page)) {
    const inner = await frame.evaluate(collect, { max: MAX_FRAME_ELEMENTS, firstId: elements.length + 1 }).catch(() => null);
    if (!inner?.elements.length) continue;
    elements.push(...inner.elements.map((e) => ({ ...e, frame: index })));
    texts.push(inner.text);
    frames.push(frame.url());
  }
  return { url: page.url(), title: await page.title(), text: texts.join(' ').slice(0, MAX_TEXT), elements, popup: main.popup, frames };
}

// Pages often rebuild their elements while the model is thinking. Maps each id the agent was given
// to the same element in a fresh observation: same tag, label and link, in the same order.
export function matchElements(before: PageElement[], now: PageElement[]): Map<number, PageElement> {
  const byKey = new Map<string, PageElement[]>();
  const key = (e: PageElement) => JSON.stringify([e.tag, e.type, e.name, e.href]);
  for (const e of now) byKey.set(key(e), [...(byKey.get(key(e)) ?? []), e]);
  const matches = new Map<number, PageElement>();
  for (const e of before) {
    const match = byKey.get(key(e))?.shift();
    if (match) matches.set(e.id, match);
  }
  return matches;
}

function boxesIn(): Record<string, [number, number, number, number]> {
  const found: Record<string, [number, number, number, number]> = {};
  const walk = (root: Document | ShadowRoot) => {
    for (const el of Array.from(root.querySelectorAll('*'))) {
      if (el.shadowRoot) walk(el.shadowRoot);
      const id = el.getAttribute('data-ar-id');
      if (!id) continue;
      const r = el.getBoundingClientRect();
      if (r.bottom <= 0 || r.right <= 0 || r.top >= innerHeight || r.left >= innerWidth) continue;
      found[id] = [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)];
    }
  };
  walk(document);
  return found;
}

// Where the offered elements are right now. Call it next to the screenshot, before the agent acts.
export async function locateSeen(page: Page, elements: PageElement[], live: Map<number, PageElement>): Promise<SeenElement[]> {
  const boxes = await page.evaluate(boxesIn);
  for (const index of new Set([...live.values()].flatMap((e) => e.frame ?? []))) {
    const frame = page.frames()[index];
    const at = await frame?.frameElement().then((el) => el.boundingBox()).catch(() => null);
    if (!frame || !at) continue;
    const inner = await frame.evaluate(boxesIn).catch(() => ({}) as ReturnType<typeof boxesIn>);
    for (const [id, [x, y, w, h]] of Object.entries(inner)) boxes[id] = [Math.round(x + at.x), Math.round(y + at.y), w, h];
  }
  return elements.flatMap((e) => {
    const box = boxes[live.get(e.id)?.id ?? 0];
    return box ? [{ id: e.id, name: e.name, box }] : [];
  });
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
