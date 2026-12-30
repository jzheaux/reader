import { test } from 'node:test';
import assert from 'node:assert/strict';
import { app, globals, page, run } from './dom.js';

// What part of the page is on the screen, over its keyboard, as the app
// tells the preview, and as a page of its own reads it (gh-344).

/** A visualViewport, 700 tall, set by the test. */
const screen = (window) => {
  const v = Object.assign(new window.EventTarget(), { offsetTop: 0, height: 700, scale: 1 });
  Object.defineProperty(window, 'visualViewport', { value: v, configurable: true });
  Object.defineProperty(window.document.documentElement, 'clientHeight', { value: 700 });
  v.to = (at, type = 'resize') => { Object.assign(v, at); v.dispatchEvent(new window.Event(type)); };
  return v;
};

test('the app tells the preview what of it is on the screen, from when it asks till it\'s done', async () => {
  const window = globals(app());
  const v = screen(window);
  const { el } = await import('../static/app/state.js');
  const { wireShowing } = await import('../static/app/showing.js');
  const sent = [];
  Object.defineProperty(el.preview, 'contentWindow', { value: { postMessage: (m) => sent.push(m) } });
  el.preview.getBoundingClientRect = () => ({ top: 72, height: 628 });
  wireShowing();
  const ask = (on, source = el.preview.contentWindow) => window.dispatchEvent(new window.MessageEvent('message', { data: { type: 'showing', on }, source }));
  v.to({});
  ask(true, window);
  assert.deepEqual(sent, [], 'not till the preview asks');
  ask(true);
  assert.deepEqual(sent.splice(0), [{ type: 'showing', top: 0, bottom: 628, covered: 0 }]);
  v.to({ height: 364 });
  assert.deepEqual(sent.splice(0), [{ type: 'showing', top: 0, bottom: 292, covered: 336 }]);
  v.to({ offsetTop: 200 }, 'scroll');
  assert.deepEqual(sent.splice(0), [{ type: 'showing', top: 128, bottom: 492, covered: 336 }]);
  v.to({ offsetTop: 0, height: 350, scale: 2 });
  assert.equal(sent.splice(0)[0].covered, 0, 'zoomed in by hand, nothing covers it');
  ask(false);
  v.to({ height: 364, scale: 1 });
  assert.deepEqual(sent, []);
});

test('a page of its own reads its own', () => {
  const window = page('');
  const v = screen(window);
  run(window, 'static/preview-api.js');
  const heard = [];
  const stop = window.Preview.showing((s) => heard.push({ ...s }));
  v.to({ offsetTop: 40, height: 364 });
  stop();
  v.to({ height: 700 });
  assert.deepEqual(heard, [{ top: 0, bottom: 700, covered: 0 }, { top: 40, bottom: 404, covered: 336 }]);
});
