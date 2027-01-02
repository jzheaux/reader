/**
 * Merging a branch into the file it's a branch of (#27): the branch is the
 * writer's own, so all of it goes, but what it has only for itself, its
 * `::: unmerged` blocks (features/unmerged) and its own keys, `branch-of`,
 * `mode` and `live-until` (src/branches.js). Then the branch goes to the
 * trash, so a branch merges once. The main version may be a branch itself:
 * what it has only for itself, it keeps.
 *
 * When the main version has changed since the branch started from it, the
 * two are merged line by line against the text the branch started from
 * (src/merge3.js): changes to different lines are taken together, and
 * changes to the same lines refuse the merge, naming them, as a picker
 * for those is for later.
 */

import path from 'node:path';
import { FEATURES } from '../features/index.js';
import { matched } from '../features/match.js';
import { frontMatter } from '../features/source.js';
import { branchOf, dropBranchKeys, keepBranchKeys, shortHash } from './branches.js';
import { merge3 } from './merge3.js';
import { PathError, ConflictError } from './content.js';

/** `text` without what's only in the branch, as the feature that knows says, which adds its blocks to `taken`. */
export function merged(text, taken = []) {
  const unmerge = FEATURES.find((f) => f.unmerge)?.unmerge ?? String;
  return unmerge(dropBranchKeys(text), taken);
}

const split = (text) => text.split(/\r?\n/);

/**
 * `out`, what a branch and `ours` came to, with what `now`, the main version,
 * has only for itself put back: its own keys, and `taken`, its blocks, which
 * were left out to make `ours`, each before the line it was before, or
 * else after the last one there still is, and any asides under that.
 */
function restored(out, ours, now, taken) {
  const eol = /\r\n/.test(out) ? '\r\n' : '\n';
  const lines = split(out);
  const to = matched(split(ours), lines);
  const top = frontMatter(lines)?.end ?? 0;
  const places = taken.map(({ at }) => {
    if (to[at] >= 0) return Math.max(top, to[at]);
    const before = to.slice(0, at).findLast((n) => n >= 0) ?? -1;
    let place = Math.max(top, before + 1);
    while (/^[ \t]*~/.test(lines[place] ?? '')) place++;
    return place;
  });
  for (const [i, block] of [...taken.entries()].reverse()) lines.splice(places[i], 0, ...block.lines);
  return keepBranchKeys(lines.join(eol), now);
}

/** `[start, end)`, counted from 0, as a person reads lines: "line 4", "lines 4 to 6", or "after line 3". */
function lines([start, end]) {
  if (end <= start) return `after line ${start}`;
  return end - start === 1 ? `line ${start + 1}` : `lines ${start + 1} to ${end}`;
}

/** Merges the branch at `rel` into its main version: `{ path, merged, trash }`. */
export function mergeInto(content, rel) {
  const { text } = content.read(rel);
  const of = branchOf(text);
  if (!of) throw new PathError(`${rel} doesn't say what it's a branch of`);
  const dir = path.posix.dirname(rel);
  const main = dir === '.' ? of.file : `${dir}/${of.file}`;
  if (main === rel) throw new PathError(`${rel} says it's a branch of itself`);
  let now;
  try {
    now = content.read(main);
  } catch {
    throw new PathError(`${main}, which ${rel} is a branch of, isn't there`);
  }
  const taken = [];
  const ours = merged(now.text, taken);
  let out = merged(text);
  if (shortHash(now.text) !== of.hash) {
    const base = content.base(of.hash);
    if (base == null) throw new ConflictError(`${main} has changed since ${rel} was branched from it, and the text it started from isn't kept, so they can't be merged`, now.mtime);
    const both = merge3(merged(base), ours, out);
    if (both.conflicts.length) {
      // Where they are in the main version as it's written.
      const at = [-1, ...matched(split(ours), split(now.text))];
      const where = both.conflicts.map(({ ours: [start, end] }) => lines(end > start ? [at[start + 1], at[end] + 1] : [at[start] + 1, at[start] + 1])).join(', ');
      throw new ConflictError(`${main} and ${rel} both changed ${where} of ${main}, so they can't be merged: make what's there the same in both, then merge again`, now.mtime);
    }
    out = both.text;
  }
  content.write(main, restored(out, ours, now.text, taken), { baseMtime: now.mtime, explicit: true });
  const { trash } = content.trash(rel);
  return { path: main, merged: rel, trash };
}
