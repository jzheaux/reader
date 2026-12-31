import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { app, globals } from './dom.js';

// The file list's count of the threads waiting on you in each file, and of all that are open (gh-255).

mock.timers.enable({ apis: ['setTimeout'] });
globals(app());
let threads = { waiting: 1, open: 1 };
globalThis.fetch = async (url, { method = 'GET' } = {}) => {
  const ask = String(url);
  const out = ask.startsWith('/api/info') ? { name: 'notes', root: '/notes' }
    : ask.startsWith('/api/tree') ? { files: [
      { path: 'a.md', type: 'md', mtime: 1, threads },
      { path: 'theirs.md', type: 'md', mtime: 1, threads: { waiting: 0, open: 4 } },
      { path: 'notes.md', type: 'md', mtime: 1 },
      { path: 'day/review.md', type: 'md', mtime: 1, threads: { waiting: 0, open: 2 } },
      { path: 'day/gh-1/review.md', type: 'md', mtime: 1, threads: { waiting: 2, open: 3 } },
      { path: 'day/gh-1/review.maria.md', type: 'md', mtime: 1, threads: { waiting: 1, open: 1 } },
      { path: 'daybook/x.md', type: 'md', mtime: 1 },
    ] }
    : ask.startsWith('/api/render') ? { css: '', body: '<div class="gm-doc"></div>', title: 'A', deck: false }
    : method === 'PUT' ? { path: 'a.md', mtime: 2, threads }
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

test('a file with threads waiting on you says how many beside its name, and how many are open in all; a folder adds up its files; one with none waiting says nothing', () => {
  assert.deepEqual(rows(), { a: '1 waiting on you, 1 open in all', theirs: '', notes: '', day: '3 waiting on you, 6 open in all', daybook: '' });
  const marks = [...el.files.querySelectorAll('.threads')];
  assert.deepEqual(marks.map((m) => m.firstChild.textContent), ['1', '3'], 'only the number to see');
  for (const m of marks) assert.equal(m.title, m.textContent, 'the pointer is told what a screen reader is');
});

test('a file and its versions count together, and each on its own', () => {
  go('day/gh-1');
  assert.deepEqual(rows(), { review: '3 waiting on you, 4 open in all' });
  go('day/gh-1', 'review');
  assert.deepEqual(rows(), { main: '2 waiting on you, 3 open in all', maria: '1 waiting on you, 1 open in all' });
  go('');
});

test('it changes as the open file is saved, either number, the keyboard kept on its row', async () => {
  assert.equal(state.current?.path, 'a.md');
  el.files.querySelector('.file').focus();
  const saved = async (counts, text) => {
    threads = counts;
    el.editor.value = text;
    await save();
    assert.equal(globalThis.document.activeElement.dataset.path, 'a.md');
    return rows().a;
  };
  assert.equal(await saved({ waiting: 1, open: 2 }, '# A, another opened\n'), '1 waiting on you, 2 open in all');
  assert.equal(await saved({ waiting: 0, open: 2 }, '# A, answered\n'), '');
  assert.equal(await saved({ waiting: 1, open: 1 }, '# A, one closed\n'), '1 waiting on you, 1 open in all');
  assert.equal(await saved({ waiting: 0, open: 0 }, '# A, resolved\n'), '');
});
