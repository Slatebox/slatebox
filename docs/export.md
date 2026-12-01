# Export: PDF, PNG and SVG

[< Back to Documentation Home](./README.md)

A slate leaves Slatebox as a file people can open anywhere: a PDF to send or print, a PNG at 1x, 2x or 4x, or an SVG. A presentation leaves as a PDF with one page per step. Every export is free on every plan, for anyone who can open the slate, and adds nothing to the picture: no footer, no logo, no watermark.

## For people: Export in the slate menu

The Export dialog (`web/app/imports/ui/components/slate/SlateExport.jsx`) offers:

| Control | What it makes |
| --- | --- |
| **PNG size** 1x, 2x or 4x, then **Download PNG** | The whole slate as a PNG at that many pixels per canvas pixel. A slate too large for the browser to draw at that size (more than 16,384 pixels a side, or 64 million pixels in all) is saved at the largest size that fits; the file is named for the size drawn, and the dialog says so. A picture the browser could not draw is said, never saved. |
| **Download SVG** | The whole slate as an SVG. |
| **PDF**: **One page** or **Tiled, true size**; **Letter** or **A4**; then **Download PDF** | One page: the whole slate as large as the half-inch margins allow, centered, the page turned to the slate's shape. Tiled: the slate at true size (96 canvas pixels to the inch) over as many pages as it needs, left to right, then down. The page turns whichever way takes fewer pages. A slate that would need more than 48 pages is drawn smaller until it fits, and the dialog says "Too large for 48 pages at true size: saved smaller." |
| **Download presentation PDF** | Your latest presentation of the slate (or, if you have none, the slate's published one): one 16:9 page (13.33 × 7.5 in) per step, framing what the step's camera frames. A style's title cards and captions are notes on the slate, so they are on their pages. |

Paper defaults to Letter in the US, Canada and Mexico, and to A4 everywhere else. While a download is being made, every download button waits, and the dialog says how far it is ("Making page 3 of 8…").

Everything is drawn in the browser by the engine's own export (`Slate.png` with a frame for each page, the same way a grid sheet's pages print), in the slate's own colors even on the dark canvas (`withNativeInk`). Each download is noted in the team's activity log (`audit.recordDownload`, format `png`, `svg` or `pdf`).

## For agents: the same exports through the API, MCP and exec

| Action | Route | MCP tool | exec |
| --- | --- | --- | --- |
| `exports.slate` | `GET /api/v1/slates/{shareId}/export?format=pdf\|png\|svg&layout=fit\|tiled&paper=letter\|a4&scale=1\|2\|4` | `export_slate` | `slatebox.exports.slate({ shareId, format, layout, paper, scale })` |
| `exports.presentation` | `GET /api/v1/slates/{shareId}/presentation/export` | `export_presentation` | `slatebox.exports.presentation({ shareId })` |

- Both are reads: the `slates:read` scope on any slate the token's account may open. A token whose account cannot open the slate gets `403`/`404` "Slate not found or unavailable", a token without `slates:read` gets `403 insufficient_scope`, and a call with no token gets `401`.
- The answer holds the file's name, type, size, page count and size, and a **download address** (`url`) that works for 15 minutes. GET it with no token. The bytes are never in the answer, so a script or an MCP host does not carry a file through its context. The `slatebox` CLI reaches both through `slatebox exec` (`slatebox describe --method exports.slate` prints the types).
- Both are tool-only: typed MCP tools and exec methods, but not lines of the exec tool's description (`TOOL_ONLY_TOOLSETS`, toolset `exports`).
- The pages are the browser's: the same page sums (`web/app/imports/api/common/export-layout.mjs`) and the same PDF path (`web/app/imports/api/common/export-pdf.mjs`). The picture is drawn on the server from the slate as saved (`web/app/server/common/slate-export-svg.mjs`): each note's box, shape, colors and words, and each line with its label and arrows, the picture `show_slate` draws. The words are drawn as paths in a bundled face. A note's own picture (a photo) is not fetched; its note is drawn without it, and `warnings` says so. A PNG too large to draw at the scale asked (more than 36 million pixels) is drawn at the largest scale that fits, named for the scale drawn, and `warnings` says so. Tiles drawn smaller than true size say so in `warnings` too. A tile draws only the notes and lines that cross it.
- The renderer is the time-boxed child process every server-side picture uses (`web/app/server/common/render-svg.mjs`): no environment, a small heap, two at a time. A PDF's pages come back as JPEGs, which the PDF takes as they are, so the app never decodes a picture on its own thread. All a PDF's pages together are at most 60 million pixels: past that, each page is drawn a little less sharp.
- Limits, so one caller cannot hold the server up (`web/app/server/common/slate-export.mjs`, `createExportLane`): one export at a time per person (`429 export_running`); one export drawing at a time on each server, so `show_slate` and share cards always have a turn of the renderer (a waiting export waits inside its budget, then `503 busy`); one minute per export from its turn to its file, every page included (`503 too_slow`); 60 exports an hour per person, counted in `apiRateWindows` (`429 rate_limited`). A busy or slow render answers `503 busy`.
- An export is noted in the activity log as a download (`export.download`).

### The download address

`web/app/server/actions/export-files.mjs` keeps each file in the `exportFiles` collection for 15 minutes, with a TTL index on `expiresAt`. The address is `/exports/<ticket>/<file name>`. The ticket is 32 random bytes, and the collection keeps only its SHA-256 hash, so the database never holds a working address. Anyone with the address may download the file until it expires, so an agent shares it only with its person. Every download checks again that the access which made the file still stands: the token (or connection) that asked is not revoked, its account is not turned off, a guest or signed out of single sign-on, and the account may still read the slate (not in the trash, still shared with it). If not, the address answers `404`, the same as an expired one. One person keeps at most 10 files, and 48 MB in all, at once; past that an export is refused with `429 too_many_exports` and a `Retry-After` for when the oldest expires. The file is sent as an attachment with `Cache-Control: no-store`, `X-Content-Type-Options: nosniff` and a sandboxed `Content-Security-Policy`, so a browser never runs an SVG from it. A file over 12 MB is refused with `413 too_large`, with a hint to use a smaller scale or One page; a PDF stops drawing as soon as its pages pass 12 MB.

### What an agent's file leaves out (known gaps)

The server draws the saved slate, not the engine's picture, so an agent's file is not yet everything its person's download is:

- a note's photo is left out (`warnings` says so);
- only the first 1,500 notes are drawn (the `show_slate` cap; `warnings` says so);
- a PNG is at most 36 million pixels, so a 2500 × 1490 slate asked at 4x comes back at 2x (the browser draws 4x up to 64 million).

## Tests

`npm run test:export` (`scripts/slate-export.test.mjs`) covers:

- the page sums;
- the SVG (words as paths, people's text never as markup, nothing added);
- the PDF path (deterministic bytes, page sizes, no footer);
- PNG at 1x, 2x and 4x, the fallback for a slate too large for 4x, and fitted and tiled PDFs on Letter and A4;
- the presentation PDF, with a step's hidden notes, and the same deck the browser picks (the newest with steps);
- a download address turned off when its token is revoked, its account turned off or signed out of single sign-on, the slate moved to the trash, or the share taken away;
- the limits: 10 files waiting and 48 MB per person, 60 an hour, one export at a time per person, one drawing per server, one minute per export (a slow or busy renderer midway through tiles), 12 MB per file (stopping early);
- only what crosses a tile is drawn, the pixel budget, JPEG pages;
- names for the scale drawn; names with no ASCII letters;
- both actions over HTTP with a download;
- refusals for each action;
- free for every reader, with no gate;
- the contract and the boot binding;
- the browser's PDF with a stand-in engine, its progress and true-size note, the PNG area cap and the empty-picture message, and the dialog's labels and busy state.
