/**
 * What the Docker image and the desktop app take of reader: laid out as the
 * Dockerfile and electron-builder.yml say, each makes a review copy and a
 * live page (scripts/check-shipped.js), so a file one leaves out is missed
 * here, not by whoever installs it.
 */

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const dirs = [];
after(() => dirs.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

function layout() {
  // Apart from the checkout, so that nothing is found in its node_modules.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reader-shipped-'));
  dirs.push(dir);
  // What npm ci --omit=dev installs.
  const { packages } = JSON.parse(read('package-lock.json'));
  for (const [name, p] of Object.entries(packages)) if (name && !p.dev && !p.peer) copy(name, dir);
  return dir;
}

function copy(from, dir, to = from) {
  fs.cpSync(path.join(ROOT, from), path.join(dir, to), { recursive: true, filter: (f) => !f.endsWith('.test.js') });
}

const check = (dir) => {
  const out = spawnSync(process.execPath, [path.join(ROOT, 'scripts/check-shipped.js'), dir], { encoding: 'utf8' });
  return { status: out.status, said: out.stdout + out.stderr };
};

test('the Docker image has what a review copy and a live page are made with', () => {
  const dir = layout();
  const sent = read('.dockerignore').match(/^!.+$/gm).map((l) => l.slice(1).replace(/\/$/, ''));
  const last = read('Dockerfile').split(/^FROM /m).at(-1);
  for (const [, stage, from, to] of last.matchAll(/^COPY (--from=\S+ )?(\S+) (\S+)$/gm)) {
    assert.ok(stage || sent.includes(from), `.dockerignore leaves out ${from}, which the Dockerfile copies`);
    copy(stage ? from.replace(/^\/app\//, '') : from, dir, to);
  }
  // The one COPY of two files.
  copy('package.json', dir);
  const { status, said } = check(dir);
  assert.equal(status, 0, said);
});

test('the desktop app has what a review copy and a live page are made with', () => {
  const dir = layout();
  const config = read('desktop/electron-builder.yml');
  const files = /^files:\n((?: +- .+\n)+)/m.exec(config)[1].match(/(?<=- ).+/g).filter((f) => !f.startsWith("'!"));
  for (const f of files) copy(f.replace(/\/\*\*$/, ''), dir);
  assert.match(config, /^asar: false$/m, 'esbuild can\'t read an asar');
  assert.match(config, /^afterPack: \.\/esbuild\.js$/m);
  // What that puts in, for the platform this is.
  for (const name of ['esbuild', `@esbuild/${process.platform}-${process.arch}`]) copy(`node_modules/${name}`, dir);
  const { status, said } = check(dir);
  assert.equal(status, 0, said);
});

test('a file left out of either is said', () => {
  const dir = layout();
  for (const d of ['src', 'static', 'features', 'package.json']) copy(d, dir);
  const { status, said } = check(dir);
  assert.equal(status, 1);
  assert.match(said, /bundled with esbuild, which this reader can't load/);
});
