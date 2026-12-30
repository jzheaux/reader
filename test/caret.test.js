import { test } from 'node:test';
import assert from 'node:assert/strict';
import { app, globals } from './dom.js';

// The caret kept in view as a phone's keyboard leaves the editor less room (gh-344).

const ROW = 20;    // px, each row of the editor
const WIDE = 40;   // characters to a row, before a line wraps
const window = globals(app());
const { document } = window;
const editor = document.getElementById('editor');
editor.disabled = false;
editor.style.cssText = `line-height: ${ROW}px; padding: 0;`;

// Nothing's laid out, so a line wraps at WIDE characters, and a letter is on the row of it that says.
const rows = (text) => Math.max(1, Math.ceil(text.length / WIDE));
Object.defineProperty(window.HTMLDivElement.prototype, 'offsetHeight', { get() { return rows(this.textContent) * ROW; } });
window.HTMLDivElement.prototype.getBoundingClientRect = function box() { return { top: 0, height: rows(this.textContent) * ROW }; };
window.Range.prototype.getBoundingClientRect = function letter() { return { top: Math.floor(this.startOffset / WIDE) * ROW, height: ROW }; };
let tall = 300;
let wide = 400;
Object.defineProperties(editor, {
  clientWidth: { get: () => wide },
  clientHeight: { get: () => tall },
  scrollHeight: { get: () => editor.value.split('\n').reduce((n, line) => n + rows(line), 0) * ROW },
});
let resized;
globalThis.ResizeObserver = class { constructor(f) { resized = f; } observe() {} };
let touch = true;
window.matchMedia = (q) => ({ matches: touch && q === '(any-pointer: coarse)' });
globalThis.matchMedia = window.matchMedia;

const { wireSync } = await import('../static/app/sync.js');
wireSync();

const LINES = Array.from({ length: 20 }, (_, i) => `line ${i}`);
/** The editor at `scroll`, the caret at `caret`, then its room gone from 300 to `to`: where it's scrolled to. */
function shrink({ text = LINES.join('\n'), caret = text.length, scroll = 100, to = 120, width = 400 } = {}) {
  tall = 300;
  wide = 400;
  resized();
  editor.value = text;
  editor.focus();
  editor.setSelectionRange(caret, caret);
  editor.scrollTop = scroll;
  tall = to;
  wide = width;
  resized();
  return editor.scrollTop;
}

test('the caret\'s row stays in view as the editor gets shorter, and it isn\'t moved as it grows back', () => {
  assert.equal(shrink(), 20 * ROW + 6 - 120);
  tall = 300;
  resized();
  assert.equal(editor.scrollTop, 286);
});

test('in a line that wraps, it\'s the row of it the caret is in', () => {
  const text = `one\n${'x'.repeat(WIDE * 14)}`;
  assert.equal(shrink({ text, caret: 4 + WIDE * 9 + 5, scroll: 0 }), 11 * ROW + 6 - 120);
  assert.equal(shrink({ text, caret: 4 + WIDE * 2, scroll: 0 }), 0, 'in view still, so left');
});

test('it\'s left where it is with the caret scrolled away from, without the keyboard, or on no touch screen', () => {
  assert.equal(shrink({ caret: 0 }), 100);
  assert.equal(shrink({ caret: LINES.join('\n').length, scroll: 10 }), 10, 'below');
  touch = false;
  assert.equal(shrink(), 100);
  touch = true;
  tall = 300;
  resized();
  editor.blur();
  tall = 120;
  resized();
  assert.equal(editor.scrollTop, 100);
});
