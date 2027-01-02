/**
 * Branches (#27): a version of a document that says, in its front matter,
 * what it's a branch of and the text it started from,
 * `branch-of: story.md@1a2b3c4d5e6f`, so it can be merged back, and so an
 * export of it carries where it came from.
 *
 * The text it started from is kept in `.reader/bases/<hash>.md`, for a
 * merge to compare the main version with; a branch's own keys, `branch-of`,
 * `mode` and `live-until`, are left out when it's merged.
 *
 * `live-until: 2026-11-27` (or `2026-11-27 18:00`) serves a branch in a
 * review mode (`mode: commenting`, `filling`, or both: src/modes.js) as a
 * live review page until then (src/review.js), read
 * as `open-until:` is: a day alone is to the end of that day, by this
 * machine's clock.
 */

import crypto from 'node:crypto';
import { frontMatter } from '../static/markdown.js';
import { readModes } from './modes.js';
import { besideOf } from './beside.js';
import { closesAt } from './page.js';
import { timeOf } from './pacing.js';

/** The keys a branch has for itself, which a merge leaves out. */
export const BRANCH_KEYS = ['branch-of', 'mode', 'live-until'];

/** A text's short hash, as `branch-of` names it. */
export const shortHash = (text) => crypto.createHash('sha256').update(String(text)).digest('hex').slice(0, 12);

const split = (text) => {
  const s = String(text);
  return { lines: s.split(/\r?\n/), eol: /\r\n/.test(s) ? '\r\n' : '\n' };
};

/**
 * `text` with each of `entries`, `{ key: value }`, set in its front matter:
 * a key it has is written over, at its place; one it hasn't goes at its
 * end; and front matter is made, `---`, when there's none. A value of null
 * takes the key out. A key is found wherever it's read, indented too, and
 * one written twice is left once, or not at all.
 */
export function setKeys(text, entries) {
  const { lines, eol } = split(text);
  const m = frontMatter(lines);
  const body = m ? lines.slice(m.end) : lines;
  const inner = m ? lines.slice(1, m.end - 1) : [];
  const open = m ? lines[0] : '---';
  const close = m ? lines[m.end - 1] : '---';
  const left = new Map(Object.entries(entries));
  // Which of the lines have one of them (`entry` gives `mode x` for `mode` too, as a kind and its alias).
  const at = new Map((m?.meta.entry(...left.keys()) ?? []).map((e) => [e.at - 1, e.key.toLowerCase()]).filter(([, k]) => left.has(k)));
  const out = [];
  for (const [n, l] of inner.entries()) {
    const k = at.get(n);
    if (k == null) out.push(l);
    else if (left.get(k) != null) out.push(`${k}: ${left.get(k)}`);
    left.delete(k);
  }
  for (const [k, v] of left) if (v != null) out.push(`${k}: ${v}`);
  if (!out.length) return (m ? body : lines).join(eol);
  return [open, ...out, close, ...body].join(eol);
}

/** `text` with the keys `from` has for itself as a branch, each line of them as it's written there, after the line it was after, or at the end. */
export function keepBranchKeys(text, from) {
  const had = split(from).lines;
  const own = (frontMatter(had)?.meta.entry(...BRANCH_KEYS) ?? []).filter((e) => BRANCH_KEYS.includes(e.key.toLowerCase()));
  if (!own.length) return text;
  const { lines, eol } = split(text);
  const end = frontMatter(lines)?.end ?? 0;
  const matter = end ? lines.slice(0, end) : ['---', '---'];
  for (const { at, line } of own) {
    const after = at === 1 ? 0 : matter.indexOf(had[at - 1], 1);
    matter.splice(after < 0 ? matter.length - 1 : after + 1, 0, line);
  }
  return [...matter, ...lines.slice(end)].join(eol);
}

/** `text` without the keys a branch has for itself. */
export const dropBranchKeys = (text) => setKeys(text, Object.fromEntries(BRANCH_KEYS.map((k) => [k, null])));

/** The mode `text`'s front matter says it's in, as written, in lower case (`commenting, filling`), or null. */
export function modeOf(text) {
  const v = frontMatter(split(text).lines)?.meta?.mode;
  return typeof v === 'string' && v.trim() ? v.trim().toLowerCase() : null;
}

/**
 * What `text`, a branch, lets a reviewer do, as its mode says (src/modes.js):
 * `{ commenting, filling }`, or null when it isn't in a review mode.
 */
export const modesOf = (text) => readModes(modeOf(text));

/** How long `text` says it takes (`time:`, src/pacing.js), in seconds, or null. */
export const timeIn = (text) => timeOf(frontMatter(split(text).lines)?.meta);

/** The address `text`'s `beside:` gives (src/beside.js), or null. */
export const besideIn = (text) => besideOf(frontMatter(split(text).lines)?.meta?.beside);

/** Why `text` isn't in a review mode, or null when it is. */
export function notReviewed(text) {
  const mode = modeOf(text);
  if (modesOf(text)) return null;
  return mode == null ? 'it needs mode: commenting, filling, or both'
    : `its mode, ${mode}, isn't commenting, filling, or both`;
}

/** What `text` says it's a branch of, `{ file, hash }`, or null. */
export function branchOf(text) {
  const m = frontMatter(split(text).lines);
  const v = m?.meta?.['branch-of'];
  const at = typeof v === 'string' ? /^(.+)@([0-9a-f]{6,64})$/.exec(v.trim()) : null;
  return at ? { file: at[1], hash: at[2] } : null;
}

const WHEN = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?$/;

/**
 * A time as `open-until:` writes it, `2026-11-27` or `2026-11-27 18:00`, as
 * ms by this machine's clock: the time given, or the start of the next day
 * for a day alone; null when it isn't one.
 */
export function untilTime(written) {
  const m = WHEN.exec(String(written ?? '').trim().replace(/^(["'])(.*)\1$/, '$2'));
  if (!m) return null;
  const [year, month, day] = m.slice(1, 4).map(Number);
  const hour = m[4] == null ? null : Number(m[4]);
  const minute = m[5] == null ? 0 : Number(m[5]);
  if (hour != null && (hour > 23 || minute > 59)) return null;
  const d = new Date(0);
  d.setFullYear(year, month - 1, day);
  if (d.getMonth() !== month - 1 || d.getDate() !== day) return null;
  if (hour == null) d.setDate(day + 1);
  d.setHours(hour ?? 0, minute, 0, 0);
  return d.getTime();
}

/**
 * Whether `text`, a branch, is a live review page at `now`: null when it
 * says no `live-until`; else `{ until, at, live, why }`, `until` as written,
 * `at` when it ends (null if it can't be read), and `why` it isn't live
 * when it isn't: not in a review mode, a time that can't be read, or past.
 */
export function liveOf(text, now = Date.now()) {
  const meta = frontMatter(split(text).lines)?.meta;
  const until = typeof meta?.['live-until'] === 'string' ? meta['live-until'].trim() : null;
  if (!until) return null;
  const at = untilTime(until);
  const why = notReviewed(text)
    ?? (at == null ? `its live-until can't be read: ${until}`
      : now >= at ? 'its live-until has passed'
        : null);
  return { until, at, live: !why, why };
}

/**
 * What a reviewer may do with `text`, a branch, at `now`: `{ state, why,
 * openUntil, liveUntil }`. Its `state` is `open` until its `open-until`,
 * `read-only` from then until its `live-until`, and `closed` after; with no
 * `open-until`, it's open to the end. It's null, with `why`, when it was
 * never to be served (`liveOf`). The dates are as they're written.
 */
export function stateOf(text, { now = Date.now() } = {}) {
  const live = liveOf(text, now);
  const written = frontMatter(split(text).lines)?.meta.entry('open-until')[0]?.value;
  const said = { openUntil: written ?? null, liveUntil: live?.until ?? null };
  if (!live) return { state: null, why: 'it has no live-until', ...said };
  if (!live.live) return live.at != null && now >= live.at && modesOf(text) ? { state: 'closed', why: live.why, ...said } : { state: null, why: live.why, ...said };
  const closes = openUntilOf(text);
  return { state: closes != null && now >= closes ? 'read-only' : 'open', why: null, ...said };
}

/** When `text`'s `open-until:` closes it, in ms, as the page says it does (src/page.js), or null. */
export const openUntilOf = (text) => closesAt(frontMatter(split(text).lines)?.meta);
