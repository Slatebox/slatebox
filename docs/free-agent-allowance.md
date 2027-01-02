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
| Whether finished infographic previews nobody keeps are free at all, up to the three numbers below | off | `metering.nothingMade.freePreviews` |
| Finished infographic previews a person on the free allowance may leave unused at no charge, a day | 5 | `metering.nothingMade.perPerson` |
| The same for everyone on the free allowance behind one network address, a day | 5 | `metering.nothingMade.perAddress` |
| The same for a person on Slatebox Pro credits, a team's pool or a balance, wherever they are | 20 | `metering.nothingMade.perPayer` |
| Failed infographics in a row before the person who asked waits a little | 6 | `metering.nothingMade.failuresInARow` |
| Previews canceled in a row, within an hour, before the person who canceled them waits a little | 10 | `metering.nothingMade.canceledInARow` |
| How long they wait, from the last failure or cancel | 10 minutes | `metering.nothingMade.pauseMinutes` |
| What pictures a person on the free allowance got nothing of may cost Slatebox a day before new ones are paused | $0.60 | `metering.nothingMade.freePicturesMicros` (micro-dollars) |
| The same for everyone on the free allowance behind one network address | $2.00 | `metering.nothingMade.freePicturesMicrosPerAddress` |
| How many designs of one person with neither a plan nor a balance may fail in a day before new ones are paused | 5 | `metering.nothingMade.designsFailed` |
| What designs that came to nothing may cost Slatebox a day for one person with neither a plan nor a balance before new ones are paused | $1.00 | `metering.nothingMade.freeDesignsMicros` |
| The same for all guests behind one network address together; nobody with an account is held by it | $5.00 | `metering.nothingMade.freeDesignsMicrosPerAddress` |
| What failed and canceled infographics of one person who pays may cost Slatebox a day | $2 | fixed (`unmade-limit.mjs PAYER_MICROS`) |
| What everybody's failed and canceled infographics may cost Slatebox a day, half the ceiling for failed attempts | $5 | `metering.absorbed.dailyMicros` |
| What all other requests of one person who pays may cost Slatebox a day when they made nothing, before no more of them start | $2 | fixed (`unmade-limit.mjs PAYER_MICROS`) |
| The most of the day's ceiling for failed attempts that one person, or one network address, can fill | a tenth | fixed (`absorbed.mjs LINE_SHARE`) |

- Making more guest accounts from one place gets no more: they share the address's count, and guest
  accounts are rate-limited per address when they are made. When no caller's address is known (only
  the cluster's own is seen, or the call comes with a token from an agent's servers), a guest or an unconfirmed member gets none.
- Each request sets aside its share while it runs: five times its usual cost, or the person's money left
  spread over their requests left, whichever is more, within the request's own ceiling. So a burst can't
  spend past a person's daily amount, and one running draft never blocks the next message. A request needs
  its whole share left under the address and Cloud caps, so many at once can pass a cap by at most one
  provider call each. (An infographic is held more tightly: below.)
- An infographic usually costs about $0.20 at Cloud's prices. It starts when about $0.28 is left (more with long
  words or sources): room for the longest fact sheet and plan on record, so one that starts can finish. Under that it is
  refused before anything is sent. It sets aside about $0.45 (two usual runs), or what is left when that is less.
- An infographic asked for in Ask Slatebox runs inside the drawing request that is still open. That request gives back what
  it holds first, sends nothing while the infographic runs, and takes back what is left after it (`metering/meter-core.mjs
  lend`). So an infographic starts, and is finished, on the same money there as anywhere else.
- An infographic asked for in Ask Slatebox takes two of the day's free requests, one for the ask and one for the
  infographic. With one left it is not started, the one left stays theirs, and the person is told that it takes two.
- Every call it makes is capped to what is still set aside (`metering/call-budget.mjs`, `infographics/budget.mjs`).
  When a call needs more, for a repair or long sources, the run first sets more aside: what the person's day and the
  shared caps really have left, in the same all-or-nothing updates (`holds.mjs raiseHold`), up to the run's own most. So
  it never passes a cap, and never stops while there is money for it.
- When there is not enough for all of it, it reads less of long sources, plans from fewer facts, asks for a shorter page
  without a drawing, corrects a plan without its drawing, or leaves out a retry, a repair or the last look over the page.
  The person is told which, and what the page does not have ("You asked for 5 steps, and this page shows 3.") where they
  asked for it in so many words. One that cannot finish, because its answers could not be used and there is no money to ask
  again, stops with a plain sentence.
- **When no infographic is made, nobody is charged** (owner, 2026-12-21). The request goes back, and all of its money goes
  back to a team's pool, included credits or a balance. On the free allowance the money is Slatebox's own. There the request
  goes back, but what it cost stays on the person's day and, for a guest, their network's, as for every free request that made nothing. So
  the $0.60 and the $2 hold however many fail. This holds however it ended:
  cut off, a provider that failed, a plan that could not be used, a server that stopped. A person sees "This didn't use any
  of today's free requests." or "Nothing was charged." and what to do next. One that was made with something left out was
  made, and counts as always. In Ask Slatebox the ask around it is separate, and counts, so there the words are only about
  the infographic: "The infographic didn't use any of today's free requests." or "The infographic was not charged." On an own
  key, and where nothing is metered, nothing is said about charging.
- **What a person stops before its answer comes is not counted**, in Ask Slatebox on a slate and on a board, whatever was asked for. No request
  is used and nothing is charged; what it cost Slatebox stays on the person's day as above, so its limits still hold. The answer of a stopped ask is
  never sent to the page. An answer that went out before the stop arrived counts. A stopped picture is not
  kept for later: the same words asked again are a new ask.
- Made means it reached a slate, as notes or as a suggestion, so a look placed from Compare looks is charged, also when it is
  discarded there. A plan or a preview waits 30 minutes, holding what it cost;
  putting it on a slate by its id is what counts it. One nobody used comes off the day's counts within about a minute after
  that, and at once when the person cancels the request while it is prepared, or asks for something else before it is shown. One
  still being made when an ask ran out of time comes off as soon as it is done. One
  the slate refused comes off at once too, whatever the reason. When what is left is held only
  by plans that wait, the refusal says so, and that using one or waiting about 30 minutes frees it.
  A hero picture, and a change asked for in words, work the same way.
- Content sent in place of a plan's id is taken as the caller's own, and nobody is charged for a plan that only looks like it.
  So a caller of the API can preview a plan and put its content on a slate without paying for it. The plan then ends unused:
  it is one of the day's previews below, and Cloud's own totals count what it cost.
- When the answer to saving one is lost, the slate itself is asked. It is there: it was made, and the person is told where to
  find it. Nobody can say yet: they are asked to look before they try again, and the slate is asked once more when the plan's
  30 minutes are over.
- Slatebox paid the provider either way. On the free allowance Cloud's day and month, and the guests' part of the day, still
  count it. For a person who pays the month counts it with the failed attempts (`absorbedMicros`), outside the budget free use
  shares, so free use never stops because of it. The day counts it apart (`unmadeMicros`), and a picture the image service never
  made too (`picturesUnmadeMicros`, which pauses nobody): neither fills the day's ceiling for failed attempts, so one person's
  failures never take a retry, or a request given back, from anybody else. Two ceilings hold it there: $2 a day for one person, and $5 a day for
  everybody. Past the $2 that person starts no more infographics or pictures that day. The $5 never stops anybody who pays (a balance,
  Slatebox Pro, a Business team), whatever others or they themselves had given back that day; it pauses only included use nobody
  paid for: "Free infographics are paused for today. Nothing was charged. Try again tomorrow." The free agent allowance has its own
  budget, and an own key and an own server know neither ceiling. So what payers' failures may cost in a day is $2 for each of
  them, with no sum for all; administrators are told when the day's reach $3, and again at
  $15, which stops nobody. What one may cost is taken on both before
  it starts, in one step, and again before it uses more (`unmadeHeldMicros`), so many at one moment pass neither. One that waits to be kept has taken only
  what it cost. So a person has about four running at once; the next one reads "You have several infographics that are being made or wait to be kept."
  When only running ones fill the $5, the words say to try again in a few minutes.
- **A failure is never charged**, however many there are, on free requests, Pro credits, a team's pool and a balance alike,
  and it uses none of the day's free requests. A failure is one that made nothing, or that never reached the person: the provider failed,
  the plan could not be used, it ran out of time or money, its server stopped, the slate refused it.
- **Many failures in a row make the person who asked wait a little.** After 6 (each within an hour of the last, with none
  shown or made in between) they read: "Slatebox couldn't make this one. Nothing was charged. Try again in a few minutes,
  or change the text." The same request is taken again 10 minutes after the last failure, and another text at once, up to
  twice as many failures: then every text waits, and the words leave out changing it. Where the Ask Slatebox message around
  it was charged for something itself, they say "The infographic was not charged." Nobody waits because of other people on
  their network. Failures a stopped server left behind do not count toward it. Slatebox's own log has a line for each one
  from the first pause on ("[infographics] 6 in a row could not be made for one person"), so that we see it.
- **A picture on its own** (for a note, a presentation or an infographic) has a row of its own: after 6 in a row that the image service
  refused or blurred, the person reads "Slatebox couldn't make your last pictures. Nothing was charged. Try again in 10 minutes.", with
  the minutes that are left, and only their pictures wait. Only refusals of what they asked for count. When the service is
  out (not reached, no answer in two minutes, too much at once, a key or a credit of ours, an answer with no picture in it), they
  read "Pictures aren't available right now. Nothing was charged. Try again later.", and nobody waits for it, however often they
  tried; the log has the reason. A picture that could not be saved counts for nobody either.
- **A finished preview is charged when it is shown, kept or not**, and says so where it is shown: "This preview was charged,
  whether you keep it or not." Keeping it adds nothing.
- With `freePreviews` on, a finished preview nobody kept is counted apart from failures, and only so many a day are free (UTC):
  5 for a person on the free allowance, and 5 for all of those behind one network address; 20 for a person on Slatebox Pro
  credits, a team's pool or a balance. *The switch and its three numbers wait for the owner's yes, and before it is on, those previews need a ceiling for
  everybody together, an alert, and no way to use one's content through the API unpaid (`nothing-made-ceilings.test.mjs` and
  `infographic-nothing-made.test.mjs` are red without them).* Past that the next ones run
  too, and showing the preview is what charges it: "This preview was charged, whether you keep it or not: today's free
  previews that were not kept are used up."
- In Ask Slatebox the answer says only that a preview is there. The page then fetches it (`canvasConversation.shown`,
  `ui/components/shownPreview.js`), and the server marks it as shown as it sends it. Only that charges it. So a preview they
  canceled before, or whose tab was closed or never looked at before it came, is charged to nobody, and is neither a failure
  nor one of the day's previews. Its cost is ours, as with a failure. A Discard that comes after it was sent gives nothing back.
- **Many canceled in a row make the person who canceled them wait a little too**, so that what we pay for them has an end.
  After 10 within an hour, with none shown or made in between, they read: "You canceled several previews in a row. Nothing was
  charged. Try again in a few minutes." Ten minutes after the last one every request is taken again. One message to Ask
  Slatebox is one of them. A hero picture has no preview, so this never stops one.
- What a closed or reloaded page held is free again about a minute after the server sees it gone
  (`methods/preview-plans.mjs`), unless it was kept, is being kept, or was asked for again on another page. When the server
  itself stops first, it is free again within half an hour, as before.
- Compare looks says before a look is placed what that uses ("Placing a look is charged like a finished infographic, whether
  you keep it or discard it."), and nothing once the preview was charged.
- With `freePreviews` on: those being made, or planned and not used yet, count toward a person's previews until they are done, so many at once can't
  pass it. A network address counts only those that ended, so many at once there can pass its 5, and the caps on money hold
  them. Someone who pays is never counted on the network, and what others there do never counts against them.
- With `freePreviews` on, a preview counts when the person discards it, or leaves it alone for 30 minutes, a change asked for in words too: its
  content was shown, and a caller of the API could use it.
- One message to Ask Slatebox is one failure and one unused preview at most, whatever the agent does in it: tries again by
  itself, plans several, or shows one that is discarded later. A try that is made takes the failure of the one before it back.
  When 4 of one message's infographics were not made or are still being made, it starts no more. An infographic the agent
  makes or changes by itself has the same time as one a person asks for by name (150 seconds); past it the message ends and
  says so.
- What is read is counted before it is sent, never low: everyday English at a little over half a token a character (it
  really takes about a quarter), anything else at a token a byte. A provider that does not say what a call used is
  charged what was allowed for that call. The one thing the meter can't prevent is a provider that answers past the cap
  it was sent: that call costs what it costs, and the run's next calls allow for it.
- A server that stops in the middle of a request leaves what it set aside on the day's counts, so the caps hold. Each
  request's hold is written down (`meterHolds`, `metering/hold-leases.mjs`) and marked every 30 seconds by the server
  running it. One that has not been marked for 3 minutes is given back by the meter's tick, which runs every minute: other
  people wait about 4 minutes at most, however busy the day is. A request that is still running is never given back, however
  long it takes. (Held money with no such record is cleared after 15 minutes without a new hold on that count.) When the
  database does not answer whether a record was written, it is never taken for missing, so no hold is given back twice.
  A record it does not take away when a request ends is no longer marked, and its money comes back the same way.
  When nothing of the request had been shown to the person yet, their request of the day comes back with it, once.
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
  - a request that needs more than what is left, when smaller ones still fit: "This needs more than is left of
    today's free agent use. Smaller requests still work, and all of it comes back tomorrow."
  - a request that needs more than is left under a shared cap (the network's, the new accounts' or Cloud's day), when a
    drawing still fits: "This needs more free agent use than is left for this network today. Smaller requests still work,
    and all of it comes back tomorrow." (or "for new accounts", or "on Slatebox")
  - other people's running requests hold what is left under a shared cap: "Many free agent requests are running
    just now. Try again in a minute."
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
  },
  "nothingMade": { "freePreviews": false, "perPerson": 5, "perAddress": 5, "perPayer": 20, "failuresInARow": 6, "canceledInARow": 10, "pauseMinutes": 10, "freePicturesMicros": 600000, "freePicturesMicrosPerAddress": 2000000, "designsFailed": 5, "freeDesignsMicros": 1000000, "freeDesignsMicrosPerAddress": 5000000 }
}
```

`nothingMade` is set here only (`freePreviews` is true or false, the others are whole numbers, 1 to 1000, the four in micro-dollars up to 1000000000), and the page below does not change it.

**Admin → AI control → Free agent allowance** (shown only where the meter runs) changes any of them without
a deploy; what is saved there wins over the deploy settings, and "Reset to the deploy settings" removes it.
Every change is written to the audit log (`agent-allowance-changed`). 0 turns a part off: with a tier at 0,
those people are refused as they were before the allowance.

## Where to see it

- **Admin → AI control → Free agent allowance**: today's free agent requests (by guest, unconfirmed and
  member), today's spend and what requests running now hold, against the daily cap.
- **Admin → Budget and Pro**: the same line beside the shared budget; the allowance's spend is inside the
  month's total and its top spenders. "Infographics that made nothing" is what those cost this month: we paid, not
  charged, inside the shared budget.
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
`scripts/meter-agent-allowance.test.mjs` and `scripts/meter-hold-leases.test.mjs` (in `npm run test:billing`), and
`scripts/infographic-first-try.test.mjs` (in `npm run test:infographics`). An infographic is charged only when one was
made by `metering/when-made.mjs`; tests: `scripts/meter-when-made.test.mjs` and `scripts/infographic-nothing-made.test.mjs`.

## When nothing is made, nothing is charged

Whoever pays (the free agent requests, the included amount, a balance), a request that made nothing costs the person nothing, and
the message says so (`metering/not-charged.mjs`). How a request does that depends on what it makes:

- **whole or nothing** (`runAIAction` with `allOrNothing: true`): most requests. What it cost waits until it ends. It returned: charged.
  It threw, answered with an abort, or said `markNothingMade()`: Slatebox's own cost. One that makes several things in a row says
  `partMade()` after each, and one whose result could not be saved afterwards calls `giveBackRequest`. An error that carries the
  agent's own answer (`showsAnswer`) is charged.
- **a drawing in Ask Slatebox**, which shows its work as it goes: charged as it goes, and given back when it drew nothing (`drewNothing`).
- **an infographic**: charged when it is put on a slate (`metering/when-made.mjs`).
- **a design**: charged when its first draft is there (`design/runs.mjs`, `holdCharges`).
- **a generated picture** (for a note, in a presentation): a request of its own (`methods/stabilityai.js`), charged once the picture is
  stored, by `metering/when-made.mjs` as an infographic is, with the same waiting after six in a row and the same two ceilings a day.
  A presentation's are charged once it is saved, those that are in it, and a late one when it has been added. When it can't be saved, they
  and the searches for them come back with its plan (`methods/presentations.js analyzePresentation`).
  An infographic's own picture is charged when it is on the slate.
- **a fixed price** (a picture search): `chargeMade`, only for what it gave. A search that found nothing costs nothing, nor do a presentation's when none of the pictures they found could be copied.
- **a public course build**: Slatebox pays the agent, so what comes back is the day's build, or the build's revision.

Slatebox takes every such request over (`metering/nothing-made.mjs`): giving back depends on no ceiling, for nobody. What stops is new
requests. When $2 of a person's own came to nothing in a day, on credits or a balance, they start no more of them until the next and
read "Too many of your requests to the agent today came to nothing. Nothing was charged. Try again tomorrow." (`meter-core.mjs`).
Many at one moment can't pass $3: the most each may cost is held on the person's day before it starts (`couldLose`), in one step with
what came to nothing already, and goes back when it ends. One that finds no room is refused with "You have many requests to the agent
running right now. Nothing was charged. Try again when one of them is done." A second try that Slatebox makes by itself stops at 20 and
one dollar a day for a person, and at the day's ceiling for failed attempts, of which one person or address fills a tenth at most, so
nobody's failures decide for others. A picture service that answers with an error bills nobody, so that counts nowhere. On the free agent requests a picture nobody got
takes nothing of the person's own day, neither a request nor money, but the day everybody shares knows its cost. So it is counted apart
(`lostMicros`, `metering/when-made.mjs`), shown nowhere as used and never charged. Before it starts, what it may cost is taken there in
one step, for the person and for their network address. Past `freePicturesMicros` or `freePicturesMicrosPerAddress` only new free
pictures stop until the next day. Nobody who pays or uses their own key is held by it, and no refund depends on it. A design that
came to nothing is never charged either (`design/README.md`). Five of one person's own that failed in a day (`designsFailed`), and only new
designs stop until the next, only for who has neither a plan nor a balance. One they stopped or left doesn't count there. What all of theirs
that nobody got cost is counted beside it (`designsMicros`), and past `freeDesignsMicros`, one dollar a day, they stop as well.
Guests of one network address share `freeDesignsMicrosPerAddress`, five dollars a day, because a new guest starts at nothing; signing in
leaves that behind, and no account is held by what others on its network do. What the free agent requests
spent stays on the person's day either way, which bounds asks that keep failing. A new place that asks a model has to be entered in
`scripts/whole-requests.test.mjs`, which says for each of them what happens when it makes nothing.
