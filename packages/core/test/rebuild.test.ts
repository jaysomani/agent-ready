import { chromium } from 'playwright';
import { expect, it } from 'vitest';
import { runAttempt } from '../src/agent.js';
import { TASKS } from '../src/index.js';
import type { Observation, Provider } from '../src/index.js';

// More links than the agent is given, and a page that swaps every element for a copy and adds one, like React does while loading.
const html = `<body>${'<div style="height:30px"></div>'.repeat(40)}${'<a href="#x">Filler</a><br>'.repeat(90)}
<div style="position:fixed;top:0;left:0"><button onclick="document.title='clicked'">Go</button></div></body>`;

it('clicks a button the page rebuilt while the model was thinking', async () => {
  const browser = await chromium.launch();
  let title = '';
  const provider: Provider = {
    name: 'test',
    async decide({ observation, history }: { observation: Observation; history: unknown[] }) {
      if (history.length) {
        title = observation.title;
        return { action: { kind: 'give_up', reason: 'end' } };
      }
      const page = browser.contexts()[0].pages()[0];
      await page.evaluate(() => { document.body.innerHTML = '<button style="margin-left:300px">New</button>' + document.body.innerHTML.replace(/ data-ar-id="\d+"/g, ''); });
      return { action: { kind: 'click', id: observation.elements.find((e) => e.name === 'Go')!.id } };
    },
  } as Provider;
  await runAttempt({ browser, url: `data:text/html,${encodeURIComponent(html)}`, task: TASKS['find-pricing'], attempt: 1, provider, maxSteps: 3, timeoutMs: 30_000 });
  await browser.close();
  expect(title).toBe('clicked');
});
