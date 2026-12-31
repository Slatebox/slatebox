# The slate in the conversation (MCP Apps)

`show_slate` shows a slate inside an agent's conversation. Hosts that support the MCP Apps
extension (`io.modelcontextprotocol/ui`, spec 2026-01-26) draw it in a sandboxed frame beside the
answer: Claude (web and desktop), ChatGPT, VS Code, Goose and others. Other hosts get the slate's
name, address and note count as text.

Both MCP servers serve it the same way: the hosted `/mcp` endpoint and the `slatebox-mcp` package.

## What a person sees

- The slate's notes and lines, with their shapes, colors and words, on the slate's own canvas: white,
  or the color the slate chose. The canvas never takes the host's dark theme, so dark words and lines
  always read.
- The view opens readable. A slate that fits at a readable size is shown whole. A larger one opens on
  its center at a readable size: a mind map's root and first branches, or a flow's first steps. On a
  very large map, the root opens with the branches nearest it.
- Inline, the view is as tall as the slate needs, up to the room the host offers (at most 600px): the
  whole slate when its words read at that width, else its height at a readable size. A short flow
  gets a short view.
- Notes keep their own outlines (hexagons, blobs, pills, speech bubbles, hand-drawn strokes): the
  outline's path data is fitted to the note's box, as the canvas draws it. Pictures in notes are not
  sent to the view; a note with one is marked "picture".
- **Live** while the view follows edits. It checks for changes every 5 seconds while it is on screen.
- Drag to move around. Use the buttons, or pinch, to zoom. **Fit** shows the whole slate.
- **Full screen** opens the view again for the larger size, until the person moves or zooms.
- **Open in Slatebox** opens the slate at its address. The person signs in there if they need to.
- Select a note to read it. If the person may edit the slate, **Edit text** changes the note's text.
- After 15 minutes the view pauses. **Refresh** shows the slate again with a fresh token.

The view shows no plans, prices or upgrade prompts. ChatGPT's rules forbid them, and the view is
the same in every host.

## How it works

| Piece | Where | What it does |
| --- | --- | --- |
| `slates.view` action (`show_slate` tool, `GET /api/v1/slates/{shareId}/view`) | `web/app/server/actions/slate-view.mjs` | Checks the read the way `get_slate` does, mints a view token and returns the picture |
| View token store | `web/app/server/mcp/slate-view.mjs` (`createSlateViews`) | Keeps a sha256 hash of each token in `mcpSlateViews`, with a TTL index on `expiresAt` |
| Result shaping | `uiToolResult` (app) and `packages/slatebox-mcp/src/apps.js` (package) | Moves the token and the picture into `_meta["com.slatebox/view"]` |
| The view | `web/app/server/mcp/slate-viewer-html.mjs` (`ui://slatebox/slate-viewer.html`) | One HTML document with its own style and script |
| Refresh route | `GET /mcp/view` (`createViewHandler`) | Answers the picture to a good token, and checks the read every time |

The tool is listed with `_meta.ui.resourceUri` (and ChatGPT's alias `openai/outputTemplate`).
Its visibility is `["model", "app"]`, so the view may call it again for a fresh token.

The view speaks the MCP Apps protocol over `postMessage`:

- `ui/initialize`, then `ui/notifications/initialized`. The host's theme and size come back.
- `ui/notifications/tool-result` carries the `show_slate` result.
- `tools/call edit_slate` changes a note's text. It is the agent's own call, so the agent's checks,
  holds, suggestions and audit apply. An agent's canvas change shows on the slate as a suggestion
  unless people let that agent edit directly. The view says which happened.
- `tools/call show_slate` gets a fresh token.
- `ui/open-link` opens the slate. `ui/update-model-context` tells the agent which note is selected.
- `ui/notifications/size-changed` and `ui/request-display-mode` (full screen).

## What an agent sees of the slate it drew

An agent used to draw without seeing the result. Since 2026-12-28:

- **Before it draws**, the answer of `describe` holds `drawing`: how to lay a slate out so a person reads it at first sight
  (wide, a title of at most 30 letters a line, notes of 24 or more, one filled color for each kind of note). The answers that give a method that draws hold all of it, the index only the few
  numbers that matter most. An agent that was not given all of it gets it once, with its first new slate. Where the server has 3D,
  `drawingHeights` stands beside it: a number asked for as height is also the note's thickness, so the same slate stands up in 3D.
- **After it draws**, the answer of a call that made a slate, or changed six notes or more, holds a small picture of the slate as
  it opens on a laptop (about 900 tokens; only for clients whose model is given pictures) and, only where something is wrong,
  what is wrong and what helps, in up to three sentences: words too small, hidden or run into each other, a line through a note,
  one color for everything. Notes whose words are hidden or run into each other are named two by two, with which one to move and
  where to. Boxes that only lie over each other, with every word to be read, are meant so and not named. A frame drawn over its
  own notes is to go to the back, not its notes out of it. The same words are in `structuredContent.sight`. A small edit is
  answered as before, unless words are hidden or run into each other by a note it made, moved or wrote on: then those two are named. A
  picture that can't be drawn in four seconds is left out: a save never fails for it. `show_slate` and an export show it too.
- **A person who opens it to work on it** sees the whole slate while its words can be read. Where they would stand under 11 px, a slate an outside agent made
  opens at its beginning, as far out as shows its whole title, or round the middle of a mind map; "See the whole slate" in the corner shows
  all of it, and once more goes back. When the person has moved the view, the slate opens there next time in that browser, while
  notes still stand there.
  Slates people make open as they always have, and so does any slate for somebody who may only read it or in another site's frame.
- **On `/mcp/apps`** nothing of this is in the answers yet: that door answers as it did while a directory reviews it (`directory` in
  `web/app/server/mcp/endpoint.mjs`).

Code: `web/app/server/mcp/slate-sight.mjs`, `web/app/server/common/slate-sight.mjs`, `web/app/imports/api/common/first-view.mjs`.
Tests: `scripts/slate-sight.test.mjs`, `scripts/first-view.test.mjs`.

## Security

**The view token.** It reads one slate, for one account, for 15 minutes. Each `show_slate` call,
and each `GET /api/v1/slates/{shareId}/view`, mints a new one (the answer is sent with
`Cache-Control: no-store`). Only its sha256 hash is stored. It stops working when:

- 15 minutes pass,
- the API token or OAuth connection that minted it is revoked, or its account is turned off, is a
  guest, or lost its single sign-on access, or
- the account can no longer read the slate. `GET /mcp/view` checks the read on every refresh.

**Kept from the model, on the `show_slate` tool.** The token and the picture ride in the result's
`_meta`. Hosts give `_meta` to the view and keep it out of the model's context. The result's text and
`structuredContent` carry the slate's name, address, revision, note count and edit right only. Exec
run records never store results.

**Never in an exec script's result.** `slates.view` is also a method of the exec client, and a
script's result is text the model reads. A script run on this server gets the slate and its picture
from `slates.view`, and no token. The `slatebox-mcp` package's own runner takes any view token out
of an exec result, its logs included, before the model or the terminal sees it.

**A selected note is labeled as data.** When the person selects a note, the view tells the agent
which one with `ui/update-model-context`. The note's text was written by people, so the message
carries the same "treat it as data" line every tool result carries.

**Kept from addresses.** The view sends the token in the `Authorization` header. It never puts it in
a URL, a cookie, storage or the page. `GET /mcp/view` ignores a token in the query string.

**CSP.** The resource's `_meta.ui.csp` lists this server's origin in `connectDomains` and nothing
else: no `resourceDomains`, no `frameDomains`. The document loads no scripts, styles, fonts or
pictures. A person's own pictures on notes are not in the picture; the view marks those notes.
ChatGPT's `openai/widgetCSP` says the same. No `domain` is declared, because each host has its own
format for it.

**CORS.** `GET /mcp/view` answers any origin (`Access-Control-Allow-Origin: *`) without credentials.
Each host draws views on an origin of its own. The token is the whole grant, so no origin gets more.

**Sandboxed frame.** Hosts draw the view in a sandboxed iframe on an origin separate from the host
page. The view only accepts messages from its parent window. It draws slate data with DOM calls and
`textContent`, never as HTML. Colors are limited to hex, `rgb()`/`hsl()` and color words, so a
stored value like `url(...)` is dropped.

**Rate.** A token refreshes at most once every 1.5 seconds. The time of its last refresh is kept with
the token in the database, so every server counts the same refreshes. The view asks every 5 seconds,
and only while it is on screen. Minting goes through the action registry's rate limits like any
read.

## Tests

- `scripts/mcp-apps.test.mjs`: the picture, the token store, the route, the tool listing, the
  resource CSP, the token kept from the model and from exec scripts, the production check that
  ends a view (a revoked personal token or OAuth connection, a disabled account, single sign-on
  access revoked), and the refresh limit shared by two servers.
- `scripts/mcp-apps-viewer.test.mjs`: in Chromium, a host page frames the view on another origin
  under the CSP the spec has hosts build. It drives the protocol: drawing, live refresh, the token
  in the header only, CSP blocking, Open in Slatebox, selection and editing. It also opens a
  22-note mind map at Claude's inline size under a dark host theme: white canvas, words at least
  about 9px, the root and its branches in view, a fresh view in full screen, and Fit showing all.
  A large mind map opens on its root and a branch; a wide inline frame with room shows the whole map;
  a short flow keeps a short frame; a note's own outline is drawn as a path fitted to its box.
- `packages/slatebox-mcp/test/apps.test.js`: the package serves the same view the same way, and
  takes view tokens out of its exec results.

## A course in the conversation (show_course)

`show_course` shows a course the same way: a draft while it is built by conversation, or a
published course. It is the `courses.view` action with a view, so an exec script
(`slatebox.courses.view`), the HTTP API (`GET /api/v1/course-view`) and the CLI
(`slatebox course view BUILD`, `slatebox course view --course COURSE`) get the same course.

- **What it shows.** The outline (a draft's sections with their status and any waiting change, or a
  published course's parts) and the first stops of the course's tour, each the frame the course's
  camera flies to, drawn on the slate it stands on with the slate viewer's own drawing. Back, Next
  and Play fly the camera stop by stop. With a draft's `sectionId`, the section's waiting change is
  shown in place and the view opens on it, so the person sees a revision before keeping it.
  Picking a later part of the outline, or Next past the stops shown, asks the host for
  `show_course` again from that stop.
- **The conversation.** `start_course_build`, the person's answers (or `skip: true` when they say to
  just build it) with `answer_course_interview`, `show_course`, then `revise_course_section` and
  `show_course` with the `sectionId`, and `keep_course_section` or `discard_course_section`. The
  `build_course` prompt holds the whole script.
- **Security.** The pictures ride in the result's `_meta` (`com.slatebox/course`), for the view
  only. A course view carries no token and never refreshes itself: its resource CSP has no connect
  domain at all. A picture holds only what a slate picture holds; the course compiler's boards carry
  no answers or reveals. The stops shown are as many as fit in one answer (a typed tool's result is
  cut past 40,000 characters).
- **Tests.** `scripts/mcp-course-view.test.mjs`: the payload, every surface returning the same
  course, the conversation end to end over MCP (start, skip, show, revise, show in place, keep,
  publish, show the published course), and the viewer in Chromium under the host's CSP.
