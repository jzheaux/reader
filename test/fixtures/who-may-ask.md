# Who may ask reader for what

Written by `test/rules.test.js`, which asks for every route as every kind of asker: `yes` is let through to the route, and `-` is refused, 403, before it's looked at.
The rules are in `src/rules.js`.

## The app's port

A live page isn't here: its address is let through to a 404, as any the app doesn't have is.

| | The app | A link on another site | An image in a preview frame | A preview frame's script | Another site's script | Another site's `<script>` | A live page | A name reader has not been given |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `GET /` | yes | yes | yes | yes | yes | yes | yes | - |
| `HEAD /` | yes | yes | yes | yes | yes | yes | yes | - |
| `GET /read/note.md` | yes | yes | yes | yes | yes | yes | yes | - |
| `GET /app/main.js` | yes | yes | yes | yes | yes | yes | yes | - |
| `GET /content/note.md` | yes | yes | yes | - | - | - | - | - |
| `HEAD /content/note.md` | yes | yes | yes | - | - | - | - | - |
| `GET /content/dot.png` | yes | yes | yes | - | - | - | - | - |
| `GET /api/info` | yes | - | - | - | - | - | - | - |
| `GET /api/dev` | yes | - | - | - | - | - | - | - |
| `GET /api/tree` | yes | - | - | - | - | - | - | - |
| `HEAD /api/tree` | yes | - | - | - | - | - | - | - |
| `GET /api/start-day` | yes | - | - | - | - | - | - | - |
| `GET /api/copy?path=note.md` | yes | - | - | - | - | - | - | - |
| `GET /api/file?path=note.md` | yes | - | - | - | - | - | - | - |
| `GET /api/export?path=note.md` | yes | - | - | - | - | - | - | - |
| `POST /api/render` | yes | - | - | - | - | - | - | - |
| `POST /api/slides` | yes | - | - | - | - | - | - | - |
| `PUT /api/file` | yes | - | - | - | - | - | - | - |
| `POST /api/export` | yes | - | - | - | - | - | - | - |
| `POST /api/review-copy/close` | yes | - | - | - | - | - | - | - |
| `POST /api/import` | yes | - | - | - | - | - | - | - |
| `POST /api/merge` | yes | - | - | - | - | - | - | - |
| `POST /api/new` | yes | - | - | - | - | - | - | - |
| `POST /api/branch` | yes | - | - | - | - | - | - | - |
| `POST /api/start-day` | yes | - | - | - | - | - | - | - |
| `POST /api/copy` | yes | - | - | - | - | - | - | - |
| `POST /api/promote` | yes | - | - | - | - | - | - | - |
| `POST /api/rename` | yes | - | - | - | - | - | - | - |
| `POST /api/trash` | yes | - | - | - | - | - | - | - |
| `POST /api/restore` | yes | - | - | - | - | - | - | - |
| `POST /api/live-link` | yes | - | - | - | - | - | - | - |
| `POST /api/extract` | yes | - | - | - | - | - | - | - |
| `POST /api/unextract` | yes | - | - | - | - | - | - | - |
| `OPTIONS /api/file` | yes | - | - | - | - | - | - | - |
| `POST /api/a-route-with-no-rule` | yes | - | - | - | - | - | - | - |
| `POST /` | - | - | - | - | - | - | - | - |
| `DELETE /content/note.md` | yes | - | - | - | - | - | - | - |
| `GET /live/AAAAAAAAAAAAAAAAAAAAAA` | yes | yes | yes | yes | yes | yes | yes | - |
| `POST /live/AAAAAAAAAAAAAAAAAAAAAA/changes` | - | - | - | - | - | - | - | - |

## The preview frames' address, `frames.localhost`

Asked for by that name, whoever asks.
Nothing but what a frame loads is there, so the API is a 404, and a write a 405.

| | The app | A link on another site | An image in a preview frame | A preview frame's script | Another site's script | Another site's `<script>` | A live page | A name reader has not been given |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `GET /preview.html` | yes | yes | yes | yes | yes | yes | yes | yes |
| `GET /preview.js` | yes | yes | yes | yes | yes | yes | yes | yes |
| `GET /api/tree` | yes | yes | yes | yes | yes | yes | yes | yes |
| `POST /api/file` | yes | yes | yes | yes | yes | yes | yes | yes |

## The preview frames' own port

| | The app | A link on another site | An image in a preview frame | A preview frame's script | Another site's script | Another site's `<script>` | A live page | A name reader has not been given |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `GET /preview.html` | yes | yes | yes | yes | yes | yes | yes | - |
| `GET /preview.js` | yes | yes | yes | yes | yes | yes | yes | - |
| `GET /api/tree` | yes | yes | yes | yes | yes | yes | yes | - |
| `POST /api/file` | yes | yes | yes | yes | yes | yes | yes | - |

## The live port

Anyone's to ask, by any name: the link's id is what lets them in, and to send, the token its page carries, which the route checks.

| | The app | A link on another site | An image in a preview frame | A preview frame's script | Another site's script | Another site's `<script>` | A live page | A name reader has not been given |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `GET /live/AAAAAAAAAAAAAAAAAAAAAA` | yes | yes | yes | yes | yes | yes | yes | yes |
| `POST /live/AAAAAAAAAAAAAAAAAAAAAA/changes` | yes | yes | yes | yes | yes | yes | yes | yes |
| `OPTIONS /live/AAAAAAAAAAAAAAAAAAAAAA/changes` | yes | yes | yes | yes | yes | yes | yes | yes |
| `GET /` | - | - | - | - | - | - | - | - |
| `GET /app/main.js` | - | - | - | - | - | - | - | - |
| `GET /content/note.md` | - | - | - | - | - | - | - | - |
| `GET /api/tree` | - | - | - | - | - | - | - | - |
| `PUT /api/file` | - | - | - | - | - | - | - | - |
| `GET /preview.html` | - | - | - | - | - | - | - | - |
