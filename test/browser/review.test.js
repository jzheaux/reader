import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { findBrowser } from '../../src/browser.js';
import { createServer, listenLive } from '../../src/server.js';
import { browserTests } from './browser.js';

// What a reviewer's page keeps in sight, which only a browser can say.
/* global document, requestAnimationFrame */

const opts = { skip: browserTests(), timeout: 120000 };

/** A live page of `body`, open in a window of `size`, `keys` in its front matter: Playwright's page. */
async function livePage(t, body, { keys = '', size }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'reader-review-'));
  fs.writeFileSync(path.join(root, 'story.maria.md'), `---\nreviewer m: Maria\nmode: commenting, filling\nlive-until: 2099-01-01\n${keys}---\n\n${body}`);
  const made = createServer({ root, writer: 'Josh' });
  await new Promise((r) => made.server.listen(0, '127.0.0.1', r));
  await listenLive(made);
  const browser = await chromium.launch({ executablePath: findBrowser() });
  t.after(async () => {
    await browser.close();
    made.server.close();
    made.server.closeAllConnections();
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });
  const link = await fetch(`http://127.0.0.1:${made.server.address().port}/api/live-link`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: 'story.maria.md' }) });
  const page = await browser.newPage({ viewport: size });
  await page.goto((await link.json()).url);
  await page.locator('.gm-compose-add').waitFor({ state: 'attached' });
  return page;
}

/** What has the keyboard, by its class or its words, and whether its middle shows. */
const focused = (page) => page.evaluate(() => {
  const el = document.activeElement;
  const r = el.getBoundingClientRect();
  const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
  return { is: el.className || el.textContent, shows: at === el || el.contains(at) };
});

test('the review bar never hides what has the keyboard, though it has grown to say what couldn\'t be sent (gh-325)', opts, async (t) => {
  const page = await livePage(t, Array.from({ length: 12 }, (_, i) => `A paragraph with [link ${i}](https://example.org/${i}) in it.\n\n- [ ] Box ${i}\n`).join('\n'), { size: { width: 640, height: 450 } });
  await page.route('**/changes', (r) => r.abort());
  await page.locator('input[type=checkbox]').first().click();
  await page.locator('.rv-said', { hasText: 'reached' }).waitFor();
  const seen = [];
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    await page.evaluate(() => new Promise((r) => { requestAnimationFrame(() => r()); }));
    seen.push(await focused(page));
  }
  assert.ok(seen.filter((s) => /^link/.test(s.is)).length > 5, 'it went through the page');
  assert.deepEqual(seen.filter((s) => !s.shows && /^link|task-box/.test(s.is)), []);
});

/** A site for a page to be about, on a port of its own: its address. */
async function site(t) {
  const server = http.createServer((req, res) => res.setHeader('Content-Type', 'text/html').end('<p>The site.</p>'));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  return `http://127.0.0.1:${server.address().port}`;
}

test('on a narrow window, the site beside the page takes the keyboard while it covers the page, and Hide gives it back to the link (gh-354)', opts, async (t) => {
  const at = await site(t);
  const page = await livePage(t, `The dog, [here](${at}/dog).\n\n- [ ] A box\n`, { keys: `beside: ${at}/\n`, size: { width: 640, height: 700 } });
  await page.locator('a', { hasText: 'here' }).press('Enter');
  assert.deepEqual(await focused(page), { is: 'rv-beside-hide', shows: true });
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab');
  assert.equal(await page.evaluate(() => document.activeElement === document.body || !document.body.contains(document.activeElement)), true, 'nothing under it is reached');
  await page.locator('.rv-beside-hide').press('Enter');
  assert.deepEqual(await focused(page), { is: 'here', shows: true });
  await page.locator('.rv-site').press('Enter');
  assert.deepEqual(await focused(page), { is: 'rv-beside-hide', shows: true });
  await page.keyboard.press('Enter');
  assert.deepEqual(await focused(page), { is: 'rv-who rv-site', shows: true });
});

test('the site beside the page is made wider or narrower by a press, and stays as it was left (gh-354)', opts, async (t) => {
  const at = await site(t);
  const page = await livePage(t, 'The dog.\n', { keys: `beside: ${at}/\n`, size: { width: 1000, height: 700 } });
  const width = async () => Math.round((await page.locator('.rv-beside').boundingBox()).width);
  const by = (name) => page.getByRole('button', { name: `Make the site ${name}` });
  assert.equal(await width(), 500);
  await by('wider').click();
  assert.equal(await width(), 600);
  for (let i = 0; i < 5; i++) await by('narrower').press('Enter');
  assert.equal(await width(), 250, 'no narrower than a quarter');
  assert.equal(await by('narrower').getAttribute('aria-disabled'), 'true');
  assert.equal(await page.evaluate(() => document.activeElement.title), 'Make the site narrower', 'the keyboard stays');
  // At its narrowest, all of its buttons are still in it.
  const pane = await page.locator('.rv-beside').boundingBox();
  for (const b of [by('wider'), by('narrower'), page.locator('.rv-beside-out'), page.locator('.rv-beside-hide')]) {
    const box = await b.boundingBox();
    assert.ok(box.x >= pane.x && box.x + box.width <= pane.x + pane.width);
  }
  await page.reload();
  assert.equal(await width(), 250);
});
