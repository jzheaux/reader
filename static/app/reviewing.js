/**
 * Review copies from the file list (gh-68): a
 * branch in `mode: commenting` is exported as a review copy, its row's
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

const SEEN = 'reader:review-seen:';

/** Whether the file `f` of the tree has a review sent back to it that this browser hasn't opened since. */
export function newReview(f) {
  return Boolean(f?.arrived) && (remembered(SEEN + f.path) ?? '') < f.arrived;
}

/** The file `f` opened: its review, if one came, seen. */
export function seeReview(f) {
  if (newReview(f)) remember(SEEN + f.path, f.arrived);
}

const n = (k, one) => `${k} ${one}${k === 1 ? '' : 's'}`;

/** What an import took, said: `2 asides from Ana, 1 from Ben, and 6 answers`. */
function took({ asides = 0, answers = 0, by = [] }) {
  // Each one's, their replies counted too.
  const notesOf = by.length ? by.reduce((k, r) => k + r.asides, 0) : asides;
  const notes = by.length > 1 ? by.map((r, i) => `${i ? r.asides : n(r.asides, 'aside')} from ${r.name}`) : [notesOf && n(notesOf, 'aside')];
  const all = [...notes, answers && n(answers, 'answer')].filter(Boolean);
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

export function setUpReviews() {
  const pick = document.getElementById('importFile');
  el.importBtn.addEventListener('click', () => pick.click());
  pick.addEventListener('change', () => {
    const [file] = pick.files;
    pick.value = '';
    if (file) importCopy(file);
  });
}
