/**
 * Merging a branch into the file it's a branch of (#27, src/merge.js): all
 * of the branch but what was only for it, line by line with the main
 * version when that's changed since, and the branch to the trash.
 */

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createContent } from '../src/content.js';
import { mergeInto } from '../src/merge.js';
import { createServer } from '../src/server.js';

const MAIN = `---
title: A story
reviewer m: Maria
---

The dog ran down the lane.
It was a fast dog, and a lazy one.

<!-- a note to myself: cut the ending -->

The end.
`;

const dirs = [];
after(() => dirs.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

/** A folder with story.md and `names`, each a branch of it, as branching makes them. */
function folder(...names) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reader-merge-'));
  dirs.push(dir);
  fs.writeFileSync(path.join(dir, 'story.md'), MAIN);
  const content = createContent(dir);
  for (const n of names) content.branch('story.md', n);
  const file = (n) => path.join(dir, n);
  const edit = (n, from, to) => {
    const text = fs.readFileSync(file(n), 'utf8');
    assert.ok(text.includes(from), from);
    fs.writeFileSync(file(n), text.replace(from, to));
  };
  return { dir, content, file, edit, read: (n) => fs.readFileSync(file(n), 'utf8') };
}

test('a branch merges into its main version without what was only for it, and goes to the trash', () => {
  const { content, file, edit, read } = folder('story.draft.md');
  edit('story.draft.md', 'reviewer m: Maria\n', 'reviewer m: Maria\nmode: commenting\nlive-until: 2026-11-27\n');
  edit('story.draft.md', 'The end.\n', 'The end, for now.\n\n::: unmerged\nRead it once, then mark what drags.\n:::\n');
  edit('story.draft.md', 'a lazy one.\n', 'a lazy one.\n~m [ ] Which lane?\n');
  const out = mergeInto(content, 'story.draft.md');
  assert.equal(out.path, 'story.md');
  assert.equal(out.merged, 'story.draft.md');
  assert.equal(fs.existsSync(file('story.draft.md')), false, 'the branch is in the trash');
  assert.ok(fs.existsSync(path.join(content.trashRoot, out.trash)));
  assert.equal(read('story.md'), MAIN.replace('The end.', 'The end, for now.').replace('a lazy one.\n', 'a lazy one.\n~m [ ] Which lane?\n'),
    'its edits and asides, its comment kept, without its keys or its unmerged block');
  assert.throws(() => mergeInto(content, 'story.draft.md'), 'a branch merges once');
});

test('a branch whose main version has changed since is merged with it, line by line', () => {
  const { content, edit, read } = folder('story.draft.md');
  edit('story.md', 'down the lane.', 'down the long lane.');
  edit('story.draft.md', 'The end.', 'The end, for now.');
  mergeInto(content, 'story.draft.md');
  assert.equal(read('story.md'), MAIN.replace('down the lane.', 'down the long lane.').replace('The end.', 'The end, for now.'));
});

test('the main version as it was is backed up by a merge, though it was saved a moment before', () => {
  const { content, edit } = folder('story.draft.md');
  const saved = MAIN.replace('a fast dog', 'a very fast dog');
  // The first save takes a backup, and one so soon after it wouldn't.
  content.write('story.md', saved);
  edit('story.draft.md', 'The end.', 'The end, for now.');
  mergeInto(content, 'story.draft.md');
  const dir = path.join(content.backupRoot, 'story.md');
  assert.ok(fs.readdirSync(dir).some((f) => fs.readFileSync(path.join(dir, f), 'utf8') === saved));
});

test('a branch in a folder merges into the file beside it, not one of that name at the top', () => {
  const { dir, content, read } = folder();
  fs.mkdirSync(path.join(dir, 'drafts'));
  fs.writeFileSync(path.join(dir, 'drafts', 'story.md'), MAIN.replace('A story', 'Another story'));
  content.branch('drafts/story.md', 'drafts/story.idea.md');
  fs.writeFileSync(path.join(dir, 'drafts', 'story.idea.md'), read('drafts/story.idea.md').replace('The end.', 'The very end.'));
  assert.equal(mergeInto(content, 'drafts/story.idea.md').path, 'drafts/story.md');
  assert.equal(read('drafts/story.md'), MAIN.replace('A story', 'Another story').replace('The end.', 'The very end.'));
  assert.equal(read('story.md'), MAIN);
});

test('a file with Windows line endings keeps them all, branched and merged', () => {
  const { dir, content, read } = folder();
  const main = MAIN.replace(/\n/g, '\r\n');
  fs.writeFileSync(path.join(dir, 'win.md'), main);
  content.branch('win.md', 'win.draft.md');
  assert.doesNotMatch(read('win.draft.md'), /[^\r]\n/, 'its key added');
  fs.writeFileSync(path.join(dir, 'win.draft.md'), read('win.draft.md').replace('The end.\r\n', 'The very end.\r\n\r\n::: unmerged\r\nRead it once.\r\n:::\r\n'));
  mergeInto(content, 'win.draft.md');
  assert.equal(read('win.md'), main.replace('The end.', 'The very end.'));
});

test('two branches of one file, changing different sentences, merge one after the other', () => {
  const { content, edit, read } = folder('story.jack.md', 'story.maria.md');
  edit('story.jack.md', 'down the lane.', 'down the lane!');
  edit('story.maria.md', 'The end.', 'The very end.');
  mergeInto(content, 'story.jack.md');
  mergeInto(content, 'story.maria.md');
  assert.equal(read('story.md'), MAIN.replace('down the lane.', 'down the lane!').replace('The end.', 'The very end.'));
});

test('a branch that changed the same line as its main version since is not merged, saying where, and stays', () => {
  const { content, file, edit } = folder('story.draft.md');
  edit('story.md', 'The end.', 'The end, at last.');
  edit('story.draft.md', 'The end.', 'The end, for now.');
  assert.throws(() => mergeInto(content, 'story.draft.md'), /story\.md and story\.draft\.md both changed line 11 of story\.md, so they can't be merged: make what's there the same in both, then merge again/);
  assert.ok(fs.existsSync(file('story.draft.md')));
  edit('story.draft.md', 'The end, for now.', 'The end, at last.');
  edit('story.draft.md', 'a lazy one.', 'a slow one.');
  mergeInto(content, 'story.draft.md');
  assert.match(fs.readFileSync(file('story.md'), 'utf8'), /a slow one\.[\s\S]*The end, at last\./, 'as it says');
});

test('a branch of a branch merges into it, which keeps what is its own: its keys, its unmerged block, and what it is a branch of', () => {
  const { content, edit, read } = folder('story.maria.md');
  edit('story.maria.md', 'title: A story\n', 'title: A story\n  mode: commenting\n');
  edit('story.maria.md', 'branch-of', 'live-until: 2099-01-01\nbranch-of');
  edit('story.maria.md', 'The dog ran down the lane.\n', '::: unmerged\nMaria, read it twice.\n:::\n\nThe dog ran down the lane.\n');
  const before = read('story.maria.md');

  content.branch('story.maria.md', 'story.idea.md');
  mergeInto(content, 'story.idea.md');
  assert.equal(read('story.maria.md'), before, 'nothing changed, so it is as it was');

  // The branch's own keys and blocks are left out; its words, right under the block, are taken.
  content.branch('story.maria.md', 'story.idea.md');
  edit('story.idea.md', '  mode: commenting\n', 'mode: filling\ntopic c: Coherence\n');
  edit('story.idea.md', 'Maria, read it twice.', 'Not said to Maria.');
  edit('story.idea.md', 'down the lane.\n', 'down the long lane.\n~ Longer?\n');
  edit('story.idea.md', 'The end.', '::: unmerged\nOnly an idea.\n:::\n\nThe end.');
  mergeInto(content, 'story.idea.md');
  const said = before.replace('  mode: commenting\n', '  mode: commenting\ntopic c: Coherence\n').replace('down the lane.\n', 'down the long lane.\n~ Longer?\n');
  assert.equal(read('story.maria.md'), said);

  // And when it has changed since, too.
  content.branch('story.maria.md', 'story.idea.md');
  edit('story.maria.md', 'read it twice.', 'read it once.');
  edit('story.maria.md', 'a lazy one.', 'a slow one.');
  edit('story.idea.md', 'The end.', 'The very end.');
  mergeInto(content, 'story.idea.md');
  assert.equal(read('story.maria.md'), said.replace('read it twice.', 'read it once.').replace('a lazy one.', 'a slow one.').replace('The end.', 'The very end.'));

  // It is still a branch, and merges as one.
  mergeInto(content, 'story.maria.md');
  assert.doesNotMatch(read('story.md'), /unmerged|mode:|live-until|branch-of/);
  assert.match(read('story.md'), /a slow one\.[\s\S]*The very end\./);
});

test('a merge refused names the line as the main version has it, though it has a block of its own above', () => {
  const { content, edit } = folder('story.maria.md');
  edit('story.maria.md', 'The dog', '::: unmerged\nFor Maria.\n:::\n\nThe dog');
  content.branch('story.maria.md', 'story.idea.md');
  edit('story.maria.md', 'The end.', 'The end, at last.');
  edit('story.idea.md', 'The end.', 'The end, for now.');
  const line = content.read('story.maria.md').text.split('\n').indexOf('The end, at last.') + 1;
  assert.throws(() => mergeInto(content, 'story.idea.md'), new RegExp(`both changed line ${line} of story\\.maria\\.md`));
});

test('only a branch merges, into a main version that is there', () => {
  const { content, file, edit } = folder('story.draft.md');
  assert.throws(() => mergeInto(content, 'story.md'), /doesn't say what it's a branch of/);
  edit('story.draft.md', 'branch-of: story.md@', 'branch-of: gone.md@');
  assert.throws(() => mergeInto(content, 'story.draft.md'), /gone\.md, which story\.draft\.md is a branch of, isn't there/);
  assert.ok(fs.existsSync(file('story.draft.md')));
});

test('POST /api/merge merges a branch, and says why it won\'t', async () => {
  const { dir, edit, read } = folder('story.draft.md');
  edit('story.draft.md', 'The end.', 'The end, for now.');
  const { server } = createServer({ root: dir, writer: 'Josh' });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const post = (p) => fetch(`http://127.0.0.1:${server.address().port}/api/merge`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: p }) });
  try {
    const ok = await post('story.draft.md');
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).path, 'story.md');
    assert.match(read('story.md'), /The end, for now\./);
    const refused = await post('story.md');
    assert.ok(refused.status >= 400);
    assert.match((await refused.json()).error, /doesn't say what it's a branch of/);
  } finally {
    server.close();
  }
});
