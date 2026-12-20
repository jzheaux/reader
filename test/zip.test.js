import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { entries, isZip } from '../static/app/zip.js';

const LIMITS = { file: 1000, files: 3 };

/** A zip of `files`, `[name, text, { stored, flags }]`, as a tool writes one. */
function zip(files, comment = '') {
  const locals = [];
  const central = [];
  let at = 0;
  for (const [name, text, { stored = false, flags = 0 } = {}] of files) {
    const data = stored ? Buffer.from(text) : deflateRawSync(text);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50);
    head.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50);
    entry.writeUInt16LE(flags, 8);
    entry.writeUInt16LE(stored ? 0 : 8, 10);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(at, 42);
    locals.push(head, Buffer.from(name), data);
    central.push(entry, Buffer.from(name));
    at += 30 + name.length + data.length;
  }
  const dir = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(at, 16);
  end.writeUInt16LE(comment.length, 20);
  return new Uint8Array(Buffer.concat([...locals, dir, end, Buffer.from(comment)])).buffer;
}

test('the files in a zip are read, deflated or stored, with their folders left out', async () => {
  const all = entries(zip([['a.html', 'one'], ['in/', '', { stored: true }], ['in/b.html', 'two', { stored: true }]], 'a comment'), LIMITS);
  assert.deepEqual(all.map((e) => e.name), ['a.html', 'b.html']);
  assert.deepEqual(await Promise.all(all.map((e) => e.text())), ['one', 'two']);
  assert.ok(isZip({ name: 'all.ZIP' }) && !isZip({ name: 'a.html', type: 'text/html' }));
});

test('what isn\'t a zip, has too many files, is encrypted, or unpacks too large is refused', async () => {
  assert.throws(() => entries(new TextEncoder().encode('not a zip, whatever it is called').buffer, LIMITS), /isn’t a zip/);
  assert.throws(() => entries(new ArrayBuffer(3), LIMITS), /isn’t a zip/);
  assert.throws(() => entries(zip(Array.from({ length: 4 }, (_, i) => [`${i}.html`, 'x'])), LIMITS), /4 files/);
  const [big, locked, good] = entries(zip([['big.html', 'x'.repeat(100000)], ['locked.html', 'x', { flags: 1 }], ['good.html', 'x']]), LIMITS);
  await assert.rejects(big.text(), /too large/);
  await assert.rejects(locked.text(), /encrypted/);
  assert.equal(await good.text(), 'x');
});
