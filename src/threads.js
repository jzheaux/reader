/**
 * How many threads are still open in each file the list shows, and how many
 * of those are waiting on who's writing (gh-255), as the feature that has
 * threads counts them (its `threads`, asides'): a file with a reply they
 * haven't answered says so beside its name.
 *
 * A file is read whole for this, so each is counted once, and again only
 * when it's changed on disk.
 */

import { FEATURES } from '../features/index.js';

const counters = FEATURES.map((f) => f.threads).filter(Boolean);

/** How many threads are `open` in `text`, a file as written, and how many of those are `waiting` on `me`, by first name. */
export function openThreads(text, me) {
  const counts = counters.map((count) => count(text, me));
  const all = (which) => counts.reduce((n, c) => n + c[which], 0);
  return { waiting: all('waiting'), open: all('open') };
}

/** `count(files)`: `files`, as `content` lists them, each with `threads`, as `openThreads` counts them for `me`, when it has any open. */
export function threadCounter(content, me) {
  let known = new Map(); // path -> { at, threads }, as it was last on disk
  return (files) => {
    const now = new Map();
    const out = files.map((f) => {
      if (f.type !== 'md') return f;
      const at = `${f.mtime} ${f.size}`;
      let seen = known.get(f.path);
      if (seen?.at !== at) {
        let threads = null;
        // Listed but not readable, or gone since: it has none to show.
        try { threads = openThreads(content.read(f.path).text, me); } catch { /* none */ }
        seen = { at, threads };
      }
      now.set(f.path, seen);
      return seen.threads?.open ? { ...f, threads: seen.threads } : f;
    });
    known = now;
    return out;
  };
}
