/**
 * Review copies from the file list (gh-68): a
 * branch in a review mode (src/modes.js) is exported as a review copy, its row's
 * Export, and the copy a reviewer sends back as a file is imported here,
 * by the Import beside New, its asides taken into its branch
 * (src/review.js). Nothing is written but the branch.
 *
 * A review that came back, sent or imported, marks the branch's row until
 * it's opened in this browser (`newReview`).
 */

import { api } from './api.js';
import { toast } from './status.js';
import { el, state, remembered, remember } from './state.js';
import { loadTree, open, reveal } from './files.js';
import { saveFirst } from './saving.js';
import { entries, isZip } from './zip.js';

const SEEN = 'reader:review-seen:';

/** Whether the file `f` of the tree has a review sent back to it that this browser hasn't opened since. */
export function newReview(f) {
  return Boolean(f?.arrived) && (remembered(SEEN + f.path) ?? '') < f.arrived;
}

/** The file `f` opened: its review, if one came, seen. */
export function seeReview(f) {
  if (newReview(f)) remember(SEEN + f.path, f.arrived);
}

// What one review may weigh, as the server takes it, and how many one zip may hold.
const LIMITS = { file: 20 * 1024 * 1024, files: 200 };

const n = (k, one) => `${k} ${one}${k === 1 ? '' : 's'}`;

/** What an import took, said: `2 asides from Ana, 1 from Ben, and 6 answers`. */
function took({ asides = 0, answers = 0, by = [], changed = 0 }) {
  // Each one's, their replies counted too.
  const notesOf = by.length ? by.reduce((k, r) => k + r.asides, 0) : asides;
  const notes = by.length > 1 ? by.map((r, i) => `${i ? r.asides : n(r.asides, 'aside')} from ${r.name}`) : [notesOf && n(notesOf, 'aside')];
  // Their own asides written again or taken out (gh-344).
  const all = [...notes, changed && n(changed, 'change'), answers && n(answers, 'answer')].filter(Boolean);
  if (!all.length) return 'nothing new';
  return `took ${all.length > 2 ? `${all.slice(0, -1).join(', ')}, and ${all.at(-1)}` : all.join(' and ')}`;
}

/** Has the server check and take one copy; the branch it goes into may be open, with edits not saved yet. */
async function take(html) {
  if (state.current && !(await saveFirst())) throw new Error('not saved, so not imported');
  return api('POST', '/api/import', { html });
}

/** Imports the review copy `file`, as the server checks it, and opens the branch it went into. */
export async function importCopy(file) {
  try {
    const out = await take(await file.text());
    await loadTree();
    reveal(out.path);
    await open(out.path);
    toast(`${file.name}: ${took(out)}, in ${out.path}`);
  } catch (err) {
    toast(`import: ${err.message}`, true);
  }
}

/**
 * Imports `files`, review copies and zips of them, each on its own, so that
 * one refused doesn't stop the rest; then says what came of each, a line to
 * each, which opens its branch.
 */
export async function importAll(files) {
  if (files.length === 1 && !isZip(files[0])) return importCopy(files[0]);
  const said = [];
  for (const file of files) {
    let copies = [{ name: file.name, text: () => file.text() }];
    if (isZip(file)) {
      try {
        copies = entries(await file.arrayBuffer(), LIMITS);
      } catch (err) {
        said.push({ name: file.name, text: `not taken: ${err.message}` });
        continue;
      }
      if (!copies.length) said.push({ name: file.name, text: 'has nothing in it' });
    }
    for (const copy of copies) {
      if (!/\.html?$/i.test(copy.name)) {
        said.push({ name: copy.name, text: 'skipped: it isn\u2019t a review' });
        continue;
      }
      try {
        const out = await take(await copy.text());
        said.push({ name: out.path, path: out.path, text: took(out) });
      } catch (err) {
        said.push({ name: copy.name, text: `not taken: ${err.message}` });
      }
    }
  }
  await loadTree();
  // The branch that's open may have been written to.
  const now = state.current?.path;
  if (said.some((s) => s.path && s.path === now)) await open(now);
  report(said);
}

function report(said) {
  const dialog = document.getElementById('imported');
  document.getElementById('importedList').replaceChildren(...said.map(({ name, path, text }) => {
    const li = document.createElement('li');
    const head = document.createElement(path ? 'button' : 'strong');
    head.textContent = name;
    if (path) {
      head.type = 'button';
      head.addEventListener('click', () => {
        dialog.close();
        reveal(path);
        open(path);
      });
    }
    li.append(head, Object.assign(document.createElement('span'), { textContent: text }));
    return li;
  }));
  dialog.showModal();
  document.getElementById('importedTitle').focus();
}

export function setUpReviews() {
  const pick = document.getElementById('importFile');
  el.importBtn.addEventListener('click', () => pick.click());
  pick.addEventListener('change', () => {
    const files = [...pick.files];
    pick.value = '';
    if (files.length) importAll(files);
  });
}
