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
 * to, `app`, `frames` or `live`, the port live pages have to themselves
 * (gh-326); `ours`, whether the name it asked for reader by is this
 * machine's, or one reader was started with, which is what stops DNS
 * rebinding; its `method` and `path`; and, as the browser says it
 * (Sec-Fetch-*), the `site` it came from, and its `mode` and `dest`.
 */

const READS = ['GET', 'HEAD'];

// The askers. Each says whether a request is theirs.

/** The app's own page, an address typed in, or a client that isn't a browser, which doesn't say. */
const theApp = (r) => r.ours && [undefined, 'none', 'same-origin'].includes(r.site);

/**
 * A link followed from anywhere (a message, a bookmark, another device's
 * copy of a line's address): a top-level visit, which the site it's on
 * can't read.
 */
const aVisit = (r) => r.ours && READS.includes(r.method) && r.mode === 'navigate' && r.dest === 'document';

/**
 * An image drawn in a page. The preview frames are another origin, and
 * sandboxed besides, so what they ask of the app is cross-site, or same-site
 * from the frames' port, with no Referer to tell it from anyone else's; all
 * they need of it is a note's images.
 */
const anImage = (r) => r.ours && READS.includes(r.method) && r.dest === 'image';

/** Any page at all, another site's too, that asks for reader by a name of ours. */
const anyPage = (r) => r.ours;

/**
 * Anyone, by any name, from anywhere. What lets them in is the link, whose
 * id can't be guessed, and to send, the token its page carries; the route
 * checks both, as nothing about where a request came from says it has them.
 */
const anyone = () => true;

const noOne = () => false;

/** `on`, `path` (`/**` at its end for all under it) and `method` are what a rule matches, any when it doesn't say. */
export const RULES = [
  // The port that may be let out: live pages, what's sent to them, and nothing else.
  { on: 'live', path: '/live/**', allow: anyone },
  { on: 'live', allow: noOne },
  // What a frame loads, and nothing else is there. Opaque frames load it, so it's any page's.
  { on: 'frames', allow: anyPage },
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

/** The request `req`, for the rules: `on` and `ours` are the server's to say, and `path` is the one its routes go by. */
export function asking(req, { on, ours, path }) {
  const said = (name) => req.headers[`sec-fetch-${name}`];
  return { on, ours, path, method: req.method, site: said('site'), mode: said('mode'), dest: said('dest') };
}
