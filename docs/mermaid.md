# Mermaid in and out

[< Back to Documentation Home](./README.md)

Slatebox reads Mermaid into notes, lines and boards you can edit, and writes any slate back out
as Mermaid. The same code runs in the Mermaid dialog on every slate, the API, MCP, the CLI and
exec. It is plain text work: no Mermaid renderer is loaded anywhere. The code is
`web/app/imports/api/common/mermaid/` (readers, layout, export) and
`web/app/server/actions/slate-mermaid-import.mjs` / `slate-mermaid-export.mjs` (the actions).

## Where to use it

- **On a slate:** the Mermaid dialog has an Export tab and an Import tab ("Add to this slate" or
  "Open as a new slate").
- **API:** `POST /api/v1/slates/mermaid` (`slates.importMermaid`) and
  `GET /api/v1/slates/{shareId}/mermaid` (`slates.exportMermaid`).
- **MCP:** `import_mermaid` and `export_mermaid`. Their descriptions list the kinds below, so
  agents know what to send.
- **CLI and exec:** `slatebox.slates.importMermaid({ mermaid, shareId? })` and
  `slatebox.slates.exportMermaid({ shareId, format })`.
- **Files:** a `.mmd` file or Markdown with a ` ```mermaid ` block also goes through
  `slates.importDiagram` (the diagram import).

An agent's import onto a slate lands as its edits there do: a suggestion people keep or discard (`202`, `outcome: "suggested"`),
unless a person lets it edit, and `423 agents_paused` while they have the slate's agents paused. An update in place (`sync: true`)
on a slate its own person owns is saved, so a repository's diagram stays up to date.

Importing needs edit access to the slate, or an account for a new slate. Exporting needs read
access. A public slate's Mermaid is also served as plain text at `/slates/<shareId>.mmd`.

## What it reads

| Mermaid | Drawn as |
| --- | --- |
| `flowchart` / `graph` | Notes and lines in the diagram's direction. Subgraphs become frames. |
| `mindmap` | A mind map. |
| `gantt` | One note per task. Sections become frames, and `after` becomes lines. |
| `classDiagram` | One note per class: its name first, then its members as rows (`<<interface>>` on top when it has one). Namespaces become frames. Relations become lines (see below). `note for X` becomes a sticky note joined to X by a dotted line. |
| `stateDiagram` / `stateDiagram-v2` | States become rounded notes, with their descriptions as extra lines. `[*]` becomes a small dark circle (the end has a gray ring). `<<choice>>` becomes an empty diamond, and `<<fork>>` and `<<join>>` become thin dark bars. Composite states become frames. Notes become sticky notes. |
| `erDiagram` | One note per entity: its name, then each field as a row (`type name PK, FK "comment"`). Relationships become lines with their cardinality in words. |
| `C4Context`, `C4Container`, `C4Component`, `C4Dynamic`, `C4Deployment` | Parts drawn in Living architecture's shapes and colors: a person, a service, a database (cylinder), a queue, a component. `_Ext` parts are gray and dashed. Boundaries and deployment nodes become frames. `Rel`, `BiRel` and `Rel_Back` become lines with their label and `[technology]`. |
| `architecture-beta` | Services in Living architecture's shapes, picked from the icon: database, disk (storage), server, internet, cloud, and common names such as lambda, queue, redis and s3. Groups become frames, and junctions become small dots. |
| `kanban` | A **team board**: each column a lane, each item a card. Assigned, priority and ticket are added after the card's words when they fit. The board starts with no rules; add them by chat. |
| `quadrantChart` | An **impact × effort board**: each point a card, with x and y as its two scores from 0 to 10, on the same side of the middle as in the chart. The axis names become the field names. The board's own squares are Do now, Plan it, Later and Skip. A warning names how the chart's quadrant names map to them. The board starts with no rules; add them by chat. |

Sequence diagrams, pie charts, user journeys and other kinds are refused with
`422 mermaid_unsupported`, and nothing is added.

### Line words

A slate's line has one label and an arrow or none at each end. What else Mermaid says about a
line is written into the label as words, so it shows on the slate and comes back on export:

- **Class relations.** The line points at the marked end, and its kind is the first word:
  `A <|-- B` becomes B → A "extends", `<|..` becomes "implements", `*--` becomes
  "part of", `o--` becomes "belongs to", and `()--` becomes "provides". `-->`, `..>`, `--`
  and `..` keep their arrows and dots with no word. A label follows after a colon:
  "extends: swims".
- **Cardinality.** Cardinality goes at the end in brackets, from the line's start to its end:
  `[1 → many]` for a class, and `[exactly one → zero or more]` for ER (also "zero or one" and
  "one or more").

### Limits and warnings

- One import holds up to 1,000 notes (frames count), 5,000 lines and frames 50 deep. Past that,
  it is refused with `422 mermaid_too_large`.
- A team board holds 2 to 5 columns and 24 cards, and an impact × effort board holds 40.
  A bigger kanban or quadrant chart is drawn as frames of notes (a column or a square each),
  and a warning says so. A slate holds up to 8 boards. A ninth is refused with
  `409 component_opens_new_slate`.
- A board label is cut at 80 characters, with a warning.
- Anything that can't be kept is named in `warnings`. Nothing is dropped without one.
- A line from a part to itself is left out (a slate's line joins two notes), with a warning.
- A C4 or architecture name used twice (two boundaries, a group and a service, a part and the
  boundary it sits in) is refused with `400 mermaid_invalid` naming the line, since one of them
  would be lost. A class namespace written twice is one namespace.
- Links are kept on their note: `click X href "…"` and `link X "…"` in a class diagram, and
  `$link="…"` on a C4 part (web addresses only; any other link is left out with a warning).
- A kanban or quadrant chart sent as a file (`slates.importDiagram`) is drawn as frames of
  notes. Paste it into Draw Mermaid (`slates.importMermaid`) to get a board.

## What it writes

`slates.exportMermaid` takes `format`:

- `auto` (default): a mind map that is one tree as `mindmap`, anything else as `flowchart`.
- `flowchart`, `mindmap`, or `gantt` (from a launch plan).
- `class`, `state`, `er`: any slate with notes, read the way the import draws these kinds:
  - **Class:** each note is a class (first line is the name, `<<x>>` on top is an
    annotation, other lines are members). Frames become namespaces. A sticky note on one
    dotted line becomes `note for`. The line words above become relation marks and
    cardinality.
  - **State:** frames become composite states. Small dark circles become `[*]`. An empty
    diamond becomes `<<choice>>`, and a thin empty bar becomes `<<fork>>` or `<<join>>`. A
    sticky note on one dotted line becomes `note left of` / `note right of`. Each transition is
    written inside the innermost composite state holding both ends.
  - **ER:** each note is an entity (first line is the name, other lines are fields). A row that
    isn't a field Mermaid reads (`type name`, each a letter or `_` then letters, digits, `-` or
    `_`) is written as a string field named from its words, the row itself kept as the
    comment, with a warning. Line words become crow's feet.
    A line with no cardinality is written as zero or more at both ends, with a warning.

Words Mermaid would read as syntax after a colon (`:`, `;`, `%`, quotes, braces, `<` and `>`)
are written as Mermaid's entity codes (`#58;` for a colon), which Mermaid shows as the
character and the import reads back, so any note's words export as Mermaid that Mermaid reads.

Import then export gives back the same structure: the same classes, members, states, entities,
fields, relations, words and cardinality. Ids may differ, and where notes sit on the slate never
changes the text. `scripts/mermaid-kinds.test.mjs` checks this round trip for each kind against
Mermaid's own parser.

## Agents

Agents get the same reading and writing as people, through the same actions: an agent token
with `slates:write` imports onto slates it may edit, and one with `slates:read` exports. A
token without edit access to the slate gets `403 forbidden` (or `404` when it can't see the
slate), and nothing is written.

A sync (`sync: true` with the exported text as `base`) reads a flowchart back onto its slate at once, with no
question: notes the diagram changed are updated, and notes it dropped are deleted with their lines.

A locked note is never changed or deleted. When the diagram changes or drops it, it stays as it was, and the answer
says so. Its lines are not locked:

- The diagram drops the locked note: its lines stay with it.
- The diagram keeps the locked note, and changes or drops one of its lines: that line is changed or removed. The answer
  counts it and does not mention the lock.
- The diagram drops the note at a line's other end: that note goes, and the line with it.
- The diagram adds a line that starts at a locked note: it is not drawn, and the answer says so. A new line that ends at
  a locked note is drawn.

`undo_my_edit` (`slates.undo`) from the same connection takes a sync back in one step, for three days. The deleted notes and
lines come back exactly as they were stored. What somebody changed since stays as they left it, and the answer
lists it. When the last sync has nothing left to take back, the answer says so and nothing changes; the next undo takes
back the edit before it.

## Mermaid files in your repository

Any recipe can keep its slates in a GitHub repository as Mermaid files (with a page GitHub draws for
each) through **Sync to GitHub**: its install wizard's step, its Settings, or "sync this recipe to
our repo" in Ask Slatebox. See [Sync to a GitHub repo](recipes.md#sync-to-a-github-repo) for the
files each kind of slate becomes, how it writes and what it never does.

For a repository's architecture, [Living architecture: code](recipes.md#the-built-in-recipes) has
Sync to GitHub on by default (it replaced **Keep Mermaid files in the repository in step**), and
Living architecture: infrastructure can add its views under `docs/architecture/infra/` to the same
pull request on `slatebox/architecture`, which you merge. Slates you map by hand in Diagrams as
code go both ways. (Until 2026-12-03 this was its own recipe, "Mermaid diagrams in your
repository"; the ones added then keep running.)
