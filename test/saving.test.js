import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { app, globals } from './dom.js';

// The editor holds LF even when the file has CRLF (gh-384).
mock.timers.enable({ apis: ['setTimeout'] });
globals(app());
const { el, state, dirty } = await import('../static/app/state.js');
const { open } = await import('../static/app/files.js');
const { save, saveOnLeave, reloadFromDisk } = await import('../static/app/saving.js');
const { applyEdit } = await import('../static/app/editing.js');
Object.defineProperty(el.preview, 'contentWindow', { value: { postMessage() {} } });

const files = { 'notes.md': 'One.\r\n\r\nTwo.\r\n', 'list.md': '- [ ] Read\n' };
const writes = [];
globalThis.fetch = async (url, { method, body }) => {
  if (method === 'PUT') {
    const { path, text } = JSON.parse(body);
    writes.push(path);
    files[path] = text;
  }
  const path = new URL(url, 'http://localhost').searchParams.get('path');
  return { ok: true, json: async () => ({ text: files[path], mtime: 1 }) };
};

test('leaving an untouched CRLF file writes nothing, and typing keeps its line endings', async () => {
  await open('notes.md');
  assert.equal(el.editor.value, 'One.\n\nTwo.\n');
  await open('list.md');
  assert.deepEqual(writes, []);

  await open('notes.md');
  el.editor.value += 'Three.\n';
  await save();
  assert.equal(files['notes.md'], 'One.\r\n\r\nTwo.\r\nThree.\r\n');
  assert.equal(dirty(), false);
});

test('page edits and a save on leaving use the line endings last read from disk', async () => {
  await open('list.md');
  applyEdit({ edits: [{ from: 0, to: 1, before: ['- [ ] Read'], after: ['- [x] Read'] }] });
  await save();
  assert.equal(files['list.md'], '- [x] Read\n');

  files['list.md'] = '- [ ] Read\r\n';
  await reloadFromDisk();
  assert.equal(dirty(), false);
  applyEdit({ edits: [{ from: 0, to: 1, before: ['- [ ] Read'], after: ['- [x] Read'] }] });
  saveOnLeave();
  await state.saving;
  assert.equal(files['list.md'], '- [x] Read\r\n');
  assert.equal(dirty(), false);
});
