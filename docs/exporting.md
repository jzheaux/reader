---
title: Export and print
---

← [Contents](index.md)

## One HTML file

The export icon at the end of a document's row, shown when the row is
hovered or open, saves it as one HTML file: the rendered page, with its stylesheet and
the images it takes from the directory inside it. Nothing in that file draws:
a diagram or a puzzle is in it as the preview drew it, the puzzle as far as
it's been played.

A deck, `type: slides` or `type: workbook`, is saved as its pages, as Work
shows them, one after another and without its speaker notes. A document is
saved whole, `---` parts and all, with its masthead.

## A review copy

To send a document to someone who doesn't have reader, branch it (the branch icon on its row), and in the branch's front matter say who reviews it and that it's for commenting, filling in its form, or both ([For commenting](asides.md#for-commenting)):

```markdown
---
reviewer m: Maria
mode: commenting
branch-of: story.md@1a2b3c4d5e6f
---
```

`branch-of` is written for you when you branch.
Put what's only for the reviewer, such as how to review it, in an [`::: unmerged`](layout.md#only-in-this-branch) block, which is left out when the branch is merged.

**Export** on the branch's row then saves `story.draft.review.html`, one file to email or AirDrop, that opens in any browser and reads as the preview does, with the margin beside it.
The reviewer writes asides there as you do in reader, beside a line, about words they select, or as a reply, each in their name.
They can [change or delete](asides.md#writing-one-from-the-page) their own asides too, and no one else's.
In `mode: commenting, filling`, or `filling` alone, they fill in its [form](forms.md#sent-for-review) as you would in Work: its boxes, choices, fields, blanks and dates.
Whose name is found without asking when it can be: the reviewer the branch is named for (`part-1.jack.md` is Jack's, by first name or whole name, lower case, accents dropped); else the one reviewer the branch declares that the text it started from doesn't; else the only reviewer besides you.
When none of those comes down to one person, the page asks once who's reviewing.
A thread's box is yours to tick, so on the copy it can't be.
The page keeps their asides and answers if it's closed.

**Send back** is pressed once.
It saves a new copy of the page, `story.draft.maria.review.html`, with their asides and answers written into it, for them to send you.
The page says it's saved, not sent, and which file to send you, for as long as they keep it.
**Import**, beside New in the file list, takes that file and puts their asides into the branch, each under the line it was under, found by its text, so you can already be working in the branch, and their answers on the lines they answered, found so too.
An aside of theirs that the copy came with, and that they changed or deleted on it, is changed or deleted in the branch.
Nothing else in the file is read: it isn't opened or run.

An import is refused, saying why, if the file isn't a review copy sent back, or wasn't sent from this reader; if it changes anything but the reviewer's own asides and the form, ticks a thread's box, or has an aside signed by someone else, about a topic the branch doesn't declare, or with HTML, an image, or a link that runs a script; if its asides' or answers' lines, or an aside it changes, have changed in the branch since, or you've replied to one it deletes; or if the copy was already taken back, or its branch merged.
The copy runs only its own scripts and loads nothing from anywhere, so an image of the document's is in it, or isn't shown.
A deck can't be sent for review yet.

When you're done with the branch, **Merge** on its row (beside the star) writes it as the main version, without its `::: unmerged` blocks, `branch-of` or `mode`, and moves the branch to the trash.
If the main version has changed since you branched, the two are merged line by line, as git merges: changes to different lines are both kept.
If you both changed the same lines, it's refused, naming them, and the branch stays: make them the same in both, then merge again.

### What it's about, beside it

When what's reviewed is somewhere else, as a website is for a worksheet that walks through it, say where with `beside:`:

```markdown
---
reviewer m: Maria
mode: commenting, filling
beside: https://example.org/
---
```

The byline links to it, wherever the document is read.
On the copy, and on a [live page](#a-live-review-page), it's shown in a frame beside the document, so the reviewer needn't go back and forth between them.
A link in the document to the same site opens there, rather than in a tab of its own; with a key held, or to anywhere else, a link opens as it always does.
The frame says where it is, opens in a tab of its own with **Open in a new tab**, and is hidden with **Hide**, and shown again with **Show the site** in the bar.
Its edge is dragged, or moved with the arrow keys, to make it wider or narrower; two buttons at its top, an arrow each way, do it a step at a time.
The page remembers how wide it was, and whether it was hidden.
On a narrow window, as a phone's, it isn't shown at first, and takes the whole window when it is, until it's hidden.

Only an address on the web, `http:` or `https:`, is one; the page may frame that site and no other.
A site that won't be framed shows nothing there, so **Open in a new tab** is always at hand.

### Sent straight back

When reader can be reached from other devices ([`--host`, `--allow-host` or `--tailscale`](install.md#from-another-device), or [`--live-url`](install.md#only-your-live-pages)), the copy it saves knows where it came from.
Its **Send back** sends the reviewer's asides straight to your reader instead, into the branch, as an import would, with nothing for the reviewer to save or attach.

To have a copy reach you, start reader so that the reviewer's browser can reach it, before you export: on a tailnet you share with the reviewer, say,

```console
$ reader ~/stories --tailscale
```

and a copy exported then sends back to `http://<your machine>.<tailnet>.ts.net:8736/live/<its id>/changes`.
That port has nothing of yours but what you've sent or made live, so you can [let others reach it alone](install.md#only-your-live-pages), and not your files.
A copy exported with reader on this machine alone sends nothing anywhere: it saves itself, for the reviewer to send you.
If the page can't reach your reader from where the reviewer is, or your reader doesn't take the review, it saves the new copy instead and says which it did.
A browser may ask the reviewer first whether the page may reach a device on their network.

The row of a branch a review came back to has a dot at the end of its name until you open it.

Each copy carries a key of its own, which works once, and until the copy's closed or its branch merged.
The copy can reach that one address and nothing else, and your reader takes only a review from it: of a copy still open, with that copy's key, and of so many asides.
Whoever sends it ten wrong keys in ten minutes is refused for the next ten, by the address they're at.

## A live review page

Rather than send a file, reader can serve the branch itself, for as long as you say.
Add `live-until:` to a branch in `mode: commenting`, `filling`, or both, with a day, or a day and a time, as [`open-until:`](forms.md) takes them:

```markdown
---
reviewer m: Maria
mode: commenting
live-until: 2026-11-27
---
```

The byline says "Live until 2026-11-27", and the branch's row has a link icon, **Copy link**, which copies the page's address, `http://<your machine>:8736/live/k3v9q2…`.
The address is made the first time you copy it, is the same from then on, and can't be guessed: whoever has the link can open the page, and no one else can find it.
It's the address as the reviewer reaches your reader, so reader has to be reachable from where they are, with [`--tailscale`](install.md#from-another-device) say, or [its port alone let out](install.md#only-your-live-pages); without that, it opens on this machine only, and Copy link says so.

The page is the review copy, served: drawn from the branch as it is each time it's opened, so your replies show when the reviewer opens it again.
Each aside they write, and each box they tick or field they fill in, goes into the branch as soon as it's made, the same way a copy's do, and the bar counts what they've sent.
A page shared by several reviewers is worked on together: the last to answer a line has it.
An aside of theirs they change or delete is changed or deleted in the branch as soon, unless you've changed it since, or replied to one they delete: then the page says so, and puts it back.
One that can't be sent is kept in their browser, says so, and goes with their next, by **Send again**, or when they open the page again.
One your reader won't take, as you've since changed the line it's about, say, holds up none of the others: its words are kept in their browser too, and shown at the end of the page with why, to copy and write again, till they delete them.
A page takes 120 sends a minute from everyone on it together, enough for ten people each ticking a box every five seconds; past that, one waits as one that can't be sent does.
A branch with an `open-until:` that has passed is shown as a record, with nothing more to write.

The page is gone, its address answering as one that never was, once `live-until` has passed, or the branch is merged or moved to the trash, or isn't in a review mode.
A branch with `live-until:` but no review mode isn't served, and its byline says so.
`live-until` is the branch's own, like `branch-of` and `mode`: merging leaves it out.

## A live review page on the web

A live page is there only while your reader is, and only where a reviewer can reach it.
[reader-review](https://github.com/jzheaux/reader-review) puts live pages on the web for a few people you invite, with nothing else of reader's there: each person gets one private link, listing everything that's theirs to review, and you get a page of your own to download it all from.

```console
$ reader-review prepare ~/stories/review --at https://example.org/reviews
$ reader-review deploy
```

A branch for several reviewers is on each one's list, and they write on it together, each signed by their own link.
What they write comes back by **Import**, below, as often as you like: each time, only what's new goes into the branch.
An older download picked after a newer one has nothing new, so it's safe to pick several of them, in any order.

## Importing several at once

**Import** takes several review copies picked together, or a zip of them, as reader-review's downloads are.
Each is taken on its own, so one that's refused doesn't stop the rest, and a list says what came of each: what it took, "nothing new", or why it wasn't taken.
A zip is read in the browser, and nothing in it is unpacked to disk.

## Paper

**`⌘P`** prints the open document as that file prints, saving it first. A
deck prints a page to a sheet: each page starts a sheet of its own,
and every sheet is numbered at its foot, so a packet needs no `*Page 2*`
typed in. Each page is scaled up, as much as twice, to fill its sheet, so
a puzzle is bigger and there's more room to write. A page too long for one
sheet runs onto the next as it is, and takes its number too. (The saved
file, printed itself, leaves its pages at reading size.)

Slides (`type: slides`) print across the sheet, landscape, and a workbook
(`type: workbook`) down it, portrait.
`print: landscape` or `print: portrait` in the front matter says otherwise.
Backgrounds are left off paper; they're set for a screen. The numbers need
Chrome 131 or later; other browsers print the sheets without them.

On paper, every tab of a `tabs` block shows, one after another.

## From the command line

`reader export` saves each document as [one HTML file](#one-html-file) from the
command line, beside itself as `<name>.html`, or to `--out` when there's one.
A branch for a reviewer is saved as a page to read too; its review copy is
made by the export icon on its row.

```console
$ reader export presentation.md
presentation.md -> presentation.html
```

It reads from the current directory. A diagram is drawn by Chrome or
Chromium, run headless: the one at `CHROME_PATH`, or one installed where it
usually is. Without one, or with `--no-draw`, a diagram is left as its text.
An image the document names that isn't in the directory is left as a link,
and said so. A link to another of the documents saved with it goes to that
one's `.html`, so a folder of them saved together still links up.

## Keeping the HTML in step, on GitHub

reader is also a GitHub Action that exports documents and commits the HTML
that changed, so a pushed `.md` doesn't leave its `.html` behind:

```yaml
# .github/workflows/export.yml
on:
  push:
    paths: [presentation.md, images/**]

permissions:
  contents: write

jobs:
  export:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: jzheaux/reader@main
        with:
          files: presentation.md
```

`files` takes more than one, separated by spaces or new lines, and globs
like `slides/*.md`. `commit: false` leaves the HTML for a later step, and
`message` is the commit's. The commit is pushed with the workflow's own
token, which doesn't start another run.

Diagrams are drawn by the runner's Chrome with the runner's fonts, so their
lines and boxes may differ a little from the ones drawn on your machine. The
images have to be committed for the runner to put them inside the page.

## A folder of pages, on GitHub Pages

With `commit: false`, the HTML can go to GitHub Pages instead of the
repository, here from a `docs` folder:

```yaml
- uses: jzheaux/reader@main
  with:
    files: docs/*.md
    commit: false
- run: mkdir _site && cp docs/*.html _site/
- uses: actions/configure-pages@v6
- uses: actions/upload-pages-artifact@v5
- uses: actions/deploy-pages@v5
```

These pages are published much the same way, though with `reader export`
run in place of the Action, so they're drawn by the reader they document.

A folder's `index.md` is its `index.html`, the page Pages opens first.
