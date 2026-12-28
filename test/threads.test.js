import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createContent } from '../src/content.js';
import { openThreads, threadCounter } from '../src/threads.js';

// How many threads each file has open, for the file list (gh-255).

const REVIEW = [
  '---', 'reviewer #: Josh', 'reviewer c: Claude', '---', '',
  'The tracks game can\'t be finished.', '~# [ ] I can\'t connect the last track to B', '~~c It\'s a bug; fixed in 316bc92.', '',
  'Puzzles need a number pad on a phone.', '~# [x] Should this be its own issue?', '~~c Filed as #246.', '',
  'A thought of my own, not a thread.', '~ worth a post', '',
].join('\n');

test('a thread is open until its box is ticked; an aside without a box is a note, and code is code', () => {
  assert.equal(openThreads(REVIEW), 1);
  assert.equal(openThreads(REVIEW.replace('[ ]', '[x]')), 0);
  assert.equal(openThreads('A line.\n~ a note\n- [ ] a task\n'), 0);
  assert.equal(openThreads('```\n~ [ ] in code\n```\n\n<!--\n~ [ ] in a comment\n-->\n'), 0);
  assert.equal(openThreads('# One\n~ [ ] a\n\n---\n\n# Two\n~ [ ] b\n'), 2, 'through a deck');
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
  } });
  const said = () => Object.fromEntries(count(content.list()).map((f) => [f.path, f.threads]));
  assert.deepEqual(said(), { 'review.md': 1, 'notes.md': undefined });
  assert.deepEqual(said(), { 'review.md': 1, 'notes.md': undefined });
  assert.deepEqual(read.sort(), ['notes.md', 'review.md']);
  fs.writeFileSync(at, `${REVIEW}\nMore.\n~# [ ] and this\n`);
  assert.equal(said()['review.md'], 2);
  assert.equal(read.length, 3);
  assert.deepEqual(count([{ path: 'gone.md', type: 'md', mtime: 1, size: 1 }]), [{ path: 'gone.md', type: 'md', mtime: 1, size: 1 }]);
});
