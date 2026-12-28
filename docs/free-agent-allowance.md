# The free agent allowance (Slatebox Cloud)

On Slatebox Cloud everyone who has no Pro credits, guests included, gets a few agent requests a day for
free. Slatebox pays for them on its own models. Past them, people keep going with Slatebox Pro, a balance,
or their own key, as before. (Owner decision, 2026-11-30: "yes free agent allowance for everyone". Raised 2026-12-01: a guest 10
a day, 13 once saved, four guests' worth per network address.)

A self-hosted Slatebox has no meter, so none of this applies there: the agent runs on the administrator's
or the person's own AI with no limits.

## What is free

| Who | Agent requests a day (UTC) | Setting |
|---|---|---|
| A guest (no saved account yet) | 10 | `guestPerDay` |
| A member who saved their work but has not confirmed their email | 13 | `unconfirmedPerDay` |
| A member with a confirmed email | 15 | `memberPerDay` |

The count is one per person per day, whatever the account becomes during the day. A guest who used their 10
and saves their work gets 3 more at once, so the request they saved their work for runs. A member who
confirms their email gets the rest of their 15. The count starts again at midnight UTC.

An agent request is one ask of the agent on Slatebox's own models:

- the conversation on a slate and its drafts and edits (`welcome`, `generation`; routing a message takes
  no request on its own, but needs one left, and a message routed to an edit of the slate counts one),
- drawing on the canvas, the agent on a note and board drafts (`workshop`),
- the lane and map board conversations (`lane-chat`, `map-chat`),
- custom shapes, and drawings described in words (`shape`),
- a design the agent draws (`design`; one request however many it shows to choose from, and none when nothing was
  shown, up to five times a day),
- Auto-organize with the agent on a project (`project-organize`),
- Living architecture's agent describing a repository (`architecture`; one request a run that asks it,
  however many parts it describes; a run with nothing new to describe takes none, and with none left the
  architecture is drawn from the code's structure alone).

It never covers talking by voice, image search or image generation, presentations (they have their own free
plan), library review, outside agents, other recipes, or Slatebox Live (listening to calls and building a slate
from them, a paid plan's own feature). A request a person's own key serves never uses it. People with Pro
credits use their credits.

## Caps

Each is kept with one conditional database update, so requests at the same moment can't pass it.

| Cap | Default | Setting |
|---|---|---|
| All guests and unconfirmed members behind one network address, a day | 40 | `guestPerAddressPerDay` |
| All confirmed members behind one network address, a day | 75 | `memberPerAddressPerDay` |
| What all guests and unconfirmed members behind one network address may cost Slatebox a day | $2 | `guestMicrosPerAddressPerDay` (micro-dollars) |
| What one person's free agent requests may cost Slatebox a day (a backstop) | $0.60 | `personMicrosPerDay` (micro-dollars) |
| What all guests and unconfirmed members on Cloud may cost a day, inside the next cap | $7 | `guestCloudMicrosPerDay` (micro-dollars) |
| What all free agent requests on Cloud may cost a day | $20 | `cloudMicrosPerDay` (micro-dollars) |

- Making more guest accounts from one place gets no more: they share the address's count, and guest
  accounts are rate-limited per address when they are made. When no caller's address is known (only
  the cluster's own is seen, or the call comes with a token from an agent's servers), a guest or an unconfirmed member gets none.
- Each request sets aside its share while it runs: five times its usual cost, or the person's money left
  spread over their requests left, whichever is more, within the request's own ceiling. So a burst can't
  spend past a person's daily amount, and one running draft never blocks the next message. A request needs
  its whole share left under the address and Cloud caps, so many at once can pass a cap by at most one
  provider call each.
- Guests and unconfirmed members (accounts that cost nothing to make) have their own part of Cloud's day,
  so they can never use up the day for confirmed members.
- Requests over the API, exec and MCP count against the caller's network address too.
- The allowance counts inside the shared monthly budget: its AI pause stops it, and its smaller-drafts
  stage shrinks it in proportion. An administrator can stop one account's free use (`freeStopped`).
- A request that fails before anything was spent gives its use back.

## What people see

- Past the allowance, the refusal says what was free and the way on, for example:
  - a guest: "You've used today's 10 free agent requests. Save your work to get 3 more today, or come back
    tomorrow."
  - saved, not confirmed: "You've used today's 13 free agent requests. Confirm your email to get 2 more
    today. Past those, keep going with Slatebox Pro, $5 a month, or a balance, or your own key."
  - a member: "You've used today's 15 free agent requests. They come back tomorrow, or keep going now with
    Slatebox Pro, $5 a month, or a balance, or your own key."
  - "or your own key" shows only where own keys are on.
- "You've used today's N" is said only when the day's requests are used. Any other reason says itself,
  with no count, then the way on:
  - Cloud's day used up: "Free agent requests are paused for the rest of today (UTC)."
  - the new accounts' part of it used up: "Free agent requests for new accounts are paused for the rest of
    today (UTC)." (then "Confirm your email to use a member's", or for a guest that members still have
    theirs).
  - the shared budget paused: "Free agent requests are paused for now while Slatebox's shared budget
    recovers."
  - a network address used up: "Free agent requests from this network are used up for today. They come
    back tomorrow."
  - one request that needs more than a whole day's free use (an infographic is priced whole before it starts):
    "This takes more than the free agent use of one day."
  - a person's spend backstop reached: "Today's free agent use has reached its daily limit. It comes back
    tomorrow."
  - a request of theirs still running holds what is left: "Your last agent request is still running. Try
    again in a moment."
- During the shared budget's smaller-drafts stage the "N more" is worked out at that stage's numbers.
- When a request leaves 2 or fewer, the conversation says "You have N free agent requests left today."
  (Ask Slatebox, the lane and map conversations, and the slate's chat). In Ask Slatebox and the lane and
  map conversations the line sits just above the message box, so it is always in sight.
- The count is the smallest that every limit leaves: the person's own, their network address's, the part
  of Cloud's day for guests and new accounts, and Cloud's day. When the network's count is the smaller,
  the line says so: "You have 1 free agent request left today on this network."
- Profile → Credits shows "Free every day: 15 agent requests on Slatebox's own models. You have N free
  agent requests left today." The method `meter.agentAllowance` returns the same for anyone, guests too.
- `openai.welcome` (the first turn on a slate) throws a refusal as an error, so scripts and agents can
  tell it from an answer: `error` is the meter's code (`guest`, `pro`, …), `reason` the words above, and
  `details.pay` the way on. The slate's chat shows the same words.

## Settings

Deploy settings (`settings.json`, checked at start; a wrong value stops the server):

```json
"metering": {
  "agentAllowance": {
    "guestPerDay": 10, "unconfirmedPerDay": 13, "memberPerDay": 15,
    "guestPerAddressPerDay": 40, "memberPerAddressPerDay": 75,
    "guestMicrosPerAddressPerDay": 2000000, "personMicrosPerDay": 600000,
    "guestCloudMicrosPerDay": 7000000, "cloudMicrosPerDay": 20000000
  }
}
```

**Admin → AI control → Free agent allowance** (shown only where the meter runs) changes any of them without
a deploy; what is saved there wins over the deploy settings, and "Reset to the deploy settings" removes it.
Every change is written to the audit log (`agent-allowance-changed`). 0 turns a part off: with a tier at 0,
those people are refused as they were before the allowance.

## Where to see it

- **Admin → AI control → Free agent allowance**: today's free agent requests (by guest, unconfirmed and
  member), today's spend and what requests running now hold, against the daily cap.
- **Admin → Budget and Pro**: the same line beside the shared budget; the allowance's spend is inside the
  month's total and its top spenders.
- **Admin → Growth → Free agent requests**: accounts that asked the agent for free and accounts that used up
  a day's free requests (each counted once per account), beside signups and payments.
- **Admin → Growth → Next-step offers**: how often the chat's way on past the allowance is seen, chosen and taken
  (signed up, Pro, a balance, an own key). A used-up refusal also carries the way on as links (`details.next`) for
  agents. See [paid-funnel.md](paid-funnel.md).

## How it works

The rules are in `web/app/server/metering/agent-allowance.mjs`; `policy.mjs route` decides it after an own
key and the personalization allowance, before Pro credits and a balance; `meter-core.mjs` holds it;
`record.mjs` counts it on the person's day (`allowance_agent`, `agentMicros`), Cloud's day
(`global:<day>`: `agentMicros`, `agentUses`, `agentUsesBy.<tier>`) and the shared budget's month. Tests:
`scripts/meter-agent-allowance.test.mjs` (in `npm run test:billing`).
