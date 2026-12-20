import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startBrowser } from '../src/browser.js';

// Starting a browser for `reader export` (src/browser.js): a first start on a
// busy machine can be slow or fail, so it's tried again, up to three times.
// The browsers here are stand-ins, scripts run as one would be, so they're
// POSIX only: Windows runs no script by its #! line.

const noScripts = process.platform === 'win32' && 'a stand-in browser is a #! script';

/** A stand-in browser that fails until its `nth` start, then says where DevTools listens. */
function standIn(t, nth) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reader-stand-in-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const count = path.join(dir, 'count');
  const file = path.join(dir, 'browser');
  fs.writeFileSync(file, `#!${process.execPath}
const fs = require('node:fs');
const n = (Number(fs.existsSync(${JSON.stringify(count)}) && fs.readFileSync(${JSON.stringify(count)}, 'utf8')) || 0) + 1;
fs.writeFileSync(${JSON.stringify(count)}, String(n));
if (n < ${nth}) process.exit(1);
process.stderr.write('DevTools listening on ws://127.0.0.1:1/devtools/browser/x\\n');
setInterval(() => {}, 1000);
`);
  fs.chmodSync(file, 0o755);
  return { file, starts: () => Number(fs.readFileSync(count, 'utf8')) };
}

test('a browser that fails to start is started again, and the third start is taken', { skip: noScripts }, async (t) => {
  const b = standIn(t, 3);
  const started = await startBrowser(b.file, { startup: 5000 });
  t.after(() => started.close());
  assert.equal(started.address, 'ws://127.0.0.1:1/devtools/browser/x');
  assert.equal(b.starts(), 3);
});

test('a browser that never starts is tried three times, and the error says so', { skip: noScripts }, async (t) => {
  const b = standIn(t, Infinity);
  await assert.rejects(startBrowser(b.file, { startup: 5000 }), /the browser stopped \(1\)[^]*tried 3 times/);
  assert.equal(b.starts(), 3);
});

test('a browser that says nothing is given its time to start, each try', { skip: noScripts }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reader-stand-in-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'browser');
  fs.writeFileSync(file, `#!${process.execPath}\nsetInterval(() => {}, 1000);\n`);
  fs.chmodSync(file, 0o755);
  const t0 = Date.now();
  await assert.rejects(startBrowser(file, { startup: 300 }), /didn't start[^]*tried 3 times/);
  assert.ok(Date.now() - t0 >= 900, 'three waits');
});

test('a browser that isn\'t there is said at once, not tried again', async () => {
  const t0 = Date.now();
  await assert.rejects(startBrowser(path.join(os.tmpdir(), 'no-such-browser'), { startup: 5000 }), /ENOENT/);
  assert.ok(Date.now() - t0 < 2000);
});
