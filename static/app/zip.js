/**
 * The files in a zip, read in the browser, in memory: nothing is written
 * anywhere. Only what `reader-review` and an ordinary zip tool write, files
 * stored or deflated; one that's encrypted, or over 4 GB, is refused.
 */

const END = 0x06054b50;
const ENTRY = 0x02014b50;
const LOCAL = 0x04034b50;

/** Whether `file`, as picked, is a zip, by its name or its type. */
export const isZip = (file) => /\.zip$/i.test(file.name) || /^application\/(?:x-)?zip/.test(file.type ?? '');

/**
 * The files in `buffer`, a zip, as `[{ name, text() }]`, folders left out,
 * each unpacked only when it's asked for: refused when there are more than
 * `limits.files`, and each when it unpacks to more than `limits.file` bytes,
 * whatever the zip says of it.
 */
export function entries(buffer, limits) {
  const view = new DataView(buffer);
  let end = view.byteLength - 22;
  // Its end is followed by a comment, 64 KB at most.
  for (const stop = Math.max(0, end - 0xffff); end >= stop && view.getUint32(end, true) !== END; end--);
  if (end < 0 || view.getUint32(end, true) !== END) throw new Error('it isn’t a zip that can be read');
  const count = view.getUint16(end + 10, true);
  if (count > limits.files) throw new Error(`it has ${count} files in it, and ${limits.files} is the most taken at once`);
  const out = [];
  let at = view.getUint32(end + 16, true);
  for (let i = 0; i < count; i++) {
    if (at + 46 > view.byteLength || view.getUint32(at, true) !== ENTRY) throw new Error('it’s damaged');
    const [nameLength, extra, comment] = [28, 30, 32].map((o) => view.getUint16(at + o, true));
    const entry = { flags: view.getUint16(at + 8, true), method: view.getUint16(at + 10, true), packed: view.getUint32(at + 20, true), from: view.getUint32(at + 42, true) };
    const name = new TextDecoder().decode(new Uint8Array(buffer, at + 46, nameLength));
    at += 46 + nameLength + extra + comment;
    if (name.endsWith('/') || name.startsWith('__MACOSX/')) continue;
    out.push({ name: name.slice(name.lastIndexOf('/') + 1), text: () => unpack(buffer, entry, limits.file) });
  }
  return out;
}

async function unpack(buffer, { flags, method, packed, from }, most) {
  const view = new DataView(buffer);
  if (flags & 1) throw new Error('it’s encrypted');
  if (method !== 0 && method !== 8) throw new Error('it’s packed a way reader can’t read');
  if (from + 30 > view.byteLength || view.getUint32(from, true) !== LOCAL) throw new Error('it’s damaged');
  const start = from + 30 + view.getUint16(from + 26, true) + view.getUint16(from + 28, true);
  if (start + packed > view.byteLength) throw new Error('it’s damaged');
  let stream = new Blob([new Uint8Array(buffer, start, packed)]).stream();
  if (method === 8) stream = stream.pipeThrough(new DecompressionStream('deflate-raw'));
  const reader = stream.getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > most) {
      reader.cancel().catch(() => {});
      throw new Error('it’s too large');
    }
    parts.push(value);
  }
  return new Blob(parts).text();
}
