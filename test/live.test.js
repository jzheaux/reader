/**
 * Live review pages (gh-325): a branch in
 * `mode: commenting` with `live-until:` is served at `/live/<id>`, on a port of its own, an address
 * made once for it, drawn from the branch as it is on each load, and takes
 * each aside as it's written into the branch, till `live-until` passes,
 * the branch is merged or trashed, or its `open-until` closes it.
 */

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createContent } from '../src/content.js';
import { createReviews } from '../src/review.js';
import { createServer, listenLive } from '../src/server.js';
import { liveOf, untilTime, dropBranchKeys } from '../src/branches.js';
import { mergeInto } from '../src/merge.js';
import { render } from '../src/render.js';

const NOW = Date.parse('2026-11-23T12:00:00');
const MAIN = '---\ntitle: A story\nreviewer #: Josh\nreviewer m: Maria\n---\n\nHello.\n\nGoodbye.\n';
const dirs = [];
after(() => dirs.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

/** A folder with story.md and its branch story.maria.md, made live with `keys` (front matter lines). */
function folder(keys = 'mode: commenting\nlive-until: 2026-11-24\n') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reader-live-'));
  dirs.push(dir);
  fs.writeFileSync(path.join(dir, 'story.md'), MAIN);
  const content = createContent(dir);
  content.branch('story.md', 'story.maria.md');
  const file = path.join(dir, 'story.maria.md');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('reviewer m: Maria\n', `reviewer m: Maria\n${keys}`));
  return { dir, file, content, reviews: createReviews(content) };
}

/** What the live page's script is told it is, `window.ReviewCopy`. */
const copyOf = (html) => JSON.parse(/window\.ReviewCopy = (\{.*?\});\n/s.exec(html)[1]);
const sourceOf = (html) => JSON.parse(/<script type="application\/json" id="reader-source">([\s\S]*?)<\/script>/.exec(html)[1]).src;

/** An aside of Maria's under `at`, a line of `src`, the text the page was drawn from. */
function aside(src, at, id, text) {
  const line = src.split('\n').indexOf(at);
  assert.ok(line >= 0, at);
  return { kind: 'aside', id, line, lineText: at, alias: 'm', topics: [], text };
}

test('live-until is read as open-until is: a day alone to its end; and a branch needs mode: commenting to be live', () => {
  assert.equal(untilTime('2026-11-24'), new Date(2026, 10, 25).getTime());
  assert.equal(untilTime('2026-11-24 18:30'), new Date(2026, 10, 24, 18, 30).getTime());
  assert.equal(untilTime('2026-02-30'), null);
  assert.equal(untilTime('soon'), null);
  assert.deepEqual(liveOf('---\nmode: commenting\nlive-until: 2026-11-24\n---\nHi.', NOW), { until: '2026-11-24', at: new Date(2026, 10, 25).getTime(), live: true, why: null });
  assert.match(liveOf('---\nlive-until: 2026-11-24\n---\nHi.', NOW).why, /needs mode: commenting/);
  assert.match(liveOf('---\nmode: commenting\nlive-until: 2026-11-22\n---\nHi.', NOW).why, /has passed/);
  assert.match(liveOf('---\nmode: commenting\nlive-until: Friday\n---\nHi.', NOW).why, /can't be read/);
  assert.equal(liveOf('---\nmode: commenting\n---\nHi.', NOW), null);
});

test('the byline says until when a branch is live, or that it needs mode: commenting; merge drops live-until', () => {
  assert.match(render('---\ntitle: T\nmode: commenting\nlive-until: 2026-11-24\n---\nHi.\n').body, /<span class="gm-live">Live until 2026-11-24<\/span>/);
  assert.match(render('---\ntitle: T\nlive-until: 2026-11-24\n---\nHi.\n').body, /Not live: live-until needs mode: commenting/);
  // A mode it can't read is said, live-until or not, once.
  const said = (keys) => render(`---\ntitle: T\n${keys}---\nHi.\n`).body.match(/Not [^<]*/g);
  assert.deepEqual(said('mode: comenting\n'), ["Not sent for review: mode: comenting isn't commenting, filling, or both"]);
  assert.deepEqual(said('mode: comenting\nlive-until: 2026-11-24\n'), ["Not live: mode: comenting isn't commenting, filling, or both"]);
  assert.equal(said('mode: filling\n'), null);
  assert.equal(dropBranchKeys('---\ntitle: A\nmode: commenting\nlive-until: 2026-11-24\n---\nHi.\n'), '---\ntitle: A\n---\nHi.\n');
});

test('a live branch has one address, made the first time, and none when it is not live', () => {
  const { file, reviews } = folder();
  const { id } = reviews.liveLink('story.maria.md', { writer: 'Josh', now: NOW });
  assert.match(id, /^[A-Za-z0-9_-]{22}$/);
  assert.equal(reviews.liveLink('story.maria.md', { writer: 'Josh', now: NOW }).id, id, 'the same, asked again');
  assert.throws(() => reviews.liveLink('story.md', { now: NOW }), /has no live-until/);
  assert.throws(() => reviews.liveLink('story.maria.md', { now: Date.parse('2026-11-26T00:00:00') }), /isn't live: its live-until has passed/);
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('mode: commenting\n', ''));
  assert.throws(() => reviews.liveLink('story.maria.md', { now: NOW }), /needs mode: commenting/);
});

test('the live page is drawn from the branch as it is now, and gone once live-until passes, or the branch is merged or trashed', async () => {
  const { dir, file, content, reviews } = folder();
  const { id } = reviews.liveLink('story.maria.md', { writer: 'Josh', now: NOW });
  const first = await reviews.livePage(id, { send: 'x/changes', writer: 'Josh', now: NOW });
  const copy = copyOf(first.html);
  assert.equal(copy.copy, id);
  assert.deepEqual(copy.reviewers, [{ alias: 'm', name: 'Maria' }], 'not the writer');
  assert.equal(copy.live.until, '2026-11-24');
  assert.equal(copy.live.closed, false);
  assert.equal(content.base(copy.live.base), sourceOf(first.html), 'the text it was drawn from, kept');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('Goodbye.', 'Goodbye.\n~~# Which dog? The brown one.'));
  const again = await reviews.livePage(id, { send: 'x/changes', writer: 'Josh', now: NOW });
  assert.match(sourceOf(again.html), /The brown one/, 'the writer\'s edit, on the next load');
  assert.equal(await reviews.livePage(id, { send: 'x', writer: 'Josh', now: Date.parse('2026-11-25T00:00:01') }), null, 'past live-until');
  assert.equal(await reviews.livePage('A'.repeat(22), { send: 'x', now: NOW }), null, 'an address never made');
  mergeInto(content, 'story.maria.md');
  reviews.merged('story.maria.md');
  assert.equal(await reviews.livePage(id, { send: 'x', writer: 'Josh', now: NOW }), null, 'merged');
  assert.doesNotMatch(fs.readFileSync(path.join(dir, 'story.md'), 'utf8'), /live-until|mode:/);

  const other = folder();
  const { id: second } = other.reviews.liveLink('story.maria.md', { writer: 'Josh', now: NOW });
  other.content.trash('story.maria.md');
  other.reviews.trashed('story.maria.md');
  assert.equal(await other.reviews.livePage(second, { send: 'x', writer: 'Josh', now: NOW }), null, 'trashed');
});

test('an aside sent from the live page goes into the branch as it is now, once, and a closed page takes none', async () => {
  const { file, reviews } = folder();
  const { id } = reviews.liveLink('story.maria.md', { writer: 'Josh', now: NOW });
  const { html } = await reviews.livePage(id, { send: 'x', writer: 'Josh', now: NOW });
  const { live, send } = copyOf(html);
  const src = sourceOf(html);
  // The writer edits the branch after the page was drawn.
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('Goodbye.', 'Goodbye, then.'));
  const change = aside(src, 'Hello.', 'c1aaaaaaaaaaaaaa', 'Which hello?');
  assert.deepEqual(reviews.receive({ copy: id, base: live.base, changes: [change] }, send.token, { now: NOW }), { path: 'story.maria.md', copy: id, asides: 1, answers: 0, by: [{ name: 'Maria', asides: 1 }] });
  let branch = fs.readFileSync(file, 'utf8');
  assert.match(branch, /^Hello\.\n~m \[ \] Which hello\?\n\nGoodbye, then\.$/m, 'under its line, the writer\'s edit kept');
  assert.equal(reviews.receive({ copy: id, base: live.base, changes: [change] }, send.token, { now: NOW }).asides, 0, 'sent again, written once');
  branch = fs.readFileSync(file, 'utf8');
  assert.equal(branch.match(/Which hello/g).length, 1);
  // A second, as a reply in her thread, from the page drawn again.
  const { html: next } = await reviews.livePage(id, { send: 'x', writer: 'Josh', now: NOW });
  const reply = { ...aside(sourceOf(next), '~m [ ] Which hello?', 'c2aaaaaaaaaaaaaa', 'The first.'), reply: true };
  reply.line = sourceOf(next).split('\n').indexOf('Hello.');
  reviews.receive({ copy: id, base: copyOf(next).live.base, changes: [reply] }, send.token, { now: NOW });
  assert.match(fs.readFileSync(file, 'utf8'), /~m \[ \] Which hello\?\n~~m The first\./);
  assert.throws(() => reviews.receive({ copy: id, base: 'f'.repeat(12), changes: [aside(src, 'Hello.', 'c3aaaaaaaaaaaaaa', 'Hm.')] }, send.token, { now: NOW }), /a text this reader doesn't know/);
  assert.throws(() => reviews.receive({ copy: id, base: live.base, changes: [aside(src, 'Hello.', 'c4aaaaaaaaaaaaaa', 'Hm.')] }, 'x'.repeat(43), { now: NOW }), /no review of that copy with that token/);
  assert.throws(() => reviews.receive({ copy: id, base: live.base, changes: [aside(src, 'Hello.', 'c5aaaaaaaaaaaaaa', 'Hm.')] }, send.token, { now: Date.parse('2026-11-25T00:00:01') }), /isn't live any more/);
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('live-until: 2026-11-24\n', 'live-until: 2026-11-24\nopen-until: 2026-11-23 06:00\n'));
  assert.throws(() => reviews.receive({ copy: id, base: live.base, changes: [aside(src, 'Hello.', 'c6aaaaaaaaaaaaaa', 'Hm.')] }, send.token, { now: NOW }), /closed for asides/);
  const closed = await reviews.livePage(id, { send: 'x', writer: 'Josh', now: NOW });
  assert.equal(copyOf(closed.html).live.closed, true, 'drawn as a record');
});

test('a deck isn\'t sent as a review copy, nor served or hosted as a live page, saying why', async () => {
  const { file, reviews } = folder('mode: commenting\nlive-until: 2026-11-24\ntype: slides\n');
  assert.match(fs.readFileSync(file, 'utf8'), /^type: slides$/m);
  await assert.rejects(reviews.exportCopy('story.maria.md', { writer: 'Josh' }), /A deck can't be sent as a review copy yet/);
  assert.throws(() => reviews.liveLink('story.maria.md', { writer: 'Josh', now: NOW }), /A deck can't be a live review page yet/);
  assert.throws(() => reviews.host('story.maria.md', { writer: 'Josh', now: NOW }), /Slides can't be a live review page/);
});

test('a live page sends 500 asides at most at once, and none of more are taken', async () => {
  const { file, reviews } = folder();
  const { id } = reviews.liveLink('story.maria.md', { writer: 'Josh', now: NOW });
  const { html } = await reviews.livePage(id, { send: 'x', writer: 'Josh', now: NOW });
  const { live, send } = copyOf(html);
  const was = fs.readFileSync(file, 'utf8');
  const changes = Array.from({ length: 501 }, (_, i) => aside(sourceOf(html), 'Hello.', `c${i}`, 'Hm.'));
  assert.throws(() => reviews.receive({ copy: id, base: live.base, changes }, send.token, { now: NOW }), /500 asides at most at once, not 501/);
  assert.equal(fs.readFileSync(file, 'utf8'), was);
});

/** A request to 127.0.0.1:`port` as addressed to `host`. */
function request(port, { host = '127.0.0.1', method = 'GET', url = '/', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: url, headers: { Host: `${host}:${port}`, ...headers } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    req.end(body);
  });
}

async function serve(dir, opts = {}) {
  const made = createServer({ root: dir, now: () => NOW, writer: 'Josh', ...opts });
  await new Promise((r) => made.server.listen(0, '127.0.0.1', r));
  after(() => made.server.close());
  return { port: made.server.address().port, livePort: await listenLive(made) };
}
const json = (body) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

test('the server lists a live branch, gives its link as a reviewer reaches it, serves it at /live/<id> on the live port, and takes its asides there', async () => {
  const { dir, file } = folder();
  const { port, livePort } = await serve(dir, { allowHosts: ['mac.tail.ts.net'] });
  const tree = JSON.parse((await request(port, { url: '/api/tree' })).text);
  assert.deepEqual(tree.files.find((f) => f.path === 'story.maria.md').live, { until: '2026-11-24', at: new Date(2026, 10, 25).getTime(), live: true, why: null });
  assert.equal(tree.files.find((f) => f.path === 'story.md').live, undefined);
  const link = JSON.parse((await request(port, { url: '/api/live-link', ...json({ path: 'story.maria.md' }) })).text);
  assert.match(link.url, new RegExp(`^http://mac\\.tail\\.ts\\.net:${livePort}/live/[A-Za-z0-9_-]{22}$`));
  assert.equal(link.local, false);
  const at = new URL(link.url).pathname;
  const page = await request(livePort, { host: 'mac.tail.ts.net', url: at });
  assert.equal(page.status, 200);
  assert.equal(page.headers['cache-control'], 'no-store');
  // Its address is its secret: a link pressed on it doesn't tell the site it goes to, nor does another page frame it.
  assert.equal(page.headers['referrer-policy'], 'no-referrer');
  assert.equal(page.headers['x-frame-options'], 'DENY');
  const copy = copyOf(page.text);
  // To the address it was opened at, whatever that is, and its policy lets it reach no other origin.
  assert.equal(new URL(copy.send.url, link.url).href, `${link.url}/changes`);
  assert.equal(new URL(copy.send.url, `https://review.example/reader${at}`).href, `https://review.example/reader${at}/changes`);
  assert.match(page.text.replace(/&#39;/g, "'"), /connect-src 'self'[;"]/);
  const sent = await request(livePort, {
    host: 'mac.tail.ts.net', method: 'POST', url: `${at}/changes`, headers: { 'Content-Type': 'text/plain' },
    body: JSON.stringify({ copy: copy.copy, token: copy.send.token, base: copy.live.base, changes: [aside(sourceOf(page.text), 'Goodbye.', 'd1aaaaaaaaaaaaaa', 'Too soon.')] }),
  });
  assert.equal(sent.status, 200, sent.text);
  assert.match(fs.readFileSync(file, 'utf8'), /^Goodbye\.\n~m \[ \] Too soon\.$/m);
  assert.equal((await request(livePort, { url: '/live/AAAAAAAAAAAAAAAAAAAAAA' })).status, 404);
  assert.equal((await request(livePort, { method: 'POST', url: at })).status, 405);
  assert.equal((await request(livePort, { host: 'elsewhere.example', url: at })).status, 200, 'by any name, as a proxy may pass on its own');
  assert.equal((await request(port, { url: at })).status, 404, 'not on the app\'s port');
  await request(port, { url: '/api/trash', ...json({ path: 'story.maria.md' }) });
  assert.equal((await request(livePort, { url: at })).status, 404, 'trashed, gone');
  // Another branch of that name is another page: whoever had the old address isn't shown it.
  fs.writeFileSync(file, MAIN.replace('---\n\nHello.', 'mode: commenting\nlive-until: 2026-11-24\n---\n\nNot for them.'));
  assert.equal((await request(livePort, { url: at })).status, 404, 'and still gone');
  assert.notEqual(new URL(JSON.parse((await request(port, { url: '/api/live-link', ...json({ path: 'story.maria.md' }) })).text).url).pathname, at);
});

test('on this machine alone, the link says so; with an address in front of the live port, it\'s that one (gh-326)', async () => {
  const { dir } = folder();
  const linkAt = async (port, host) => {
    const { method, headers, body } = json({ path: 'story.maria.md' });
    return JSON.parse((await request(port, { method, body, headers: { ...headers, ...(host && { Host: host }) }, url: '/api/live-link' })).text);
  };
  const { port, livePort } = await serve(dir);
  const link = await linkAt(port);
  assert.equal(link.local, true);
  assert.match(link.url, new RegExp(`^http://127\\.0\\.0\\.1:${livePort}/live/`));
  const { pathname } = new URL(link.url);
  const fronted = await serve(dir, { liveUrl: 'https://review.example.com/reader/', allowHosts: ['my-nas'] });
  assert.deepEqual(await linkAt(fronted.port), { url: `https://review.example.com/reader${pathname}`, local: false });
  // Published on other ports, both together, it's as far from the app's as here.
  const nas = await serve(dir, { allowHosts: ['my-nas'] });
  const at = 20000;
  assert.equal((await linkAt(nas.port, `my-nas:${at}`)).url, `http://my-nas:${at + nas.livePort - nas.port}${pathname}`);
  assert.equal((await linkAt(nas.port, 'my-nas')).url, `http://my-nas:${nas.livePort}${pathname}`, 'a name with no port says nothing of where it is');
});

/** The live page `html` opened in a browser, as at `url`, with `storage` kept already and `fetch` as given. */
async function openPage(html, { storage = {}, fetch } = {}) {
  const { page, settle } = await import('./dom.js');
  const vm = await import('node:vm');
  const window = page(html, { url: 'http://mac.tail.ts.net:8736/live/x' });
  for (const [k, v] of Object.entries(storage)) window.localStorage.setItem(k, v);
  window.fetch = fetch;
  for (const s of window.document.querySelectorAll('script:not([type])')) vm.runInContext(s.textContent, window);
  const settled = async () => {
    for (let i = 0; i < 10; i++) await settle();
    await new Promise((r) => setTimeout(r, 10));
    for (let i = 0; i < 10; i++) await settle();
  };
  await settled();
  const { document } = window;
  const $ = (sel) => document.querySelector(sel);
  const click = (node) => node.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  const lineOf = (text) => [...document.querySelectorAll('.gm-speaker [data-line]')].filter((e) => e.textContent.trim() === text).at(-1);
  const write = async (text, at) => {
    // After Write the keyboard stays on the +, which then won't follow the pointer (gh-320's open point 8).
    document.activeElement?.blur?.();
    lineOf(at).dispatchEvent(new window.PointerEvent('pointermove', { bubbles: true, clientY: 0 }));
    click($('.gm-compose-add'));
    const form = $('div.gm-composer');
    assert.ok(form, 'the composer is open');
    form.querySelector('textarea').value = text;
    form.querySelector('button.gm-compose-write').click();
    await settled();
  };
  const kept = () => Object.fromEntries(Object.keys(window.localStorage).map((k) => [k, window.localStorage.getItem(k)]));
  // One of the page's asides or replies pressed, as a mouse does, by what it says.
  const press = async (text) => {
    const part = [...document.querySelectorAll('.gm-reply, .gm-aside-cell[data-thread]')].filter((c) => c.querySelector('p, summary').textContent.includes(text)).at(-1);
    assert.ok(part, text);
    part.querySelector('p, summary').dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
    await settled();
    return $('div.gm-composer');
  };
  const again = async (text, now) => {
    const form = await press(text);
    assert.ok(form, `${text} opens`);
    if (now == null) click(form.querySelector('.gm-compose-delete'));
    else {
      form.querySelector('textarea').value = now;
      form.querySelector('button.gm-compose-write').click();
    }
    await settled();
  };
  return { window, $, write, press, again, kept, settled, said: () => $('.rv-said').textContent };
}

test('the live page sends each aside as it is written, keeps one it couldn\'t send, and sends it later, from a newer page too', async () => {
  const { file, reviews } = folder();
  const { id } = reviews.liveLink('story.maria.md', { writer: 'Josh', now: NOW });
  const draw = async () => (await reviews.livePage(id, { send: 'x/changes', writer: 'Josh', now: NOW })).html;
  let down = false;
  const posted = [];
  // The reader, reached in process; or not reached at all.
  const fetch = async (url, init) => {
    if (down) throw new TypeError('Failed to fetch');
    const body = JSON.parse(init.body);
    posted.push(body);
    try {
      return new Response(JSON.stringify(reviews.receive(body, body.token, { now: NOW })), { status: 200 });
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: err.status ?? 422 });
    }
  };
  const p = await openPage(await draw(), { fetch });
  assert.equal(p.$('.rv-send').hidden, true, 'nothing to send back by hand');
  assert.match(p.said(), /^Reviewing as Maria\. Write an aside beside any line\.$/);
  await p.write('Which hello?', 'Hello.');
  assert.equal(posted.length, 1);
  assert.equal(posted[0].changes.length, 1);
  assert.match(fs.readFileSync(file, 'utf8'), /^~m \[ \] Which hello\?$/m, 'in the branch already');
  assert.match(p.said(), /^Reviewing as Maria\. 1 aside sent\.$/);

  down = true;
  await p.write('Too soon.', 'Goodbye.');
  assert.match(p.said(), /couldn’t be reached.*kept here/);
  assert.equal(p.$('.rv-send').hidden, false);
  assert.equal(p.$('.rv-send').textContent, 'Send again');
  assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /Too soon/);

  // The writer replies meanwhile; the page is opened again, drawn from the branch as it is now.
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('~m [ ] Which hello?', '~m [ ] Which hello?\n~~# The first one.'));
  down = false;
  const again = await openPage(await draw(), { fetch, storage: p.kept() });
  assert.match(fs.readFileSync(file, 'utf8'), /^Goodbye\.\n~m \[ \] Too soon\.$/m, 'the one kept, sent with the text it was written on');
  assert.ok([...again.window.document.querySelectorAll('.gm-aside-cell')].some((c) => /The first one\./.test(c.textContent)), 'the writer\'s reply shows');
  assert.match(again.said(), /^Reviewing as Maria\. 1 aside sent\.$/, 'hers on the page it was drawn with');
  await p.window.happyDOM.abort();
  await again.window.happyDOM.abort();
});

test('past its open-until, the live page is a record: no composer', async () => {
  const { reviews } = folder('mode: commenting\nlive-until: 2026-11-24\nopen-until: 2026-11-23 06:00\n');
  const { id } = reviews.liveLink('story.maria.md', { writer: 'Josh', now: NOW });
  const { html } = await reviews.livePage(id, { send: 'x', writer: 'Josh', now: NOW });
  const p = await openPage(html, { fetch: async () => { throw new Error('nothing to send'); } });
  assert.match(p.said(), /closed for asides/);
  assert.equal(p.$('.gm-compose-add'), null);
  assert.equal(p.window.getComputedStyle(p.$('.gm-h-hint')).display, 'none', 'nor told to write beside any line');
  await p.window.happyDOM.abort();
});

/** A live page of `folder`'s branch, and a `fetch` that reaches its reader in process, or doesn't, `link.down`. */
function reaching({ reviews }) {
  const { id } = reviews.liveLink('story.maria.md', { writer: 'Josh', now: NOW });
  const link = { down: false, status: null, posted: [] };
  const draw = async () => (await reviews.livePage(id, { send: 'x/changes', writer: 'Josh', now: NOW })).html;
  const fetch = async (url, init) => {
    if (link.down) throw new TypeError('Failed to fetch');
    const body = JSON.parse(init.body);
    link.posted.push(body);
    if (link.status) return new Response('{}', { status: link.status });
    try {
      return new Response(JSON.stringify(reviews.receive(body, body.token, { now: NOW })), { status: 200 });
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: err.status ?? 422 });
    }
  };
  return { id, link, draw, fetch };
}

test('on a live page, an aside just sent, or there from before, is changed and deleted in the branch as it\'s done (gh-344)', async () => {
  const f = folder();
  const { draw, fetch, link } = reaching(f);
  const branch = () => fs.readFileSync(f.file, 'utf8').split('---\n').at(-1);
  const p = await openPage(await draw(), { fetch });
  await p.write('Which hello?', 'Hello.');
  // The writer resolves it meanwhile, and writes above it.
  fs.writeFileSync(f.file, fs.readFileSync(f.file, 'utf8').replace('~m [ ]', '~m [x]').replace('\nHello.', '\nFirst.\n\nHello.'));
  await p.again('Which hello?', 'Which one?');
  assert.equal(branch(), '\nFirst.\n\nHello.\n~m [x] Which one?\n\nGoodbye.\n', 'the same aside, written again');
  assert.match(p.said(), /1 aside sent\./);
  assert.equal(link.posted[0].changes[0].id, link.posted[1].changes[0].id, 'under its own id');
  await p.write('Too soon.', 'Goodbye.');
  await p.again('Too soon.');
  assert.equal(branch(), '\nFirst.\n\nHello.\n~m [x] Which one?\n\nGoodbye.\n');

  // Opened again, it's one the page came with.
  const q = await openPage(await draw(), { fetch, storage: p.kept() });
  await q.again('Which one?', 'Which?');
  await q.again('Which?', 'Which of them?');
  assert.match(branch(), /^~m \[x\] Which of them\?$/m);
  await q.again('Which of them?');
  assert.equal(branch(), '\nFirst.\n\nHello.\n\nGoodbye.\n');
  assert.match(q.said(), /Write an aside beside any line/);
  await p.window.happyDOM.abort();
  await q.window.happyDOM.abort();
});

test('a change kept while the reader can\'t be reached goes later, and one it won\'t take is put back, saying why (gh-344)', async () => {
  const f = folder();
  const { draw, fetch, link } = reaching(f);
  const text = () => fs.readFileSync(f.file, 'utf8');
  const p = await openPage(await draw(), { fetch });
  await p.write('Which hello?', 'Hello.');
  link.down = true;
  await p.again('Which hello?', 'Which one?');
  assert.match(p.said(), /kept here/);
  assert.match(text(), /Which hello\?/);
  link.down = false;
  const q = await openPage(await draw(), { fetch, storage: p.kept() });
  assert.match(text(), /^~m \[ \] Which one\?$/m, 'sent with the text it was made on');

  // The writer replies, and the page, drawn before, asks to take it out.
  const r = await openPage(await draw(), { fetch, storage: q.kept() });
  fs.writeFileSync(f.file, text().replace('Which one?', 'Which one?\n~~# This one.'));
  await r.again('Which one?');
  assert.match(text(), /^~m \[ \] Which one\?\n~~# This one\.$/m, 'it stays');
  assert.match(r.said(), /someone else has replied.*undone/i);
  await r.settled();
  assert.ok([...r.window.document.querySelectorAll('.gm-aside-cell')].some((c) => /Which one\?/.test(c.textContent)), 'and shows again');
  await r.write('Goodbye then.', 'Goodbye.');
  assert.match(text(), /^~m \[ \] Goodbye then\.$/m, 'nothing after it is held up');
  for (const x of [p, q, r]) await x.window.happyDOM.abort();
});

test('on a live page, one sent by someone else, or replied to since, isn\'t changed; the same sent again is written once (gh-344)', async () => {
  const { file, reviews } = folder();
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('Goodbye.', 'Goodbye.\n~# Too soon?'));
  const { id } = reviews.liveLink('story.maria.md', { writer: 'Josh', now: NOW });
  const { html } = await reviews.livePage(id, { send: 'x', writer: 'Josh', now: NOW });
  const { live, send } = copyOf(html);
  const src = sourceOf(html);
  const receive = (...changes) => reviews.receive({ copy: id, base: live.base, changes }, send.token, { now: NOW });
  const line = src.split('\n').indexOf('~# Too soon?');
  assert.throws(() => receive({ kind: 'aside-edit', id: 'e1aaaa', line, alias: 'm', topics: [], text: 'Mine.' }), /someone else's/);
  assert.throws(() => receive({ kind: 'aside-delete', id: 'e1aaaa', line, alias: 'm' }), /someone else's/);
  const one = aside(src, 'Hello.', 'c1aaaa', 'Which?');
  receive(one);
  const two = { ...one, text: 'Which one?' };
  assert.equal(receive(two).changed, 1);
  assert.equal(receive(two).changed, undefined, 'again, nothing');
  assert.match(fs.readFileSync(file, 'utf8'), /^Hello\.\n~m \[ \] Which one\?\n\nGoodbye\.$/m);
  // A second beside it, and an answer the writer's given to the first in between.
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('Which one?', 'Which one?\n~~# This.'));
  receive(aside(src, 'Hello.', 'c2aaaa', 'And why?'));
  assert.match(fs.readFileSync(file, 'utf8'), /^~m \[ \] Which one\?\n~~# This\.\n~m \[ \] And why\?$/m);
  assert.throws(() => receive({ kind: 'aside-delete', id: 'c1aaaa', alias: 'm' }), /someone else has replied/);
  receive({ kind: 'aside-delete', id: 'c2aaaa', alias: 'm' });
  assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /And why/);
  receive({ kind: 'aside-delete', id: 'c9aaaa', alias: 'm' });
});

/** What the live page `p` shows at its end that it couldn't send, each a line: its words, then why. */
const held = (p) => (p.$('.rv-held').hidden ? [] : [...p.window.document.querySelectorAll('.rv-held li')].map((li) => [...li.querySelectorAll('p')].map((x) => x.textContent).join(' | ')));
const keptBy = (p) => JSON.parse(Object.values(p.kept()).find((v) => v.includes('"changes"')));

test('on a live page, one aside that isn\'t taken holds up nothing after it, and its words stay, over reloads, till they\'re deleted (gh-325)', async () => {
  const f = folder();
  const { draw, fetch, link } = reaching(f);
  const text = () => fs.readFileSync(f.file, 'utf8');
  const p = await openPage(await draw(), { fetch });
  link.down = true;
  await p.write('A lovely line.', 'Hello.');
  await p.write('Too soon.', 'Goodbye.');
  link.down = false;
  // The writer rewords the first's line; both then go together.
  fs.writeFileSync(f.file, text().replace('Hello.', 'Good day.'));
  p.$('.rv-send').click();
  await p.settled();
  assert.match(text(), /^Good day\.\n\nGoodbye\.\n~m \[ \] Too soon\.$/m, 'the other is taken');
  assert.equal(held(p).length, 1);
  assert.match(held(p)[0], /^A lovely line\. \| The line an aside is under has changed.*“Hello\.”/);
  assert.match(p.said(), /^1 aside wasn’t taken: .* at the end of the page/);
  assert.equal(p.$('.rv-see').hidden, false);
  assert.ok(![...p.window.document.querySelectorAll('.gm-aside-cell')].some((c) => /A lovely line/.test(c.textContent)), 'it isn\'t drawn as if it were there');
  // Opened twice again, it's still there, and isn't sent again.
  const sends = link.posted.length;
  const q = await openPage(await draw(), { fetch, storage: p.kept() });
  const r = await openPage(await draw(), { fetch, storage: q.kept() });
  assert.equal(link.posted.length, sends, 'nothing more to send');
  assert.match(held(r)[0], /^A lovely line\./);
  assert.match(r.said(), /1 aside not taken, kept at the end of the page\.$/);
  // Written again under the line as it is, and the old one let go.
  await r.write('A lovely line.', 'Good day.');
  assert.equal(text().match(/A lovely line/g).length, 1);
  r.$('.rv-drop').click();
  assert.deepEqual(held(r), []);
  const s = await openPage(await draw(), { fetch, storage: r.kept() });
  assert.deepEqual(held(s), []);
  assert.equal(text().match(/A lovely line/g).length, 1, 'taken once');
  assert.equal(text().match(/Too soon/g).length, 1);
  for (const x of [p, q, r, s]) await x.window.happyDOM.abort();
});

test('what a live page kept from older texts stays kept, and shown, while it can\'t be sent, and is taken once when it can (gh-325)', async () => {
  const f = folder();
  const { draw, fetch, link } = reaching(f);
  const text = () => fs.readFileSync(f.file, 'utf8');
  const edit = (from, to) => fs.writeFileSync(f.file, text().replace(from, to));
  const p = await openPage(await draw(), { fetch });
  link.down = true;
  await p.write('One.', 'Hello.');
  const pages = [p];
  const again = async () => {
    pages.push(await openPage(await draw(), { fetch, storage: pages.at(-1).kept() }));
    return pages.at(-1);
  };
  edit('Goodbye.', 'Goodbye, then.');
  // Offline still, then too many sent: kept each time, with the text each was written on.
  let q = await again();
  assert.deepEqual(held(q), ['One. | About “Hello.”']);
  await q.write('Two.', 'Goodbye, then.');
  edit('title: A story', 'title: The story');
  link.down = false;
  link.status = 429;
  q = await again();
  assert.deepEqual(held(q).map((h) => h.split(' |')[0]), ['One.', 'Two.']);
  assert.match(q.said(), /too many have been sent for now.*kept here/);
  assert.equal(keptBy(q).earlier.length, 2);
  link.status = null;
  q = await again();
  assert.match(text(), /^Hello\.\n~m \[ \] One\.\n\nGoodbye, then\.\n~m \[ \] Two\.$/m);
  assert.deepEqual(held(q), []);
  assert.deepEqual(keptBy(q).earlier, []);
  const sends = link.posted.length;
  await again();
  assert.equal(link.posted.length, sends, 'nothing more to send');
  for (const x of pages) await x.window.happyDOM.abort();
});

test('a live page drawn from a text its reader has forgotten keeps what\'s written on it, saying to load it again (gh-325)', async () => {
  const f = folder();
  const { draw, fetch } = reaching(f);
  const p = await openPage(await draw(), { fetch });
  for (let i = 0; i < 51; i++) {
    fs.writeFileSync(f.file, fs.readFileSync(f.file, 'utf8').replace(/Goodbye.*/, `Goodbye ${i}.`));
    await draw();
  }
  await p.write('Which hello?', 'Hello.');
  assert.match(held(p)[0], /^Which hello\? \| .*load it again$/);
  const q = await openPage(await draw(), { fetch, storage: p.kept() });
  assert.match(held(q)[0], /^Which hello\?/);
  for (const x of [p, q]) await x.window.happyDOM.abort();
});

test('a send whose answer never came goes again when the page is opened again, and is taken once (gh-325)', async () => {
  const f = folder();
  const { draw, fetch } = reaching(f);
  let drop = true;
  const lossy = async (...args) => {
    const res = await fetch(...args);
    if (drop) throw new TypeError('The connection was lost');
    return res;
  };
  const html = await draw();
  const p = await openPage(html, { fetch: lossy });
  await p.write('Which hello?', 'Hello.');
  assert.match(p.said(), /kept here/);
  drop = false;
  // The same page, as a browser may show it from what it kept.
  const q = await openPage(html, { fetch: lossy, storage: p.kept() });
  assert.match(q.said(), /1 aside sent\.$/);
  assert.equal(fs.readFileSync(f.file, 'utf8').match(/Which hello/g).length, 1);
  for (const x of [p, q]) await x.window.happyDOM.abort();
});

test('an aside changed on a live page and refused goes back as it was, its new words kept (gh-344)', async () => {
  const f = folder();
  const { draw, fetch, link } = reaching(f);
  const text = () => fs.readFileSync(f.file, 'utf8');
  const p = await openPage(await draw(), { fetch });
  await p.write('Which hello?', 'Hello.');
  fs.writeFileSync(f.file, text().replace('Which hello?', 'Which hello, Maria?'));
  await p.again('Which hello?', 'Which one of them?');
  assert.match(held(p)[0], /^Which one of them\? \| .*has changed in the branch/);
  assert.match(p.said(), /^1 change wasn’t taken/);
  assert.ok([...p.window.document.querySelectorAll('.gm-aside-cell')].some((c) => /Which hello\?/.test(c.textContent)));
  assert.match(text(), /Which hello, Maria\?/);
  const sent = link.posted.length;
  await p.write('Bye.', 'Goodbye.');
  assert.equal(link.posted.length, sent + 1, 'only what\'s new');
  assert.match(text(), /^~m \[ \] Bye\.$/m);
  await p.window.happyDOM.abort();
});

test('a reply written to an aside while that\'s being sent is kept with it when it\'s refused (gh-325)', async () => {
  const f = folder();
  const { draw, fetch } = reaching(f);
  let answer;
  const slow = async (...args) => {
    await new Promise((done) => { answer = done; });
    return fetch(...args);
  };
  const p = await openPage(await draw(), { fetch: slow });
  fs.writeFileSync(f.file, fs.readFileSync(f.file, 'utf8').replace('Hello.', 'Good day.'));
  await p.write('Which hello?', 'Hello.');
  p.$('.gm-aside-cell .gm-reply-add').click();
  p.$('div.gm-composer textarea').value = 'The first?';
  p.$('div.gm-composer button.gm-compose-write').click();
  await p.settled();
  answer();
  await p.settled();
  assert.deepEqual(held(p).map((h) => h.split(' |')[0]), ['Which hello?', 'The first?']);
  assert.equal(p.$('.gm-aside-cell'), null, 'drawn without them');
  assert.equal(keptBy(p).refused.length, 2);
  await p.window.happyDOM.abort();
});

test('past its open-until, the live page shows what it never sent (gh-325)', async () => {
  const f = folder();
  const { draw, fetch, link } = reaching(f);
  const p = await openPage(await draw(), { fetch });
  link.down = true;
  await p.write('Which hello?', 'Hello.');
  fs.writeFileSync(f.file, fs.readFileSync(f.file, 'utf8').replace('live-until: 2026-11-24\n', 'live-until: 2026-11-24\nopen-until: 2026-11-23 06:00\n'));
  const q = await openPage(await draw(), { fetch, storage: p.kept() });
  assert.match(q.said(), /closed for asides.*1 aside not sent/);
  assert.deepEqual(held(q), ['Which hello? | About “Hello.”']);
  for (const x of [p, q]) await x.window.happyDOM.abort();
});
