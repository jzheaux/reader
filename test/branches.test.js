import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setKeys, dropBranchKeys, branchOf, modeOf, shortHash } from '../src/branches.js';
import { render } from '../src/render.js';

test('setKeys writes a key over at its place, adds one at the end, and makes front matter when there is none', () => {
  assert.equal(setKeys('---\ntitle: A\nmode: x\n---\nHi.\n', { mode: 'commenting', 'branch-of': 'a.md@abc123' }), '---\ntitle: A\nmode: commenting\nbranch-of: a.md@abc123\n---\nHi.\n');
  assert.equal(setKeys('Hi.\n', { 'branch-of': 'a.md@abc123' }), '---\nbranch-of: a.md@abc123\n---\nHi.\n');
  assert.equal(setKeys('-----\nreviewer #: Josh\n-----\n\nHi.\r\n', { mode: 'commenting' }).split(/\r?\n/)[2], 'mode: commenting');
});

test('dropBranchKeys takes out branch-of, mode and live-until, and front matter left empty', () => {
  assert.equal(dropBranchKeys('---\ntitle: A\nbranch-of: a.md@abc123\nmode: commenting\nlive-until: 2026-11-27\n---\nHi.\n'), '---\ntitle: A\n---\nHi.\n');
  assert.equal(dropBranchKeys('---\nbranch-of: a.md@abc123\n---\nHi.\n'), 'Hi.\n');
  assert.equal(dropBranchKeys('Hi.\n'), 'Hi.\n');
});

test('a key indented, or written twice, is set once and taken out whole, wherever it is read', () => {
  const src = '---\ntitle: A\n  mode: commenting\nBranch-Of: a.md@abc123\nmode: filling\n  live-until: 2099-01-01\nmode x: kept\n---\nHi.\n';
  assert.equal(modeOf(src), 'filling');
  assert.equal(dropBranchKeys(src), '---\ntitle: A\nmode x: kept\n---\nHi.\n');
  assert.equal(modeOf(dropBranchKeys(src)), null);
  assert.equal(modeOf(setKeys(src, { mode: 'commenting' })), 'commenting');
  assert.equal(setKeys(src, { mode: 'commenting' }).match(/^mode: /gm).length, 1);
  const nested = '---\nmultibox:\n  mode: theirs\n---\nHi.\n';
  assert.equal(dropBranchKeys(nested), nested, 'a key under another is not the branch\'s');
});

test('branchOf reads the front matter', () => {
  assert.deepEqual(branchOf('---\nbranch-of: story.md@1a2b3c4d5e6f\n---\n'), { file: 'story.md', hash: '1a2b3c4d5e6f' });
  assert.equal(branchOf('---\nbranch-of: story.md\n---\n'), null);
  assert.equal(branchOf('Hi.'), null);
  assert.equal(shortHash('a').length, 12);
});

test('the byline says what a branch is a branch of, without its hash', () => {
  const { body } = render('---\ntitle: T\nbranch-of: story.md@1a2b3c4d5e6f\n---\nHi.\n');
  assert.match(body, /<span class="gm-branch-of">Branch of story\.md<\/span>/);
  assert.doesNotMatch(body, /1a2b3c/);
});

test('modeOf reads the mode, in lower case', () => {
  assert.equal(modeOf('---\nmode: Commenting\n---\n'), 'commenting');
  assert.equal(modeOf('Hi.'), null);
});

test('the byline says a branch is for commenting, and doesn\'t show the key', () => {
  const { body } = render('---\ntitle: T\nbranch-of: story.md@1a2b3c4d5e6f\nmode: commenting\n---\nHi.\n');
  assert.match(body, /<span class="gm-branch-of">Branch of story\.md<\/span><span class="gm-mode">Commenting<\/span>/);
  assert.doesNotMatch(body, /mode: /);
});
