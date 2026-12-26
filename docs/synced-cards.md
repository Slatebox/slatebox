# Synced work cards (Linear)

A card on any board (a team board, a kanban, a retro's action column) can be a live Linear issue.
Move the card and the issue moves in Linear, through the Linear connection of the person who
linked it, whoever moves it. Change the issue in Linear and the card follows: its status moves it
to the matching column, and a new title renames it. Free everywhere, like every integration. Each
person needs their own Linear connection (Integrations › Linear › Connect).

Code: `enterprise/server/synced-cards/` (rules in `core.mjs`, service in `service.mjs`), the
Linear webhook in `enterprise/server/recipes/vendors/linear/`, the dialog in
`enterprise/client/SyncedCardsDialog.jsx`. Tests: `scripts/synced-cards.test.mjs` (`npm run test:recipes-linear`).

## In the app

Slate menu › **Connect** › **Linear cards** (on a slate with a board, for people who can edit it):

- **Add a Linear issue**: `ENG-212` or its link. A card appears in the column of the issue's status.
- **Make a Linear issue from a card**: the card's words become the issue's title.
- **Unbind**: the card stays and the issue is untouched.
- **Sync now**: both ways at once. You rarely need it: syncing happens by itself.

## Columns and statuses

Each column maps to one of the issue team's workflow statuses:

1. a status with the column's name ("Done" ↔ Done), or one name inside the other ("Review" ↔ In Review);
2. else the first status of the kind the column's name says ("Doing" → started, "Ideas" → backlog,
   "Won't do" → canceled);
3. else none. Name a column's status yourself: `sync_cards` with `statuses: { "Doing": "In Review" }`.

A bound card may go only to columns that have a status. The board's own rules refuse any other drag
("This card can't go in Parking lot"). If a person moves it there anyway, the next sync moves it
back to its issue's column.

Linear's moves land past the board's other rules (a full Doing column, one column at a time). The
card shows the engine's "moved anyway" mark with the rule it broke, because Linear is where the work
is tracked.

## When both sides changed

If the card and the issue both moved since the last sync, the later change wins (last writer wins):

- the card's move time comes from the board's move log;
- the issue's time is its `updatedAt` in Linear;
- a card move with no recorded time counts as just now.

Each conflict adds a `cards.conflict` entry to the activity log saying which side won. It never
records card words or issue titles, only the issue id.

## How it stays in step

| Direction | Trigger | Grant used |
|---|---|---|
| Linear → card | Linear's signed webhook (`POST /integrations/linear/events`, HMAC-SHA256 over the raw body, a timestamp within a minute, each delivery once), about 4 s debounce per slate | the Linear grant of the person who bound the card |
| card → Linear | any save of a slate with bound cards (people's drags), about 4 s debounce per slate | the same grant |
| both | `sync_cards`, or Sync now | the same grant |

The sync's own saves are made by "Linear sync · runs for Ana" (the person who bound the card). They never trigger another sync.

## Agents (MCP, API, CLI, exec)

| Tool | Action | REST |
|---|---|---|
| `bind_card` | `cards.bind` | `POST /api/v1/slates/{shareId}/cards/bind` |
| `sync_cards` | `cards.sync` | `POST /api/v1/slates/{shareId}/cards/sync` |

Both are writes with an optional `Idempotency-Key`, and both need `slates:write`.

- `bind_card { shareId, issue: "ENG-212", card? }` binds an issue to a card, or to a new card.
- `bind_card { shareId, card, create: true, title?, team? }` makes a new issue from a card. When a person
  does this, the issue is made at once. When an agent does it, the card waits as a draft
  ("Draft: …") until a person makes it the same way. The agent proposes; the person decides.
  `title` is the card's words as the person saw them. If the card says something else by then,
  nothing is made (`card_changed`, with the words it has now).
- `bind_card { shareId, card, unbind: true }` ends a binding.
- `sync_cards { shareId, dryRun: true }` lists every bound card and what a sync would do (`push`,
  `pull`, `refused`, `held`, `unchanged`, `draft`, `gone`, `missing`, `needs_sign_in`).

## Limits

- Linear only, for now; GitHub Issues comes next. Jira needs an Atlassian app registration first.
- Up to 24 cards per board (the board's own limit) and up to 96 bound cards per slate.
- Only the status and the title sync. Assignee, estimate and labels do not.
- Moves on a slate's second and later boards have no move log, so in a conflict they count as just now.
- Linear → card in real time uses the Linear OAuth app's webhook, the same one recipes use, so the
  server-wide `settings.recipes.off` switch stops it. Card saves and Sync now still sync both ways.
