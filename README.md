**<a href="https://slatebox.com">Slatebox</a> is a free, open-source (MIT) team canvas for people and agents.**

<h1><a href="https://slatebox.com"><img src="https://app.slatebox.com/brand/slatebox.svg" alt="" width="36" height="33"></a> Slatebox</h1>

**Give your agent a canvas people can edit.**

Your agent draws mind maps, flowcharts, diagrams, Gantt plans and presentations on a live slate over MCP, and your team edits the same slate with it, live.

<p align="center">
  <a href="https://github.com/Slatebox/slatebox"><img alt="GitHub stars" src=".github/badges/stars.svg"></a>
  <a href="https://www.npmjs.com/package/slatebox-mcp"><img alt="npm: slatebox-mcp" src=".github/badges/npm-slatebox-mcp.svg"></a>
  <a href="https://www.npmjs.com/package/slatebox"><img alt="npm: slatebox" src=".github/badges/npm-slatebox.svg"></a>
  <a href="LICENSE"><img alt="License: MIT" src=".github/badges/license.svg"></a>
  <a href="https://github.com/Slatebox/slatebox/releases/latest"><img alt="Latest release" src=".github/badges/release.svg"></a>
  <a href="https://github.com/Slatebox/slatebox/pkgs/container/slatebox"><img alt="Docker image: ghcr.io/slatebox/slatebox" src=".github/badges/docker.svg"></a>
</p>

<p align="center">
  <a href="https://app.slatebox.com/new?ref=github"><img src=".github/assets/readme/hero.gif" width="800" alt="Claude Code, connected over MCP, draws a checkout architecture on a team slate with role shapes and icons, labeled as the agent's own work, and a teammate keeps it. Then the agent tries to move a fourth card into a Doing lane that holds 3; the board refuses with its reason, 'Doing holds 3. It has 3.', and a person's legal move snaps in."></a>
  <br><sub>Claude Code draws on a team slate over MCP, and a teammate keeps it. A board's rules hold for agents and people alike. A real run on app.slatebox.com, sped up.</sub>
</p>

**Draw a diagram, no account needed.** Add the skill:

```bash
npx skills add Slatebox/slatebox
```

Then ask Claude Code, Codex, Cursor or another agent for a diagram, and you get a link: it opens as a slate you can edit, with no sign-up, and Share brings your team in to edit it live.

| You ask | You get (click to open and edit) |
| --- | --- |
| Draw the architecture of a small online shop: Next.js storefront on Vercel, a Node orders API, Postgres on Supabase, Redis cache, Stripe for payments, an order queue, a worker that makes PDF invoices and puts them in Amazon S3, and Datadog for monitoring. | <a href="https://app.slatebox.com/draw?ref=github#d=1.XVLBahwxDP0VMacNZLeH3IaykHYJBEqyZKAXNwfZVmaczNqu7Mk07fTfi-V0WHKS5Cc9PT_7T3MiPqGzTds8jWE2A3KGbw8_PEAaQozEqqsxPbZtiyYHhu12DzNp1eXA9MTB58-aP-3v6FfePScIHr4TGxrLxEx6izEWwpl0GV0CW-K0AEan7iWH6-NtpQiWZE90ImHSPWMcQKN5IW_VlxofCwjw3gVg0AykNl9LEJ4Hsi5dFCaBatfPiSaqG2tecEkqPgd-IVa3_jU4Q--l0B0PN3IXOSnN5G0JGJ2YsS75f2C12hxDyj1TEoZuiqgxkWiymKU4m1iK8z0tEPFNdZldFHXajaPz_XmjuAdxREN2gVW-JPVlVpU1kykmtCCjC1j9AUzlHeF4uFkgXanN9Ql_Bw_dlSh31Y7qZtDPZLL0Fw5r1QEz2tBXMBG_onajy2-r5N12v5woszPpEsbQpwWsPRewK37Z9YPUsrlssssjNW1z70fnSb4jIJvBZTJ5Ymr-_gM"><img src=".github/assets/readme/skill-shop.png" width="620" alt="An online shop's architecture: shoppers, a Next.js storefront, and a backend group with an orders API, a Redis cache, an order queue and an invoice worker, joined to Stripe, Datadog, Amazon S3 and Postgres, each with its own shape, color and icon."></a> |
| show how the self-hosted container is put together, what runs inside it and what talks to what<br><sub>(asked in this repo)</sub> | <a href="https://app.slatebox.com/draw?ref=github#d=1.XVPbbtswDP0Vwk8pajdeWyCFUfSh3bAB62Vouie3GGSJdtTIoiHRToJ6_z5Iznp7sSTzHPLwiHpJWnSt0CopktrQRq6EY7i-f7QAg_aayZWXjjYenX8qikJIJgdZdjE-JsUiX-QwO8vnp6cnsNG8gqrXhjNt4cfDw6_lwWMyghRK7UI6WZdXhnpVG-HwvHLzC0bRglDKoY_JccvorDBwHgpQzxX1VgH31qIZ92tI5fuqcaJbQUXbcmkEY0VbkGRZaIsuBbIIuhUNpsDaajgEv0dl2moG33foBu3JPYV8MKksr8IXOkfbXdATN1N8ql3K1wZU7IA61mSFidY0aHlCi657kyW6LmJvkJFcCrekEIqTPM8Dy6Mb0E00h0bsyms94LSNtF22wcqTXCNDcPz4M8t7Kn_iThoS64A4yz9Ig-XyLsrreTURWrINlbObsHy9hLMId9gZLQV4ZHA-h-J4kX9ZHASmEiwq4XHvVN2Ukmytm97hUfvs93Sr0HmIDtbaIBwC2iHQn6kKTLQqLJORcYIMUVcJuX4_I_ECQhAHdDteadsAGo9jsPEjYm70gOPk1KdI6HUMxoT_ouvi396ji4dDoM5QM05GBEjM8QaKx3dhWTeQHWUXo2DwLBy_U4xbLmff_g_u3tPpvu9uv9_9-X1__cHEKVFwW0j0UPVWGVSv7cWakGUZDGTK2TzQwrZvpyejqhTW-8tOJxUpeJQO2cc6VD2jZM_kMEkT1mwwKZLXYfRo6mxFnlG9vZfk7z8"><img src=".github/assets/readme/skill-container.png" width="620" alt="The self-hosted Slatebox container, drawn from this repo: a Caddy proxy in front of the app, the live relay and Keycloak, with MongoDB behind them and Cloudflare outside."></a> |
| help me brainstorm ideas for a 2 day team offsite, as a mind map | <a href="https://app.slatebox.com/draw?ref=github#d=1.fVTNbtswDH4VwqcWWICtu_XWZk0LtEOKtFgvuzASYxOWRY-ik3nD3n2Q09jOpTebJMjvh9TfoiFtkH1xXTQcfYPtzwigInZxcbX4hj28Ejaw3u0SG11e5izAvWBIx0-Am8BlBImQTNGo7E-J246DB9Mu2Sm0pEDbXAUHjmOH54ARIv02-NWhGukxkad_gQUsJUZyBhg9bGgXyI39votGjuXpF-CNgpOGhlp2tFXCmjRNBQMdJVNJLTnjPU25pTQtxh6SZYSyA6sIusgSR647I40yBQDeRGuOJSTrAyU4iNapknbWtUsmDSkkE-0hVahnkJ-4rCyzAMNQj1Dv9nRO7V6la8FzjCeBhig2lCDmHpNqV7A4ippluPlArpd3y8AT5d5zNTaCeR-gVRZl4z9oPCd-m7WVzqDMwNIHEi2ladjABNaPm5kX60MkTQPIwf1k1M7SyyApy-JYXXgHdpMtY2Ma6wZDt3nVzpjdJYct5U1u5kBk8MoFTLNBLw73FEtSqLo4irXuzIvMd-eB65k-j9hjPZu5VMLzfXpAV6NVcyme2VwFvXQKh3wd7AmP2ScpORm7cd4Pit3cDrI8ABxFmy_AgxgFaIgsMzvnu6FGjGCnTNGHHqp-q-yn-_QljXRfFfcUBjOC-HJGbCXih7hnMtQeIpEfYa7QcWBDk3dQKwlBDotuPIGXCpUgitHRa0-OE8t0_9lUicBGDZiiqyd-KyK_RVdD6nRP49Py9fPCYw-uIlcvOBafCmMLVFwXV0PC8lLI8dEq_v0H"><img src=".github/assets/readme/skill-offsite.png" width="620" alt="A mind map of a two-day team offsite, each branch in its own color."></a> |

The skill makes the link on your machine and sends nothing. The link holds the diagram itself, so **anyone with the link can read it**. Slatebox stores it only when someone edits or shares it. [Connect your agent](#connect-your-agent) and it also reads back what your team changed. The skill is in [`skills/draw-diagram`](skills/draw-diagram/SKILL.md).

**Map any public GitHub repo, no account needed.** Put `app.slatebox.com/map/` before its `owner/repo`: [this repo's map](https://app.slatebox.com/map/slatebox/slatebox) is drawn from the source, every box links to the code, and Edit a copy makes it your own slate.

**If Slatebox is useful to you or your agent, please [star this repo](https://github.com/Slatebox/slatebox).** A star helps other people, and the agents they ask, find Slatebox.

- **Try it, no account:** [app.slatebox.com/new](https://app.slatebox.com/new?ref=github) opens a slate in your browser. Guests can edit and ask the agent.
- **Connect your agent:** one line per client is [below](#connect-your-agent).
- **Self-host in one command:** `npx slatebox install`, or one `docker run` ([both](#quick-start)). The app, the relay and MongoDB in one container.
- **Free and MIT licensed:** everything except the `enterprise/` folder, which is free to run on any install ([License](#license)).

A free, open-source alternative to whiteboard tools such as Miro, for teams and classrooms. Free and collaborative since 2009, open source since 2012. Everything is MIT licensed except the `enterprise/` directory (see [License](#license)).

Compare: [open-source Miro alternative](https://slatebox.com/compare/open-source-miro-alternative/) · [free Miro alternatives](https://slatebox.com/compare/free-miro-alternatives/) · [self-hosted whiteboard](https://slatebox.com/compare/self-hosted-whiteboard/) · [whiteboard beside a video call](https://slatebox.com/compare/whiteboard-for-zoom-meetings/) · [Slatebox for education](https://slatebox.com/education/)

<sub>*Not affiliated with or endorsed by Miro. Miro is a trademark of its owner.*</sub>

## Connect your agent

In Claude, add the Slatebox connector from [Claude's connector directory](https://claude.ai/directory?q=slatebox) (Settings, then Connectors). In ChatGPT, Cursor, VS Code or any other MCP client, add **`https://app.slatebox.com/mcp`** as a remote MCP server (a custom connector). You don't need a key: it signs you in to Slatebox with OAuth and asks which permissions to give it, and the agent joins your slate as a named cursor beside your team. Then ask it for a mind map.

| Client | How |
| --- | --- |
| **Claude Code** | `claude mcp add --transport http slatebox https://app.slatebox.com/mcp` |
| **Claude** (desktop and web) | Settings › Connectors, find **Slatebox** in [Claude's connector directory](https://claude.ai/directory?q=slatebox) and choose Connect. Or choose Add custom connector and enter `https://app.slatebox.com/mcp/apps` (the directory connector's tools), `https://app.slatebox.com/mcp` for every tool, or `/mcp` on your own Slatebox. |
| **Claude plugin** | The [Slatebox plugin](https://claude.ai/customize/plugins/id/60024c4a-0427-4e68-850c-b95535c21a3e%40anthropic-plugin-directory?via=directory) is in Claude's plugin directory, for Claude Code, Cowork and the Claude apps. It adds skills and commands for mind maps, flowcharts, plans and presentations, and holds no server: its skills are written for the tools of the Slatebox connector, `https://app.slatebox.com/mcp/apps`. Add the Slatebox connector first from Claude's connector directory; in Claude Code, run `claude mcp add --transport http slatebox https://app.slatebox.com/mcp/apps`, then sign in. |
| **Codex** | `codex mcp add slatebox --url https://app.slatebox.com/mcp`, then `codex mcp login slatebox` |
| **ChatGPT** | The Slatebox app is in review for ChatGPT's app directory. Until it is listed: in settings, turn on developer mode for apps and connectors, then create an app named Slatebox with `https://app.slatebox.com/mcp` and OAuth authentication. |
| **Cursor** | In `.cursor/mcp.json` (or `~/.cursor/mcp.json`): `{ "mcpServers": { "slatebox": { "url": "https://app.slatebox.com/mcp" } } }` |
| **VS Code** | In `.vscode/mcp.json`: `{ "servers": { "slatebox": { "type": "http", "url": "https://app.slatebox.com/mcp" } } }` |
| **Any MCP client, on your machine** | `npx -y slatebox-mcp` with a token ([below](#run-the-mcp-server-on-your-machine)) |
| **Your own Slatebox** | `npx slatebox install`, then use your address in place of `app.slatebox.com` ([self-host](#self-host-in-one-command)) |
| **The canvas engine, in your app** | `npm install slateboxjs` ([SlateboxJS](https://github.com/Slatebox/slateboxjs)) |

The server is exec-first: `exec` runs a short JavaScript or TypeScript script against a typed client generated from one action contract, `describe` lists its methods, and a few core typed tools sit beside them. That keeps the tool list to about 9,000 tokens instead of well over 100,000 for every action as its own typed tool. The command line and the HTTP API run the same client. Agent edits land as suggestions a person keeps or discards, and scripts that delete, rewrite more than 10 notes or widen sharing wait for confirmation.

### Run the MCP server on your machine

To run the MCP server on your own machine instead, create a token in **Profile → Developer access** and start it with npx:

```json
{
  "mcpServers": {
    "slatebox": {
      "command": "npx",
      "args": ["-y", "slatebox-mcp"],
      "env": { "SLATEBOX_API_TOKEN": "<your token>" }
    }
  }
}
```

To point it at your own Slatebox, add `"SLATEBOX_BASE_URL": "https://boards.example.com"`. A self-hosted Slatebox serves the same endpoint at `/mcp`. Read about [`exec`, the typed tools and the safety rules](packages/slatebox-mcp/README.md), or see the [agent setup guide](https://docs.slatebox.com/developers/slateboxapi/mcp/).

## What agents can do

Every row is a tool on the Slatebox MCP server. Every typed tool answers by name on `/mcp` (`/mcp?tools=all` lists them all), and Claude's directory connector lists all of these but `exec`. An agent's edits are checked as if a person had made them, and the agent is told to ask you before it removes anything.

| Tool | What it does |
| --- | --- |
| `create_slate` | Draws a flowchart or decision map on a new slate the team can edit live, and returns its link |
| `import_mermaid` | Draws Mermaid as real notes and lines: mind maps, flowcharts, Gantt plans, class, state, ER and C4 diagrams |
| `import_diagram` | Brings in draw.io, Visio, Lucidchart, Excalidraw, tldraw, Graphviz and PlantUML files as notes you can edit |
| `get_slate` | Reads a slate back: its notes, lines, boards, comments and revision |
| `edit_slate` | Adds, moves, restyles and connects notes, with a preview that saves nothing |
| `undo_my_edit` | Takes back the agent's own newest diagram import or shape change, so notes a synced diagram removed come back, and never a person's edit. Its other edits too, on a self-hosted Slatebox whose admin turns on direct edits and once a person lets that agent edit directly |
| `export_mermaid` | Writes any slate as Mermaid text |
| `create_presentation` | Makes a presentation from a slate, a topic or an outline |
| `add_comment` | Comments on a note under your name, where the team sees it live |
| `create_slate_invite` | Turns on an invitation link, so the agent can bring teammates in |
| `exec` | Runs a short script against the full typed client: projects, the library, versions, exports and more (on `/mcp`) |

<p align="center">
  <a href="https://registry.modelcontextprotocol.io/v0/servers?search=com.slatebox/slatebox"><img alt="MCP Registry: com.slatebox/slatebox" src=".github/badges/mcp-registry.svg"></a>
  <a href="https://glama.ai/mcp/servers/Slatebox/slatebox"><img alt="Slatebox MCP server on Glama" src="https://glama.ai/mcp/servers/Slatebox/slatebox/badges/score.svg"></a>
  <a href="https://www.opensourcealternatives.to"><img src="https://www.opensourcealternatives.to/badge-osa.svg" alt="As seen on Open Source Alternatives" height="20"></a>
  <a href="https://github.com/Slatebox/slatebox/commits/main"><img alt="Commit activity" src=".github/badges/commit-activity.svg"></a>
  <a href="https://scorecard.dev/viewer/?uri=github.com/Slatebox/slatebox"><img alt="OpenSSF Scorecard" src=".github/badges/scorecard.svg"></a>
</p>

## Why it's different

- **Open source, all of it.** The app, the live collaboration relay, the installer, the MCP server and the [SlateboxJS](https://github.com/Slatebox/slateboxjs) canvas engine are MIT licensed and in the open. The one exception, the `enterprise/` directory, is source-available and free to run on any install.
- **Self-host with one command.** `npx slatebox install`, or one `docker run`: the app, the relay and MongoDB in a single container, with daily backups, signed updates and single sign-on (bundled Keycloak, off until you turn it on).
- **Agents are teammates, over MCP.** Claude, ChatGPT, Cursor, a coding agent or your own script connects over MCP, the command line or the API and joins the slate as a named cursor. Its edits are checked as if you had made them, and the agent is told to ask you before it removes anything.
- **Real-time by default.** Share a link and people edit together with live cursors, guests included. Changes sync instantly over [Yjs](https://yjs.dev).

## Whiteboard MCP server

Slatebox is a whiteboard MCP server: add `https://app.slatebox.com/mcp` to any MCP client and your agent draws on a shared whiteboard your team edits live, as a named cursor. It is free for every registered account, MIT licensed, and `/mcp` comes with every self-hosted Slatebox.

- **Whiteboard MCP server:** one live board for your agents and your team. [Whiteboard MCP servers compared](https://slatebox.com/compare/whiteboard-mcp-server/)
- **MCP server for diagrams:** flowcharts, mind maps, Gantt plans and class, state, ER, C4 and architecture diagrams from Mermaid (`import_mermaid`); draw.io, Visio, Lucidchart, Excalidraw, tldraw, Graphviz and PlantUML files brought in (`import_diagram`); any slate read back as Mermaid (`export_mermaid`). [MCP servers for diagrams compared](https://slatebox.com/compare/mcp-server-for-diagrams/)
- **Whiteboard API for AI agents:** the MCP server, an HTTP API with an OpenAPI 3.1 document, and a command line, all running one typed client. [Whiteboard APIs for agents compared](https://slatebox.com/compare/whiteboard-api-for-agents/)
- **Let an agent draw on a shared whiteboard:** the agent's edits land on the live slate as suggestions a person keeps or discards. [MCP whiteboard](https://slatebox.com/how-to/mcp-whiteboard/)
- **Claude MCP whiteboard:** the Slatebox connector in [Claude's connector directory](https://claude.ai/directory?q=slatebox), or `claude mcp add` in Claude Code. The [Slatebox plugin](https://claude.ai/customize/plugins/id/60024c4a-0427-4e68-850c-b95535c21a3e%40anthropic-plugin-directory?via=directory) adds skills on top of the connector at `https://app.slatebox.com/mcp/apps`. [A whiteboard for Claude](https://slatebox.com/how-to/whiteboard-for-claude/)
- **ChatGPT app for whiteboards:** in developer mode, create an app with the server URL and OAuth. [A whiteboard for ChatGPT](https://slatebox.com/how-to/whiteboard-for-chatgpt/)
- **Meeting notes into a diagram:** paste the notes to your agent and it draws a mind map or flowchart on a slate. [How](https://slatebox.com/how-to/meeting-notes-to-diagram/)

## Quick start

| Where | How |
| --- | --- |
| **Slatebox Cloud** | Open [app.slatebox.com/new](https://app.slatebox.com/new?ref=github). No account needed. Have one? Press **Sign in** at the top right. |
| **Your own machine or server** | `npx slatebox install` (needs Docker and Node.js 22.13+). It shows its plan and waits for your yes. |
| **Plain Docker** | `docker run -d --name slatebox -p 7070:7070 -v slatebox-data:/data ghcr.io/slatebox/slatebox`, then `docker exec slatebox slatebox setup-link` for the first admin. |
| **Your agent** | Add `https://app.slatebox.com/mcp` as a remote MCP server (or `npx -y slatebox-mcp`). One line per client is [above](#connect-your-agent). |

## Getting started, in detail

### Slatebox Cloud

Open [app.slatebox.com](https://app.slatebox.com/new?ref=github) and start a slate, just for you or for your whole company. Guests don't need an account.

- **Free:** unlimited slates, guests, live editing, phone polls, integrations, and the MCP server, command line and API.
- **The agent costs money to run.** On Slatebox Cloud, everyone gets a few free agent requests a day; past them, agent features come with Slatebox Pro, or use your own model key and spend no Slatebox credits; on a self-hosted Slatebox, the administrator's keys or your own turn them on. Guests get them too ([how many](docs/free-agent-allowance.md)).

On Cloud, agent requests and calls you start can also be paid from a prepaid balance. Slatebox Pro and balances exist only on Slatebox Cloud. The details are on the [plans page](https://slatebox.com/plans/). Integrations (outside agents and Google, connected once and invited onto any slate) are free for every account.

### Self-host in one command

```sh
npx slatebox install
```

- **It checks the machine first.** As soon as you pick where Slatebox runs, it checks what that needs (Docker running, the processor, disk space; SSH and Docker on a server; kubectl on a cluster) and names anything missing before it asks anything else.
- **One container, plain Docker.** The app, the live collaboration relay and MongoDB in one image, run with plain `docker run`; Docker Compose isn't needed. Keycloak for single sign-on is included and stays off until you turn it on.
- **Your address, your choice.** A free `https://<name>.slatebox.team` address (no DNS, ports or certificates), your own domain with automatic HTTPS, or this computer only. It can also install on a Linux server over SSH or on Kubernetes.
- **A plan before anything changes.** The installer shows everything it will write, run and create, and waits for your yes. `npx slatebox --dry-run` prints the plan and changes nothing. When it's done, it prints a one-time link to create the first admin.
- **Easy to look after.** Daily backups are on by default. Use `npx slatebox status`, `npx slatebox backup`, `npx slatebox upgrade` (backs up first, rolls back on failure) and `npx slatebox uninstall` (keeps your data unless you say otherwise). Bring any agent model you like, or none.

<p align="center">
  <img src=".github/assets/readme/installer-plan.png" width="640" alt="A terminal showing the full output of npx slatebox plan --local --name acme --port 7171 --ai none --yes: the computer check, the address, the pinned image digest, the files and commands it would run, and 'Nothing was changed. To apply: npx slatebox install'">
  <br><sub>Real output of <code>npx slatebox plan</code>: it shows everything it would do and changes nothing.</sub>
</p>

You need Docker (Docker Desktop, OrbStack, Colima, Docker Engine, or Podman with Docker compatibility), plus Node.js 22.13 or newer for `npx`. Would you rather use Docker directly, or want the hardware notes? See the [self-hosting guide](self-host/README.md), the [installer's README](packages/slatebox/README.md) and the [operator docs](https://docs.slatebox.com/installation/install-with-docker/).

### Develop locally

The app is a [Meteor](https://www.meteor.com) 3 and React application in [`web/app`](web/app). It uses the SlateboxJS engine from a sibling checkout named `slateboxjs-v2` (the folder name is historical: `web/app/package.json` links that path; the repository is [Slatebox/slateboxjs](https://github.com/Slatebox/slateboxjs)). The setup steps are in [web/README.md](web/README.md) and [CONTRIBUTING.md](CONTRIBUTING.md#development-setup).

## What you can do

<table>
  <tr>
    <td colspan="2">
      <strong>Mind maps, flowcharts and diagrams.</strong> Type steps with arrows and they're drawn as connected notes, no AI needed. Or describe what you want and Slatebox's agent drafts it as a preview you keep or discard.<br><br>
      <img src=".github/assets/readme/mind-map.png" width="860" alt="A mind map titled 'Launch day: version 2 goes live' with branches for the countdown, the signals, who owns what and what could break.">
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>Mermaid in, Mermaid out.</strong> Paste a Mermaid flowchart, mind map or Gantt chart and get an editable slate. You can export any slate back as Mermaid.<br><br>
      <img src=".github/assets/readme/mermaid.png" width="420" alt="The Mermaid Import dialog with a flowchart, next to the slate it made: 'From request to release', with labeled lines.">
    </td>
    <td width="50%" valign="top">
      <strong>Presentations from any slate.</strong> Press Present and Slatebox plans the presentation: title cards, spotlights, reveals and camera moves across the canvas, in one of eight styles.<br><br>
      <img src=".github/assets/readme/presentation.png" width="420" alt="Step 1 of 7 of a presentation in the Neon style, showing the launch-day mind map with the caption 'Everything we watch today is on one slate.'">
    </td>
  </tr>
  <tr>
    <td colspan="2">
      <strong>Smart boards and Gantt plans.</strong> Launch plans, pipelines, budgets, hiring plans and retros, all made of notes. A move that breaks a board's rules is refused in words, for people and agents alike. To change a rule, just say so.<br><br>
      <img src=".github/assets/readme/smart-board.png" width="860" alt="A Friday launch plan with Product and Engineering lanes, Design, Copy, Build and QA tasks, a launch marker, and the starters 'Change this board' and 'Move Copy to Engineering'.">
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>People and agents, live.</strong> Share a link and people join with named cursors. Claude, ChatGPT, Cursor, a coding agent or your own script connects over MCP, the command line or the API and shows up as a named cursor too. An agent's edits are checked as if you had made them, and the agent is told to ask you before it removes anything.
    </td>
    <td width="50%" valign="top">
      <img src=".github/assets/readme/invite-agent.png" width="420" alt="The 'Invite an agent' dialog with an MCP address marked 'Reached · connected' and a gallery of Linear, Exa, GitHub, Hugging Face, DeepWiki and Context7.">
      <br><sub>Inviting an outside MCP server (Sentry, Linear, Exa, GitHub and others) onto a slate. This is a staged demo from the homepage replay. This feature lives in <a href="enterprise/README.md"><code>enterprise/</code></a> (see <a href="#license">License</a>).</sub>
    </td>
  </tr>
</table>

You can also build smart components by chatting with Slatebox, or branch someone else's from the shared Library. Every submission is reviewed before it reaches the public library.

**Bring the diagrams you have.** Import draw.io, Visio (.vsdx), Lucidchart (its Visio or CSV export), Excalidraw, tldraw, Mermaid, PlantUML, Graphviz, XMind and FreeMind files as notes and lines you can edit, and export any slate as Mermaid.

**Diagrams that keep up.** [Recipes](https://slatebox.com/recipes/) keep a slate current from GitHub, Slack and Linear, and a diagram can be signed off as a reviewed version.

## How it's built

- **Canvas:** [SlateboxJS](https://github.com/Slatebox/slateboxjs), our own SVG engine on [SVG.js](https://svgjs.dev), MIT licensed.
- **Live editing:** [Yjs](https://yjs.dev) documents synced through a WebSocket relay ([Slatebox/y-websocket](https://github.com/Slatebox/y-websocket)) that checks a room-bound, expiring token on every connection.
- **App:** [Meteor](https://www.meteor.com) 3.6 and React 19 on MongoDB, in [`web/app`](web/app).
- **Agents:** one action contract generates the typed client behind the MCP server, the command line and the HTTP API, so all three can do the same things ([more](packages/slatebox-mcp/README.md)).
- **Smart components:** a board's rules (a column that holds 3, a plan that refuses a slip past launch) are data, checked the same way for a person's drag and an agent's edit.

**Good to know.** Complex editing (lines, freehand, frames, presentation editing) wants a desktop; phones can create slates and make simple edits. This repository starts from a fresh public snapshot, so its history is short; the engine repository has the long history. The self-host image bundles MongoDB Community Server, which is SSPL-licensed, so the image as a whole isn't MIT ([details](self-host/licenses/NOTICE.md)).

## The Slatebox family

| Repository | What it is |
| --- | --- |
| [Slatebox/slatebox](https://github.com/Slatebox/slatebox) | This repository: the app, the one-container image, the installer and the MCP server |
| [Slatebox/slateboxjs](https://github.com/Slatebox/slateboxjs) | **SlateboxJS**, the MIT canvas engine behind Slatebox (`npm install slateboxjs`). To build it into your own app, see the [SlateboxJS docs](https://docs.slatebox.com/developers/javascriptlibrary/). |
| [`packages/slatebox-mcp`](packages/slatebox-mcp) | **slatebox-mcp**, the MCP server and CLI for agents, on npm as [`slatebox-mcp`](https://www.npmjs.com/package/slatebox-mcp) and in the MCP Registry |
| [Slatebox/slatebox-plugin](https://github.com/Slatebox/slatebox-plugin) | The Slatebox plugin for Claude, ChatGPT and Codex |

## Compare

- [Whiteboard MCP servers compared](https://slatebox.com/compare/whiteboard-mcp-server/)
- [MCP servers for diagrams compared](https://slatebox.com/compare/mcp-server-for-diagrams/)
- [An open-source whiteboard alternative](https://slatebox.com/compare/open-source-miro-alternative/)
- [A whiteboard for Claude](https://slatebox.com/how-to/whiteboard-for-claude/)
- [Presentation MCP servers compared](https://slatebox.com/compare/presentation-mcp-servers/)
- [Claude Whiteboards alternatives compared](https://slatebox.com/compare/claude-whiteboards-alternative/)

## What's in this repository

| Path | What it is |
| --- | --- |
| [`web/app`](web/app) | The Slatebox app behind Slatebox Cloud and every self-hosted install |
| [`self-host`](self-host) | The one-container image `ghcr.io/slatebox/slatebox` and its guide |
| [`packages/slatebox`](packages/slatebox) | `npx slatebox`: the installer and the `slatebox` command |
| [`packages/slatebox-mcp`](packages/slatebox-mcp) | The MCP server and CLI for agents (`slatebox-mcp`) |
| [`packages/create-slatebox`](packages/create-slatebox) | `npm create slatebox`: a thin wrapper around `npx slatebox install` |
| [`enterprise`](enterprise) | Outside agents, integrations, recipes, Slatebox Live and Slatebox Cloud's team addresses (not MIT, see [License](#license)) |
| [`docs`](docs) | Technical notes that live with the code ([docs.slatebox.com](https://docs.slatebox.com) is the published site) |
| [`scripts`](scripts) | Tests, checks and the release script |

## Releases and versioning

This repository ships three artifacts. Each one has its own version, tags and changelog, and all of them follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html):

| Artifact | Published as | Tag | Changelog |
| --- | --- | --- | --- |
| The app and the self-host image | `ghcr.io/slatebox/slatebox:X.Y.Z` | `vX.Y.Z` | [CHANGELOG.md](CHANGELOG.md) |
| The installer and CLI | npm [`slatebox`](https://www.npmjs.com/package/slatebox) | `slatebox@X.Y.Z` | [packages/slatebox/CHANGELOG.md](packages/slatebox/CHANGELOG.md) |
| The MCP server | npm [`slatebox-mcp`](https://www.npmjs.com/package/slatebox-mcp) and the MCP Registry | `slatebox-mcp@X.Y.Z` | [packages/slatebox-mcp/CHANGELOG.md](packages/slatebox-mcp/CHANGELOG.md) |

Changelogs are generated from [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/), and each tag becomes a [GitHub Release](https://github.com/Slatebox/slatebox/releases) with its changelog section as the notes. The details are in [docs/releasing.md](docs/releasing.md).

A self-hosted Slatebox updates from those releases only: each image is built and signed by GitHub from its tag, and the server's admin chooses when it applies them in Admin › Updates ([how updates work](docs/releasing.md#self-host-updates)). `npx slatebox upgrade` does the same by hand, with a backup and a rollback.

The SlateboxJS engine is versioned separately: npm [`slateboxjs`](https://www.npmjs.com/package/slateboxjs), tags `vX.Y.Z` in [Slatebox/slateboxjs](https://github.com/Slatebox/slateboxjs).

## Community

- **Like it?** A [star on GitHub](https://github.com/Slatebox/slatebox) helps other people find Slatebox.
- **Questions and ideas:** [support.slatebox.com](https://support.slatebox.com), which runs on [GitHub Discussions](https://github.com/Slatebox/slatebox/discussions). [SUPPORT.md](SUPPORT.md) lists where to go for what.
- **Bugs:** [open an issue](https://github.com/Slatebox/slatebox/issues/new/choose).
- **Security problems:** please don't post them in public. [Report them privately](https://github.com/Slatebox/slatebox/security/advisories/new), as described in [SECURITY.md](SECURITY.md).
- **Contributing:** start with [CONTRIBUTING.md](CONTRIBUTING.md), then pick a [good first issue](https://github.com/Slatebox/slatebox/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22) or one marked [help wanted](https://github.com/Slatebox/slatebox/issues?q=is%3Aissue+is%3Aopen+label%3A%22help+wanted%22). Please follow our [Code of Conduct](CODE_OF_CONDUCT.md). [GOVERNANCE.md](GOVERNANCE.md) explains who decides what and how changes land.

## License

Slatebox is [MIT licensed](LICENSE), and so is the [SlateboxJS](https://github.com/Slatebox/slateboxjs) engine. The one exception is the [`enterprise/`](enterprise/README.md) directory. It holds the connections to outside agents (inviting an outside MCP server onto a slate, and connectors) and the Slatebox Cloud team-address service behind `<name>.slatebox.team`. Everything in `enterprise/` is under the source-available [Slatebox Enterprise License](enterprise/LICENSE): you may read, change and test it, and run it free of charge as part of any Slatebox install, on Slatebox Cloud or on your own servers. Integrations are free everywhere. Third-party components keep their own licenses. See [LICENSING.md](LICENSING.md).

Slatebox's own MCP server, command line and API, and single sign-on with the bundled Keycloak, are MIT and work on every install.

---

<p align="center">
  Free and collaborative since 2009. Open source since 2012.<br>
  Built by Slatebox LLC and Slatebox contributors.
</p>
