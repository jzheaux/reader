/**
 * `beside:` in the front matter: what the document is about, when that's
 * somewhere else, as a worksheet for walking through a website is.
 *
 *   ---
 *   beside: https://example.org/
 *   ---
 *
 * The byline links to it (src/columns.js), and a page sent for review shows
 * it in a frame beside the document, where a link to the same site opens
 * too (build/review.js). Only an address on the web, `http:` or `https:`,
 * is one: anything else is left out, as if it weren't written.
 */

/** `value`, as front matter has it, as an address on the web, or null. */
export function besideOf(value) {
  if (typeof value !== 'string') return null;
  const written = value.trim().replace(/^(["'])(.*)\1$/, '$2');
  let url;
  try {
    url = new URL(written);
  } catch {
    return null;
  }
  return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
}
