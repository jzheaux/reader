/**
 * How much may be sent to reader from beyond this machine (gh-375): two
 * things, counted apart, so neither uses up the other.
 *
 * Sends with a good token are a rate, counted by the link they're for
 * (`limiter`). Sends with a bad one are failed authorizations, counted by
 * the address they came from (`lockout`, `senderOf`), which is then refused
 * whatever it sends, for a while.
 */

import net from 'node:net';

const MINUTE = 60 * 1000;

/**
 * What a link may take: ten people on one form, each ticking a box, a send
 * of its own, every five seconds. Over a minute, so whoever meets it waits
 * seconds.
 */
export const LINK_SENDS = { max: 120, per: MINUTE };

/** How many bad tokens an address may send, in how long, before it's refused, and for how long. */
export const BAD_TOKENS = { max: 10, per: 10 * MINUTE, out: 10 * MINUTE };

// How many keys are kept before what's past is looked for and forgotten.
const MANY = 10000;

const secondsTo = (then, at) => Math.max(1, Math.ceil((then - at) / 1000));

/**
 * A count of what each key does in a while, `{ max, per }` ms: `take(key)`
 * counts one more and gives back 0, or, once the key has had its `max` in
 * the last `per`, the seconds until it may again, counting nothing.
 */
export function limiter({ max, per }, now = Date.now) {
  const seen = new Map();
  return (key) => {
    const at = now();
    if (seen.size > MANY) for (const [k, times] of seen) if (times.at(-1) <= at - per) seen.delete(k);
    const times = (seen.get(key) ?? []).filter((t) => t > at - per);
    seen.set(key, times);
    if (times.length >= max) return secondsTo(times[0] + per, at);
    times.push(at);
    return 0;
  };
}

/**
 * Who's locked out for failing `max` times in `per` ms, for `out` ms from
 * the last of them: `left(key)`, the seconds it still is, or 0; and
 * `failed(key)`, one more failure. A null key is no one's, and never is.
 */
export function lockout({ max, per, out }, now = Date.now) {
  const keys = new Map();
  return {
    left(key) {
      const until = keys.get(key)?.until ?? 0;
      return until > now() ? secondsTo(until, now()) : 0;
    },
    failed(key) {
      if (key === null) return;
      const at = now();
      if (keys.size > MANY) for (const [k, { times, until }] of keys) if (until <= at && !(times.at(-1) > at - per)) keys.delete(k);
      const times = [...(keys.get(key)?.times ?? []).filter((t) => t > at - per), at];
      // Once out, it starts again from none.
      keys.set(key, times.length >= max ? { times: [], until: at + out } : { times, until: 0 });
    },
  };
}

/** An IP address as it's kept: an IPv4 one the same however it's written, less a port; null for what isn't one. */
function plain(address) {
  const ip = String(address ?? '').trim().toLowerCase()
    .replace(/^\[(.*)\](:\d+)?$/, '$1')
    .replace(/^(\d+\.\d+\.\d+\.\d+):\d+$/, '$1')
    .replace(/^::ffff:(?=\d+\.)/, '');
  return net.isIP(ip) ? ip : null;
}

const isLoopback = (ip) => ip === '::1' || ip.startsWith('127.');

/**
 * The address a request came from. When that's this machine, a proxy here
 * may have passed it on (`tailscale serve` does): it's then the last in
 * X-Forwarded-For, the one that proxy added, since a sender can make up the
 * rest. Null when it added none, or only this machine's: everyone through
 * it would look the same, so no one is told apart.
 */
export function senderOf(req) {
  const from = plain(req.socket.remoteAddress);
  if (from && !isLoopback(from) && from !== plain(req.socket.localAddress)) return from;
  const passed = plain(String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1));
  return passed && !isLoopback(passed) ? passed : null;
}
