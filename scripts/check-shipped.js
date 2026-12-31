/**
 * Makes a review copy and draws a live page with reader as it's shipped,
 * from the files at `app`, and fails when one of them is missing: the
 * Docker image and the desktop app each choose which files they take.
 *
 *   node scripts/check-shipped.js desktop/dist/mac-arm64/Reader.app/Contents/Resources/app
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const app = process.argv[2];
if (!app) {
  console.error('usage: node scripts/check-shipped.js <the folder reader is in>');
  process.exit(2);
}
const from = (file) => import(pathToFileURL(path.resolve(app, file)));
// As installed, it finds esbuild where it is, not where whoever's checking says.
delete process.env.ESBUILD_BINARY_PATH;

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reader-shipped-'));
try {
  // The server too, which both start: it loads what these alone don't.
  await from('src/server.js');
  const { createContent } = await from('src/content.js');
  const { createReviews } = await from('src/review.js');
  fs.writeFileSync(path.join(dir, 'story.maria.md'), '---\nreviewer m: Maria\nmode: commenting\nlive-until: 2999-01-01\n---\n\nThe dog ran.\n\n```erlang\nok.\n```\n');
  const reviews = createReviews(createContent(dir));
  const copy = await reviews.exportCopy('story.maria.md');
  const { id } = reviews.liveLink('story.maria.md');
  const live = await reviews.livePage(id, { send: '/live' });
  for (const [what, page] of [['review copy', copy], ['live page', live]]) {
    if (!page?.html.includes('window.ReviewCopy = ') || !page.html.includes('The dog ran.')) throw new Error(`the ${what} isn't one`);
  }
  console.log(`${app}: made a review copy and a live page`);
} catch (err) {
  console.error(`${app}: ${err.message}`);
  process.exitCode = 1;
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
