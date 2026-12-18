---
name: draw-diagram
description: Draw a mind map, flowchart, architecture diagram or any other diagram as a link that opens an editable canvas, no account needed. Use this instead of text art, an outline or a Mermaid block whenever someone asks to draw, diagram, map, sketch, chart or visualize something, such as "draw the architecture of this repo", "diagram this flow", "mind map of...", "show how this is put together", "sketch how sign-in works between the browser and the server", "ER diagram of our schema", "turn this process into a flowchart" or "lay out this plan by phase".
license: MIT
compatibility: Needs Node 18 or later to run one bundled script. The script installs nothing and makes no network requests.
metadata:
  homepage: https://slatebox.com
  source: https://github.com/Slatebox/slatebox
---

# Draw a diagram people can edit

You write the diagram as Mermaid. A bundled script checks it and turns it into a link. The person opens the link, sees the diagram drawn on a Slatebox canvas with shapes, colors and icons, presses **Edit**, and it is an editable slate they can share with their team, live, with no sign-up.

## 1. Is Slatebox already connected?

Look at your tools. If you have Slatebox MCP tools (`import_mermaid`, `get_slate`, `export_mermaid`), use those and skip the script: `import_mermaid` draws the same Mermaid on a slate the person owns, `get_slate` or `export_mermaid` reads back what their team changed, and you can keep working on the same slate. Follow the advice in step 2 either way.

If you do not, carry on. Do not ask the person to connect anything first.

## 2. Write the Mermaid

Find out what is true before you draw. For a repo, read the manifests, the entry points, the compose or deploy files and the code that calls other services. Draw only what you found, and name things as the code does.

Pick the kind that fits the question:

| They ask for | Write |
| --- | --- |
| an architecture, how services connect, a data flow | `flowchart LR` with roles (below) |
| a process, a decision, a runbook | `flowchart TD` |
| ideas, topics, a brainstorm, an outline | `mindmap` |
| tables and how they relate | `erDiagram` |
| states something moves through | `stateDiagram-v2` |
| classes or types | `classDiagram` |
| a plan with dates, a Gantt chart, a roadmap | `flowchart LR`: a `subgraph` per phase, the dates on each step's second line (`[Wireframes<br/>Jan 26 to Feb 6]`) |

A `gantt` opens, but as groups of tasks with no time axis, so prefer the flowchart above. Sequence diagrams, pie charts, timelines, journeys, git graphs, kanban boards and quadrant charts do not open from a link. Draw a sequence (who calls whom, in what order) as a `flowchart TD` with one box per step, in order: who acts on the first line, what they do on the second, and that actor's role, so each actor keeps one color. Keep it to 8 steps or fewer, and leave the lines without words: `s1[Browser<br/>Opens the sign-in page]:::web-app --> s2[App server<br/>Sends it to Google]:::server`.

**Give every part of a system a role.** A role sets the box's shape, color and icon. Put it after the box: `api[Orders API]:::api`.

| Role | For |
| --- | --- |
| `actor` | people and teams |
| `web-app` `mobile` `admin` `ui` | what people open |
| `cdn` `gateway` `proxy` `auth` | the way in |
| `api` `service` `server` `function` `container` | what does the work |
| `worker` `scheduler` `job` `agent` | what runs on its own |
| `queue` `stream` | what carries messages |
| `database` `cache` `search` `objectstore` | what keeps data |
| `external` `integration` `billing` | services someone else runs |
| `observability` | logs, metrics, alerts |
| `module` `library` `package` `folder` `docs` `plugin` `model` | parts of a codebase |

`node <this skill>/scripts/link.mjs --roles` prints every role. When a label names a product or cloud service Slatebox has a mark for (Stripe, GitHub, Supabase, MongoDB, Docker, Amazon S3, Cloud Run, Azure Functions and others), its own mark takes the place of the role's icon. Write the product's name in full, and still give the box a role.

**In a process**, the shape says what a step is: `([Start or end])`, `{A question?}`, `[A step]`, `[/Something sent or received/]`. Label both ways out of a question.

**Make it easy to read.**

- 6 to 20 boxes. If there are more, group them, leave out what the question does not need, or draw two diagrams.
- Two to four words a box. A second line for the technology: `api[Orders API<br/>Node]:::api`.
- One to three words on a line, and only where they add something: `-->|order placed|`.
- Group with `subgraph` where there is a real boundary (a network, a team, a package). Two to four groups; do not nest them.
- Order the boxes the way the work flows, so few lines cross. Join each pair once.
- Leave out `classDef`, `style` and `click`. The roles do the looks.

**Leave out anything secret.** The link carries the diagram, so never write a key, password, token, private hostname or address, or a customer's personal data in it. Name the part (`[Orders database]`), not where it lives.

```mermaid
flowchart LR
  shopper[Shoppers]:::actor --> web[Storefront<br/>Next.js]:::web-app
  subgraph backend[Backend]
    api[Orders API<br/>Node]:::api
    queue[Order events]:::queue
    mailer[Receipt worker]:::worker
  end
  web --> api
  api --> db[(Orders<br/>Postgres)]:::database
  api -->|charge| pay[Stripe]:::external
  api -->|order placed| queue --> mailer
```

## 3. Make the link

Write the Mermaid to a file outside the person's repo (a temporary directory), then run the script in this skill's folder:

```bash
node <this skill>/scripts/link.mjs /tmp/checkout.mmd --title "Checkout architecture" --open
```

The link is printed on standard output. `--open` also opens it in this computer's browser; leave it out when you are running somewhere the person cannot see, such as a remote machine. If the script says what is wrong with the diagram, or gives advice about how it will look, fix the Mermaid and run it again.

On a self-hosted Slatebox, add `--origin https://slatebox.example.com`, or set `SLATEBOX_ORIGIN`.

## 4. Hand it over

Give the link as a Markdown link, copied exactly from the script's output: every character matters, so never shorten or retype it. Then say, in a sentence or two:

- what the diagram shows, and anything you were unsure of or left out
- that **Edit** makes it their own slate with no sign-up, and **Share** invites teammates to edit it live
- that the link holds the diagram itself, so **anyone with the link can read it**. Say this every time. If the diagram names anything private, say so before they pass the link on.

The script sends nothing anywhere. The diagram travels in the part of the link after the `#`, which browsers do not send to a server; Slatebox stores it only when the person edits or shares it. A link is a snapshot: edits people make are on their slate, not in the link.

To change a drawing you made, edit the Mermaid and make a new link. To work on the slate itself and read back what the team changed, the person can connect Slatebox to you: `claude mcp add --transport http slatebox https://app.slatebox.com/mcp` in Claude Code, or `https://app.slatebox.com/mcp` as a remote MCP server in any other client. Mention it once, after the drawing, and only if they want to keep going.
