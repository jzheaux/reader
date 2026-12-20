/**
 *   npm run test:browser
 *
 * Runs the tests that drive a real browser, test/browser/, apart from the
 * rest. Before them, it starts the browser once and closes it, so that its
 * first start, which on a busy or new machine (a CI runner) can take most of
 * a minute, is over before any test is timed; each test's own start is then
 * a warm one. Without Chrome or Chromium (or CHROME_PATH), it fails, as
 * these tests are run to use one.
 */

import { spawnSync } from 'node:child_process';
import { findBrowser, startBrowser } from '../src/browser.js';

const browser = findBrowser();
if (!browser) {
  console.error('test:browser: no Chrome or Chromium found (set CHROME_PATH)');
  process.exit(1);
}
const t0 = Date.now();
try {
  const started = await startBrowser(browser);
  await started.close();
} catch (err) {
  console.error(`test:browser: ${browser} didn't start: ${err.message}`);
  process.exit(1);
}
console.log(`test:browser: ${browser} started in ${((Date.now() - t0) / 1000).toFixed(1)}s`);

const run = spawnSync(process.execPath, ['--test', 'test/browser/*.test.js', ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: { ...process.env, READER_BROWSER_TESTS: '1' },
});
process.exit(run.status ?? 1);
