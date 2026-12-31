/**
 * Who may ask reader for what (src/rules.js, gh-374): every route, asked for
 * as every kind of asker, and what came of it kept as a table in
 * test/fixtures/who-may-ask.md, so a change to the rules is a change there.
 * After one that's meant: WHO=write node --test test/rules.test.js
 */

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createServer, listenFrames, listenLive } from '../src/server.js';
import { allowed, RULES } from '../src/rules.js';

const TABLE = new URL('./fixtures/who-may-ask.md', import.meta.url);
const SERVER = new URL('../src/server.js', import.meta.url);

const from = (site, mode, dest) => ({ 'Sec-Fetch-Site': site, 'Sec-Fetch-Mode': mode, 'Sec-Fetch-Dest': dest });

// Each kind of asker: the name it asks for reader by, and what its browser says of it.
const ASKERS = {
  'The app': { headers: from('same-origin', 'cors', 'empty') },
  "A link on another site": { headers: from('cross-site', 'navigate', 'document') },
  "An image in a preview frame": { headers: from('same-site', 'no-cors', 'image') },
  "A preview frame's script": { headers: { Origin: 'null', ...from('same-site', 'cors', 'empty') } },
  "Another site's script": { headers: { Origin: 'https://other.example', ...from('cross-site', 'cors', 'empty') } },
  "Another site's `<script>`": { headers: from('cross-site', 'no-cors', 'script') },
  'A live page': { headers: from('same-site', 'cors', 'empty') },
  'A name reader has not been given': { host: 'elsewhere.example', headers: from('same-origin', 'cors', 'empty') },
};

// Every route, with a body for one that needs it to be read at all.
const ROUTES = [
  ['GET', '/'],
  ['HEAD', '/'],
  ['GET', '/read/note.md'],
  ['GET', '/app/main.js'],
  ['GET', '/content/note.md'],
  ['HEAD', '/content/note.md'],
  ['GET', '/content/dot.png'],
  ['GET', '/api/info'],
  ['GET', '/api/dev'],
  ['GET', '/api/tree'],
  ['HEAD', '/api/tree'],
  ['GET', '/api/start-day'],
  ['GET', '/api/copy?path=note.md'],
  ['GET', '/api/file?path=note.md'],
  ['GET', '/api/export?path=note.md'],
  ['POST', '/api/render', { text: '' }],
  ['POST', '/api/slides', { text: '' }],
  ['PUT', '/api/file', { path: 'new.md', text: '' }],
  ['POST', '/api/export', { path: 'note.md' }],
  ['POST', '/api/review-copy/close'],
  ['POST', '/api/import'],
  ['POST', '/api/merge', { path: 'gone.md' }],
  ['POST', '/api/new', { name: '../x' }],
  ['POST', '/api/branch', { from: 'gone.md', to: 'b.md' }],
  ['POST', '/api/start-day'],
  ['POST', '/api/copy', { path: 'gone.md' }],
  ['POST', '/api/promote', { path: 'gone.md', base: 'b.md' }],
  ['POST', '/api/rename', { moves: [] }],
  ['POST', '/api/trash', { path: 'gone.md' }],
  ['POST', '/api/restore', { trash: 'gone' }],
  ['POST', '/api/live-link', { path: 'gone.md' }],
  ['POST', '/api/extract', { path: 'gone.md' }],
  ['POST', '/api/unextract', { path: 'gone.md' }],
  ['OPTIONS', '/api/file'],
  ['POST', '/api/a-route-with-no-rule'],
  ['POST', '/'],
  ['DELETE', '/content/note.md'],
  ['GET', '/live/AAAAAAAAAAAAAAAAAAAAAA'],
  ['POST', '/live/AAAAAAAAAAAAAAAAAAAAAA/changes'],
];
const FRAME_ROUTES = [['GET', '/preview.html'], ['GET', '/preview.js'], ['GET', '/api/tree'], ['POST', '/api/file']];
const LIVE_ROUTES = [
  ['GET', '/live/AAAAAAAAAAAAAAAAAAAAAA'],
  ['POST', '/live/AAAAAAAAAAAAAAAAAAAAAA/changes'],
  ['OPTIONS', '/live/AAAAAAAAAAAAAAAAAAAAAA/changes'],
  ['GET', '/'],
  ['GET', '/app/main.js'],
  ['GET', '/content/note.md'],
  ['GET', '/api/tree'],
  ['PUT', '/api/file', { path: 'new.md', text: '' }],
  ['GET', '/preview.html'],
];

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reader-rules-'));
after(() => fs.rmSync(dir, { recursive: true, force: true }));
fs.writeFileSync(path.join(dir, 'note.md'), '# Note\n');
fs.writeFileSync(path.join(dir, 'dot.png'), Buffer.from('iVBORw0KGgo=', 'base64'));

async function listening() {
  const made = createServer({ root: dir, writer: 'Josh', dev: true, restarts: true });
  await new Promise((r) => made.server.listen(0, '127.0.0.1', r));
  after(() => made.server.close());
  return { port: made.server.address().port, framePort: await listenFrames(made), livePort: await listenLive(made) };
}

function ask(port, { host = '127.0.0.1', headers }, [method, url, body = {}]) {
  const writes = !['GET', 'HEAD', 'OPTIONS'].includes(method);
  const type = url.endsWith('/changes') ? 'text/plain' : 'application/json';
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, agent: false, method, path: url, headers: { Host: `${host}:${port}`, ...headers, ...(writes && { 'Content-Type': type }) } }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject);
    req.end(writes ? JSON.stringify(body) : undefined);
  });
}

/** The table as it is now: a row to a route, a column to an asker, `yes` for one let through to it, whatever it then said. */
async function whoMayAsk() {
  const { port, framePort, livePort } = await listening();
  const names = Object.keys(ASKERS);
  const table = async (at, routes, as = {}) => {
    const rows = [];
    for (const route of routes) {
      const cells = [];
      for (const name of names) {
        const status = await ask(at, { ...ASKERS[name], ...as }, route);
        assert.notEqual(status, 500, `${route[0]} ${route[1]}`);
        cells.push(status === 403 ? '-' : 'yes');
      }
      rows.push(`| \`${route[0]} ${route[1]}\` | ${cells.join(' | ')} |`);
    }
    return [`| | ${names.join(' | ')} |`, `|---|${names.map(() => ':-:|').join('')}`, ...rows].join('\n');
  };
  return `# Who may ask reader for what

Written by \`test/rules.test.js\`, which asks for every route as every kind of asker: \`yes\` is let through to the route, and \`-\` is refused, 403, before it's looked at.
The rules are in \`src/rules.js\`.

## The app's port

A live page isn't here: its address is let through to a 404, as any the app doesn't have is.

${await table(port, ROUTES)}

## The preview frames' address, \`frames.localhost\`

Asked for by that name, whoever asks.
Nothing but what a frame loads is there, so the API is a 404, and a write a 405.

${await table(port, FRAME_ROUTES, { host: 'frames.localhost' })}

## The preview frames' own port

${await table(framePort, FRAME_ROUTES)}

## The live port

Anyone's to ask, by any name: the link's id is what lets them in, and to send, the token its page carries, which the route checks.

${await table(livePort, LIVE_ROUTES)}
`;
}

test('who may ask for what is what the table says (gh-374)', async () => {
  const now = await whoMayAsk();
  if (process.env.WHO === 'write') fs.writeFileSync(TABLE, now);
  assert.equal(now, fs.readFileSync(TABLE, 'utf8'));
});

test('every route the server answers is in the table (gh-374)', () => {
  const asked = new Set(ROUTES.map(([, url]) => url.split('?')[0]));
  const routes = [...fs.readFileSync(SERVER, 'utf8').matchAll(/route === '([^']+)'/g)].map((m) => m[1]).filter((r) => r !== '/' && r !== '/preview.html');
  assert.ok(routes.length > 20);
  assert.deepEqual(routes.filter((r) => !asked.has(r)), []);
});

test('the first rule that matches decides, a path is matched whole or under its /**, and what none matches is refused (gh-374)', () => {
  const yes = () => true;
  const no = () => false;
  const rules = [
    { path: '/a/b', allow: no },
    { path: '/a/**', method: ['GET'], allow: [no, yes] },
    { on: 'frames', allow: yes },
  ];
  const r = (path, method = 'GET', on = 'app') => allowed({ on, path, method }, rules);
  assert.equal(r('/a/b'), false);
  assert.equal(r('/a/c'), true);
  assert.equal(r('/a/b/c'), true);
  assert.equal(r('/ab'), false);
  assert.equal(r('/a/c', 'POST'), false);
  assert.equal(r('/ab', 'GET', 'frames'), true);
  // reader's own last rule matches everything, and lets no one in.
  const last = RULES.at(-1);
  assert.deepEqual(Object.keys(last), ['path', 'allow']);
  assert.equal(last.path, '/**');
  assert.equal(last.allow(), false);
});
