/**
 * A three-way merge of lines (#27): what a branch
 * changed since its base, and what the main version changed since, taken
 * together when they touch different lines, as git's merge does.
 *
 *   merge3(base, ours, theirs) -> { text, conflicts }
 *
 * Each side is compared with the base by its longest common run of lines.
 * A line all three keep is where they agree; between two of those, a
 * stretch only one side changed takes that side, one both changed the same
 * way takes it once, and one they changed differently is a conflict, kept
 * as ours in `text` and named in `conflicts` as `{ base, ours, theirs }`,
 * each `[start, end)` in its own lines, counted from 0. Two sides too far
 * apart to be matched whole (features/match.js) are one stretch between what
 * they start and end with alike, so nothing of either is lost.
 */

import { matched } from '../features/match.js';

const split = (text) => String(text).split(/\r?\n/);

const same = (x, y) => x.length === y.length && x.every((l, i) => l === y[i]);

/** Merges `ours` and `theirs`, each changed from `base`: `{ text, conflicts }`, in `ours`'s line endings. */
export function merge3(base, ours, theirs) {
  const o = split(ours);
  const b = split(base);
  const t = split(theirs);
  const eol = /\r\n/.test(String(ours)) ? '\r\n' : '\n';
  const mo = matched(b, o);
  const mt = matched(b, t);
  const out = [];
  const conflicts = [];
  let i = 0;
  let io = 0;
  let it = 0;
  /** The stretch up to a line all three keep: base `[i, k)`, ours `[io, ko)`, theirs `[it, kt)`. */
  const stretch = (k, ko, kt) => {
    const sb = b.slice(i, k);
    const so = o.slice(io, ko);
    const st = t.slice(it, kt);
    if (same(so, sb)) out.push(...st);
    else if (same(st, sb) || same(so, st)) out.push(...so);
    else {
      conflicts.push({ base: [i, k], ours: [io, ko], theirs: [it, kt] });
      out.push(...so);
    }
  };
  for (let k = 0; k < b.length; k++) {
    if (mo[k] < io || mt[k] < it) continue;
    stretch(k, mo[k], mt[k]);
    out.push(b[k]);
    i = k + 1;
    io = mo[k] + 1;
    it = mt[k] + 1;
  }
  stretch(b.length, o.length, t.length);
  return { text: out.join(eol), conflicts };
}
