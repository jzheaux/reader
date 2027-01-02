import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { render, makeRenderer } from '../../src/render.js';
import { slides } from '../../src/slides.js';
import { FEATURES } from '../index.js';
import { withEdits } from '../../static/edits.js';
import { readAsides } from './write.js';
import { preview, settle } from '../../test/dom.js';

// The composer (gh-320): an aside written from the page, beside its line.
const DOC = `---
reviewer #: Josh
topic c: Coherence
---

Every ticked item can use up an ingredient.
It says which ingredient, and how much.

Two.
~# What about two?
`;
const LINES = DOC.split('\n');
const at = (start) => LINES.findIndex((l) => l.startsWith(start));

/**
 * The preview frame showing `markdown` as the app draws it, with its lines,
 * its source and who's writing; its asides kept by reader's own sink,
 * which loads the writer here as the frame would from its own origin.
 */
function page(markdown = DOC, { writer = 'Josh', working = true, sink, features, platform = 'MacIntel' } = {}) {
  const before = (window) => Object.defineProperty(window.navigator, 'platform', { value: platform, configurable: true });
  const p = preview(features ? { features, before } : { before });
  const { Asides } = p.window;
  if (Asides) Asides.setUp({ sink: sink ?? Asides.intoFile(() => import('./write.js')), own: sink ? null : Asides.inFile(() => import('./write.js')), me: () => p.window.Preview.writer });
  const show = (md = markdown, m = {}) => p.show((features ? makeRenderer(features) : render)(md, { lines: true }).body, { source: md, writer, working, ...m });
  show();
  const $ = (sel) => p.document.querySelector(sel);
  const $$ = (sel) => [...p.document.querySelectorAll(sel)];
  const click = (node) => node.dispatchEvent(new p.window.MouseEvent('click', { bubbles: true, cancelable: true }));
  const line = (n) => $$(`.gm-speaker [data-line="${n}"]`).at(-1);
  /** The pointer level with line `n`, then the button beside it pressed. */
  const beside = (n) => {
    line(n).dispatchEvent(new p.window.PointerEvent('pointermove', { bubbles: true, clientY: 0 }));
    click($('.gm-compose-add'));
    return $('div.gm-composer');
  };
  /** `text` written in the open composer, and Write pressed. */
  const write = async (text) => {
    const form = $('div.gm-composer');
    form.querySelector('textarea').value = text;
    form.querySelector('button.gm-compose-write').click();
    // The writer loaded, then the edit sent at the end of its turn.
    for (let i = 0; i < 5; i++) await settle();
  };
  /** `text` typed into the open composer, the caret after it, as typing leaves it. */
  const type = (text) => {
    const t = $('div.gm-composer textarea');
    t.value = text;
    t.setSelectionRange(text.length, text.length);
    t.dispatchEvent(new p.window.Event('input', { bubbles: true }));
    return t;
  };
  /** A key pressed in the open composer's text: whether the page let it be. */
  const key = (k, opts = {}) => $('div.gm-composer textarea').dispatchEvent(new p.window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...opts }));
  const options = () => $$('.gm-compose-list [role="option"]').map((o) => o.textContent);
  const edits = () => p.posted.splice(0).filter((m) => m.type === 'edit');
  return { ...p, show, $, $$, click, line, beside, write, type, key, options, edits };
}

/** The file with what the page sent made, and its asides as the parser reads them. */
function written(src, sent) {
  assert.equal(sent.length, 1, 'one edit');
  const [edit] = sent;
  assert.equal(edit.undo, true, 'one undo takes it back');
  assert.equal(edit.worked, false, 'written, not the page worked: a closed page still takes it');
  assert.equal(edit.edits.length, 1);
  const [e] = edit.edits;
  assert.equal(e.to, e.from + 1, 'checked against the line it goes under');
  assert.deepEqual(e.after.slice(0, 1), e.before, 'which it keeps, the aside inserted under it');
  const out = withEdits(src, edit.edits);
  return { out, asides: readAsides(out), added: e.after.slice(1) };
}

for (const working of [true, false]) {
  const mode = working ? 'Work' : 'Edit';

  test(`in ${mode}, an aside written beside a line goes into the file under it, in the voice of the reviewer who's writing, as one edit and one undo`, async () => {
    const p = page(DOC, { working });
    const n = at('It says which');
    const form = p.beside(n);
    assert.ok(form, 'the composer opens');
    assert.match(form.querySelector('.gm-compose-head').textContent, /as Josh/);
    await p.write('Which one?\n\nAnd **how** much?');
    const { added, asides } = written(DOC, p.edits());
    assert.deepEqual(added, ['~# [ ] Which one?', '~#', '~# And **how** much?']);
    const mine = asides.find((a) => a.anchor - 1 === n);
    assert.equal(mine.by.who.name, 'Josh');
    assert.equal(mine.text, 'Which one?\n\nAnd **how** much?');
    assert.equal(p.$('div.gm-composer'), null, 'and closes');
  });

  test(`in ${mode}, an aside about words selected in the line marks them, in the style picked, about a topic picked`, async () => {
    const p = page(DOC, { working });
    const n = at('It says which');
    // "ingredient" selected in the line, the only one there.
    const span = p.line(n);
    const textNode = span.firstChild;
    const from = textNode.textContent.indexOf('ingredient');
    const range = p.document.createRange();
    range.setStart(textNode, from);
    range.setEnd(textNode, from + 'ingredient'.length);
    p.document.getSelection().removeAllRanges();
    p.document.getSelection().addRange(range);
    p.document.dispatchEvent(new p.window.Event('selectionchange'));
    const add = p.$('.gm-compose-add');
    assert.equal(add.getAttribute('aria-label'), 'Josh: write an aside about “ingredient”');
    // On its way to the button, the pointer crosses another line, as the next sentence on the
    // same row is: the button stays with the words.
    p.line(at('Two.')).dispatchEvent(new p.window.PointerEvent('pointermove', { bubbles: true, clientY: 0 }));
    assert.equal(add.getAttribute('aria-label'), 'Josh: write an aside about “ingredient”');
    p.click(add);
    // The topic and the mark, each from the `#` list, by name.
    p.type('Named #coh');
    assert.deepEqual(p.options(), ['Coherence']);
    p.key('Enter');
    p.type(`${p.$('div.gm-composer textarea').value}#circ`);
    assert.deepEqual(p.options(), ['Mark: circle']);
    p.key('Enter');
    assert.deepEqual(p.$$('.gm-compose-by button').map((b) => b.textContent), ['Coherence', 'circle']);
    await p.write(`${p.$('div.gm-composer textarea').value.trim()} twice.`);
    const { added, asides } = written(DOC, p.edits());
    assert.deepEqual(added, ['~#c[ingredient]{circle} [ ] Named twice.']);
    const mine = asides.find((a) => a.anchor - 1 === n);
    assert.deepEqual(mine.by.topics.map((t) => t.name), ['Coherence']);
    assert.deepEqual({ ...mine.select }, { text: 'ingredient', nth: 1, style: 'circle' });
  });

  test(`in ${mode}, a thread's Reply writes a reply in it`, async () => {
    const p = page(DOC, { working });
    const cell = p.$('.gm-aside-cell[data-thread]');
    assert.equal(cell.dataset.thread, String(at('~# What about two?')));
    p.click(cell.querySelector('button.gm-reply-add'));
    const form = p.$('div.gm-composer');
    assert.equal(form.getAttribute('aria-label'), 'Reply');
    await p.write('Two is fine.');
    const { out, asides } = written(DOC, p.edits());
    assert.match(out, /~# What about two\?\n~~# Two is fine\.\n/);
    const thread = asides.find((a) => a.text === 'What about two?');
    assert.deepEqual(thread.replies.map((r) => [r.text, r.by.who.name]), [['Two is fine.', 'Josh']]);
  });
}

test("the writer's own voice, `~`, when no reviewer the page declares has their name, or there's no name", async () => {
  for (const writer of ['Maria', '']) {
    const p = page(DOC, { writer });
    assert.match(p.beside(at('Two.')).querySelector('.gm-compose-head').textContent, /your own/);
    await p.write('Mine.');
    const { added } = written(DOC, p.edits());
    assert.deepEqual(added, ['~ Mine.'], writer);
  }
});

test('the composer gives its record to whatever the page was set up with, and says why one is refused, staying open', async () => {
  const kept = [];
  const p = page(DOC, { sink: (r) => { kept.push(r); if (kept.length === 1) throw new Error('Not now'); } });
  p.beside(at('Two.'));
  await p.write('Kept elsewhere.');
  assert.equal(p.$('.gm-compose-error').textContent, 'Not now');
  assert.equal(p.$('.gm-compose-error').hidden, false);
  assert.ok(p.$('div.gm-composer'), 'still open, what was written still in it');
  await p.write('Kept elsewhere.');
  assert.equal(p.$('div.gm-composer'), null);
  assert.deepEqual(JSON.parse(JSON.stringify(kept[1])), { line: at('Two.'), alias: '#', topics: [], reply: false, box: true, text: 'Kept elsewhere.' });
  assert.equal(p.edits().length, 0, "nothing's written to the file by any sink but reader's own");
});

test('in reader, an aside that would carry on the one above it, in the same voice, is written as its next line', async () => {
  const p = page(DOC);
  p.beside(at('Two.'));
  await p.write('Another.');
  assert.equal(p.$('div.gm-composer'), null, 'written, and closed');
  const sent = p.edits();
  assert.deepEqual(sent[0]?.edits[0]?.before, ['~# What about two?'], 'under the aside it goes on');
  const { asides, added } = written(DOC, sent);
  assert.deepEqual(added, ['~# Another.'], 'no box of its own: the one above has it');
  assert.equal(asides.length, 1);
  assert.equal(asides[0].text, 'What about two?\nAnother.');
});

test('Esc closes the composer, giving the keyboard back to the button, and not the app', () => {
  const p = page();
  p.beside(at('Two.'));
  p.posted.length = 0;
  p.$('div.gm-composer textarea').dispatchEvent(new p.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  assert.equal(p.$('div.gm-composer'), null);
  assert.equal(p.document.activeElement, p.$('.gm-compose-add'));
  assert.equal(p.posted.filter((m) => m.type === 'key').length, 0, 'Work is not left');
});

test('what\'s being written is kept over a render, and opened again', () => {
  const p = page();
  p.beside(at('Two.')).querySelector('textarea').value = 'Half wr';
  p.show();
  assert.equal(p.$('div.gm-composer textarea').value, 'Half wr');
});

// Written in place (gh-327): the aside as it'll read, in the margin.

test("the button beside a line is the writing reviewer's own chip, hollow, and in the writer's own voice a hollow +", () => {
  const p = page();
  p.line(at('Two.')).dispatchEvent(new p.window.PointerEvent('pointermove', { bubbles: true, clientY: 0 }));
  const add = p.$('.gm-compose-add');
  assert.equal(add.textContent, 'Josh');
  assert.ok(add.classList.contains('gm-compose-as'));
  assert.equal(add.style.getPropertyValue('--by'), 'var(--gm-key-1)', "in Josh's colour");
  assert.equal(add.getAttribute('aria-label'), 'Josh: write an aside about this line', 'named with what it shows');
  const own = page(DOC, { writer: 'Maria' });
  own.line(at('Two.')).dispatchEvent(new own.window.PointerEvent('pointermove', { bubbles: true, clientY: 0 }));
  assert.equal(own.$('.gm-compose-add').textContent, '');
  assert.equal(own.$('.gm-compose-add').getAttribute('aria-label'), 'Write an aside about this line');
  assert.ok(!own.$('.gm-compose-add').classList.contains('gm-compose-as'));
});

test("pressed, the aside is written in place: in the margin's flow, as an aside's cell, its chip filled in and the keyboard after it", () => {
  const p = page();
  const form = p.beside(at('It says which'));
  const margin = p.line(at('It says which')).closest('.gm-pair').children[1];
  assert.equal(form.parentElement, margin, 'in the margin of its line');
  assert.ok(form.classList.contains('gm-aside-cell') && form.classList.contains('gm-attributed'));
  assert.equal(form.style.position, '', 'in the flow, not over the margin');
  assert.equal(form.querySelector('.gm-compose-by .gm-who').textContent, 'Josh');
  assert.equal(p.document.activeElement, form.querySelector('textarea'));
  assert.equal(form.querySelector('.gm-compose-topics, select'), null, 'no toggles and no picker');
  // Where it'll be written: after the asides already about its line, as
  // `writeAside` puts it under them, and before those about later lines.
  const p2 = page();
  const f2 = p2.beside(at('Two.'));
  const cells = [...f2.parentElement.children].filter((c) => c.matches('.gm-aside-cell'));
  assert.ok(cells.indexOf(f2) > cells.findIndex((c) => c.dataset.thread), "after the aside already about Two.");
  const p3 = page(DOC.replace('It says which ingredient, and how much.\n', 'It says which ingredient, and how much.\n~# How much?\n'));
  const f3 = p3.beside(at('Every ticked'));
  const c3 = [...f3.parentElement.children].filter((c) => c.matches('.gm-aside-cell'));
  assert.ok(c3.indexOf(f3) < c3.findIndex((c) => c.dataset.thread), 'before the aside about the line after');
});

test("the hollow chip sits where its aside will be written, past the asides already about the line, not over them", () => {
  const p = page();
  const line = p.line(at('Two.'));
  const cell = p.$('.gm-aside-cell[data-thread]');
  const rect = (top, bottom) => () => ({ top, bottom, left: 0, right: 100, width: 100, height: bottom - top, x: 0, y: top });
  line.getClientRects = () => [rect(100, 120)()];
  line.getBoundingClientRect = rect(100, 120);
  cell.getBoundingClientRect = rect(100, 150);
  line.dispatchEvent(new p.window.PointerEvent('pointermove', { bubbles: true, clientY: 110 }));
  const add = p.$('.gm-compose-add');
  assert.ok(add.classList.contains('gm-compose-as'));
  assert.ok(parseFloat(add.style.top) >= 150, `below Josh's aside about Two., not at ${add.style.top}`);
  // A line with nothing beside it yet: level with it.
  const first = p.line(at('Every ticked'));
  first.getClientRects = () => [rect(40, 60)()];
  first.dispatchEvent(new p.window.PointerEvent('pointermove', { bubbles: true, clientY: 50 }));
  assert.equal(parseFloat(add.style.top), 40);
});

test("between two lines of a paragraph, the button stays with the line above, not back at the paragraph's first", () => {
  const p = page(DOC, { writer: 'Someone' });
  const rect = (top, bottom) => () => ({ top, bottom, left: 0, right: 100, width: 100, height: bottom - top, x: 0, y: top });
  const first = p.line(at('Every ticked'));
  const second = p.line(at('It says which'));
  const para = second.closest('p');
  assert.ok(para !== second && para.contains(first), 'each line of the paragraph is a span in it');
  first.getClientRects = () => [rect(40, 56)()];
  second.getClientRects = () => [rect(64, 80)()];
  para.getClientRects = () => [rect(38, 82)()];
  para.getBoundingClientRect = rect(38, 82);
  const add = () => p.$('.gm-compose-add');
  // Over the paragraph's own box: level with the second line, then between the two.
  para.dispatchEvent(new p.window.PointerEvent('pointermove', { bubbles: true, clientY: 70 }));
  assert.equal(parseFloat(add().style.top), 64, 'beside the second line');
  para.dispatchEvent(new p.window.PointerEvent('pointermove', { bubbles: true, clientY: 60 }));
  assert.equal(parseFloat(add().style.top), 40, 'between them: beside the first, the line above');
  para.dispatchEvent(new p.window.PointerEvent('pointermove', { bubbles: true, clientY: 81 }));
  assert.equal(parseFloat(add().style.top), 64, 'under the last: still beside it');
});

test("the composer opens level with the button that opened it, not at the top of its line's row", () => {
  // A paragraph with nothing beside it is one row, whose margin starts at its first line.
  const p = page();
  const rect = (top) => () => ({ top, bottom: top + 20, left: 0, right: 100, width: 100, height: 20, x: 0, y: top });
  const line = p.line(at('It says which'));
  line.getClientRects = () => [rect(140)()];
  line.dispatchEvent(new p.window.PointerEvent('pointermove', { bubbles: true, clientY: 150 }));
  const add = p.$('.gm-compose-add');
  add.getBoundingClientRect = rect(140);
  p.click(add);
  const form = p.$('div.gm-composer');
  assert.equal(form.style.marginTop, '140px');
  // Opened again over a render, with no button beside it: level with its line.
  p.document.querySelector('.gm-compose-add').getBoundingClientRect = rect(0);
  p.show();
  assert.equal(p.$('div.gm-composer').style.marginTop, '');
  p.key('Escape');
});

test('once an aside is written and the page drawn again, the keyboard is back on the button beside its line, and the pointer still moves it', async () => {
  const p = page();
  p.beside(at('It says which'));
  await p.write('Which?');
  // The app draws the page again with the aside in it, the keyboard where it was.
  p.show();
  const add = p.$('.gm-compose-add');
  assert.ok(p.document.activeElement === add, `the keyboard on the button, not ${p.document.activeElement?.className}`);
  assert.ok(add.closest('.gm-pair') === p.line(at('It says which')).closest('.gm-pair'), 'beside the line written about, not the first');
  p.line(at('Two.')).dispatchEvent(new p.window.PointerEvent('pointermove', { bubbles: true, clientY: 0 }));
  p.click(p.$('.gm-compose-add'));
  assert.ok(p.$('div.gm-composer')?.parentElement === p.line(at('Two.')).closest('.gm-pair').children[1], 'opened beside Two.');
});

test('`#` lists the page\'s topics by name under the text; the arrows choose, Enter takes one as a chip, and no `#` is left', async () => {
  const doc = DOC.replace('topic c: Coherence\n', 'topic c: Coherence\ntopic v: Voice\n');
  const p = page(doc);
  p.beside(at('Two.') + 1);
  const t = p.type('Too #');
  assert.deepEqual(p.options(), ['Coherence', 'Voice'], 'every topic, for a `#` alone');
  assert.equal(p.$('.gm-compose-list').hidden, false);
  assert.equal(t.getAttribute('aria-controls'), p.$('.gm-compose-list').id);
  assert.equal(t.getAttribute('aria-activedescendant'), p.$$('.gm-compose-list [role="option"]')[0].id);
  assert.equal(p.key('ArrowDown'), false, 'the arrows are the list\'s');
  assert.equal(p.$('.gm-compose-list [aria-selected="true"]').textContent, 'Voice');
  assert.equal(p.key('Enter'), false, 'Enter takes it, writing no new line');
  assert.equal(t.value, 'Too ');
  assert.equal(p.$('.gm-compose-list').hidden, true);
  assert.deepEqual(p.$$('.gm-compose-by .gm-topic').map((b) => b.textContent), ['Voice']);
  // A topic taken isn't listed again; a word narrows the list; a click takes one.
  p.type('Too #c');
  assert.deepEqual(p.options(), ['Coherence']);
  p.click(p.$('.gm-compose-list [role="option"]'));
  p.type('Too many.');
  await p.write('Too many.');
  const { added } = written(doc, p.edits());
  assert.deepEqual(added, ['~#vc [ ] Too many.']);
});

test('Esc in the `#` list leaves a plain `#`, and the composer open; a `#` no topic starts lists nothing', () => {
  const p = page();
  p.beside(at('Two.'));
  p.type('Point #');
  assert.equal(p.key('Escape'), false);
  assert.ok(p.$('div.gm-composer'), 'still open');
  assert.equal(p.$('.gm-compose-list').hidden, true);
  const t = p.type('Point #2');
  assert.equal(p.$('.gm-compose-list').hidden, true, 'no topic is "2"');
  assert.equal(t.value, 'Point #2');
  // Esc again, with no list, takes the composer away.
  p.key('Escape');
  assert.equal(p.$('div.gm-composer'), null);
});

test('marks are in the `#` list only for words selected, one at a time, and Backspace at the start takes off the last chip', () => {
  const p = page();
  p.beside(at('Two.'));
  p.type('#');
  assert.deepEqual(p.options(), ['Coherence'], 'no marks for a whole line');
  p.key('Enter');
  assert.equal(p.$$('.gm-compose-by .gm-topic').length, 1);
  const t = p.$('div.gm-composer textarea');
  t.setSelectionRange(0, 0);
  assert.equal(p.key('Backspace'), false);
  assert.equal(p.$$('.gm-compose-by .gm-topic').length, 0);
});

// Leaving is heard a moment after, once the keyboard has gone where it's going.
const left = async () => {
  await new Promise((resolve) => setTimeout(resolve, 20));
  for (let i = 0; i < 6; i++) await settle();
};

test('leaving it writes it, and with nothing written takes it away', async () => {
  const p = page();
  p.beside(at('Two.') - 2);
  p.type('Left behind.');
  p.$('div.gm-composer textarea').blur();
  await left();
  const { added } = written(DOC, p.edits());
  assert.deepEqual(added, ['~# [ ] Left behind.']);
  const q = page();
  q.beside(at('Two.') - 2);
  q.$('div.gm-composer textarea').blur();
  await left();
  assert.ok(!q.$('div.gm-composer'), 'taken away');
  assert.equal(q.edits().length, 0);
});

test("while a reply is written, the button beside the line is put away", () => {
  const p = page();
  p.line(at('Two.')).dispatchEvent(new p.window.PointerEvent('pointermove', { bubbles: true, clientY: 0 }));
  assert.ok(p.$('.gm-compose-add').classList.contains('gm-on'));
  p.click(p.$('.gm-aside-cell[data-thread] .gm-reply-add'));
  assert.ok(p.$('div.gm-composer'), 'the reply is open');
  assert.ok(!p.$('.gm-compose-add').classList.contains('gm-on'), 'the chip for a new aside is out of sight');
});

test("a thread's Reply is written in place at the thread's end, the Reply out of sight till it's done", () => {
  const p = page();
  const cell = p.$('.gm-aside-cell[data-thread]');
  const reply = cell.querySelector('button.gm-reply-add');
  assert.equal(reply.getAttribute('aria-label'), 'Reply');
  assert.equal(reply.title, 'Reply', 'its name shown on hover too');
  p.click(reply);
  const form = p.$('div.gm-composer');
  assert.equal(form.parentElement, cell, 'in its thread');
  assert.equal(form.nextElementSibling, reply);
  assert.equal(reply.hidden, true);
  assert.equal(form.querySelector('.gm-compose-by .gm-who').textContent, 'Josh');
  p.key('Escape');
  assert.equal(reply.hidden, false);
  assert.equal(p.document.activeElement, reply);
});

test('topics taken are kept over a render too', () => {
  const p = page();
  p.beside(at('Two.') - 2);
  p.type('#');
  p.key('Enter');
  p.type('Half');
  p.show();
  assert.deepEqual(p.$$('.gm-compose-by .gm-topic').map((b) => b.textContent), ['Coherence']);
  assert.equal(p.$('div.gm-composer textarea').value, 'Half');
});

test('a page past its time still takes an aside', async () => {
  const closed = DOC.replace('---\n\n', 'open-until: 2020-01-01\n---\n\n');
  const p = page(closed);
  assert.equal(p.window.Preview.closed, true);
  p.beside(at('Every ticked') + 1);
  await p.write('Looking back.');
  assert.equal(p.$('.gm-compose-error')?.textContent ?? '', '');
  const { added } = written(closed, p.edits());
  assert.deepEqual(added, ['~# [ ] Looking back.']);
});

test('on a slide there is no composer', () => {
  const p = preview();
  p.window.Asides.setUp({ sink: () => {}, me: 'Josh' });
  p.show(slides(`${DOC}\n---\n\n# Next\n`).slides[0].body, { deck: true });
  assert.equal(p.document.querySelector('.gm-compose-add'), null);
  assert.equal(p.document.querySelector('.gm-reply-add'), null);
});

test('without a sink, there is no composer', () => {
  const p = page();
  p.window.Asides.setUp({ sink: null });
  p.show(render(DOC, { lines: true }).body, { source: DOC });
  assert.equal(p.$('.gm-compose-add'), null);
  assert.equal(p.$('.gm-reply-add'), null);
});

test('with asides turned off (#191), there is no composer', () => {
  const without = FEATURES.filter((f) => f.name !== 'asides');
  const p = page(DOC, { features: without });
  assert.equal(p.window.Asides, undefined);
  assert.equal(p.$('.gm-compose-add'), null);
  assert.equal(p.$('.gm-compose-key'), null);
  assert.equal(p.$('.gm-reply-add'), null);
});

test('everything the composer has to press takes 24 pixels square or more, drawn in the page\'s own ink and the system\'s colours', () => {
  const css = fs.readFileSync(new URL('./asides.css', import.meta.url), 'utf8');
  const from = css.slice(css.indexOf('the composer (gh-320'));
  const rule = (sel) => from.slice(from.indexOf(`${sel} {`), from.indexOf('}', from.indexOf(`${sel} {`)));
  assert.match(rule('.gm-compose-add'), /width: 24px;[\s\S]*height: 24px;/);
  // A reviewer's is drawn as small as their chip, and takes a press 24 pixels high past it.
  assert.match(rule('.gm-compose-add.gm-compose-as::before'), /height: max\(100%, 24px\);/);
  assert.match(from, /\.gm-compose-write,\n\.gm-reply-add \{[^}]*min-height: 24px;[^}]*min-width: 24px;/);
  assert.match(rule('.gm-compose-by button'), /min-height: 24px; min-width: 24px;/);
  assert.match(rule('.gm-compose-option'), /min-height: 24px;/);
  // Reply, ↩ at the thread's right end, with no border (gh-320's point 18).
  assert.match(from, /\.gm-reply-add::after \{ content: "\\21A9" \/ ""; \}/);
  assert.match(from, /\n\.gm-reply-add \{\n {2}display: block;\n {2}width: 24px;\n {2}height: 24px;\n {2}margin: [^;]* auto;\n {2}padding: 0;\n {2}border: 0;/);
  // Every colour is one of the page's (its marks --gm-control-ink, 3:1 on
  // --gm-paper, test/contrast.test.js), a key's, as its chip is drawn in
  // (--chip, the reviewer's, and --add-ink, the plus's, are named for them),
  // or one of the system's, forced.
  const colours = [...from.matchAll(/(?:^|[\s;{])(?:color|background|border-color|border|outline): ([^;]+);/g)].map((m) => m[1]);
  assert.ok(colours.length > 10);
  for (const c of colours) assert.match(c, /var\(--(?:by|chip|add-ink|gm-own|gm-aside-rule|gm-(?:control-ink|ink|ink-soft|paper|accent))\)|^(?:0|none|inherit|ButtonText|ButtonFace|Canvas|CanvasText|Highlight|HighlightText)$/, c);
  assert.match(from, /@media \(forced-colors: active\)/);
});

test('Write is a paper airplane, named for a screen reader, and the keys are said to it, not shown; `#` shown only where it lists something', () => {
  const p = page();
  const form = p.beside(at('Two.'));
  const write = form.querySelector('button.gm-compose-write');
  assert.equal(write.getAttribute('aria-label'), 'Write');
  assert.equal(write.title, 'Write (⌘↵)');
  assert.ok(write.querySelector('svg[aria-hidden="true"]'), 'its mark drawn');
  assert.equal(write.textContent.trim(), '', 'no word to translate');
  const shown = [...form.querySelectorAll('.gm-compose-actions > :not([hidden])')].map((n) => n.textContent).join(' ');
  assert.doesNotMatch(shown, /⌘↵|Esc/, 'no keys shown');
  assert.equal(form.querySelector('.gm-compose-how').textContent, '# for a topic', 'the page has topics');
  const said = form.querySelector('textarea').getAttribute('aria-describedby').split(' ').map((id) => p.document.getElementById(id).textContent).join(' ');
  assert.match(said, /⌘↵ writes; Esc takes it away/);
  // A page with no topics, and no words chosen: nothing shown.
  const q = page(DOC.replace('topic c: Coherence\n', ''));
  const plain = q.beside(at('Two.') - 1);
  assert.equal(plain.querySelector('.gm-compose-how'), null);
  assert.match(q.document.getElementById(plain.querySelector('textarea').getAttribute('aria-describedby')).textContent, /⌘↵ writes/);
  // Off a Mac, the keys are the ones there are.
  const other = page(DOC, { platform: 'Win32' }).beside(at('Two.'));
  assert.equal(other.querySelector('button.gm-compose-write').title, 'Write (Ctrl+Enter)');
  assert.match(other.textContent, /Ctrl\+Enter writes/);
  assert.doesNotMatch(other.textContent, /⌘/);
});

test('an aside whose line goes as it\'s written keeps its words, unwritten, till the button is pressed beside another', async () => {
  const p = page();
  p.beside(at('Two.'));
  p.type('Why two?');
  const now = DOC.replace('Two.\n~# What about two?\n', '');
  p.show(now);
  assert.equal(p.$('.gm-composer textarea').value, 'Why two?');
  assert.match(p.$('.gm-compose-error').textContent, /The line this is about is gone/);
  p.$('button.gm-compose-write').click();
  for (let i = 0; i < 5; i++) await settle();
  assert.deepEqual(p.edits(), [], 'nowhere to write it');
  p.beside(now.split('\n').findIndex((l) => l.startsWith('It says which')));
  assert.equal(p.$('.gm-composer textarea').value, 'Why two?');
  p.$('button.gm-compose-write').click();
  for (let i = 0; i < 5; i++) await settle();
  assert.match(written(now, p.edits()).out, /how much\.\n~# \[ \] Why two\?/);
});

// One already there (gh-344): pressed, it opens in the composer.
const THREADS = `---
reviewer #: Josh
reviewer m: Maria
topic c: Coherence
---

One line.
~#c[line]{circle} [ ] \\# Which **line**?
~~m This one.
~~# Thanks.
~m [ ] Hers.
~~# Mine under hers.

Two lines.
~# [ ] Alone.
~~# And again.
~ The writer's.
`;
const on = (start) => THREADS.split('\n').findIndex((l) => l.startsWith(start));

/** The page showing THREADS, with ways to press an aside in it and see what's sent. */
function threads(opts) {
  const p = page(THREADS, opts);
  const part = (start) => p.$(`[data-thread="${on(start)}"], [data-reply="${on(start)}"]`);
  const press = async (start, sel = 'p, summary', init = {}) => {
    const el = part(start).matches('.gm-reply') ? part(start).querySelector('p') : part(start).querySelector(sel);
    el.dispatchEvent(new p.window.MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, ...init }));
    for (let i = 0; i < 5; i++) await settle();
    return p.$('div.gm-composer');
  };
  /** The file, with the one edit sent made in it. */
  const file = () => {
    const sent = p.edits();
    assert.equal(sent.length, 1, 'one edit');
    assert.deepEqual([sent[0].undo, sent[0].worked, sent[0].edits.length], [true, false, 1], 'and one undo');
    return withEdits(THREADS, sent[0].edits);
  };
  return { ...p, part, press, file };
}

for (const working of [true, false]) {
  const mode = working ? 'Work' : 'Edit';

  test(`in ${mode}, an aside of your own, pressed, opens in its place with its topic, its mark and its text, and is written again as one edit`, async () => {
    const p = threads({ working });
    const form = await p.press('~#c');
    assert.ok(form, 'it opens');
    assert.ok(p.part('~#c').contains(form) && p.part('~#c').classList.contains('gm-again'), 'where it was');
    assert.equal(form.querySelector('textarea').value, '# Which **line**?', 'as it was typed');
    assert.deepEqual([...form.querySelectorAll('.gm-compose-by > *')].map((n) => n.textContent), ['Josh', 'Coherence', 'circle']);
    assert.match(form.querySelector('.gm-compose-head').textContent, /Edit aside about “line”, as Josh/);
    assert.equal(form.querySelector('.gm-compose-delete'), null, 'Maria replied, so it can\'t be deleted');
    await p.write('# Which word?');
    assert.equal(p.file(), THREADS.replace('Which **line**?', 'Which word?'));
    assert.equal(p.$('div.gm-composer'), null, 'and closes');
  });

  test(`in ${mode}, a reply of your own opens and is written again, or deleted, in anyone's thread`, async () => {
    const p = threads({ working });
    assert.ok(await p.press('~~# Mine under'));
    assert.equal(p.part('~~# Mine under').hidden, true, 'the composer in its place');
    await p.write('Mine, again.');
    assert.equal(p.file(), THREADS.replace('Mine under hers.', 'Mine, again.'));
    await p.press('~~# Thanks');
    p.click(p.$('.gm-compose-delete'));
    for (let i = 0; i < 5; i++) await settle();
    assert.equal(p.file(), THREADS.replace('~~# Thanks.\n', ''));
  });

  test(`in ${mode}, an aside only you have replied to is deleted with your replies`, async () => {
    const p = threads({ working });
    await p.press('~# [ ] Alone');
    p.click(p.$('.gm-compose-delete'));
    for (let i = 0; i < 5; i++) await settle();
    assert.equal(p.file(), THREADS.replace('~# [ ] Alone.\n~~# And again.\n', ''));
    assert.equal(p.$('div.gm-composer'), null);
    assert.ok(p.document.activeElement === p.$('.gm-compose-add'), 'the keyboard is on the button beside its line');
  });

  test(`in ${mode}, one that isn't yours doesn't open`, async () => {
    const p = threads({ working });
    for (const start of ['~m [ ] Hers', '~~m This', '~ The writer']) assert.equal(await p.press(start), null, start);
    assert.equal(p.part('~m [ ] Hers').querySelector(':scope > .gm-own-edit'), null, 'nor from the keyboard');
    const writer = threads({ working, writer: 'Someone' });
    assert.equal(await writer.press('~# [ ] Alone'), null, 'nor a reviewer\'s, in the writer\'s own voice');
    assert.ok(await writer.press('~ The writer'), 'whose own is `~`');
  });
}

test('Esc, or leaving it as it was, writes nothing, and it\'s shown as it was', async () => {
  const p = threads();
  await p.press('~# [ ] Alone');
  p.type('Something else.');
  p.key('Escape');
  assert.equal(p.$('div.gm-composer'), null);
  assert.ok(!p.part('~# [ ] Alone').classList.contains('gm-again'));
  assert.ok(p.document.activeElement === p.part('~# [ ] Alone').querySelector(':scope > .gm-own-edit'), 'the keyboard on its own button');
  await p.press('~# [ ] Alone');
  p.$('div.gm-composer textarea').blur();
  await left();
  assert.equal(p.$('div.gm-composer'), null);
  await p.press('~~# Thanks');
  p.type('   ');
  p.$('div.gm-composer textarea').blur();
  await left();
  assert.equal(p.part('~~# Thanks').hidden, false, 'emptied and left, it stays');
  assert.equal(p.edits().length, 0);
});

test('leaving one that says something else writes it, and a topic taken off is a change too', async () => {
  const p = threads();
  await p.press('~# [ ] Alone');
  p.type('Not alone.');
  p.$('div.gm-composer textarea').blur();
  await left();
  assert.equal(p.file(), THREADS.replace('Alone.', 'Not alone.'));
  await p.press('~#c');
  p.click(p.$('.gm-compose-by .gm-topic'));
  p.click(p.$('.gm-compose-write'));
  await left();
  assert.equal(p.file(), THREADS.replace('~#c[line]', '~#[line]'));
});

test('what takes a press of its own in an aside keeps it: its chevron, its check, a link, words selected, a key', async () => {
  const p = threads();
  const summary = p.part('~# [ ] Alone').querySelector('summary');
  summary.getBoundingClientRect = () => ({ left: 100, top: 0, right: 200, bottom: 20, width: 100, height: 20 });
  assert.equal(await p.press('~# [ ] Alone', 'summary', { clientX: 90 }), null, 'its chevron, left of its words');
  assert.equal(await p.press('~# [ ] Alone', 'summary', { clientX: 120, detail: 0 }), null, 'Enter on its line folds it');
  assert.equal(await p.press('~# [ ] Alone', '.gm-resolve', { clientX: 120 }), null);
  p.edits();
  p.document.getSelection().selectAllChildren(summary);
  assert.equal(await p.press('~# [ ] Alone', 'summary', { clientX: 120 }), null, 'words selected in it');
  p.document.getSelection().removeAllRanges();
  assert.ok(await p.press('~# [ ] Alone', 'summary', { clientX: 120 }));
});

test('each of your own has a pencil: an aside\'s before its thread\'s Reply, a reply\'s after its last word', () => {
  const p = threads();
  const asides = p.$$('.gm-aside-cell.gm-is-own');
  assert.ok(asides.length);
  for (const cell of asides) assert.ok(cell.querySelector(':scope > .gm-own-edit + .gm-reply-add'), cell.textContent);
  const replies = p.$$('.gm-reply.gm-is-own');
  assert.ok(replies.length);
  for (const r of replies) assert.ok(r.querySelector('p').lastChild === r.querySelector('.gm-own-edit'), r.textContent);
  assert.equal(p.$$('.gm-own-edit').length, asides.length + replies.length, 'and no one else\'s has');
});

test('a reply\'s pencil goes with its last words, in a list or a quote, and before code; on a slide there\'s none', () => {
  const md = `---
reviewer #: Josh
reviewer m: Maria
---

One line.
~m [ ] Like what?
~~# Two things:
~~# - the lane
~~# - the dog
~~m And?
~~# A quote:
~~# > of the lane
~~m And?
~~# Try this:
~~# \`\`\`
~~# lane.length
~~# \`\`\`
`;
  const p = page(md);
  assert.deepEqual(p.$$('.gm-own-edit').map((b) => `${b.parentElement.tagName} ${b.parentElement.textContent.trim()}`), ['LI the dog', 'P of the lane', 'P JoshTry this:']);
  p.show(md, { deck: true });
  assert.equal(p.$('.gm-own-edit'), null);
});

test('from the keyboard, each of your own has a button that opens it, named for a screen reader', async () => {
  const p = threads();
  assert.deepEqual(p.$$('.gm-own-edit').map((b) => b.getAttribute('aria-label')), ['Edit your reply', 'Edit your aside', 'Edit your reply', 'Edit your reply', 'Edit your aside'], 'in the order they show: an aside\'s at its thread\'s end');
  p.click(p.part('~# [ ] Alone').querySelector(':scope > .gm-own-edit'));
  for (let i = 0; i < 5; i++) await settle();
  const form = p.$('div.gm-composer');
  assert.ok(p.document.activeElement === form.querySelector('textarea'));
  const bin = form.querySelector('.gm-compose-delete');
  assert.deepEqual([bin.getAttribute('aria-label'), bin.title, bin.textContent.trim()], ['Delete', 'Delete', '']);
  const said = form.querySelector('textarea').getAttribute('aria-describedby').split(' ').map((id) => p.document.getElementById(id).textContent).join(' ');
  assert.match(said, /Esc leaves it as it was/);
});

test('one being written again is kept over a render, wherever it is by then, and not offered Delete once someone has replied', async () => {
  const p = threads();
  await p.press('~# [ ] Alone');
  p.type('Half wr');
  const now = THREADS.replace('One line.', 'Zero.\n\nOne line.').replace('~~# And again.\n', '~~# And again.\n~~m Hm.\n');
  p.show(now);
  const form = p.$('div.gm-composer');
  assert.equal(form.querySelector('textarea').value, 'Half wr');
  assert.equal(form.closest('.gm-aside-cell').dataset.thread, String(on('~# [ ] Alone') + 2));
  assert.equal(form.querySelector('.gm-compose-delete'), null);
  await p.write('Written.');
  assert.equal(withEdits(now, p.edits()[0].edits), now.replace('Alone.', 'Written.'));
});

test('a page that gives no way to change an aside opens none, as one written for an earlier reader', async () => {
  const p = threads({ sink: () => {} });
  assert.equal(await p.press('~# [ ] Alone'), null);
  assert.equal(p.$('.gm-own-edit'), null);
  assert.ok(p.$('.gm-reply-add'), 'though one can be written');
});

test('Delete and the pencil take 24 pixels square, in a control\'s ink, and are drawn in the system\'s colours', () => {
  const css = fs.readFileSync(new URL('./asides.css', import.meta.url), 'utf8');
  assert.match(css, /\.gm-compose-delete,\n\.gm-own-edit \{[^}]*width: 24px;\n {2}height: 24px;[^}]*color: var\(--gm-control-ink\);/);
  assert.doesNotMatch(css, /\.gm-own-edit[^{]*\{[^}]*opacity/, 'and the pencil always shows');
  const forced = css.slice(css.lastIndexOf('@media (forced-colors: active)'));
  assert.match(forced, /\.gm-compose-delete, \.gm-own-edit,[^{]*\{\s*border-color: ButtonText;\s*background: ButtonFace;\s*color: ButtonText;/);
});

/** The composer open on Alone, `box` tall at `y` in a frame 700 tall, and the app's word on what's on the screen. */
async function phone({ y = 600, tall = 100, touch = true } = {}) {
  const p = threads();
  p.window.matchMedia = (q) => ({ matches: touch && q === '(any-pointer: coarse)' });
  await p.press('~# [ ] Alone');
  const by = [];
  p.window.scrollBy = (x, d) => { by.push(d); y -= d; };
  const root = p.document.documentElement;
  let high = 700;
  Object.defineProperty(root, 'clientHeight', { get: () => high });
  Object.defineProperty(root, 'scrollHeight', { get: () => 1000 + (parseFloat(root.style.paddingBottom) || 0) });
  p.$('div.gm-composer').getBoundingClientRect = () => ({ top: y, bottom: y + tall });
  p.$('div.gm-composer textarea').getBoundingClientRect = () => ({ top: y, bottom: y + tall - 30 });
  const told = (covered, m = {}) => p.send({ type: 'showing', top: 0, bottom: 700 - covered, tall: 772 - covered, ...m });
  /** The window made shorter by `less`, not covered. */
  const shrunk = (less) => { high = 700 - less; told(less); };
  const still = () => new Promise((resolve) => setTimeout(resolve, 150));
  return { ...p, by, root, told, shrunk, still };
}

test('a keyboard coming up over the composer has the page scrolled to it, once it\'s still, and not again as the page is scrolled by hand', async () => {
  const p = await phone();
  assert.deepEqual(p.posted.filter((m) => m.type === 'showing'), [{ type: 'showing', on: true }], 'it asks what\'s on the screen');
  p.told(0);
  await p.still();
  assert.deepEqual(p.by, [], 'nothing covers it');
  p.told(60);
  await p.still();
  assert.deepEqual(p.by, [], 'nor does a browser\'s own bar');
  p.told(200);
  p.told(336);
  assert.deepEqual(p.by, []);
  await p.still();
  assert.deepEqual(p.by, [700 - (700 - 336 - 8)], 'its end just over the keyboard');
  p.told(336, { top: 90, bottom: 454 });
  await p.still();
  assert.equal(p.by.length, 1);
  p.told(0);
  p.told(336);
  await p.still();
  assert.equal(p.by.length, 1, 'up again, with it in sight already');
});

test('a window made shorter by its keyboard is scrolled the same, as it\'s typed in too, and not as it grows back', async () => {
  const p = await phone();
  p.told(0);
  await p.still();
  p.shrunk(336);
  await p.still();
  assert.deepEqual(p.by.splice(0), [344]);
  const form = p.$('div.gm-composer');
  form.getBoundingClientRect = () => ({ top: 256, bottom: 380 });
  p.type('More,\nand more');
  assert.deepEqual(p.by.splice(0), [24], 'a row more');
  form.getBoundingClientRect = () => ({ top: -60, bottom: 40 });
  p.shrunk(0);
  await p.still();
  assert.deepEqual(p.by, [], 'grown back, left where it is');
});

test('without a touch screen, a window made shorter leaves the page as it is', async () => {
  const p = await phone({ touch: false });
  assert.deepEqual(p.posted.filter((m) => m.type === 'showing'), []);
  p.shrunk(336);
  await p.still();
  p.type('More');
  assert.deepEqual(p.by, []);
});

test('a page scrolled by hand as the keyboard comes up is left there, till something\'s typed', async () => {
  const p = await phone();
  p.told(336);
  p.window.dispatchEvent(new p.window.Event('touchmove'));
  await p.still();
  assert.deepEqual(p.by, []);
  p.type('More');
  assert.equal(p.by.length, 1);
});

test('at the page\'s end there\'s room made to scroll by, gone once the composer is, which then asks no more', async () => {
  const p = await phone();
  p.told(336);
  await p.still();
  assert.equal(p.root.style.paddingBottom, '44px', '344 to go, and 300 there');
  p.key('Escape');
  assert.equal(p.root.style.paddingBottom, '');
  assert.deepEqual(p.posted.filter((m) => m.type === 'showing').at(-1), { type: 'showing', on: false });
});

test('a composer taller than what the keyboard leaves is scrolled to the caret\'s line', async () => {
  const p = await phone({ y: 100, tall: 900 });
  // The text to the caret 830 tall, its last line 24 of them.
  const { scrollHeight } = Object.getOwnPropertyDescriptors(p.window.Element.prototype);
  Object.defineProperty(p.window.Element.prototype, 'scrollHeight', { get: () => 830, configurable: true });
  p.$('div.gm-composer textarea').style.lineHeight = '24px';
  p.told(336);
  await p.still();
  if (scrollHeight) Object.defineProperty(p.window.Element.prototype, 'scrollHeight', scrollHeight);
  assert.deepEqual(p.by, [1000 - (700 - 336 - 8)], 'its line at 906, and Write under it');
  assert.equal(p.$$('div.gm-composer textarea').length, 1);
});

test('what\'s typed in the composer is 16 pixels or more on a touch screen, and as it was with a mouse', () => {
  const css = fs.readFileSync(new URL('./asides.css', import.meta.url), 'utf8');
  assert.match(css, /@media screen and \(hover: none\) \{\n {2}\.gm-composer textarea \{ font-size: max\(16px, 1em\); \}\n\}/);
});
