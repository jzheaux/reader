import { test } from 'node:test';
import assert from 'node:assert/strict';
import { app, globals } from './dom.js';

// The writer's side of a review sent back: the row of a branch one came to
// says so until it's opened, Import takes a copy sent back as a file, and a
// branch's row merges it.

const window = globals(app());
const ARRIVED = '2026-11-23T20:00:00.000Z';
const posts = [];
// What's asked of the server that writes, in order; the file on disk; and whether a save is refused.
const wrote = [];
let disk = '# A\n';
let refusing = false;
globalThis.fetch = async (url, { method = 'GET', body } = {}) => {
  const ask = String(url);
  const said = body && JSON.parse(body);
  if (method === 'POST') posts.push({ ask, said });
  if (method === 'PUT' && refusing) return { ok: false, status: 409, json: async () => ({ error: 'changed on disk' }) };
  if (method === 'PUT') disk = said.text;
  if (method !== 'GET' && ask !== '/api/render') wrote.push([ask, said.text ?? said.path]);
  const out = ask.startsWith('/api/info') ? { name: 'notes', root: '/notes' }
    : ask.startsWith('/api/tree') ? { today: '2026-11-23', starts: [], files: [
      { path: 'story.md', type: 'md', mtime: 1, date: null },
      { path: 'story.maria.md', type: 'md', mtime: 2, date: null, arrived: ARRIVED },
      { path: 'notes.md', type: 'md', mtime: 1, date: null },
    ] }
    : ask === '/api/import' ? { path: 'story.maria.md', copy: 'c'.repeat(22), asides: 2 }
    : ask === '/api/merge' ? { path: 'story.md', merged: 'story.maria.md', trash: 't' }
    : ask.startsWith('/api/render') ? { css: '', body: '<div class="gm-doc"></div>', title: 'A', deck: false }
    : ask === '/api/live-link' ? { url: 'http://my-nas:8736/live/x', local: false }
    : { text: disk, mtime: 1 };
  return { ok: true, json: async () => out };
};

const { el } = await import('../static/app/state.js');
Object.defineProperty(el.preview, 'contentWindow', { value: { postMessage() {} } });
await import('../static/app/main.js');
const { go, loadTree, open } = await import('../static/app/files.js');
const settled = async () => {
  for (let i = 0; i < 5; i++) await new Promise(setImmediate);
};
await settled();

const marks = () => [...el.files.querySelectorAll('.arrived')].map((m) => m.closest('button').querySelector('.name').textContent);

test('the row of a file a review was sent back to says "review in" until it\'s opened here', async () => {
  window.localStorage.clear();
  await loadTree();
  go('', null, { focus: false });
  assert.deepEqual(marks(), ['story'], 'its versions\' row');
  go('', 'story', { focus: false });
  assert.deepEqual(marks(), ['maria']);
  await open('story.maria.md');
  await settled();
  assert.deepEqual(marks(), []);
  await loadTree();
  go('', null, { focus: false });
  assert.deepEqual(marks(), [], 'and stays seen');
});

test('Import, beside New, sends the picked review copy to be imported, and opens the branch it went into', async () => {
  const { importCopy } = await import('../static/app/reviewing.js');
  assert.equal(el.importBtn.getAttribute('aria-label'), 'Import a review copy');
  assert.match(el.importBtn.innerHTML, /<svg/);
  await importCopy({ name: 'story.maria.maria.review.html', text: async () => '<html>a copy</html>' });
  await settled();
  assert.deepEqual(posts.find((x) => x.ask === '/api/import'), { ask: '/api/import', said: { html: '<html>a copy</html>' } });
});

test('a version that is a branch can be merged from its row, beside the star', async () => {
  await loadTree();
  go('', 'story', { focus: false });
  const row = [...el.files.querySelectorAll('li')].find((li) => li.querySelector('.name')?.textContent === 'maria');
  const merge = row.querySelector('.row-action.merge');
  assert.equal(merge.getAttribute('aria-label'), 'Merge maria into the main version');
  assert.ok(merge.nextElementSibling.matches('.row-action.promote'));
  assert.equal(row.querySelector('.row-action.review'), null, 'no Send for review any more');
  merge.click();
  await settled();
  assert.deepEqual(posts.find((x) => x.ask === '/api/merge'), { ask: '/api/merge', said: { path: 'story.maria.md' } });
});

/** story.maria.md opened, and `text` typed in it, not saved yet. */
async function typing(text) {
  await open('story.maria.md');
  await settled();
  el.editor.value = text;
  wrote.length = 0;
}
const review = (name) => ({ name, text: async () => '<html>a copy</html>' });

test('what\'s typed in a branch and not saved yet is saved before a review is imported into it, it\'s merged, or its live link is copied', async () => {
  const { importCopy, importAll } = await import('../static/app/reviewing.js');
  const { merge, copyLiveLink } = await import('../static/app/manage.js');
  for (const [n, [act, ask, about]] of [
    [() => importCopy(review('a.review.html')), '/api/import'],
    [() => importAll([review('a.review.html'), review('b.review.html')]), '/api/import'],
    [() => merge('story.maria.md'), '/api/merge', 'story.maria.md'],
    [() => copyLiveLink('story.maria.md'), '/api/live-link', 'story.maria.md'],
  ].entries()) {
    const text = `# Typed ${n}\n`;
    await typing(text);
    await act();
    await settled();
    assert.deepEqual(wrote.slice(0, 2), [['/api/file', text], [ask, about]]);
  }
});

test('when the open file can\'t be saved, nothing is imported or merged, and what\'s typed stays', async () => {
  const { importCopy } = await import('../static/app/reviewing.js');
  const { merge } = await import('../static/app/manage.js');
  await typing('# Only here\n');
  refusing = true;
  try {
    await importCopy(review('a.review.html'));
    assert.match(el.toast.textContent, /import: not saved, so not imported/);
    await merge('story.maria.md');
    assert.match(el.toast.textContent, /not saved, so left as it was/);
    assert.deepEqual(wrote, []);
    assert.equal(el.editor.value, '# Only here\n');
  } finally {
    refusing = false;
  }
});

test('several reviews imported at once show in the branch they went into, when it\'s the one open', async () => {
  const { importAll } = await import('../static/app/reviewing.js');
  const { state } = await import('../static/app/state.js');
  state.conflict = false;
  el.editor.value = state.saved;
  await open('story.maria.md');
  await settled();
  disk = '# A\n~m [ ] From the review.\n';
  await importAll([review('a.review.html'), review('b.review.html')]);
  await settled();
  assert.equal(el.editor.value, disk);
});
