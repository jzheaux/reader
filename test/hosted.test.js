/**
 * `reader/review`: live pages served from elsewhere, with no disk, and what
 * comes of them by Import. The server here keeps what it serves in a Map,
 * as reader-review's Worker does in its storage.
 */

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { render } from 'reader/render';
import { createContent, createReviews, merge, progressOf, shortHash, stateOf } from 'reader/review';

const dirs = [];
after(() => dirs.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

const NOW = new Date(2027, 0, 10).getTime();
const front = (reviewers, rest = '') => `---\ntype: workbook\nreviewer #: Josh\n${reviewers}mode: commenting, filling\nopen-until: 2027-01-24\nlive-until: 2027-01-31\n${rest}---\n`;
const BODY = '\n<!-- not for them -->\nHello.\n\n- [ ] Read it.\n';
const ONE = `${front('reviewer k: Ana\n')}${BODY}`;
const TWO = `${front('reviewer k: Ana\nreviewer r: Ben\n')}${BODY}`;

function folder(text, file) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reader-hosted-'));
  dirs.push(dir);
  fs.writeFileSync(path.join(dir, file), text);
  return { reviews: createReviews(createContent(dir)), read: () => fs.readFileSync(path.join(dir, file), 'utf8'), write: (change) => fs.writeFileSync(path.join(dir, file), change(fs.readFileSync(path.join(dir, file), 'utf8'))) };
}

/** `page`, as `host` made it, on a server of its own. */
function server(page) {
  const token = crypto.randomBytes(32).toString('base64url');
  const bases = new Map();
  let { text } = page;
  let deployed = page;
  let record = { id: page.id, file: page.file, kind: 'live', reviewers: page.reviewers, open: true, token, tokenHash: crypto.createHash('sha256').update(token).digest('hex'), bases: [], taken: [] };
  const none = () => { throw new Error('there is no disk here'); };
  const reviews = createReviews({
    read: () => ({ text, mtime: 0 }),
    write: (rel, now) => { text = now; return { mtime: 0 }; },
    bytes: none,
    statFile: none,
    base: (hash) => bases.get(hash) ?? null,
    keepBase: (t) => { bases.set(shortHash(t), t); return shortHash(t); },
    records: { get: () => record, put: (r) => { record = r; }, all: () => [record] },
    pageScripts: () => ({ preview: '', page: '' }),
  });
  return {
    text: () => text,
    page: async (as, now = NOW) => (await reviews.livePage(page.id, { send: 'https://example.org/x', as, now }))?.html ?? null,
    async write(as, at, said, { reply = false, alias = as, now = NOW } = {}) {
      const { html } = await reviews.livePage(page.id, { send: 'https://example.org/x', as, now: NOW });
      const copy = JSON.parse(/window\.ReviewCopy = (\{.*?\});\n/s.exec(html)[1]);
      const line = text.split('\n').indexOf(at);
      const change = said.startsWith('- [') ? { kind: 'box', text: said } : { kind: 'aside', topics: [], reply, text: said };
      return reviews.receive({ copy: page.id, base: copy.live.base, changes: [{ ...change, id: crypto.randomUUID(), line, lineText: at, alias }] }, token, { as, now });
    },
    async change(as, at, said) {
      const { html } = await reviews.livePage(page.id, { send: 'https://example.org/x', as, now: NOW });
      const copy = JSON.parse(/window\.ReviewCopy = (\{.*?\});\n/s.exec(html)[1]);
      const change = { id: crypto.randomUUID(), line: text.split('\n').indexOf(at), alias: as, ...(said == null ? { kind: 'aside-delete' } : { kind: 'aside-edit', topics: [], text: said }) };
      return reviews.receive({ copy: page.id, base: copy.live.base, changes: [change] }, token, { as, now: NOW });
    },
    back: async (at = Date.now()) => (await reviews.sentBack(page.id, { base: shortHash(deployed.text), now: at })).html,
    /** Hosted again, keeping what's been written on it, as reader-review does. */
    again(next) {
      text = merge(next.from ?? deployed.text, text, next.text).text;
      deployed = next;
    },
  };
}

test('a page is served, written on and sent back with no disk, and imported again and again, only what\'s new', async () => {
  const f = folder(ONE, 'story.ana.md');
  const page = f.reviews.host('story.ana.md', { writer: 'Josh', now: NOW });
  assert.deepEqual(page.reviewers.map((r) => r.name), ['Ana']);
  assert.doesNotMatch(page.text, /not for them|workbook/);
  const s = server(page);
  await s.write('k', 'Hello.', 'Which hello?');
  await s.write('k', '- [ ] Read it.', '- [x] Read it.');
  const first = f.reviews.importCopy(await s.back());
  assert.deepEqual([first.asides, first.answers, first.by], [1, 1, [{ name: 'Ana', asides: 1 }]]);
  const again = f.reviews.importCopy(await s.back());
  assert.deepEqual([again.path, again.asides, again.answers], ['story.ana.md', 0, 0]);
  assert.equal(f.read(), ONE.replace('Hello.', 'Hello.\n~k [ ] Which hello?').replace('- [ ] Read', '- [x] Read'), 'its comment and type kept');
  assert.equal(f.reviews.host('story.ana.md', { writer: 'Josh', now: NOW }).id, page.id, 'the same page when it\'s hosted again');
});

test('a page several share is each one\'s own, signed as them, and comes back with all of theirs', async () => {
  const f = folder(TWO, 'notes.md');
  const page = f.reviews.host('notes.md', { writer: 'Josh', now: NOW });
  const s = server(page);
  const copy = JSON.parse(/window\.ReviewCopy = (\{.*?\});\n/s.exec(await s.page('r'))[1]);
  assert.deepEqual(copy.reviewers, [{ alias: 'r', name: 'Ben' }], 'nobody is asked who\'s reviewing');
  assert.equal(await s.page('z'), null);
  await s.write('k', 'Hello.', 'Which hello?');
  await assert.rejects(s.write('r', 'Hello.', 'As Ana.', { alias: 'k' }), /not as the reviewer/);
  await s.write('r', '~k [ ] Which hello?', 'The first.', { reply: true });
  const out = f.reviews.importCopy(await s.back());
  assert.deepEqual(out.by, [{ name: 'Ana', asides: 1 }, { name: 'Ben', asides: 1 }]);
  assert.match(f.read(), /Hello\.\n~k \[ \] Which hello\?\n~~r The first\./);
  await s.write('r', '- [ ] Read it.', '- [x] Read it.');
  assert.deepEqual([f.reviews.importCopy(await s.back())].map((o) => [o.asides, o.answers]), [[0, 1]]);
  const forged = (await s.back()).replace('~~r The first.', '~~r The first.\\n~~# As Josh.');
  assert.throws(() => f.reviews.importCopy(forged), /isn't Ana or Ben's/);
});

test('a page is open until its open-until, read-only until its live-until, then closed', async () => {
  const at = (...d) => stateOf(ONE, { now: new Date(...d).getTime() }).state;
  assert.equal(at(2027, 0, 24, 23, 59), 'open');
  assert.equal(at(2027, 0, 25), 'read-only');
  assert.equal(at(2027, 0, 31, 23, 59), 'read-only');
  assert.equal(at(2027, 1, 1), 'closed');
  assert.equal(stateOf(ONE.replace(/open-until.*\n/, ''), { now: new Date(2027, 0, 31).getTime() }).state, 'open');
  assert.deepEqual(stateOf(ONE.replace('mode: commenting, filling\n', '')).state, null);
  // Written twice, it's the first, as the page says.
  const twice = ONE.replace(/open-until.*\n/, 'open-until: 2027-01-24\nopen-until: 2099-01-01\n');
  const now = new Date(2027, 0, 25).getTime();
  assert.deepEqual([stateOf(twice, { now }).state, stateOf(twice, { now }).openUntil], ['read-only', '2027-01-24']);
  assert.match(render(twice, { now }).body, /No Longer Editable/);
  const f = folder(ONE, 'story.ana.md');
  const s = server(f.reviews.host('story.ana.md', { writer: 'Josh', now: NOW }));
  await assert.rejects(s.write('k', 'Hello.', 'Late.', { now: new Date(2027, 0, 25).getTime() }), /closed for asides/);
  assert.match(await s.page('k', new Date(2027, 0, 25).getTime()), /"closed":true/);
  assert.equal(await s.page('k', new Date(2027, 1, 1).getTime()), null);
});

test('progress is the sections done, or, with none to finish, the boxes and questions', () => {
  const doc = '# A\n\n## [x] One\n\n- [ ] a\n\n## [ ] Two\n\n### [x] Under\n\nText.\n\n## [ ] Three\n\n- ( ) Yes\n- ( ) No\n';
  assert.deepEqual(progressOf(doc), { done: 3, of: 4 }, 'Two is done by what\'s under it');
  assert.deepEqual(progressOf('- [x] a\n~# [ ] mine\n- [ ] b\n\nOr\n\n1) ( ) Yes\n2) (x) No\n'), { done: 2, of: 3 });
  assert.deepEqual(progressOf('Nothing.\n'), { done: 0, of: 0 });
});

test('a reviewer\'s aside written again or taken out on a hosted page comes back by Import, and no one else\'s can be (gh-344)', async () => {
  const f = folder(TWO, 'notes.md');
  const page = f.reviews.host('notes.md', { writer: 'Josh', now: NOW });
  const s = server(page);
  await s.write('k', 'Hello.', 'Which hello?');
  await s.write('r', '- [ ] Read it.', 'Read what?');
  f.reviews.importCopy(await s.back());
  await s.change('k', '~k [ ] Which hello?', 'Which one?');
  await assert.rejects(s.change('r', '~k [ ] Which one?', 'Mine.'), /someone else's/);
  await s.change('r', '~r [ ] Read what?', null);
  assert.equal(f.reviews.importCopy(await s.back()).changed, 2);
  assert.equal(f.read(), TWO.replace('Hello.', 'Hello.\n~k [ ] Which one?'));
});

test('downloads of a hosted page imported in any order take nothing out, add nothing twice, and leave out what was deleted', async () => {
  for (const order of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0], [2, 2, 0]]) {
    const f = folder(ONE, 'story.ana.md');
    const s = server(f.reviews.host('story.ana.md', { writer: 'Josh', now: NOW }));
    await s.write('k', 'Hello.', 'First.');
    await s.write('k', '- [ ] Read it.', 'Second.');
    const downloads = [await s.back(NOW + 1)];
    await s.change('k', '~k [ ] Second.', null);
    await s.write('k', '- [ ] Read it.', 'Third.');
    downloads.push(await s.back(NOW + 2));
    await s.write('k', '- [ ] Read it.', '- [x] Read it.');
    downloads.push(await s.back(NOW + 3));
    for (const i of order) f.reviews.importCopy(downloads[i]);
    assert.equal(f.read(), ONE.replace('Hello.', 'Hello.\n~k [ ] First.').replace('- [ ] Read it.', '- [x] Read it.\n~k [ ] Third.'), `picked in the order ${order}`);
  }
});

test('an older download with nothing the newer one has left comes to nothing, though the newer had nothing new', async () => {
  const f = folder(ONE, 'story.ana.md');
  const s = server(f.reviews.host('story.ana.md', { writer: 'Josh', now: NOW }));
  await s.write('k', 'Hello.', 'First.');
  const older = await s.back(NOW + 1);
  await s.change('k', '~k [ ] First.', null);
  assert.equal(f.reviews.importCopy(await s.back(NOW + 2)).asides, 0);
  assert.equal(f.reviews.importCopy(older).asides, 0);
  assert.equal(f.read(), ONE);
});

test('downloads from before and after a page was hosted again are taken once, in either order', async () => {
  for (const order of [[0, 1], [1, 0], [0, 1, 0], [1, 0, 1]]) {
    const f = folder(ONE, 'story.ana.md');
    const s = server(f.reviews.host('story.ana.md', { writer: 'Josh', now: NOW }));
    await s.write('k', 'Hello.', 'First.');
    const downloads = [await s.back(NOW + 1)];
    f.write((text) => text.replace('Read it.\n', 'Read it.\n\nMore.\n'));
    s.again(f.reviews.host('story.ana.md', { writer: 'Josh', now: NOW }));
    await s.write('k', 'More.', 'Second.');
    downloads.push(await s.back(NOW + 2));
    for (const i of order) f.reviews.importCopy(downloads[i]);
    assert.equal(f.read(), ONE.replace('Hello.', 'Hello.\n~k [ ] First.').replace('Read it.\n', 'Read it.\n\nMore.\n~k [ ] Second.\n'), `picked in the order ${order}`);
  }
});

test('an aside the writer took out before hosting a page again isn\'t missed when the page comes back', async () => {
  const f = folder(ONE, 'story.ana.md');
  const s = server(f.reviews.host('story.ana.md', { writer: 'Josh', now: NOW }));
  await s.write('k', 'Hello.', 'First.');
  const first = await s.back(NOW + 1);
  f.reviews.importCopy(first);
  f.write((text) => text.replace('~k [ ] First.\n', '').replace('Hello.', 'Hello there.'));
  s.again(f.reviews.host('story.ana.md', { writer: 'Josh', now: NOW }));
  await s.write('k', '- [ ] Read it.', 'Second.');
  assert.equal(f.reviews.importCopy(await s.back(NOW + 2)).asides, 1);
  assert.equal(f.reviews.importCopy(first).asides, 0);
  // And hosted as it first was, with nothing of what was taken then.
  f.write((text) => text.replace('~k [ ] Second.\n', '').replace('Hello there.', 'Hello.'));
  s.again(f.reviews.host('story.ana.md', { writer: 'Josh', now: NOW }));
  assert.equal(f.reviews.importCopy(await s.back(NOW + 3)).changed, undefined);
  assert.equal(f.read(), ONE);
});

test('a page nobody hosted has nothing to send back, and says so', async () => {
  const f = folder(ONE, 'story.ana.md');
  await assert.rejects(f.reviews.sentBack('nope', { base: shortHash(ONE) }), /no such page: nope/);
});
