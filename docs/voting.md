# Dot voting and the shared timer

A team picks what matters on a slate: everyone gets a few dots, puts them on the notes they like
most, and sees the result together. A shared countdown keeps the session moving. Both are free for
everyone, on Slatebox Cloud and on every self-hosted install. Only **Summarize votes** spends agent
requests (your allowance first, then your credits), like every Slatebox agent task.

## On the canvas

- **Slate menu › Vote and timer** (for people who can edit the slate, guests let in to edit included)
  opens the setup at the top of the canvas: **Dots each** (1 to 10 here, up to 20 through the API),
  **On one note** (how many of your dots one note takes) and **Timer** (none, or 1 to 15 minutes here;
  10 seconds to 2 hours through the API). **Start vote** starts both; **Timer only** starts the timer.
- While a vote or a timer is on, everyone on the slate sees the bar at the top of the canvas:
  - the rules (`Each person has 3 dots, at most 1 on one note.`), your dots left and how many people
    have voted;
  - select one note, then **Add a dot** or **Take one back**. When a dot is refused, the bar says the
    rule's own sentence (`You have used all 3 dots. Take one back to move it.`);
  - the timer, the same second on every screen. It says **Time is up** at zero. It does not close the
    vote: whoever runs the session reveals when they are ready.
- People who can edit also get **Pause**, **Resume**, **Reset timer**, **Reveal results**, **End vote**
  (removes the vote and its dots; the timer stays) and **New vote** (replaces the vote and its dots).
- After **Reveal results** voting is closed and everyone sees the top notes with their dots.
  **Summarize votes** asks the Slatebox agent to add one decision note beside the top note: the
  winners in order with their dots, and the next step. It runs as an agent task (Agent tasks, in the
  corner), with the Slatebox agent's pointer, and replies in the top note's comments.

## The rules

One set of rules (`web/app/imports/api/common/voting.mjs`) for the bar, the server and every agent.
As on a board's rulebook, a refusal and the bar's caption are sentences made from the rule, never
stored text.

- **One budget per person.** An agent votes as its person: its dots come out of the same budget, so
  a person with several agents still has one budget.
- **Who may do what.** Anyone who can edit or comment on the slate votes. People who can edit (and
  their agents) start, reveal, clear and summarize a vote and set the timer. Anyone who can open the
  slate sees the bar and the results. Guests vote when they are let in to edit; summarizing asks an
  agent, which guests do not.
- **Hidden until the reveal.** While a vote is open, each screen gets only its own dots and the
  turnout (how many people voted, how many dots are down). The server makes each viewer's view
  (`votes.forSlate`, `votes.get`); nobody's dots reach another screen.
- **Anonymous after it.** Results are dots per note. A ballot keeps note ids only, never a name, and
  the activity log keeps when a vote started (`vote.started`, with the dots each), was revealed
  (`vote.revealed`, with the dots in all) and cleared (`vote.cleared`). A dot itself leaves no log
  entry, an agent's either.
- **Notes on the slate.** Dots go on notes that are on the slate. A note deleted after it got dots is
  left out of the results.

## Agents, the API and the CLI

The same actions on every surface (the action registry; REST, MCP and `slatebox exec`):

| Action | REST | MCP tool | Who |
|---|---|---|---|
| `votes.get` | `GET /api/v1/slates/{shareId}/votes` | `get_votes` | anyone who can open the slate |
| `votes.start` | `POST /api/v1/slates/{shareId}/votes/start` | `start_vote` | can edit |
| `votes.cast` | `POST /api/v1/slates/{shareId}/votes` | `cast_vote` | can edit or comment |
| `votes.reveal` | `POST /api/v1/slates/{shareId}/votes/reveal` | `reveal_votes` | can edit |
| `votes.clear` | `DELETE /api/v1/slates/{shareId}/votes` | `clear_votes` | can edit |
| `timer.set` | `POST /api/v1/slates/{shareId}/timer` | `set_timer` | can edit |
| `votes.summarize` | `POST /api/v1/slates/{shareId}/votes/summarize` | `summarize_votes` | can edit |

- Writes need a token with `slates:write`; reads `slates:read`. Every write takes an
  `Idempotency-Key`: a retried dot is one dot, a retried summary one task.
- `clear_votes` removes the dots, so an agent's call waits for the person to agree
  (`confirmation_required`). The other calls run at once.
- A refusal has a code an agent can act on: `vote_role_required`, `edit_role_required` (403);
  `no_vote`, `vote_closed`, `no_dots_left`, `note_full`, `no_dot_here`, `not_revealed`, `no_dots`,
  `timer_state` (409); `not_found` (404) for a note that is not on the slate.
- `votes.summarize` names the notes by id and dots only; the Slatebox agent reads their words from the
  slate. It answers the task id (`agentTasks.list` follows it).
- In a script: `await slatebox.votes.cast({ shareId, noteId })`. The methods are in `describe`
  (`slatebox describe votes`); they are typed MCP tools and not lines of the exec tool's description.

Example (one dot, then the view):

```
curl -X POST https://app.slatebox.com/api/v1/slates/$SHARE/votes \
  -H "Authorization: Bearer $SLATEBOX_API_TOKEN" -H "Idempotency-Key: dot-1" \
  -H "Content-Type: application/json" -d '{"noteId":"n1"}'
```

## How it is built

- `server/voting/core.mjs` keeps one document per slate (`slateVotes`, its `_id` the slate's): the
  vote (settings and ballots) and the timer. Each change is read, checked by the rules and written
  only if nothing changed since the read (`rev`), so two dots at once never pass a budget.
- Votes live on the server, not in the slate's live document (Yjs): that document reaches every
  screen, and dots stay hidden until the reveal. Nothing about a vote is drawn into the slate, so
  both engine shapes and the collaboration room are untouched (no new engine calls).
- `server/voting/meteor.js`: the store, the `votes.forSlate` publication (one row per viewer, with
  the server's time so a countdown agrees everywhere) and removal with the slate.
- `server/actions/votes.mjs`: the seven actions (toolset `facilitation`, tool-only in the exec
  description).
- `web/app/imports/ui/components/voting/`: the bar (`VotingBar.jsx` wiring, `VotingBarView.jsx`,
  and `votingBar.mjs`, what it shows, from the same rules).
- Tests: `npm run test:voting` (rules, concurrency, each action's refusals for people and agents, the
  summary task, the timer, every surface and the exec gate; the bar's model and wiring), and the MCP
  integration walk (`npm run test:mcp`).

Not in this slice: reactions and stamps, "bring everyone here", private mode and polls with a QR
join. Dots are not drawn on notes yet: the bar lists them.
