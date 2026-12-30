import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createContent } from '../src/content.js';
import { openThreads, threadCounter } from '../src/threads.js';
import { createServer } from '../src/server.js';

// How many threads each file has open, and how many wait on who's writing, for the file list (gh-255).

const REVIEW = [
  '---', 'reviewer #: Josh', 'reviewer c: Claude', '---', '',
  'The tracks game can\'t be finished.', '~# [ ] I can\'t connect the last track to B', '~~c It\'s a bug; fixed in 316bc92.', '',
  'Puzzles need a number pad on a phone.', '~# [x] Should this be its own issue?', '~~c Filed as #246.', '',
  'A thought of my own, not a thread.', '~ worth a post', '',
].join('\n');

const open = (src) => openThreads(src).open;

test('a thread is open until its box is ticked; an aside without a box is a note, and code is code', () => {
  assert.equal(open(REVIEW), 1);
  assert.equal(open(REVIEW.replace('[ ]', '[x]')), 0);
  assert.equal(open('A line.\n~ a note\n- [ ] a task\n'), 0);
  assert.equal(open('```\n~ [ ] in code\n```\n\n<!--\n~ [ ] in a comment\n-->\n'), 0);
  assert.equal(open('# One\n~ [ ] a\n\n---\n\n# Two\n~ [ ] b\n'), 2, 'through a deck');
});

/** A file declaring `matter`'s reviewers, with `asides` under a line. */
const doc = (matter, ...asides) => ['---', ...matter, '---', '', 'A line.', ...asides, ''].join('\n');
const BOTH = ['reviewer #: Josh', 'reviewer c: Claude'];
const waiting = (src, me = 'Josh') => openThreads(src, me).waiting;

test('a thread waits on you when you opened it, it\'s open, and the last reply isn\'t yours', () => {
  assert.deepEqual(openThreads(REVIEW, 'Josh'), { waiting: 1, open: 1 });
  assert.deepEqual(openThreads(doc(BOTH, '~# [ ] Why?'), 'Josh'), { waiting: 0, open: 1 }, 'no reply yet');
  assert.deepEqual(openThreads(doc(BOTH, '~# [ ] Why?', '~~c Because.', '~~# Still, why?'), 'Josh'), { waiting: 0, open: 1 }, 'answered back');
  assert.equal(waiting(doc(BOTH, '~# [ ] Why?', '~~c Because.', '~~# Still, why?', '~~c So.')), 1, 'and answered again');
  assert.deepEqual(openThreads(doc(BOTH, '~# [x] Why?', '~~c Because.'), 'Josh'), { waiting: 0, open: 0 }, 'closed');
  assert.deepEqual(openThreads(doc(BOTH, '~c [ ] Why?', '~~# Because.', '~~c Hm.'), 'Josh'), { waiting: 0, open: 1 }, 'someone else\'s');
  assert.deepEqual(openThreads(doc(BOTH, '~# Why?', '~~c Because.'), 'Josh'), { waiting: 0, open: 0 }, 'a note');
  assert.equal(waiting(doc([...BOTH, 'topic t: Tone'], '~# [ ] Why?', '~~t Because.')), 1, 'a reply in no reviewer\'s voice isn\'t yours, in a file that declares you');
});

test('yours is the voice the page would write in: the first reviewer by your name, or, with none, plain `~`', () => {
  assert.equal(waiting(doc(BOTH, '~# [ ] Why?', '~~c Because.'), ' jOSH '), 1, 'trimmed, in any case');
  assert.equal(waiting(doc(['reviewer a: Josh', 'reviewer b: josh', 'reviewer c: Claude'], '~a [ ] One?', '~~c Yes.', '~b [ ] Two?', '~~c Yes.', '~b [ ] Three?', '~~c Yes.')), 1, 'the first of two');
  assert.equal(waiting(doc(BOTH, '~ [ ] Why?', '~~c Because.')), 0, 'plain, where the file declares you');
  const other = ['reviewer c: Claude'];
  assert.equal(waiting(doc(other, '~ [ ] Why?', '~~c Because.')), 1, 'plain, where it doesn\'t');
  assert.equal(waiting(doc(other, '~ [ ] Why?', '~~c Because.', '~~ I see.')), 0, 'plain, answered back');
  const topic = [...other, 'topic t: Tone'];
  assert.equal(waiting(doc(topic, '~t [ ] Why?', '~~c Because.')), 1, 'plain, about a topic');
  assert.deepEqual(openThreads(doc(topic, '~tz [ ] Why?', '~~c Because.'), 'Josh'), { waiting: 0, open: 1 }, 'an alias no one declared isn\'t yours');
  for (const me of ['', undefined, null]) {
    assert.equal(waiting(doc(BOTH, '~# [ ] Why?', '~~c Because.'), me ?? ''), 0, 'no one\'s, with no name known');
    assert.deepEqual(openThreads(doc(BOTH, '~ [ ] Why?', '~~c Because.'), me), { waiting: 1, open: 1 }, 'plain, with no name known');
  }
});

test('each file is read once, and again only when it\'s changed; one that can\'t be read has none', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'reader-threads-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const at = path.join(root, 'review.md');
  fs.writeFileSync(at, REVIEW);
  fs.writeFileSync(path.join(root, 'notes.md'), 'Mine.\n~ a note\n');
  const content = createContent(root);
  const read = [];
  const count = threadCounter({ read: (p) => {
    read.push(p);
    return content.read(p);
  } }, 'Josh');
  const said = () => Object.fromEntries(count(content.list()).map((f) => [f.path, f.threads]));
  assert.deepEqual(said(), { 'review.md': { waiting: 1, open: 1 }, 'notes.md': undefined });
  assert.deepEqual(said(), { 'review.md': { waiting: 1, open: 1 }, 'notes.md': undefined });
  assert.deepEqual(read.sort(), ['notes.md', 'review.md']);
  fs.writeFileSync(at, `${REVIEW}\nMore.\n~# [ ] and this\n`);
  assert.deepEqual(said()['review.md'], { waiting: 1, open: 2 });
  assert.equal(read.length, 3);
  assert.deepEqual(count([{ path: 'gone.md', type: 'md', mtime: 1, size: 1 }]), [{ path: 'gone.md', type: 'md', mtime: 1, size: 1 }]);
});

test('the tree and a save\'s answer count for who\'s writing', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'reader-threads-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  fs.writeFileSync(path.join(root, 'review.md'), REVIEW);
  fs.writeFileSync(path.join(root, 'notes.md'), 'Mine.\n~ a note\n');
  for (const [writer, waits] of [['Josh', 1], ['Claude', 0], ['', 0]]) {
    const { server } = createServer({ root, writer });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${server.address().port}`;
    try {
      const { files } = await (await fetch(`${base}/api/tree`)).json();
      const review = files.find((f) => f.path === 'review.md');
      assert.deepEqual(review.threads, { waiting: waits, open: 1 }, writer);
      assert.equal('threads' in files.find((f) => f.path === 'notes.md'), false);
      const put = async (text, baseMtime) => (await fetch(`${base}/api/file`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: 'review.md', text, baseMtime }),
      })).json();
      const answered = await put(REVIEW.replace('316bc92.', '316bc92.\n~~# Thanks.'), review.mtime);
      assert.deepEqual(answered.threads, { waiting: 0, open: 1 }, writer);
      assert.deepEqual((await put(REVIEW, answered.mtime)).threads, { waiting: waits, open: 1 }, writer);
    } finally {
      server.close();
    }
  }
});
