/**
 * What the preview frame offers the scripts drawn into it: a feature's
 * `preview.js` (served from its directory in features/) and each kind of
 * puzzle. Loaded before them; static/preview.js, loaded after, puts the
 * rendered document in place and calls the hooks.
 *
 *   Preview.edit(edits, { undo, drawn, worked })
 *     Edits to the file go up as lines to replace: lines `from` up to `to`,
 *     which read `before`, become `after` (see edits.js). `undo` asks for
 *     the edit to go on the editor's undo stack; `drawn` says the page
 *     already shows it, so it needn't be rendered again; `worked: false`
 *     that it's written, as an aside is, not the page's inputs worked, so
 *     a page past its time still takes it (gh-320). Edits asked for
 *     while one click or key is handled are held to the end of the turn (a
 *     microtask) and go up together, those with the same options as one
 *     edit and one undo. So features that answer the same click (a step
 *     done, the ingredient it uses up) needn't know of each other. Nor
 *     when they write the same line, each from the line as it knew it,
 *     as drawn or as it last wrote it (a blank in a choice's line filled,
 *     and the choice picked by it):
 *     the edits become one, both changes made where they change different
 *     parts of it, the later one's where they don't, and go up with the
 *     options of the first asked. Likewise an edit of a line that an
 *     earlier turn has written since the page was drawn, made from the line
 *     as its feature last knew it, is made on what that turn wrote.
 *
 *     In Edit, one with `undo` has the app take the keyboard for a moment,
 *     as the browser's undo is the editor's (app/editing.js), which would
 *     end a press: while something's being pressed it waits till it's let go
 *     of (`rested`), and what's asked for after it waits behind it. It goes
 *     at once if the keyboard leaves the frame, or something else is asked
 *     of the app.
 *
 *     Just before they go up, `preview:sending` is sent to the document,
 *     for edits that follow from the turn's others to join them.
 *
 *   Preview.flush()
 *     Sends the edits held so far now, not at the end of the turn.
 *
 *   Preview.startOver({ from, to })
 *     Clears every answer on the lines `from` up to (not including) `to`,
 *     all that's drawn if not told which, and returns the edits that write
 *     it, as one list, sending nothing: whoever asked says what becomes of
 *     them, as a reset button sends them up as one undo. It's the one
 *     definition of clearing, and needs no click, nor a page that can be
 *     worked. `preview:start-over` is sent to the document with `detail`
 *     `{ within(line), edits }`, and each feature with answers on the page
 *     clears those on lines `within` says, on the page too, and adds the
 *     edits to `edits`, rather than asking for them itself. Features that
 *     write the same line needn't know of each other, as with `edit`.
 *
 *   Preview.register({ keep, restore, drawn })
 *     Each render replaces the page. `keep()` is called just before, to say
 *     what to carry over (a field being typed in, a puzzle being played);
 *     `restore(root, kept)` just after, with what it said. `drawn()` says
 *     what the feature drew on the page, under its name, for a page that
 *     will have nothing to draw it (an export): `{ mermaid: { text: svg } }`.
 *
 *   Preview.wait(promise)
 *     For what's drawn after a render, settling once it's in place (a
 *     diagram): a slide is fitted again then, and a measurement of it
 *     waits for it.
 *
 *   Preview.say(text)
 *     Says `text` to a screen reader, as what a click or a key did (the
 *     step lit, where a puzzle's cursor went, a timer run out). It's said
 *     in the frame's one live region, kept outside <body>, which each render
 *     replaces, and there from the start, so the first thing said is heard
 *     too. The same text said again is still heard.
 *
 *   Preview.address, Preview.setAddress(params)
 *     How the page is set to be seen, as the app's address keeps it, so a
 *     view can be shared or reloaded (`#review.md?by=%23`): an object of
 *     strings, set before each render is drawn, and again, with
 *     `preview:address` sent to the window, when only the address changes.
 *     A feature sets it with `setAddress`, which tells the app and sends
 *     `preview:address` too; it isn't the file, so nothing is written.
 *
 *   Preview.blankOf(box), Preview.toBlank(box)
 *     A choice whose words are a blank still to write in, `( ) [@ Other]`,
 *     isn't an answer until it's written (gh-293). `blankOf` is the blank
 *     still to write in a choice's own words, not in a choice under it, or
 *     null; `toBlank` gives it the keyboard, as the choice is picked, and
 *     returns it. Not when the pick came from an arrow key, though, as
 *     the arrows go through a group's choices: the blank opens on a click or
 *     Space on its choice instead, picked or not (gh-81's review).
 *
 *   preview:open-to
 *     Sent to the window before the page goes to a place, from the outline
 *     or Go to (`detail.line`) or by a link in it (`detail.target`), so a
 *     feature with it out of sight can show it first (features/fold).
 *
 *   Preview.fromApp(e)
 *     Whether a message is the app's: from the page around the frame, at
 *     one of the app's origins, which the server names in the frame's
 *     `<meta name="app">` as its `frame-ancestors` does. What the frame
 *     sends goes to `'*'`: its policy lets nothing but the app frame it.
 *     On a page of its own, one from the page itself, at its own origin,
 *     as a script of the page's posts `render` to draw it again.
 *
 *   Preview.alone
 *     Whether the page is on its own, with no app around it (gh-317): a
 *     page that names no app in a `<meta name="app">`, as a served export
 *     or a hosted page (gh-204) doesn't. Then nothing goes up, a link is
 *     followed as a link, and the browser's keys are the browser's.
 *
 *   Preview.up(message)
 *     Sends `message` to the app; on a page of its own, sends it to the
 *     window as `preview:up` instead, its `detail` the message, for a
 *     script of the page's to hear.
 *
 *   Preview.showing(hear)
 *     Calls `hear({ top, bottom, tall })` with the part of the page that's
 *     on the screen, from the top of the window or the frame, and how tall
 *     the part of the whole window that shows is, were it not zoomed: less
 *     when a keyboard covers it, or makes it shorter. It's called soon, and
 *     each time that changes, till the function it returns is called. A
 *     page of its own reads its visualViewport; a frame's is the whole frame
 *     whatever covers it, so there the app says (static/app/showing.js).
 *
 *   Preview.rested(then)
 *     Calls `then` now, or, while something on the page is being pressed,
 *     with a pointer or by Space, once it's let go of and its click has been
 *     heard: a page drawn again in between would take what was pressed away
 *     from under it, and the press with it (gh-327).
 *
 *   Preview.lent
 *     Whether an edit has gone up that the app takes the keyboard for, and
 *     it hasn't said yet that it's given it back: a key that comes to the
 *     page meanwhile is for what had the keyboard (static/preview.js).
 *
 *   Preview.lineNow(line, was)
 *     Which line `line` of `was`, the text an earlier page was drawn from,
 *     is of `Preview.source` now, or null when it's gone; without `was`, the
 *     text of the page before this one, for a feature's `restore` to find
 *     what it kept by its line. A line is followed wherever it's gone to,
 *     and while most of its words are the same; with no text to go by, as on
 *     a page of its own, it's the line it was.
 *
 *   preview:refused
 *     Sent to the window, `detail` `{ edits }`, when the app wouldn't take
 *     edits as the file had changed under them, the page has been drawn
 *     from it as it is now, and what they were of isn't there to make them
 *     again on. One whose lines are only somewhere else now is made again there.
 *
 *   Preview.source, Preview.writer
 *     The file as the app's editor holds it, set by each render, for what
 *     writes into it by more than a line it was drawn from (an aside,
 *     gh-320), or null where the app sends none (a page of its own); and
 *     who's writing, the first word of their `git config user.name`, or ''.
 *
 *   Preview.deck
 *     Whether a slide is showing, when clicks and keys drive the deck.
 *
 *   Preview.running
 *     Whether the page is being run, in Work or on a slide, rather than
 *     written, in Edit, where it's drawn again at each keystroke. Each
 *     render sets it, before the features put back what they kept.
 *
 *   Preview.workable
 *     Whether the page can be worked here: a blank filled in, a box
 *     ticked, a choice or a date picked, a card marked done, a step lit.
 *     It's the frame's word for what workable() in features/blank.js drew
 *     the page by, and the one every feature reads before it takes a click
 *     or a key. Each render sets it, false on a slide, which the deck keeps
 *     shut, and where the render says `fill: false`, a review copy sent for
 *     comments only; it may be set again while the page is showing, and what's done
 *     after goes by it. While it's false, <html> is marked `unworkable`, so
 *     what can't be worked doesn't look as if it could. When it changes,
 *     `preview:workable` is sent to the window: what's open to be worked
 *     (a blank being typed in, a calendar) closes, and what the keyboard
 *     could reach is taken out of its way, as the server would have drawn
 *     it, by `Preview.shut`.
 *
 *   Preview.shut(el, attrs)
 *     Sets `el`'s attributes to `attrs` while the page can't be worked, one
 *     that's null taken off (`{ tabindex: null, disabled: '' }`), and puts
 *     back what they were once it can be again. The keyboard leaves it.
 *
 *   Preview.closed
 *     Whether the page is a record, past the time it was open until: set
 *     by each render, and when that time comes while it's showing. A
 *     record can't be worked either, and nothing in it is changed, not
 *     even what can be on a slide (a puzzle). While it's true, <html> is
 *     marked `closed`; when it changes, `preview:closed` is sent.
 */
(() => {
  const APP = (document.querySelector('meta[name="app"]')?.content ?? '').split(/\s+/).filter(Boolean);
  const ALONE = APP.length === 0;
  const up = (message) => {
    // In the order asked: what's asked after an edit may leave the file the edit is of.
    if (message.type !== 'scrolled') goNow();
    tell(message);
  };
  const tell = (message) => {
    if (ALONE) window.dispatchEvent(new CustomEvent('preview:up', { detail: message }));
    else window.parent.postMessage(message, '*');
  };
  const hooks = [];
  const pending = new Set();
  // The edits asked for in this turn, under their options, in the order asked.
  let held = null;
  const flush = () => {
    // Last asks of the turn, as what's done counted again (tasks/preview.js).
    if (held) document.dispatchEvent(new Event('preview:sending'));
    const sending = held;
    held = null;
    for (const { edits, opts } of joined([...sending?.values() ?? []])) send(edits.map(rebase), opts);
  };
  // What's gone up, as the page had it, with the text it was drawn from, in
  // case the app won't take it; and which it hasn't.
  const sent = [];
  const refused = [];
  // How many lines what's gone up has added since the page was drawn, and
  // after which of the page's: an edit of a line below is of that line where
  // it is by now, before the page has been drawn again to say so.
  let added = [];
  function send(edits, opts, again = false) {
    const now = edits.map((e) => {
      // Put in at the same place as another was, it goes in before it.
      const below = (a) => e.from >= a.to && !(e.from === a.from && e.to === a.to);
      const by = added.reduce((n, a) => (below(a) ? n + a.by : n), 0);
      return by ? { ...e, from: e.from + by, to: e.to + by } : e;
    });
    for (const e of edits) if (e.after.length !== e.to - e.from) added.push({ from: e.from, to: e.to, by: e.after.length - (e.to - e.from) });
    sent.push({ as: JSON.stringify(now), edits, opts, again, source: window.Preview.source });
    if (sent.length > 20) sent.shift();
    goUp({ type: 'edit', edits: now, ...opts });
  }
  // Edits waiting for a press to end, in the order asked.
  const waiting = [];
  const LENT = 500;   // milliseconds, should the app never say the keyboard's given back
  let lent = false;
  let lending = 0;
  const takes = (m) => Boolean(m.undo) && !ALONE && !window.Preview.running;
  function goUp(m) {
    if (!waiting.length && !(pressed && takes(m))) return go(m);
    if (!waiting.length) window.Preview.rested(goNow);
    waiting.push(m);
  }
  function goNow() {
    for (const m of waiting.splice(0)) go(m);
  }
  function go(m) {
    if (takes(m)) {
      lent = true;
      clearTimeout(lending);
      lending = setTimeout(() => { lent = false; }, LENT);
    }
    tell(m);
  }
  window.addEventListener('blur', goNow);
  /** Edits the app refused, made again, once, where their lines are now, or else said to be refused. */
  function sendAgain() {
    const lines = window.Preview.source?.split(/\r?\n/) ?? [];
    for (const { edits, opts, again, source } of refused.splice(0)) {
      const now = edits.map((e) => {
        const from = window.Preview.lineNow(e.from, source);
        const there = from != null && e.before.every((l, i) => lines[from + i] === l && window.Preview.lineNow(e.from + i, source) === from + i);
        return there ? { ...e, from, to: from + e.to - e.from } : null;
      });
      if (!again && now.every(Boolean)) send(now, opts, true);
      else window.dispatchEvent(new CustomEvent('preview:refused', { detail: { edits } }));
    }
  }
  // The lines written since the page was drawn, as each was last written.
  const written = new Map();
  /**
   * Edit `e`, if it's of a line written since the page was drawn and reads
   * it otherwise, made on what was written: the change it makes made there
   * too, where that's another part of the line than what was written.
   */
  function onWritten(e) {
    if (!oneLine(e)) return e;
    const now = written.get(e.from);
    const both = now !== undefined && now !== e.before[0] && merge(e.before[0], now, e.after[0]);
    return both ? { ...e, before: [now], after: [both] } : e;
  }
  const oneLine = (e) => e.to === e.from + 1 && e.before.length === 1 && e.after.length === 1;
  /** Edit `e` made on what's been written, as it's going up: what's written from now on. */
  function rebase(e) {
    const out = onWritten(e);
    if (oneLine(out)) written.set(out.from, out.after[0]);
    else if (out.before.length !== out.after.length) written.clear();
    return out;
  }
  const overlap = (a, b) => a.from < b.to && b.from < a.to;
  /** The turn's edits under their options, those touching the lines of an earlier ask's going up with it. */
  function joined(asks) {
    const out = [];
    for (const ask of asks) {
      const into = out.find((o) => o.edits.some((a) => ask.edits.some((b) => overlap(a, b))));
      if (into) into.edits.push(...ask.edits);
      else out.push({ edits: [...ask.edits], opts: ask.opts });
    }
    // Each made on what's been written first, so that two features that
    // each know the line as it was last written by one of them still make one edit of it.
    for (const o of out) o.edits = o.edits.map(onWritten).reduce(combine, []);
    return out;
  }
  /** `edits` and `e`, an edit of the same lines from what they read made one with it. */
  function combine(edits, e) {
    const same = (a) => a.from === e.from && a.to === e.to && a.before.join('\n') === e.before.join('\n');
    const i = edits.findIndex(same);
    if (i < 0) return [...edits, e];
    const was = edits[i];
    const both = was.before.length === 1 && was.after.length === 1 && e.after.length === 1
      && merge(e.before[0], was.after[0], e.after[0]);
    return edits.with(i, { ...e, after: both === false ? e.after : [both] });
  }
  /** Where `after` differs from `base`: the stretch of `base` replaced, and with what. */
  function changed(base, after) {
    let start = 0;
    while (start < base.length && start < after.length && base[start] === after[start]) start++;
    let end = base.length;
    let to = after.length;
    while (end > start && to > start && base[end - 1] === after[to - 1]) {
      end--;
      to--;
    }
    return { start, end, text: after.slice(start, to) };
  }
  /** `base` with the changes of both `x` and `y` made, or false where they change the same part. */
  function merge(base, x, y) {
    if (x === y) return x;
    let [a, b] = [changed(base, x), changed(base, y)];
    if (a.start > b.start) [a, b] = [b, a];
    if (a.end > b.start) return false;
    return base.slice(0, a.start) + a.text + base.slice(a.end, b.start) + b.text + base.slice(b.end);
  }

  /** What a line says, its marks, its box and its case aside. */
  const words = (l) => l.replace(/[[(][ xX][\])]/g, ' ').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  /** How much of what `a` says `b` still does, from 0 to 1: of its words, or, as one's typed over, of its letters. */
  function alike(a, b) {
    const [x, y] = [words(a), words(b)];
    if (!x.length || !y.length) return 0;
    const left = y.slice();
    const kept = x.filter((w) => left.includes(w) && left.splice(left.indexOf(w), 1)).length / x.length;
    const [s, t] = [x.join(' '), y.join(' ')];
    const { start, end } = changed(s, t);
    return Math.max(kept, (start + s.length - end) / Math.max(s.length, t.length));
  }
  /**
   * Which line of `now` each line of `was` is, asked a line at a time: the
   * same line, in the lines the two start and end with, or where it's the
   * only one there is that says that; else, between the nearest of those
   * above and below it, the one it's level with that says the same, or the
   * one that says most of what it did, more than any other line there. Null
   * when there's none, or no telling which.
   */
  function finder(was, now) {
    if (was == null || now == null || was === now) return (line) => line;
    const [a, b] = [was.split(/\r?\n/), now.split(/\r?\n/)];
    let lo = 0;
    while (lo < a.length && lo < b.length && a[lo] === b[lo]) lo++;
    let hi = 0;
    while (hi < a.length - lo && hi < b.length - lo && a.at(-1 - hi) === b.at(-1 - hi)) hi++;
    const [enda, endb] = [a.length - hi, b.length - hi];
    const at = new Map();
    for (const [k, [lines, end]] of [[a, enda], [b, endb]].entries()) {
      for (let i = lo; i < end; i++) {
        if (!at.has(lines[i])) at.set(lines[i], [[], []]);
        at.get(lines[i])[k].push(i);
      }
    }
    /** The line `i` is without a doubt, or null. */
    const sure = (i) => {
      if (i < lo) return i;
      if (i >= enda) return i - enda + endb;
      const [x, y] = at.get(a[i]);
      return a[i].trim() && x.length === 1 && y.length === 1 ? y[0] : null;
    };
    return (i) => {
      if (!(i >= 0 && i < a.length)) return null;
      const known = sure(i);
      if (known != null) return known;
      // Between the nearest above and below that are sure.
      let up = i - 1;
      while (up >= lo && sure(up) == null) up--;
      let down = i + 1;
      while (down < enda && sure(down) == null) down++;
      const [from, to] = [up < lo ? lo - 1 : sure(up), down >= enda ? endb : sure(down)];
      const mine = range(up + 1, down);
      const theirs = range(from + 1, to);
      const [had, has] = [mine.filter((k) => a[k] === a[i]), theirs.filter((k) => b[k] === a[i])];
      if (has.length === had.length) return has[had.indexOf(i)];
      if (has.length) {
        // Fewer or more that say the same: the one with nothing changed between it and what's sure.
        let k = 1;
        while (up + k < i && a[up + k] === b[from + k]) k++;
        if (up + k === i && b[from + k] === a[i]) return from + k;
        k = 1;
        while (down - k > i && a[down - k] === b[to - k]) k++;
        return down - k === i && b[to - k] === a[i] ? to - k : null;
      }
      const old = new Set(mine.map((k) => a[k]));
      const free = theirs.filter((k) => !old.has(b[k]));
      const near = (k) => -Math.abs((k - from) - (i - up));
      const best = free.map((k) => ({ k, like: alike(a[i], b[k]) })).sort((x, y) => y.like - x.like || near(y.k) - near(x.k))[0];
      if (!best || best.like <= 0.5) return null;
      return mine.some((m) => m !== i && alike(a[m], b[best.k]) > best.like) ? null : best.k;
    };
  }
  const range = (from, to) => Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);
  // The last looked in, as a page has many lines to find.
  let found = null;

  // What's being pressed: from the pointer or Space going down to the click it makes.
  let pressed = false;
  const resting = [];
  let letting = 0;
  const TAPPED = 400;   // milliseconds: a tap's click can come after the finger's gone
  const HELD = 5000;    // should what ends a press never be heard here
  const letGo = () => {
    clearTimeout(letting);
    pressed = false;
    for (const then of resting.splice(0)) then();
  };
  const press = () => {
    clearTimeout(letting);
    pressed = true;
    letting = setTimeout(letGo, HELD);
  };
  const lift = (after = 0) => {
    if (!pressed) return;
    clearTimeout(letting);
    letting = setTimeout(letGo, after);
  };
  document.addEventListener('pointerdown', (e) => { if (e.isPrimary && !e.button) press(); }, true);
  document.addEventListener('pointerup', (e) => lift(e.pointerType === 'mouse' ? 0 : TAPPED), true);
  document.addEventListener('keydown', (e) => { if (e.key === ' ' && e.target.matches?.('button, input, summary, [role="button"]')) press(); }, true);
  for (const type of ['click', 'keyup', 'pointercancel', 'contextmenu']) document.addEventListener(type, () => lift(), true);

  let workable = true;
  let closed = false;
  // What each element shut had, to put back.
  const stowed = new Map();
  const reopen = () => {
    for (const [el, had] of stowed) {
      for (const [name, value] of Object.entries(had)) {
        if (value == null) el.removeAttribute(name);
        else el.setAttribute(name, value);
      }
    }
    stowed.clear();
  };
  // What's said, for a screen reader: in a live region outside <body>, the
  // last child of <html>, out of sight (`.vh`, in the document's CSS).
  const heard = document.createElement('div');
  heard.className = 'vh';
  heard.setAttribute('aria-live', 'polite');
  document.documentElement.append(heard);
  // Whether the key being handled is an arrow, which picks a radio as it
  // moves through its group: set as a key goes down, and cleared as it goes
  // up or a pointer goes down, so a change or a click it brings sees it.
  const ARROWS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
  let arrowed = false;
  document.addEventListener('keydown', (e) => { arrowed = ARROWS.includes(e.key); }, true);
  document.addEventListener('keyup', () => { arrowed = false; }, true);
  document.addEventListener('pointerdown', () => { arrowed = false; }, true);
  // What holds a choice's own words: a field's choice, an answer's, or a list's item.
  const CHOICE = '.field-choice, .qa-choice, li';
  const blankOf = (box) => {
    const own = box?.closest?.(CHOICE);
    return [...(own?.querySelectorAll('[data-unwritten]') ?? [])].find((b) => b.closest(CHOICE) === own) ?? null;
  };
  // A click or Space on a choice already picked, as one an arrow picked
  // is, opens its blank, as it brings no change for its feature to answer.
  const picked = (box) => box.matches?.('input[type=radio]') && box.checked;
  document.addEventListener('click', (e) => {
    if (!arrowed && picked(e.target)) blankOf(e.target)?.focus();
  });
  // Space on one already picked, which some browsers send no click for.
  document.addEventListener('keydown', (e) => {
    if (e.key !== ' ' || e.defaultPrevented || !picked(e.target)) return;
    const blank = blankOf(e.target);
    if (!blank) return;
    e.preventDefault();
    blank.focus();
  });
  window.Preview = {
    blankOf,
    toBlank(box) {
      const blank = blankOf(box);
      if (blank && !arrowed) blank.focus();
      return blank;
    },
    say(text) {
      if (!heard.isConnected) document.documentElement.append(heard);
      // The same again is still heard.
      heard.textContent = heard.textContent === text ? `${text}\u00a0` : text;
    },
    fromApp: (e) => (ALONE ? e.source === window && e.origin === window.location.origin : e.source === window.parent && APP.includes(e.origin)),
    alone: ALONE,
    up,
    deck: false,
    address: {},
    source: null,
    before: null,   // the text of the page before, for `lineNow`
    writer: '',
    lineNow(line, was = this.before) {
      if (!found || found.was !== was || found.now !== this.source) found = { was, now: this.source, find: finder(was, this.source) };
      return found.find(line);
    },
    rested(then) {
      if (!pressed) then();
      else if (!resting.includes(then)) resting.push(then);
    },
    /** For preview.js: `edits`, as they went up, weren't taken; the page drawn next is of the file as it is. */
    refused(edits) {
      const as = JSON.stringify(edits);
      const i = sent.findIndex((s) => s.as === as);
      if (i >= 0) refused.push(...sent.splice(i, 1));
    },
    // Minutes after midnight that the day starts, as the server's
    // `--day-starts` says, sent with each page.
    dayStarts: 0,
    /**
     * The date it is, `YYYY-MM-DD`, by this computer's clock: before the
     * day starts, it's still the day before, as the files list's Today goes
     * (src/dates.js's `today`). For whatever on the page writes today (gh-269).
     */
    today(now = new Date()) {
      const at = new Date(now);
      if (at.getHours() * 60 + at.getMinutes() < this.dayStarts) at.setDate(at.getDate() - 1);
      const two = (n) => String(n).padStart(2, '0');
      return `${String(at.getFullYear()).padStart(4, '0')}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
    },
    setAddress(params) {
      this.address = { ...params };
      up({ type: 'address', params: this.address });
      window.dispatchEvent(new Event('preview:address'));
    },
    showing(hear) {
      if (!ALONE) {
        const told = (e) => { if (this.fromApp(e) && e.data?.type === 'showing') hear(e.data); };
        window.addEventListener('message', told);
        up({ type: 'showing', on: true });
        return () => {
          window.removeEventListener('message', told);
          up({ type: 'showing', on: false });
        };
      }
      const v = window.visualViewport;
      if (!v) return () => {};
      const say = () => hear({ top: v.offsetTop, bottom: v.offsetTop + v.height, tall: v.height * v.scale });
      v.addEventListener('resize', say);
      v.addEventListener('scroll', say);
      say();
      return () => {
        v.removeEventListener('resize', say);
        v.removeEventListener('scroll', say);
      };
    },
    get lent() {
      return lent;
    },
    set lent(on) {
      lent = Boolean(on);
    },
    get workable() {
      return workable;
    },
    set workable(on) {
      const was = workable;
      workable = Boolean(on);
      document.documentElement.classList.toggle('unworkable', !workable);
      if (workable) reopen();
      if (was !== workable) window.dispatchEvent(new Event('preview:workable'));
    },
    shut(el, attrs) {
      if (el.contains(document.activeElement)) document.activeElement.blur();
      const had = stowed.get(el) ?? {};
      for (const [name, value] of Object.entries(attrs)) {
        if (!(name in had)) had[name] = el.getAttribute(name);
        if (value == null) el.removeAttribute(name);
        else el.setAttribute(name, value);
      }
      stowed.set(el, had);
    },
    get closed() {
      return closed;
    },
    set closed(on) {
      const was = closed;
      closed = Boolean(on);
      document.documentElement.classList.toggle('closed', closed);
      if (closed) this.workable = false;
      if (was !== closed) window.dispatchEvent(new Event('preview:closed'));
    },
    edit(edits, opts = {}) {
      if (!held) {
        held = new Map();
        queueMicrotask(flush);
      }
      const key = JSON.stringify(opts);
      if (held.has(key)) held.get(key).edits.push(...edits);
      else held.set(key, { edits: [...edits], opts });
    },
    flush,
    startOver({ from = 0, to = Infinity } = {}) {
      const within = (line) => line >= from && line < to;
      const edits = [];
      document.dispatchEvent(new CustomEvent('preview:start-over', { detail: { within, edits } }));
      // Each from the line as its feature knew it, so those of a line become one.
      return edits.map(onWritten).reduce(combine, []);
    },
    register(hook) {
      hooks.push(hook);
    },
    wait(promise) {
      const p = Promise.resolve(promise).finally(() => {
        pending.delete(p);
        window.dispatchEvent(new Event('preview:drawn'));
      });
      pending.add(p);
    },
    /** For preview.js: what's still being drawn. */
    pending: () => [...pending],
    /** For preview.js: what every feature drew on the page. */
    drawn: () => Object.assign({}, ...hooks.map((h) => h.drawn?.())),
    /** For preview.js: runs `render` between the hooks' keep and restore. */
    replace(root, render) {
      const kept = hooks.map((h) => h.keep?.());
      written.clear();
      added = [];
      render();
      hooks.forEach((h, i) => h.restore?.(root, kept[i]));
      if (refused.length) sendAgain();
    },
  };
})();
