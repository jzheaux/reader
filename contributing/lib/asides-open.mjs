// What's waiting for the AI in a review folder: each `~#` aside whose thread
// doesn't end in the AI's `~~c` reply; each reply of the AI's written `~c`, an aside of
// its own, which closing the thread doesn't close, to be made `~~c`; and each retro card,
// answer or vote not the AI's with no `A (<ai>):` after it in its block. In a second
// reviewer's branch of an item, gh-N/review.<name>.md, each signed aside not the AI's
// waits as `~#` does, but one its review.md has too is only counted there. Shared by
// send-watch.mjs and review-close.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { config, literal } from './config.mjs';

// Where a line is, as `<path from root>:<line>`, with / between folders on every system.
const where = (root, f, i) => `${path.relative(root, f).split(path.sep).join('/')}:${i + 1}`;

export function files(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...files(p));
    else if (e.name.endsWith('.md')) out.push(p);
  }
  return out;
}

/** The review.md that a second reviewer's file, `review.<name>.md`, is a branch of, or null for any other file. */
function branchOf(f) {
  return /^review\.[^.]+\.md$/.test(path.basename(f)) ? path.join(path.dirname(f), 'review.md') : null;
}

// Whose asides wait on the AI, as the aliases after `~`, or a reply's `~~`: the
// contributor's alone, or, in a second reviewer's branch, any without the AI's `c`.
const CONTRIBUTOR = '#(?=\\s|$)';
const ANYONE = '[^\\s\\[~c]{1,4}(?=\\s|\\[|$)';

export function open(root, dir = root, { ai } = config()) {
  const found = [];
  const mine = new RegExp(`\\(${literal(ai)}\\)`);
  const answer = new RegExp(`^A \\(${literal(ai)}\\):`);
  for (const f of files(dir)) {
    const lines = fs.readFileSync(f, 'utf8').split('\n');
    // What's in a fence is a sample, as in a card that sketches a syntax, not a thing to answer.
    let fence = false;
    const fenced = lines.map((l) => {
      if (/^\s*(```|~~~)/.test(l)) { fence = !fence; return true; }
      return fence;
    });
    // A try file may show an aside as a sample, so only an aside signed by the contributor alone is theirs.
    // `~# [x]` closes its thread, as gh-199 will: it, and their asides before it under the
    // same line, wait on no one. A plain `~#` after it starts a new one.
    const main = branchOf(f);
    const who = main ? ANYONE : CONTRIBUTOR;
    const aside = new RegExp(`^\\s*~(${who})`);
    const reply = new RegExp(`^\\s*~~${who}`);
    const closed = new RegExp(`^\\s*~${who}(\\[[^\\]]*\\])?\\s+\\[[xX]\\]`);
    const closes = (s) => closed.test(s);
    // What the branch came with waits in the file it's of, not twice.
    const had = new Set(main && fs.existsSync(main) ? fs.readFileSync(main, 'utf8').split('\n').map((l) => l.trim()) : []);
    lines.forEach((l, i) => {
      const by = !fenced[i] && aside.exec(l)?.[1];
      if (!by || closes(l) || had.has(l.trim())) return;
      // An aside's next lines start with its mark too (gh-305): one aside, waiting once.
      // One that names its words, `~r[words]`, starts another.
      if (i > 0 && !fenced[i - 1] && aside.exec(lines[i - 1])?.[1] === by && !l.trim().startsWith(`~${by}[`)) return;
      let answered = false;
      let unthreaded = null;
      // to the end of its paragraph: an aside can go onto a line of its own (a code sample)
      // Its answer comes straight after it, among the asides under the same line. Past
      // the next line of text, a ~c is about that, and answers something else.
      for (let j = i + 1; j < lines.length && lines[j].trim(); j++) {
        // A thread's replies (gh-199): the AI's answers it, and the contributor's,
        // `~~#`, asks again. An answer written `~c` is an aside of its own, left
        // open when the thread is closed: it answers, but waits to be made `~~c`.
        if (/^\s*~~c\b/.test(lines[j]) || closes(lines[j])) answered = true;
        else if (/^\s*~c\b/.test(lines[j])) {
          answered = true;
          unthreaded ??= j;
        } else if (reply.test(lines[j])) answered = false;
        else if (!/^\s*~/.test(lines[j]) && !/^\s*(`|\s)/.test(lines[j])) break;
      }
      if (!answered) found.push({ key: `${f}\u0000${l.trim()}`, at: where(root, f, i), text: l.trim() });
      if (unthreaded != null) {
        const said = lines[unthreaded].trim();
        found.push({ key: `${f}\u0000${said}`, at: where(root, f, unthreaded), text: `${said} (a reply written ~c: make it ~~c)` });
      }
    });
    // A card only means something to answer in a retro; a try file may just show one.
    if (path.basename(f) === 'retro.md') lines.forEach((l, i) => {
      if (fenced[i] || !/^(Good|Bad|Try|Q|A|\+1)\b[^:]*:?/.test(l) || mine.test(l)) return;
      if (!/^(Good|Bad|Try|Q|A)( \[[ x]\])?( \([^)]*\))?:|^\+1/.test(l)) return;
      let answered = false;
      for (let j = i + 1; j < lines.length && lines[j].trim(); j++) {
        if (answer.test(lines[j])) answered = true;
      }
      // A closed Good or Bad is finished with, whatever is under it.
      let top = i;
      while (top > 0 && lines[top - 1].trim()) top--;
      if (/^(Good|Bad) \[x\]/.test(lines[top])) answered = true;
      if (!answered) found.push({ key: `${f}\u0000${l.trim()}`, at: where(root, f, i), text: l.trim() });
    });
  }
  return found;
}

// What's waiting on the reviewer in a day folder's review.md files (the index and each
// gh-N/review.md; older days' review/gh-N.md too): each box not
// fully ticked, a staged one (`- [x][ ][ ]`) included, but not the Send box; each
// criterion, `1) [ ]`, not ticked; each `Try:` card not yet tried; and each set of
// choices with none picked.
export function boxes(root, dir = root, { ai } = config()) {
  const found = [];
  const send = new RegExp(`Send to ${literal(ai)}\\b`);
  for (const f of files(dir).filter((p) => path.basename(p) === 'review.md' || path.basename(path.dirname(p)) === 'review')) {
    let fence = false;
    // A run of `- ( )` choices, asides allowed between them, an answer's indented lines
    // included, is one question; it waits until one is picked. A choice's own lines,
    // indented under it after a blank, as a closing comment's quote, keep it going,
    // as they're its item's. So does a field of choices, `@ Label: ( ) a ( ) b`.
    let group = null;
    let aside = false;
    // Blank lines since the last choice, which end the run unless a choice's own lines follow.
    let blank = false;
    const endGroup = () => {
      if (group && !group.picked) found.push({ at: group.at, text: group.text });
      group = null;
    };
    fs.readFileSync(f, 'utf8').split('\n').forEach((l, i) => {
      if (/^\s*(```|~~~)/.test(l)) { endGroup(); fence = !fence; }
      if (!fence && /^\s*[-*+] \([ xX]\)/.test(l)) {
        if (group && blank && /^\s*/.exec(l)[0].length !== group.indent) endGroup();
        if (!group) group = { at: where(root, f, i), text: l.trim(), picked: false, indent: /^\s*/.exec(l)[0].length };
        if (/^\s*[-*+] \([xX]\)/.test(l)) group.picked = true;
        aside = false;
        blank = false;
        return;
      }
      if (!fence && group && !l.trim()) { blank = true; return; }
      if (!fence && group && /^\s*/.exec(l)[0].length > group.indent && !/^\s*~/.test(l)) { aside = false; return; }
      if (!fence && group && (/^\s*~/.test(l) || (aside && /^\s+\S/.test(l)))) {
        aside = true;
        return;
      }
      aside = false;
      endGroup();
      if (!fence && /^\s*@ [^:]*:\s*\([ xX]\)/.test(l) && !/\([xX]\)/.test(l)) {
        found.push({ at: where(root, f, i), text: l.trim() });
        return;
      }
      if (!fence && (/^\s*(\d+|[a-z])\) \[ \]/.test(l) || /^Try( \[ \])?( \([^)]*\))?:/.test(l))) {
        found.push({ at: where(root, f, i), text: l.trim() });
        return;
      }
      if (fence || !/^\s*[-*+] (\[[ xX]\])+/.test(l) || !/^\s*[-*+] (\[[xX]\])*\[ \]/.test(l)) return;
      if (send.test(l)) return;
      found.push({ at: where(root, f, i), text: l.trim() });
    });
    endGroup();
  }
  return found;
}

// Each line straight after one of the AI's asides or replies (`~c`, `~~c`)
// that's indented past its `~` and isn't an aside itself: an aside's next line
// starts with its own mark (docs/asides.md, gh-305), so this one, written as
// one used to be, reads as the page's text. It may be the page, an item's
// words carrying on, so these are to look at, not waiting on anyone.
export function runOn(root, dir = root) {
  const found = [];
  for (const f of files(dir)) {
    const lines = fs.readFileSync(f, 'utf8').split('\n');
    let fence = false;
    let at = -1;
    lines.forEach((l, i) => {
      if (/^\s*(```|~~~)/.test(l)) { fence = !fence; at = -1; return; }
      if (fence || !l.trim()) { at = -1; return; }
      const mark = /^(\s*)~~?c(\s|$)/.exec(l);
      if (mark) { at = mark[1].length; return; }
      if (/^\s*~/.test(l)) { at = -1; return; }
      // Indented past it, as a line carrying it on was before.
      if (at >= 0 && /^\s*/.exec(l)[0].length > at) found.push({ at: where(root, f, i), text: l.trim() });
      at = -1;
    });
  }
  return found;
}

// asides-open.mjs <day folder>: both lists, for handing over a round.
export function main(argv) {
  const dir = path.resolve(argv[0] || '.');
  const say = (title, list) => {
    console.log(`${title}: ${list.length}`);
    for (const a of list) console.log(`  ${a.at}: ${a.text.slice(0, 120)}`);
  };
  say(`Waiting on ${config().ai}`, open(dir));
  say('Waiting on you', boxes(dir));
  const loose = runOn(dir);
  if (loose.length) say('To check, a reply\'s line indented, as before gh-305, which now reads as the page\'s', loose);
}
