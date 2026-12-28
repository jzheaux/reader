/**
 * What a review does to asides already there (gh-344): a reviewer's own,
 * written again or taken out, as typed changes and as the text a copy
 * comes back with, and anyone else's refused.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAsides, checkAside, mergeChanges, addedAsides, insertAsides, sentLine } from './review.js';

const COPY = `---
reviewer #: Josh
reviewer m: Maria
topic c: Coherence
---

The dog ran.
~m [ ] Which dog?
~~# The brown one.
~~m Ah.
~# Keep this.

The end.
~m [ ] Too soon.
~~m Much.
~ A note.
`;
const at = (start, src = COPY) => src.split('\n').findIndex((l) => l.startsWith(start));
const LINES = COPY.split('\n').length;
const edit = (start, text, more) => ({ kind: 'aside-edit', id: `e${at(start)}`, line: at(start), alias: 'm', topics: [], text, ...more });
const gone = (start, more) => ({ kind: 'aside-delete', id: `d${at(start)}`, line: at(start), alias: 'm', ...more });
const MARIA = { alias: 'm', name: 'Maria' };
const apply = (...changes) => applyAsides(COPY, changes.map((c) => checkAside(c, { alias: 'm', lines: LINES })));
/** `returned` against the copy, taken into `current`. */
const into = (current, returned) => insertAsides(current, COPY, addedAsides(COPY, returned, MARIA));

test('a change to an aside already there keeps only the fields it is known by, and is refused when it is not one', () => {
  const ok = (c) => checkAside(c, { alias: 'm', lines: LINES });
  assert.deepEqual(ok({ ...edit('~m [ ] W', 'Hm.'), box: true, words: 'x' }), edit('~m [ ] W', 'Hm.'));
  assert.deepEqual(ok({ ...gone('~m [ ] W'), text: 'x' }), gone('~m [ ] W'));
  assert.deepEqual(ok({ kind: 'aside-delete', id: 'c1', alias: 'm' }), { kind: 'aside-delete', id: 'c1', alias: 'm' }, 'one written on the page, by its id');
  assert.throws(() => ok({ ...gone('~m [ ] W'), alias: '#' }), /not as the reviewer/);
  assert.throws(() => ok({ kind: 'aside-delete', id: 'c1', alias: '#' }), /not as the reviewer/);
  assert.throws(() => ok({ ...edit('~m [ ] W', 'x'), line: 999 }), /doesn't have/);
  assert.throws(() => ok(edit('~m [ ] W', '<b>x</b>')), /HTML/);
  assert.throws(() => ok(edit('~m [ ] W', 'a\nb')), /more than one line/);
  assert.throws(() => ok(edit('~m [ ] W', 'x', { style: 'neon' })), /marks its words/);
});

test("applied, one of theirs is written again or taken out, and someone else's is refused", () => {
  const { src, origin, ids } = apply(edit('~m [ ] W', 'Which one?', { topics: ['c'] }), gone('~m [ ] T'), { kind: 'aside', id: 'a1', line: at('~m [ ] W'), alias: 'm', topics: ['c'], reply: true, text: 'And why?' });
  assert.equal(src, COPY.replace('~m [ ] Which dog?', '~mc [ ] Which one?').replace('~~m Ah.\n', '~~m Ah.\n~~mc And why?\n').replace('~m [ ] Too soon.\n~~m Much.\n', ''));
  assert.equal(origin[at('~mc [ ]', src)], at('~m [ ] W'), 'it\'s still the copy\'s line');
  assert.equal(sentLine(src, origin, at('~mc [ ]', src)), at('~m [ ] W'));
  assert.equal(ids[at('~~mc', src)], 'a1');
  assert.throws(() => apply(edit('~# Keep', 'Mine now.')), /someone else's/);
  assert.throws(() => apply(edit('~ A note', 'Mine now.')), /someone else's/);
  assert.throws(() => apply(gone('~~# The')), /someone else's/);
  assert.throws(() => apply(gone('~m [ ] W')), /Someone else has replied/);
  assert.throws(() => apply(edit('The end', 'x')), /doesn't start an aside/);
});

test('one written on the page is changed or taken out by its id', () => {
  const a = { kind: 'aside', id: 'a1', line: at('The end'), alias: 'm', topics: [], reply: false, text: 'First.' };
  assert.match(applyAsides(COPY, mergeChanges([a], [{ ...a, text: 'Second.' }])).src, /~m \[ \] Second\.\n/);
  assert.equal(applyAsides(COPY, mergeChanges([a], [{ kind: 'aside-delete', id: 'a1', alias: 'm' }])).src, COPY);
});

test('what a copy comes back with says which asides were written again, taken out and added', () => {
  const returned = apply(edit('~m [ ] W', 'Which one?'), gone('~m [ ] T'), { kind: 'aside', id: 'a1', line: at('The end'), alias: 'm', topics: [], reply: false, text: 'New.' }).src;
  const { blocks, edits, deletes } = addedAsides(COPY, returned, MARIA);
  assert.deepEqual([edits.length, deletes.length, blocks.length], [1, 2, 1], 'the one taken out and its reply');
  assert.equal(into(COPY, returned), returned, 'taken into the branch as it was, it\'s what came back');
  assert.deepEqual(addedAsides(COPY, COPY, MARIA), { blocks: [], edits: [], deletes: [] });
});

test("a copy that comes back with anyone else's aside changed is refused, saying what", () => {
  const no = (from, to, why) => assert.throws(() => addedAsides(COPY, COPY.replace(from, to), MARIA), why, String(from));
  no('~# Keep this.', '~# Keep that.', /isn't Maria's/);
  no('~# Keep this.\n', '', /isn't Maria's/);
  no('~~# The brown one.', '~~m The brown one.', /isn't Maria's/);
  no('~ A note.', '~m [ ] A note.', /isn't Maria's/);
  no('~m [ ] Which dog?', '~m [x] Which dog?', /someone else has replied|ticks a box/);
  no('~m [ ] Too soon.', '~m [x] Too soon.', /ticks a box/);
  no('~m [ ] Which dog?\n', '', /isn't an aside of Maria's/);
  no('~m [ ] Which dog?\n~~# The brown one.\n~~m Ah.\n', '~~# The brown one.\n', /someone else has replied/);
  no('~m [ ] Which dog?\n', '~m [ ] Which dog?\n~m [ ] Slipped in.\n', /someone else has replied/);
  no('~m [ ] Too soon.', '~m [ ] <i>Too</i> soon.', /HTML/);
  no('~m [ ] Too soon.', '~mz [ ] Too soon.', /topic the copy doesn't declare/);
  no('The end.', 'The End.', /copy's own text/);
});

test('taken into a branch the writer has worked in since, each finds its aside, or says why it can\'t', () => {
  const edited = COPY.replace('Which dog?', 'Which one?');
  const without = COPY.replace('~m [ ] Too soon.\n~~m Much.\n', '');
  const branch = COPY.replace('The dog ran.', 'It rained.\n\nThe dog ran.');
  assert.equal(into(branch, edited), branch.replace('Which dog?', 'Which one?'));
  assert.equal(into(branch, without), branch.replace('~m [ ] Too soon.\n~~m Much.\n', ''));
  // Resolved since, it's changed, and still resolved.
  assert.equal(into(branch.replace('[ ] Which', '[x] Which'), edited), branch.replace('[ ] Which dog?', '[x] Which one?'));
  // Replied to since: changed, but not taken out.
  const replied = branch.replace('~~m Much.\n', '~~m Much.\n~~# Is it?\n');
  assert.equal(into(replied, COPY.replace('Too soon.', 'Too late.')), replied.replace('Too soon.', 'Too late.'));
  assert.throws(() => into(replied, without), /someone else has replied to it, so it stays/);
  // Changed, or taken out, by the writer since.
  assert.throws(() => into(branch.replace('Which dog?', 'What dog?'), edited), /has changed in the branch/);
  assert.throws(() => into(branch.replace('~m [ ] Too soon.\n~~m Much.\n', ''), without), /has changed in the branch/);
});

test('an aside added after one of a thread goes after what the writer has answered there since, not between', () => {
  const returned = apply({ kind: 'aside', id: 'a1', line: at('The end'), alias: 'm', topics: ['c'], reply: false, text: 'New.' }).src;
  const branch = COPY.replace('~ A note.\n', '~ A note.\n~~# Mine too.\n');
  assert.equal(into(branch, returned), `${branch.trimEnd()}\n~mc [ ] New.\n`);
});
