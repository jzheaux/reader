/**
 * How far along a reviewer is with a document: its section boxes
 * (`## [ ] Home page`) done, out of all of them, as each says whether it's
 * done, by its own `[x]` or by everything in it being done. With none, the
 * boxes and the questions on the page, as `progress:[]` counts them. A
 * thread's box is the writer's, so it isn't counted. A branch sent for
 * comments only (src/modes.js) has nothing to do: its form isn't for filling in.
 */

import { render } from './render.js';
import { modesOf } from './branches.js';

const ASIDE = /^[ \t]*~/;

/** `{ done, of }` for `text`; `of` is 0 when there's nothing on it to do. */
export function progressOf(text) {
  if (modesOf(text)?.filling === false) return { done: 0, of: 0 };
  const lines = String(text).split(/\r?\n/);
  const sections = [];
  const others = [];
  for (const [, attrs] of render(String(text), { lines: true }).body.matchAll(/<[a-z][\w-]*\b([^>]*)>/gi)) {
    const m = /\sdata-(?:done|answered)="(true|false)"/.exec(attrs);
    if (!m) continue;
    const line = Number(/\sdata-line="(\d+)"/.exec(attrs)?.[1] ?? NaN);
    if (ASIDE.test(lines[line] ?? '')) continue;
    (/\sclass="[^"]*\bsection-done\b/.test(attrs) ? sections : others).push(m[1] === 'true');
  }
  const counted = sections.length ? sections : others;
  return { done: counted.filter(Boolean).length, of: counted.length };
}
