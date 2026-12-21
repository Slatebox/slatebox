# slatebox-mcp: Slatebox MCP server and CLI

**Slatebox is the free, open-source (MIT) team canvas for people and agents: an online whiteboard and diagram canvas where people and agents draw, sort and present together.** Diagrams, flowcharts, mind maps, whiteboards and brainstorms, retro boards, Gantt plans and presentations that compose themselves: you, your team and any agent you invite over MCP work on them together, live. Free and collaborative since 2009. Open source since 2012. An open-source alternative to whiteboard tools such as Miro. The canvas is free. On Slatebox Cloud, everyone gets a few free agent requests a day; past them, agent features come with Slatebox Pro, or use your own model key and spend no Slatebox credits; on a self-hosted Slatebox, the administrator's keys or your own turn them on.

*Not affiliated with or endorsed by Miro. Miro is a trademark of its owner.*

Listed in the [official MCP Registry](https://registry.modelcontextprotocol.io/v0/servers?search=com.slatebox/slatebox) as `com.slatebox/slatebox` and on [Glama](https://glama.ai/mcp/servers/Slatebox/slatebox).

**Connect without installing anything:** add `https://app.slatebox.com/mcp` as a remote MCP server (a custom connector) in your assistant. It signs you in to Slatebox and asks which permissions to give it. Your own Slatebox serves the same endpoint at `/mcp`. Install this package when you want the server or the `slatebox` command on your own machine. [Setup for Claude, ChatGPT and other clients](https://docs.slatebox.com/developers/slateboxapi/mcp/)

Agents create and edit Slatebox slates (mind maps, flowcharts, diagrams, project plans, slides and boards) by running a short script, or by calling one tool per task. This package gives them two ways to do it:

- `slatebox-mcp`, an MCP server. **`exec`** runs a JavaScript or TypeScript script, and **`describe`** explains the typed client the script uses. Beside them it lists <!-- gen:core-count -->eleven<!-- /gen:core-count --> core typed tools, such as `create_slate`, `import_mermaid`, `get_slate`, `edit_slate` and `show_slate` (every other typed tool, such as `export_mermaid`, answers by name and is listed with `--typed-tools all`), <!-- gen:prompt-count -->seven<!-- /gen:prompt-count --> prompts (<!-- gen:prompt-names -->mind map of a topic, flowchart of a process, project plan, presentation from a topic, brainstorm with the team, build a course by conversation, install Slatebox on a machine<!-- /gen:prompt-names -->) and resources (the client's types and guide, any slate as JSON or Mermaid, and the view `show_slate` draws in).
- `slatebox`, a command that runs the same scripts from a terminal.

Inside a script, the global `slatebox` is a typed client with one method for each thing your token may do, such as `slatebox.slates.get({ shareId })` and `slatebox.slates.applyOperations({ shareId, plan })`. The client is generated from the Slatebox action registry, so new Slatebox actions appear in it without a new tool.

Every call a script makes is checked as if you made it yourself: token permissions, sharing, revisions, workshop rules, preview or save, rate limits and the audit record all apply.

The typed tools are generated from the same client: each one is an `exec` script of exactly one call (`get_slate({shareId})` runs `return await slatebox.slates.get(...)`), so it meets exactly the checks a script meets, and a held change is confirmed the same way (call the tool again with `confirm` and the `idempotencyKey`).

**Which tools are listed.** `exec` and `describe` are always listed. By default the server also lists the core typed tools, <!-- gen:core-count -->eleven<!-- /gen:core-count --> of them (<!-- gen:core-names -->`list_components`, `start_course_build`, `show_course`, `create_presentation`, `search_icons`, `edit_slate`, `create_slate`, `get_slate`, `import_mermaid`, `list_slates` and `show_slate`<!-- /gen:core-names -->): every typed tool listed would cost an agent well over 100,000 tokens of its context before the person types a word, against about 9,000 for this list. Nothing is out of reach: `exec` reaches every method, `describe` lists them, and every typed tool answers when it is called by name, listed or not, so a host that kept an older list keeps working. One switch picks the list: `--typed-tools core|all|off` (or `SLATEBOX_MCP_TYPED_TOOLS=core|all|off`; `on` still means `all`). `off` lists only `exec` and `describe`. With `--http`, a connection can ask for its own list in the address: `http://127.0.0.1:3917/mcp?tools=all`. The hosted `/mcp` endpoint reads the same variable and takes the same `?tools=` option (`https://app.slatebox.com/mcp?tools=all`), and its server card (`/.well-known/mcp/server-card.json`) lists the default and says how to get the rest. `/mcp/apps` is unchanged.

The hosted server also answers at `/mcp/apps` (for example `https://app.slatebox.com/mcp/apps`), the address the Claude and ChatGPT directories list: the same sign-in and checks, with <!-- gen:apps-count -->43<!-- /gen:apps-count --> typed tools only (no `exec` or `describe`) and results that carry only what the caller acts on next.

Integration work is conversational too. With a token, the server asks your Slatebox what it serves at start (`GET /api/v1/client.json`, a public read that never carries the token) and lists those tools as well: connecting a tool, importing from Canva, Save to, recipes and Live, wherever your Slatebox runs them. The agent asks for a connect link and the person approves: sign-in and consent are always the person's click. A change outside Slatebox waits for approval, from the person or from an agent they gave permission to approve it. See [Do everything by conversation](https://github.com/Slatebox/slatebox/blob/main/docs/conversation.md).

**Every result that saves a slate hands the person the link.** A tool call or `exec` run that saves a change ends its text with the slate's address, a line telling the agent to put it in its reply, the `show_slate` call that draws the slate in the conversation (where the host lists `show_slate` and shows views), and one line on inviting the team. The same are in `structuredContent.forPerson` (`open`, `say`, `view`, `share`). The hosted `/mcp` answers the same way.

## Run Slatebox yourself

Slatebox is free and open source (MIT), and it runs on your own machine or server with one command:

```sh
npx slatebox install
```

It asks a few short questions, shows a plan of everything it will write and run, and installs once you say yes. It needs Docker and Node.js 22.13 or newer. Plain `npx slatebox` lists the other commands (`status`, `backup`, `upgrade`, `uninstall`). With plain Docker instead: `docker run -d --name slatebox -p 7070:7070 -v slatebox-data:/data ghcr.io/slatebox/slatebox`, then `docker exec slatebox slatebox setup-link` for the first admin. Then point this package at it with `SLATEBOX_BASE_URL`. The first result in a session that hands the person a slate says this once, in one line, so an agent can pass it on when the person asks where their slates live.

## Use it from Codex or the Slatebox plugin

For drawing slates from a chat, without scripts, use the [Slatebox plugin](https://github.com/Slatebox/slatebox-plugin) for Claude, ChatGPT and Codex. It connects to the hosted directory server at `https://app.slatebox.com/mcp/apps` (<!-- gen:apps-count -->43<!-- /gen:apps-count --> typed tools, OAuth sign-in) and adds skills for mind maps, flowcharts, project plans, smart boards and presentations. In Codex, `codex plugin marketplace add Slatebox/slatebox-plugin`, `codex plugin add slatebox@slatebox`, then `codex mcp login slatebox` to sign in. Use this package, or `https://app.slatebox.com/mcp`, when the agent should also run `exec` scripts.

## Where your script runs: no sandbox

**This package runs scripts on your own machine, in its own process, with your rights. There is no sandbox.** A script can do anything a program you start can do: read your files, use your network and read the process memory, which holds your token. Approve an agent's `exec` call as you would approve a shell command it wants to run.

The script runs in a child process of its own, so that a stuck script can be killed after 30 seconds, its output is read as logs and never reaches the MCP stream, and a crash ends only that process. The child starts with an empty environment. None of this is a security boundary: the child has your rights.

**What the rules cover on your machine.** The rules above (holding deletes, large text rewrites, changes to other people's notes and wider sharing until they are confirmed; the call, note and operation caps; keeping token management out of reach; the run record) apply to every call the script makes through `slatebox`. They are enforced by your Slatebox, not by this package. Because there is no sandbox, a script can also step outside `slatebox`: it can read your token from this process and call the Slatebox API directly, or do anything else your account allows. Such calls are checked as ordinary API calls (token permissions, sharing, rate limits), and your Slatebox still holds a direct call by an agent token that deletes notes or workshop cards, changes someone else's notes, rewrites many notes' text or widens access, until it is sent again with the `Slatebox-Confirm` header; the run record does not list them. On a Slatebox server (`--remote`, `POST /api/v1/exec`, the hosted `/mcp` endpoint, the in-app conversation) a script has no way out of `slatebox`, so every rule holds for everything it does.

The confirmation rule for wider sharing looks at one script at a time: it holds a script that reads a slate and then writes to a slate more people can see. Text that an agent carries from one script to the next is not tracked.

If you want a script to run on your Slatebox instead, in its sealed runner with no network, no files and no secrets, use `slatebox exec --remote`, the HTTP route `POST /api/v1/exec`, or your instance's hosted MCP endpoint at `/mcp`.

## Install

Use Node.js 22.13 or later. Install the package from npm. It holds the JavaScript source of the `slatebox-mcp` command, the generated client files and the MIT license.

```sh
npm install --global slatebox-mcp@0.23.7
slatebox-mcp exec --help
```

To run it without installing, use `npx -y slatebox-mcp@0.23.7`. npm checks the archive against the registry's integrity hash as it installs. Each release is published from this repository by GitHub Actions with npm provenance, so its npm page links the commit and workflow that built it, and [the GitHub Release](https://github.com/Slatebox/slatebox/releases/tag/slatebox-mcp@0.23.7) carries its notes. npm installs the public MCP SDK.

Open **Profile → Developer access** in your Slatebox account and create a token. Supply it in the `SLATEBOX_API_TOKEN` environment variable. Set `SLATEBOX_BASE_URL`, or pass `--base-url`, to your own instance's origin when self-hosting. The default is `https://app.slatebox.com`, Slatebox Cloud, which serves the API at `/api/v1` and the hosted MCP endpoint at `/mcp`.

## Use an MCP client

Choose a local stdio server in your MCP client, set its command to the installed `slatebox-mcp` executable and pass `SLATEBOX_API_TOKEN` through the client's secret or environment settings. If the client runs outside your shell, supply the full path printed by `command -v slatebox-mcp`.

```json
{ "mcpServers": { "slatebox": { "command": "slatebox-mcp", "env": { "SLATEBOX_API_TOKEN": "…", "SLATEBOX_BASE_URL": "https://slatebox.example.com" } } } }
```

For a client that connects by URL, start `slatebox-mcp --http`. It listens at `http://127.0.0.1:3917/mcp` (change the port with `--port`). It listens on 127.0.0.1 only, refuses requests whose `Host` or `Origin` is not loopback, and answers only requests that send the token it was started with as `Authorization: Bearer <token>`. Without these rules, any program or web page that could reach the port could run code as you.

The agent calls `describe` to learn the client (with no input, a short index of areas and their method names; `describe({ area: "slates" })` for an area's full declarations; `q` to search; `include: ["instance"]` for this server's vocabularies), then `exec` with:

| Field | Meaning |
|---|---|
| `intent` | One sentence a person can approve: what the script does |
| `code` | A JavaScript or TypeScript function body. Top-level `await` and `return` work; return a small JSON value |
| `mode` | `save` (the default) or `preview`, which previews every write and saves nothing: each write is sent as a preview, and a write that cannot be previewed is refused |
| `confirm` | The confirmation id from a `confirmation_required` result, once the person agreed |
| `idempotencyKey` | Reuse it to retry or confirm the same script: its saved calls replay instead of repeating |

For example:

```js
const shareId = "the-share-id";
const { revision } = await slatebox.slates.get({ shareId });
return await slatebox.slates.applyOperations({ shareId, expectedRevision: revision, mode: "preview", plan: {
  message: "Added a review step",
  operations: [{ kind: "add_nodes", count: 1, text: "Review", placement: { direction: "right" } }],
} });
```

Every edit names the revision it was made on: pass the `revision` that `slates.get` returned as `expectedRevision` with a canvas plan (a workshop or map edit puts `workshop.revision` in its operation instead). Without it the call is refused with `invalid_request`; with it, the edit is refused with `slate_changed` only when a note or setting it changes was changed after that revision.

The result has a `status` of `completed`, `failed` or `confirmation_required`, the returned `result`, the script's `logs`, every call it made with its outcome in `calls`, any `error` with its line, and `usage`. A method that fails throws `SlateboxError` with `code`, `status` and `details`.

## Edit a workshop

A workshop takes the edits people make, by the rules they meet on the canvas. Send one `workshop_edits` operation with 1 to 50 edits; they apply in order, all or none. Name a card or lane by its id (`{ id }`) or by what people call it ("the Proposal stage"). `workshop.edits` in `slates.get` lists the edits that board takes.

```js
const shareId = "the-share-id";
const { workshop } = await slatebox.slates.get({ shareId });
const saved = await slatebox.slates.applyOperations({ shareId, plan: {
  message: "Added a card and moved Gamma on",
  operations: [{ kind: "workshop_edits", expectedRevision: workshop.revision, edits: [
    { kind: "add_card", lane: "Later", label: "Delta" },
    { kind: "move_card", card: "Gamma", lane: "Later" },
  ] }],
} });
```

A refused edit throws `edit_refused` with the sentence a person would see (`details.reason`), which edit it was (`details.editIndex`), the lanes a card may go to (`details.legalLaneIds`) and the board as it stands; nothing is saved. Adding, moving and renaming save at once. An edit that removes a card, a lane, a dependency or an outcome is held until it is confirmed, like deleting notes.

A saved workshop edit answers with a `receiptId`. `{ kind: "undo_workshop_edit", receiptId, expectedRevision }` puts the board back as it was before that edit, only while nothing has changed since; otherwise it is refused with `slate_changed` and the board as it stands.

## See the slate in the conversation

`show_slate({shareId})` shows the slate inside the conversation, in hosts that draw MCP Apps views (Claude, ChatGPT, VS Code and others). The view draws the notes and lines, follows edits as people make them, and has an **Open in Slatebox** button. A person can select a note and change its text there; that change is your agent's own `edit_slate` call, with the same checks.

The view refreshes with a token that only reads that one slate, lasts 15 minutes and is made for each call. The result keeps the token in `_meta`, which hosts give to the view and keep out of the model's context. The view loads nothing from anywhere and reaches only your Slatebox (`SLATEBOX_BASE_URL`). Call `show_slate` again for a fresh token. Hosts that do not draw views get the slate's name, address and note count as text.

## Show people what your agent is doing

Everyone who can open a slate sees your run as a named pointer: "Ada's agent", or "Ada's agent · Your client" when your MCP client reports its name. The pointer moves to what each save changes. Show them your plan, and tick it as you go:

```js
await slatebox.presence.plan({ shareId, steps: ["Read the interview notes", "Draft a brief", "Map the new signup flow"] });
// ... read and save ...
await slatebox.presence.step({ shareId, index: 0, status: "done" }); // the next step starts
```

A plan has 1 to 8 steps of up to 80 plain characters. A run sets its plan at most 3 times and ticks steps at most 40 times. When the run ends, the step under way is done (or marked stopped if the run failed), and the pointer fades a few seconds later. A preview run shows nothing.

## Confirm before save

Your Slatebox holds a save, and the run ends with `confirmation_required`, when a script deletes notes or workshop cards, rewrites more than 10 notes' text in all (counted over the whole script, on every slate it writes to), changes notes someone else wrote, or makes content visible to more people. Calls before the held one have saved. The result lists the reasons. To save, run the same code again with `confirm` set to the confirmation id and the same `idempotencyKey`. A confirmation expires after 10 minutes and works once.

This is a check with a record, not an approval system: an agent you allow to run `exec` without asking can also confirm without asking.

## Use the terminal

The `slatebox` command comes from the npm package `slatebox` (`npm install --global slatebox`, or `npx slatebox exec ...`), which also installs and runs your own Slatebox. It runs these commands with this package. Without it, `slatebox-mcp exec` and `slatebox-mcp describe` do the same.

Upgrading from slatebox-mcp 0.3, which also named a `slatebox` command: run `npm rm -g slatebox-mcp && npm i -g slatebox slatebox-mcp`.

```sh
slatebox exec script.js
slatebox exec - < script.ts
slatebox exec -e 'return (await slatebox.slates.get({ shareId: "the-share-id" })).nodeCount'
slatebox exec script.js --preview
slatebox exec script.js --remote
slatebox describe
slatebox describe --area comments
slatebox describe --method slates.applyOperations
slatebox describe --served   # what your Slatebox serves, integrations included
```

Before a local run sends anything, it asks your Slatebox (`GET /api/v1/instance`) whether it runs exec scripts. One that does not is sent nothing, and the run fails with `exec_unavailable`: such an instance would take the calls as ordinary API calls, with no preview and no confirmation.

Without `--json`, the command writes one summary line to standard error and the returned value as JSON to standard output. With `--json` it writes the whole result. When a save is held, a terminal asks `Save anyway? [y/N]`; elsewhere the command prints the exact command that confirms and exits 6.

| Exit code | Meaning |
|---|---|
| 0 | The script completed |
| 1 | Any other failure |
| 2 | Usage: the command or its options are not valid |
| 3 | Sign-in: the token is missing, expired or revoked (`--remote`) |
| 4 | Access: the route or slate is not available to this token (`--remote`) |
| 5 | Refused: a conflict or a refusal of the whole run (`--remote`) |
| 6 | Confirmation required |
| 7 | The script failed |

## Use the client in your own code

```js
import { createClient } from "slatebox-mcp/client";
const slatebox = createClient({ baseUrl: "https://slatebox.example.com", token: process.env.SLATEBOX_API_TOKEN });
const slate = await slatebox.slates.get({ shareId: "the-share-id" });
```

Outside a script, each call is an ordinary API call. Pass `{ idempotencyKey }` as a second argument to retry a save safely. The types are in `generated/slatebox.d.ts`.

## Your coding agent's diagrams on a slate (Claude Code and Codex)

Terminals can't draw. Run this once in a project and the ```mermaid diagrams your coding agent
writes appear on a Slatebox slate, updated in place as the agent revises them. Drag, rename,
delete or comment there, and your next message to the agent carries a short note of what you
changed, so it revises from your edits.

```sh
npx slatebox-mcp@latest connect      # sign in once, pick a project, write the project's hooks
npx slatebox-mcp status              # what it does here (no network; --check asks your Slatebox)
npx slatebox-mcp disconnect          # take the hooks out; your slates stay
```

- It is per project and opt-in. Claude Code hooks go in `.claude/settings.local.json` (or
  `.claude/settings.json` with `--shared`), Codex hooks in `.codex/hooks.json`; nothing is
  written under `~/.claude` or `~/.codex`. Codex runs project hooks only in trusted projects:
  open Codex in the folder, run `/hooks`, and trust the 3 Slatebox hooks. The round trip's own
  record (which Slatebox, which slates) stays in your config folder
  (`~/.config/slatebox/roundtrip/`), never in the repo, so a cloned repo cannot turn it on.
  With `--shared`, the committed file names no one's home folder and gets no status line; each
  teammate runs `connect` once.
- Flowcharts update in place (keep node ids stable), and your renames, deletions and moves stay
  as you left them at every later revision until the agent changes that note itself. Mind maps,
  Gantt plans and class, state, ER, C4, architecture, kanban and quadrant diagrams are drawn
  again on a new slate when they change. Sequence, pie and journey diagrams are skipped.
- What leaves your machine: (1) the text of the ```mermaid blocks your agent writes, after local
  redaction of secret-shaped text; (2) the slate name: the repo name plus the topic (only the
  topic with `--private-names`); (3) at sign-in only, this computer's host name, as the device
  label. Never your prompts, transcripts, tool output, file contents, paths or branch names.
- What comes back: your own edits and comments on those slates, at most 1,500 characters,
  quoted and framed as information, not instructions. On a slate anyone else can edit (an
  invited person, the project's people, a team admin), only your comments come back. If a
  diagram could not be drawn, the next message says why, once.
- Off: `SLATEBOX_ROUNDTRIP=off`, or `disconnect`. Self-hosted: `--base-url https://slatebox.example.com`.
  Free, with no agent spend: the drawing is deterministic.

## Mermaid

Any slate you can read comes out as Mermaid, and Mermaid goes in as real notes and lines:

```js
const { mermaid, markdown } = await slatebox.slates.exportMermaid({ shareId }); // format: auto, flowchart, mindmap, gantt, class, state or er
await slatebox.slates.importMermaid({ shareId, mermaid: "flowchart LR\n  idea --> plan" }); // leave out shareId for a new slate
```

Flowcharts, mind maps, Gantt charts, class, state, ER, C4 and architecture-beta diagrams are drawn as notes and lines; a kanban becomes a team board and a quadrantChart an impact × effort board. Sequence, pie, journey and other kinds are refused with `mermaid_unsupported`. A public slate's Mermaid is also plain text at `/slates/<shareId>.mmd` (and `.md`), with no token, for a README or a doc.

## Limits

A script may make 64 calls and run for 30 seconds. Its result is cut at 40,000 characters of JSON and its logs at 16 KiB. Call `describe` for the full list your instance publishes.
