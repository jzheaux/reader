/**
 * What a review copy (#68) takes of asides: a reviewer's asides, sent back
 * as changes to the copy they were given, checked one at a time and written
 * into it as `writeAside` writes one (gh-315). It runs on the server, which
 * checks what comes back, and on the copy's own page, which draws the
 * reviewer's asides as they write them and checks them as a courtesy.
 *
 * A change is the composer's record (gh-320), with what it is, an id, and
 * the text of the line it's about as the page showed it:
 *
 *   { kind: 'aside', id, line, lineText, alias, topics, words, nth, style, reply, text }
 *
 * `line` counts in the copy as it was sent, as `data-line` does, so a change
 * says where it goes whatever the reviewer added above it. Changes are
 * written in their order, each under the asides already there, so a reply
 * finds the thread it answers.
 *
 * One of their own can be written again or taken out (gh-344). One the copy
 * was sent with, on `line`, its first, says what it is now, or that it's gone:
 *
 *   { kind: 'aside-edit', id, line, alias, topics, style, text }
 *   { kind: 'aside-delete', id, line, alias }
 *
 * One written on the page is its own change, sent again with the same `id`
 * and what it says now, or, to take it out, as an `aside-delete` with no
 * `line`. Deletes are made last, so what was written into a thread before
 * it was taken out still finds it.
 *
 * Reached by the core through the feature's descriptor (index.js,
 * `review`), as it's the feature that knows its syntax.
 */

import { writeAside, changeAside, removeAside, readAside, readAsides, partsOf, inVoice, keyIn, declareReviewer } from './write.js';
import { STYLES } from '../mark.js';

// What an aside in a review may be, at most.
export const LIMITS = { text: 2000, words: 200, lineText: 2000, topics: 16 };
// What a change can be: an aside written, or one of the reviewer's own changed or taken out.
const CHANGES = ['aside', 'aside-edit', 'aside-delete'];
const ID = /^[A-Za-z0-9_-]{1,64}$/;
// Every control character, and the two that end a line in JavaScript.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;

/** A change refused, saying which. */
export class ReviewError extends Error {
  status = 422;
  constructor(message, change) {
    super(message);
    this.change = change;
  }
}

const named = (c) => (typeof c?.id === 'string' && ID.test(c.id) ? `Change ${c.id}` : 'A change');

/** A link's or an image's destination, as markdown-it reads it: entities and spaces undone. */
function destination(s) {
  return s
    .replace(/&#x([0-9a-f]+);?/gi, (m, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);?/g, (m, d) => String.fromCodePoint(Number(d)))
    .replace(/&colon;/gi, ':')
    // eslint-disable-next-line no-control-regex
    .replace(/[\s\u0000-\u001f]+/g, '')
    .toLowerCase();
}

/**
 * Why `text`, an aside's, can't go into the writer's file as it is, or
 * null when it can: it's one line, with no control characters, no longer
 * than `LIMITS.text`; and its markdown has no raw HTML, no link that runs a
 * script or carries a file of its own (`javascript:`, `vbscript:`,
 * `data:`), and no image, which would load as the writer opened it.
 */
export function textRefused(text) {
  if (typeof text !== 'string' || !text.trim()) return 'it says nothing';
  if (/[\r\n]/.test(text)) return 'its text is more than one line';
  if (CONTROL.test(text)) return 'its text has a control character in it';
  if (text.length > LIMITS.text) return `its text is longer than ${LIMITS.text} characters`;
  if (/<\/?[a-z!?]/i.test(text)) return 'its text has HTML in it';
  if (/(?:^|[^\\])!\[/.test(text)) return 'its text has an image in it';
  for (const m of text.matchAll(/\]\(\s*<?([^)>]*)/g)) {
    if (/^(?:javascript|vbscript|data):/.test(destination(m[1]))) return 'its text links to a script';
  }
  return null;
}

/**
 * The change, as a review copy's reviewer may make it, with only the fields
 * it's known by; or a ReviewError, thrown, naming it and saying why not.
 * `alias` is the reviewer the copy was issued to, and `lines` how many
 * lines the copy has. Whether its line takes an aside, and its topics are
 * declared, is for `applyAsides` to say, as it writes it.
 */
export function checkAside(change, { alias, lines }) {
  const no = (why) => { throw new ReviewError(`${named(change)}: ${why}`, change?.id); };
  if (!change || typeof change !== 'object' || Array.isArray(change)) no('it isn\'t a change');
  if (!CHANGES.includes(change.kind)) no(`it's a kind reader doesn't know: ${JSON.stringify(change.kind)}`);
  if (typeof change.id !== 'string' || !ID.test(change.id)) no(`its id isn't one: ${JSON.stringify(change.id)}`);
  const signed = () => { if (change.alias !== alias) no(`it's signed ${JSON.stringify(change.alias)}, not as the reviewer the copy is for`); };
  if (change.kind === 'aside-delete' && change.line == null) {
    signed();
    return { kind: change.kind, id: change.id, alias };
  }
  if (!Number.isInteger(change.line) || change.line < 0 || change.line >= lines) no(`it's about line ${JSON.stringify(change.line)}, which the copy doesn't have`);
  signed();
  if (change.kind === 'aside-delete') return { kind: change.kind, id: change.id, line: change.line, alias };
  const topics = change.topics ?? [];
  if (!Array.isArray(topics) || topics.length > LIMITS.topics || !topics.every((t) => typeof t === 'string')) no('its topics aren\'t a list of aliases');
  if (change.reply != null && typeof change.reply !== 'boolean') no('it doesn\'t say whether it\'s a reply');
  if (change.lineText != null && (typeof change.lineText !== 'string' || change.lineText.length > LIMITS.lineText || CONTROL.test(change.lineText))) no('the text of its line isn\'t one line of text');
  if (change.kind === 'aside-edit') {
    if (change.style != null && !STYLES.includes(change.style)) no(`it marks its words a way reader doesn't know: ${JSON.stringify(change.style)}`);
    const refused = textRefused(change.text);
    if (refused) no(refused);
    return { kind: change.kind, id: change.id, line: change.line, alias, topics, ...(change.style != null && { style: change.style }), text: change.text };
  }
  if (change.words != null) {
    if (typeof change.words !== 'string' || !change.words.trim() || change.words.length > LIMITS.words || CONTROL.test(change.words)) no('the words it\'s about aren\'t a few words on one line');
    if (change.nth != null && !(Number.isInteger(change.nth) && change.nth >= 1 && change.nth <= 999)) no('it doesn\'t say which of its words it means');
  } else if (change.nth != null || change.style != null) no('it marks words without saying which');
  if (change.style != null && !STYLES.includes(change.style)) no(`it marks its words a way reader doesn't know: ${JSON.stringify(change.style)}`);
  const why = textRefused(change.text);
  if (why) no(why);
  const out = { kind: 'aside', id: change.id, line: change.line, lineText: change.lineText ?? '', alias, topics, reply: Boolean(change.reply), text: change.text };
  if (change.words != null) {
    out.words = change.words;
    if (change.nth != null) out.nth = change.nth;
    if (change.style != null) out.style = change.style;
  }
  return out;
}

/**
 * The copy, `sent`, with `changes` written into it in order, each by
 * `writeAside`, or by `changeAside`, and last the ones that take an aside
 * out, by `removeAside`: `{ src, origin, ids }`, `origin` being, for each
 * line of `src`, the copy's line it is, or null for a line of an aside
 * written here, and `ids` the id of the change that wrote it, or null. An
 * aside written again keeps the copy's line for its first.
 * One that can't be written is a ReviewError, naming it. `together` says
 * they may be from more than one page of the same reviewer's, neither
 * knowing of the other's: two about one line are then each written, rather
 * than the second refused.
 */
export function applyAsides(sent, changes, { together = false } = {}) {
  let src = String(sent);
  const origin = src.split(/\r?\n/).map((_, i) => i);
  const ids = origin.map(() => null);
  const gone = changes.filter((c) => c.kind === 'aside-delete' && c.line != null);
  for (const c of [...changes.filter((x) => x.kind !== 'aside-delete'), ...gone]) {
    const at = origin.indexOf(c.line);
    if (at < 0) throw new ReviewError(`${named(c)}: it's about line ${c.line}, which the copy doesn't have`, c.id);
    const { line, alias, topics, words, nth, style, reply, text } = c;
    let now;
    let was = 0;
    let from = [];
    try {
      if (c.kind === 'aside-delete') {
        now = removeAside(src, { line: at, alias });
        was = now.lines;
      } else if (c.kind === 'aside-edit') {
        was = readAside(src, { line: at, alias })?.raw.length ?? 0;
        now = changeAside(src, { line: at, alias, topics, style, text });
        from = [line];
      } else now = writeAside(src, { line: at, alias, topics, words, nth, style, reply, box: !reply, apart: together, join: together && reply, text });
    } catch (err) {
      // Said of the copy's lines, as the change is.
      const why = String(err.message).replace(/\b(line) \d+/i, `$1 ${line}`);
      throw new ReviewError(`${named(c)}: ${why}`, c.id);
    }
    const lines = c.kind === 'aside-delete' ? 0 : now.lines;
    origin.splice(now.line, was, ...Array.from({ length: lines }, (_, i) => from[i] ?? null));
    ids.splice(now.line, was, ...Array(lines).fill(c.id));
    src = now.src;
  }
  return { src, origin, ids };
}

/**
 * The line of the copy an aside written on its page at `line` of `src`
 * (as `applyAsides` made it, with `origin`) is about: that line, when it's
 * one of the copy's; for a reply in a thread the reviewer opened, the line
 * that thread is about; or null.
 */
export function sentLine(src, origin, line) {
  if (origin[line] != null) return origin[line];
  const a = readAsides(src).find((x) => x.line === line);
  return a ? origin[a.anchor - 1] ?? null : null;
}

/** Merges `more` changes into `had`: one with the same id replaces it where it was, and the rest go after. */
export function mergeChanges(had, more) {
  const out = had.slice();
  for (const c of more) {
    const i = out.findIndex((x) => x.id === c.id);
    if (i >= 0) out[i] = c;
    else out.push(c);
  }
  return out;
}

/**
 * What a reviewer did to the asides of `exported`, the copy as it was sent,
 * to make `returned`, the copy as it came back (gh-68, gh-344): `{ blocks,
 * edits, deletes }`. `blocks` are the runs of lines they added, `{ after,
 * lines, by }`, `after` the exported line each comes after; `edits` their
 * own asides and replies written again, `{ line, count, part, lines }`, from
 * the exported line each starts on, for how many, to `lines`; and `deletes`
 * the ones they took out, `{ line, count }`. All of them are by `alias`, or,
 * of a page several wrote on, by one of `reviewers`, `[{ alias, name }]`.
 * Anything else, a line of the copy changed or taken out, a box ticked, a
 * line that isn't an aside, one by someone else, or one taken out from
 * under someone else's reply, is a ReviewError saying what.
 */
export function addedAsides(exported, returned, { alias, name = alias, reviewers = [{ alias, name }] } = {}) {
  const whose = reviewers.map((r) => r.name).join(' or ');
  const theirs = (p) => reviewers.some((r) => inVoice(p, r.alias));
  const was = tokensOf(exported, theirs);
  const now = tokensOf(returned, theirs);
  const said = (t) => `“${t.raw[0].slice(0, 80)}”`;

  // What isn't theirs is as it was, line for line, and in its order.
  const keptWas = was.filter((t) => !t.own);
  const keptNow = now.filter((t) => !t.own);
  let i = 0;
  const extra = [];
  for (const t of keptNow) {
    if (i < keptWas.length && t.raw[0] === keptWas[i].raw[0]) i++;
    else extra.push(t);
  }
  if (i < keptWas.length) {
    const t = keptWas[i];
    throw new ReviewError(t.part ? `It changes an aside that isn't ${whose}'s, at ${said(t)}` : `It changes the copy's own text, at ${said(t)}: a review only changes its own asides`);
  }
  if (extra.length) {
    const t = extra[0];
    throw new ReviewError(t.part ? `An aside in it isn't ${whose}'s: ${said(t)}` : `It adds a line that isn't an aside of ${whose}'s: ${said(t)}`);
  }

  // Theirs, between two lines that aren't, are paired as they were and as
  // they are: the asides first, then each thread's replies.
  const became = new Map();
  const pairs = new Map();
  const threads = new Map(keptWas.map((t, k) => [t, keptNow[k]]).filter(([t]) => t.part && !t.part.reply && t.first).map(([t, u]) => [t.part.thread, u.part?.thread]));
  const between = (tokens) => {
    const gaps = [[]];
    for (const t of tokens) if (t.own) gaps.at(-1).push(t); else gaps.push([]);
    return gaps;
  };
  const before = between(was);
  const after = between(now);
  for (const reply of [false, true]) {
    for (const [k, gap] of before.entries()) {
      const of = (list) => list.filter((t) => t.part.reply === reply);
      const could = (a, b) => boxed(a.part) === boxed(b.part) && inVoice(b.part, a.part.by.who.alias) && (!reply || threads.get(a.part.thread) === b.part.thread);
      for (const [a, b] of pairsOf(of(gap), of(after[k]), could)) {
        became.set(a, b);
        pairs.set(b, a);
        if (!reply) threads.set(a.part.thread, b.part.thread);
      }
    }
  }
  // Each reply that isn't theirs still answers what it did.
  for (const [k, t] of keptWas.entries()) {
    if (!t.part?.reply) continue;
    const answers = keptNow[k].part;
    if (answers?.reply && threads.get(t.part.thread) === answers.thread) continue;
    throw new ReviewError(`It takes out, or answers with, an aside someone else has replied to, at ${said(t)}`);
  }

  // What each says is checked as an aside is, whether it's new or written again.
  const blocks = [];
  const edits = [];
  let last = -1;
  let open = false;
  let nth = 0;
  for (const t of now) {
    const from = t.own ? pairs.get(t) : keptWas[nth++];
    if (from) {
      last = from.at + from.raw.length - 1;
      open = false;
      if (from.raw.join('\n') === t.raw.join('\n')) continue;
    }
    const { part } = t;
    if (!from && part.box?.checked) throw new ReviewError(`It ticks a box, which is the writer's to tick: ${said(t)}`);
    if (part.by.unknown?.length) throw new ReviewError(`An aside in it is about a topic the copy doesn't declare: ${said(t)}`);
    for (const line of part.text.split('\n')) {
      const why = line.trim() && textRefused(line);
      if (why) throw new ReviewError(`An aside in it can't be taken: ${why}`);
    }
    if (from) {
      edits.push({ line: from.at, count: from.raw.length, part, lines: t.raw });
      continue;
    }
    if (!open) blocks.push({ after: last, lines: [], by: {} });
    open = true;
    const block = blocks.at(-1);
    block.lines.push(...t.raw);
    block.by[part.by.who.alias] = (block.by[part.by.who.alias] ?? 0) + 1;
  }
  const deletes = was.filter((t) => t.own && !became.has(t)).map((t) => ({ line: t.at, count: t.raw.length }));
  return { blocks, edits, deletes };
}

/** An aside's box: ticked, not, or none. */
const boxed = (part) => part.box?.checked;

/**
 * `src` a piece at a time, in order: each aside and reply that's `theirs`
 * whole, and each other line on its own, an aside's too: `{ raw, at, own,
 * part, first }`, `raw` its lines, `at` its first, `part` the aside it's of,
 * and `first` whether it starts it.
 */
function tokensOf(src, theirs) {
  const { lines, parts, rest } = partsOf(src);
  const out = rest.map((at) => ({ at, raw: [lines[at]] }));
  for (const part of parts) {
    if (theirs(part)) out.push({ at: part.line, raw: part.lines.map((l) => lines[l]), own: true, part, first: true });
    else for (const at of part.lines) out.push({ at, raw: [lines[at]], part, first: at === part.line });
  }
  return out.sort((a, b) => a.at - b.at);
}

/**
 * `a` and `b`, a reviewer's asides as they were and as they are, paired in
 * their order: the same ones with each other, then as many as `could` be
 * one another, the most alike together: `[[a, b], ...]`.
 */
function pairsOf(a, b, could) {
  if (!a.length || !b.length) return [];
  if (a.length * b.length > 250000) throw new ReviewError('There are too many asides in one place to match');
  const like = (x, y) => {
    if (!could(x, y)) return 0;
    const [s, t] = [x.raw.join('\n'), y.raw.join('\n')];
    if (s === t) return 1000;
    const most = Math.min(s.length, t.length);
    let start = 0;
    while (start < most && s[start] === t[start]) start++;
    let end = 0;
    while (end < most - start && s.at(-1 - end) === t.at(-1 - end)) end++;
    return 1 + (start + end) / Math.max(s.length, t.length);
  };
  const best = Array.from({ length: a.length + 1 }, () => new Float64Array(b.length + 1));
  const likes = a.map((x) => b.map((y) => like(x, y)));
  for (let x = a.length - 1; x >= 0; x--) {
    for (let y = b.length - 1; y >= 0; y--) {
      best[x][y] = Math.max(best[x + 1][y], best[x][y + 1], likes[x][y] ? likes[x][y] + best[x + 1][y + 1] : 0);
    }
  }
  const out = [];
  for (let x = 0, y = 0; x < a.length && y < b.length;) {
    if (likes[x][y] && best[x][y] === likes[x][y] + best[x + 1][y + 1]) out.push([a[x++], b[y++]]);
    else if (best[x][y] === best[x + 1][y]) x++;
    else y++;
  }
  return out;
}

// Two texts' lines matched, as long a run in common as can be: for each
// line of `a`, the line of `b` it is, or -1.
function matched(a, b) {
  const n = a.length;
  const m = b.length;
  if (n * m > 25e6) throw new ReviewError('The copy is too long to match against the branch');
  const dp = new Uint32Array((n + 1) * (m + 1));
  const at = (x, y) => x * (m + 1) + y;
  for (let x = n - 1; x >= 0; x--) {
    for (let y = m - 1; y >= 0; y--) {
      dp[at(x, y)] = a[x] === b[y] ? dp[at(x + 1, y + 1)] + 1 : Math.max(dp[at(x + 1, y)], dp[at(x, y + 1)]);
    }
  }
  const out = new Array(n).fill(-1);
  for (let x = 0, y = 0; x < n && y < m;) {
    if (a[x] === b[y]) {
      out[x] = y;
      x++;
      y++;
    } else if (dp[at(x + 1, y)] >= dp[at(x, y + 1)]) x++;
    else y++;
  }
  return out;
}

// An aside's line with its box as if it weren't ticked, as the writer may have ticked it since.
const BOX = /^([ \t]*~(?!~)[^\s~[]*(?:\[(?:\\.|[^\]\\])*\](?:\{[^}\s]*\})?)?[ \t]+)\[[xX]\](?=\s|$)/;
const unticked = (line) => line.replace(BOX, '$1[ ]');
const ASIDE_LINE = /^[ \t]*~(?!~~)/;

/**
 * `current`, the branch as it is now, with what a reviewer did to its asides
 * (`addedAsides`) put in: each run of lines added after the line of the
 * branch that's the exported line it came after, and each aside of theirs
 * written again, or taken out, where it is, found by its text, so the
 * writer may have changed the branch since, and ticked its box. `seen` is
 * the branch as the copy would show it, its comments blanked, line for line.
 * A line or an aside that isn't there any more is a ReviewError, saying
 * which, as is one to take out that someone else has replied to since.
 */
export function insertAsides(current, exported, { blocks, edits = [], deletes = [] }, seen = current) {
  const eol = /\r\n/.test(current) ? '\r\n' : '\n';
  const sent = String(exported).split(/\r?\n/);
  const map = matched(sent.map(unticked), String(seen).split(/\r?\n/).map(unticked));
  const quote = (l) => `“${sent[l]?.slice(0, 80)}”`;
  let src = String(current);
  const { parts } = partsOf(src);

  const work = blocks.map((b, order) => {
    let { after } = b;
    const reply = /^[ \t]*~~/.test(b.lines[0]);
    // An aside goes under its line though the one it followed is gone.
    while (after >= 0 && map[after] < 0 && ASIDE_LINE.test(sent[after]) && !reply) after--;
    if (after >= 0 && !(map[after] >= 0)) throw new ReviewError(`The line an aside is under has changed in the branch since the copy was sent: ${quote(b.after)}`);
    const at = after < 0 ? -1 : map[after];
    // In a thread, it goes at its end, after what's been answered there since.
    const thread = parts.find((p) => p.lines.includes(at))?.thread;
    const end = Math.max(at, ...parts.filter((p) => p.thread === thread).map((p) => p.lines.at(-1)));
    return { at: end + 0.5, order, lines: b.lines };
  });
  /** The aside of the branch that's the exported one, whole. */
  const found = ({ line, count }) => {
    const part = parts.find((p) => p.line === map[line]);
    if (!part || part.lines.length !== count || part.lines.some((l, i) => l !== map[line + i])) throw new ReviewError(`An aside changed here has changed in the branch since the copy was sent: ${quote(line)}`);
    return part;
  };
  for (const e of edits) {
    const part = found(e);
    work.push({ at: part.line, count: e.count, lines: part.box?.checked ? [e.part.box.on, ...e.lines.slice(1)] : e.lines });
  }
  // A thread taken out takes its replies, so they aren't taken out again.
  const out = deletes.map(found);
  const threads = new Set(out.filter((p) => !p.reply).map((p) => p.line));
  for (const part of out) if (!part.reply || !threads.has(part.thread)) work.push({ at: part.line, remove: part.by.who.alias });

  // From the end back, so the lines before each are where they were.
  for (const { at, count = 0, lines: add, remove } of work.sort((x, y) => y.at - x.at || y.order - x.order)) {
    if (remove != null) {
      try {
        src = removeAside(src, { line: at, alias: remove }).src;
      } catch (err) {
        throw new ReviewError(`An aside can't be taken out of the branch: ${err.message[0].toLowerCase()}${err.message.slice(1)}`);
      }
      continue;
    }
    const lines = src.split(/\r?\n/);
    lines.splice(Math.ceil(at), count, ...add);
    src = lines.join(eol);
  }
  return src;
}

/** How many lines the aside or the reply that starts on `line` of `src` takes, an aside's replies among them. */
export function extentOf(src, line) {
  const own = partsOf(src).parts.filter((p) => p.line === line || (p.reply && p.thread === line));
  return own.length ? own.at(-1).lines.at(-1) - line + 1 : 0;
}

/** The lines of `src` that are an aside's or a reply's, as the page reads them. */
export const asideLines = (src) => new Set(partsOf(src).parts.flatMap((p) => p.lines));

/** How many asides and replies in `src` are `alias`'s. */
export const countAsides = (src, alias) => partsOf(src).parts.filter((p) => inVoice(p, alias)).length;

export { keyIn, declareReviewer, readAside };
