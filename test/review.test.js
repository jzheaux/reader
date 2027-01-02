/**
 * Review copies (gh-68): a branch in `mode:
 * commenting` exported as one HTML file that takes a reviewer's asides,
 * sent back once as a new copy of itself, and imported into the branch,
 * then merged into its main version.
 */

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createContent } from '../src/content.js';
import { createReviews, slug, reviewerFor, reviewersOf } from '../src/review.js';
import { openThreads } from '../src/threads.js';
import { mergeInto } from '../src/merge.js';
import { createServer } from '../src/server.js';
import { readAsides } from 'reader/asides';
import { page, settle } from './dom.js';

const MAIN = `---
title: A story
topic c: Coherence
reviewer m: Maria
reviewer #: Josh
---

The dog ran down the lane.
It was a fast dog, and a lazy one.
~ Is this too much?

\`\`\`haskell
main = putStrLn "hi"
\`\`\`

<!-- a note to myself: cut the ending -->

The end.
`;
// The branch: the main version, for commenting, with instructions only for it.
const STORY = MAIN.replace('reviewer #: Josh\n', 'reviewer #: Josh\nmode: commenting\nbranch-of: story.md@HASH\n').replace('The end.\n', 'The end.\n\n::: unmerged\nRead it once, then mark what drags.\n:::\n');
const LINES = () => fs.readFileSync(path.join(root, 'story.draft.md'), 'utf8').split('\n');
/** A line of the branch, by how it starts. */
const at = (start) => LINES().findIndex((l) => l.startsWith(start));

let root;
let reviews;
/** A folder with story.md, and its branch for Maria to comment on, as branching makes it. */
function folder() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reader-review-'));
  fs.writeFileSync(path.join(dir, 'story.md'), MAIN);
  const c = createContent(dir);
  c.branch('story.md', 'story.draft.md');
  const made = fs.readFileSync(path.join(dir, 'story.draft.md'), 'utf8');
  const hash = /branch-of: story\.md@(\w+)/.exec(made)[1];
  fs.writeFileSync(path.join(dir, 'story.draft.md'), STORY.replace('HASH', hash));
  return { dir, content: c, reviews: createReviews(c) };
}
before(() => {
  ({ dir: root, reviews } = folder());
});
after(() => fs.rmSync(root, { recursive: true, force: true }));

// One copy, exported once, for the tests that only read it.
let issued;
const copyOf = async () => (issued ??= await reviews.exportCopy('story.draft.md', { writer: 'Josh' }));

/**
 * The review copy as a browser opens it: its own scripts run, in order, and
 * nothing else; `storage` is what that browser kept of it. `downloads`
 * gets each file Send back saves.
 */
async function open(html, { storage = {} } = {}) {
  const window = page(html, { url: 'file:///Users/maria/Downloads/story.draft.review.html' });
  for (const [k, v] of Object.entries(storage)) window.localStorage.setItem(k, v);
  const downloads = [];
  const names = [];
  window.URL.createObjectURL = (blob) => {
    downloads.push(blob);
    return 'blob:review';
  };
  window.HTMLAnchorElement.prototype.click = function click() { names.push(this.download); };
  const scripts = [...window.document.querySelectorAll('script:not([type])')];
  for (const s of scripts) vm.runInContext(s.textContent, window);
  for (let i = 0; i < 10; i++) await settle();
  const { document } = window;
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => [...document.querySelectorAll(sel)];
  const click = (node) => node.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  const line = (n) => $$(`.gm-speaker [data-line="${n}"]`).at(-1);
  const write = async (text, { topics = [] } = {}) => {
    const form = $('div.gm-composer');
    assert.ok(form, 'the composer is open');
    const area = form.querySelector('textarea');
    // Each topic taken from the `#` list, by its name (gh-327).
    for (const t of topics) {
      const { name } = JSON.parse($('.gm-compose-key').dataset.key).topics.find((x) => x.alias === t);
      area.value = `#${name}`;
      area.setSelectionRange(area.value.length, area.value.length);
      area.dispatchEvent(new window.Event('input', { bubbles: true }));
      click([...form.querySelectorAll('.gm-compose-list [role="option"]')].find((o) => o.textContent === name));
    }
    area.value = text;
    form.querySelector('button.gm-compose-write').click();
    for (let i = 0; i < 5; i++) await settle();
    await new Promise((r) => setTimeout(r, 10));
  };
  const beside = (n) => {
    line(n).dispatchEvent(new window.PointerEvent('pointermove', { bubbles: true, clientY: 0 }));
    click($('.gm-compose-add'));
  };
  const kept = () => Object.fromEntries(Object.keys(window.localStorage).map((k) => [k, window.localStorage.getItem(k)]));
  const send = async () => {
    $('.rv-send').click();
    for (let i = 0; i < 10; i++) await settle();
  };
  return { window, document, $, $$, click, line, beside, write, downloads, names, kept, send };
}

test('only a branch in a review mode with a reviewer besides the writer is exported as a review copy', async () => {
  const { dir, content: c, reviews: r } = folder();
  await assert.rejects(r.exportCopy('story.md', { writer: 'Josh' }), /isn't sent for review: it needs mode: commenting, filling, or both/);
  fs.writeFileSync(path.join(dir, 'alone.md'), '---\nreviewer #: Josh\nmode: commenting\n---\n\nHi.\n');
  await assert.rejects(r.exportCopy('alone.md', { writer: 'Josh' }), /declares no reviewer but you/);
  const { name, html, copy } = await r.exportCopy('story.draft.md', { writer: 'Josh' });
  assert.equal(name, 'story.draft.review.html');
  assert.deepEqual(JSON.parse(/window\.ReviewCopy = (\{.*?\});\n/s.exec(html)[1]).reviewers, [{ alias: 'm', name: 'Maria' }]);
  // What it carried is kept, to compare what comes back with; nothing's written but the record.
  const record = JSON.parse(fs.readFileSync(path.join(c.reviewsRoot, `${copy}.json`), 'utf8'));
  assert.equal(record.file, 'story.draft.md');
  assert.equal(record.exported, fs.readFileSync(path.join(dir, 'story.draft.md'), 'utf8').replace('<!-- a note to myself: cut the ending -->', ''));
  assert.match(html, /<title>A story<\/title>/);
  // The writer's comments aren't sent.
  assert.doesNotMatch(html, /cut the ending/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the writer\'s comments in a file the page reads, such as a puzzle\'s board, aren\'t sent with a copy or a live page', async () => {
  const { dir, reviews: r } = folder();
  try {
    const file = path.join(dir, 'story.draft.md');
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('mode: commenting\n', 'mode: commenting\nlive-until: 2099-01-01\n').replace('The end.', '```maze one.maze\n```\n\nThe end.'));
    fs.writeFileSync(path.join(dir, 'one.maze'), '#####\n#A B#\n#####\n<!-- too easy for Maria -->\n');
    const { html } = await r.exportCopy('story.draft.md', { writer: 'Josh' });
    const live = await r.livePage(r.liveLink('story.draft.md', { writer: 'Josh' }).id, { send: 'x', writer: 'Josh' });
    for (const page of [html, live.html]) {
      assert.ok(page.includes('#A B#'), 'the board is');
      assert.ok(!page.includes('too easy for Maria'));
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the copy's policy runs only its own scripts and reaches nothing", async () => {
  const { html } = await copyOf();
  const csp = /http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(html)[1].replace(/&#39;/g, "'");
  const directives = Object.fromEntries(csp.split('; ').map((d) => [d.split(' ')[0], d.split(' ').slice(1)]));
  assert.deepEqual(directives['default-src'], ["'none'"]);
  assert.deepEqual(directives['img-src'], ['data:']);
  assert.equal(directives['connect-src'], undefined, 'no network');
  const hashes = directives['script-src'];
  assert.ok(hashes.every((h) => /^'sha256-[A-Za-z0-9+/=]+'$/.test(h)), 'only hashes');
  const window = page(html);
  const scripts = [...window.document.querySelectorAll('script:not([type="application/json"])')];
  assert.ok(scripts.length >= 3);
  for (const s of scripts) {
    assert.equal(s.getAttribute('src'), null);
    assert.ok(hashes.includes(`'sha256-${crypto.createHash('sha256').update(s.textContent).digest('base64')}'`));
  }
});

test('the copy takes asides through the composer, as its one reviewer, keeps them across a reload, and ticks no box', async () => {
  const { html, copy } = await copyOf();
  const p = await open(html);
  assert.equal(p.window.Preview.alone, true);
  assert.match(p.$('.rv-bar').textContent, /Reviewing as Maria/);
  const dog = at('The dog ran');
  p.beside(dog);
  assert.match(p.$('.gm-compose-head').textContent, /as Maria/);
  await p.write('Which lane?', { topics: ['c'] });
  const cell = p.$$('.gm-aside-cell').find((c) => /Which lane\?/.test(c.textContent));
  assert.ok(cell, 'the aside is on the page');
  // A thread is the writer's to resolve.
  const box = cell.querySelector('button.gm-resolve');
  assert.ok(box?.disabled, 'its box is there, and can\'t be ticked');
  const kept = JSON.parse(p.kept()[`reader-review:${copy}`]);
  assert.equal(kept.who, 'm');
  assert.deepEqual({ ...kept.changes[0], id: 'x' }, { kind: 'aside', id: 'x', line: dog, lineText: 'The dog ran down the lane.', alias: 'm', topics: ['c'], reply: false, text: 'Which lane?' });
  const again = await open(html, { storage: p.kept() });
  assert.ok(again.$$('.gm-aside-cell').some((c) => /Which lane\?/.test(c.textContent)));
});

test('with several reviewers and no convention to say which, the copy asks once who is reviewing, and remembers', async () => {
  const { dir, reviews: r } = folder();
  // Two added to the branch, and its name, draft, is neither's.
  const text = fs.readFileSync(path.join(dir, 'story.draft.md'), 'utf8').replace('reviewer m: Maria\n', 'reviewer m: Maria\nreviewer t: Theo\nreviewer a: Ana\n');
  fs.writeFileSync(path.join(dir, 'story.draft.md'), text);
  const { html } = await r.exportCopy('story.draft.md', { writer: 'Josh' });
  const p = await open(html);
  assert.match(p.$('.rv-said').textContent, /Who’s reviewing\?/);
  assert.equal(p.$('.rv-send').hidden, true);
  assert.equal(p.$('.gm-compose-add'), null, 'no composer yet');
  p.click(p.$$('.rv-who').find((b) => b.textContent === 'Theo'));
  for (let i = 0; i < 5; i++) await settle();
  assert.match(p.$('.rv-said').textContent, /Reviewing as Theo/);
  const again = await open(html, { storage: p.kept() });
  assert.match(again.$('.rv-said').textContent, /Reviewing as Theo/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the copy refuses, in the composer, an aside it couldn\'t send back', async () => {
  const { html } = await copyOf();
  const p = await open(html);
  p.beside(at('The end.'));
  await p.write('See <b>this</b>');
  assert.ok(p.$('div.gm-composer'), 'still open');
  assert.match(p.$('.gm-compose-error').textContent, /HTML/);
  assert.notEqual(p.window.getComputedStyle(p.$('.gm-h-hint')).display, 'none', 'there\'s more to write');
});

test('a second aside about a line is refused by what\'s there, not by a line number the copy doesn\'t show', async () => {
  const { html } = await copyOf();
  const p = await open(html);
  p.beside(at('The end.'));
  await p.write('First.');
  p.beside(at('The end.'));
  await p.write('Second.');
  assert.equal(p.$('.gm-compose-error').textContent, 'You already have an aside about this line: press it to add to it');
  const mine = () => p.$$('.gm-aside-cell[data-thread]').find((c) => /Is this too much/.test(c.textContent));
  p.window.document.querySelector('.gm-composer textarea').dispatchEvent(new p.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  for (const text of ['One.', 'Two.']) {
    p.click(mine().querySelector('.gm-reply-add'));
    await p.write(text);
  }
  assert.equal(p.$('.gm-compose-error').textContent, 'You already have a reply at the end of this thread: press it to add to it');
});

/** Maria's review, written in the copy and sent back as a new copy: its page, and the HTML saved. */
async function reviewed(html) {
  const p = await open(html);
  p.beside(at('The dog ran'));
  await p.write('Which lane?');
  const writers = p.$$('.gm-aside-cell[data-thread]').find((c) => /Is this too much\?/.test(c.textContent));
  p.click(writers.querySelector('.gm-reply-add'));
  await p.write('A little, yes.');
  await p.send();
  return { p, saved: await p.downloads[0].text() };
}

test('Send back, with nowhere to send, saves a new copy with the asides written into its source, once', async () => {
  const { html, copy } = await copyOf();
  const { p, saved } = await reviewed(html);
  assert.deepEqual(p.names, ['story.draft.maria.review.html']);
  const carried = JSON.parse(/<script type="application\/json" id="reader-source">([\s\S]*?)<\/script>/.exec(saved)[1]);
  assert.equal(carried.version, copy);
  assert.equal(carried.back.alias, 'm');
  const read = readAsides(carried.src);
  assert.ok(read.some((a) => a.text === 'Which lane?' && a.by.who.alias === 'm' && a.box && !a.box.checked));
  assert.deepEqual(read.find((a) => a.text === 'Is this too much?').replies.map((r) => r.text), ['A little, yes.']);
  // Done: no more to write, here or on a reload; but it's only saved, and says so.
  const says = /^Reviewed as Maria\. 2 asides, saved on .* as story\.draft\.maria\.review\.html: send that file to the writer\.$/;
  assert.equal(p.$('.rv-send').disabled, true);
  assert.equal(p.$('.rv-send').textContent, 'Saved');
  assert.match(p.$('.rv-said').textContent, /^Saved this copy.*send that file to the writer\.$/);
  assert.equal(p.window.getComputedStyle(p.$('.gm-h-hint')).display, 'none', 'nor told to write beside any line');
  await assert.rejects(Promise.resolve().then(() => {
    p.beside(at('The end.'));
    if (!p.$('div.gm-composer')) throw new Error('no composer');
  }));
  const reload = await open(html, { storage: p.kept() });
  assert.equal(reload.$('.rv-send').disabled, true);
  assert.equal(reload.$('.gm-compose-add'), null);
  assert.match(reload.$('.rv-said').textContent, says);

  // The saved copy opens as it was sent back: its asides drawn, nothing more to write or send.
  const opened = await open(saved);
  assert.match(opened.$('.rv-said').textContent, /^Reviewed by Maria on .*\. This file is the review: it goes to the writer/);
  assert.ok(opened.$$('.gm-aside-cell').some((c) => /Which lane\?/.test(c.textContent)));
  assert.equal(opened.$('.rv-send').disabled, true);
  assert.equal(opened.$('.gm-compose-add'), null);
  await p.window.happyDOM.abort();
});

test('an aside still being written when the copy is sent back isn\'t taken after it, and says why', async () => {
  const { html, copy } = await copyOf();
  const p = await open(html);
  p.beside(at('The dog ran'));
  await p.write('Which lane?');
  p.beside(at('The end.') + 1);
  await p.send();
  await p.write('Already?');
  assert.match(p.$('.gm-compose-error').textContent, /This review has been saved to send back: nothing more can be written in it\./);
  assert.deepEqual(JSON.parse(p.kept()[`reader-review:${copy}`]).changes.map((c) => c.text), ['Which lane?']);
  await p.window.happyDOM.abort();
});

test('a browser with no room to keep the reviewer\'s asides says to send them back before closing the page', async () => {
  const { html } = await copyOf();
  const p = await open(html);
  Object.defineProperty(p.window, 'localStorage', { value: { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } } });
  p.beside(at('The dog ran'));
  await p.write('Which lane?');
  assert.ok(p.$$('.gm-aside-cell').some((c) => /Which lane\?/.test(c.textContent)), 'on the page all the same');
  assert.match(p.$('.rv-said').textContent, /^This browser won’t keep your asides if the page is closed: send them back before you close it\.$/);
  await p.window.happyDOM.abort();
});

test('a copy sent to the writer\'s reader says it was sent; pressed too soon, Send back says why only till something\'s written (gh-68)', async () => {
  const { dir, reviews: r } = folder();
  const { html } = await r.exportCopy('story.draft.md', { writer: 'Josh', send: (id) => `http://127.0.0.1:1/live/${id}/changes` });
  const p = await open(html);
  p.window.fetch = async (url, { body }) => {
    const review = JSON.parse(body);
    return new Response(JSON.stringify(r.receive(review, review.token)));
  };
  const says = () => p.$('.rv-said').textContent;
  await p.send();
  assert.match(says(), /^Nothing to send yet/);
  p.beside(at('The dog ran'));
  await p.write('Which lane?');
  assert.equal(says(), 'Reviewing as Maria. 1 aside.');
  await p.send();
  assert.equal(p.$('.rv-send').textContent, 'Sent');
  const reload = await open(html, { storage: p.kept() });
  assert.match(reload.$('.rv-said').textContent, /^Reviewed as Maria\. 1 aside, sent back on /);
  for (const x of [p, reload]) await x.window.happyDOM.abort();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('importing the saved copy puts only Maria\'s asides into the branch, under their lines, though the writer has worked in it since', async () => {
  const { dir, reviews: r } = folder();
  const { html } = await r.exportCopy('story.draft.md', { writer: 'Josh' });
  const { saved } = await reviewed(html);
  // The writer, meanwhile: a line added at the top, and one changed that no aside is under.
  const file = path.join(dir, 'story.draft.md');
  const before = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file, before.replace('The dog ran down the lane.', 'It rained.\n\nThe dog ran down the lane.').replace('The end.', 'The very end.'));
  const out = r.importCopy(saved);
  assert.equal(out.path, 'story.draft.md');
  assert.equal(out.asides, 2, 'the aside and the reply');
  const now = fs.readFileSync(file, 'utf8');
  assert.match(now, /^It rained\.\n\nThe dog ran down the lane\.\n~m \[ \] Which lane\?\nIt was a fast dog/m);
  assert.match(now, /^~ Is this too much\?\n~~m A little, yes\.$/m);
  assert.match(now, /^The very end\.$/m);
  assert.equal(fs.readFileSync(path.join(dir, 'story.md'), 'utf8'), MAIN, 'the main version as it was');
  // Once.
  assert.throws(() => r.importCopy(saved), /a copy comes back once/);
  // The tree marks the branch's row.
  assert.ok(r.arrivals().has('story.draft.md'));
  fs.rmSync(dir, { recursive: true, force: true });
});

/** The thread, or the reply, of a page that says `text`, pressed, as a mouse does. */
async function press(p, text) {
  const part = [...p.$$('.gm-reply'), ...p.$$('.gm-aside-cell[data-thread]')].find((c) => c.querySelector('p, summary').textContent.includes(text));
  assert.ok(part, text);
  part.querySelector('p, summary').dispatchEvent(new p.window.MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
  for (let i = 0; i < 5; i++) await settle();
  return p.$('div.gm-composer');
}
const pressDelete = async (p) => {
  p.click(p.$('.gm-compose-delete'));
  await new Promise((r) => setTimeout(r, 20));
};

test('on a copy, a reviewer changes and deletes asides of their own, written there or sent with it, and Import carries it (gh-344)', async () => {
  const { dir, reviews: r } = folder();
  const file = path.join(dir, 'story.draft.md');
  // From an earlier round: hers under two lines, one of them answered, and a reply of hers.
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8')
    .replace('The dog ran down the lane.\n', 'The dog ran down the lane.\n~m [ ] Whose dog?\n~~# Mine.\n')
    .replace('~ Is this too much?\n', '~ Is this too much?\n~~m No.\n')
    .replace('The end.\n', 'The end.\n~m [ ] Already?\n~~m Hm.\n'));
  const before = fs.readFileSync(file, 'utf8');
  const { html, copy } = await r.exportCopy('story.draft.md', { writer: 'Josh' });
  const p = await open(html);
  const changes = () => JSON.parse(p.kept()[`reader-review:${copy}`]).changes;

  assert.equal(await press(p, 'Mine.'), null, 'the writer\'s reply doesn\'t open');
  assert.equal(await press(p, 'Is this too much?'), null, 'nor his aside');
  const form = await press(p, 'Whose dog?');
  assert.equal(form.querySelector('textarea').value, 'Whose dog?');
  assert.equal(form.querySelector('.gm-compose-delete'), null, 'he replied, so it stays');
  await p.write('Whose dog is it?', { topics: ['c'] });
  assert.ok(p.$$('.gm-aside-cell').some((c) => /Coherence.*Whose dog is it\?[\s\S]*Mine\./.test(c.textContent)), 'drawn as it is now, its reply kept');
  assert.match(p.$('.rv-said').textContent, /1 change\./);
  await press(p, 'Whose dog is it?');
  await p.write('<b>Whose</b>');
  assert.match(p.$('.gm-compose-error').textContent, /HTML/, 'checked as an aside is');
  p.$('div.gm-composer textarea').dispatchEvent(new p.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await press(p, 'No.');
  await p.write('A little.');
  await press(p, 'Already?');
  await pressDelete(p);
  assert.ok(!p.$$('.gm-aside-cell').some((c) => /Already\?|Hm\./.test(c.textContent)));
  assert.deepEqual(changes().map((c) => c.kind), ['aside-edit', 'aside-edit', 'aside-delete']);

  // Written here: still hers alone, so changed and dropped as it's kept.
  p.beside(at('It was a fast dog') + 2);
  await p.write('Fast?');
  await press(p, 'Fast?');
  await p.write('How fast?');
  assert.deepEqual(changes().filter((c) => c.kind === 'aside').map((c) => c.text), ['How fast?']);
  await press(p, 'How fast?');
  await pressDelete(p);
  assert.equal(changes().filter((c) => c.kind === 'aside').length, 0);

  const again = await open(html, { storage: p.kept() });
  assert.ok(again.$$('.gm-aside-cell').some((c) => /Whose dog is it\?/.test(c.textContent)), 'kept over a reload');
  await again.send();
  const saved = await again.downloads[0].text();
  // He's resolved it since, and written elsewhere.
  fs.writeFileSync(file, before.replace('[ ] Whose', '[x] Whose').replace('The end.', 'So.\n\nThe end.'));
  const out = r.importCopy(saved);
  assert.deepEqual([out.asides, out.answers, out.by, out.changed], [0, 0, [], 4], 'two written again, and a thread of two taken out');
  assert.equal(fs.readFileSync(file, 'utf8'), before.replace('~m [ ] Whose dog?', '~mc [x] Whose dog is it?').replace('~~m No.', '~~m A little.').replace('The end.\n~m [ ] Already?\n~~m Hm.\n', 'So.\n\nThe end.\n'));
  await p.window.happyDOM.abort();
  await again.window.happyDOM.abort();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a change to an aside that isn\'t the reviewer\'s is refused, POSTed or imported, and the branch is as it was (gh-344)', async () => {
  const { dir, reviews: r } = folder();
  const file = path.join(dir, 'story.draft.md');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('The dog ran down the lane.\n', 'The dog ran down the lane.\n~m [ ] Whose dog?\n~~# Mine.\n'));
  const before = fs.readFileSync(file, 'utf8');
  const { html, copy } = await r.exportCopy('story.draft.md', { writer: 'Josh', send: (id) => `http://127.0.0.1:1/live/${id}/changes` });
  const { send } = JSON.parse(/window\.ReviewCopy = (\{.*?\});\n/s.exec(html)[1]);
  const on = (start) => before.split('\n').findIndex((l) => l.startsWith(start));
  const no = (change, why) => assert.throws(() => r.receive({ copy, changes: [{ id: 'c1aaaa', alias: 'm', topics: [], ...change }] }, send.token), why);
  no({ kind: 'aside-edit', line: on('~ Is this'), text: 'Not his.' }, /someone else's/);
  no({ kind: 'aside-edit', line: on('~~# Mine'), text: 'Not his.' }, /someone else's/);
  no({ kind: 'aside-delete', line: on('~ Is this') }, /someone else's/);
  no({ kind: 'aside-delete', line: on('~m [ ] Whose') }, /Someone else has replied/);
  no({ kind: 'aside-edit', line: on('~~# Mine'), alias: '#', text: 'As him.' }, /wasn't sent to/);
  const forged = (from, to) => html.replace(/(<script type="application\/json" id="reader-source">)([\s\S]*?)(<\/script>)/, (m, a, json, b) => {
    const s = JSON.parse(json);
    return `${a}${JSON.stringify({ ...s, src: s.src.replace(from, to), back: { alias: 'm', reviewer: 'Maria', at: new Date().toISOString() } })}${b}`;
  });
  assert.throws(() => r.importCopy(forged('~ Is this too much?', '~ This is too much.')), /isn't Maria's/);
  assert.throws(() => r.importCopy(forged('~~# Mine.\n', '')), /isn't Maria's/);
  assert.equal(fs.readFileSync(file, 'utf8'), before);
  fs.rmSync(dir, { recursive: true, force: true });
});

/** The copy `html` as Maria sent it back, what she did to its source being `edit`. */
const returned = (html, edit) => html.replace(/(<script type="application\/json" id="reader-source">)([\s\S]*?)(<\/script>)/, (m, a, json, b) => {
  const source = JSON.parse(json);
  return `${a}${JSON.stringify({ ...source, src: edit(source.src), back: { reviewer: 'Maria', alias: 'm' } })}${b}`;
});

test('import refuses a change to an aside the writer has changed since, whichever of its lines, rather than write over it', async () => {
  const { dir, reviews: r } = folder();
  try {
    const file = path.join(dir, 'story.draft.md');
    const was = fs.readFileSync(file, 'utf8').replace('The end.\n', 'The end.\n~m [ ] Too soon.\n~m\n~m Say more.\n');
    fs.writeFileSync(file, was);
    const { html } = await r.exportCopy('story.draft.md', { writer: 'Josh' });
    for (const [from, to] of [['~m Say more.', '~m Say more, Josh adds.'], ['~m Say more.\n', '~m Say more.\n~m\n~m Josh adds.\n']]) {
      const since = was.replace(from, to);
      fs.writeFileSync(file, since);
      for (const edit of [(src) => src.replace('Too soon.', 'Too late.'), (src) => src.replace('~m [ ] Too soon.\n~m\n~m Say more.\n', '')]) {
        assert.throws(() => r.importCopy(returned(html, edit)), /An aside changed here has changed in the branch since the copy was sent: “~m \[ \] Too soon\.”/);
        assert.equal(fs.readFileSync(file, 'utf8'), since);
      }
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('import refuses a copy the writer has closed, and a live page, which sends its own', async () => {
  const { dir, reviews: r } = folder();
  try {
    const file = path.join(dir, 'story.draft.md');
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('mode: commenting\n', 'mode: commenting\nlive-until: 2099-01-01\n'));
    const was = fs.readFileSync(file, 'utf8');
    const add = (src) => src.replace('The end.\n', 'The end.\n~m [ ] Already?\n');
    const { html, copy } = await r.exportCopy('story.draft.md', { writer: 'Josh' });
    r.close(copy);
    assert.throws(() => r.importCopy(returned(html, add)), /The writer has closed this copy: it takes no more reviews/);
    const live = await r.livePage(r.liveLink('story.draft.md', { writer: 'Josh' }).id, { send: 'x', writer: 'Josh' });
    assert.throws(() => r.importCopy(returned(live.html, add)), /That copy wasn't sent from this reader/);
    assert.equal(fs.readFileSync(file, 'utf8'), was);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('import refuses a file that opens a copy\'s source over and over, without being held up', () => {
  const { reviews: r } = folder();
  const t0 = performance.now();
  assert.throws(() => r.importCopy('<script type="application/json" id="reader-source">a'.repeat(100000)), /isn't a review copy/);
  assert.ok(performance.now() - t0 < 2000);
});

test('import refuses what isn\'t a review copy sent back, or one that changes more than asides', async () => {
  const { dir, reviews: r } = folder();
  const { html } = await r.exportCopy('story.draft.md', { writer: 'Josh' });
  const { saved } = await reviewed(html);
  assert.throws(() => r.importCopy('<p>hi</p>'), /isn't a review copy/);
  assert.throws(() => r.importCopy(html), /hasn't been reviewed/);
  const carried = (f) => saved.replace(/(<script type="application\/json" id="reader-source">)([\s\S]*?)(<\/script>)/, (m, a, json, b) => `${a}${JSON.stringify(f(JSON.parse(json)))}${b}`);
  const refusedFor = (f, why) => assert.throws(() => r.importCopy(carried(f)), why);
  refusedFor((s) => ({ ...s, src: s.src.replace('The dog ran down', 'The cat ran down') }), /changes the copy's own text/);
  refusedFor((s) => ({ ...s, src: s.src.replace('~m [ ] Which lane?', '~m [x] Which lane?') }), /ticks a box, which is the writer's to tick/);
  refusedFor((s) => ({ ...s, src: s.src.replace('~m [ ] Which lane?', '~m [ ] Which lane?\nAnd a line of mine.') }), /isn't an aside of Maria's/);
  refusedFor((s) => ({ ...s, src: s.src.replace('~m [ ] Which lane?', '~# [ ] Which lane?') }), /isn't Maria's/);
  refusedFor((s) => ({ ...s, src: s.src.replace('~m [ ] Which lane?', '~m [ ] See ![x](data:image/png;base64,AA)') }), /image/);
  refusedFor((s) => ({ ...s, back: { ...s.back, alias: '#' } }), /reviewed as someone it wasn't sent to/);
  refusedFor((s) => ({ ...s, version: 'A'.repeat(22) }), /wasn't sent from this reader/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a branch merges into its main version without what was only for it, and goes to the trash; a review after is refused', async () => {
  const { dir, content: c, reviews: r } = folder();
  const { html } = await r.exportCopy('story.draft.md', { writer: 'Josh' });
  const { saved } = await reviewed(html);
  const file = path.join(dir, 'story.draft.md');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('The end.', 'The end, for now.'));
  const out = mergeInto(c, 'story.draft.md');
  r.merged('story.draft.md');
  assert.equal(out.path, 'story.md');
  assert.equal(fs.existsSync(file), false, 'the branch is in the trash');
  assert.ok(fs.existsSync(path.join(c.trashRoot, out.trash)));
  const main = fs.readFileSync(path.join(dir, 'story.md'), 'utf8');
  assert.equal(main, MAIN.replace('The end.', 'The end, for now.'), 'its edits, without its keys or its unmerged block');
  assert.throws(() => r.importCopy(saved), /was merged on \d{4}-\d\d-\d\d/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a branch whose main version has changed since is merged with it, line by line', () => {
  const { dir, content: c } = folder();
  const file = path.join(dir, 'story.draft.md');
  fs.writeFileSync(path.join(dir, 'story.md'), MAIN.replace('down the lane.', 'down the long lane.'));
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('The end.', 'The end, for now.'));
  mergeInto(c, 'story.draft.md');
  assert.equal(fs.readFileSync(path.join(dir, 'story.md'), 'utf8'), MAIN.replace('down the lane.', 'down the long lane.').replace('The end.', 'The end, for now.'), 'both changes, without the branch\'s keys or its unmerged block');
  assert.equal(fs.existsSync(file), false, 'the branch is in the trash');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a branch that changed the same line as its main version since is not merged yet, and stays', () => {
  const { dir, content: c } = folder();
  const file = path.join(dir, 'story.draft.md');
  fs.writeFileSync(path.join(dir, 'story.md'), MAIN.replace('The end.', 'The end, at last.'));
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('The end.', 'The end, for now.'));
  assert.throws(() => mergeInto(c, 'story.draft.md'), /both changed line \d+ of story\.md/);
  assert.throws(() => mergeInto(c, 'story.md'), /doesn't say what it's a branch of/);
  assert.ok(fs.existsSync(path.join(dir, 'story.draft.md')));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a reviewer\'s name in a file\'s, without accents or spaces', () => {
  assert.equal(slug('José Ortiz'), 'jose-ortiz');
  assert.equal(slug('  '), 'reviewer');
});

test('a long branch\'s review is taken back, copy or live, asides at both its ends and answers among them', async () => {
  const { dir, content: c, reviews: r } = folder();
  try {
    const long = Array.from({ length: 6000 }, (_, i) => `Line ${i}.\n`).join('\n');
    const file = path.join(dir, 'book.maria.md');
    fs.writeFileSync(file, `---\nreviewer m: Maria\nmode: commenting, filling\nlive-until: 2099-01-01\n---\n\nName: [@ n]\n\n${long}`);
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    const line = (text) => lines.indexOf(text);
    const aside = (id, text) => ({ kind: 'aside', id, line: line(text), lineText: text, alias: 'm', topics: [], text: `About ${text}` });
    const answer = { kind: 'field', id: 'n1', line: line('Name: [@ n]'), lineText: 'Name: [@ n]', alias: 'm', text: 'Name: [@ n: Ana]' };
    const { id } = r.liveLink('book.maria.md');
    const { html } = await r.livePage(id, { send: 'x' });
    const { live, send } = JSON.parse(/window\.ReviewCopy = (\{.*?\});\n/s.exec(html)[1]);
    const out = r.receive({ copy: id, base: live.base, changes: [aside('a1', 'Line 0.'), aside('a2', 'Line 5999.'), answer] }, send.token);
    assert.deepEqual([out.by, out.answers], [[{ name: 'Maria', asides: 2 }], 1]);
    // And again from the same page, the branch having those now.
    r.receive({ copy: id, base: live.base, changes: [aside('a3', 'Line 3000.')] }, send.token);
    const now = c.read('book.maria.md').text;
    for (const l of ['Line 0.', 'Line 3000.', 'Line 5999.']) assert.ok(now.includes(`\n${l}\n~m [ ] About ${l}\n`), l);
    assert.match(now, /^Name: \[@ n: Ana\]$/m);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a review counts its asides, not their lines, and its replies with them', async () => {
  const { dir, reviews: r } = folder();
  try {
    const { html, copy } = await r.exportCopy('story.draft.md', { writer: 'Josh', send: (id) => `http://127.0.0.1:1/live/${id}/changes` });
    const { send } = JSON.parse(/window\.ReviewCopy = (\{.*?\});\n/s.exec(html)[1]);
    const change = (id, line, more) => ({ kind: 'aside', id, line: at(line), lineText: '', alias: 'm', topics: [], ...more });
    const out = r.receive({ copy, changes: [change('a1', 'The dog', { text: 'One.' }), change('a2', 'It was', { text: 'Not at all.', reply: true })] }, send.token);
    assert.deepEqual([out.asides, out.by], [2, [{ name: 'Maria', asides: 2 }]]);
    // Several paragraphs, as a copy sent back as a file has them.
    const again = await r.exportCopy('story.draft.md', { writer: 'Josh' });
    const saved = again.html.replace(/(<script type="application\/json" id="reader-source">)([\s\S]*?)(<\/script>)/, (m, a, json, b) => {
      const source = JSON.parse(json);
      return `${a}${JSON.stringify({ ...source, src: source.src.replace('The end.\n', 'The end.\n~m [ ] One.\n~m\n~m Two.\n~m\n~m Three.\n'), back: { reviewer: 'Maria', alias: 'm' } })}${b}`;
    });
    assert.equal(r.importCopy(saved).asides, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the writer is the reviewer declared by their first name alone, for a copy as for an aside and the threads counted', () => {
  const declaring = (...names) => `---\n${names.map((n, i) => `reviewer ${'abc'[i]}: ${n}\n`).join('')}mode: commenting\n---\n\nHi.\n~a [ ] Why?\n~~b Because.\n`;
  const who = (text, writer = 'Josh') => reviewersOf('story.draft.md', text, { writer }).map((r) => r.name);
  assert.deepEqual(who(declaring('Josh', 'Maria')), ['Maria']);
  assert.deepEqual(who(declaring('josh', 'Maria')), ['Maria']);
  assert.deepEqual(who(declaring('Josh Smith')), ['Josh Smith'], 'another Josh');
  assert.deepEqual(who(declaring('Josh', 'Josh Smith')), ['Josh Smith']);
  assert.deepEqual(who(declaring('Josh', 'Maria'), ''), ['Josh', 'Maria'], 'no one known');
  assert.throws(() => who(declaring('Josh')), /declares no reviewer but you/);
  assert.equal(openThreads(declaring('Josh', 'Maria'), 'Josh').waiting, 1);
  assert.equal(openThreads(declaring('Josh Smith', 'Maria'), 'Josh').waiting, 0);
});

test('a branch whose mode is mistyped isn\'t exported as an ordinary page, but says why, and still prints', async () => {
  const { dir } = folder();
  const file = path.join(dir, 'story.draft.md');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('mode: commenting', 'mode: comenting'));
  const { server } = createServer({ root: dir, writer: 'Josh' });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const url = `http://127.0.0.1:${server.address().port}/api/export`;
  const post = (body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: 'story.draft.md', ...body }) });
  try {
    for (const res of [await post({}), await fetch(`${url}?path=story.draft.md`)]) {
      assert.equal(res.status, 400);
      assert.match((await res.json()).error, /isn't sent for review: its mode, comenting, isn't commenting, filling, or both\. Correct it/);
    }
    assert.equal((await post({ print: true })).status, 200);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the server exports a branch for commenting as a review copy, imports it back, and merges it', async () => {
  const { dir } = folder();
  const { server } = createServer({ root: dir, writer: 'Josh' });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (url, body) => fetch(base + url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  try {
    const res = await post('/api/export', { path: 'story.draft.md' });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-disposition'), /filename="story\.draft\.review\.html"/);
    const { saved } = await reviewed(await res.text());
    const plain = await post('/api/export', { path: 'story.md' });
    assert.match(plain.headers.get('content-disposition'), /filename="story\.html"/, 'the main version, as before');
    const no = await post('/api/import', { html: '<p>no</p>' });
    assert.equal(no.status, 422);
    const back = await post('/api/import', { html: saved });
    assert.equal(back.status, 200, await back.clone().text());
    assert.deepEqual(await back.json(), { path: 'story.draft.md', copy: JSON.parse(/"version":"([^"]+)"/.exec(saved) ? `"${/"version":"([^"]+)"/.exec(saved)[1]}"` : '""'), asides: 2, answers: 0, by: [{ name: 'Maria', asides: 2 }] });
    const merged = await post('/api/merge', { path: 'story.draft.md' });
    assert.equal(merged.status, 200, await merged.clone().text());
    assert.match(fs.readFileSync(path.join(dir, 'story.md'), 'utf8'), /^~m \[ \] Which lane\?$/m);
    const late = await post('/api/import', { html: saved });
    assert.match((await late.json()).error, /merged on/);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a branch is for the reviewer it is named for, else the one it added, else the only one; several, and the page asks', () => {
  const people = [{ alias: 'd', name: 'Drew' }, { alias: 'j', name: 'Jared' }, { alias: 'k', name: 'Jack Ortiz' }, { alias: 'é', name: 'José' }];
  assert.equal(reviewerFor('part-1.jack.md', people)?.name, 'Jack Ortiz', 'by first name');
  assert.equal(reviewerFor('part-1.jack-ortiz.md', people)?.name, 'Jack Ortiz', 'by whole name');
  assert.equal(reviewerFor('verse/part-1.jose.md', people)?.name, 'José', 'without accents');
  assert.equal(reviewerFor('part-1.try-this.md', people, people.slice(0, 2))?.alias, undefined, 'two added: none');
  assert.equal(reviewerFor('part-1.try-this.md', people, people.slice(0, 3))?.name, 'José', 'the one added');
  assert.equal(reviewerFor('part-1.try-this.md', people.slice(1, 2))?.name, 'Jared', 'the only one');
  assert.equal(reviewerFor('part-1.try-this.md', people), null, 'several, none named or added');
  assert.equal(reviewerFor('part-1.md', people), null, 'a main version has no name to go by');
});

test('a copy of a branch that added one reviewer is theirs, with nothing to ask', async () => {
  const { dir, reviews: r } = folder();
  const text = fs.readFileSync(path.join(dir, 'story.draft.md'), 'utf8').replace('reviewer m: Maria\n', 'reviewer m: Maria\nreviewer t: Theo\n');
  fs.writeFileSync(path.join(dir, 'story.draft.md'), text);
  const { html } = await r.exportCopy('story.draft.md', { writer: 'Josh' });
  const p = await open(html);
  assert.match(p.$('.rv-said').textContent, /Reviewing as Theo/);
  assert.equal(p.$('.rv-pick').hidden, true, 'no one to pick');
});
