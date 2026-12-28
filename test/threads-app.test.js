import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { app, globals } from './dom.js';

// The file list's count of the threads still open in each file (gh-255).

mock.timers.enable({ apis: ['setTimeout'] });
globals(app());
let open = 1;
globalThis.fetch = async (url, { method = 'GET' } = {}) => {
  const ask = String(url);
  const out = ask.startsWith('/api/info') ? { name: 'notes', root: '/notes' }
    : ask.startsWith('/api/tree') ? { files: [
      { path: 'a.md', type: 'md', mtime: 1, threads: open },
      { path: 'notes.md', type: 'md', mtime: 1 },
      { path: 'day/review.md', type: 'md', mtime: 1, threads: 2 },
      { path: 'day/gh-1/review.md', type: 'md', mtime: 1, threads: 3 },
      { path: 'day/gh-1/review.maria.md', type: 'md', mtime: 1, threads: 1 },
      { path: 'daybook/x.md', type: 'md', mtime: 1 },
    ] }
    : ask.startsWith('/api/render') ? { css: '', body: '<div class="gm-doc"></div>', title: 'A', deck: false }
    : method === 'PUT' ? { path: 'a.md', mtime: 2, threads: open }
    : { text: '# A\n', mtime: 1 };
  return { ok: true, json: async () => out };
};
const { el, state } = await import('../static/app/state.js');
Object.defineProperty(el.preview, 'contentWindow', { value: { postMessage() {} } });
await import('../static/app/main.js');
const { go } = await import('../static/app/files.js');
const { save } = await import('../static/app/saving.js');
const settled = () => new Promise(setImmediate);
await settled();
await settled();
const rows = () => Object.fromEntries([...el.files.querySelectorAll('.file, .folder')].map((b) => [b.querySelector('.name').textContent, b.querySelector('.threads')?.textContent ?? '']));

test('a file with open threads says how many beside its name, a folder how many in all its files, and the rest nothing', () => {
  assert.deepEqual(rows(), { a: '1 open thread', notes: '', day: '6 open threads', daybook: '' });
  assert.equal(el.files.querySelector('.threads').title, '1 open thread');
});

test('a file and its versions count together, and each on its own', () => {
  go('day/gh-1');
  assert.deepEqual(rows(), { review: '4 open threads' });
  go('day/gh-1', 'review');
  assert.deepEqual(rows(), { main: '3 open threads', maria: '1 open thread' });
  go('');
});

test('it changes as the open file is saved, the keyboard kept on its row', async () => {
  assert.equal(state.current?.path, 'a.md');
  el.files.querySelector('.file').focus();
  open = 0;
  el.editor.value = '# A, resolved\n';
  await save();
  assert.equal(rows().a, '');
  assert.equal(globalThis.document.activeElement.dataset.path, 'a.md');
});
