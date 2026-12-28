/**
 * How many threads are still open in each file the list shows (gh-255), as
 * the feature that has threads counts them (its `threads`, asides'): a file
 * with something still to talk through says so beside its name.
 *
 * A file is read whole for this, so each is counted once, and again only
 * when it's changed on disk.
 */

import { FEATURES } from '../features/index.js';

const counters = FEATURES.map((f) => f.threads).filter(Boolean);

/** How many threads are open in `text`, a file as written. */
export const openThreads = (text) => counters.reduce((n, count) => n + count(text), 0);

/** `count(files)`: `files`, as `content` lists them, each with `threads` when it has any open. */
export function threadCounter(content) {
  let known = new Map(); // path -> { at, threads }, as it was last on disk
  return (files) => {
    const now = new Map();
    const out = files.map((f) => {
      if (f.type !== 'md') return f;
      const at = `${f.mtime} ${f.size}`;
      let seen = known.get(f.path);
      if (seen?.at !== at) {
        let threads = 0;
        // Listed but not readable, or gone since: it has none to show.
        try { threads = openThreads(content.read(f.path).text); } catch { /* none */ }
        seen = { at, threads };
      }
      now.set(f.path, seen);
      return seen.threads ? { ...f, threads: seen.threads } : f;
    });
    known = now;
    return out;
  };
}
