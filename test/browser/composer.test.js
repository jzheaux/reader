/* global document, window */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createContent } from '../../src/content.js';
import { createReviews } from '../../src/review.js';
import { findBrowser } from '../../src/browser.js';
import { browserTests } from './browser.js';

// The page drawn again under someone still writing (gh-327): what a hand
// does, a press held as long as one, the next thing typed at once, needs a
// real browser's focus and timing. In Chrome, as the rest are, or, with
// Playwright's own browsers installed, in the one `READER_BROWSER` names
// (`firefox`, `webkit`).

const ROOT = path.join(import.meta.dirname, '..', '..');
const ENGINE = process.env.READER_BROWSER ?? 'chromium';
const MAC = process.platform === 'darwin';
const WRITE = MAC ? 'Meta+Enter' : 'Control+Enter';
const TAB = ENGINE === 'webkit' && MAC ? 'Alt+Tab' : 'Tab';
const skip = browserTests();

const STORY = `---
title: Story
reviewer j: Josh
reviewer m: Maria
---

One: the dog ran.

Two: it was fast.
~m [ ] Was it?

@ Your name:

- [ ] A box to tick

- ( ) Yes
- ( ) No

Three: the end.

Four: a coda.
~m [ ] Needed?

Five: that's all.
`;
// The same page for Maria, its threads the writer's.
const BRANCH = STORY.replaceAll('~m [ ]', '~j').replace('reviewer m: Maria\n', 'reviewer m: Maria\nmode: commenting, filling\nbranch-of: story.md@aaaaaaaaaaaa\nlive-until: 2099-01-01\n');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let dir;
let browser;
let reader;
let url;

before(async () => {
  if (skip) return;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reader-composer-'));
  fs.writeFileSync(path.join(dir, 'gitconfig'), '[user]\n\tname = Josh\n');
  fs.mkdirSync(path.join(dir, 'notes'));
  reader = spawn(process.execPath, [path.join(ROOT, 'bin', 'reader.js'), path.join(dir, 'notes'), '--port', '0', '--no-browser'], { env: { ...process.env, GIT_CONFIG_GLOBAL: path.join(dir, 'gitconfig') } });
  url = await new Promise((resolve, reject) => {
    let out = '';
    const hear = (d) => {
      out += d;
      const at = /http:\/\/\S+/.exec(out)?.[0];
      if (at) resolve(at.replace(/\/$/, ''));
    };
    reader.stdout.on('data', hear);
    reader.stderr.on('data', hear);
    reader.on('exit', () => reject(new Error(`reader stopped: ${out}`)));
  });
  const playwright = await import('playwright');
  browser = await playwright[ENGINE].launch(ENGINE === 'chromium' ? { executablePath: findBrowser() } : {});
});
after(async () => {
  await browser?.close();
  reader?.kill();
  if (dir) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

const file = (name) => path.join(dir, 'notes', name);
const text = (name) => fs.readFileSync(file(name), 'utf8').split('---\n').slice(2).join('---\n');
/** `check()` once it's true, or what it was at the end of three seconds. */
async function until(check) {
  for (let i = 0; i < 60; i++) {
    const now = await check();
    if (now) return now;
    await sleep(50);
  }
  return check();
}
let made = 0;

/** A page of `where`, `{ page, on, said }`: `on` what's written on, and `said()` the file, or what the page keeps of it. */
async function open(t, where, options = {}) {
  const context = await browser.newContext({ viewport: { width: 1500, height: 950 }, ...options });
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  t.after(() => assert.deepEqual(errors, [], 'no script fails'));
  const name = `story${++made}.md`;
  if (where === 'Edit' || where === 'Work') {
    fs.writeFileSync(file(name), STORY);
    await page.goto(`${url}/read/${name}`);
    const on = page.frameLocator('#preview');
    await on.locator('.gm-reply-add').first().waitFor();
    if (where === 'Work') {
      if (options.isMobile) await page.locator('#workBtn').tap();
      else await page.locator('#workBtn').click();
      await sleep(500);
    }
    return { page, on, name, said: () => text(name), body: (await (await page.$('#preview')).contentFrame()) };
  }
  const branch = `story${made}.maria.md`;
  fs.writeFileSync(file(branch), BRANCH);
  if (where === 'live') {
    const res = await fetch(`${url}/api/live-link`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: branch }) });
    await page.goto((await res.json()).url);
  } else {
    const { html } = await createReviews(createContent(path.join(dir, 'notes'))).exportCopy(branch, { writer: 'Josh' });
    const copy = path.join(dir, `copy${made}.html`);
    fs.writeFileSync(copy, html);
    await page.goto(pathToFileURL(copy).href);
  }
  await page.locator('.rv-bar').waitFor();
  await page.locator('.gm-compose-add').waitFor({ state: 'attached' });
  // A copy has no file yet: what the page shows is read, a line to each thing on it.
  const shown = () => page.evaluate(() => [...document.querySelectorAll('.gm-pair')].map((p) => p.innerText.replace(/\s*\n\s*/g, '\n')).join('\n'));
  return { page, on: page, name: branch, body: page.mainFrame(), said: where === 'live' ? () => text(branch) : shown };
}

/** The line that starts `start`, and the button beside it pressed. */
async function beside({ on, page }, start) {
  const line = on.locator('.gm-speaker [data-line]', { hasText: start }).last();
  await line.hover();
  await on.locator('.gm-compose-add').click();
  await on.locator('.gm-composer textarea').waitFor();
  return page;
}
/** A press as a hand makes one: held for a tenth of a second. */
async function press(page, locator, { left = false } = {}) {
  const box = await locator.boundingBox();
  await page.mouse.move(box.x + (left ? 6 : box.width / 2), box.y + box.height / 2, { steps: 3 });
  await page.mouse.down();
  await sleep(100);
  await page.mouse.up();
  // As soon as a hand could be on a key.
  await sleep(50);
}
const thread = (p, words) => p.on.locator('.gm-aside-cell[data-thread]', { hasText: words });
const focused = (p) => p.body.evaluate(() => {
  const a = document.activeElement;
  return a === document.body ? 'nothing' : a.getAttribute('aria-label') ?? a.type ?? a.tagName;
});

for (const where of ['Edit', 'Work', 'live', 'copy']) {
  const opts = { skip, timeout: 60000 };

  test(`${where}: a reply started by leaving an aside unwritten goes in the thread it was started on, whole`, opts, async (t) => {
    const p = await open(t, where);
    await beside(p, 'One: the dog');
    await p.page.keyboard.type('about one');
    await press(p.page, thread(p, 'Needed?').locator('.gm-reply-add'));
    await p.page.keyboard.type('second thing said, at length', { delay: 25 });
    await p.page.keyboard.press(WRITE);
    assert.ok(await until(async () => /at length/.test(await p.said())), await p.said());
    await sleep(300);
    const said = await p.said();
    if (where === 'copy') assert.match(said, /Needed\?\nMaria\s*second thing said, at length/);
    else assert.match(said, /One: the dog ran\.\n~[jm] \[ \] about one\n[^]*Needed\?\n~~[jm] second thing said, at length\n/);
    assert.equal(await p.on.locator('.gm-composer').count(), 0);
  });

  test(`${where}: a field pressed as an aside is left takes what's typed next, from its first letter`, opts, async (t) => {
    const p = await open(t, where);
    await beside(p, 'One: the dog');
    await p.page.keyboard.type('about one');
    await press(p.page, p.on.locator('.field-value').first());
    await p.page.keyboard.type('Maria Lopez', { delay: 40 });
    await p.page.keyboard.press('Enter');
    assert.ok(await until(async () => /Your name:?\s*Maria Lopez/.test(await p.said())), await p.said());
    assert.match(await p.said(), /about one/);
  });

  test(`${where}: a box, and a choice, pressed as an aside is left is ticked`, opts, async (t) => {
    const p = await open(t, where);
    await beside(p, 'One: the dog');
    await p.page.keyboard.type('about one');
    await press(p.page, p.on.locator('input[type=checkbox]').first());
    assert.ok(await until(() => p.on.locator('input[type=checkbox]').first().isChecked()));
    await sleep(400);
    await beside(p, 'Two: it was');
    await p.page.keyboard.type('about two');
    await press(p.page, p.on.locator('input[type=radio]').last());
    assert.ok(await until(() => p.on.locator('input[type=radio]').last().isChecked()));
    await sleep(700);
    assert.equal(await p.on.locator('input[type=checkbox]').first().isChecked(), true);
    assert.equal(await p.on.locator('input[type=radio]').last().isChecked(), true);
    if (where !== 'copy') {
      assert.ok(await until(() => /- \[x\] A box/.test(p.said()) && /- \(x\) No/.test(p.said()) && /about two/.test(p.said())), p.said());
      assert.match(p.said(), /about one[^]*about two/);
      assert.equal(await p.on.locator('.gm-composer').count(), 0);
    }
  });

  test(`${where}: Tab out of an aside, which writes it, goes on to what's next and stays there`, opts, async (t) => {
    const p = await open(t, where);
    await beside(p, 'Three: the end');
    await p.page.keyboard.type('about three');
    await p.page.keyboard.press(TAB);
    assert.equal(await focused(p), 'Write');
    await p.page.keyboard.press(TAB);
    // The app may have the keyboard for a moment, to write the aside.
    assert.ok(await until(async () => (await focused(p)) !== 'nothing'));
    await sleep(100);
    const next = await focused(p);
    const on = () => p.body.evaluate(() => document.activeElement.closest('[data-thread]')?.textContent);
    assert.match(await on(), /Needed\?/, 'on the next thread');
    await sleep(900);
    assert.ok(await until(async () => /about three/.test(await p.said())));
    assert.equal(await focused(p), next);
    assert.match(await on(), /Needed\?/);
  });

  test(`${where}: Space on a box, straight after Tab leaves an aside for it, ticks it`, opts, async (t) => {
    const p = await open(t, where);
    await beside(p, 'Two: it was');
    await p.page.keyboard.type('about two');
    await p.page.keyboard.press(TAB);
    await p.page.keyboard.press(TAB);
    // Past the thread's own buttons and the field, to the box. The app may have
    // the keyboard for a moment, to write the aside: where it is shows after.
    const at = () => p.body.evaluate(() => (document.activeElement === document.body ? null : document.activeElement.type ?? 'another'));
    for (let i = 0; i < 6 && (await until(at)) !== 'checkbox'; i++) await p.page.keyboard.press(TAB);
    await sleep(80);
    await p.page.keyboard.press('Space', { delay: 80 });
    await sleep(700);
    assert.equal(await p.on.locator('input[type=checkbox]').first().isChecked(), true);
    assert.equal(await p.body.evaluate(() => document.activeElement.type), 'checkbox', 'and it keeps the keyboard');
    assert.ok(await until(async () => /about two/.test(await p.said())));
  });
}

// The aside is written through the editor, which takes the keyboard for a few
// milliseconds: Space comes before, during and after that.
for (const where of ['Edit', 'Work']) {
  test(`${where}: Space at any moment after Tab leaves an aside ticks the box it's on`, { skip, timeout: 90000 }, async (t) => {
    for (const gap of [0, 5, 10, 15, 20, 30, 60]) {
      const p = await open(t, where);
      await beside(p, 'Two: it was');
      await p.page.keyboard.type('about two');
      // Write, the field, then the box, none of them asked where the keyboard is, which would take time.
      for (let i = 0; i < 3; i++) await p.page.keyboard.press(TAB);
      await sleep(gap);
      await p.page.keyboard.press('Space', { delay: 80 });
      const box = p.on.locator('input[type=checkbox]').first();
      assert.ok(await until(() => box.isChecked()), `ticked, ${gap} ms after`);
      assert.ok(await until(() => /about two/.test(p.said()) && /- \[x\] A box/.test(p.said())), `written, ${gap} ms after: ${p.said()}`);
      await sleep(400);
      assert.equal(await box.isChecked(), true, `still, ${gap} ms after`);
      assert.equal(await p.body.evaluate(() => document.activeElement.type), 'checkbox', `the keyboard stays, ${gap} ms after`);
      assert.match(p.said(), /Your name:\n/, 'and nothing is typed elsewhere');
      await p.page.context().close();
    }
  });
}

for (const where of ['Edit', 'Work']) {
  test(`${where}: Tab at any moment after Tab leaves an aside goes on to the box, and never into the source`, { skip, timeout: 90000 }, async (t) => {
    for (const gap of [0, 5, 10, 15, 20, 30, 60]) {
      const p = await open(t, where);
      await beside(p, 'Two: it was');
      await p.page.keyboard.type('about two');
      await p.page.keyboard.press(TAB);
      await p.page.keyboard.press(TAB);
      await sleep(gap);
      await p.page.keyboard.press(TAB);
      assert.ok(await until(() => /about two/.test(p.said())), `written, ${gap} ms after`);
      await sleep(400);
      assert.equal(await p.page.evaluate(() => document.activeElement.id), 'preview', `in the page, ${gap} ms after`);
      assert.equal(await p.body.evaluate(() => document.activeElement.type), 'checkbox', `on the box, ${gap} ms after`);
      assert.equal(p.said().replace('~j [ ] about two\n', ''), STORY.split('---\n').slice(2).join('---\n'), 'nothing else is written');
      await p.page.context().close();
    }
  });
}

/** What a second program does to the file, and the window come back to. */
async function onDisk(p, change) {
  fs.writeFileSync(file(p.name), change(fs.readFileSync(file(p.name), 'utf8')));
  fs.utimesSync(file(p.name), new Date(), new Date(Date.now() + 2000));
  await p.page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await sleep(900);
}
const area = (p) => p.on.locator('.gm-composer textarea');

test('Edit: an aside being written stays with its line as the source gains one above it', { skip, timeout: 60000 }, async (t) => {
  const p = await open(t, 'Edit');
  await beside(p, 'Two: it was');
  await p.page.keyboard.type('about two');
  await p.page.locator('#editor').evaluate((e) => { e.focus(); const at = e.value.indexOf('One:'); e.setSelectionRange(at, at); });
  await p.page.keyboard.type('Zero: a new first line.\n\n', { delay: 15 });
  await sleep(900);
  assert.match(await p.page.locator('#editor').inputValue(), /\nZero: a new first line\.\n\nOne:/, 'the keyboard stayed in the source');
  await area(p).click();
  await p.page.keyboard.press(WRITE);
  assert.ok(await until(() => /about two/.test(p.said())));
  assert.match(p.said(), /Two: it was fast\.\n~m \[ \] Was it\?\n~j \[ \] about two\n/);
});

for (const where of ['Edit', 'Work']) {
  test(`${where}: an aside, and a reply, being written stay where they were as the file changes on disk`, { skip, timeout: 60000 }, async (t) => {
    const p = await open(t, where);
    await beside(p, 'Two: it was');
    await p.page.keyboard.type('about two');
    await onDisk(p, (s) => s.replace('One:', 'Zero: added.\n\nOne:'));
    await area(p).click();
    await p.page.keyboard.press(WRITE);
    assert.ok(await until(() => /about two/.test(p.said())));
    assert.match(p.said(), /Was it\?\n~j \[ \] about two\n/);
    await sleep(500);
    await thread(p, 'Needed?').locator('.gm-reply-add').click();
    await p.page.keyboard.type('a reply');
    await onDisk(p, (s) => s.replace('Zero: added.\n\n', ''));
    await area(p).click();
    await p.page.keyboard.press(WRITE);
    assert.ok(await until(() => /a reply/.test(p.said())));
    assert.match(p.said(), /Needed\?\n~~j a reply\n/);
  });

  test(`${where}: an aside whose line is taken out is kept, says so, and goes beside another line`, { skip, timeout: 60000 }, async (t) => {
    const p = await open(t, where);
    await beside(p, 'Three: the end');
    await p.page.keyboard.type('about three');
    await onDisk(p, (s) => s.replace('Three: the end.\n\n', ''));
    assert.equal(await area(p).inputValue(), 'about three');
    assert.match(await p.on.locator('.gm-compose-error').innerText(), /line .* gone/i);
    // Left, it isn't written where it doesn't belong.
    await p.on.locator('.gm-speaker [data-line]', { hasText: 'One: the dog' }).last().click();
    await sleep(500);
    assert.equal(await area(p).inputValue(), 'about three');
    assert.doesNotMatch(p.said(), /about three/);
    await beside(p, 'Five: that');
    assert.equal(await area(p).inputValue(), 'about three');
    await p.page.keyboard.press(WRITE);
    assert.ok(await until(() => /about three/.test(p.said())));
    assert.match(p.said(), /Five: that's all\.\n~j \[ \] about three\n/);
  });
}

test('Edit: words being written in one file aren\'t carried into another, and are there on coming back', { skip, timeout: 60000 }, async (t) => {
  const p = await open(t, 'Edit');
  fs.writeFileSync(file('other.md'), STORY.replace('Two: it was fast.', 'Two: it was slow.'));
  await beside(p, 'Two: it was');
  await p.page.keyboard.type('about two');
  await p.page.evaluate(() => window.dispatchEvent(new Event('focus')));
  const go = async (name) => {
    await p.page.locator(`#files [data-path="${name}"]`).first().click();
    await sleep(1200);
  };
  await go('other.md');
  assert.match(await p.on.locator('.gm-doc').innerText(), /slow/);
  assert.equal(await area(p).count(), 0);
  await go(p.name);
  assert.equal(await area(p).inputValue(), 'about two');
  assert.doesNotMatch(fs.readFileSync(file('other.md'), 'utf8'), /about two/);
});

test('Edit: an aside written just as its lines move goes under its line, and is kept when that has gone', { skip, timeout: 60000 }, async (t) => {
  const p = await open(t, 'Edit');
  /** The source changed, and Write pressed before the page is drawn from it. */
  const race = async (from, to) => {
    const write = p.on.locator('.gm-compose-write');
    await p.page.locator('#editor').evaluate((e, [a, b]) => { e.value = e.value.replace(a, b); e.dispatchEvent(new Event('input')); }, [from, to]);
    await write.evaluate((b) => b.click());
  };
  await beside(p, 'Two: it was');
  await p.page.keyboard.type('about two');
  await race('One:', 'Zero: added.\n\nOne:');
  assert.ok(await until(() => /about two/.test(p.said())), p.said());
  assert.match(p.said(), /Was it\?\n~j \[ \] about two\n/);
  await sleep(500);
  await beside(p, 'Three: the end');
  await p.page.keyboard.type('about three');
  await race('Three: the end.\n\n', '');
  assert.ok(await until(async () => /gone/.test(await p.on.locator('.gm-composer').innerText({ timeout: 500 }).catch(() => ''))));
  assert.equal(await area(p).inputValue(), 'about three');
  // Put back, as an undo would, it's beside its line again.
  await p.page.locator('#editor').evaluate((e) => { e.value = e.value.replace('Four:', 'Three: the end.\n\nFour:'); e.dispatchEvent(new Event('input')); });
  await sleep(700);
  assert.equal(await p.on.locator('.gm-compose-error').isVisible(), false);
  await area(p).click();
  await p.page.keyboard.press(WRITE);
  assert.ok(await until(() => /about three/.test(p.said())));
  assert.match(p.said(), /Three: the end\.\n~j \[ \] about three\n/);
});

for (const where of ['Work', 'live', 'copy']) {
  test(`${where}: from the keyboard, up and down take the + to a plain paragraph, and say it`, { skip, timeout: 60000 }, async (t) => {
    const p = await open(t, where);
    const add = p.on.locator('.gm-compose-add');
    await add.focus();
    const aim = () => p.body.evaluate(() => document.querySelector('html > [aria-live]').textContent.trim());
    for (let i = 0; i < 12 && (await aim()) !== 'Five: that’s all.'; i++) await p.page.keyboard.press('ArrowDown');
    assert.equal(await aim(), 'Five: that’s all.');
    await p.page.keyboard.press('ArrowUp');
    assert.equal(await aim(), 'Four: a coda.');
    const [line, chip] = [await p.on.locator('.gm-speaker [data-line]', { hasText: 'Four: a' }).last().boundingBox(), await add.boundingBox()];
    assert.ok(chip.y >= line.y - 4, 'beside it');
    await p.page.keyboard.press('Enter');
    await p.page.keyboard.type('about four');
    await p.page.keyboard.press(WRITE);
    assert.ok(await until(async () => /about four/.test(await p.said())));
    if (where !== 'copy') assert.match(p.said(), /Four: a coda\.\n~[jm] .*Needed\?\n~[jm] \[ \] about four\n|Four: a coda\.\n~j Needed\?\n~m \[ \] about four\n/);
  });
}

for (const where of ['Work', 'live']) {
  test(`${where}: a still tap on a line brings the +, and a reply tapped as an aside is left loses neither`, { skip: skip || (ENGINE === 'firefox' && 'Playwright emulates no phone in Firefox'), timeout: 60000 }, async (t) => {
    const p = await open(t, where, { viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
    const line = p.on.locator('.gm-speaker [data-line]', { hasText: 'Three: the end' }).last();
    await line.tap();
    const add = p.on.locator('.gm-compose-add.gm-on');
    await add.waitFor({ timeout: 2000 });
    const [at, chip] = [await line.boundingBox(), await add.boundingBox()];
    assert.ok(chip.y >= at.y - 8 && chip.y < at.y + at.height + 8, `level with it: ${chip.y}, ${at.y}`);
    await add.tap();
    await p.page.keyboard.type('about three');
    await thread(p, 'Needed?').locator('.gm-reply-add').tap();
    await sleep(700);
    await p.page.keyboard.type('a reply');
    await p.on.locator('.gm-compose-write').tap();
    assert.ok(await until(() => /a reply/.test(p.said())), p.said());
    assert.match(p.said(), /Three: the end\.\n~[jm] \[ \] about three\n[^]*Needed\?\n~~[jm] a reply\n/);
  });
}
