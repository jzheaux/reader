/**
 * Draws a line from each mark to each aside about it, in the aside's
 * colour, as a pen would across the margin; hovering either one picks out
 * both, and the line. Lines are drawn again whenever what they join may
 * have moved: a render, the page or a slide changing size, a step showing,
 * the fonts arriving, and just before printing. An aside that isn't beside
 * its words (a page too narrow for the margin) gets no line: it names the
 * words at its start. A thread's Resolve button writes its aside's `[x]`
 * (gh-199). The legend's chips filter the asides by who and what about,
 * dimming the rest, as the address keeps it (gh-21). And the composer
 * writes one from the page (gh-320), in Work and Edit, and writes the
 * writer's own again, or takes it out (gh-344). Runs in the preview frame.
 */
(() => {
  const NS = 'http://www.w3.org/2000/svg';
  let frame = 0;
  const later = () => {
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; draw(); });
  };

  function draw() {
    for (const doc of document.querySelectorAll('.gm-doc')) drawIn(doc);
  }

  const shown = (el) => el.getClientRects().length > 0
    && (el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) ?? true);

  function drawIn(doc) {
    let svg = doc.querySelector(':scope > svg.mk-lines');
    const cells = [...doc.querySelectorAll('.gm-aside-cell[data-mark]')];
    if (!cells.length) {
      svg?.remove();
      return;
    }
    if (!svg) {
      svg = document.createElementNS(NS, 'svg');
      svg.classList.add('mk-lines');
      svg.setAttribute('aria-hidden', 'true');
      doc.append(svg);
    }
    // A slide is scaled to fit: measure on screen, draw in the page's own units.
    const box = doc.getBoundingClientRect();
    const scale = box.width / doc.offsetWidth || 1;
    const at = (x, y) => [(x - box.left) / scale, (y - box.top) / scale];
    svg.setAttribute('width', doc.offsetWidth);
    svg.setAttribute('height', doc.offsetHeight);

    const paths = [];
    // Lines sharing a gap between lines of text run beside each other in it.
    const lanes = new Map();
    for (const cell of cells) {
      const id = cell.dataset.mark;
      const mark = doc.querySelector(`.mk[data-mark="${CSS.escape(id)}"]`);
      if (!mark || !shown(mark) || !shown(cell)) continue;
      const c = cell.getBoundingClientRect();
      const rects = [...mark.getClientRects()];
      // Level with the aside's first line, at its rule.
      const lead = (parseFloat(getComputedStyle(cell).lineHeight) || 18) * scale / 2;
      const ty = c.top + lead;
      const right = Math.max(...rects.map((r) => r.right));
      const left = Math.min(...rects.map((r) => r.left));
      const column = (mark.closest('.gm-speaker') ?? mark.parentElement).getBoundingClientRect();
      // From the end of the mark's last line when the aside is to the right,
      // or the start of its first when the columns are swapped.
      let r, x, edge, tx;
      if (c.left >= right - 1) {
        r = rects.reduce((a, b) => (b.right >= a.right ? b : a));
        [x, edge, tx] = [r.right, Math.max(column.right, r.right), c.left];
      } else if (c.right <= left + 1) {
        r = rects[0];
        [x, edge, tx] = [r.left, Math.min(column.left, r.left), c.right];
      } else {
        continue;
      }
      // Down into the gap under its line of text, along it to the column's
      // edge, and across the margin to the aside: never through the words.
      const block = mark.closest('p, li, h1, h2, h3, h4, h5, h6, td, th') ?? mark.parentElement;
      const height = (parseFloat(getComputedStyle(block).lineHeight) || r.height) * scale;
      const gap = Math.round(r.top + r.height / 2 + height / 2);
      const lane = gap + 2.5 * scale * (lanes.get(gap) ?? 0);
      lanes.set(gap, (lanes.get(gap) ?? 0) + 1);
      const y = mark.matches('.mk-underline, .mk-dotted, .mk-wavy') ? r.bottom - scale : r.top + r.height / 2;
      const [x1, y1] = at(x, y);
      const [xl, yl] = at(edge, lane);
      const [x2, y2] = at(tx, ty);
      const dir = Math.sign(x2 - x1) || 1;
      const turn = Math.min(Math.abs(yl - y1) + 4, Math.abs(xl - x1) / 2) * dir;
      const bend = (x2 - xl) / 2;
      const f = (n) => n.toFixed(1);
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('d', `M${f(x1)},${f(y1)} C${f(x1 + turn)},${f(y1)} ${f(x1)},${f(yl)} ${f(x1 + turn)},${f(yl)}`
        + ` L${f(xl)},${f(yl)} C${f(xl + bend)},${f(yl)} ${f(x2 - bend)},${f(y2)} ${f(x2)},${f(y2)}`);
      path.dataset.mark = id;
      const ink = getComputedStyle(cell).getPropertyValue('--mk').trim();
      if (ink) path.style.setProperty('--mk', ink);
      if (cell.classList.contains('mk-on')) path.classList.add('mk-on');
      paths.push(path);
    }
    svg.replaceChildren(...paths);
  }

  Preview.register({
    restore() {
      later();
      sizes.disconnect();
      for (const doc of document.querySelectorAll('.gm-doc')) sizes.observe(doc);
    },
  });
  const sizes = new ResizeObserver(later);
  // A step showing, or anything else restyled -- but not this script's own
  // lines, nor what hovering picks out.
  new MutationObserver((records) => {
    if (records.some((r) => !r.target.closest?.('.mk-lines, .mk, .gm-aside-cell[data-mark]'))) later();
  }).observe(document.body, { attributes: true, attributeFilter: ['class', 'style', 'hidden'], subtree: true });
  document.addEventListener('transitionend', (e) => { if (!e.target.closest?.('.mk-lines')) later(); });
  // What's picked can show its asides and marks, and hide another's, by the
  // stylesheet alone, as a tab does.
  document.addEventListener('change', later);
  window.addEventListener('preview:drawn', later);
  document.fonts?.ready.then(later);
  // Printing lays the page out again, at the paper's width, before a frame is drawn.
  window.addEventListener('beforeprint', draw);
  window.addEventListener('afterprint', draw);

  const pick = (id, on) => {
    for (const el of document.querySelectorAll(`[data-mark="${CSS.escape(id)}"]`)) el.classList.toggle('mk-on', on);
  };
  for (const [type, on] of [['mouseover', true], ['mouseout', false]]) {
    document.addEventListener(type, (e) => {
      const el = e.target.closest?.('.mk[data-mark], .gm-aside-cell[data-mark]');
      if (!el || el.contains(e.relatedTarget)) return;
      pick(el.dataset.mark, on);
    });
  }

  // What's been folded or opened by hand is kept over a render, as typing
  // makes one, by the aside's first line; written nowhere.
  const folds = new Map();
  const firstLine = (d) => d.querySelector(':scope > summary')?.textContent.trim();
  // Opened because it's a line and no more (measure) isn't opened by hand.
  const opening = new WeakSet();
  document.addEventListener('toggle', (e) => {
    if (!e.target.matches?.('details.gm-thread')) return;
    if (opening.has(e.target)) return void opening.delete(e.target);
    folds.set(firstLine(e.target), e.target.open);
  }, true);
  // An aside that's a line and no more, no replies under it, has nothing to
  // fold: it's shown open, with no chevron, and its line takes no click.
  // Whether it is depends on the margin's width, so it's measured each time,
  // though not while it's out of sight, in a folded section, where it has
  // no width: it's measured once it shows (the page grows, and is watched),
  // and folded then if it was folded before.
  // Otherwise a thread is taken as it is: a click that folds it can make the
  // page shorter, and so measure again, before the click's own `toggle` has
  // told `folds`, which would open it again.
  const measured = new WeakSet();
  function measure() {
    for (const d of document.querySelectorAll('details.gm-thread')) {
      if (d.checkVisibility && !d.checkVisibility()) continue;
      // Its words are out of sight while they're written again (gh-344).
      if (d.parentElement.matches('.gm-again')) continue;
      const summary = d.querySelector(':scope > summary');
      const wasOne = d.classList.contains('gm-one-line');
      let one = d.children.length === 1;
      if (one) {
        d.classList.add('gm-measuring');
        one = summary.scrollWidth <= summary.clientWidth + 1;
        d.classList.remove('gm-measuring');
      }
      d.classList.toggle('gm-one-line', one);
      // What `folds` says is put back where a thread first shows, after a
      // render or out of a folded section, and where it stops being a line
      // and no more, as measuring opened it.
      const kept = !measured.has(d) || (wasOne && !one);
      measured.add(d);
      const open = one || (kept ? folds.get(firstLine(d)) ?? d.open : d.open);
      if (open === d.open) continue;
      if (one) opening.add(d);
      d.open = open;
    }
  }
  document.addEventListener('click', (e) => {
    if (e.target.closest?.('details.gm-one-line > summary') && !e.target.closest('a, button')) e.preventDefault();
  });
  // ⌘⌥[ folds every aside to its first line, and ⌘⌥] opens every one, as
  // they do every heading (`preview:fold-all`); kept as folding by hand is,
  // so an aside stays folded when the section it's in is opened again.
  window.addEventListener('preview:fold-all', (e) => {
    const open = e.detail?.folded !== true;
    // Every one, a line and no more or not: one out of sight may not be.
    for (const d of document.querySelectorAll('details.gm-thread')) {
      folds.set(firstLine(d), open);
      if (!d.classList.contains('gm-one-line')) d.open = open;
    }
  });
  new ResizeObserver(() => measure()).observe(document.documentElement);

  Preview.register({
    restore() {
      for (const d of document.querySelectorAll('details.gm-thread')) {
        const open = folds.get(firstLine(d));
        if (open != null && open !== d.open) d.open = open;
      }
      measure();
    },
  });

  // A thread's check (gh-199) writes its aside's line, `[x]` or
  // `[ ]`, as a heading's Done does; the re-render that follows folds the
  // thread, or opens it. Where the page can't be worked, it's shut.
  document.addEventListener('click', (e) => {
    const button = e.target.closest?.('button.gm-resolve');
    if (!button) return;
    // In the aside's first line, which folds it: pressed, it doesn't.
    e.preventDefault();
    if (button.disabled || !Preview.workable) return;
    const line = Number(button.dataset.line);
    const was = button.getAttribute('aria-pressed') === 'true';
    const as = (on) => (on ? button.dataset.on : button.dataset.off);
    Preview.edit([{ from: line, to: line + 1, before: [as(was)], after: [as(!was)] }], { undo: true });
    button.setAttribute('aria-pressed', String(!was));
  });

  // The legend's filter (gh-21): its chips toggle which reviewers' and which
  // topics' asides show, any of the reviewers picked, and any of the topics,
  // both when both are; the others are dimmed, not taken away, so where they
  // are still shows. A thread shows when any voice in it does, and each
  // other voice in it is dimmed, the aside that opened it too. The writer's own asides aren't filtered. It's kept
  // in the address, `?by=%23&about=c`, not the file.
  const chosen = () => ({ by: [...(Preview.address.by ?? '')], about: [...(Preview.address.about ?? '')] });
  const voiced = (el) => Boolean(el.dataset.by || el.dataset.about);
  const shows = (el, { by, about }) => (!by.length || by.includes(el.dataset.by))
    && (!about.length || [...(el.dataset.about ?? '')].some((a) => about.includes(a)));

  function filter() {
    const f = chosen();
    const on = f.by.length + f.about.length > 0;
    for (const legend of document.querySelectorAll('.gm-legend[role="group"]')) {
      for (const b of legend.querySelectorAll('button[data-filter]')) b.setAttribute('aria-pressed', String(f[b.dataset.filter].includes(b.dataset.alias)));
      const clear = legend.querySelector('.gm-legend-clear');
      if (clear) clear.hidden = !on;
    }
    for (const cell of document.querySelectorAll('.gm-aside-cell')) {
      const replies = [...cell.querySelectorAll('.gm-reply')];
      const voices = [cell, ...replies].filter(voiced);
      const thread = !on || !voices.length || voices.some((v) => shows(v, f));
      cell.classList.toggle('gm-filtered-out', !thread);
      // In a thread that shows, each voice that doesn't is dimmed, the aside
      // that opened it as well as a reply: its first line and the rest of it.
      const opener = [...(cell.querySelector(':scope > .gm-thread')?.children ?? [])].filter((el) => !el.matches('.gm-replies'));
      for (const el of opener) el.classList.toggle('gm-filtered-out', on && thread && voiced(cell) && !shows(cell, f));
      for (const r of replies) r.classList.toggle('gm-filtered-out', on && thread && voiced(r) && !shows(r, f));
    }
    later();
  }
  Preview.register({ restore: filter });
  window.addEventListener('preview:address', filter);

  document.addEventListener('click', (e) => {
    const chip = e.target.closest?.('.gm-legend button[data-filter]');
    const clear = e.target.closest?.('.gm-legend .gm-legend-clear');
    if (!chip && !clear) return;
    const f = chosen();
    if (clear) f.by = f.about = [];
    else {
      const list = f[chip.dataset.filter];
      const at = list.indexOf(chip.dataset.alias);
      if (at < 0) list.push(chip.dataset.alias);
      else list.splice(at, 1);
    }
    Preview.setAddress({ ...Preview.address, by: f.by.join(''), about: f.about.join('') });
    if (clear) document.querySelector('.gm-legend button[data-filter]')?.focus();
  });

  // The composer (gh-320): an aside written from the page, in Work and
  // Edit, a page past its time too, as it's about the record and changes
  // nothing in it; not on a slide. Beside the line the pointer is level
  // with, the selection is in or the keyboard is on, a button opens it,
  // about that line, or about the words selected in it, with a way to mark
  // them; a thread's Reply opens it for a reply. What it makes is an aside
  // record, `{ line, alias, topics, words, nth, style, reply, text }`, as
  // `writeAside` takes it (write.js), and it gives that to the page's sink,
  // whatever keeps asides there: it knows nothing of files. Who's writing
  // is a name, and the reviewer the front matter declares by it writes it,
  // or, with none, the writer's own voice, `~`. The topics the page
  // declares can be picked, and the ways to mark words are the page's own
  // to say (`.gm-compose-key`, index.js).
  //
  // An aside or a reply already there in the voice that's writing opens in
  // the composer when it's pressed (gh-344), where the page can change one,
  // to be written again or deleted.
  //
  //   Asides.setUp({ sink, me, own })
  //     `sink(record)` keeps an aside, and may return a promise: one that's
  //     refused says why, in the composer, which stays open. `me` is who's
  //     writing, a name or a function giving one. With no sink, there's no
  //     composer. A page of its own sets its own (a review copy, #68).
  //     `own` changes one already there, `{ read, change, remove }`; without
  //     it, none opens. `read(line, raw)` gives the one of theirs that starts
  //     on `line`, or, once the page is drawn again, the one that still reads
  //     `raw`, as `readAside` does (write.js), or null; `change(record)` keeps
  //     `{ line, raw, topics, style, text }`, and `remove({ line, raw })` takes
  //     it out. Each may return a promise, refused as the sink's is.
  //
  //   Asides.intoFile(load)
  //     reader's own sink: the record written into the file as the app's
  //     editor holds it (`Preview.source`), by `writeAside` from what
  //     `load()` gives, and sent as one edit that inserts its lines, from
  //     the line it goes under, which it's checked against, as a tick is,
  //     with one undo. Set up for the page in the app.
  //
  //   Asides.inFile(load)
  //     reader's own `own`: each change one edit to the file, and one undo.
  const composing = { sink: null, own: null, me: () => '' };
  const lineNo = (el) => (el.dataset.line != null ? Number(el.dataset.line) : null);
  const SPEAKER_LINE = '.gm-speaker [data-line]';
  /** What the page says can go in an aside: `{ reviewers, topics, styles }`, or null. */
  function keyOf() {
    const el = document.querySelector('.gm-compose-key');
    try {
      return el ? JSON.parse(el.dataset.key) : null;
    } catch {
      return null;
    }
  }
  /** Whether an aside can be written here, now. */
  const can = () => Boolean(composing.sink) && !Preview.deck && Boolean(keyOf());
  /** The reviewer who's writing, as the page declares them, or null for the writer's own voice. */
  function voice(key) {
    const me = String(composing.me() ?? '').trim().toLowerCase();
    return (me && key.reviewers.find((r) => r.name.trim().toLowerCase() === me)) || null;
  }
  /** A line an aside can be about: a line of the text, not of code, nor anything in the margin. */
  const aboutable = (el) => el?.matches?.(SPEAKER_LINE) && !el.closest('pre, .gm-asides, .gm-masthead');
  const lineAt = (node) => {
    const el = (node?.nodeType === 1 ? node : node?.parentElement)?.closest?.('[data-line]');
    return aboutable(el) ? el : null;
  };
  /**
   * The line of `el` at `y`: `el` itself, or, for a block whose lines are
   * places of their own (gh-316), the one level with `y`, or the nearest
   * above it. Between two lines the pointer is over the block, which
   * starts at its first line, so the button would jump back up to it.
   */
  function lineIn(el, y) {
    if (!el || y == null) return el;
    let best = el;
    let top = -Infinity;
    for (const l of el.querySelectorAll('[data-line]')) {
      if (!aboutable(l)) continue;
      for (const r of l.getClientRects()) {
        // The lowest line starting at or above `y`; a later one on the same row, as it's inside.
        if (r.top <= y && r.top >= top) { top = r.top; best = l; }
      }
    }
    return best;
  }

  // The button beside a line, one on the page, in the margin of the line's
  // row so the keyboard comes to it after the row's own controls.
  let add = null;
  let target = null;   // { el, line, words, nth }
  function button() {
    if (add?.isConnected) return add;
    add = document.createElement('button');
    add.type = 'button';
    add.className = 'gm-compose-add';
    // Pressing it keeps the selection it's about.
    add.addEventListener('pointerdown', (e) => e.preventDefault());
    add.addEventListener('mousedown', (e) => e.preventDefault());
    add.addEventListener('click', () => { if (target) begin({ ...target, reply: false }); });
    // Up and down take it from line to line, as Tab stops only at some.
    add.addEventListener('keydown', (e) => {
      const by = { ArrowUp: -1, ArrowDown: 1 }[e.key];
      if (!by || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      e.preventDefault();
      step(by);
    });
    add.setAttribute('aria-describedby', 'gm-compose-moves');
    return add;
  }
  // How to move it, for a screen reader, beside it.
  const moves = Object.assign(document.createElement('span'), { id: 'gm-compose-moves', hidden: true, textContent: 'Up and down move it from line to line' });
  /** Takes the button to the line after its own, or before, of those that show, and says it. */
  function step(by) {
    const lines = new Map();
    // The innermost with each line: a paragraph's line, not the paragraph.
    for (const el of document.querySelectorAll(SPEAKER_LINE)) if (aboutable(el) && marginOf(el) && (el.checkVisibility?.({ visibilityProperty: true }) ?? true)) lines.set(lineNo(el), el);
    const from = target ? target.line : -1;
    const to = [...lines.keys()].sort((a, b) => (a - b) * by).find((n) => (n - from) * by > 0);
    if (to == null) return;
    const el = lines.get(to);
    aim(el);
    // Moved to another row, it's let go of the keyboard.
    add.focus({ preventScroll: true });
    for (const n of [el, add]) n.scrollIntoView?.({ block: 'nearest' });
    // What the line itself says, not those under it.
    const own = document.createRange();
    own.selectNodeContents(el);
    const under = [...el.querySelectorAll('[data-line]')].find((n) => aboutable(n) && lineNo(n) > to);
    if (under) own.setEndBefore(under);
    const said = document.createElement('div');
    said.append(own.cloneContents());
    Preview.say(Spoken.short(Spoken.spoken(said, Infinity)));
  }
  /** The row's margin cell, where what's beside a line goes. */
  const marginOf = (el) => el.closest('.gm-pair')?.children[1] ?? null;
  /**
   * Where an aside about `el`'s line goes in its margin, as `writeAside`
   * writes it: after the asides already about that line, before those
   * about the lines after it. `{ margin, before, after }`, the cells it goes
   * between, either null.
   */
  function slotOf(el) {
    const margin = marginOf(el);
    if (!margin) return null;
    const line = lineNo(el);
    // An aside's thread is its own line, so the asides about this line are
    // those before the next line of the row's text.
    const later = [...el.closest('.gm-pair').querySelectorAll(SPEAKER_LINE)].filter(aboutable).map(lineNo).filter((n) => n > line);
    const next = later.length ? Math.min(...later) : Infinity;
    const cells = [...margin.querySelectorAll(':scope > .gm-aside-cell[data-thread]')];
    const before = cells.find((c) => Number(c.dataset.thread) > next) ?? null;
    const after = cells.filter((c) => Number(c.dataset.thread) < next).at(-1) ?? null;
    return { margin, before, after };
  }
  /**
   * Sets `node` level with `el`'s line (its row at `y`, if it wraps), in
   * the page's own units, as a slide is scaled: `{ gutter, margin }`, where
   * the text's column ends and where the margin's starts, from the left of
   * what `node` is placed in, and whether the margin is beside the text, or
   * under it, on a narrow page.
   */
  function placeBy(node, el, y) {
    const parent = node.offsetParent ?? document.body;
    const box = parent.getBoundingClientRect();
    const scale = box.width / (parent.offsetWidth || box.width) || 1;
    const rects = [...el.getClientRects()];
    const r = (y != null && rects.find((x) => x.top <= y && y < x.bottom)) || rects[0] || el.getBoundingClientRect();
    const speaker = el.closest('.gm-speaker')?.getBoundingClientRect() ?? r;
    const margin = marginOf(el)?.getBoundingClientRect() ?? speaker;
    node.style.top = `${(r.top - box.top) / scale + parent.scrollTop}px`;
    const width = parent.clientWidth || box.width / scale;
    return {
      gutter: Math.max(0, Math.min((speaker.right - box.left) / scale + 4, width - 28)),
      margin: (margin.left - box.left) / scale,
      marginWidth: margin.width / scale,
      width,
      beside: margin.left >= speaker.right - 1,
    };
  }
  /**
   * Puts the button beside `el`'s line, about `words` in it when some are
   * chosen: the writing voice's own chip, hollow, at the margin's edge
   * where its aside's chip will sit, or, in the writer's own voice, which
   * has no chip, a hollow `+`.
   */
  function aim(el, { words = null, nth = null, y = null, on = true } = {}) {
    if (!can() || !el) return hide();
    const margin = marginOf(el);
    if (!margin) return hide();
    const b = button();
    if (b.parentElement !== margin) margin.prepend(b, moves);
    target = { el, line: lineNo(el), words, nth };
    b.hidden = false;
    b.classList.toggle('gm-on', on);
    const who = voice(keyOf());
    chipOf(b, who);
    b.textContent = who ? who.name : '';
    // Named with the name it shows, first, for someone who says what they see to press it.
    const does = words ? `rite an aside about “${words}”` : 'rite an aside about this line';
    b.setAttribute('aria-label', who ? `${who.name}: w${does}` : `W${does}`);
    b.title = b.getAttribute('aria-label');
    const at = placeBy(b, el, y);
    const left = who && at.beside ? at.margin : at.gutter;
    b.style.left = `${Math.max(0, Math.min(left, at.width - (b.offsetWidth || 24)))}px`;
    // In the margin, where the aside will be written: past the asides
    // already about the line, rather than over them.
    const after = who && at.beside ? slotOf(el)?.after : null;
    if (after) {
      const parent = b.offsetParent ?? document.body;
      const box = parent.getBoundingClientRect();
      const scale = box.width / (parent.offsetWidth || box.width) || 1;
      const bottom = (after.getBoundingClientRect().bottom - box.top) / scale + parent.scrollTop;
      if (bottom > parseFloat(b.style.top)) b.style.top = `${bottom + 2}px`;
    }
  }
  /**
   * Brings `node`, in `el`'s margin's flow, down level with `el`'s line, or
   * the row of it the button was put beside, when the margin is beside the
   * text: a row's margin starts at its first line, and a paragraph with
   * nothing beside it yet is one row, so the flow alone would put it level
   * with the paragraph's first line. Never up, past the asides before it.
   */
  function level(node, el) {
    node.style.marginTop = '';
    const margin = marginOf(el);
    const speaker = el.closest('.gm-speaker');
    if (!margin || !speaker) return;
    const m = margin.getBoundingClientRect();
    if (m.left < speaker.getBoundingClientRect().right - 1) return;
    const shown = add && !add.hidden && add.parentElement === margin && target?.el === el;
    const line = shown ? add.getBoundingClientRect() : el.getClientRects()[0] ?? el.getBoundingClientRect();
    const scale = m.width / (margin.offsetWidth || m.width) || 1;
    const by = (line.top - node.getBoundingClientRect().top) / scale;
    if (by > 1) node.style.marginTop = `${by + (parseFloat(getComputedStyle(node).marginTop) || 0)}px`;
  }
  /** Draws `node` in `who`'s colour, as their chip is, or in none. */
  function chipOf(node, who) {
    node.classList.toggle('gm-compose-as', Boolean(who));
    node.classList.toggle('gm-own', Boolean(who?.own));
    if (who?.color) node.style.setProperty('--by', who.color);
    else node.style.removeProperty('--by');
  }
  // Out of sight till the pointer's near, though the keyboard still finds it.
  function hide() {
    add?.classList.remove('gm-on');
  }
  // Whether an aside's being written, but for one whose line has gone, which
  // waits for the button to be pressed beside another.
  const busy = () => Boolean(form?.isConnected) && !opened.gone;
  // Not while it has the keyboard, or the composer is open: what it's about stays put.
  const steady = () => document.activeElement === add || busy();

  const near = (e) => {
    // The pointer moved is the hand that's writing: the button goes with it,
    // even from the keyboard, but not while the composer's open.
    if (busy() || !can() || e.target.closest?.('.gm-compose-add')) return;
    // Words selected: the button stays with them, past the line's neighbours on the
    // way to it, till the selection goes.
    if (target?.words && selected()) return;
    const pair = e.target.closest?.('.gm-pair');
    if (!pair || !pair.closest('.gm-doc')) return hide();
    // On the line, or level with it from the margin.
    let el = lineAt(e.target);
    if (!el) {
      const lines = [...pair.querySelectorAll(SPEAKER_LINE)].filter(aboutable);
      el = lines.filter((l) => [...l.getClientRects()].some((r) => r.top <= e.clientY && e.clientY < r.bottom)).at(-1) ?? null;
    }
    // A screen reader's press is on what it's on, not at a place in it.
    const y = e.type === 'click' && !e.detail ? null : e.clientY;
    el = lineIn(el, y);
    if (el && (el !== target?.el || !add?.classList.contains('gm-on'))) aim(el, { y });
  };
  document.addEventListener('pointermove', near);
  // A finger held still moves no pointer: a tap on the line brings it. The
  // click as well, as it may be all a screen reader's press sends.
  document.addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') near(e); });
  document.addEventListener('click', near);
  // The keyboard on a line's control brings the button to that line.
  document.addEventListener('focusin', (e) => {
    if (steady() || e.target === add) return;
    const el = lineAt(e.target);
    if (el) aim(el);
  });
  // Words selected in one line: the aside is about them.
  document.addEventListener('selectionchange', () => {
    if (busy() || !can()) return;
    const chosen = selected();
    if (chosen) aim(chosen.el, chosen);
    else if (target?.words) aim(target.el);
  });
  /** The words selected in one line, which of them they are there, and the line: or null. */
  function selected() {
    const sel = document.getSelection?.();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const range = sel.getRangeAt(0);
    const el = lineAt(range.startContainer);
    if (!el || lineAt(range.endContainer) !== el) return null;
    const words = sel.toString().trim();
    if (!words || /\n/.test(words)) return null;
    // Which of those words in the line: counted to where the selection starts.
    const before = document.createRange();
    before.setStart(el, 0);
    before.setEnd(range.startContainer, range.startOffset);
    const upTo = before.toString().length + (sel.toString().length - sel.toString().trimStart().length);
    const text = el.textContent;
    let nth = 0;
    for (let i = text.indexOf(words); i !== -1 && i <= upTo; i = text.indexOf(words, i + 1)) nth++;
    return { el, words, nth: Math.max(nth, 1) };
  }

  // The composer itself (gh-327): the aside written in place, in the
  // margin, as it'll read, its chip filled in at its head and the text
  // typed after it in the aside's own type; a reply the same, at the end of
  // its thread. `#` in the text lists the page's topics, by name, and for
  // words selected the ways to mark them, under it; one taken shows as a
  // chip at the head and leaves no `#` behind, and Esc leaves a plain `#`.
  // ⌘↵, Write, or leaving it writes it; Esc takes it away. It's in the
  // margin's flow, under the asides about lines before its own, so it
  // covers none of them.
  let form = null;
  let opened = null;   // what it's about, `{ line, words, nth, reply }`, and where it came from; for one already there, `own`, as read, and `part`, its element; and `source`, the text `line` is of, on `page`, `draft`, the same for as long as it's written, however often it's drawn, and `gone`, once its line is
  let made = 0;        // for the ids the `#` list's options go by
  let letGo = null;    // stops keeping it in sight of a keyboard on the screen
  // The keys that write it, as this system has them.
  const WRITES = /Mac|iP(?:hone|ad|od)/.test(navigator.platform) ? '⌘↵' : 'Ctrl+Enter';
  const MOMENT = 300;  // milliseconds the app may have the keyboard for, to write an edit
  const GIVEN = 50;    // and till it's said to give it back to what had it
  function open(about, kept = {}) {
    close({ focus: false });
    const key = keyOf();
    if (!key || !can()) return;
    const who = voice(key);
    composing.sink.ready?.();
    opened = { source: Preview.source, page: document.baseURI, draft: {}, ...about };
    const id = `gm-compose-${++made}`;
    // Not a <form>: the frame's sandbox submits none, so Write does it.
    form = document.createElement('div');
    form.className = about.reply ? 'gm-composer gm-compose-reply' : 'gm-composer gm-aside-cell';
    if (who) form.classList.add('gm-attributed');
    chipOf(form, who);
    form.classList.remove('gm-compose-as', 'gm-own');
    form.setAttribute('role', 'form');
    form.setAttribute('aria-label', about.reply ? 'Reply' : 'Aside');
    if (about.own) form.className = 'gm-composer gm-compose-again';
    const what = about.own ? `Edit ${about.reply ? 'reply' : 'aside'}${about.words ? ` about “${about.words}”` : ''}` : about.reply ? 'Reply' : about.words ? `About “${about.words}”` : 'Aside';
    // What it is and whose, said, as the chip and the place show it.
    const head = document.createElement('p');
    head.className = 'gm-compose-head vh';
    head.textContent = `${what}, ${who ? `as ${who.name}` : 'your own'}`;
    form.append(head);
    if (about.words) {
      const words = document.createElement('p');
      words.className = 'gm-compose-words';
      words.setAttribute('aria-hidden', 'true');
      words.textContent = `“${about.words}”`;
      form.append(words);
    }

    const row = document.createElement('div');
    row.className = 'gm-compose-row';
    const by = document.createElement('span');
    by.className = 'gm-by gm-compose-by';
    if (who) {
      const chip = document.createElement('span');
      chip.className = `gm-who${who.own ? ' gm-own' : ''}`;
      chip.textContent = who.name;
      by.append(chip);
    }
    row.append(by);
    const text = document.createElement('textarea');
    text.name = 'text';
    text.rows = 1;
    text.setAttribute('aria-label', head.textContent);
    text.setAttribute('aria-autocomplete', 'list');
    text.setAttribute('aria-controls', `${id}-list`);
    const topical = Boolean(key.topics.length || about.words);
    // The keys, said to a screen reader, not shown: `#`, shown, where it lists something.
    text.setAttribute('aria-describedby', topical ? `${id}-how ${id}-keys` : `${id}-keys`);
    text.value = kept.text ?? '';
    row.append(text);
    form.append(row);

    // The `#` list, and what it says it has, for a screen reader.
    const list = document.createElement('div');
    list.className = 'gm-compose-list';
    list.id = `${id}-list`;
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', about.words ? 'Topics and marks' : 'Topics');
    list.hidden = true;
    form.append(list);
    const status = document.createElement('p');
    status.className = 'vh';
    status.setAttribute('role', 'status');
    form.append(status);

    const said = document.createElement('p');
    said.className = 'gm-compose-error';
    said.setAttribute('role', 'alert');
    said.hidden = true;
    form.append(said);
    const actions = document.createElement('div');
    actions.className = 'gm-compose-actions';
    // Write, a paper airplane, its name said and shown on hover, so it needs
    // no translating.
    const write = Object.assign(document.createElement('button'), { type: 'button', className: 'gm-compose-write', title: `Write (${WRITES})` });
    write.setAttribute('aria-label', 'Write');
    write.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false"><path d="M21 3 10 14M21 3l-7 18-4-7-7-4z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    write.addEventListener('click', () => submit());
    actions.append(write);
    if (topical) {
      const how = document.createElement('span');
      how.className = 'gm-compose-how';
      how.id = `${id}-how`;
      how.textContent = '# for a topic';
      actions.append(how);
    }
    const keys = document.createElement('span');
    keys.id = `${id}-keys`;
    keys.hidden = true;
    keys.textContent = `${WRITES} writes; Esc ${about.own ? 'leaves it as it was' : 'takes it away'}`;
    actions.append(keys);
    // One already there can be taken out, a bin, at the other end from Write,
    // unless someone else has replied to it: the thread is theirs too.
    if (about.own?.alone) {
      const bin = Object.assign(document.createElement('button'), { type: 'button', className: 'gm-compose-delete', title: 'Delete' });
      bin.setAttribute('aria-label', 'Delete');
      bin.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      bin.addEventListener('click', () => takeOut());
      actions.append(bin);
    }
    form.append(actions);

    for (const t of kept.topics ?? []) {
      const topic = key.topics.find((x) => x.alias === t);
      if (topic) takeTopic(topic);
    }
    if (kept.style && about.words) takeMark(kept.style);
    if (about.gone) {
      said.textContent = GONE[about.gone];
      said.hidden = false;
    }

    // The choices `#` lists for the words after it, and which is picked.
    let choices = [];
    let active = -1;
    let dismissed = -1;   // where a `#` is that Esc left plain
    function options() {
      const taken = picked();
      const marks = about.words ? key.styles.map((s) => ({ mark: s, name: s, label: `Mark: ${s}` })) : [];
      return [...key.topics.filter((t) => !taken.includes(t.alias)).map((t) => ({ topic: t, name: t.name, label: t.name })), ...marks];
    }
    /** The `#` the caret is just after the word of, and that word: or null. */
    function hashAt() {
      if (text.selectionStart !== text.selectionEnd) return null;
      const before = text.value.slice(0, text.selectionStart);
      const m = before.match(/(?:^|\s)#([^\s#]*)$/);
      if (!m) return null;
      return { at: before.length - m[1].length - 1, q: m[1].toLowerCase() };
    }
    function update() {
      const hash = hashAt();
      if (!hash || hash.at === dismissed) {
        if (!hash) dismissed = -1;
        return shut();
      }
      const words = (s) => s.toLowerCase().split(/[\s-]+/);
      choices = options().filter((o) => !hash.q || words(o.name).some((w) => w.startsWith(hash.q)) || (o.mark && 'mark'.startsWith(hash.q)));
      if (!choices.length) return shut();
      active = Math.min(Math.max(active, 0), choices.length - 1);
      list.replaceChildren(...choices.map((o, i) => {
        const opt = document.createElement('div');
        opt.id = `${id}-opt-${i}`;
        opt.className = o.mark ? 'gm-compose-option gm-compose-option-mark' : 'gm-compose-option';
        opt.setAttribute('role', 'option');
        opt.setAttribute('aria-selected', String(i === active));
        opt.textContent = o.label;
        opt.addEventListener('mousedown', (e) => e.preventDefault());
        opt.addEventListener('click', () => take(i));
        return opt;
      }));
      if (list.hidden) status.textContent = `${choices.length} to choose from: up and down, then Enter`;
      list.hidden = false;
      text.setAttribute('aria-activedescendant', `${id}-opt-${active}`);
    }
    function shut() {
      list.hidden = true;
      list.replaceChildren();
      choices = [];
      active = -1;
      text.removeAttribute('aria-activedescendant');
    }
    function move(by) {
      active = (active + by + choices.length) % choices.length;
      update();
    }
    /** The choice taken: its chip at the head, and its `#` and word out of the text. */
    function take(i) {
      const o = choices[i];
      const hash = hashAt();
      if (!o || !hash) return shut();
      const v = text.value;
      let from = hash.at;
      const to = text.selectionStart;
      // One space kept where the `#` and its word were between two.
      if (from > 0 && /\s/.test(v[from - 1]) && to < v.length && /\s/.test(v[to])) from--;
      text.value = v.slice(0, from) + v.slice(to);
      text.setSelectionRange(from, from);
      if (o.topic) takeTopic(o.topic);
      else takeMark(o.mark);
      status.textContent = o.topic ? `About ${o.name}` : `Marked ${o.name}`;
      shut();
      fit();
    }
    /** The topic's chip at the head, which, pressed, takes it off. */
    function takeTopic(t) {
      if (picked().includes(t.alias)) return;
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `gm-topic${t.own ? ' gm-own' : ''}`;
      if (t.color) chip.style.setProperty('--topic', t.color);
      chip.dataset.alias = t.alias;
      chip.textContent = t.name;
      chip.setAttribute('aria-label', `About ${t.name}: take it off`);
      chip.addEventListener('click', () => { chip.remove(); text.focus({ preventScroll: true }); });
      const mark = by.querySelector('.gm-compose-mark');
      by.insertBefore(chip, mark);
    }
    /** The words' mark, one, as a chip after the topics. */
    function takeMark(style) {
      by.querySelector('.gm-compose-mark')?.remove();
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'gm-compose-mark';
      chip.dataset.style = style;
      chip.textContent = style;
      chip.setAttribute('aria-label', `Marked ${style}: take it off`);
      chip.addEventListener('click', () => { chip.remove(); text.focus({ preventScroll: true }); });
      by.append(chip);
    }
    /** As tall as what's written. */
    function fit() {
      text.style.height = 'auto';
      if (text.scrollHeight) text.style.height = `${text.scrollHeight}px`;
    }

    text.addEventListener('input', () => {
      if (dismissed >= 0 && hashAt()?.at !== dismissed) dismissed = -1;
      update();
      fit();
      sight.keep();
    });
    text.addEventListener('click', update);
    form.addEventListener('keydown', (e) => {
      // Its own keys, not the app's: Esc closes the list, or the composer,
      // rather than leaving Work.
      const own = () => { e.preventDefault(); e.stopPropagation(); };
      if (!list.hidden) {
        if (e.key === 'ArrowDown') return void (own(), move(1));
        if (e.key === 'ArrowUp') return void (own(), move(-1));
        if ((e.key === 'Enter' && !e.metaKey && !e.ctrlKey) || e.key === 'Tab') return void (own(), take(active));
        if (e.key === 'Escape') {
          own();
          dismissed = hashAt()?.at ?? -1;
          return void shut();
        }
      }
      if (e.key === 'Escape') {
        own();
        close();
      } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
        own();
        submit();
      } else if (e.key === 'Backspace' && e.target === text && text.selectionStart === 0 && text.selectionEnd === 0) {
        // Back past the start takes off the last chip taken.
        const last = [...by.querySelectorAll('button')].at(-1);
        if (last) {
          own();
          last.remove();
        }
      }
    });
    // Pressing its chips and its list keeps the keyboard in the text, as
    // Safari wouldn't give it to a button pressed.
    form.addEventListener('mousedown', (e) => {
      if (e.target !== text) e.preventDefault();
    });
    // Leaving it writes it, or, with nothing written, takes it away; but
    // not leaving the frame, for the source say, nor a render's taking it.
    const mine = form;
    // Nor while what it's left for is being pressed: closing it would move
    // that from under the press (Preview.rested).
    const leave = () => {
      if (form !== mine || !mine.isConnected || mine.contains(document.activeElement)) return;
      if (document.hasFocus && !document.hasFocus()) return;
      // With nowhere to be written, it stays, to be put beside another line.
      if (opened.gone && text.value.trim()) return;
      if (text.value.trim()) submit({ focus: false });
      else close({ focus: false });
    };
    form.addEventListener('focusout', () => {
      // The app takes the keyboard for a moment to write an edit into the
      // source, the aside before this one say, and gives it back (editing.js):
      // whether it's been left shows once the keyboard is back where it was.
      let away = 0;
      const gone = () => { away = performance.now(); };
      const back = () => {
        if (away && performance.now() - away < MOMENT) setTimeout(() => Preview.rested(leave), GIVEN);
        window.removeEventListener('blur', gone);
      };
      window.addEventListener('blur', gone, { once: true });
      window.addEventListener('focus', back, { once: true });
      setTimeout(() => Preview.rested(() => {
        if (away) return;
        window.removeEventListener('blur', gone);
        window.removeEventListener('focus', back);
        leave();
      }));
    });

    if (about.own) {
      // In the place of what it says now, its replies left as they are.
      if (about.reply) {
        about.part.before(form);
        about.part.hidden = true;
      } else {
        about.part.querySelector(':scope > .gm-thread').before(form);
        about.part.classList.add('gm-again');
      }
    } else if (about.reply) {
      const reply = about.cell.querySelector('.gm-reply-add');
      if (reply) reply.hidden = true;
      about.cell.insertBefore(form, reply);
    } else {
      const slot = slotOf(about.el);
      if (!slot) return void (form = null);
      // In the margin's flow, where it'll be written: after the asides
      // about its line and those before, before those about later lines.
      slot.margin.insertBefore(form, slot.before);
      level(form, about.el);
    }
    // The button beside the line is put away while one's written: for an
    // aside, it's filled in, as the chip at its head; for a reply, it'd
    // sit over the reply.
    add?.classList.remove('gm-on');
    fit();
    text.focus({ preventScroll: true });
    text.setSelectionRange(text.value.length, text.value.length);
    form.scrollIntoView?.({ block: 'nearest' });
    const sight = inSight(form, text);
    letGo = sight.stop;
    later();
  }

  /**
   * Keeps the composer in sight of a touch screen's keyboard, which comes up
   * after it's opened. Some browsers make the window shorter for it, and some
   * leave it as it is, the page covered; either way less of the page shows,
   * and nothing scrolls to what took the keyboard with `preventScroll`. It's
   * scrolled to once that's less by a keyboard, and still, and as it's typed
   * in; not as more shows again, nor as the page is scrolled by hand.
   */
  const KEYBOARD = 150;   // pixels: any keyboard takes more, and a browser's own bars, which come and go, less
  const STILL = 100;      // milliseconds without a change
  const touch = () => window.matchMedia('(any-pointer: coarse)').matches;
  function inSight(box, text) {
    if (!touch()) return { keep() {}, stop() {} };
    const root = document.documentElement;
    let now = null;
    let tall = Infinity;  // what showed, when last scrolled for, or more since
    let timer = 0;
    const settled = () => {
      timer = 0;
      tall = now.tall;
    };
    const stop = Preview.showing((s) => {
      now = s;
      if (!timer && tall - s.tall < KEYBOARD) {
        tall = Math.max(tall, s.tall);
        return;
      }
      clearTimeout(timer);
      timer = setTimeout(() => {
        settled();
        keep();
      }, STILL);
    });
    // Scrolled by hand before then, it's left where that takes it.
    const byHand = () => {
      if (!timer) return;
      clearTimeout(timer);
      settled();
    };
    for (const type of ['touchmove', 'wheel']) window.addEventListener(type, byHand, { passive: true });

    function keep() {
      if (!now) return;
      const GAP = 8;
      const top = now.top + GAP;
      const bottom = now.bottom - GAP;
      const all = box.getBoundingClientRect();
      const part = { top: all.top, bottom: Math.max(all.bottom, box.querySelector('.gm-compose-list').getBoundingClientRect().bottom) };
      // Too tall for what's left: from the caret's line, as far as there's room for.
      if (part.bottom - part.top > bottom - top) {
        part.top = caretLine(text);
        part.bottom = Math.min(part.bottom, part.top + bottom - top);
      }
      if (part.bottom <= now.bottom && part.top >= now.top) return;
      const by = part.bottom > bottom ? part.bottom - bottom : part.top - top;
      // Near the page's end there may be too little under it to scroll by.
      const short = by - (root.scrollHeight - root.clientHeight - window.scrollY);
      if (short > 0) root.style.paddingBottom = `${Math.ceil((parseFloat(root.style.paddingBottom) || 0) + short)}px`;
      window.scrollBy(0, by);
    }
    return {
      keep,
      stop() {
        stop();
        clearTimeout(timer);
        for (const type of ['touchmove', 'wheel']) window.removeEventListener(type, byHand);
        root.style.paddingBottom = '';
      },
    };
  }
  /** The top of the line the caret is on: as far down as a twin with only the text up to it is tall, less a line. */
  function caretLine(text) {
    const twin = text.cloneNode();
    twin.value = text.value.slice(0, text.selectionEnd);
    Object.assign(twin.style, { position: 'absolute', visibility: 'hidden', width: `${text.offsetWidth}px`, height: '0' });
    text.after(twin);
    const down = twin.scrollHeight;
    twin.remove();
    return text.getBoundingClientRect().top + Math.max(0, down - (parseFloat(getComputedStyle(text).lineHeight) || 24));
  }

  /** The aliases of the topics taken. */
  const picked = () => [...(form?.querySelectorAll('.gm-compose-by .gm-topic[data-alias]') ?? [])].map((b) => b.dataset.alias);

  /** The record the composer says, as `writeAside` takes it. */
  function record() {
    const key = keyOf();
    const who = voice(key);
    const topics = picked();
    const style = form.querySelector('.gm-compose-mark')?.dataset.style || undefined;
    const text = form.querySelector('textarea').value.trimEnd();
    if (opened.own) return { line: opened.line, raw: opened.own.raw, topics, ...(style && { style }), text };
    const r = { line: opened.line, alias: who?.alias ?? '', topics, reply: Boolean(opened.reply), text };
    // A reviewer's aside is a thread to resolve; the writer's own is a note.
    if (r.alias && !r.reply) r.box = true;
    if (opened.words && !opened.reply) {
      r.words = opened.words;
      if (opened.nth > 1) r.nth = opened.nth;
      if (style) r.style = style;
    }
    return r;
  }

  /** What's in the composer, to open it again with. */
  const inIt = () => ({ about: { ...opened, el: null, cell: null, part: null }, text: form.querySelector('textarea').value, topics: picked(), style: form.querySelector('.gm-compose-mark')?.dataset.style });

  // What's being written: pressed twice, or pressed and left, it's written once.
  let writing = null;
  function submit(opts) {
    if (!form) return undefined;
    const { draft } = opened;
    if (writing?.draft === draft) return writing.done;
    const mine = { draft, done: null };
    writing = mine;
    mine.done = write(opts).finally(() => { if (writing === mine) writing = null; });
    return mine.done;
  }
  // Written, as the edits that did, in case the app won't take them.
  const wrote = [];
  async function write({ focus = true } = {}) {
    const said = form.querySelector('.gm-compose-error');
    const r = record();
    if (!r.text.trim()) {
      said.textContent = 'Write something first.';
      said.hidden = false;
      return;
    }
    if (opened.gone) {
      said.textContent = GONE[opened.gone];
      said.hidden = false;
      return;
    }
    // One already there that says what it did is left as it is.
    const { own } = opened;
    if (own && r.text === own.text && r.style === own.style && r.topics.join() === own.topics.join()) return void close({ focus });
    const { draft } = opened;
    const kept = inIt();
    try {
      const edits = await (own ? composing.own.change(r) : composing.sink(r));
      if (Array.isArray(edits)) wrote.push({ edits: JSON.stringify(edits), kept });
      if (wrote.length > 10) wrote.shift();
    } catch (err) {
      if (opened?.draft !== draft) return;
      // Its own, or, drawn again meanwhile, the one it's in now.
      const error = form.querySelector('.gm-compose-error');
      error.textContent = err?.message || String(err);
      error.hidden = false;
      return;
    }
    if (opened?.draft === draft) close({ focus });
  }

  /**
   * Opens the composer about something else. What's in it is written first,
   * as leaving it does, and it stays open if that's refused; but what has
   * lost its line goes along, to the line it's now put beside.
   */
  async function begin(about) {
    if (!written()) return open(about);
    if (opened.gone) {
      const { text, topics, style } = inIt();
      return open(about, { text, topics, style });
    }
    const source = Preview.source;
    await submit({ focus: false });
    if (form) return void form.querySelector('textarea').focus();
    const { where } = Preview.source === source ? { where: about } : placed({ ...about, source });
    if (where) open(where);
  }
  /** Whether anything's been written in the composer. */
  const written = () => Boolean(form?.querySelector('textarea').value.trim());

  /** Takes the aside that's open out, and gives the keyboard to what's left there. */
  async function takeOut() {
    const { line, own, part, cell, reply, draft } = opened;
    try {
      await composing.own.remove({ line, raw: own.raw });
    } catch (err) {
      if (opened?.draft !== draft) return;
      const said = form.querySelector('.gm-compose-error');
      said.textContent = err?.message || String(err);
      said.hidden = false;
      return;
    }
    Preview.say?.(reply ? 'Reply deleted' : 'Aside deleted');
    if (opened?.draft !== draft) return;
    close({ focus: false });
    if (reply) return void cell.querySelector('.gm-reply-add')?.focus({ preventScroll: true });
    // The button beside the line it was about, where another can be written.
    const above = [...(part.closest('.gm-pair')?.querySelectorAll(SPEAKER_LINE) ?? [])].filter((n) => aboutable(n) && lineNo(n) < line);
    const at = Math.max(...above.map(lineNo));
    aim(above.filter((n) => lineNo(n) === at).at(-1), { on: false });
    if (add?.isConnected) add.focus({ preventScroll: true });
  }

  function close({ focus = true } = {}) {
    if (!form) return;
    const from = opened;
    letGo?.();
    letGo = null;
    form.remove();
    form = null;
    opened = null;
    if (from?.own) {
      from.part.hidden = false;
      from.part.classList.remove('gm-again');
    }
    const reply = from?.reply && !from.own ? from.cell.querySelector('.gm-reply-add') : null;
    if (reply) reply.hidden = false;
    later();
    if (waiting.length) setTimeout(resume);
    if (!focus) return;
    // The keyboard goes back to what opened it.
    const back = from?.own ? pencilOf(from.part) : from?.reply ? reply : add;
    if (back?.isConnected) back.focus({ preventScroll: true });
  }

  // A thread's Reply, at its end, once there's a composer.
  function replies() {
    for (const cell of document.querySelectorAll('.gm-aside-cell[data-thread]')) {
      const has = cell.querySelector('.gm-reply-add');
      if (!can()) {
        has?.remove();
        continue;
      }
      if (has) continue;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'gm-reply-add';
      // Its mark drawn, ↩, and its name said, not written, so the thread reads
      // and copies as it did.
      b.setAttribute('aria-label', 'Reply');
      b.title = 'Reply';
      // After the thread, not in it, so it's not taken for more to fold.
      cell.append(b);
    }
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('button.gm-reply-add');
    if (!b || !can()) return;
    e.preventDefault();
    const cell = b.closest('.gm-aside-cell');
    begin({ line: Number(cell.dataset.thread), reply: true, cell });
  });

  /** The aside or the reply `node` is in, or null. */
  const partOf = (node) => node.closest?.('.gm-reply') ?? (node.closest?.('.gm-replies') ? null : node.closest?.('.gm-aside-cell[data-thread]')) ?? null;
  /** Whether `part` is in the voice that's writing, whose own it is. */
  function isOwn(part) {
    const who = voice(keyOf());
    if (who) return part.dataset.by === who.alias;
    // An alias that isn't declared may be someone's.
    return !part.dataset.by && ![...part.querySelectorAll('.gm-unknown')].some((n) => partOf(n) === part);
  }
  /** Opens `part`, one of the writing voice's own, in the composer, in its place. */
  async function again(part) {
    const source = Preview.source;
    let line = Number(part.dataset.reply ?? part.dataset.thread);
    // What's being written elsewhere is written first, as leaving it does.
    if (written()) {
      await submit({ focus: false });
      if (form) return void form.querySelector('textarea').focus();
      if (!part.isConnected) line = Preview.lineNow(line, source);
      if (line == null) return;
    }
    let own;
    try {
      own = composing.own.read(line);
      if (own?.then) own = await own;
    } catch {
      return;
    }
    const now = part.isConnected ? part : own && partAt(own);
    if (own && now) openOwn(own, now);
  }
  /** Where on the page `own`, as it was read, is. */
  const partAt = (own) => document.querySelector(own.reply ? `.gm-reply[data-reply="${own.line}"]` : `.gm-aside-cell[data-thread="${own.line}"]`);
  function openOwn(own, part, kept = own, draft = {}) {
    open({ draft, line: own.line, words: own.words, nth: own.nth, reply: own.reply, own, part, cell: part.closest('.gm-aside-cell') }, kept);
  }
  // Pressed, by its words, one of their own opens. What takes a press of its
  // own in it keeps it, as does its chevron, which folds it; and words
  // selected in it are only that.
  const PRESSED = 'a, button, input, select, textarea, label, audio, video, iframe, [tabindex], [role="button"], [data-text], .gm-composer';
  document.addEventListener('click', (e) => {
    if (!composing.own || !can() || e.button || e.target.closest?.(PRESSED)) return;
    const part = partOf(e.target);
    if (!part || !isOwn(part)) return;
    const summary = e.target.closest('summary');
    if (summary && !summary.parentElement.matches('.gm-thread')) return;
    // Folded from the keyboard, or by its chevron, left of its words.
    if (summary && (!e.detail || (!summary.closest('.gm-one-line') && e.clientX < summary.getBoundingClientRect().left))) return;
    const sel = document.getSelection?.();
    if (sel && !sel.isCollapsed && part.contains(sel.anchorNode)) return;
    e.preventDefault();
    again(part);
  });
  /** The pencil on `part`, an aside or a reply: an aside's is its own, not one of its replies'. */
  const pencilOf = (part) => part.querySelector(part.matches('.gm-reply') ? '.gm-own-edit' : ':scope > .gm-own-edit');
  /**
   * Where a reply's last words are: its last paragraph, or the last item of
   * a list it ends with. After code or a table at its end, a pencil would
   * take a line of its own, so it goes with the paragraph before.
   */
  function lastWords(reply) {
    let at = reply;
    while (at.lastElementChild?.matches('p, ul, ol, li, blockquote')) at = at.lastElementChild;
    return at.matches('p, li') ? at : [...reply.querySelectorAll('p')].at(-1) ?? reply;
  }
  // Each has a pencil that opens it, which says whose it is, too: an
  // aside's beside its thread's Reply, where there are no words, and a
  // reply's, which has no Reply of its own, after its last word.
  function edits() {
    for (const part of document.querySelectorAll('.gm-aside-cell[data-thread], .gm-reply[data-reply]')) {
      const has = pencilOf(part);
      const own = Boolean(composing.own) && can() && isOwn(part);
      part.classList.toggle('gm-is-own', own);
      if (!own) {
        has?.remove();
        continue;
      }
      if (has) continue;
      const reply = part.matches('.gm-reply');
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'gm-own-edit';
      b.title = reply ? 'Edit your reply' : 'Edit your aside';
      b.setAttribute('aria-label', b.title);
      b.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false"><path d="M4 20l1-5L16 4l4 4L9 19z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      b.addEventListener('click', () => again(part));
      if (reply) lastWords(part).append(b);
      else part.insertBefore(b, part.querySelector(':scope > .gm-reply-add'));
    }
  }

  function setUp() {
    replies();
    edits();
    if (!can()) {
      close({ focus: false });
      add?.remove();
      return;
    }
    // Somewhere for the keyboard to find it: beside the line it was beside
    // before the page was drawn again, as after an aside's written, or
    // from the start, the first line.
    if (!add?.isConnected) {
      const lines = [...document.querySelectorAll(SPEAKER_LINE)].filter(aboutable);
      const line = target && Preview.lineNow(target.line);
      const was = line != null && lines.filter((n) => lineNo(n) === line).at(-1);
      aim(was || lines[0], { on: false });
    }
  }

  // What's being written is kept over a render, and opened again with the
  // line or the thread it's about, wherever a change has moved it to. If
  // that's gone, the words stay, near where it was, saying so, and go beside
  // the line the button's next pressed at. What another page is about, a
  // file or a workbook's page turned away from, waits for that page.
  const GONE = {
    line: 'The line this is about is gone. Your words are kept here: press the button beside another line to put them there, or Esc to let them go.',
    thread: 'The thread this answers is gone. Your words are kept here: press the button beside a line to put them there, or Esc to let them go.',
    aside: 'This aside has changed, or is gone, since you opened it. Your words are kept here: press the button beside a line to put them there, or Esc to let them go.',
  };
  const waiting = [];

  /**
   * Where what `about` is about is on the page now: `{ where }`, as `open`
   * takes it, or, with it gone, `{ gone }`, which it was; or neither, when
   * it's on another page.
   */
  function placed(about) {
    const line = Preview.lineNow(about.line, about.source);
    const now = { ...about, line, source: Preview.source };
    if (about.own) {
      // If it still says what it did. Read before, so at once.
      const own = line == null ? null : composing.own?.read(line, about.own.raw);
      const part = own?.line === line && partAt(own);
      if (part) return { where: { ...now, own, part, cell: part.closest('.gm-aside-cell') } };
    } else if (about.reply) {
      const cell = line == null ? null : document.querySelector(`.gm-aside-cell[data-thread="${line}"]`);
      if (cell) return { where: { ...now, cell } };
    } else {
      // The innermost with that line: a paragraph's line, not the paragraph.
      const el = lineEl(line);
      if (el) return { where: { ...now, el } };
    }
    const shown = [...document.querySelectorAll(SPEAKER_LINE)].map(lineNo);
    if (line != null && (line < Math.min(...shown) || line > Math.max(...shown))) return {};
    return { gone: about.own ? 'aside' : about.reply ? 'thread' : 'line' };
  }
  const lineEl = (line) => (line == null ? null : [...document.querySelectorAll(SPEAKER_LINE)].filter((n) => aboutable(n) && lineNo(n) === line).at(-1) ?? null);

  /** The composer open again with what was `kept` of it, or that left to wait: whether it's open. */
  function reopen(kept) {
    // One whose line went is looked for where it was last, as an undo brings it back.
    const was = kept.about.was ?? kept.about;
    // A file renamed is another page with the same text.
    const here = was.page === document.baseURI || was.source === Preview.source;
    const { where, gone } = form || !can() || !here ? {} : placed(was);
    if (where) {
      open({ ...where, page: document.baseURI }, kept);
      return true;
    }
    // Near where it was: beside the line above it that's still there.
    let el = null;
    if (gone) {
      for (let l = was.line; l >= 0 && l > was.line - 50 && !el; l--) el = lineEl(Preview.lineNow(l, was.source));
      el ??= [...document.querySelectorAll(SPEAKER_LINE)].find(aboutable);
    }
    if (el) open({ gone, was, el, line: lineNo(el), draft: was.draft }, kept);
    else waiting.push(kept);
    return Boolean(el);
  }
  /** What's waited for this page, opened, once there's room for it. */
  function resume() {
    for (const kept of waiting.splice(0)) {
      if (form) waiting.push(kept);
      else reopen(kept);
    }
  }

  Preview.register({
    keep: () => ({ composer: form && (written() || opened.page === document.baseURI) ? inIt() : null, button: Boolean(add) && document.activeElement === add }),
    restore(root, { composer, button }) {
      letGo?.();
      letGo = null;
      form = null;
      setUp();
      if (composer) reopen(composer);
      resume();
      if (button && !form && add?.isConnected) add.focus({ preventScroll: true });
    },
  });
  // The app wouldn't take it, as the file had changed under it, and it can't
  // be made again: it's opened again with what it said.
  window.addEventListener('preview:refused', (e) => {
    const all = e.detail.edits.map((x) => JSON.stringify([x]));
    const i = wrote.findIndex((w) => all.includes(w.edits));
    if (i < 0) return;
    waiting.push(wrote.splice(i, 1)[0].kept);
    resume();
  });

  /** reader's own sink: the record written into the file, as one edit. */
  function intoFile(load) {
    const sink = async (r) => {
      const from = Preview.source;
      const { writeAside } = await load();
      const src = Preview.source;
      if (typeof src !== 'string') throw new Error('There’s no file here to write it into');
      // The first time, the page may have been drawn again as it loaded.
      const line = Preview.lineNow(r.line, from);
      if (line == null) throw new Error('Its line has gone since');
      const was = src.split(/\r?\n/);
      // Where it went in: the one stretch of lines it added, under the line before.
      // A second aside from the same voice, straight under its first, goes
      // on as that one's next line, as typing it would (gh-320).
      const { src: now, line: at, lines: n } = writeAside(src, { ...r, line, join: true });
      if (at < 1) throw new Error('An aside goes under a line');
      const added = now.split(/\r?\n/).slice(at, at + n);
      const edits = [{ from: at - 1, to: at, before: [was[at - 1]], after: [was[at - 1], ...added] }];
      Preview.edit(edits, { undo: true, worked: false });
      return edits;
    };
    // The writer, at hand by the time there's something to write, so that what's
    // opened as an aside is left opens at once, and is typed in from its first letter.
    sink.ready = () => load().catch(() => {});
    return sink;
  }

  /** reader's own `own`: an aside in the file, written again or taken out, as one edit. */
  function inFile(load) {
    let writer = null;
    // Loaded once, and at hand from then on.
    const using = (f) => (writer ? f(writer) : load().then((m) => f(writer = m)));
    const alias = () => voice(keyOf())?.alias ?? '';
    const make = (r, f) => using((w) => {
      const src = Preview.source;
      const at = typeof src === 'string' && w.readAside(src, { line: r.line, alias: alias(), raw: r.raw });
      if (!at) throw new Error('It’s changed in the file since you opened it: press Esc, and open it again');
      const was = src.split(/\r?\n/);
      const now = f(w, src, at.line).split(/\r?\n/);
      let from = 0;
      while (from < was.length && from < now.length && was[from] === now[from]) from++;
      let end = 0;
      while (end < was.length - from && end < now.length - from && was.at(-1 - end) === now.at(-1 - end)) end++;
      if (from === was.length && was.length === now.length) return null;
      const edits = [{ from, to: was.length - end, before: was.slice(from, was.length - end), after: now.slice(from, now.length - end) }];
      Preview.edit(edits, { undo: true, worked: false });
      return edits;
    });
    return {
      read: (line, raw) => (typeof Preview.source === 'string' ? using((w) => w.readAside(Preview.source, { line, alias: alias(), raw })) : null),
      change: async (r) => make(r, (w, src, line) => w.changeAside(src, { ...r, line, alias: alias() }).src),
      remove: async (r) => make(r, (w, src, line) => w.removeAside(src, { line, alias: alias() }).src),
    };
  }

  window.Asides = {
    setUp({ sink = null, me = '', own = null } = {}) {
      composing.sink = typeof sink === 'function' ? sink : null;
      composing.own = composing.sink && own ? own : null;
      composing.me = typeof me === 'function' ? me : () => me;
      setUp();
    },
    intoFile,
    inFile,
  };
  // In the app, an aside goes into the file, in the voice of whoever's
  // writing there. The writer is loaded as a lazy script is, from the
  // frame's own location (CONTRIBUTING.md).
  if (!Preview.alone) {
    const load = () => import(new URL('/features/asides/write.js', location.href).href);
    window.Asides.setUp({
      sink: intoFile(load),
      own: inFile(load),
      me: () => Preview.writer,
    });
  }
  window.addEventListener('preview:workable', setUp);
})();
