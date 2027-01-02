import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { openBrowser } from '../src/browser.js';

const READER = path.join(import.meta.dirname, '..', 'bin', 'reader.js');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

function dir(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'reader-export-'));
  for (const [name, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), body);
  }
  return root;
}

const reader = (cwd, ...args) => promisify(execFile)(process.execPath, [READER, 'export', ...args], { cwd });

test('export saves each document beside itself, its images inside it', async () => {
  const root = dir({ 'a.md': '# A\n\n![](pic.png)\n', 'deck/b.md': '# B\n', 'pic.png': PNG });
  const { stdout, stderr } = await reader(root, 'a.md', 'deck/b.md', '--no-draw');
  assert.match(stdout, /a\.md -> a\.html/);
  assert.match(stdout, /deck\/b\.md -> deck\/b\.html/);
  assert.equal(stderr, '');
  assert.match(fs.readFileSync(path.join(root, 'a.html'), 'utf8'), /src="data:image\/png;base64,/);
  assert.match(fs.readFileSync(path.join(root, 'deck', 'b.html'), 'utf8'), /<title>b<\/title>/);
});

test('a comment in a file the page reads, such as a puzzle\'s board, isn\'t saved with the page', async () => {
  const root = dir({
    'a.md': '# A\n\n```maze one.maze\n```\n',
    'one.maze': '#####\n#A B#\n#####\n<!-- too easy for Maria -->\n',
  });
  await reader(root, 'a.md', '--no-draw');
  const html = fs.readFileSync(path.join(root, 'a.html'), 'utf8');
  assert.ok(html.includes('#A B#'), 'the board is');
  assert.ok(!html.includes('too easy for Maria'));
});

test('a link to a document saved with this one goes to its page, and others stay', async () => {
  const root = dir({
    'a.md': '[b](deck/b.md) [part](deck/b.md#x) [c](c.md) [web](https://example.com/d.md)\n',
    'deck/b.md': '[back](../a.md)\n',
    'c.md': '# C\n',
  });
  await reader(root, 'a.md', 'deck/b.md', '--no-draw');
  const a = fs.readFileSync(path.join(root, 'a.html'), 'utf8');
  assert.match(a, /href="deck\/b\.html">b</);
  assert.match(a, /href="deck\/b\.html#x">part</);
  assert.match(a, /href="c\.md">c</);
  assert.match(a, /href="https:\/\/example\.com\/d\.md">web</);
  assert.match(fs.readFileSync(path.join(root, 'deck', 'b.html'), 'utf8'), /href="\.\.\/a\.html">back</);
});

test('a link to a heading is an anchor on the exported page, in it or in another saved with it (gh-244)', async () => {
  const root = dir({
    'a.md': 'See [the plan](#the-plan) and [its budget](b.md#this-year).\n\n## The plan\n',
    'b.md': '# Budget\n\n## This year\n',
  });
  await reader(root, 'a.md', 'b.md', '--no-draw');
  const a = fs.readFileSync(path.join(root, 'a.html'), 'utf8');
  assert.match(a, /href="#the-plan">the plan</);
  assert.match(a, /<h2 id="the-plan">The plan<\/h2>/);
  assert.match(a, /href="b\.html#this-year">its budget</);
  assert.match(fs.readFileSync(path.join(root, 'b.html'), 'utf8'), /<h2 id="this-year">This year<\/h2>/);
});

test('export says which images it could not find', async () => {
  const root = dir({ 'a.md': '![](gone.png)\n![](https://example.com/x.png)\n' });
  const { stderr } = await reader(root, 'a.md', '--out', 'elsewhere.html', '--no-draw');
  assert.match(stderr, /a\.md: no gone\.png, so it's left as a link/);
  assert.doesNotMatch(stderr, /example\.com/);
  assert.match(fs.readFileSync(path.join(root, 'elsewhere.html'), 'utf8'), /src="gone\.png"/);
  assert.ok(!fs.existsSync(path.join(root, 'a.html')));
});

test('export refuses what it cannot save', async () => {
  const root = dir({ 'a.md': '', 'b.md': '', 'doc.pdf': '' });
  await assert.rejects(reader(root, 'gone.md'), /no such file: gone\.md/);
  await assert.rejects(reader(root, 'doc.pdf'), /not a document/);
  await assert.rejects(reader(root, '../x.md'), /isn't under/);
  await assert.rejects(reader(root, 'a.md', 'b.md', '--out', 'x.html'), /--out is for one document/);
  await assert.rejects(reader(root), /which document/);
});

test('export replaces a link where its page goes, and leaves what it pointed at alone', async () => {
  const root = dir({ 'repo/deck.md': '# Deck\n', 'victim/important.txt': 'keep me' });
  fs.symlinkSync(path.join('..', 'victim', 'important.txt'), path.join(root, 'repo', 'deck.html'));
  await reader(path.join(root, 'repo'), 'deck.md', '--no-draw');
  assert.equal(fs.readFileSync(path.join(root, 'victim', 'important.txt'), 'utf8'), 'keep me');
  assert.ok(fs.lstatSync(path.join(root, 'repo', 'deck.html')).isFile());
  assert.match(fs.readFileSync(path.join(root, 'repo', 'deck.html'), 'utf8'), /<title>deck<\/title>/);
  assert.deepEqual(fs.readdirSync(path.join(root, 'repo')).sort(), ['deck.html', 'deck.md']);
});

test('a deck is saved as its pages, without its notes, each a numbered sheet on paper', async () => {
  const root = dir({ 'deck.md': '---\ntitle: Packet\ntype: workbook\nbackground: navy\n---\n\n# One\n\n<!-- a note -->\n\ntext\n*Page 1*\n---\n\n# Two\n\n<!-- background: none -->\n' });
  await reader(root, 'deck.md', '--no-draw');
  const html = fs.readFileSync(path.join(root, 'deck.html'), 'utf8');
  assert.match(html, /<title>Packet<\/title>/);
  const pages = [...html.matchAll(/<div class="gm-page">\n([\s\S]*?)\n<\/div>\n(?=<div class="gm-page">|<script|<\/body>)/g)].map((m) => m[1]);
  assert.equal(pages.length, 2);
  // The --- under a line of text ends the page; it doesn't underline it.
  assert.match(pages[0], /^<div class="gm-bg" style="background-color: navy"><\/div>\n<div class="gm-doc">[\s\S]*<h1 id="one">One<\/h1>\n<p>text\n<em>Page 1<\/em><\/p>/);
  assert.match(pages[1], /^<div class="gm-doc">[\s\S]*<h1 id="two">Two<\/h1>/);
  assert.doesNotMatch(html.slice(html.indexOf('<body>')), /a note|gm-masthead|data-line/);
  assert.match(html, /@media print \{\n {2}\.gm-page \{ page: numbered; \}\n {2}\.gm-page \+ \.gm-page \{ border-top: none; break-before: page; \}/);
  // A dark deck prints in the light colours, and the bounds that keep an
  // author's own colour readable print with them (#172).
  assert.match(html, /:root\.gm-dark \{ [^}]*--gm-own-l-min: 0;[^}]*--gm-own-l-max: 0\.5;[^}]*--gm-own-c-max: 0\.4;/);
  assert.match(html, /@page numbered \{\n {2}@bottom-center \{\n {4}content: counter\(page\);/);
});

test('a document with --- between its parts is saved whole, masthead and all', async () => {
  const root = dir({ 'day.md': '---\ntitle: Day one\nrequires: reader 0.0.3\n---\n\n# Keynote\n\n<!-- a note -->\n\n---\n\n# Lunch\n' });
  await reader(root, 'day.md', '--no-draw');
  const html = fs.readFileSync(path.join(root, 'day.html'), 'utf8');
  assert.match(html, /gm-masthead[\s\S]*Day one[\s\S]*reader 0\.0\.3/);
  assert.match(html, /Keynote[\s\S]*<hr>[\s\S]*Lunch/);
  assert.doesNotMatch(html, /class="gm-page"|@page numbered \{ size/);
});

test('an exported page says until when it could be edited, with no count down, or that it no longer can, its boxes shut', async () => {
  const form = (until) => `---\nopen-until: ${until}\n---\n\n- [ ] a\n\n@ Name {e.g. Ada}:\n`;
  const root = dir({ 'open.md': form('2999-01-01 09:30'), 'shut.md': form('2000-01-01') });
  await reader(root, 'open.md', 'shut.md', '--no-draw');
  const open = fs.readFileSync(path.join(root, 'open.html'), 'utf8');
  assert.match(open, />Editable Until 9:30 on 1 January 2999<span class="open-until-away"><\/span></);
  assert.match(open, /<input type="checkbox" class="task-box"(?![^>]*disabled)[^>]*>/, 'a box ticks there, unsaved, as on any exported page');
  const shut = fs.readFileSync(path.join(root, 'shut.html'), 'utf8');
  assert.match(shut, /aria-label="No Longer Editable. Closed at the end of 1 January 2000"[^>]*>No Longer Editable</);
  assert.match(shut, /<input type="checkbox" class="task-box"[^>]* disabled>/);
  assert.doesNotMatch(shut, /data-hint="/);
});

test('slides print across the sheet, a workbook down it, unless print: says', async () => {
  const root = dir({
    'talk.md': '---\ntype: slides\n---\n\n# One\n\n---\n\n# Two\n',
    'packet.md': '---\ntype: workbook\n---\n\n# One\n\n<!-- a note -->\n\n---\n\n# Two\n',
    'turned.md': '---\ntype: workbook\nprint: Landscape\n---\n\n# One\n\n---\n\n# Two\n',
  });
  await reader(root, 'talk.md', 'packet.md', 'turned.md', '--no-draw');
  const size = (name) => /@page numbered \{ size: (\w+); \}/.exec(fs.readFileSync(path.join(root, name), 'utf8'))?.[1];
  assert.equal(size('talk.html'), 'landscape');
  assert.equal(size('packet.html'), 'portrait');
  assert.equal(size('turned.html'), 'landscape');
});

test('an exported page runs only its own script', async () => {
  const root = dir({ 'deck.md': '---\nbackground: navy\n---\n\n# One\n' });
  await reader(root, 'deck.md', '--no-draw');
  const html = fs.readFileSync(path.join(root, 'deck.html'), 'utf8');
  const policy = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)">/)?.[1];
  assert.ok(policy, 'no policy');
  assert.match(policy, /default-src 'none'/);
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.equal(scripts.length, 1);
  // The preview frame's own inking, by contrast (static/ink.js).
  assert.equal(scripts[0], `${fs.readFileSync(path.join(import.meta.dirname, '..', 'static', 'ink.js'), 'utf8')}Ink.set();\n`);
  const hash = crypto.createHash('sha256').update(scripts[0]).digest('base64');
  assert.match(policy, new RegExp(`script-src 'sha256-${hash.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}'`));
});

test('a document that is not a deck is saved whole', async () => {
  const root = dir({ 'a.md': '# A\n\ntext\n' });
  await reader(root, 'a.md', '--no-draw');
  const html = fs.readFileSync(path.join(root, 'a.html'), 'utf8');
  assert.match(html, /<header class="gm-masthead">/);
  assert.doesNotMatch(html, /gm-page/);
});

test('a browser that can\'t start is an error, not a wait', { timeout: 10000 }, async () => {
  await assert.rejects(openBrowser(path.join(os.tmpdir(), 'no-such-browser'), 'http://127.0.0.1:1/'), /ENOENT/);
});
