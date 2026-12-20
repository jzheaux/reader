/**
 * The tests in test/browser/ drive a real browser, Chrome or Chromium, so
 * they run apart from the rest, with `npm run test:browser`
 * (scripts/test-browser.js), which starts the browser once before them, so
 * that its first start, the slow one, is over before any test is timed. In
 * `npm test` they're skipped, saying how to run them.
 */

/** A test's `skip`: false under `npm run test:browser`, and otherwise why it's skipped. */
export const browserTests = () => !process.env.READER_BROWSER_TESTS && 'a browser test: npm run test:browser';
