/**
 * Two texts' lines matched, as long a run in common as can be: how a
 * review's lines are found in a branch that's changed since (src/answers.js,
 * features/asides/review.js), and how a branch is merged (src/merge3.js).
 */

// How many lines the two may have to differ by, of those that are in both,
// before it's given up: past this it takes too much of a server's time and memory.
const MOST = 5000;

/**
 * For each line of `a`, the line of `b` it is, or -1. It costs what the two
 * differ by, not how long they are (Myers's algorithm), and a line that's
 * in only one of them costs nothing. When they differ by too much, it calls
 * `tooFar`, which may throw; if it doesn't, only the lines the same at both
 * ends are matched.
 */
export function matched(a, b, tooFar = () => {}) {
  const out = new Array(a.length).fill(-1);
  let lo = 0;
  while (lo < a.length && lo < b.length && a[lo] === b[lo]) out[lo] = lo++;
  let [n, m] = [a.length, b.length];
  while (n > lo && m > lo && a[n - 1] === b[m - 1]) out[--n] = --m;

  // What's between, less the lines only one of them has.
  const shared = (list, end, other) => {
    const has = new Set(other);
    return Array.from({ length: end - lo }, (_, i) => lo + i).filter((i) => has.has(list[i]));
  };
  const xs = shared(a, n, b.slice(lo, m));
  const ys = shared(b, m, a.slice(lo, n));
  const same = (x, y) => a[xs[x]] === b[ys[y]];

  // `rows[d][i]`: how far into `xs` `d` differences get, having skipped
  // `i` of its lines and `d - i` of `ys`'s, or less of each as they match.
  const rows = [];
  const [w, h] = [xs.length, ys.length];
  if (Math.abs(w - h) > MOST) {
    tooFar();
    return out;
  }
  /** Whether the last of `d` differences, the `i`th way, skipped a line of `ys`; and where in `xs` that left it. */
  const skipped = (d, i) => {
    if (!d) return [false, 0];
    const row = rows[d - 1];
    const down = i === 0 || (i < d && row[i - 1] < row[i]);
    return [down, down ? row[i] : row[i - 1] + 1];
  };
  let d = 0;
  for (let done = false; !done; d++) {
    if (d > MOST) {
      tooFar();
      return out;
    }
    const row = new Int32Array(d + 1);
    for (let i = 0; i <= d && !done; i++) {
      let [, x] = skipped(d, i);
      let y = x - (2 * i - d);
      while (x < w && y < h && same(x, y)) {
        x++;
        y++;
      }
      row[i] = x;
      done = x >= w && y >= h;
    }
    rows.push(row);
  }
  // Back from the end, a difference at a time.
  let [x, y] = [w, h];
  while (d--) {
    const [down, from] = skipped(d, (x - y + d) / 2);
    while (x > from) out[xs[--x]] = ys[--y];
    if (down) y--;
    else x--;
  }
  return out;
}
