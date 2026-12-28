/**
 * `progress:` draws a bar, and says how far along it is: what's counted is
 * the words after it, outside the brackets.
 *
 *   progress:[326/1007] pages        a bar a third full, "326 of 1007 pages"
 *   progress:[] reviewed             "3 of 11 reviewed"
 *
 * Empty brackets count the things to be done in its section -- the heading
 * it's under, to the next at that level or above, or the slide it's on --
 * and how many are done; the heading's own box, which says the whole
 * section is done, isn't one of them. A thing to be done is a box, whatever
 * a feature tags as one (`done`, see source.js's tags), or a question, a
 * set of choices, done once one's picked (`answered`), as a heading's Done
 * counts them; so it counts any feature's, without knowing which drew them.
 *
 * Each bar that counts carries the lines of the boxes it counted
 * (`data-lines`) and of the questions (`data-questions`), apart, as a list
 * of choices starts on its first item's line, and the preview counts them
 * again as they're ticked and picked (preview.js). Where the page can't be worked, as on a slide or in a
 * record, it's drawn as the file stands, as the boxes are.
 */

import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { schemeRule } from '../scheme.js';
import { sections } from '../source.js';
import { named } from '../words.js';
import { progressBar } from '../../static/progress.js';

const NUMBER = '(\\d+(?:\\.\\d+)?)';
const WRITTEN = new RegExp(`^\\s*${NUMBER}\\s*/\\s*${NUMBER}\\s*$`);

export function progress(md) {
  schemeRule(md, {
    name: 'progress',
    scheme: 'progress',
    path: /(?:)/,
    make: (state, where, label) => {
      const m = WRITTEN.exec(label);
      if (!m && label.trim()) return false;
      if (state) state.push('progress', 'span', 0).meta = m ? { done: Number(m[1]), of: Number(m[2]) } : { counted: true };
      return true;
    },
  });

  // Each bar that counts finds the boxes of its section, by the tags on them.
  md.core.ruler.push('progress_count', (state) => {
    if (state.inlineMode) return;
    const { of } = sections(state);
    const boxes = [];
    state.tokens.forEach((block, i) => {
      // A heading's own box is the heading's, not its section's.
      const heading = state.tokens[i - 1]?.type === 'heading_open' ? of[i] : null;
      for (const t of [block, ...(block.children ?? [])]) {
        if (typeof t.meta?.done === 'boolean') boxes.push({ done: t.meta.done, line: t.meta.line, section: of[i], heading });
        else if (typeof t.meta?.answered === 'boolean') boxes.push({ done: t.meta.answered, line: t.meta.line ?? t.map?.[0], question: true, section: of[i], heading });
      }
    });
    state.tokens.forEach((block, i) => {
      (block.children ?? []).forEach((t) => {
        if (t.type !== 'progress' || !t.meta.counted) return;
        const section = of[i];
        const counted = boxes.filter((b) => b.heading !== section && within(b.section, section));
        t.meta.done = counted.filter((b) => b.done).length;
        t.meta.of = counted.length;
        const lines = (question) => counted.filter((b) => !b.question === !question).map((b) => b.line).filter((n) => Number.isInteger(n));
        t.meta.lines = lines(false);
        t.meta.questions = lines(true);
      });
    });
  });

  md.renderer.rules.progress = (tokens, i) => {
    const { done, of, words, counted, lines, questions } = tokens[i].meta;
    // What it counted, to count again on the page; a bar that's written
    // stays as it's written.
    const attrs = counted ? ` data-lines="${lines.join(' ')}"${questions.length ? ` data-questions="${questions.join(' ')}"` : ''}` : '';
    return progressBar(done, of, { words, attrs });
  };
}

/** Whether section `s` is `around`, or inside it. */
function within(s, around) {
  for (let p = s; p; p = p.parent) if (p === around) return true;
  return false;
}

/** Names each bar by the words after it, to the end of its line or of what it's in, as they're drawn (features/words.js). */
function barNames(md) {
  md.core.ruler.push('progress_names', (state) => {
    for (const { children } of state.tokens) {
      for (let j = (children?.length ?? 0) - 1; j >= 0; j--) {
        if (children[j].type !== 'progress') continue;
        // Up to the last place the words can be cut without cutting an emphasis or a link.
        let end = j + 1;
        for (let k = j + 1, depth = 0; k < children.length && !/break$/.test(children[k].type); k++) {
          depth += children[k].nesting;
          if (depth < 0) break;
          if (!depth) end = k + 1;
        }
        const words = named(state, children.slice(j + 1, end));
        if (!words) continue;
        children[j].meta.words = words.id;
        children.splice(j + 1, end - j - 1, ...words.tokens);
      }
    }
  });
}

export default {
  name: 'progress',
  // Beside a row's box or picture, it takes the width that's left.
  requires: ['row'],
  plugin: progress,
  // Named once the rest have drawn the words after it.
  late: barNames,
  css: fs.readFileSync(new URL('./progress.css', import.meta.url), 'utf8'),
  // Counts the boxes again as they're ticked.
  preview: fileURLToPath(new URL('./preview.js', import.meta.url)),
};
