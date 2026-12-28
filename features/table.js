/**
 * A table cut into rows (features/rows.js), drawn as the one table it is
 * (gh-321). Each piece is a `<table>` of its own, which a browser would size
 * to its own cells, so every piece is given the same columns, worked out
 * from the whole table: as wide as the speaker's column, each column a share
 * of it, as a browser would lay the whole table out.
 */

// In characters, near enough for a share: the speaker's column on a phone and
// at its widest, and a cell's padding.
const NARROW = 52;
const WIDE = 80;
const PADDING = 4;
// How wide a character of a table is, near enough, in its own ems.
const CHAR = 0.47;
// What's drawn that isn't text, an image or a feature's own, as wide as a short word or two.
const DRAWN = 8;

/** The text of a cell, by its inline token, with something as wide standing for what isn't text. */
function textOf(inline) {
  return (inline.children ?? []).map((c) => {
    if (c.type === 'text' || c.type === 'code_inline') return c.content;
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
 * column's share of its width, in percent, and `least`, the least width it
 * can be, in its own ems, for no word to break, or null when a phone's
 * column is enough; narrower, it runs past the edge, as a whole table does.
 *
 * The shares are as CSS lays a table out, no column narrower than its
 * longest word, and what's left shared by how much more each has to say.
 * One share serves every width of page, so it's worked out for a phone's
 * column, where a narrow column would be crushed first, or as much more as
 * the table's words need; past the widest, the longest words break.
 */
export function layout(tokens, open) {
  const cols = [];
  let col = 0;
  for (let i = open + 1; tokens[i] && tokens[i].type !== 'table_close'; i++) {
    const t = tokens[i];
    if (t.type === 'tr_open') col = 0;
    if (t.type !== 'th_open' && t.type !== 'td_open') continue;
    const text = tokens[i + 1]?.type === 'inline' ? textOf(tokens[i + 1]) : '';
    const c = cols[col] ??= { word: 0, part: 0, all: 0 };
    c.word = Math.max(c.word, ...text.split(/\s+/).map((w) => w.length));
    // A line may break after a hyphen or a slash, as in a date or a path.
    c.part = Math.max(c.part, ...text.split(/\s+|(?<=[-/])/).map((w) => w.length));
    c.all = Math.max(c.all, text.trim().length);
    col += 1;
  }
  const sum = (of) => cols.reduce((n, c) => n + of(c), 0);
  const line = Math.min(WIDE, Math.max(NARROW, sum((c) => c.word + PADDING)));
  const longest = cap(cols.map((c) => c.word), line - cols.length * PADDING);
  const least = (c) => Math.min(c.word, longest) + PADDING;
  const most = (c) => c.all + PADDING;
  // Room for all of it on a line each, or for its words and some of the rest.
  const more = sum(most) - sum(least);
  const width = sum(most) <= line ? most
    : (c) => least(c) + ((most(c) - least(c)) * Math.max(0, line - sum(least))) / more;
  const total = sum(width);
  const chars = Math.min(WIDE, Math.max(...cols.map((c) => ((c.part + PADDING) * total) / width(c))));
  return {
    widths: cols.map((c) => Math.round((width(c) / total) * 10000) / 100),
    least: chars > NARROW ? Math.round(chars * CHAR * 10) / 10 : null,
  };
}

/** The tokens of a `<colgroup>`, each column its share. */
export function colgroup(Token, widths) {
  return [
    Object.assign(new Token('colgroup_open', 'colgroup', 1), { block: true }),
    ...widths.map((w) => {
      const col = new Token('col', 'col', 0);
      col.attrSet('style', `width: ${w}%`);
      return col;
    }),
    Object.assign(new Token('colgroup_close', 'colgroup', -1), { block: true }),
  ];
}
