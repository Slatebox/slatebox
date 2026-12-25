# Fonts

[< Back to Documentation Home](./README.md)

Every font a slate can use is a file Slatebox serves itself, on Slatebox Cloud and on a self-hosted install, but for Arial,
Times New Roman and Georgia, which are the device's own. No page, and
no picture the server draws, asks a font host for anything.

## Where the files are

| Place | What | When it is fetched |
| --- | --- | --- |
| `web/app/public/fonts/fonts.css` | The app's own lettering, the four plain fonts and the slate styles' faces | Its stylesheet with every page; a face when it is used |
| `web/app/public/fonts/lib/<family>.css` | One stylesheet per family, naming that family's files | When a slate on the page uses the family |
| `web/app/public/fonts/lib/names.json` | Every family's name in its own letters, as outlines | When the font shelf is opened: one file, about 88 KB on the wire, instead of a hundred fonts |
| `web/app/public/fonts/lib/SOURCES.json` | Where each file came from (a pinned commit of the Google Fonts repository), its SHA-256, copyright and license | Never by a page |

Each family's folder holds its license text. All are under the SIL Open Font License 1.1 or the Apache License 2.0. A
family whose license reserves its name (Lora, Abril Fatface, PT Sans, IBM Plex and a few more) is served whole, as its
makers released it: a cut-down copy may not keep a reserved name. The rest are split by script, so a page asks only
for the letters it draws.

`scripts/design-fonts/families.json` is the list: how each family feels, what it is for, and which pairs work together
and why. After changing it, run the build named at the top of `scripts/design-fonts/build.py`. It writes the files, the
records and `imports/api/common/design/fonts/catalog.mjs`, which the app reads.

## The font shelf

With the design studio on (off by default; `settings.design.on: true`, which the self-hosted container takes as
`SLATEBOX_SETTINGS='{"design":{"on":true}}'`; `SLATEBOX_DESIGN=1` for an app started from source), about sixty more
families can be picked: display, script, slab, narrow, hand-drawn and vintage ones, and several that write Cyrillic,
Greek, Vietnamese, Hebrew or Devanagari. Select a note, then More > Font (on a phone, Style > Font). The shelf is grouped
by feeling, and its search takes a name, a use or a language: "wedding", "tall poster", "Russian". Pairs shows
headings and texts that go together; with a large and a small note selected, Use both sets the two at once. Each
change is one undo.

Agents have the same list and search: `fonts.list` in exec and the typed client, `GET /api/v1/fonts`, and Ask Slatebox. A
font is set by name, as `fontFamily` in `slates.applyOperations`.

## When a font arrives late

A note keeps the letters it has until the font it is changed to is here (3 seconds at most), and then changes once. A
slate that is opened waits for the fonts its notes use before it is drawn, again 3 seconds at most. An exported SVG, PNG or PDF
carries the fonts it uses.

A page that was opened before a font was offered still draws the slate. An edit that names a font such a page may not
know is kept twice: once without the name, which that page draws, and once whole, which newer pages draw.

## Another place for the files

`settings.fonts.url` (in the self-hosted container `SLATEBOX_SETTINGS='{"fonts":{"url":"…"}}'`; `SLATEBOX_FONTS_URL` for an
app started from source) names the folder the library is served from: a path on this site, or an https address holding a
copy of `web/app/public/fonts/lib` that answers with `Access-Control-Allow-Origin`. Left empty, the app serves its own
files. That is the recommended setting: the files change with the release that needs them, an install with no internet
works, and a content delivery network in front of the app already keeps them for a week.

## Pictures the server draws

The server's picture maker reads TrueType files through fontconfig, not a page's stylesheets. Both image builds run
`web/app/scripts/system-fonts.py`, which writes the same files out uncompressed as system fonts, so an image downloads no
font and a server-drawn picture is in the page's own letters.

An export an agent asks for (`exports.slate`, `exports.presentation`, `GET /slates/{shareId}/export`, an infographic's
file) and a presentation's share card draw words as paths. With the design studio on they are drawn from the same files a
page is served (`web/app/server/common/served-fonts.mjs`): the note's own font, at its weight, in every script the font
writes. A letter the font lacks is drawn in Roboto, Noto Sans or Open Sans. A letter none of them holds (Chinese, an
emoji) stays as text in an SVG and is left out of a PNG or PDF, and the answer's `warnings` name it. Only the files a
slate's letters are in are opened, at most 40 for one picture.

With the studio off, a slate's export still draws every font the canvas itself hosts from that same file, at the note's own
weight (`web/app/server/common/note-fonts.mjs`). Arial, Helvetica and the like are Roboto's letters at Arial's widths, so lines
break where the canvas's do; Times and Georgia are PT Serif, and Courier is Courier Prime. Only the studio's own fonts, which the
canvas does not draw then either, become Roboto, and `warnings` name them.

The web files are 15.5 MB. The uncompressed copies add 35.6 MB to an image (less when it is compressed for download).
