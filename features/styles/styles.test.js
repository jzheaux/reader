import { test } from 'node:test';
import assert from 'node:assert/strict';
import { render } from '../../src/render.js';

test('[text]{…} styles a span with a color and fonts', () => {
  const { body } = render('[red *text*]{red} [x]{Blue times-new-roman monospace} `[y]{red}`\n');
  assert.match(body, /<span style="color: var\(--gm-red\)">red <em>text<\/em><\/span>/);
  assert.match(body, /<span class="font" style="color: var\(--gm-blue\); --font: 'times new roman', monospace">x<\/span>/);
  assert.match(body, /<code>\[y\]\{red\}<\/code>/);
});

test('::: styles every block until the closing :::', () => {
  const src = '::: red georgia\n# H\n\ntext\n- [ ] task\n\n| a | b |\n|---|--:|\n| 1 | 2 |\n\n---\n\n    [c]{red}\n\n~ aside\n:::\n\nafter\n\n:::\n';
  const { body } = render(src);
  const style = `class="font" style="color: var\\(--gm-red\\); --font: 'georgia'"`;
  assert.match(body, new RegExp(`<h1 class="font" id="h" style="color: var\\(--gm-red\\); --font: 'georgia'">H</h1>`));
  assert.match(body, new RegExp(`<p ${style}>text</p>`));
  assert.match(body, /<li class="font task" style="[^"]*"><input type="checkbox" class="task-box" data-line="4" [^>]*> <span id="words:\d+">task<\/span><\/li>/);
  assert.match(body, /<td class="font" style="text-align:right; color: var\(--gm-red\); --font: 'georgia'">2<\/td>/);
  assert.match(body, /<hr>/);
  assert.match(body, /<code>\[c\]\{red\}\n<\/code>/);
  // An aside is out before the styles are read (gh-305): the reader's own, not the block's.
  assert.match(body, /<summary>aside<\/summary>/);
  assert.match(body, /<p>after<\/p>\n<p>:::<\/p>/);
  assert.doesNotMatch(body, /[\uE000-\uE007]/);
});

test('nested ::: blocks take the innermost color and font first', () => {
  const { body } = render('::: red georgia\n::: blue\ninner\n:::\nouter\n:::\n');
  assert.match(body, /<p class="font" style="color: var\(--gm-blue\); --font: 'georgia'">inner<\/p>/);
  assert.match(body, /<p class="font" style="color: var\(--gm-red\); --font: 'georgia'">outer<\/p>/);
});

test('a span can hold a link, and a link a span', () => {
  const { body } = render('[see [x](https://x.test)]{red} and [[y]{blue}](https://y.test)\n');
  assert.match(body, /<span style="color: var\(--gm-red\)">see <a href="https:\/\/x\.test">x<\/a><\/span>/);
  assert.match(body, /<a href="https:\/\/y\.test"><span style="color: var\(--gm-blue\)">y<\/span><\/a>/);
});

test('an image, an escape, or braces that name nothing are not a span', () => {
  const { body } = render('![a]{red} \\[b]{red} [c]{} [d]{red!}\n');
  assert.doesNotMatch(body, /<span/);
});

test('a ::: block styles quotes, tasks, exchanges and fields inside it', () => {
  const { body } = render('::: red\n> quoted\n- [ ] task\nQ: asked\n\n@ Name: x\n:::\n');
  assert.match(body, /<blockquote>\n<p style="color: var\(--gm-red\)">quoted<\/p>/);
  assert.match(body, /<li class="task" style="color: var\(--gm-red\)"><input type="checkbox"/);
  assert.match(body, /<li class="qa qa-q" style="color: var\(--gm-red\)"(?: id="[A-Z]\d+")?><span class="qa-label">Q<\/span>asked<\/li>/);
  assert.match(body, /<p style="color: var\(--gm-red\)"><span class="field" data-line="5"/);
});

test('a ::: with nothing open stays as typed, and code inside a block is left alone', () => {
  const { body } = render(':::\n\n::: red\n```\ncode\n```\n    indented\n:::\n');
  assert.match(body, /<p>:::<\/p>/);
  assert.match(body, /<pre><code>code\n<\/code><\/pre>/);
  assert.match(body, /<pre><code>indented\n<\/code><\/pre>/);
});

test('an aside in a ::: block is the reader\'s own, not styled with it (gh-305)', () => {
  const { body } = render('::: red\nA line.\n~ aside\n:::\n');
  assert.match(body, /<summary>aside<\/summary>/);
  assert.match(body, /<p style="color: var\(--gm-red\)">A line\.<\/p>/);
});

test('the stylesheet comes with the feature', () => {
  assert.match(render('x\n').css, /\.font \{ font-family: var\(--font\), var\(--gm-face\); \}/);
});

test('a line in a ::: block can open with bold or italics around punctuation', () => {
  const { body } = render('::: gray\n**[a](b)** x\n\n**"quoted"** y\n\n*(aside)* z\n\n- **[c](d)** w\n\n| **[e](f)** |\n|---|\n:::\n');
  assert.match(body, /<p style="color: var\(--gm-slate\)"><strong><a href="b">a<\/a><\/strong> x<\/p>/);
  assert.match(body, /<p style="color: var\(--gm-slate\)"><strong>“quoted”<\/strong> y<\/p>/);
  assert.match(body, /<p style="color: var\(--gm-slate\)"><em>\(aside\)<\/em> z<\/p>/);
  assert.match(body, /<li style="color: var\(--gm-slate\)"><strong><a href="d">c<\/a><\/strong> w<\/li>/);
  assert.match(body, /<th style="color: var\(--gm-slate\)"><strong><a href="f">e<\/a><\/strong><\/th>/);
  assert.doesNotMatch(body, /\*|[\uE000-\uE007]/);
});

test('inside a ::: block, a glossary, displayed math and callouts are still themselves', () => {
  const { body } = render('::: red\n!slab: similar layers of abstraction\n!OK: fine\n\nmath:[a >> b]\n\n```\na <1>\n```\n<1> the first\n:::\n');
  assert.doesNotMatch(body, /[\uE000-\uF8FF]/);
  assert.match(body, /<div class="def" style="color: var\(--gm-red\)">\n<dt class="def-term">slab<\/dt>\n<dd class="def-meaning">similar layers of abstraction<\/dd>/);
  assert.match(body, /<div class="def" style="color: var\(--gm-red\)">\n<dt class="def-term">OK<\/dt>/);
  assert.match(body, /<p class="math-display" style="color: var\(--gm-red\)">/);
  assert.match(body, /<ol class="callout-notes">\n<li data-callout="1"[^>]*><span class="callout" data-n="1"><\/span><span>the first<\/span><\/li>/);
});

test('braces after a list item\'s bullet and box style the whole item, its box included', () => {
  const { body } = render('- ( ) {bg-lemonchiffon} **High** · excited\n  @ Closest word: ( ) Happy ( ) Joyful\n- [ ] {red  monospace} task\n- {Navy} plain\n- [x][ ][ ] {gray} onion\n\n1) [ ] {bg-lavender} a step\n');
  assert.match(body, /<li class="bg task" style="--bg: lemonchiffon"><input type="radio" class="choice-box"[^>]* data-on="- \(x\) \{bg-lemonchiffon\} \*\*High\*\* · excited" data-off="- \( \) \{bg-lemonchiffon\} \*\*High\*\* · excited" aria-labelledby="words:\d+"> <span id="words:\d+"><strong>High<\/strong> · excited<\/span>\n<span class="field"/);
  assert.match(body, /<li class="font task" style="color: var\(--gm-red\); --font: monospace"><input type="checkbox"[^>]* data-on="- \[x\] \{red {2}monospace\} task"[^>]*> <span id="words:\d+">task<\/span><\/li>/);
  assert.match(body, /<li style="color: var\(--gm-blue\)">plain<\/li>/);
  assert.match(body, /<li class="task staged" style="color: var\(--gm-slate\)">.*data-lines="\[&quot;- \[ \]\[ \]\[ \] \{gray\} onion&quot;.*aria-label="1 of 3"|<li class="task staged" style="color: var\(--gm-slate\)"><button[^>]*aria-label="1 of 3"[^>]*data-lines="\[&quot;- \[ \]\[ \]\[ \] \{gray\} onion&quot;/);
  assert.match(body, /<li class="bg task step" style="--bg: lavender" data-n="1"[^>]*><input type="checkbox"[^>]* data-on="1\) \[x\] \{bg-lavender\} a step"[^>]*> <span id="words:\d+">a step<\/span><\/li>/);
  assert.doesNotMatch(body.replace(/data-[a-z]+="[^"]*"/g, ''), /\{|[\uE000-\uE009]/);
});

test('braces that aren\'t all style names, or aren\'t right after an item\'s bullet and box, stay as typed', () => {
  const src = '- {placeholder} a\n- {red georgia} b\n- [c]{red} d\n- {red}e\n- f {red}\n- [ ] g {red}\n- h\n  {red} i\n\n{red} j\n\n    - {red} k\n\n- `{red} l`\n';
  const { body } = render(src);
  assert.match(body, /<li>\{placeholder\} a<\/li>/);
  assert.match(body, /<li>\{red georgia\} b<\/li>/);
  assert.match(body, /<li><span style="color: var\(--gm-red\)">c<\/span> d<\/li>/);
  assert.match(body, /<li>\{red\}e<\/li>/);
  assert.match(body, /<li>f \{red\}<\/li>/);
  assert.match(body, /> <span id="words:\d+">g \{red\}<\/span><\/li>/);
  assert.match(body, /<li>h\n\{red\} i<\/li>/);
  assert.match(body, /<p>\{red\} j<\/p>/);
  assert.match(body, /<pre><code>- \{red\} k\n<\/code><\/pre>/);
  assert.match(body, /<li><code>\{red\} l<\/code><\/li>/);
  assert.doesNotMatch(body, /<li [^>]*style=|[\uE000-\uE009]/);
});

test('braces after whatever leads an item, a box, a date, a blank, or more than one, style it, whichever feature drew them (gh-291)', () => {
  const { body } = render('- date:2026-11-10[] {red} Buy milk\n- [ ] date:2026-11-10[] {red} Both\n- [@ m] {red} n\n- [x][ ] {red} staged\n');
  assert.equal(body.match(/<li [^>]*style="color: var\(--gm-red\)"/g).length, 4);
  assert.doesNotMatch(body.replace(/<[^>]*>/g, ''), /\{red\}|[\uE000-\uE009]/, 'none is left in the words');
});

test('braces alone after an item\'s bullet style the whole item, its words under it; a heading\'s stay as typed (gh-219)', () => {
  const { body } = render('- {red}\n  Words under it.\n\n  And more.\n\n## {blue}\n');
  assert.match(body, /<li style="color: var\(--gm-red\)">\s*<p>Words under it\.<\/p>\s*<p>And more\.<\/p>/);
  assert.match(body, /<h2[^>]*>\{blue\}<\/h2>/);
});

test('an item\'s own color wins over its ::: block\'s, whose font still comes after', () => {
  const { body } = render('::: gray georgia\n- {blue} mine\n- theirs\n:::\n');
  assert.match(body, /<li class="font" style="color: var\(--gm-blue\); --font: 'georgia'">mine<\/li>/);
  assert.match(body, /<li class="font" style="color: var\(--gm-slate\); --font: 'georgia'">theirs<\/li>/);
});

test('bg- and a color name is a background: a span\'s, a ::: block\'s round all of it, an item\'s', () => {
  const { body } = render('[marked]{bg-Yellow darkred} [x]{bg-nothing}\n\n::: bg-aliceblue slategray\none\n\n::: bg-honeydew\ntwo\n:::\n:::\n\n- {bg-mistyrose} item\n');
  assert.match(body, /<span class="gm-own bg" style="--own: darkred; color: var\(--gm-own\); --bg: yellow">marked<\/span>/);
  assert.match(body, /<span class="font" style="--font: 'bg nothing'">x<\/span>/);
  assert.match(body, /<div class="bg" style="--bg: aliceblue">\n<p class="gm-own" style="--own: slategray; color: var\(--gm-own\)">one<\/p>\n<div class="bg" style="--bg: honeydew">\n<p class="gm-own" style="--own: slategray; color: var\(--gm-own\)">two<\/p>\n<\/div>\n<\/div>/);
  assert.match(body, /<li class="bg" style="--bg: mistyrose">item<\/li>/);
  assert.doesNotMatch(body, /[\uE000-\uE009]|:::/);
});

test('in a layout, a background tints each of its cells', () => {
  const { body } = render('::: grid 2 bg-lavender\n- a\n- b\n:::\n');
  assert.match(body, /<div class="grid grid-items" style="--grid: 2"[^>]*>\n<ul>\n<li class="bg" style="--bg: lavender">a<\/li>\n<li class="bg" style="--bg: lavender">b<\/li>/);
});

test('a background is kept readable, its ground told to a card as --item-bg, and outlined in the system\'s colours', () => {
  const { css } = render('x\n');
  assert.match(css, /\.bg \{ --item-bg: var\(--bg\); background: var\(--item-bg\); \}/);
  assert.match(css, /--item-bg: oklch\(from var\(--bg\) clamp\(var\(--gm-bg-l-min\), l, var\(--gm-bg-l-max\)\) min\(c, var\(--gm-bg-c-max\)\) h\)/);
  assert.match(css, /li:not\(\.bg\) \{ --item-bg: initial; \}/);
  assert.match(css, /li\.bg \{ --card-bg: var\(--item-bg\); \}/);
  assert.match(css, /@media \(forced-colors: active\) \{\n {2}\.bg \{ border: 1px solid CanvasText; \}/);
});

test('uppercase sets a span, a ::: block, a list item and a heading in capitals, keeping the words as written', () => {
  const src = "[Today's prompt]{uppercase}: why?\n\n::: uppercase red\nlabel\n:::\n\n- [ ] {uppercase} Walk\n\n## {uppercase} Ways to embrace today\n\n## [ ] {Uppercase navy} Done\n";
  const { body } = render(src);
  assert.match(body, /<span class="uppercase">Today’s prompt<\/span>: why\?/);
  assert.match(body, /<p class="uppercase" style="color: var\(--gm-red\)">label<\/p>/);
  assert.match(body, /<li class="uppercase task"><input type="checkbox"[^>]* data-on="- \[x\] \{uppercase\} Walk"[^>]*> <span id="words:\d+">Walk<\/span><\/li>/);
  assert.match(body, /<h2 class="uppercase" id="ways-to-embrace-today">Ways to embrace today<\/h2>/);
  assert.match(body, /<h2 class="uppercase task-heading" id="done" style="color: var\(--gm-blue\)" aria-labelledby="section-\d+"><span class="section-title" id="section-\d+">Done<\/span><button type="button" class="section-done"[^>]* aria-label="Done"[^>]*><\/button><\/h2>/);
  assert.doesNotMatch(body, /\{uppercase\}<|>\{|--font: 'uppercase'/i);
});

test('braces after a heading\'s #s that aren\'t all style names stay as typed', () => {
  const { body } = render('## {foo} bar\n\n## a {uppercase} b\n');
  assert.match(body, /<h2 id="foo-bar">\{foo\} bar<\/h2>/);
  assert.match(body, /<h2 id="a-uppercase-b">a \{uppercase\} b<\/h2>/);
});

test('a color named on text reads as text, light or dark: a common name in the family\'s hue, any other held as light or dark as the page needs (gh-173)', () => {
  const { body } = render('[gold words]{gold}, [navy words]{navy} and [light words]{lightgreen}\n');
  assert.match(body, /<span style="color: var\(--gm-amber\)">gold words<\/span>/);
  assert.match(body, /<span style="color: var\(--gm-blue\)">navy words<\/span>/);
  // Not in the family: its own hue, through --gm-own (src/columns.css).
  assert.match(body, /<span class="gm-own" style="--own: lightgreen; color: var\(--gm-own\)">light words<\/span>/);
});

test('braces right after a link, a date, a scheme\'s link or a blank style only it, whichever feature drew it (gh-303)', () => {
  const { body } = render('Due date:2026-11-10[]{red}, rfc:2616[]{red}, [the plan](plan.md){red}, [@ milk: two]{blue} and [x](y.md){circle}.\n');
  assert.match(body, /Due <span style="color: var\(--gm-red\)"><time class="date"[^>]*>November 10, 2026<\/time><\/span>, /);
  assert.match(body, /<span style="color: var\(--gm-red\)"><a href="https:\/\/www.rfc-editor.org\/rfc\/rfc2616.html">RFC 2616<\/a><\/span>, /);
  assert.match(body, /<span style="color: var\(--gm-red\)"><a href="plan.md">the plan<\/a><\/span>, /);
  assert.match(body, /<span style="color: var\(--gm-blue\)"><span class="field field-inline"[^]*?<\/span><\/span><\/span> and /);
  assert.match(body, /<span class="mk mk-circle" role="mark"><a href="y.md">x<\/a><\/span>\./);
  assert.doesNotMatch(body.replace(/data-text="[^"]*"/g, ''), /\{(red|blue|circle)\}/, 'the braces gone, but from the line as written');
});

test('braces after a space, with a word styles doesn\'t know, or after words or code, stay as typed', () => {
  const { body } = render('[a](a.md) {red}, [b](b.md){sic}, *c*{red}, `d`{red} and e{red}.\n');
  assert.match(body, /<a href="a.md">a<\/a> \{red\}, <a href="b.md">b<\/a>\{sic\}, <em>c<\/em>\{red\}, <code>d<\/code>\{red\} and e\{red\}\./);
});
