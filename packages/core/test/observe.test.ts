import { chromium, type Browser, type Page } from 'playwright';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { observe, verifyTask } from '../src/index.js';

let browser: Browser;
let page: Page;
beforeAll(async () => {
  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.addInitScript('window.__name = (f) => f;');
});
afterAll(() => browser.close());
const names = async () => (await observe(page)).elements.map((e) => e.name);
const PAGE = '<button>Top</button><div style="height:2000px"></div><button>Below</button>';
const popup = (inner: string) => `<div style="position:fixed;inset:0;background:#0008"><div style="margin:200px auto;width:400px;height:300px;background:#fff">${inner}</div></div>`;

it('lists only the pop-up when it covers the page', async () => {
  await page.setContent(PAGE);
  expect(await names()).toEqual(['Top', 'Below']);
  await page.setContent(PAGE + popup('<button>Close</button>'));
  expect(await names()).toEqual(['Close']);
});

it('keeps listing the page under a small chat widget or cookie bar', async () => {
  await page.setContent(`${PAGE}<div style="position:fixed;bottom:0;left:0;right:0;height:80px;background:#fff"><button>Accept</button></div>`);
  expect(await names()).toEqual(['Top', 'Accept', 'Below']);
});

it('skips fields the page has switched off', async () => {
  await page.setContent('<input name="email"><div inert><input type="password" name="later"></div>');
  expect(await names()).toEqual(['email']);
});

it('reads a sign-up form in an embedded frame, but not a captcha', async () => {
  await page.route('https://site.test/**', (r) => r.fulfill({ contentType: 'text/html', body: '<input type="email" placeholder="Email"><button>Continue</button>' }));
  await page.route('https://challenges.cloudflare.com/**', (r) => r.fulfill({ contentType: 'text/html', body: '<button>Verify you are human</button>' }));
  await page.setContent(PAGE + popup('<iframe src="https://site.test/signup" width="380" height="140"></iframe><iframe src="https://challenges.cloudflare.com/x" width="380" height="100"></iframe>'));
  await page.waitForLoadState('networkidle');
  const obs = await observe(page);
  expect(obs.elements.map((e) => e.name)).toEqual(['Email', 'Continue']);
  expect(verifyTask('add-to-cart', obs, new Set())).toBe(true);
  expect(verifyTask('sign-up', obs, new Set(['email']))).toBe(true);
  expect(verifyTask('sign-up', obs, new Set())).toBe(false);
});

it('accepts one pop-up form for login and sign-up, but not a login with a password', async () => {
  const form = '<input type="email" placeholder="Email"><button>Continue with email</button>';
  await page.setContent(PAGE + popup(form));
  expect(verifyTask('add-to-cart', await observe(page), new Set())).toBe(true);
  await page.setContent(PAGE + popup(`${form}<input type="password">`));
  expect(verifyTask('add-to-cart', await observe(page), new Set())).toBe(false);
});

it('hides network addresses before anything is recorded', async () => {
  await page.setContent('<p>Automated activity on your network (IP 203.0.113.42)</p><p>2001:db8:85a3:0:0:8a2e:370:7334 and 2001:db8::1</p><button>Version 5.2.1 at 10:30:15</button>');
  const obs = await observe(page);
  expect(await page.innerText('body')).not.toMatch(/203\.0|2001:/);
  expect(obs.text).toContain('[address hidden]');
  expect(obs.elements[0].name).toBe('Version 5.2.1 at 10:30:15');
});
