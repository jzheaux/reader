/**
 * A table cut into rows (features/rows.js), drawn as the one table it is
 * (gh-321). Each piece is a `<table>` of its own, which a browser would size
 * to its own cells, so every piece is given the same columns, worked out
 * from the whole table: together as wide as the speaker's column, each as
 * wide as a browser would lay the whole table out.
 *
 * A browser gives each column its longest word, and shares what's left of
 * the page's width by how much more each has to say. The server knows the
 * words but not the width, so each column is written as that sum, for the
 * browser to finish: `calc(6ch + 0.4 * max(0ch, 100cqi - 50ch))`, where
 * `100cqi` is the speaker's column (src/columns.css).
 */

// All in `ch`, the width of a digit in the page's own font, whichever it is.
// A letter's width, near enough: the narrow ones, the wide ones, and the rest.
const LETTERS = [[/[\sfijlrtI.,:;'|!()[\]/-]/, 0.67], [/[MW@%]/, 1.7], [/[A-Zmw&]/, 1.4]];
// A header's letters are bold, but smaller.
const HEADER = 0.9;
// A cell's padding and border, 2.3, and a little over, so a word never just misses.
const PADDING = 2.8;
// The most a table's words can widen it to, about a page's speaker's column: past it, the longest break.
const WIDE = 67.5;
// What's drawn that isn't text, an image or a feature's own, as wide as a short word or two.
const DRAWN = 8;

const ch = (text) => [...text].reduce((n, l) => n + (LETTERS.find(([of]) => of.test(l))?.[1] ?? 1), 0);

/** The text of a cell, by its inline token, with something as wide standing for what isn't text. */
function textOf(inline) {
  return (inline.children ?? []).map((c) => {
    if (c.type === 'text') return c.content;
    if (c.type === 'code_inline') return c.content.replace(/\S/g, 'x'); // its letters are all one width
    if (c.type === 'softbreak' || c.type === 'hardbreak') return ' ';
    return c.nesting ? '' : 'x'.repeat(DRAWN);
  }).join('');
}

/** The longest a word can be for `words`, one to a column, to fit in `room`: the short ones whole, the rest alike. */
function cap(words, room) {
  let left = room;
  const sorted = [...words].sort((a, b) => a - b);
  for (const [i, w] of sorted.entries()) {
    const each = left / (sorted.length - i);
    if (w > each) return Math.max(1, each);
    left -= w;
  }
  return Infinity;
}

/**
 * How the table that `tokens[open]` opens is laid out: `widths`, each
 * column's width in CSS, or '' for the one with the most to say, which has
 * what the others leave; and `least`, the least width the table can be, in
 * `ch`, for no word to break. On a page narrower than that it runs
 * past the edge, as a whole table does.
 */
export function layout(tokens, open) {
  const cols = [];
  let col = 0;
  for (let i = open + 1; tokens[i] && tokens[i].type !== 'table_close'; i++) {
    const t = tokens[i];
    if (t.type === 'tr_open') col = 0;
    if (t.type !== 'th_open' && t.type !== 'td_open') continue;
    const text = tokens[i + 1]?.type === 'inline' ? textOf(tokens[i + 1]).trim() : '';
    const size = t.type === 'th_open' ? HEADER : 1;
    const c = cols[col] ??= { word: 0, all: 0 };
    c.word = Math.max(c.word, ...text.split(/\s+/).map((w) => ch(w) * size));
    c.all = Math.max(c.all, ch(text) * size);
    col += 1;
  }
  const sum = (of) => cols.reduce((n, c) => n + of(c), 0);
  const longest = cap(cols.map((c) => c.word), WIDE - cols.length * PADDING);
  const word = (c) => Math.min(c.word, longest) + PADDING;
  const least = sum(word);
  // How much more each has to say than its longest word, or, if none has, its word again.
  const more = sum((c) => c.all - c.word) > 0 ? (c) => c.all - c.word : word;
  const most = cols.reduce((a, c) => (more(c) > more(a) ? c : a));
  const round = (n) => Math.round(n * 100) / 100;
  return {
    widths: cols.map((c) => (c === most ? ''
      : `calc(${round(word(c))}ch + ${(more(c) / sum(more)).toFixed(4)} * max(0ch, 100cqi - ${round(least)}ch))`)),
    least: round(least),
  };
}

/** The tokens of a `<colgroup>`, each column its width. */
export function colgroup(Token, widths) {
  return [
    Object.assign(new Token('colgroup_open', 'colgroup', 1), { block: true }),
    ...widths.map((w) => {
      const col = new Token('col', 'col', 0);
      if (w) col.attrSet('style', `width: ${w}`);
      return col;
    }),
    Object.assign(new Token('colgroup_close', 'colgroup', -1), { block: true }),
  ];
}
