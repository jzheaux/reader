import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readBackground, liftBackground } from '../src/background.js';
import { withDate } from '../src/dates.js';
import { readNotes } from '../src/pacing.js';
import { liftTransition } from '../src/transition.js';

// Each took time by the square of its length, as one pattern tried from
// every place in it: most of a minute or more at this one.
const LONG = 400000;
const soon = (what, run) => {
  const t0 = performance.now();
  run();
  const ms = performance.now() - t0;
  assert.ok(ms < 2000, `${what}: ${Math.round(ms)} ms`);
};

test('a long line made to be slow to read isn\'t', () => {
  const gap = '\t'.repeat(LONG);
  soon('date', () => assert.equal(withDate(`---\ndate: "${gap}x\n---\n`, '2026-11-03'), '---\ndate: 2026-11-03\n---\n'));
  // A line separator, which `.` stops at, has a pattern try again.
  for (const line of [`date:${gap}\u2028`, `date:${gap}x\u2028`]) {
    const text = `---\ndate: 2026-10-30\n${line}\n---\n`;
    soon('date, and a line separator', () => assert.equal(withDate(text, '2026-10-30'), text));
  }
  for (const [name, lift] of [['background', liftBackground], ['transition', liftTransition], ['time', readNotes]]) {
    soon(`${name}, and a line separator`, () => lift(`${name}:${gap}\u2028`));
  }
  soon('background', () => assert.equal(readBackground(`${'.gif#'.repeat(LONG / 5)} x`), null));
  for (const [name, lift] of [['background', liftBackground], ['transition', liftTransition], ['time', readNotes]]) {
    soon(`${name}:`, () => assert.equal(lift(`${name}:x${gap}x`).notes, `${name}:x${gap}x`));
  }
});
