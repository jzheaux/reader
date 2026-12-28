import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { findBrowser } from '../../src/browser.js';
import { render } from '../../src/render.js';
import { browserTests } from './browser.js';

/** A page in the browser reader finds, showing `src` as an export does. */
async function show(t, src) {
  const browser = await chromium.launch({ executablePath: findBrowser() });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 600, height: 480 } });
  const { css, body } = render(src);
  await page.setContent(`<!doctype html><style>${css}</style>${body}`);
  return page;
}

test('list choices take a 24px press at the same height as checkboxes', { skip: browserTests(), timeout: 120000 }, async (t) => {
  const page = await show(t, [
    '- ( ) **Yes**', '- (x) **No**', '- [ ] **Task**', '', '---', '',
    '- ( ) **Yes**', '', '- (x) **No**', '', '- [ ] **Task**',
  ].join('\n'));
  const choices = await page.evaluate(() => [...globalThis.document.querySelectorAll('li.task .choice-box')].map((radio) => {
    const item = radio.closest('li');
    const task = item.parentElement.querySelector('.task-box').closest('li');
    const hit = radio.getBoundingClientRect();
    const row = item.getBoundingClientRect();
    const taskRow = task.getBoundingClientRect();
    const words = item.querySelector('strong').getBoundingClientRect();
    const taskWords = task.querySelector('strong').getBoundingClientRect();
    const corners = [[hit.left + 1, hit.top + 1], [hit.right - 1, hit.top + 1],
      [hit.left + 1, hit.bottom - 1], [hit.right - 1, hit.bottom - 1]];
    return {
      size: [hit.width, hit.height],
      rowHeight: row.height, taskHeight: taskRow.height,
      wordsX: words.left, taskWordsX: taskWords.left,
      wordsY: words.top - row.top, taskWordsY: taskWords.top - taskRow.top,
      cornersHit: corners.every(([x, y]) => globalThis.document.elementFromPoint(x, y) === radio),
    };
  }));
  assert.equal(choices.length, 4);
  for (const choice of choices) {
    assert.ok(choice.size.every((size) => size >= 24), '24px-wide and 24px-tall target');
    assert.ok(choice.cornersHit, 'the target takes a press near every corner');
    assert.equal(choice.rowHeight, choice.taskHeight, 'words keep their line height');
    assert.ok(Math.abs(choice.wordsX - choice.taskWordsX) <= 1, 'words keep their horizontal position');
    assert.equal(choice.wordsY, choice.taskWordsY, 'words keep their baseline');
  }
});

/** The contrast between two colours, each `[r, g, b]`, as WCAG has it. */
function contrast(a, b) {
  const light = (rgb) => {
    const [r, g, bl] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test('a picked choice, and the ring round one the keyboard is on, stand out from the page', { skip: browserTests(), timeout: 120000 }, async (t) => {
  const page = await show(t, '- ( ) Yes\n- (x) No\n');
  await page.keyboard.press('Tab');
  // What's drawn, read from a picture of it: its corner, its middle, and the ring, 9px left of the middle.
  const png = (await page.locator('.choice-box:checked').screenshot()).toString('base64');
  const [paper, dot, ring] = await page.evaluate(async (data) => {
    const image = new globalThis.Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = globalThis.document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const mid = Math.floor(image.height / 2);
    return [[0, 0], [mid, mid], [mid - 9, mid]].map(([x, y]) => [...ctx.getImageData(x, y, 1, 1).data].slice(0, 3));
  }, png);
  assert.ok(contrast(dot, paper) >= 3, `the dot, ${dot} on ${paper}`);
  assert.ok(contrast(ring, paper) >= 3, `the ring, ${ring} on ${paper}`);
});
