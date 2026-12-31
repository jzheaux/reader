/**
 * The page drawn again under someone at work on it (gh-327): which line is
 * which once the text has changed (`Preview.lineNow`), an edit made from
 * the page before it's drawn again, one the app refuses, and a render that
 * comes while something's being pressed (`Preview.rested`).
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { preview, settle } from './dom.js';

const text = (...lines) => lines.join('\n');
const WAS = text('# One', '', 'The dog ran.', '', '- [ ] Done', '', '# Two', '', 'It was a very fast dog.', '- [ ] Done', '', 'The end.');

/** The line each of `was`'s lines is in `now`, by what it says. */
function followed(was, now) {
  const { window } = preview();
  window.Preview.source = now;
  return (line) => {
    const at = window.Preview.lineNow(was.split('\n').indexOf(line), was);
    return at == null ? null : now.split('\n')[at];
  };
}

test('a line is followed as lines are added above it, taken out, or moved', () => {
  const { window } = preview();
  const { Preview } = window;
  Preview.source = `Zero.\n\n${WAS}`;
  assert.deepEqual(WAS.split('\n').map((_, i) => Preview.lineNow(i, WAS)), WAS.split('\n').map((_, i) => i + 2));
  // Two that say the same are told apart by what's around them.
  Preview.source = WAS.replace('The dog ran.\n', 'The dog ran.\n~j Which?\n');
  assert.equal(Preview.lineNow(4, WAS), 5);
  assert.equal(Preview.lineNow(9, WAS), 10);
  // Its section moved to the end.
  Preview.source = text('# Two', '', 'It was a very fast dog.', '- [ ] Done', '', 'The end.', '', '# One', '', 'The dog ran.');
  assert.equal(Preview.lineNow(2, WAS), 9);
  assert.equal(Preview.lineNow(8, WAS), 2);
});

test('a line changed is the same line while it says most of what it did, and gone when another has its place', () => {
  assert.equal(followed(WAS, WAS.replace('very fast dog', 'rather fast dog'))('It was a very fast dog.'), 'It was a rather fast dog.');
  assert.equal(followed(WAS, WAS.replace('- [ ] Done', '- [x] Done'))('- [ ] Done'), '- [x] Done');
  assert.equal(followed('@ Name:\n\nEnd', 'New\n\n@ Name: Maria\n\nEnd')('@ Name:'), '@ Name: Maria');
  assert.equal(followed(WAS, WAS.replace('It was a very fast dog.', 'Nobody saw where they went.'))('It was a very fast dog.'), null);
  assert.equal(followed(WAS, WAS.replace('The dog ran.\n\n', ''))('The dog ran.'), null);
});

test('with no text to go by, a line is the line it was', () => {
  const { window } = preview();
  assert.equal(window.Preview.lineNow(3), 3);
});

/** A page of `source`, and what it sends the app, each turn's. */
function page(source) {
  const p = preview();
  const show = (now) => p.show(now.split('\n').map((l, i) => `<p data-line="${i}">${l}</p>`).join(''), { source: now, working: true });
  show(source);
  const sent = async () => {
    await settle();
    return p.posted.splice(0).filter((m) => m.type === 'edit').map((m) => m.edits);
  };
  const tick = (line, before = 'b') => p.window.Preview.edit([{ from: line, to: line + 1, before: [before], after: ['B'] }]);
  return { ...p, show, sent, tick };
}

test('an edit made after one that added lines, before the page is drawn again, is of the line where it is by then', async () => {
  const p = page('a\nb\nc');
  p.window.Preview.edit([{ from: 0, to: 1, before: ['a'], after: ['a', '~ x', '~ y'] }]);
  await p.sent();
  p.tick(1);
  assert.deepEqual((await p.sent())[0], [{ from: 3, to: 4, before: ['b'], after: ['B'] }]);
  p.show('a\n~ x\n~ y\nb\nc');
  p.tick(3);
  assert.equal((await p.sent())[0][0].from, 3, 'drawn again, as the page has it');
});

test('an edit the app refuses is made again, once, where its line is now, or else said to be refused', async () => {
  const p = page('a\nb\nc');
  const refused = [];
  p.window.addEventListener('preview:refused', (e) => refused.push(e.detail.edits));
  p.tick(1);
  p.send({ type: 'refused', edits: (await p.sent())[0] });
  p.show('new\na\nb\nc');
  const [again] = await p.sent();
  assert.deepEqual(again, [{ from: 2, to: 3, before: ['b'], after: ['B'] }]);
  p.send({ type: 'refused', edits: again });
  p.show('new\na\nb\nc');
  assert.deepEqual(await p.sent(), [], 'not a third time');
  assert.equal(refused.length, 1);
  // Gone, it can't be.
  p.tick(2);
  p.send({ type: 'refused', edits: (await p.sent())[0] });
  p.show('new\na\nc');
  assert.deepEqual(await p.sent(), []);
  assert.equal(refused.length, 2);
});

test('a render that comes while something is being pressed waits for its click', async () => {
  const p = page('a\nb');
  const at = p.document.querySelector('[data-line="1"]');
  const fire = (type, init = {}) => at.dispatchEvent(new p.window.PointerEvent(type, { bubbles: true, isPrimary: true, button: 0, pointerType: 'mouse', ...init }));
  fire('pointerdown');
  p.show('new\na\nb');
  assert.ok(at.isConnected, 'still there to be let go of');
  fire('pointerup');
  fire('click');
  assert.ok(at.isConnected);
  await new Promise((r) => p.window.setTimeout(r, 5));
  assert.equal(at.isConnected, false);
  assert.equal(p.document.querySelectorAll('[data-line]').length, 3);
});

test('what has the keyboard keeps it as lines are added above it, though another like it has its old line', () => {
  const p = preview();
  const body = (n) => ['a', 'b', 'c'].map((l, i) => `<p data-line="${i + n}"><input type="checkbox" class="task-box" data-of="${l}"></p>`).join('');
  p.show(body(0), { source: 'a\nb\nc' });
  p.document.querySelector('[data-of="b"]').focus();
  p.show(body(1), { source: 'new\na\nb\nc' });
  assert.equal(p.document.activeElement.dataset.of, 'b');
});
