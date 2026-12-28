/**
 * Naming a control by the words drawn beside it: the words in a span with an
 * id, which the control points at (`aria-labelledby`), so a screen reader
 * says what the page shows, whichever feature drew it, one reader doesn't
 * know about among them (gh-298). A `<label>` would pass a click on a link
 * among the words to the control as well.
 *
 * A feature does this in its `late` plugin, once the rest have made their
 * tokens of the words.
 */

// How many have been named, on `env.shared`, so a deck's slides and the
// asides' own parses, which share line numbers, never give the same id.
const NAMED = Symbol('words named');

/** Whether there's anything in `tokens` to be named by. */
const said = (tokens) => tokens.some((t) => t.nesting === 0 && !/break$/.test(t.type) && (t.type !== 'text' || t.content.trim()));

/** How many of `tokens` are a control's words: up to one that's a control of its own (`apart`), and the break before it. */
function wordsIn(tokens) {
  let depth = 0;
  let end = tokens.findIndex((t) => {
    if (!depth && t.meta?.apart) return true;
    depth += t.nesting;
    return false;
  });
  if (end < 0) return tokens.length;
  while (end && /break$/.test(tokens[end - 1].type)) end--;
  return end;
}

/**
 * `tokens`, a control's words and whatever's after them, with the words in
 * a span, and the span's id: `{ id, tokens }`, or null when there are none.
 * A control of its own on a line under them, a field, isn't one of them. Its colon keeps the id apart from a
 * heading's, which is made of words (src/anchors.js).
 */
export function named(state, tokens) {
  const end = wordsIn(tokens);
  if (!said(tokens.slice(0, end))) return null;
  const shared = state.env.shared ?? (state.env.shared = {});
  shared[NAMED] = (shared[NAMED] ?? 0) + 1;
  const id = `words:${shared[NAMED]}`;
  const open = new state.Token('words_open', 'span', 1);
  open.attrSet('id', id);
  const close = new state.Token('words_close', 'span', -1);
  // Round the words, not among them (features/source.js's tags).
  open.meta = close.meta = { around: true };
  return { id, tokens: [open, ...tokens.slice(0, end), close, ...tokens.slice(end)] };
}
