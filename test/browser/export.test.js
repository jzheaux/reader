import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { browserTests } from './browser.js';

// `reader export` drawing what only a browser draws, with a real one.

const READER = path.join(import.meta.dirname, '..', '..', 'bin', 'reader.js');

test('export draws diagrams with a browser', { skip: browserTests(), timeout: 120000 }, async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'reader-export-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  fs.writeFileSync(path.join(root, 'a.md'), '```mermaid\nflowchart LR\n  draft --> publish\n```\n');
  await promisify(execFile)(process.execPath, [READER, 'export', 'a.md'], { cwd: root });
  const html = fs.readFileSync(path.join(root, 'a.html'), 'utf8');
  assert.match(html, /<div class="mermaid-figure" role="img" aria-label="Diagram"><svg/);
  assert.match(html, /draft/);
});
