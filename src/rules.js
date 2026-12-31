/**
 * Who may ask reader for what (gh-374): one ordered list, apart from the
 * routes. The first rule that matches a request decides it, before any
 * route is looked at, and the last lets no one in; so a route with no rule
 * of its own has its neighbours': one under `/api/` is the app's alone.
 *
 * test/fixtures/who-may-ask.md is what comes of it, every route by every
 * kind of asker.
 *
 * A request, as `asking` gives it: `on`, which of reader's addresses it came
 * to, `app` or `frames`; `as`, whose name it asked for reader by, `ours`
 * (this machine's, or one reader was started with), `reviewer`
 * (`--review-host`), or null for any other, which is what stops DNS
 * rebinding; its `method` and `path`; and, as the browser says it
 * (Sec-Fetch-*), the `site` it came from, and its `mode` and `dest`.
 */

const READS = ['GET', 'HEAD'];

// The askers. Each says whether a request is theirs.

/** The app's own page, an address typed in, or a client that isn't a browser, which doesn't say. */
const theApp = (r) => r.as === 'ours' && [undefined, 'none', 'same-origin'].includes(r.site);

/**
 * A link followed from anywhere (a message, a bookmark, another device's
 * copy of a line's address): a top-level visit, which the site it's on
 * can't read.
 */
const aVisit = (r) => r.as === 'ours' && READS.includes(r.method) && r.mode === 'navigate' && r.dest === 'document';

/**
 * An image drawn in a page. The preview frames are another origin, and
 * sandboxed besides, so what they ask of the app is cross-site, or same-site
 * from the frames' port, with no Referer to tell it from anyone else's; all
 * they need of it is a note's images.
 */
const anImage = (r) => r.as === 'ours' && READS.includes(r.method) && r.dest === 'image';

/** Any page at all, another site's too, that asks for reader by a name of ours. */
const anyPage = (r) => r.as === 'ours';

/** Someone reviewing: what lets them in is the live page's address, or the copy's token, never where they ask from. */
const aReviewer = (r) => r.as === 'ours' || r.as === 'reviewer';

const noOne = () => false;

/** `on`, `path` (`/**` at its end for all under it) and `method` are what a rule matches, any when it doesn't say. */
export const RULES = [
  // What a frame loads, and nothing else is there. Opaque frames load it, so it's any page's.
  { on: 'frames', allow: anyPage },
  { path: '/r/**', allow: aReviewer },
  { path: '/api/send-back', allow: aReviewer },
  { path: '/api/**', allow: theApp },
  { path: '/content/**', allow: [theApp, aVisit, anImage] },
  // The app's own pages, scripts and styles, the same for everyone.
  { path: '/**', method: READS, allow: anyPage },
  { path: '/**', allow: noOne },
];

const matches = (rule, r) => (!rule.on || rule.on === r.on)
  && (!rule.method || rule.method.includes(r.method))
  && (!rule.path || (rule.path.endsWith('/**') ? r.path.startsWith(rule.path.slice(0, -2)) : r.path === rule.path));

/** Whether `rules` let the request `r` through: the first that matches says, and none refuses it. */
export function allowed(r, rules = RULES) {
  const rule = rules.find((one) => matches(one, r));
  return Boolean(rule) && [rule.allow].flat().some((asker) => asker(r));
}

/** The request `req`, for the rules: `on` and `as` are the server's to say, and `path` is the one its routes go by. */
export function asking(req, { on, as, path }) {
  const said = (name) => req.headers[`sec-fetch-${name}`];
  return { on, as, path, method: req.method, site: said('site'), mode: said('mode'), dest: said('dest') };
}
