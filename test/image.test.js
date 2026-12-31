import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasImage } from '../features/source.js';
import { FEATURES } from '../features/index.js';
import { answerRefused } from '../src/answers.js';
import { render } from '../src/render.js';

const { textRefused } = FEATURES.find((f) => f.review).review;

test('an odd number of backslashes escapes an image, for an aside, an answer and the page alike', () => {
  for (const before of ['', 'Nice ', 'Nice!']) {
    for (let n = 0; n < 6; n++) {
      const text = `${before}${'\\'.repeat(n)}![a cat](cat.png)`;
      const image = n % 2 === 0;
      assert.equal(hasImage(text), image, text);
      assert.equal(/<img/.test(render(text).body), image, text);
      assert.equal(textRefused(text), image ? 'its text has an image in it' : null, text);
      assert.equal(answerRefused('@ Name:', `@ Name: ${text}`), image ? 'what it fills in has an image in it' : null, text);
    }
  }
});
