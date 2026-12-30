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
// Each column's width in digits (`ch`) where the speaker's column is `page` of them wide, as a browser works it out.
const PAGE = 68; // Edit's pane, on a laptop
const PHONE = 46;
const widths = (table, page = PAGE) => {
  const least = parseFloat(table.getAttribute('style').match(/min-width: ([\d.]+)ch/)[1]);
  const cols = [...table.querySelectorAll('col')].map((c) => {
    const css = c.getAttribute('style');
    if (!css) return null;
    const [, word, share, past] = css.match(/^width: calc\(([\d.]+)ch \+ ([\d.]+) \* max\(0ch, 100cqi - ([\d.]+)ch\)\)$/).map(Number);
    return word + share * Math.max(0, page - past);
  });
  const rest = Math.max(page, least) - cols.reduce((n, w) => n + w, 0);
  return cols.map((w) => w ?? rest);
};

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
  const [phone] = widths(tables[0], PHONE);
  assert.ok(phone >= 4.3, 'a narrow column has room for its longest word, on a phone too');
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
  const [table] = page(`| N | Path | Words |\n|---|---|---|\n| #101 | ${'x'.repeat(200)} | some words |\n~ here\n`).querySelectorAll('table');
  const [a, b, c] = widths(table);
  assert.ok(a >= 6.3, `${a}ch`);
  assert.ok(b > c && c >= 7, `${b}ch, ${c}ch`);
  assert.ok(parseFloat(table.style.minWidth) <= PAGE, 'and it still fits a page');
});

const REPORT = '| PR | Area | Author | Opened | State | Summary |\n|---|---|---|---|---|---|\n| #101 | docs | Maria | 2026-12-01 | open | Says how the composer is drawn, and where it sits beside the line |\n~ a\n| #102 | config | Theo | 2026-12-02 | merged | Short |\n';

test('a wide table\'s wordy column has the room its short ones leave, on a page', () => {
  // Chromium's own, uncut, in digits: 6.3, 7.3, 7.1, 9.6 (its dates broken), 8.2 and 30.
  const [pr, area, author, opened, state, summary] = widths(page(REPORT).querySelector('table'));
  for (const [w, own] of [[pr, 6.3], [area, 7.3], [author, 7.1], [state, 8.2]]) assert.ok(w >= own && w < own + 1.5, `${w}ch, ${own}ch uncut`);
  assert.ok(opened >= 11.6 && opened < 13, 'a date is whole');
  assert.ok(summary > 24, `${summary}ch`);
});

test('two wordy columns share what\'s left by how much each has to say', () => {
  const [n, a, b] = widths(page(`| N | Before | After |\n|---|---|---|\n| #1 | ${'some words '.repeat(8)} | ${'some words '.repeat(4)} |\n~ here\n`).querySelector('table'));
  assert.ok(n < 7 && a > b * 1.4 && a < b * 2.2, `${n}, ${a}, ${b}`);
});

test('with more words than a phone\'s column holds, the pieces are no narrower than they need, alike, so none breaks', () => {
  const [first, ...rest] = [...page(REPORT).querySelectorAll('table')].map((t) => t.style.minWidth);
  assert.ok(parseFloat(first) > PHONE && parseFloat(first) < 56, first);
  assert.ok(rest.length && rest.every((w) => w === first));
  const three = page(`${HEAD}${ROWS[0]}~ here\n${ROWS[1]}`).querySelector('table');
  assert.ok(parseFloat(three.style.minWidth) < PHONE, 'three short columns fit as they are');
});
