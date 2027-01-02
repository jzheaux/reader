/**
 * `reader/review`, reader's public API for serving live review pages from
 * elsewhere: the rules of what a reviewer may change, and when, as reader's
 * own live pages and Import have them, so what a page takes, Import takes
 * too. `reader-review` is made with it. Changing it is a breaking change
 * (CONTRIBUTING.md).
 *
 * On the writer's machine, for the folder reader is opened on:
 *
 *   import { createContent, createReviews, writer } from 'reader/review';
 *   const reviews = createReviews(createContent(root));
 *   reviews.host('story.maria.md', { writer: await writer(root) });
 *   // -> { id, file, text, reviewers, from }: what to serve, and Import knows it
 *   //    when it comes back, again and again
 *
 * On the server, with no disk, `content` says where what it serves is kept:
 * `read(rel)` -> `{ text, mtime }`, `write(rel, text)`, `bytes(rel)`,
 * `statFile(rel)`, `base(hash)` and `keepBase(text)` for the texts pages were
 * drawn from, `records` (`get(id)`, `put(record)`, `all()`), and
 * `pageScripts()`, `reader/build`'s `reviewScripts`:
 *
 *   const reviews = createReviews(content);
 *   await reviews.livePage(id, { send: url, as: 'm', now });     // { html }, or null
 *   reviews.receive({ copy, base, changes }, token, { as: 'm', now });
 *   await reviews.sentBack(id, { base });                        // { name, html }, for Import
 *
 *   reviewersOf(file, text, { writer });   // [{ alias, name }], several when it's shared
 *   stateOf(text, { now });                // { state: 'open' | 'read-only' | 'closed' | null, why, openUntil, liveUntil }
 *   progressOf(text);                      // { done, of }
 *   timeIn(text);                          // seconds its time: says it takes, or null
 *   aboutTime(seconds);                    // 'About 45 minutes', as its byline says it
 *   merge(base, ours, theirs);             // { text, conflicts }, line by line
 *   shortHash(text);                       // '1a2b3c4d5e6f', which stands for a text, as in branch-of:
 */

export { createContent } from '../src/content.js';
export { createReviews, reviewersOf } from '../src/review.js';
export { stateOf, shortHash, timeIn } from '../src/branches.js';
export { aboutTime } from '../src/pacing.js';
export { progressOf } from '../src/progress.js';
export { merge3 as merge } from '../src/merge3.js';
export { writer } from '../src/writer.js';
