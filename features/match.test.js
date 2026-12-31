import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matched } from './match.js';

/** The length of the longest run in common, by the whole table. */
function longest(a, b) {
  const t = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) t[i][j] = a[i] === b[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  return t[0][0];
}

test('each line is matched with one that reads the same, in order, as many as can be', () => {
  assert.deepEqual(matched(['a', 'b', 'c'], ['a', 'x', 'c']), [0, -1, 2]);
  assert.deepEqual(matched([], ['a']), []);
  // Every pair of texts of up to four lines, of three kinds.
  const texts = [[]];
  for (let from = 0, n = 0; n < 4; n++) {
    const to = texts.length;
    for (; from < to; from++) for (const l of 'abc') texts.push([...texts[from], l]);
  }
  for (const a of texts) {
    for (const b of texts) {
      const pairs = matched(a, b).flatMap((j, i) => (j < 0 ? [] : [[i, j]]));
      assert.ok(pairs.every(([i, j], k) => a[i] === b[j] && (!k || j > pairs[k - 1][1])), `${a} and ${b}`);
      assert.equal(pairs.length, longest(a, b), `${a} and ${b}`);
    }
  }
});

test('two long texts that differ a little at both ends are matched; too far apart, it says so, and matches only the ends', () => {
  const book = Array.from({ length: 60000 }, (_, i) => (i % 2 ? '' : `Verse ${i}.`));
  const map = matched(book, ['New.', '', ...book, '', 'Newer.'], () => assert.fail('it costs only what differs'));
  assert.ok(map.every((j, i) => j === i + 2 || !book[i]), 'every verse');
  const ends = (mid) => ['first', ...mid, 'last'];
  let told = 0;
  const far = matched(ends(book), ends(book.toReversed()), () => told++);
  assert.equal(told, 1);
  assert.deepEqual([far[0], far[1], far.at(-1)], [0, -1, book.length + 1]);
});
