/**
 * What a branch sent for review lets its reviewer do, as its `mode:` says:
 * `commenting`, asides only; `filling`, its form only; or both, written
 * `commenting, filling`.
 *
 *   ---
 *   reviewer m: Maria
 *   mode: commenting, filling
 *   ---
 *
 * The words are read in any order and case, with commas, spaces or `and`
 * between them. A mode with a word reader doesn't know is no review mode at
 * all, so a word mistyped (`filing`) doesn't quietly take a part away.
 * Read here for the byline (src/columns.js) and for the branch
 * (src/branches.js), so both say the same.
 */

/** The words a review mode is made of. */
export const REVIEW_MODES = ['commenting', 'filling'];

/** `mode`, as front matter has it, as `{ commenting, filling }`, or null when it isn't a review mode. */
export function readModes(mode) {
  if (typeof mode !== 'string') return null;
  const words = mode.trim().toLowerCase().split(/[\s,]+/).filter((w) => w && w !== 'and');
  if (!words.length || words.some((w) => !REVIEW_MODES.includes(w))) return null;
  return { commenting: words.includes('commenting'), filling: words.includes('filling') };
}

/** How the byline says `modes`: `Commenting`, `Filling in`, or `Commenting and filling in`. */
export function saidModes(modes) {
  if (!modes) return '';
  if (modes.commenting && modes.filling) return 'Commenting and filling in';
  return modes.commenting ? 'Commenting' : 'Filling in';
}
