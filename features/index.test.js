import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { FEATURES, checkRequires } from './index.js';

test('each feature in the list has the features it requires before it', () => {
  assert.equal(checkRequires(FEATURES), FEATURES);
  assert.deepEqual(FEATURES.find((f) => f.name === 'steps').requires, ['fields', 'definitions', 'tasks', 'badges']);
});

test('a list without a feature another requires fails, naming both', () => {
  const without = FEATURES.filter((f) => f.name !== 'badges');
  assert.throws(() => checkRequires(without), { message: 'The steps feature requires badges, which isn\'t in the list of features' });
});

test('a list with a required feature after the one requiring it fails, naming both', () => {
  const base = { name: 'base' };
  const built = { name: 'built', requires: ['base'] };
  assert.deepEqual(checkRequires([base, built]), [base, built]);
  assert.throws(() => checkRequires([built, base]), { message: 'The built feature requires base, which has to come before it in the list of features' });
});

test('a raw feature comes before the rest, wherever it is in the list, as tasks does before steps', () => {
  const base = { name: 'base', raw: true };
  const built = { name: 'built', requires: ['base'] };
  assert.deepEqual(checkRequires([built, base]), [built, base]);
  assert.throws(() => checkRequires([{ name: 'built', raw: true, requires: ['base'] }, { name: 'base' }]), /built feature requires base/);
});

test('a feature with only a late plugin comes after the rest, wherever it is in the list; one with a plugin too goes by its plugin', () => {
  const late = () => {};
  const base = { name: 'base' };
  const built = { name: 'built', late, requires: ['base'] };
  assert.deepEqual(checkRequires([built, base]), [built, base]);
  assert.throws(() => checkRequires([{ name: 'built', requires: ['base'] }, { name: 'base', late }]), /built feature requires base, which has to come before it/);
  // as asides does, raw and late, before the rest
  const both = [{ name: 'base', raw: true, plugin: late, late }, { name: 'built', requires: ['base'] }];
  assert.equal(checkRequires(both), both);
  assert.equal(checkRequires([...both].reverse()).length, 2);
});

// --- what each reads, by its source (gh-296) ----------------------------------

const HERE = new URL('./', import.meta.url);
const uncommented = (s) => s.replace(/\/\*[^]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '');
/** What each feature draws, its scripts less the selectors in them, and the classes and token types it looks for. */
const SOURCES = new Map(FEATURES.map(({ name }) => {
  const files = readdirSync(new URL(`${name}/`, HERE)).filter((f) => /\.(js|css)$/.test(f) && !/\.test\./.test(f));
  const [js, css] = ['.js', '.css'].map((ext) => files.filter((f) => f.endsWith(ext)).map((f) => uncommented(readFileSync(new URL(`${name}/${f}`, HERE), 'utf8'))).join('\n'));
  const LOOKUP = /(?:querySelector(?:All)?|closest|matches)(?:\?\.)?\(\s*(['`"])(.*?)\1/g;
  const selectors = `${css.replace(/\{[^{}]*\}/g, '{}')}\n${[...js.matchAll(LOOKUP)].map((m) => m[2]).join('\n')}`;
  return [name, {
    draws: js.replace(LOOKUP, ''),
    classes: new Set([...selectors.matchAll(/\.([a-z][\w-]*)/g)].map((m) => m[1])),
    types: new Set([...js.matchAll(/\.type [!=]== '(\w+)'/g)].map((m) => m[1])),
    makes: new Set([...js.matchAll(/(?:Token\(|\.push\()'(\w+)', '|renderer\.rules\.(\w+) = /g)].map((m) => m[1] ?? m[2])),
  }];
}));
const mentions = (s, word) => new RegExp(`(?<![\\w-])${word}(?![\\w-])`).test(s);

test('each feature names in `requires` the ones whose classes and tokens it reads', () => {
  // The page's own, which every feature may read.
  const src = new URL('../src/', HERE);
  const core = ['columns.js', 'columns.css', 'render.js', 'page.js'].map((f) => readFileSync(new URL(f, src), 'utf8')).join('\n');
  // And markdown-it's own tokens.
  const plain = new Set(['inline', 'text', 'fence', 'code_block', 'code_inline', 'softbreak', 'hardbreak', 'image', 'html_block', 'html_inline', 'hr',
    ...['paragraph', 'heading', 'list_item', 'bullet_list', 'ordered_list', 'blockquote', 'link', 'em', 'strong', 's', 'table', 'tr', 'td', 'th'].flatMap((t) => [`${t}_open`, `${t}_close`])]);
  const missing = [];
  for (const { name, requires = [] } of FEATURES) {
    const mine = SOURCES.get(name);
    const read = (what, others) => {
      if (others.length && !others.some((o) => requires.includes(o))) missing.push(`${name} reads ${what}, ${others.join(' or ')}'s`);
    };
    const rest = [...SOURCES].filter(([n]) => n !== name);
    for (const c of mine.classes) if (!mentions(mine.draws, c) && !mentions(core, c)) read(`.${c}`, rest.filter(([, s]) => mentions(s.draws, c)).map(([n]) => n));
    for (const t of mine.types) if (!plain.has(t) && !mine.makes.has(t)) read(t, rest.filter(([, s]) => s.makes.has(t)).map(([n]) => n));
  }
  assert.deepEqual(missing, []);
});
