import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import MarkdownIt from 'markdown-it';
import { render } from '../../src/render.js';
import { slides } from '../../src/slides.js';
import { names, preview, settle } from '../../test/dom.js';
import feature, { progress } from './index.js';

const bars = (body) => [...body.matchAll(/<span class="progress"([^>]*)><progress value="([^"]*)" max="([^"]*)" aria-label(?:ledby)?="[^"]*"><\/progress> <span class="progress-count">([^<]*)<\/span><\/span>/g)]
  .map(([, attrs, value, max, count], k) => ({ attrs, value, max, name: names(body, 'progress')[k], count }));

test('a bar written as a count is drawn as written, named by the words after it', () => {
  const { body } = render('progress:[326/1007] pages\n');
  assert.deepEqual(bars(body), [{ attrs: '', value: '326', max: '1007', name: 'pages', count: '326 of 1007' }]);
  assert.match(body, /<\/span><\/span><span id="words:1"> pages<\/span><\/p>/, 'the words stay where they\'re written');
  assert.equal(bars(render('progress:[ 1.5 / 3 ]\n').body)[0].name, 'Progress', 'one with no words is named for what it is');
  assert.match(render('progress:[lots] and progress:[1/]\n').body, /<p>progress:\[lots\] and progress:\[1\/\]<\/p>/, 'what isn\'t a count stays as typed');
});

test('empty brackets count the boxes in its section and those done, not its heading\'s own box', () => {
  const { body } = render('# [ ] Work\n\nprogress:[] reviewed\n\n- [x] a\n- [ ] b\n\n## [x] Sub\n- [x][x] d\n- [x][ ] e\n\n# Other\n- [x] f\n');
  assert.deepEqual(bars(body), [{ attrs: ' data-lines="4 5 7 8 9"', value: '3', max: '5', name: 'reviewed', count: '3 of 5' }]);
});

test('each set of choices in its section is one thing to be done, once one\'s picked, as a heading\'s Done counts it', () => {
  const md = [
    '## [ ] What\'s left', 'progress:[]', '', '- [x] Chrome', '- [ ] Safari', '',
    '- Q: Fix the tracks bug now?', '  - ( ) Yes', '  - ( ) Something else',
    '- Q: Put the rest in 0.0.6?', '  - (x) Yes', '  - ( ) Something else', '',
    '@ Mood: ( ) Calm (x) Content', '', '## Else', '', '- ( ) Not this one', '- ( ) Nor this',
  ].join('\n');
  assert.deepEqual(bars(render(md).body), [{ attrs: ' data-lines="3 4" data-questions="7 10 13"', value: '3', max: '5', name: 'Progress', count: '3 of 5' }]);
  const mixed = render('progress:[]\n\n- [x] a\n- ( ) b\n').body;
  assert.deepEqual(bars(mixed)[0].attrs, ' data-lines="2" data-questions="2"', 'a list of choices starts on its first item\'s line');
});

test('a bar with nothing to count is empty', () => {
  assert.deepEqual(bars(render('progress:[] done\n').body)[0], { attrs: ' data-lines=""', value: '0', max: '1', name: 'done', count: '0 of 0' });
});

test('it counts whatever a feature tags as done or not, without knowing which feature drew it', () => {
  const md = new MarkdownIt().use(progress).use(feature.late);
  md.core.ruler.before('progress_count', 'chores', (state) => {
    state.tokens.forEach((t) => {
      if (t.type === 'inline' && /^chore/.test(t.content)) t.children.push(Object.assign(new state.Token('text', '', 0), { content: '', meta: { done: /done/.test(t.content), line: t.map[0] } }));
    });
  });
  const body = md.render('progress:[] chores\n\n- chore done\n- chore\n- chore done\n');
  assert.deepEqual(bars(body), [{ attrs: ' data-lines="2 3 4"', value: '2', max: '3', name: 'chores', count: '2 of 3' }]);
});

test('on a slide, and in a record, it counts the boxes as the file has them', () => {
  const deck = slides('# One\n\n- [x] a\n\n---\n\nprogress:[] done\n\n- [x] b\n- [ ] c\n').slides;
  assert.equal(bars(deck[1].body)[0].count, '1 of 2', 'the slide\'s own');
  const record = '---\nopen-until: 2026-10-28 04:00\n---\n\nprogress:[] done\n\n- [x] a\n- [ ] b\n';
  assert.equal(bars(render(record, { now: new Date(2026, 9, 29).getTime() }).body)[0].count, '1 of 2');
});

test('in the preview, the bar fills as its boxes are ticked, before the page is drawn again', async () => {
  const p = preview();
  p.show(render('## Chores\n\nprogress:[] done\n\n- [ ] a\n- [ ] b\n- [x][ ] c\n\n## Else\n\n- [ ] d\n').body);
  const $ = (sel) => p.document.querySelector(sel);
  const click = (node) => node.dispatchEvent(new p.window.MouseEvent('click', { bubbles: true, cancelable: true }));
  const shows = () => [$('.progress progress').value, $('.progress-count').textContent];
  assert.deepEqual(shows(), [0, '0 of 3']);
  click($('input[data-line="4"]'));
  await settle();
  assert.deepEqual(shows(), [1, '1 of 3']);
  click($('.stage-box'));
  await settle();
  assert.deepEqual(shows(), [2, '2 of 3'], 'a staged box once it\'s full');
  click($('input[data-line="10"]'));
  await settle();
  assert.deepEqual(shows(), [2, '2 of 3'], 'not a box in another section');
});

test('in the preview, the bar fills as a choice is picked, in a list or a field, and a box beside a list\'s choice counts as its own', async () => {
  const p = preview();
  p.show(render('## Left\n\nprogress:[] done\n\n- [ ] a\n- ( ) b\n- ( ) c\n\n@ Mood: ( ) Calm ( ) Content\n', { lines: true }).body);
  const $ = (sel) => p.document.querySelector(sel);
  const click = (node) => node.dispatchEvent(new p.window.MouseEvent('click', { bubbles: true, cancelable: true }));
  const shows = () => [$('.progress progress').value, $('.progress-count').textContent];
  assert.deepEqual(shows(), [0, '0 of 3']);
  click($('input.choice-box'));
  await settle();
  assert.deepEqual(shows(), [1, '1 of 3'], 'a choice in the list');
  click($('input.task-box'));
  await settle();
  assert.deepEqual(shows(), [2, '2 of 3'], 'the box on the list\'s first line');
  const calm = $('.field input');
  calm.checked = true;
  calm.dispatchEvent(new p.window.Event('change', { bubbles: true }));
  await settle();
  assert.deepEqual(shows(), [3, '3 of 3'], 'a field\'s choice');
});

test('the bar is drawn in the page\'s colours, empty as empty in every browser, and the browser\'s own where colours are forced', () => {
  const css = readFileSync(new URL('./progress.css', import.meta.url), 'utf8');
  // Firefox drew an empty bar full in the dark theme from an accent-color (gh-248).
  assert.doesNotMatch(css, /accent-color:/);
  const drawn = /@media not \(forced-colors: active\) \{([\s\S]*)\n\}/.exec(css)?.[1] ?? '';
  assert.match(drawn, /\.progress progress \{[^}]*appearance: none;[^}]*background: var\(--gm-rule\);/);
  assert.match(drawn, /\.progress progress::-webkit-progress-bar \{ background: var\(--gm-rule\); \}/);
  assert.match(drawn, /\.progress progress::-webkit-progress-value \{ background: var\(--gm-accent\); \}/);
  assert.match(drawn, /\.progress progress::-moz-progress-bar \{ background: var\(--gm-accent\); \}/);
});

test('a choice picked whose words are a blank counts once the blank is written in, in a list, a field and an answer', () => {
  const md = (pick, field, answer) => render([
    'progress:[]', '',
    '- ( ) Yes', `- (x) [@ Something else${pick}]`, '',
    `@ Mood: ( ) Calm (x) [@ other${field}]`, '',
    'Q: Now?', `A: ( ) Yes (x) [@ Something else${answer}]`,
  ].join('\n')).body;
  assert.equal(bars(md('', '', ''))[0].count, '0 of 3', 'picked, but nothing written');
  assert.equal(bars(md(': later', ': tired', ': soon'))[0].count, '3 of 3');
  assert.match(md('', '', ''), /<ul data-answered="false"/);
});

test('in a row, a bar beside the words may shrink, so the words stay inside the row at phone width in Firefox too', () => {
  const css = readFileSync(new URL('./progress.css', import.meta.url), 'utf8');
  // Firefox kept the bar as wide as its own, and "326 of 1007 pages" ran past the card (gh-250).
  assert.match(css, /^\.row-rest > p > \.progress:first-child \{ flex: 1; min-width: 0; \}$/m);
  assert.match(css, /^\.row-rest > p > \.progress:first-child progress \{[^}]*min-width: 3em;/m, 'the bar itself keeps a little width');
});
