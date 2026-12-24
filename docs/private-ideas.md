# Private ideas

In a retro or a brainstorm, everyone writes their ideas alone, nobody sees anyone else's until the
reveal, and then they all land on the slate at once, without names unless the round says otherwise.
The Slatebox agent can then group them into themes. Private ideas are free for everyone, on Slatebox
Cloud and on every self-hosted install. Only **Group ideas** spends agent requests (your allowance
first, then your credits), like every Slatebox agent task.

## On the canvas

- **Slate menu › Run a session › Private ideas** (for people who can edit the slate, once someone else is
  on it) opens the setup at the top of the canvas: an optional **Question** ("What went well?") and **Reveal without names** (on by default).
  **Start round** starts it.
- While a round is open, everyone who can edit or comment sees the bar: the question, **Your idea** and
  **Add**, your own ideas with **Take back**, and how many ideas from how many people are in. Up to 20
  ideas each. Nobody sees anyone else's words.
- People who can edit also get **Reveal ideas** and **Clear round** (an open round asks first: "This
  removes everyone's private ideas.").
- **Reveal ideas** puts every idea on the slate as a sticky note, in a grid beside the slate's notes, all
  at once, on every screen. Without names they come in a shuffled order; with names each note ends with
  its author's name. Revealed notes are ordinary notes: move, edit, vote on them (**Vote and timer**).
- After the reveal, **Group ideas** asks the Slatebox agent to sort the notes into themes, with a heading
  note per theme. It runs as an agent task (Agent tasks, in the corner), and the grouping arrives as a
  draft: suggestions on the slate (ghost notes and moves) that people keep or discard, all at once from
  the Slatebox agent's chip or one by one. Nothing changes on the slate until someone keeps it;
  Discard leaves it as it was. One grouping per round.

## Private means private

- **Kept on the server, not on the slate.** An idea is stored in the round (`slateIdeas`, one document
  per slate), never in the slate or its live document. The live document is what the collaboration
  relay passes between screens; the ideas are not in it, so no screen, agent, embed or export gets an
  idea before the reveal. Each screen reads its own view from the server (`ideas.forSlate`,
  `ideas.get`): its own ideas and the counts.
- **One save at the reveal.** The reveal is one save of all the notes, by the person (or agent) who
  revealed it, drawn on every open canvas.
- **Anonymous means no author kept.** After the reveal the round keeps the note ids and the counts only;
  who wrote what is dropped. The activity log keeps when a round started (`ideas.started`), was revealed
  (`ideas.revealed`, with the count) and cleared (`ideas.cleared`); an idea leaves no entry.
- **Guests.** Anyone who opens an edit link without signing in is a new guest, with ideas of their own.

## Agents, the API and the CLI

| Action | REST | MCP tool | Who |
|---|---|---|---|
| `ideas.get` | `GET /api/v1/slates/{shareId}/ideas` | `get_private_round` | anyone who can open the slate |
| `ideas.start` | `POST /api/v1/slates/{shareId}/ideas/start` | `start_private_round` | can edit |
| `ideas.add` | `POST /api/v1/slates/{shareId}/ideas` | `add_private_idea` | can edit or comment |
| `ideas.reveal` | `POST /api/v1/slates/{shareId}/ideas/reveal` | `reveal_private_round` | can edit |
| `ideas.clear` | `DELETE /api/v1/slates/{shareId}/ideas` | `clear_private_round` | can edit |
| `ideas.cluster` | `POST /api/v1/slates/{shareId}/ideas/cluster` | `cluster_ideas` | can edit |

- Writes need a token with `slates:write`; reads `slates:read`. Every write takes an `Idempotency-Key`.
- An agent adds ideas as its person, from the same 20. Its person's view is its view: it never reads
  anyone else's ideas before the reveal.
- `clear_private_round`, and `start_private_round` with `replace: true`, drop ideas, so an agent's call
  is held until it is confirmed (`confirmation_required`). The reveal runs at once: it is the
  facilitator's step, and the words are people's, so it saves directly rather than as a suggestion.
- Refusal codes: `idea_role_required`, `edit_role_required` (403); `no_round`, `round_in_progress`,
  `round_closed`, `reveal_in_progress`, `too_many_ideas`, `round_full`, `not_revealed`, `no_ideas`,
  `cluster_in_progress` (409); `not_found` (404) for an idea that is not yours; `rate_limited` (429,
  `retryAfter`) past 30 adds a minute.
- `ideas.cluster` names the notes by their id prefix (`idea-<round>-`) and count only; the Slatebox agent
  reads their words from the slate. Its grouping is filed as the Slatebox agent's suggestions on the
  slate, kept or discarded by people there (or `decide_suggestions`, `suggestions.decide`); a server
  without suggestions answers 503 `suggestions_unavailable` rather than saving the grouping directly.
- In a script: `await slatebox.ideas.add({ shareId, text: "Shorter standups" })`.

## How it is built

- Rules: `web/app/imports/api/common/private-ideas.mjs` (the bar, the server and every agent ask it).
- Store: `server/ideas/core.mjs` (read, check, write on `rev`; the reveal is claimed, saved through the
  slate save path, then recorded, or released when the save fails). Meteor side and publication:
  `server/ideas/meteor.js`, kept cheap by `server/ideas/feed.mjs`.
- Actions: `server/actions/ideas.mjs` (toolset `facilitation`, tool-only in the exec description).
- Bar: `web/app/imports/ui/components/ideas/`, at the top of the canvas with the voting bar.
- Tests: `npm run test:voting` (`scripts/private-ideas.test.mjs`, `scripts/private-ideas-ui.test.mjs`)
  and the MCP integration walk.

Not in this slice: a timer started with the round (use **Vote and timer**), drafting ideas with an
agent, and showing who has not added an idea yet.
