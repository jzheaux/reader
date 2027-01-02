/**
 * A reviewer's answers on a branch in `mode: commenting, filling` (gh-337): its
 * boxes, choices, fields, blanks and dates filled in on a review copy, sent
 * back or imported, and on a live page, the last answer to a line winning;
 * and never the copy's own text, nor a thread's box.
 */

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createContent } from '../src/content.js';
import { createReviews } from '../src/review.js';
import { cleared, answerable, answerRefused, checkAnswer } from '../src/answers.js';
import { page, settle } from './dom.js';

const NOW = Date.parse('2026-11-23T12:00:00');
const FORM = `---
title: A walkthrough
reviewer #: Josh
reviewer m: Maria
---

@ Your name:
@ Walked through on: date:[]
@ Questions or changes:::

- [ ] The opening says what we do.
- ( ) Yes
- ( ) No, because [@ why]

## [ ] The about page

I'd sign it [@ when].
~ Is this too much?

\`\`\`
- [ ] not a box
\`\`\`
`;
const dirs = [];
after(() => dirs.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

/** A folder with the form, and its branch for Maria with `keys` added, as branching makes it. */
function folder(keys = 'mode: commenting, filling\n') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reader-answers-'));
  dirs.push(dir);
  fs.writeFileSync(path.join(dir, 'walk.md'), FORM);
  const content = createContent(dir);
  content.branch('walk.md', 'walk.maria.md');
  const file = path.join(dir, 'walk.maria.md');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('reviewer m: Maria\n', `reviewer m: Maria\n${keys}`));
  return { dir, file, content, reviews: createReviews(content) };
}
const lineOf = (text, start) => text.split('\n').findIndex((l) => l.startsWith(start));
const copyOf = (html) => JSON.parse(/window\.ReviewCopy = (\{.*?\});\n/s.exec(html)[1]);
const sourceOf = (html) => JSON.parse(/<script type="application\/json" id="reader-source">([\s\S]*?)<\/script>/.exec(html)[1]).src;
/** An answer to the line of `src` starting `start`, as the page sends it. */
function answer(src, start, text, id, kind = 'box') {
  const line = lineOf(src, start);
  return { kind, id, line, lineText: src.split('\n')[line], alias: 'm', text };
}

test('a line is answered when only what is filled in on it changes, each feature clearing its own', () => {
  assert.equal(cleared('- [x] Done.'), '- [ ] Done.');
  assert.equal(cleared('- (x) Yes'), '- ( ) Yes');
  assert.equal(cleared('## [X] The about page'), '## [ ] The about page');
  assert.equal(cleared('@ Your name: Maria'), '@ Your name:');
  assert.equal(cleared('@ Age: number:12[]'), '@ Age: number:[]');
  assert.equal(cleared('@ Session: ( ) Sat (x) Sun'), '@ Session: ( ) Sat ( ) Sun');
  assert.equal(cleared('@ Walked through on: date:2026-12-01[]'), '@ Walked through on: date:[]');
  assert.equal(cleared('I\'d sign it [@ when: tomorrow].'), 'I\'d sign it [@ when].');
  assert.equal(cleared('- (x) No, because [@ why: it isn\'t]'), '- ( ) No, because [@ why]');
  assert.equal(cleared('A: (x) Yes ( ) [@ Something else: later]'), 'A: ( ) Yes ( ) [@ Something else]');
  assert.equal(cleared('Plain words.'), 'Plain words.');

  assert.equal(answerRefused('- [ ] The opening says what we do.', '- [x] The opening says what we do.'), null);
  assert.equal(answerRefused('@ Your name:', '@ Your name: Maria'), null);
  assert.equal(answerRefused('- [x] Done.', '- [ ] Done.'), null, 'unticked');
  assert.match(answerRefused('- [ ] The opening says what we do.', '- [x] The opening says what we did.'), /changes the copy's own text/);
  assert.match(answerRefused('@ Your name:', '@ Your name: <b>Maria</b>'), /HTML/);
  assert.match(answerRefused('@ Your name:', '@ Your name: ![me](data:image/png;base64,AA)'), /image/);
  assert.match(answerRefused('@ Your name:', '@ Your name: [me](javascript:alert(1))'), /script/);
  assert.match(answerRefused('@ Your name:', '@ Your name: a\nb'), /more than one line/);
  assert.equal(answerRefused('A: ( ) Yes ( ) No', 'A: ( ) Yes (x) No'), null, 'an answer\'s choice');
  assert.match(answerRefused('Good (Josh): it worked', 'Good [x] (Josh): it worked'), /changes the copy's own text/, 'a card done is the writer\'s');
});

test('only the lines drawn with something to fill in can be answered: not code, not an aside', () => {
  const lines = answerable(FORM);
  const at = (start) => lineOf(FORM, start);
  for (const start of ['@ Your name:', '@ Walked through on:', '@ Questions', '- [ ] The opening', '- ( ) Yes', '- ( ) No', '## [ ] The about', 'I\'d sign it']) {
    assert.ok(lines.has(at(start)), start);
  }
  assert.ok(!lines.has(at('- [ ] not a box')), 'a box in code is text');
  assert.ok(!lines.has(at('~ Is this')), 'an aside');
  assert.ok(!lines.has(at('title:')));
  const no = (change) => assert.throws(() => checkAnswer(change, { sent: FORM, alias: 'm', lines }), /./);
  no({ ...answer(FORM, '- [ ] not a box', '- [x] not a box', 'a1'), line: at('- [ ] not a box') });
  no({ ...answer(FORM, '@ Your name:', '@ Your name: M', 'a2'), alias: '#' });
  no({ ...answer(FORM, '@ Your name:', '@ Your name: M', 'a3'), kind: 'puzzle' });
  no({ ...answer(FORM, '@ Your name:', '@ Your name: M', 'a4'), lineText: '@ Their name:' });
  assert.equal(checkAnswer(answer(FORM, '@ Your name:', '@ Your name: Maria', 'a5', 'field'), { sent: FORM, alias: 'm', lines }).text, '@ Your name: Maria');
});

test('a line that starts with a ~ but isn\'t an aside is filled in as any other; an aside\'s, a thread\'s box or a reply\'s blank, isn\'t', async () => {
  const lines = ['~20 people: [@ who brings bread]', '~~Old~~ New: [@ name]', '~/notes: [@ file]'];
  const { file, reviews } = folder('mode: commenting, filling\nlive-until: 2026-11-24\n');
  fs.appendFileSync(file, `\n${lines.join('\n\n')}\n~m [ ] Which file?\n~~m This? [@ one]\n`);
  const { id } = reviews.liveLink('walk.maria.md', { writer: 'Josh', now: NOW });
  const { html } = await reviews.livePage(id, { send: 'x', writer: 'Josh', now: NOW });
  const { live, send } = copyOf(html);
  const src = sourceOf(html);
  const take = (changes) => reviews.receive({ copy: id, base: live.base, changes }, send.token, { now: NOW });
  const said = (l) => `${l.slice(0, -1)}: Ana]`;
  assert.equal(take(lines.map((l, i) => answer(src, l, said(l), `t${i}`, 'field'))).answers, 3);
  for (const l of lines) assert.ok(fs.readFileSync(file, 'utf8').includes(`\n${said(l)}\n`), l);
  assert.throws(() => take([answer(src, '~m [ ] Which', '~m [x] Which file?', 't8')]), /has nothing to fill in/);
  assert.throws(() => take([answer(src, '~~m This', '~~m This? [@ one: yes]', 't9', 'field')]), /has nothing to fill in/);
});

test('an answer\'s choices can be picked, but a retro card\'s mark is the writer\'s', () => {
  const src = 'Q (Josh): Ship it?\nA: ( ) Yes ( ) [@ Something else]\n\nGood (Josh): it worked\n';
  const lines = answerable(src);
  const sent = (start, text) => checkAnswer(answer(src, start, text, 'q1', 'box'), { sent: src, alias: 'm', lines });
  assert.equal(sent('A:', 'A: ( ) Yes (x) [@ Something else: later]').text, 'A: ( ) Yes (x) [@ Something else: later]');
  assert.throws(() => sent('Good', 'Good [x] (Josh): it worked'), /./);
  assert.throws(() => sent('A:', 'A: (x) Yes, please ( ) [@ Something else]'), /./, 'its words changed');
});

/** The copy as a browser opens it, its own scripts run; `downloads` gets each file Send back saves. */
async function open(html) {
  const window = page(html, { url: 'file:///Users/maria/Downloads/walk.maria.review.html' });
  const downloads = [];
  window.URL.createObjectURL = (blob) => {
    downloads.push(blob);
    return 'blob:review';
  };
  window.HTMLAnchorElement.prototype.click = () => {};
  for (const s of window.document.querySelectorAll('script:not([type])')) vm.runInContext(s.textContent, window);
  const settled = async () => {
    for (let i = 0; i < 10; i++) await settle();
    await new Promise((r) => setTimeout(r, 10));
  };
  await settled();
  const { document } = window;
  const $ = (sel) => document.querySelector(sel);
  /** The page's own edit of the line starting `start`, as a field or a calendar writes it. */
  const edit = async (start, now) => {
    const src = window.Preview.source ?? '';
    const n = lineOf(src, start);
    window.Preview.edit([{ from: n, to: n + 1, before: [src.split('\n')[n]], after: [now] }], { drawn: true });
    await settled();
  };
  const tick = async (start) => {
    const n = lineOf(window.Preview.source, start);
    $(`input[data-line="${n}"]`).click();
    await settled();
  };
  const kept = () => JSON.parse(window.localStorage.getItem(`reader-review:${copyOf(html).copy}`));
  return { window, document, $, edit, tick, kept, downloads, settled };
}

test('on a copy, the form is filled in and kept, one answer to a line, and the copy\'s text and a thread\'s box can\'t change', async () => {
  const { file, reviews } = folder();
  fs.appendFileSync(file, '\nThe end.\n~m [ ] Too soon.\n');
  const { html } = await reviews.exportCopy('walk.maria.md', { writer: 'Josh' });
  const p = await open(html);
  assert.match(p.$('.rv-said').textContent, /Fill it in, or write an aside/);
  // The form's boxes are hers; her thread's is the writer's.
  const box = p.$('button.gm-resolve');
  assert.deepEqual([box.disabled, box.title], [true, 'Only the writer resolves a thread']);
  await p.tick('- [ ] The opening');
  await p.tick('- ( ) Yes');
  await p.edit('@ Your name:', '@ Your name: Maria');
  await p.edit('@ Your name:', '@ Your name: Maria P.');
  const kept = p.kept().changes;
  assert.deepEqual(kept.map((c) => [c.kind, c.text]), [
    ['box', '- [x] The opening says what we do.'],
    ['box', '- (x) Yes'],
    ['field', '@ Your name: Maria P.'],
  ]);
  assert.match(p.$('.rv-said').textContent, /3 answers/);
  assert.ok(p.$('input[data-line][data-on="- [x] The opening says what we do."]')?.checked, 'drawn ticked');
  // Not its text.
  await p.edit('- [x] The opening', '- [x] The opening says what we did.');
  assert.match(p.$('.rv-said').textContent, /changes the copy's own text/);
  assert.equal(p.kept().changes.length, 3);
  assert.match(p.window.Preview.source, /^- \[x\] The opening says what we do\.$/m, 'put back');
  // Unticked again, as sent: no answer to send.
  await p.tick('- [x] The opening');
  assert.deepEqual(p.kept().changes.map((c) => c.text), ['- (x) Yes', '@ Your name: Maria P.']);
  await p.window.happyDOM.abort();
});

test('Send back saves the copy with its answers and asides, and Import puts both into the branch, though the writer has worked in it since', async () => {
  const { file, reviews } = folder();
  const { html } = await reviews.exportCopy('walk.maria.md', { writer: 'Josh' });
  const p = await open(html);
  await p.tick('- [ ] The opening');
  await p.edit('@ Walked through on:', '@ Walked through on: date:2026-12-01[]');
  await p.edit('I\'d sign it', 'I\'d sign it [@ when: today].');
  p.$('.rv-send').click();
  await p.settled();
  const saved = await p.downloads[0].text();
  // Sent back, it takes no more.
  await p.tick('- ( ) Yes');
  assert.match(p.$('.rv-said').textContent, /This review has been saved to send back/);
  assert.equal(p.kept().changes.length, 3);
  assert.match(p.window.Preview.source, /^- \( \) Yes$/m, 'put back');
  // The writer, meanwhile: a line added above, and the about page renamed.
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('@ Your name:', 'Thanks for this.\n\n@ Your name:').replace('## [ ] The about page', '## [ ] The About page'));
  const out = reviews.importCopy(saved);
  assert.deepEqual([out.asides, out.answers], [0, 3]);
  const now = fs.readFileSync(file, 'utf8');
  assert.match(now, /^Thanks for this\.\n\n@ Your name:\n@ Walked through on: date:2026-12-01\[\]$/m);
  assert.match(now, /^- \[x\] The opening says what we do\.$/m);
  assert.match(now, /^I'd sign it \[@ when: today\]\.$/m);
  assert.match(now, /^## \[ \] The About page$/m, 'the writer\'s edit kept');
  assert.equal(fs.readFileSync(path.join(path.dirname(file), 'walk.md'), 'utf8'), FORM, 'the main version as it was');
  await p.window.happyDOM.abort();
});

test('import refuses an answer that changes the copy\'s text, or a line whose text the writer has changed since', async () => {
  const { file, reviews } = folder();
  const { html } = await reviews.exportCopy('walk.maria.md', { writer: 'Josh' });
  const p = await open(html);
  await p.tick('- [ ] The opening');
  p.$('.rv-send').click();
  await p.settled();
  const saved = await p.downloads[0].text();
  const carried = (f) => saved.replace(/(<script type="application\/json" id="reader-source">)([\s\S]*?)(<\/script>)/, (m, a, json, b) => `${a}${JSON.stringify(f(JSON.parse(json)))}${b}`);
  assert.throws(() => reviews.importCopy(carried((s) => ({ ...s, src: s.src.replace('- [x] The opening says what we do.', '- [x] The opening says what we did.') }))), /changes the copy's own text/);
  assert.throws(() => reviews.importCopy(carried((s) => ({ ...s, src: s.src.replace('- [ ] not a box', '- [x] not a box') }))), /changes the copy's own text/, 'a box in code is text');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('The opening says what we do.', 'The opening says who we are.'));
  assert.throws(() => reviews.importCopy(saved), /has changed in the branch since the copy was sent/);
  await p.window.happyDOM.abort();
});

/** The copy `html` as Maria sent it back, what she did to its source being `edit`. */
const sentBack = (html, edit) => html.replace(/(<script type="application\/json" id="reader-source">)([\s\S]*?)(<\/script>)/, (m, a, json, b) => {
  const source = JSON.parse(json);
  return `${a}${JSON.stringify({ ...source, src: edit(source.src), back: { reviewer: 'Maria', alias: 'm' } })}${b}`;
});

test('import takes an answer below an aside of theirs they changed, or took out with the blank after it', async () => {
  for (const [was, now, said] of [
    ['~m [ ] An old aside.\n', '~m [ ] A better aside,\n~m over two lines.\n', /^~m \[ \] A better aside,\n~m over two lines\.\n- \[x\] The opening/m],
    ['~m [ ] An old aside.\n', '', /^@ Questions or changes:::\n\n- \[x\] The opening/m],
    ['~m [ ] An old aside.\n\n', '', /^@ Questions or changes:::\n\n- \[x\] The opening/m],
  ]) {
    const { file, reviews } = folder();
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('- [ ] The opening', `${was}- [ ] The opening`));
    const { html } = await reviews.exportCopy('walk.maria.md', { writer: 'Josh' });
    const out = reviews.importCopy(sentBack(html, (src) => src.replace(was, now).replace('- [ ] The opening', '- [x] The opening')));
    assert.deepEqual([out.changed, out.answers], [1, 1]);
    assert.match(fs.readFileSync(file, 'utf8'), said);
  }
});

test('a review POSTed back carries its answers beside its asides, each checked', async () => {
  const { file, reviews } = folder();
  const { html } = await reviews.exportCopy('walk.maria.md', { writer: 'Josh', send: (id) => `https://reader.example/live/${id}/changes` });
  const { copy, send } = copyOf(html);
  const src = sourceOf(html);
  const thread = { kind: 'aside', id: 's1', line: lineOf(src, '- ( ) No'), lineText: '- ( ) No, because [@ why]', alias: 'm', topics: [], text: 'Which no?' };
  assert.throws(() => reviews.receive({ copy, changes: [answer(src, '- ( ) No', '- (x) Yes, because [@ why]', 'b0')] }, send.token), /changes the copy's own text/);
  const out = reviews.receive({ copy, changes: [answer(src, '- ( ) No', '- (x) No, because [@ why: it isn\'t ready]', 'b1'), thread] }, send.token);
  assert.deepEqual([out.asides, out.answers], [1, 1]);
  assert.match(fs.readFileSync(file, 'utf8'), /^- \(x\) No, because \[@ why: it isn't ready\]\n~m \[ \] Which no\?$/m, 'the answer, and the aside under it');
});

test('a branch with Windows line endings keeps them all when a review with answers and asides is imported', async () => {
  const { file, reviews } = folder();
  const was = fs.readFileSync(file, 'utf8').replace(/\n/g, '\r\n');
  for (const [said, now] of [
    [{ asides: 0, answers: 1 }, (s) => s.replace('- [ ] The opening', '- [x] The opening')],
    [{ asides: 1, answers: 0 }, (s, eol) => s.replace(`# [ ] The about page${eol}`, `# [ ] The about page${eol}~m [ ] Which page?${eol}`)],
  ]) {
    fs.writeFileSync(file, was);
    const { html } = await reviews.exportCopy('walk.maria.md', { writer: 'Josh' });
    const { asides, answers } = reviews.importCopy(sentBack(html, (src) => now(src, '\r\n')));
    assert.deepEqual({ asides, answers }, said);
    assert.equal(fs.readFileSync(file, 'utf8'), now(was, '\r\n'));
  }
});

test('an answer, or an aside, of more than 2000 characters is refused, POSTed or imported', async () => {
  const { file, reviews } = folder();
  const was = fs.readFileSync(file, 'utf8');
  const { html } = await reviews.exportCopy('walk.maria.md', { writer: 'Josh', send: (id) => `https://reader.example/live/${id}/changes` });
  const { copy, send } = copyOf(html);
  const src = sourceOf(html);
  const long = 'x'.repeat(2001);
  const name = `@ Your name: ${long}`;
  const aside = { kind: 'aside', id: 'l1', line: lineOf(src, '- ( ) No'), lineText: '', alias: 'm', topics: [], text: long };
  const no = (change, why) => assert.throws(() => reviews.receive({ copy, changes: [change] }, send.token), why);
  no(answer(src, '@ Your name:', name, 'l2', 'field'), /longer than 2000 characters/);
  no(aside, /longer than 2000 characters/);
  // A line too long to be an answer is a change to the copy's text.
  assert.throws(() => reviews.importCopy(sentBack(html, (s) => s.replace('@ Your name:', name))), /changes the copy's own text/);
  assert.throws(() => reviews.importCopy(sentBack(html, (s) => s.replace('~ Is this too much?\n', `~ Is this too much?\n~m [ ] ${long}\n`))), /longer than 2000 characters/);
  assert.equal(fs.readFileSync(file, 'utf8'), was);
});

test('a live page takes each answer as it\'s made, the last to answer a line having it, and the writer\'s text still the writer\'s', async () => {
  const { file, reviews } = folder('mode: commenting, filling\nlive-until: 2026-11-24\n');
  const { id } = reviews.liveLink('walk.maria.md', { writer: 'Josh', now: NOW });
  const { html } = await reviews.livePage(id, { send: 'x', writer: 'Josh', now: NOW });
  const { live, send } = copyOf(html);
  const src = sourceOf(html);
  const take = (changes) => reviews.receive({ copy: id, base: live.base, changes }, send.token, { now: NOW });
  assert.equal(take([answer(src, '- [ ] The opening', '- [x] The opening says what we do.', 'l1')]).answers, 1);
  assert.match(fs.readFileSync(file, 'utf8'), /^- \[x\] The opening/m);
  // From the same page, drawn before that: unticked again, and the name, twice.
  take([answer(src, '- [ ] The opening', '- [ ] The opening says what we do.', 'l2'), answer(src, '@ Your name:', '@ Your name: Maria', 'l3', 'field')]);
  take([answer(src, '@ Your name:', '@ Your name: Theo', 'l4', 'field')]);
  let now = fs.readFileSync(file, 'utf8');
  assert.match(now, /^- \[ \] The opening/m);
  assert.match(now, /^@ Your name: Theo$/m, 'the last answer');
  // The writer renames the line: an answer to it as it was isn't taken.
  fs.writeFileSync(file, now.replace('@ Your name:', '@ Your full name:'));
  assert.throws(() => take([answer(src, '@ Your name:', '@ Your name: Ana', 'l5', 'field')]), /has changed in the branch/);
  now = fs.readFileSync(file, 'utf8');
  assert.match(now, /^@ Your full name: Theo$/m);
});

test('mode: is commenting, filling, or both, in any order and case; any other word makes it no review mode', async () => {
  const { readModes, saidModes } = await import('../src/modes.js');
  const { modesOf, notReviewed } = await import('../src/branches.js');
  assert.deepEqual(readModes('commenting'), { commenting: true, filling: false });
  assert.deepEqual(readModes('Filling'), { commenting: false, filling: true });
  for (const both of ['commenting, filling', 'filling,commenting', 'commenting and filling', 'commenting filling']) {
    assert.deepEqual(readModes(both), { commenting: true, filling: true }, both);
  }
  for (const no of ['', 'viewing', 'commenting, filing', ',', null]) assert.equal(readModes(no), null, String(no));
  assert.deepEqual([readModes('commenting'), readModes('filling'), readModes('commenting, filling')].map(saidModes), ['Commenting', 'Filling in', 'Commenting and filling in']);
  assert.equal(modesOf('Hi.'), null);
  assert.match(notReviewed('Hi.'), /needs mode: commenting, filling, or both/);
  assert.match(notReviewed('---\nmode: commenting, filing\n---\nHi.'), /its mode, commenting, filing, isn't commenting, filling, or both/);
  assert.equal(notReviewed('---\nmode: filling\n---\nHi.'), null);
  const { render } = await import('../src/render.js');
  const byline = (mode) => /<span class="gm-mode">([^<]*)<\/span>/.exec(render(`---\ntitle: T\nmode: ${mode}\n---\nHi.\n`).body)?.[1] ?? null;
  assert.deepEqual(['commenting', 'filling', 'commenting, filling', 'viewing'].map(byline), ['Commenting', 'Filling in', 'Commenting and filling in', null]);
});

test('a copy sent for comments only draws its form shut, takes no answer, and has nothing to do', async () => {
  const { file, reviews } = folder('mode: commenting\n');
  const { progressOf } = await import('../src/progress.js');
  assert.deepEqual(progressOf(fs.readFileSync(file, 'utf8')), { done: 0, of: 0 }, 'its boxes aren\'t the reviewer\'s');
  const { html } = await reviews.exportCopy('walk.maria.md', { writer: 'Josh', send: (id) => `https://reader.example/live/${id}/changes` });
  assert.deepEqual(copyOf(html).modes, { commenting: true, filling: false });
  const p = await open(html);
  assert.match(p.$('.rv-said').textContent, /Write an aside beside any line/);
  assert.ok(p.$('.gm-compose-add'), 'an aside can be written');
  assert.ok([...p.document.querySelectorAll('input.task-box, input.choice-box')].every((b) => b.disabled), 'its boxes and choices are shut');
  assert.equal(p.document.querySelector('.field-value[tabindex]'), null, 'no blank opens');
  assert.ok(p.document.documentElement.classList.contains('rv-comments-only'), 'its Done buttons look shut');
  await p.tick('- [ ] The opening');
  assert.equal(p.kept()?.changes?.length ?? 0, 0, 'no answer kept');
  await p.window.happyDOM.abort();
  // Nor taken, sent or imported, though its asides are.
  const { copy, send } = copyOf(html);
  const src = sourceOf(html);
  assert.throws(() => reviews.receive({ copy, changes: [answer(src, '- [ ] The opening', '- [x] The opening says what we do.', 'c1')] }, send.token), /sent for comments only/);
  const aside = { kind: 'aside', id: 'c2', line: lineOf(src, '- [ ] The opening'), lineText: '- [ ] The opening says what we do.', alias: 'm', topics: [], text: 'Does it?' };
  assert.equal(reviews.receive({ copy, changes: [aside] }, send.token).asides, 1);
  assert.match(fs.readFileSync(file, 'utf8'), /^- \[ \] The opening says what we do\.\n~m \[ \] Does it\?$/m);
});

test('a page sent for filling in only has no composer, and takes no aside', async () => {
  const copied = folder('mode: filling\n');
  const p = await open((await copied.reviews.exportCopy('walk.maria.md', { writer: 'Josh' })).html);
  assert.match(p.$('.rv-said').textContent, /Fill it in\./);
  assert.equal(p.$('.gm-compose-add'), null, 'nothing to write an aside with');
  assert.ok(p.$('input.task-box') && !p.$('input.task-box').disabled, 'its form is open');
  await p.window.happyDOM.abort();
  const { file, reviews } = folder('mode: filling\nlive-until: 2026-11-24\n');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('- [ ] The opening says what we do.\n', '- [ ] The opening says what we do.\n~m [ ] An old aside.\n'));
  const { progressOf } = await import('../src/progress.js');
  assert.ok(progressOf(fs.readFileSync(file, 'utf8')).of > 0);
  const { id } = reviews.liveLink('walk.maria.md', { writer: 'Josh', now: NOW });
  const { html } = await reviews.livePage(id, { send: 'x', writer: 'Josh', now: NOW });
  const { live, send, modes } = copyOf(html);
  assert.deepEqual(modes, { commenting: false, filling: true });
  const src = sourceOf(html);
  const take = (changes) => reviews.receive({ copy: id, base: live.base, changes }, send.token, { now: NOW });
  const aside = { kind: 'aside', id: 'f1', line: lineOf(src, '@ Your name:'), lineText: '@ Your name:', alias: 'm', topics: [], text: 'Must I?' };
  assert.throws(() => take([aside]), /sent for filling in only/);
  const before = fs.readFileSync(file, 'utf8');
  const hers = { id: 'f3', line: lineOf(src, '~m [ ] An old'), alias: 'm' };
  assert.throws(() => take([{ ...hers, kind: 'aside-edit', topics: [], text: 'A new one.' }]), /sent for filling in only/);
  assert.throws(() => take([{ ...hers, kind: 'aside-delete' }]), /sent for filling in only/);
  assert.equal(fs.readFileSync(file, 'utf8'), before, 'an aside of hers from before stays as it is');
  assert.equal(take([answer(src, '@ Your name:', '@ Your name: Maria', 'f2', 'field')]).answers, 1);
  assert.match(fs.readFileSync(file, 'utf8'), /^@ Your name: Maria$/m);
});

test('a page sent for review heads its columns Document and Comments, with how to write one, or as speaker: and listener: say', async () => {
  const heads = (doc) => [...doc.querySelectorAll('.gm-colheads > div')].map((d) => d.textContent);
  const commenting = folder('mode: commenting\n');
  const { html } = await commenting.reviews.exportCopy('walk.maria.md', { writer: 'Josh' });
  assert.match(html, /<div class="gm-colheads"><div>Document<\/div><div class="gm-h-aside">Comments<span class="gm-h-hint">Write beside any line<\/span><\/div><\/div>/, 'as it\'s sent');
  const p = await open(html);
  assert.deepEqual(heads(p.document), ['Document', 'CommentsWrite beside any line'], 'and as the page draws it again');
  await p.window.happyDOM.abort();

  const filling = folder('mode: filling\nspeaker: Instructions\n');
  const q = await open((await filling.reviews.exportCopy('walk.maria.md', { writer: 'Josh' })).html);
  assert.deepEqual(heads(q.document), ['Instructions', ''], 'nothing to head a margin they can\'t write in');
  await q.window.happyDOM.abort();

  const named = folder('mode: commenting, filling\nlistener: Your thoughts\n');
  assert.match((await named.reviews.exportCopy('walk.maria.md', { writer: 'Josh' })).html, /<div>Document<\/div><div class="gm-h-aside">Your thoughts<span class="gm-h-hint">/);

  const { render } = await import('../src/render.js');
  assert.doesNotMatch(render(FORM).body, /gm-colheads/, 'a page of one\'s own has none, as before');
  assert.match(render('---\nspeaker: Me\n---\nHi.\n~ So?\n').body, /<div>Me<\/div><div class="gm-h-aside">Listener<\/div>/, 'nor any hint');
});

test('beside: shows what the page is about in a frame beside it, where a link to the same site opens; anything else isn\'t one', async () => {
  const { besideOf } = await import('../src/beside.js');
  assert.equal(besideOf('https://example.org'), 'https://example.org/');
  assert.equal(besideOf('"http://example.org/a b"'), 'http://example.org/a%20b');
  for (const no of ['javascript:alert(1)', 'ftp://example.org/', 'example.org', '', null]) assert.equal(besideOf(no), null, String(no));
  const { render } = await import('../src/render.js');
  assert.match(render('---\nbeside: https://example.org/start\n---\nHi.\n').body, /<span class="gm-beside">Beside <a href="https:\/\/example\.org\/start">example\.org<\/a><\/span>/);
  assert.doesNotMatch(render('---\nbeside: javascript:alert(1)\n---\nHi.\n').body, /gm-beside|javascript/, 'neither linked nor shown as written');

  const { file, reviews } = folder('mode: commenting, filling\nbeside: https://site.example/\n');
  fs.appendFileSync(file, '\nSee [the events](https://site.example/events) and [elsewhere](https://other.example/).\n');
  const { html } = await reviews.exportCopy('walk.maria.md', { writer: 'Josh' });
  assert.equal(copyOf(html).beside, 'https://site.example/');
  assert.match(html, /frame-src https:\/\/site\.example[;"]/, 'its policy lets it frame that site, and only that');
  const p = await open(html);
  const pane = p.$('.rv-beside');
  assert.equal(pane?.parentElement, p.document.documentElement, 'outside the body, which each drawing replaces');
  const frame = pane.querySelector('iframe');
  assert.equal(frame.getAttribute('src'), 'https://site.example/');
  assert.equal(frame.referrerPolicy, 'no-referrer');
  const press = (a) => {
    const e = new p.window.MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    a.dispatchEvent(e);
    return e.defaultPrevented;
  };
  assert.ok(press(p.$('a[href="https://site.example/events"]')), 'the same site opens beside it');
  assert.equal(frame.getAttribute('src'), 'https://site.example/events');
  assert.equal(pane.querySelector('.rv-beside-out').href, 'https://site.example/events');
  assert.match(pane.querySelector('.rv-beside-where').textContent, /^site\.example\/events$/);
  assert.ok(p.document.documentElement.classList.contains('rv-beside-on'));
  assert.ok(!press(p.$('a[href="https://other.example/"]')), 'anywhere else is the browser\'s');
  await p.tick('- [ ] The opening');
  assert.equal(p.$('.rv-beside iframe'), frame, 'the same frame, not loaded again, once the page is drawn again');
  pane.querySelector('.rv-beside-hide').click();
  assert.ok(!p.document.documentElement.classList.contains('rv-beside-on'));
  assert.equal(p.$('.rv-site').hidden, false, 'Show the site, in the bar');
  p.$('.rv-site').click();
  assert.ok(p.document.documentElement.classList.contains('rv-beside-on'));
  await p.window.happyDOM.abort();

  const plain = folder('mode: commenting\n');
  const without = (await plain.reviews.exportCopy('walk.maria.md', { writer: 'Josh' })).html;
  assert.doesNotMatch(without, /frame-src/);
  assert.equal(copyOf(without).beside, undefined);
});
