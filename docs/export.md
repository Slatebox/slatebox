# Export: PDF, PNG, SVG, PowerPoint, draw.io, Excalidraw and Mermaid

[< Back to Documentation Home](./README.md)

A slate leaves Slatebox as a file people can open anywhere: a PDF to send or print, a PNG at 1x, 2x or 4x, or an SVG; or as a diagram file another tool opens and edits, in the formats Slatebox imports: draw.io, Excalidraw and Mermaid. A diagram is never locked in. A presentation leaves as a PDF with one page per step, or as a PowerPoint file (.pptx) with a slide per step and the presenter's speaker notes. Every export is free on every plan, for anyone who can open the slate, and adds nothing to the picture: no footer, no logo, no watermark.

## For people: Export in the slate menu

The Export dialog (`web/app/imports/ui/components/slate/SlateExport.jsx`, its cards in `ExportCards.jsx`) groups the ways out in bordered cards, three to a row on a wide screen, two on a tablet and one on a phone. Each card has its name, one plain line saying what it makes, its own choices and one main download:

| Control | What it makes |
| --- | --- |
| **PNG**: size 1x, 2x or 4x, then **Download PNG** (its **More** menu has **Copy link**) | The whole slate as a PNG at that many pixels per canvas pixel. A slate too large for the browser to draw at that size (more than 16,384 pixels a side, or 64 million pixels in all) is saved at the largest size that fits; the file is named for the size drawn, and the dialog says so. A picture the browser could not draw is said, never saved. A file over 15 MB is too large for most mail: at 1x and 2x it is saved with fewer pixels until it fits, and the dialog says its size in pixels and what it would have been. 4x always keeps every pixel. |
| **SVG**: **Download SVG** (its **More** menu has **Copy link**) | The whole slate as an SVG. |
| **PDF**: **One page** or **Tiled, true size**; **Letter** or **A4**; then **Download PDF**. Its arrow opens **Presentation PDF** when the slate has a presentation | One page: the whole slate as large as the half-inch margins allow, centered, the page turned to the slate's shape. Tiled: the slate at true size (96 canvas pixels to the inch) over as many pages as it needs, left to right, then down. The page turns whichever way takes fewer pages. A slate that would need more than 48 pages is drawn smaller until it fits, and the dialog says "Too large for 48 pages at true size: saved smaller." |
| **Open in another tool**: **draw.io**, **Excalidraw**, **Mermaid** | The slate as a `.drawio` or `.excalidraw` file, written in the browser from the slate as it is (see [Diagram files](#diagram-files-drawio-excalidraw-mermaid)), or its Mermaid text to copy or save. |
| **PowerPoint**: **Download PowerPoint**, when the slate has a presentation (else the card says how to make one) | The same pages as 16:9 slides in a .pptx that PowerPoint, Keynote and Google Slides open. Each slide is the step's picture (a large one, such as a photo, is a JPEG that keeps words and lines crisp); a presentation that wears no style also has the step's kicker and caption on the slide as real, editable text (a style's captions are already in its picture). Your speaker notes for each step are on the slide's notes page, so they show in presenter view there. A published presentation someone else made comes without their notes. |
| **Presentation PDF** (the PDF button's menu) | Your latest presentation of the slate (or, if you have none, the slate's published one): one 16:9 page (13.33 × 7.5 in) per step, each the frame the presenter's camera comes to rest on for that step, with no pan or zoom (see [Slides are the settled frames](#slides-are-the-settled-frames)). A style's title cards and captions are notes on the slate, so they are on their pages. |
| **Save to**: **Save to Google Drive**, **Export to Google Docs** | Where the Google integration is on: a picture of the slate in Drive, or a Google Doc of its notes and picture. |

**Copy link** opens the slate's link for anyone ([shared-links.md](shared-links.md)): the picture's address works in the browser, in an `<img>` or in an embed until its owner turns it off. Hosted links copied before this one existed still open and show the slate as it was; they cannot be turned off. The link shows the whole slate.

The server writes a hosted SVG again before storing it: only drawing is kept (no script, no HTML, no event handlers, no links or files outside it; its pictures and fonts are written into it), and the file store serves it with `X-Content-Type-Options: nosniff` and a policy that runs nothing (`web/app/server/common/export-svg-sanitize.mjs`, `stored-file-headers.mjs`). Files people upload are not hosted links: a picture still opens, and any other file (a PDF, a text file) downloads.

### Slides are the settled frames

A presentation's PDF pages and PowerPoint slides are what people see when presenting: for each step, the part of the slate the live player's camera rests on once it has landed, cropped to 16:9, as a still frame (no pan, no zoom, no flight). `web/app/imports/ui/components/presentations/presentationCamera.mjs` says where that is: `stepTarget` is the player's own target for the step (its box, how much of the screen it fills, the room kept clear for the caption and the controls, its roll, its zoom cap), and `settledView` runs it through the engine's own camera sums (`cameraFor` and `viewboxFor`, slateboxjs `core/Camera.ts`) on a full-screen 1920 × 1080 stage. The player (`livePresenter.mjs`) asks the camera for that same target, so the two cannot drift. A step that rolls is drawn turned under a level frame, as the player turns it. Each slide's picture is 2667 × 1500 pixels (200 dpi on a 13.33 in slide). The player dims notes a step does not light; a slide shows them at full strength. A step [shown in 3D](./3d.md) has its 3D picture on its page in a file downloaded from the browser (`presentations/liftStills.mjs`), and its flat frame in one an agent exports.

Paper defaults to Letter in the US, Canada and Mexico, and to A4 everywhere else. While a download is being made, every download button waits, and the dialog says how far it is ("Making page 3 of 8…"). When photos take more than a few seconds to come, it also says how many are in ("Still fetching photos: 3 of 12.") and offers **Cancel**; a canceled download makes no file. A photo that breaks off on a slow connection is asked for again, one photo at a time. When nothing of any photo has come for about 30 seconds, the file is made without the ones still missing: a gray box marks each place, and the dialog says how many.

Everything is drawn in the browser by the engine's own export (`Slate.png` with a frame for each page, the same way a grid sheet's pages print), in the slate's own colors even on the dark canvas (`withNativeInk`). Each download is noted in the team's activity log (`audit.recordDownload`, format `png`, `svg`, `pdf`, `drawio`, `excalidraw` or `mermaid`).

## Speaker notes and presenter view

Speaker notes are what the presenter says on each step. They are the presenter's own words, kept on their presentation (`speakerNotes` on the deck, `web/app/imports/api/common/speaker-notes.mjs`), and never shown to the audience: not on the slate, not sent to people following a live presentation, not in the published presentation others play, and not in a copy someone else makes of the slate.

- **Drafted by the agent.** When the Slatebox agent plans a presentation (Present, or `create_presentation`), it writes short notes for each step with the plan (at most 25 words a step, inside the plan's usual size and cost).
- **Presenter view.** In Present, **Speaker notes** opens a panel with the notes of the step on screen (edit them there; they save when you click away), what comes next, and a clock of how long you have been presenting (**Restart** sets it back to 0:00). Only the presentation's author sees the button.
- **Agents** write them with `presentations.notes.set` (`set_speaker_notes`, `POST /api/v1/slates/{shareId}/presentation/notes`, `slatebox.presentations.notes.set({ shareId, notes: [{ step, text }] })`): steps are numbered from 0 as `get_presentation` numbers them, each step at most 1,500 characters, an empty text clears it, and other steps keep theirs. Your latest presentation, or `presentationId`. `get_presentation` answers each step's `speakerNotes` on your own presentation only. Presenter view saves through the same action. The toolset is tool-only (`presenting`).

Each step's notes are kept with the step's notes on the slate and its place, so a restyle, a publish or a step removed by hand keeps every other step's notes with its own step.

## For agents: the same exports through the API, MCP and exec

| Action | Route | MCP tool | exec |
| --- | --- | --- | --- |
| `exports.slate` | `GET /api/v1/slates/{shareId}/export?format=pdf\|png\|svg\|drawio\|excalidraw\|mermaid&layout=fit\|tiled&paper=letter\|a4&scale=1\|2\|4` | `export_slate` | `slatebox.exports.slate({ shareId, format, layout, paper, scale })` |
| `exports.presentation` | `GET /api/v1/slates/{shareId}/presentation/export?format=pdf\|pptx` | `export_presentation` | `slatebox.exports.presentation({ shareId, format })` |

- Both are reads: the `slates:read` scope on any slate the token's account may open. A token whose account cannot open the slate gets `403`/`404` "Slate not found or unavailable", a token without `slates:read` gets `403 insufficient_scope`, and a call with no token gets `401`.
- The answer holds the file's name, type, size, page count and size, and a **download address** (`url`) that works for 15 minutes. GET it with no token. The bytes are never in the answer, so a script or an MCP host does not carry a file through its context. The `slatebox` CLI reaches both through `slatebox exec` (`slatebox describe --method exports.slate` prints the types).
- Both are tool-only: typed MCP tools and exec methods, but not lines of the exec tool's description (`TOOL_ONLY_TOOLSETS`, toolset `exports`).
- The pages are the browser's: the same page sums (`web/app/imports/api/common/export-layout.mjs`) and the same PDF path (`web/app/imports/api/common/export-pdf.mjs`). The picture is drawn on the server from the slate as saved (`web/app/server/common/slate-export-svg.mjs`): each note's drawing, or its shape, colors and words, and each line with its label and arrows, over the canvas's own color, gradient and glows. The view `show_slate` opens in a conversation is simpler: notes and lines, without drawings. Every drawing goes through the app's own cleaner again (`web/app/server/common/slate-picture.mjs`); one it refuses is left out, and so is what is past 4 million characters of drawings or 3 seconds of cleaning. The work is done note by note and line by line, and gives way to other requests between them once 20 ms have passed; reading one very large slate's lines, or one very long note, can take longer than that at a stretch. The words are drawn as paths in the note's own font, broken where the canvas breaks them, and none is cut; Arial and the plain sans-serif are drawn in Roboto at Arial's widths. With the design studio on, the studio's fonts are drawn from their own files too ([Fonts](./fonts.md)). A note's own picture (a photo) is not fetched; its note is drawn without it, and `warnings` says so. A PNG too large to draw at the scale asked (more than 36 million pixels) is drawn at the largest scale that fits, named for the scale drawn, and `warnings` says so. Tiles drawn smaller than true size say so in `warnings` too. A tile draws only the notes and lines that cross it.
- A PDF's words are in the file over the picture, unseen, so they can be selected, searched and read aloud, and links open (`web/app/server/common/slate-words.mjs`; which words are seen and their order: `web/app/imports/api/common/design/page-words.mjs`, the browser's too). A word that cannot be seen on the page is not in the file: the page is drawn small again without its words, and a word that changes nothing is left out. A page whose words could not be looked for in time, and a file of more than 12 pages, have the picture alone. A presentation's PDF has no words yet.
- With no `layout` and no `paper` sent, a slate with a design on it is a PDF of the design's pages, each at its true size (`designSheets` in `web/app/imports/api/common/design/page-file.mjs`), and the first of `warnings` says how many pages, their size, and how many other notes are not in it. When the notes beside the design are more than its parts (and more than five), the PDF shows the whole slate, and says so. Any `layout` or `paper` sent is drawn as for every slate.
- The renderer is the time-boxed child process every server-side picture uses (`web/app/server/common/render-svg.mjs`): no environment, a small heap, two at a time. A PDF's pages come back as JPEGs, which the PDF takes as they are, so the app never decodes a picture on its own thread. All a PDF's pages together are at most 60 million pixels: past that, each page is drawn a little less sharp.
- Limits, so one caller cannot hold the server up (`web/app/server/common/slate-export.mjs`, `createExportLane`): one export at a time per person (`429 export_running`); one export drawing at a time on each server, so `show_slate` and share cards always have a turn of the renderer (a waiting export waits inside its budget, then `503 busy`); one minute per export from its turn to its file, every page included (`503 too_slow`); 60 exports an hour per person, counted in `apiRateWindows` (`429 rate_limited`). A busy or slow render answers `503 busy`.
- `format=pptx` makes the PowerPoint file (`web/app/imports/api/common/export-pptx.mjs`, the browser's too): the same pages as slides, your speaker notes on each slide's notes page (your own presentation's only), and a presentation that wears no style has each caption on its slide as text. The file is a plain zip of XML parts, stored, with no library behind it, and the same slides give the same bytes.
- An export is noted in the activity log as a download (`export.download`).

### Diagram files: draw.io, Excalidraw, Mermaid

`format=drawio`, `excalidraw` or `mermaid` writes the slate as a file those tools open, and that Slatebox imports again (`web/app/imports/api/common/diagram-export/`, one pure writer per format, shared by the browser and the server):

- **draw.io** (`.drawio`): each note a shape where it is on the slate, with its size, shape, fill, border and font colors and its link; a note that holds others is a container, and the notes it holds sit inside it (they move with it in draw.io); each line an edge with its words, arrow ends, and dashed or dotted style.
- **Excalidraw** (`.excalidraw`): rectangles, ellipses and diamonds with their fill and border, words bound inside them; a note in any other shape is a rectangle (`warnings` says how many); a text-only note is free text; each line an arrow bound to both ends, with its words, arrowheads and dashed or dotted stroke. Drawn clean, in the plain font.
- **Mermaid** (`.mmd`): the same text as `export_mermaid` with format `auto`.

The same slate writes the same bytes every time, so a file kept in a repository changes only when the diagram does. Slatebox's own importers read each file back as the same diagram (`scripts/diagram-export.test.mjs`, golden files in `scripts/fixtures/diagram-export/`). A note's photo is written as a box with its words (`warnings` says so). A diagram file is text written with no renderer: it never waits for the renderer's lane, but it counts toward the 60 exports an hour and the 10 files waiting. Under 60,000 characters, the answer also carries the file's `text`, with the `notes` and `lines` written, so an agent can commit it to a repository as it is. An empty slate is refused with `422 diagram_empty`.

To keep a slate's file in a GitHub repository through pull requests, use the **Sync to GitHub** recipe with format `drawio` or `excalidraw` ([Recipes](./recipes.md)).

### The download address

`web/app/server/actions/export-files.mjs` keeps each file in the `exportFiles` collection for 15 minutes, with a TTL index on `expiresAt`. The address is `/exports/<ticket>/<file name>`. The ticket is 32 random bytes, and the collection keeps only its SHA-256 hash, so the database never holds a working address. Anyone with the address may download the file until it expires, so an agent shares it only with its person. Every download checks again that the access which made the file still stands: the token (or connection) that asked is not revoked, its account is not turned off, a guest or signed out of single sign-on, and the account may still read the slate (not in the trash, still shared with it). If not, the address answers `404`, the same as an expired one. One person keeps at most 10 files, and 48 MB in all, at once; past that an export is refused with `429 too_many_exports` and a `Retry-After` for when the oldest expires. The file is sent as an attachment with `Cache-Control: no-store`, `X-Content-Type-Options: nosniff` and a sandboxed `Content-Security-Policy`, so a browser never runs an SVG from it. A file over 12 MB is refused with `413 too_large`, with a hint to use a smaller scale or One page; a PDF stops drawing as soon as its pages pass 12 MB.

### What an agent's file leaves out (known gaps)

The server draws the saved slate, not the engine's picture, so an agent's file is not yet everything its person's download is:

- a note's photo is left out (`warnings` says so);
- effects (shadows, glows, blur, pencil edges) of notes, words and lines are left out (`warnings` counts them), and so are the canvas's own picture and paper grain (`warnings` says so) and the small badge of a note with a link;
- pen strokes are drawn whole; past 4 million characters of long outlines in one slate the rest are left out (`warnings` says so);
- drawings, or words, past what one picture carries are left out (`warnings` says so);
- letters that no font shipped with the app holds (Chinese, Japanese, Korean, Arabic, Hebrew, Thai, Hindi and emoji among them) are drawn by the server's own fonts in a PNG or PDF, so they can be shaped a little differently than on the canvas, which uses the fonts of its person's device. `warnings` names only the letters the server has no font for (see below). In an SVG they stay text, drawn by the device that opens it, and `warnings` says so;
- a slate that takes more than 20 seconds to draw (soft shadows on large notes, very many words) is drawn at a smaller size, then without its heaviest drawings (`warnings` says which); one that is still too slow is refused with `503 too_slow`, which says to export it as SVG or split it;
- only the first 1,500 notes are drawn (the `show_slate` cap; `warnings` says so);
- a PNG is at most 36 million pixels, so a 2500 × 1490 slate asked at 4x comes back at 2x (the browser draws 4x up to 64 million).

### The server's fonts

Both server images carry the same 45 font files (58.7 MB, about 45 MB of the download) for the letters Slatebox's own fonts lack: Noto Sans for Latin, Greek and Cyrillic, Arabic, Hebrew, Thai, Devanagari, Bengali, Tamil, Telugu, Gujarati, Gurmukhi, Kannada, Malayalam, Sinhala, Khmer, Lao, Myanmar, Armenian, Georgian and Ethiopic, Noto Sans CJK for Chinese, Japanese and Korean (each in its language's own forms), Noto Color Emoji, and Noto's signs and mathematics. All are under the SIL Open Font License 1.1.

- `web/app/scripts/letters/collect.sh` picks the files out of Alpine's packages in a build stage, `66-slatebox-letters.conf` sets which font draws what, and `OFL.txt` goes along with them.
- The app never loads these fonts. It asks fontconfig once which letters they hold (`web/app/server/common/server-letters.mjs`); the renderer's short-lived process opens a font only when a letter asks for it.
- The renderer draws every letter as an outline in one color, so an emoji is set again in that process as a picture in its own colors, and a line wider than its note is narrowed to fit (`web/app/server/common/set-text.mjs`, `render-svg.mjs`).
- The renderer goes through every letter these fonts draw again for each 2,000-pixel square of a picture, so an export whose words alone would take it more than about 8 seconds (`MOST_WORK` in `set-text.mjs`) is refused at once with `413 too_large`, and the message says what helps: a smaller scale, a PDF or an SVG. A file of many pages is refused the same way when such words alone would take most of its minute. At the largest size that is about 21,000 Chinese characters, 42,000 letters of Korean, Arabic or another script, or 4,500 emoji; in a picture of one square about four times as many. Words drawn as outlines (Latin, Greek and Cyrillic in the app's own faces) do not count.
- Only exports have that limit. A signed-off version's picture and a slate's preview are always drawn; a sign-off with very much of such text is drawn smaller, never below half the size.
- The renderer watches its own memory: a drawing that goes past its limit is drawn again with more, or refused, never sent incomplete.
- Each image's build ends by drawing every script (`check.mjs`), and stops when one comes out as an empty box. To check a built image: `docker run --rm --network none --entrypoint node IMAGE /docker/check-letters.mjs` for Cloud's, `/opt/slatebox/libexec/check-letters.mjs` for the self-host one.
- A server run from source draws with the fonts that computer has. `warnings` then names what they lack.

## Tests

`scripts/small-pictures.test.mjs` (also in `npm run test:export`) covers the size of what people download (`web/app/imports/ui/common/smallPictures.mjs`): paper grain is one repeated tile that a PNG can pack (up to 4 pixels per slate unit: a closer picture keeps the engine's own grain, as Firefox takes minutes to open an SVG with a tile that wide in it), a PNG over 15 MB is drawn with fewer pixels, and a large slide is one JPEG (`closeJpeg.mjs`), close to the drawing in every pixel and with nothing see-through, so it shows no lines around words when a viewer draws it at another size.

`npm run test:export` also runs `scripts/presentation-pptx.test.mjs`: the PowerPoint file's parts (unzipped, every CRC checked: a slide per step, its picture, the caption as text when asked, the notes page), the same bytes for the same slides, escaping and characters XML forbids, notes kept with their steps through a restyle, a removed or moved step, writing and clearing notes, the notes the agent drafts with its plan, the notes never in a live session, a published deck read by someone else or a copy by someone else, `set_speaker_notes` over HTTP and as a person over DDP, `export_presentation` with `format=pptx` for the author and for a reader, the contract, presenter view and the Export button. `scripts/presentation-slides.test.mjs` mounts the real live player with the engine's Camera and checks that every step's settled frame, for several steps (fill, cover, roll, deep zoom) and screen shapes, is the frame its slide is drawn from; opens a PowerPoint file (slide count, 2667 × 1500 pictures drawn from exactly those frames, the notes); and renders the Export dialog's cards.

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
- both actions over HTTP with a download, and the diagram files (draw.io, Excalidraw, Mermaid) with their text, off the renderer's lane;
- refusals for each action;
- free for every reader, with no gate;
- the contract and the boot binding;
- the browser's PDF with a stand-in engine, its progress and true-size note, the PNG area cap and the empty-picture message, and the dialog's labels and busy state.

`scripts/diagram-export.test.mjs` (also in `npm run test:export`) covers the diagram writers: each fixture slate written as its golden `.drawio` and `.excalidraw` file and read back by the importers as the same notes, places, sizes, shapes, colors, links and lines; containers in draw.io; bound words and arrows in Excalidraw; dashed apart from dotted; any words (quotes, markup, entities, control characters, Unicode); and a draw.io or Excalidraw file imported, then written out again, keeping its structure.
