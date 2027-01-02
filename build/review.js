/**
 * A review copy's own script (#68, src/review.js), bundled with reader's
 * renderer into one classic script, written into the page after the
 * preview's scripts and `window.ReviewCopy`, what the copy is: `{ copy,
 * file, reviewers, name, modes, reads, drawn, images, send? }`.
 *
 * Its `modes`, `{ commenting, filling }`, are what the branch's `mode:` lets
 * the reviewer do (src/modes.js): without commenting, there's no composer,
 * and without filling, its form is drawn shut, as a slide's is. A copy made
 * before it said so does both, as every copy did then.
 *
 * With `beside`, the address its `beside:` gives (src/beside.js), what it's
 * about is shown in a frame beside it, which a link to the same site opens
 * in; it can be hidden, widened, or opened in a tab of its own. The frame
 * is kept outside the body, which each drawing replaces, so it isn't loaded
 * again each time.
 *
 * The page is the preview on its own (`Preview.alone`, gh-317), and the
 * composer (gh-320) writes on it as the reviewer: one of `reviewers`,
 * asked once when there are several. What it makes goes to this page's
 * sink, which keeps each aside as a change to the copy as it was sent
 * (features/asides/review.js), in this browser's storage under the copy's
 * id, and draws the page again with them written in. A thread's box is
 * the writer's to tick, so here it can't be. The page's form is the
 * reviewer's to fill in (gh-337): a box ticked, a choice picked, a field
 * or a blank filled in or a date picked goes up as the edit Work would
 * make, and is kept as an answer, its line as answered (src/answers.js),
 * one for each line, the last; on a live page, each is sent as it's made.
 *
 * An aside of the reviewer's own opens in the composer when it's pressed
 * (gh-344), to be written again or deleted. One written here is changed as
 * it's kept; one the copy came with is kept as a change to it. On a live
 * page either is sent as it's made, one already sent under the same id; and
 * one the writer's reader won't take, as the writer has replied since, say,
 * is put back as it was, saying why.
 *
 * Send back is pressed once. A copy issued by a reader that can be reached
 * (#69) POSTs the changes there; otherwise, or when that fails, it saves a
 * new copy of this page, `story.<reviewer>.review.html`, with the asides
 * written into the source it carries and `back` saying who sent it and
 * when, for the writer to import. That copy opens as it was sent back,
 * with nothing more to write or send.
 *
 * A live page (`copy.live`, `{ base, until, closed }`), served by reader at
 * `/live/<id>`, is drawn from the branch as it is, and sends each aside as it's
 * written, with the text it was drawn from, `base`; there's no Send back. One
 * that couldn't be sent is kept here, and sent with the next, or by Send
 * again, or as soon as the page opens again, with the text it was written on
 * (`state.earlier`). One the writer's reader won't take, as its line has
 * changed, say, holds up none of the rest: it's kept too, and its words are
 * shown at the page's end (`state.refused`) till the reviewer deletes them,
 * and never sent again, as they may have written it again by then. Past its
 * `open-until`, it's a record: nothing more is written.
 */

import { render } from '../src/render.js';
import { FEATURES } from '../features/index.js';
import { KINDS, answerable, checkAnswer, applyAnswers, cleared } from '../src/answers.js';
import { ready } from './ready.js';

// This page as it came, before anything here changes it, to save again with the asides in it.
const PRISTINE = `<!doctype html>\n${document.documentElement.outerHTML}`;
const asides = FEATURES.find((f) => f.review)?.review;
const copy = window.ReviewCopy;
const source = JSON.parse(document.getElementById('reader-source')?.textContent ?? 'null');
// One reviewer's own page of a copy several share is kept apart from the others', for a browser that opens both.
const KEY = `reader-review:${copy?.copy}${copy?.as == null ? '' : `:${copy.as}`}`;
// A copy sent back as a file says who sent it, and when.
const back = source?.back ?? null;
// A live page, served by the writer's reader.
const live = copy?.live ?? null;
// What the reviewer may do here: write asides, fill in the form, or both.
const modes = copy?.modes ?? { commenting: true, filling: true };

/** What's been written of this copy in this browser, who wrote it, and when it was sent back: `{ changes, who, sentAt }`; or saved, to be, as the file `savedAs`. */
function loaded() {
  if (back) return { changes: [], who: back.alias, sentAt: back.at };
  const list = (v) => (Array.isArray(v) ? v : []);
  try {
    const kept = JSON.parse(localStorage.getItem(KEY));
    if (kept && live) return { changes: list(kept.changes), who: kept.who ?? null, sentAt: null, base: kept.base ?? null, earlier: list(kept.earlier), refused: list(kept.refused) };
    if (kept && Array.isArray(kept.changes)) return { changes: kept.changes, who: kept.who ?? null, sentAt: kept.sentAt ?? null, ...(kept.savedAs && { savedAs: kept.savedAs }) };
  } catch {
    /* none, or no storage here */
  }
  return { changes: [], who: null, sentAt: null };
}
function keep() {
  if (back) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    say('This browser won’t keep your asides if the page is closed: send them back before you close it.');
  }
}

const state = loaded();
if (live) {
  // What it kept from when it was drawn from older texts, to send with each, `[{ base, changes }]`, and what wasn't taken.
  state.earlier ??= [];
  state.refused ??= [];
  if (state.base !== live.base) {
    const unsent = state.changes.filter((c) => !c.sent);
    if (unsent.length) state.earlier.push({ base: state.base, changes: unsent });
    state.changes = [];
  }
  state.base = live.base;
}
/** What a live page has still to send. */
const waiting = () => [...state.earlier.flatMap((e) => e.changes), ...state.changes.filter((c) => !c.sent)];
const reviewers = copy?.reviewers ?? [];
if (!state.who && reviewers.length === 1) state.who = reviewers[0].alias;
/** Who's reviewing, `{ alias, name }`, once known. */
const who = () => reviewers.find((r) => r.alias === state.who) ?? null;
// What a live page is sending now: nothing, or, while it's sending, the changes in it.
let sending = [];
let page = { src: '', origin: [], ids: [] };
const lines = () => source.src.split(/\r?\n/).length;
// The lines of the copy there's something to fill in on, found once it's known it's a copy.
let open = null;
const openLines = () => (open ??= answerable(source.src));
const isAnswer = (c) => KINDS.includes(c?.kind);

/**
 * The copy with `changes` written in: its answers, each over its line, then
 * its asides, as the asides feature writes them: `{ src, origin }`.
 */
function written(changes) {
  const plainChanges = bare(changes);
  return asides.apply(applyAnswers(source.src, plainChanges.filter(isAnswer)), plainChanges.filter((c) => !isAnswer(c)));
}

/** What a change's refusal says to the reviewer, without its id. */
const plain = (err) => String(err?.message ?? err).replace(/^(?:Change [\w-]+|A change): /, '');

/** An id for a change: random, as two reviewers' never meet. */
function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// The page's images were put in it; drawn again, each is put in again.
const IMG_SRC = /(<img\b[^>]*?\ssrc=")([^"]*)(")/g;
const BACKDROP_URL = /(background-image: url\(&quot;)(.*?)(&quot;\))/g;
const inline = (m, before, src, after) => `${before}${copy.images?.[src] ?? src}${after}`;

/** The page drawn again, as the copy with the reviewer's asides in it. */
/** The changes as `apply` takes them, without what this page keeps of each. */
const bare = (changes) => changes.map((c) => {
  const change = { ...c };
  delete change.sent;
  delete change.before;
  delete change.about;
  return change;
});

function draw() {
  page = written(state.changes);
  const read = (rel) => {
    if (Object.hasOwn(copy.reads ?? {}, rel)) return copy.reads[rel];
    throw new Error(`${rel} wasn't sent with the copy`);
  };
  const out = render(page.src, { file: source.file, read, lines: true, drawn: copy.drawn ?? undefined, fill: modes.filling, review: modes });
  const body = out.body.replace(IMG_SRC, inline).replace(BACKDROP_URL, inline);
  const had = bar.contains(document.activeElement) ? document.activeElement : null;
  const data = { type: 'render', css: out.css, body, working: true, fill: modes.filling, source: page.src, writer: who()?.name ?? '' };
  // To the preview's scripts, as from the page itself (Preview.fromApp).
  window.dispatchEvent(new MessageEvent('message', { data, source: window, origin: location.origin }));
  document.body.append(held, bar);
  had?.focus({ preventScroll: true });
  // A thread is the writer's to resolve.
  for (const b of document.querySelectorAll('button.gm-resolve')) {
    b.disabled = true;
    b.title = 'Only the writer resolves a thread';
  }
  tell();
}

/** `draw`, not while something on the page is being pressed, or the press would be lost. */
const redraw = () => window.Preview.rested(draw);

/** The text of the line `at` of the page, as it shows it. */
function textOf(at) {
  const el = [...document.querySelectorAll(`.gm-speaker [data-line="${at}"], .gm-asides [data-line="${at}"]`)].at(-1);
  return (el?.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 2000);
}

/** Whether this copy was only saved, its file still the reviewer's to send: here, or in that file, but not one a host made (`base`). */
const saved = () => Boolean(back ? back.base == null : state.savedAs);
const over = () => (saved() ? 'This review has been saved to send back: nothing more can be written in it.' : 'This copy has been sent back: nothing more can be sent from it.');
/** Why no aside can be written or changed here now, or null. */
function shut() {
  if (state.sentAt) return over();
  if (live?.closed) return 'This page is closed for asides: it takes no more.';
  if (!modes.commenting) return 'This page is for filling in only: it takes no asides.';
  return null;
}
/** What an aside says, trimmed, or a refusal when it couldn't be sent back. */
function sayable(text) {
  const said = text.trim();
  const why = asides.textRefused(said);
  if (why) throw new Error(`It can’t be sent back as it is: ${why}.`);
  return said;
}
/** Kept, and on a copy, what the bar last said, such as that there's nothing to send yet, is over; a live page's is once it's sent. */
function taken() {
  if (!live) note = '';
  keep();
}
/** Keeps `changes` in place of what's kept, once they can all be written, and draws the page with them. */
function take(changes) {
  try {
    written(changes);
  } catch (err) {
    throw new Error(plain(err), { cause: err });
  }
  state.changes = changes;
  taken();
  // Once the composer has closed, as it does when the sink takes its aside,
  // so it isn't kept over the drawing and opened again.
  setTimeout(redraw);
  if (live) flush();
}

/** The composer's sink: an aside kept as a change to the copy, and the page drawn with it. */
function sink(record) {
  const no = shut();
  if (no) throw new Error(no);
  const text = sayable(record.text);
  const line = asides.sentLine(page.src, page.origin, record.line);
  if (line == null) throw new Error('That line isn’t one of the copy’s.');
  const change = asides.check({ kind: 'aside', id: newId(), ...record, line, lineText: textOf(page.origin.indexOf(line)), text }, { alias: who()?.alias, lines: lines() });
  take([...state.changes, live ? { ...change, sent: false } : change]);
}

/** The reviewer's own aside that starts on `line` of the page, or that still reads `raw`, as it was typed, or null. */
const readOwn = (line, raw) => (shut() || !who() ? null : asides.read(page.src, { line, alias: who().alias, raw }));
/** The one a change is of, as it stands now. */
function ownAt({ line, raw }) {
  const no = shut();
  if (no) throw new Error(no);
  const at = readOwn(line, raw);
  if (!at) throw new Error('It’s changed since you opened it: press Esc, and open it again.');
  return at;
}
const checked = (change) => asides.check(change, { alias: who().alias, lines: lines() });
/** `now` in place of `was`, a change kept here, to be sent on a live page; what was last sent is kept, to go back to. */
const instead = (was, now) => (live ? { ...now, sent: false, ...(was?.sent || sending.includes(was) ? { before: bare([was])[0] } : was?.before && { before: was.before }) } : now);

/** One of the reviewer's own written again: the change that wrote it, or one to the aside the copy came with. */
function change(record) {
  const { line } = ownAt(record);
  const text = sayable(record.text);
  const from = page.origin[line];
  const was = state.changes.find((c) => (from == null ? c.id === page.ids[line] : c.kind === 'aside-edit' && c.line === from));
  const kept = was ? bare([was])[0] : { kind: 'aside-edit', id: newId(), line: from, alias: who().alias };
  const now = instead(was, checked({ ...kept, topics: record.topics, style: record.style, text }));
  take(was ? state.changes.map((c) => (c === was ? now : c)) : [...state.changes, now]);
}

/** One of the reviewer's own taken out, with its replies, theirs too. */
function remove(record) {
  const at = ownAt(record);
  if (!at.alone) throw new Error('Someone else has replied to it, so it stays.');
  const alias = who().alias;
  const from = page.origin[at.line];
  // What was written here of the thread goes with it: every change that wrote a line of it.
  const gone = new Set();
  for (let l = at.line; l < at.line + asides.extent(page.src, at.line); l++) if (page.ids[l]) gone.add(page.ids[l]);
  const kept = state.changes.flatMap((c) => {
    if (!gone.has(c.id)) return [c];
    if (c.kind === 'aside-edit' && c.line === from) return [];
    // A live page may have sent it, or be sending it now, so it's told.
    return live && c.kind === 'aside' ? [instead(c, { kind: 'aside-delete', id: c.id, alias, about: c.line })] : live ? [c] : [];
  });
  if (from != null) {
    const edit = state.changes.find((c) => c.kind === 'aside-edit' && c.line === from);
    kept.push(instead(edit, checked({ kind: 'aside-delete', id: edit?.id ?? newId(), line: from, alias })));
  }
  take(kept);
}

/**
 * The page's own edits, made as Work makes them (a box ticked, a field
 * filled in), as answers to the copy: each line edited, the copy's line it
 * is, as answered; checked as the writer's reader will, and kept, or else
 * put back, saying why. A line answered again replaces its answer.
 */
function answer(edits) {
  const me = who();
  const no = (why) => {
    say(why);
    setTimeout(redraw);
  };
  if (!me) return no('Who’s reviewing? Pick your name first, then fill it in.');
  if (state.sentAt || back) return no(over());
  if (live?.closed) return no('This page is closed: it takes nothing more.');
  if (!modes.filling) return no('This page is for comments only: its form isn’t for filling in.');
  const sent = source.src.split(/\r?\n/);
  let changes = state.changes.slice();
  for (const e of edits) {
    if (e.before.length !== e.after.length || e.to - e.from !== e.before.length) return no('Only what’s filled in can be changed here.');
    for (const [k, text] of e.after.entries()) {
      const at = e.from + k;
      const line = page.origin[at];
      if (line == null) return no('Only what’s filled in can be changed here.');
      // A field's, a blank's or a date's, which say what their line reads; else a box's or a choice's.
      const kind = document.querySelector(`[data-line="${at}"][data-text]`) ? 'field' : 'box';
      let change;
      try {
        change = checkAnswer({ kind, id: live ? newId() : `line-${line}`, line, lineText: sent[line], alias: me.alias, text }, { sent: source.src, alias: me.alias, lines: openLines() });
      } catch (err) {
        return no(`That can’t be sent back: ${plain(err)}.`);
      }
      // On a copy, one answer for each line, the last; a line as it was sent has none.
      if (!live) changes = changes.filter((c) => !(isAnswer(c) && c.line === line));
      if (live || text !== sent[line]) changes.push(live ? { ...change, sent: false } : change);
    }
  }
  state.changes = changes;
  taken();
  setTimeout(redraw);
  if (live) flush();
}
window.addEventListener('preview:up', (e) => {
  const m = e.detail;
  if (m?.type === 'edit' && m.worked !== false && Array.isArray(m.edits)) answer(m.edits);
});

/**
 * What the writer's reader wouldn't take, `[{ c, why }]`, kept to be shown.
 * True when some of it had no words to keep: an aside taken out, or an answer.
 */
function hold(list) {
  let wordless = false;
  for (const { c, why } of list) {
    // Written again since, or a line answered again, it's the last that's kept.
    state.refused = state.refused.filter((r) => r.id !== c.id && !(isAnswer(c) && isAnswer(r) && r.line === c.line && r.lineText === c.lineText));
    if (c.kind === 'aside-delete' || (isAnswer(c) && cleared(c.text) === c.text)) wordless = true;
    else state.refused.push({ ...c, sent: false, why });
  }
  return wordless;
}

// What's kept, written in again, less any that no longer can be.
function settle() {
  const good = [];
  for (const c of state.changes) {
    try {
      if (isAnswer(c)) checkAnswer(c, { sent: source.src, alias: c.alias, lines: openLines() });
      written([...good, c]);
      good.push(c);
    } catch (err) {
      // Left out; but a live page's own, never sent, is still the reviewer's to have.
      if (live && !c.sent) hold([{ c, why: plain(err) }]);
    }
  }
  state.changes = good;
}

// The bar: who's reviewing, how much is written, and Send back.
const STYLE = `
.rv-bar { position: fixed; right: 16px; bottom: 16px; z-index: 10; display: flex; align-items: center; gap: 12px; max-width: calc(100vw - 32px); box-sizing: border-box; padding: 8px 8px 8px 14px; border: 1.5px solid var(--gm-control-ink, CanvasText); border-radius: 999px; background: var(--gm-paper, Canvas); color: var(--gm-ink, CanvasText); font: 0.86rem/1.3 var(--gm-sans, system-ui, sans-serif); box-shadow: 0 2px 10px rgb(0 0 0 / 0.12); }
/* Room for the bar, as tall as it is now (barRoom), so nothing scrolled to, by the keyboard say, stops under it. */
:root { scroll-padding-bottom: var(--rv-bar, 0); }
@media screen { body { padding-bottom: var(--rv-bar, 0); } }
.rv-bar:focus { outline: none; }
/* Closed, or sent back, there's no more to write beside any line. */
.rv-shut .gm-h-hint { display: none; }
.rv-said { margin: 0; }
.rv-pick { display: flex; gap: 8px; }
.rv-pick[hidden], .rv-send[hidden] { display: none; }
.rv-send:disabled { opacity: 0.6; cursor: default; }
.rv-send, .rv-who { box-sizing: border-box; min-height: 32px; min-width: 24px; padding: 0 16px; border: 1.5px solid var(--gm-ink, ButtonText); border-radius: 999px; background: var(--gm-ink, ButtonFace); color: var(--gm-paper, ButtonText); font: 600 0.86rem/1 var(--gm-sans, system-ui, sans-serif); cursor: pointer; }
.rv-send:focus-visible, .rv-who:focus-visible { outline: 2px solid var(--gm-accent, Highlight); outline-offset: 2px; }
@media (forced-colors: active) { .rv-send, .rv-who { border-color: ButtonText; background: ButtonFace; color: ButtonText; } }
@media print { .rv-bar, .rv-held { display: none; } }
/* On a phone, the composer's kept just above the keyboard (gh-344), where the bar would sit over it. */
@media (hover: none) { :root:has(.gm-composer) .rv-bar { visibility: hidden; } }
/* What it's about, in a frame beside it: the page keeps the rest of the window. */
.rv-beside { position: fixed; top: 0; right: 0; bottom: 0; z-index: 20; width: var(--rv-beside, 50vw); display: none; flex-direction: column; background: var(--gm-paper, Canvas); border-left: 1px solid var(--gm-rule, GrayText); }
.rv-beside-on .rv-beside { display: flex; }
.rv-beside-on body { margin-right: var(--rv-beside, 50vw); }
.rv-beside-on .rv-bar { right: calc(var(--rv-beside, 50vw) + 16px); max-width: calc(100vw - var(--rv-beside, 50vw) - 32px); }
.rv-beside-head { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; padding: 8px 10px 8px 18px; border-bottom: 1px solid var(--gm-rule, GrayText); color: var(--gm-ink, CanvasText); font: 0.86rem/1.3 var(--gm-sans, system-ui, sans-serif); }
.rv-beside-where { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--gm-ink-soft, GrayText); }
.rv-beside-out { color: inherit; white-space: nowrap; }
.rv-beside-hide { min-height: 32px; padding: 0 14px; border: 1.5px solid var(--gm-ink, ButtonText); border-radius: 999px; background: none; color: inherit; font: 600 0.86rem/1 var(--gm-sans, system-ui, sans-serif); cursor: pointer; }
.rv-beside-by { box-sizing: border-box; display: grid; place-items: center; width: 32px; height: 32px; margin: 0; padding: 0; border: 1.5px solid var(--gm-ink, ButtonText); border-radius: 999px; background: none; color: inherit; cursor: pointer; }
.rv-beside-by + .rv-beside-by { margin-left: -6px; }
.rv-beside-by[aria-disabled="true"] { opacity: 0.5; cursor: default; }
.rv-beside-by:focus-visible { outline: 2px solid var(--gm-accent, Highlight); outline-offset: 2px; }
.rv-beside iframe { flex: 1; width: 100%; border: 0; background: #fff; }
.rv-beside-edge { position: absolute; top: 0; bottom: 0; left: -5px; width: 10px; cursor: col-resize; touch-action: none; }
.rv-beside-edge:focus-visible { outline: 2px solid var(--gm-accent, Highlight); }
.rv-dragging .rv-beside iframe { pointer-events: none; }
.rv-site[hidden], .rv-see[hidden], .rv-held[hidden] { display: none; }
/* What a live page couldn't send, at its end: the reviewer's words, to copy. */
.rv-held { box-sizing: border-box; max-width: 46rem; margin: 48px auto 24px; padding: 16px 20px; border: 1.5px solid var(--gm-control-ink, CanvasText); border-radius: 12px; background: var(--gm-paper, Canvas); color: var(--gm-ink, CanvasText); font: 0.92rem/1.45 var(--gm-sans, system-ui, sans-serif); }
.rv-held:focus-visible { outline: 2px solid var(--gm-accent, Highlight); outline-offset: 2px; }
.rv-held h2 { margin: 0; border: 0; padding: 0; font: 600 1rem/1.4 var(--gm-sans, system-ui, sans-serif); color: inherit; }
.rv-held p { margin: 4px 0 0; }
.rv-held ul { margin: 0; padding: 0; list-style: none; }
.rv-held li { display: flex; align-items: flex-start; gap: 12px; margin: 12px 0 0; padding: 12px 0 0; border-top: 1px solid var(--gm-rule, GrayText); }
.rv-held li > div { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.rv-held .rv-words { margin: 0; font-size: 1rem; white-space: pre-wrap; user-select: text; }
.rv-drop { flex: none; min-height: 32px; padding: 0 14px; border: 1.5px solid var(--gm-ink, ButtonText); border-radius: 999px; background: none; color: inherit; font: 600 0.86rem/1 var(--gm-sans, system-ui, sans-serif); cursor: pointer; }
.rv-drop:focus-visible { outline: 2px solid var(--gm-accent, Highlight); outline-offset: 2px; }
@media (max-width: 60rem) {
  .rv-beside { width: 100vw; border-left: 0; }
  .rv-beside-on body { margin-right: 0; }
  .rv-beside-on .rv-bar, .rv-beside-edge, .rv-beside-by { display: none; }
}
@media print { .rv-beside-on .rv-beside { display: none; } .rv-beside-on body { margin-right: 0; } }
/* Sent for comments only: a Done button is shut, as the boxes beside it are, and looks it. */
.rv-comments-only .section-done:disabled { opacity: 0.5; }
`;
const bar = document.createElement('div');
bar.className = 'rv-bar';
bar.setAttribute('role', 'region');
bar.setAttribute('aria-label', 'Review');
bar.tabIndex = -1;
const said = Object.assign(document.createElement('p'), { className: 'rv-said' });
said.setAttribute('role', 'status');
const send = Object.assign(document.createElement('button'), { type: 'button', className: 'rv-send', textContent: 'Send back' });
// Who's reviewing, asked once when the copy has several to choose from.
const pick = Object.assign(document.createElement('span'), { className: 'rv-pick' });
pick.setAttribute('role', 'group');
pick.setAttribute('aria-label', 'Reviewing as');
for (const r of reviewers) {
  const b = Object.assign(document.createElement('button'), { type: 'button', className: 'rv-who', textContent: r.name });
  b.addEventListener('click', () => {
    state.who = r.alias;
    keep();
    start();
    tell();
    if (live && waiting().length) flush();
  });
  pick.append(b);
}
// Shows the frame beside the page again, once it's hidden (`besides`).
const site = Object.assign(document.createElement('button'), { type: 'button', className: 'rv-who rv-site', textContent: 'Show the site', hidden: true });
/** Keeps `--rv-bar`, the room the bar takes at the window's foot; what has the keyboard, once the bar grows over it, is scrolled clear. */
function barRoom() {
  const { top, height } = bar.getBoundingClientRect();
  document.documentElement.style.setProperty('--rv-bar', height ? `${Math.ceil(window.innerHeight - top) + 8}px` : '0px');
  const at = document.activeElement;
  if (height && at && at !== document.body && !bar.contains(at) && document.body.contains(at) && at.getBoundingClientRect().bottom > top) at.scrollIntoView({ block: 'nearest' });
}
// In the next frame, as it changes the page's own size.
if (window.ResizeObserver) new ResizeObserver(() => requestAnimationFrame(barRoom)).observe(bar);
// Goes to what couldn't be sent, at the page's end (`tellHeld`).
const see = Object.assign(document.createElement('button'), { type: 'button', className: 'rv-who rv-see', textContent: 'See it', hidden: true });
bar.append(said, pick, site, see, send);
const held = document.createElement('section');
held.className = 'rv-held';
held.tabIndex = -1;
held.hidden = true;
held.setAttribute('aria-label', 'Not sent');
see.addEventListener('click', () => {
  held.scrollIntoView({ block: 'center' });
  held.focus({ preventScroll: true });
});

/**
 * What the page is about, `address`, in a frame beside it, to the right,
 * as wide as the reviewer last left it; shown at first on a wide window,
 * and as they last left it after that. A link to the same site, pressed
 * on the page, opens there. A link with a key held, or to anywhere else,
 * is the browser's, as ever.
 */
function besides(address) {
  const root = document.documentElement;
  const { origin } = new URL(address);
  const WIDE = `${KEY}:beside`;
  const make = (tag, props = {}) => Object.assign(document.createElement(tag), props);
  const pane = make('aside', { className: 'rv-beside' });
  pane.setAttribute('aria-label', 'What this is about');
  const edge = make('div', { className: 'rv-beside-edge', tabIndex: 0 });
  edge.setAttribute('role', 'separator');
  edge.setAttribute('aria-orientation', 'vertical');
  edge.setAttribute('aria-label', 'Width of the site beside the page');
  const where = make('span', { className: 'rv-beside-where' });
  const out = make('a', { className: 'rv-beside-out', target: '_blank', rel: 'noopener noreferrer', textContent: 'Open in a new tab' });
  const hide = make('button', { type: 'button', className: 'rv-beside-hide', textContent: 'Hide' });
  const head = make('div', { className: 'rv-beside-head' });
  // Its edge moved a step by a press, for whoever can't drag it.
  const by = (label, arrow, step) => {
    const b = make('button', { type: 'button', className: 'rv-beside-by', title: label });
    b.setAttribute('aria-label', label);
    b.innerHTML = `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${arrow}"/></svg>`;
    b.addEventListener('click', () => remember({ width: widen(Number(edge.getAttribute('aria-valuenow')) + step) }));
    return b;
  };
  const wider = by('Make the site wider', 'M13 3v10M10 8H2.5M5.5 5l-3 3 3 3', 10);
  const narrower = by('Make the site narrower', 'M3 3v10M6 8h7.5M10.5 5l3 3-3 3', -10);
  head.append(wider, narrower, where, out, hide);
  // Nothing of this page's address, its secret among it, goes with what the frame loads.
  const frame = make('iframe', { title: 'The site this is about', referrerPolicy: 'no-referrer' });
  pane.append(edge, head, frame);
  root.append(pane);

  const remembered = () => {
    try {
      return JSON.parse(localStorage.getItem(WIDE)) ?? {};
    } catch {
      return {};
    }
  };
  const remember = (more) => {
    try {
      localStorage.setItem(WIDE, JSON.stringify({ ...remembered(), ...more }));
    } catch {
      /* not kept, then */
    }
  };
  const widen = (percent) => {
    const w = Math.min(75, Math.max(25, Math.round(percent)));
    root.style.setProperty('--rv-beside', `${w}vw`);
    edge.setAttribute('aria-valuenow', String(w));
    // Not `disabled`, which would drop the keyboard at the last step.
    wider.setAttribute('aria-disabled', String(w === 75));
    narrower.setAttribute('aria-disabled', String(w === 25));
    return w;
  };
  // On a narrow window it covers the page, which can't be reached until it's hidden.
  const narrow = window.matchMedia?.('(max-width: 60rem)');
  const cover = () => { document.body.inert = Boolean(narrow?.matches) && root.classList.contains('rv-beside-on'); };
  const show = (on) => {
    root.classList.toggle('rv-beside-on', on);
    site.hidden = on;
    cover();
    remember({ shown: on });
  };
  narrow?.addEventListener?.('change', () => {
    const inPage = document.activeElement !== document.body && document.body.contains(document.activeElement);
    cover();
    if (inPage && document.body.inert) hide.focus();
  });
  // The link pressed on a page the pane then covered, for Hide to go back to.
  let from = null;
  const go = (url) => {
    const u = new URL(url);
    frame.src = u.href;
    out.href = u.href;
    where.textContent = `${u.host}${u.pathname === '/' ? '' : u.pathname}`;
    show(true);
  };

  edge.setAttribute('aria-valuemin', '25');
  edge.setAttribute('aria-valuemax', '75');
  const kept = remembered();
  widen(kept.width ?? 50);
  go(address);
  show(kept.shown ?? window.matchMedia?.('(min-width: 60rem)').matches ?? true);
  // Each hides itself, so the keyboard goes to the other, or back to the link.
  hide.addEventListener('click', () => {
    show(false);
    (from?.isConnected ? from : site).focus();
    from = null;
  });
  site.addEventListener('click', () => {
    show(true);
    hide.focus();
  });

  // Dragged, or moved by the arrows, its edge sets how wide it is.
  edge.addEventListener('pointerdown', (e) => {
    edge.setPointerCapture?.(e.pointerId);
    root.classList.add('rv-dragging');
  });
  edge.addEventListener('pointermove', (e) => {
    if (root.classList.contains('rv-dragging')) widen(((window.innerWidth - e.clientX) / window.innerWidth) * 100);
  });
  const letGo = () => {
    if (!root.classList.contains('rv-dragging')) return;
    root.classList.remove('rv-dragging');
    remember({ width: Number(edge.getAttribute('aria-valuenow')) });
  };
  edge.addEventListener('pointerup', letGo);
  edge.addEventListener('pointercancel', letGo);
  edge.addEventListener('keydown', (e) => {
    const by = { ArrowLeft: 5, ArrowRight: -5 }[e.key];
    if (!by) return;
    e.preventDefault();
    remember({ width: widen(Number(edge.getAttribute('aria-valuenow')) + by) });
  });

  // A link to the same site opens beside the page, before the page's own handling of it.
  window.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest?.('a[href]');
    if (!a || a.closest('.rv-beside')) return;
    let url;
    try {
      url = new URL(a.getAttribute('href'), location.href);
    } catch {
      return;
    }
    if (url.origin !== origin) return;
    e.preventDefault();
    e.stopPropagation();
    go(url.href);
    if (!document.body.inert) return;
    from = a;
    hide.focus();
  }, true);
}
let note = '';
const plural = (n, one = 'aside') => `${n} ${one}${n === 1 ? '' : 's'}`;
/** How much `changes` are, said: `2 asides, 1 change and 1 answer`, a change being one to an aside already there. */
function told(changes) {
  const answers = changes.filter(isAnswer).length;
  const notes = changes.filter((c) => c.kind === 'aside' && !c.before).length;
  const again = changes.length - answers - notes;
  const all = [notes && plural(notes), again && plural(again, 'change'), answers && plural(answers, 'answer')].filter(Boolean);
  return all.join(', ').replace(/, (?=[^,]*$)/, ' and ') || plural(0);
}
// What the reviewer can do here, before they've done any.
function hint() {
  const fill = modes.filling && openLines().size;
  if (!modes.commenting) return fill ? 'Fill it in' : 'There’s nothing here to fill in';
  return fill ? 'Fill it in, or write an aside beside any line' : 'Write an aside beside any line';
}

/**
 * What a live page couldn't send that isn't drawn on it, at its end: what
 * wasn't taken, each with why, and what's waiting from an older drawing, or
 * from before the page closed.
 */
function tellHeld() {
  const part = (title, about, list, item) => {
    if (!list.length) return [];
    const ul = document.createElement('ul');
    ul.append(...list.map(item));
    return [Object.assign(document.createElement('h2'), { textContent: title }), Object.assign(document.createElement('p'), { textContent: about }), ul];
  };
  const item = (c, why, drop) => {
    const li = document.createElement('li');
    const words = document.createElement('div');
    words.append(Object.assign(document.createElement('p'), { className: 'rv-words', textContent: (c.text ?? 'An aside deleted').trim() }));
    if (why) words.append(Object.assign(document.createElement('p'), { textContent: why }));
    li.append(words, ...(drop ? [drop] : []));
    return li;
  };
  const notTaken = (c) => {
    // In words, as it's the only copy there is.
    const drop = Object.assign(document.createElement('button'), { type: 'button', className: 'rv-drop', textContent: 'Delete' });
    drop.setAttribute('aria-label', `Delete “${c.text.trim().slice(0, 60)}”`);
    drop.addEventListener('click', () => {
      const at = state.refused.indexOf(c);
      state.refused = state.refused.filter((r) => r !== c);
      keep();
      tell();
      // To the next one's, or what's left of the list, or else the bar.
      const next = [...held.querySelectorAll('.rv-drop')];
      (next[Math.min(at, next.length - 1)] ?? (held.hidden ? bar : held)).focus();
    });
    return item(c, c.why, drop);
  };
  const left = live.closed ? waiting() : state.earlier.flatMap((e) => e.changes);
  held.replaceChildren(
    ...part('Not taken', 'The writer’s reader didn’t take what’s below, so it’s kept here, in this browser. Load the page again to see it as it is now, and copy your words from here to write them again.', state.refused, notTaken),
    ...part('Not sent yet', live.closed ? 'The page closed before this was sent.' : 'You wrote this before the page changed. It goes with what you do next, or by Send again.', left, (c) => item(c, c.lineText && !isAnswer(c) && `About “${c.lineText}”`)),
  );
  held.hidden = !held.childElementCount;
  see.hidden = held.hidden;
}
let heldNow = '';

function say(text) {
  note = text;
  tell();
}
function tell() {
  document.documentElement.classList.toggle('rv-shut', Boolean(shut()));
  const me = who();
  if (live) {
    // Drawn again only when it differs, so the words being copied stay selected.
    const now = JSON.stringify([state.refused, state.earlier, live.closed && waiting()]);
    if (now !== heldNow) tellHeld();
    heldNow = now;
  }
  pick.hidden = Boolean(me);
  send.hidden = !me;
  send.disabled = Boolean(state.sentAt);
  send.textContent = state.sentAt ? (saved() ? 'Saved' : 'Sent') : 'Send back';
  const n = state.changes.length;
  const when = state.sentAt && new Date(state.sentAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  if (back) {
    const by = `Reviewed by ${me?.name ?? back.reviewer ?? 'the reviewer'}`;
    said.textContent = note || (saved() ? `${by} on ${when}. This file is the review: it goes to the writer, who imports it.` : `${by}, sent back on ${when}.`);
    return;
  }
  if (live?.closed) {
    pick.hidden = true;
    send.hidden = true;
    const never = waiting();
    said.textContent = note || `This page is closed for asides: it’s a record now.${never.length ? ` ${told(never)} not sent.` : ''}`;
    return;
  }
  if (!me) {
    said.textContent = note || 'Who’s reviewing?';
    return;
  }
  if (live) {
    const unsent = waiting();
    const not = state.refused.length ? ` ${told(state.refused)} not taken, kept at the end of the page.` : '';
    send.hidden = !unsent.length;
    send.disabled = sending.length > 0;
    send.textContent = 'Send again';
    const answered = state.changes.filter((c) => c.sent && isAnswer(c)).length;
    const done = Math.max(0, mine() - state.changes.filter((c) => !c.sent && c.kind === 'aside' && !c.before).length);
    const sentSaid = [done && plural(done), answered && `${answered} answer${answered === 1 ? '' : 's'}`].filter(Boolean).join(' and ');
    said.textContent = note || (unsent.length
      ? `Reviewing as ${me.name}. ${told(unsent)} not sent yet, kept here.${not}`
      : `Reviewing as ${me.name}. ${sentSaid ? `${sentSaid} sent` : hint()}.${not}`);
    return;
  }
  const count = n ? told(state.changes) : hint();
  const done = saved() ? `saved on ${when} as ${state.savedAs}: send that file to the writer.` : `sent back on ${when}.`;
  said.textContent = note || (state.sentAt ? `Reviewed as ${me.name}. ${told(state.changes)}, ${done}` : `Reviewing as ${me.name}. ${count}.`);
}

// How long a POST may take before the page gives up on it and saves the file.
const SEND_TIMEOUT = 15000;

/**
 * POSTs `changes` to the writer's reader: null once it has them, or else
 * what kept them from it, `{ why, said, refused }`, to say, the reader's own
 * words for it, and whether it was that it read them and wouldn't take them.
 */
async function post(changes, base) {
  let res;
  try {
    res = await fetch(copy.send.url, {
      method: 'POST',
      body: JSON.stringify({ copy: copy.copy, token: copy.send.token, ...(base && { base }), changes: bare(changes) }),
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      mode: 'cors',
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout?.(SEND_TIMEOUT),
    });
  } catch {
    return { why: 'The writer’s reader couldn’t be reached from here' };
  }
  if (res.ok) return null;
  let why = '';
  try {
    why = (await res.json()).error ?? '';
  } catch {
    /* not said */
  }
  if (res.status === 429) why = 'too many have been sent for now';
  why = plain(why).replace(/\.$/, '');
  return { why: `The writer’s reader didn’t take them${why ? ` (${why})` : ''}`, said: why, refused: res.status === 422 };
}

/** How many asides and replies on the page are the reviewer's. */
const mine = () => (who() ? asides.count(page.src || source.src, who().alias) : 0);

/** `changes` by the line each is about, in their order: an aside and the replies to it are taken, or not, together. */
function byLine(changes) {
  const groups = new Map();
  for (const c of changes) {
    const at = c.line ?? c.before?.line ?? c.about ?? c.id;
    groups.set(at, [...(groups.get(at) ?? []), c]);
  }
  return [...groups.values()];
}

/**
 * Sends `changes`, made to the text `base`: `{ why, sent, refused }`, `why`
 * what kept the rest from being sent, or null, and `refused` what the
 * writer's reader wouldn't take, `[{ c, why }]`. What's sent together is
 * taken or refused together, so when it's refused it's sent again a half at
 * a time, till what's refused is on its own and holds up nothing else.
 */
async function deliver(changes, base) {
  const sent = [];
  const refused = [];
  const go = async (groups) => {
    const some = changes.filter((c) => groups.some((g) => g.includes(c)));
    const no = await post(some, base);
    if (!no) sent.push(...some);
    else if (!no.refused) return no.why;
    else if (groups.length === 1) refused.push(...some.map((c) => ({ c, why: no.said || no.why })));
    else {
      const half = Math.ceil(groups.length / 2);
      return (await go(groups.slice(0, half))) ?? go(groups.slice(half));
    }
    return null;
  };
  return { why: await go(byLine(changes)), sent, refused };
}

// A live page's sending: what's not sent yet goes, and the next waits for it.
async function flush() {
  if (sending.length || !live || live.closed || !copy.send) return;
  sending = [null];
  tell();
  let why = null;
  let undone = null;
  const before = [...state.refused];
  // Kept as each send is answered, so closing the page between two loses nothing.
  const settled = ({ sent, refused }) => {
    // One not taken before, and written again since, has been now.
    state.refused = state.refused.filter((r) => !sent.some((c) => c.id === r.id));
    for (const one of refused) if (hold([one])) undone = one.why;
  };
  while (!why && state.earlier.length) {
    const [batch] = state.earlier;
    const took = await deliver(batch.changes, batch.base);
    ({ why } = took);
    const done = new Set([...took.sent, ...took.refused.map(({ c }) => c)]);
    batch.changes = batch.changes.filter((c) => !done.has(c));
    if (!batch.changes.length) state.earlier.shift();
    settled(took);
    keep();
  }
  // Until there's none, as one may be written while another's sent.
  for (let unsent; !why && (unsent = state.changes.filter((c) => !c.sent)).length;) {
    sending = unsent;
    const took = await deliver(unsent, live.base);
    const { sent, refused } = took;
    ({ why } = took);
    // One written again while it was being sent goes back, if it's refused, to what the reader has, not to what it didn't get.
    for (const c of unsent.filter((x) => !sent.includes(x))) {
      const now = state.changes.find((x) => x !== c && x.id === c.id);
      if (now) now.before = c.before;
    }
    // Taken out, and the reader has it: there's nothing more of it to keep.
    state.changes = state.changes.filter((c) => !(sent.includes(c) && c.kind === 'aside-delete' && c.line == null));
    for (const c of sent) {
      c.sent = true;
      delete c.before;
    }
    settled(took);
    if (refused.length) {
      // As the reader has them: as they were last sent, or as the copy came.
      const no = new Set(refused.map(({ c }) => c));
      state.changes = state.changes.flatMap((c) => (!no.has(c) ? [c] : c.before ? [{ ...c.before, sent: true }] : []));
      // And without what was written under one of them since.
      settle();
      setTimeout(redraw);
    }
    keep();
  }
  sending = [];
  const lost = state.refused.filter((r) => !before.includes(r));
  const words = lost.length ? `${told(lost)} ${lost.length === 1 ? 'wasn’t' : 'weren’t'} taken: what you wrote is at the end of the page, to copy and write again.` : '';
  if (why) say(`${why}: what’s not sent yet is kept here, and goes with what you do next, or by Send again.${words && ` ${words}`}`);
  else say(words || (undone ? `The writer’s reader didn’t take that (${undone}): your change is undone. Load the page again to see it as it is now.` : ''));
}

send.addEventListener('click', async () => {
  if (live) return flush();
  if (state.sentAt) return;
  if (!state.changes.length) {
    const first = [modes.filling && 'fill something in', modes.commenting && 'write an aside beside a line'].filter(Boolean).join(', or ');
    return say(`Nothing to send yet: ${first}, first.`);
  }
  const changes = state.changes;
  let why = '';
  if (copy.send) {
    send.disabled = true;
    say(`Sending ${told(changes)} back…`);
    why = (await post(changes))?.why ?? '';
    if (!why) {
      sent();
      say(`Sent ${told(changes)} back to the writer’s reader.`);
      setTimeout(() => say(''), 8000);
      return;
    }
  }
  const name = `${copy.name}.${slug(who().name)}.review.html`;
  const blob = new Blob([sentBack()], { type: 'text/html' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  sent(name);
  say(why
    ? `${why}, so this copy, with your ${told(changes)}, is saved as ${name} instead: send that file to the writer.`
    : `Saved this copy, with your ${told(changes)}, as ${name}: send that file to the writer.`);
  setTimeout(() => say(''), why ? 20000 : 12000);
});

// A value as a script's text, safe inside the page, as src/review.js writes it.
const json = (v) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
/** A reviewer's name as part of a file's, as src/review.js makes it: `Maria José` -> `maria-jose`. */
const slug = (name) => String(name).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '') || 'reviewer';

/** This page again, carrying the copy with the reviewer's asides written in, and who sent it back, and when. */
function sentBack() {
  const me = who();
  const carried = { ...source, src: written(state.changes).src, back: { reviewer: me.name, alias: me.alias, at: new Date().toISOString() } };
  return PRISTINE.replace(/(<script type="application\/json" id="reader-source">)[\s\S]*?(<\/script>)/, (m, open, close) => `${open}${json(carried)}${close}`);
}

/** Done, sent, or saved as the file `savedAs`, for the reviewer to send. */
function sent(savedAs = null) {
  state.sentAt = new Date().toISOString();
  if (savedAs) state.savedAs = savedAs;
  keep();
  tell();
}

// The composer, once it's known who's writing, while there's still something to send.
let started = false;
function start() {
  if (started || back || state.sentAt || !who() || live?.closed) return;
  started = true;
  if (modes.commenting) window.Asides.setUp({ sink, own: { read: readOwn, change, remove }, me: () => who()?.name ?? '' });
  draw();
}

if (asides && copy && source) {
  document.head.append(Object.assign(document.createElement('style'), { textContent: STYLE }));
  if (copy.beside) besides(copy.beside);
  document.documentElement.classList.toggle('rv-comments-only', !modes.filling);
  ready(source.src).then(() => {
    settle();
    start();
    draw();
    if (live && who() && waiting().length) flush();
  });
}
