import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Window } from 'happy-dom';
import { render } from '../src/render.js';

// A table an aside cuts is drawn as one: each piece with the whole table's columns (gh-321).

const page = (src) => {
  const { document } = new Window();
  document.body.innerHTML = render(src).body;
  return document;
};
const HEAD = '| PR | Area | Summary |\n|---|---|---|\n';
const ROWS = [
  '| #1 | docs | A long summary that fills the column as it wraps across it |\n',
  '| #2 | config | Short |\n',
  '| #3 | web | Another long summary that fills the column as it wraps across it |\n',
];
const widths = (table) => [...table.querySelectorAll('col')].map((c) => parseFloat(c.style.width));

test('every piece of a cut table has the same columns, worked out from the whole table', () => {
  const tables = [...page(`${HEAD}${ROWS[0]}~ an aside on the first row\n${ROWS[1]}${ROWS[2]}`).querySelectorAll('table')];
  assert.equal(tables.length, 3);
  for (const t of tables) {
    assert.ok(t.classList.contains('gm-cut'));
    assert.equal(t.firstElementChild.tagName, 'COLGROUP');
    assert.deepEqual(widths(t), widths(tables[0]));
  }
  const [pr, area, summary] = widths(tables[0]);
  assert.ok(pr < area && area < summary, `${pr}, ${area}, ${summary}`);
  assert.ok(pr >= 9, 'a narrow column has room for its longest word, on a phone too');
  assert.ok(Math.abs(pr + area + summary - 100) < 0.1);
});

test('its columns are the same wherever the aside is', () => {
  const cut = (k) => widths(page(HEAD + ROWS.map((r, i) => (i === k ? `${r}~ here\n` : r)).join('')).querySelector('table'));
  assert.deepEqual(cut(0), cut(1));
  assert.deepEqual(cut(1), cut(2));
});

test('a row keeps the stripe it has in the whole table', () => {
  const doc = page(`${HEAD}${ROWS[0]}~ one\n${ROWS[1]}${ROWS[2]}`);
  const striped = [...doc.querySelectorAll('tbody:not(.gm-odd) > tr:nth-child(even), tbody.gm-odd > tr:nth-child(odd)')];
  assert.deepEqual(striped.map((r) => r.cells[0].textContent), ['#2']);
});

test('a table no aside cuts keeps its own layout, beside one that is', () => {
  const [own, ...cut] = page(`${HEAD}${ROWS.join('')}\nBetween.\n\n${HEAD}${ROWS[0]}~ here\n${ROWS[1]}`).querySelectorAll('table');
  assert.equal(own.className, '');
  assert.equal(own.querySelector('colgroup'), null);
  assert.ok(cut.length > 1 && cut.every((t) => t.classList.contains('gm-cut')));
});

test('an empty column, and one of images, still have a width', () => {
  const [a, b, c] = widths(page('| | Shot | Words |\n|---|---|---|\n| | ![](a.png) | some words here |\n~ here\n| | ![](b.png) | more |\n').querySelector('table'));
  assert.ok(a > 0 && b > a && c > 0);
});

test('a word too long for its column breaks, and the short ones beside it keep their room', () => {
  const [a, b, c] = widths(page(`| N | Path | Words |\n|---|---|---|\n| #101 | ${'x'.repeat(200)} | some words |\n~ here\n`).querySelector('table'));
  assert.ok(a >= (4 + 4) / 80 * 100 - 0.1, `${a}%`);
  assert.ok(b > c && b < 85, `${b}%`);
});

test('with more words than a phone\'s column holds, the pieces are no narrower than they need, alike, so none breaks', () => {
  const doc = page('| PR | Area | Author | Opened | State | Summary |\n|---|---|---|---|---|---|\n| #101 | docs | Golden007-prog | 2026-12-01 | open | Says how it draws the composer, and where |\n~ a\n| #7 | config | jzheaux | 2026-11-30 | merged | Short |\n');
  const [first, ...rest] = [...doc.querySelectorAll('table')].map((t) => t.style.minWidth);
  assert.match(first, /^\d+(\.\d)?em$/);
  assert.ok(rest.length && rest.every((w) => w === first));
  assert.equal(page(`${HEAD}${ROWS[0]}~ here\n${ROWS[1]}`).querySelector('table').style.minWidth, '', 'three short columns fit as they are');
});
