# The next step, and how often it is taken (Slatebox Cloud)

When something people can pay for comes up, Slatebox offers the next step right where it comes up, in one click, and
counts how often the offer is seen, chosen and taken. (Owner request, 2026-11-30.)

No new gate. Everything on the canvas stays free. These are the offers Slatebox already made; this work puts them in
the right place, says them plainly and counts them. A self-hosted Slatebox has no payments, so none of this shows or is
counted there.

## The moments

| Moment | When | What is offered |
|---|---|---|
| `agent-limit` | Today's free agent requests are used up: in a chat (the slate's conversation, Ask Slatebox, the lane and map chats), or for an agent over the API, exec or MCP | A guest: **Save your work**. Saved but email not confirmed: **Confirm your email** (and **Use your own key** where own keys are on). A member: **Get Slatebox Pro credits** ($5 a month), **Add a balance**, **Use your own key**, each only where it is sold or on. |
| `business-sso` | A team owner or admin on Cloud opens single sign-on | **Get Slatebox Business**, which opens the pay sheet right over the page (surface `security`, growth tick 58), under Business's price in plain words as Stripe has it ("Slatebox Business is $8 per member a month or $80 per member a year, plus tax where applicable", read with `business.offer`, never written in code). "Talk to us about Business" where it is not sold in the app. A member is told to ask a team admin; that is not counted, since they can't buy. Every Cloud notice, a member's too, adds "Single sign-on, SCIM and the activity log are free when you self-host Slatebox" with a link to the pricing page's Cloud and self-hosting comparison. Before tick 58 the button moved the owner to Plan & billing, whose card did not mention single sign-on, and no price or self-hosting was said. |
| `business-scim` | The same, for SCIM | The same. |
| `business-log` | The same, for the activity log | The same. |
| `business-live` | Listening to a call (Slatebox Live) without Pro or Business | **Get Slatebox Business** for a team owner or admin, **Get Slatebox Pro credits** for anyone else (or talk to us about either). Counted only when there is one of these to click. |
| `live-try-end` | A free account's one listening try (Slatebox Live on Cloud) runs out during a call (growth tick 45) | Right on the ended Listening bar, under "Your free listening minutes are used": Pro's price in plain words ("Slatebox Pro is $5 a month or $50 a year, plus tax where applicable, and includes 5 hours of listening a month", from `pro/prices.mjs` and Live's `proMinutesPerMonth`) and **Get Slatebox Pro**, which opens the pay sheet in place over the slate (surface `live`). A team owner or admin gets **Get Slatebox Business** instead (Business's amount is not stated on the bar; the sheet shows Stripe's). Saved accounts only: a guest has no try. Before this, the bar offered only Close. |
| `save-after-keep` | A guest presses **Keep changes** on an agent change on their own slate (growth tick 24), or goes on talking after what the agent made landed on their empty slate | The save nudge asks right then, once per slate (phones too, since 2026-12-06), never for a member or over the conversation: **Save your work** (free), with what saving brings a day as the meter says it (13 agent requests instead of a guest's 10 by default). Guests only; its one offer is `sign-up`, converted by the account's signup. |
| `menu-pro` | The account menu opens with its **Get Slatebox Pro** row (growth tick 21), for a guest or a member | The row itself: **Get Slatebox Pro** with the monthly price and what it brings, one click to the pay sheet (surface `menu`). Not counted for **Your Pro**, or where there is no row (Pro not sold here, a verified educator, a summary not read yet). Its one offer is `pro`. |

Slatebox Live's notice (`business-live`, and `live-try-end`) says Pro's price plainly wherever it offers Pro for sale
(`gate-model.mjs` `proPriceLine`), never for "Talk to us" and never on a self-hosted server. A free try's last minute
says so ("This is the last minute of your free try"), never "the last listening minute this month".

The free allowance's words stay honest: the chat says what was free and that it comes back tomorrow, then the buttons.
It never says the request "needs Pro". The words are in [free-agent-allowance.md](free-agent-allowance.md).

Other free allowances (For you, the start page, the interview) refuse the same way and carry the same next step, but
they are not the `agent-limit` moment and are not counted as it.

## Agents get the same next step

A refusal for a used-up free allowance carries the next step on every surface, so an agent can hand its person the
same one-click way on the chat shows:

- `details.allowance` is `"used-up"`, `details.limit` says which allowance (`"agent"`: the free agent requests;
  `"personal"`: For you, the start page or the interview), `details.pay` is the pay sheet's pane, and `details.next`
  is the offers as links, `[{ offer, label, url }]`. For example:
  `{ offer: "pro", label: "Get Slatebox Pro credits", url: "https://app.slatebox.com/profile?tab=credits&pay=pro&offer=agent-limit.pro" }`.
  A guest's link is **Sign up** (`/signup`): opened in the guest's own browser it saves their work, as Save your work
  does; opened anywhere else it starts a new account.
- Over `/api/v1`, exec and MCP every metered action answers a 402 with these `details` (any action, not one by one:
  `toActionError` maps every meter refusal). An MCP tool's text adds one line, `next step for the person (pass these
  on): …`, with the labels and links.
- A Meteor method's error (the app) carries the same `details`.

A person pays in the app, never through a token.

## Counting

Each moment is counted in the growth funnel, beside its steps, once per account, by door:

| Step | Kind | Counted when |
|---|---|---|
| `prompt-shown` | the moment | Shown in the app. For `agent-limit` the server counts it when it refuses a call from the page; the Business and Live notices are counted by the page while they are on screen. |
| `prompt-clicked` | `<moment>.<offer>` | A button chosen in the app. A click also counts the moment as shown. |
| `prompt-agent-shown` | `agent-limit` | The server refused an agent's call (API, exec, MCP) for used-up free agent requests. An agent may never pass it on, so it is kept apart from the app's click rate. |
| `prompt-agent-clicked` | `agent-limit.<offer>` | The person opened one of the links the agent handed on. The link carries `?offer=agent-limit.<offer>`; the page reports it (once someone is signed in) and takes it out of the address. |
| `prompt-converted` | `<moment>.<offer>` | Counted by the server, never reported: the account signed up, paid for Pro, topped up, added its own key or got Business within 30 days of the moment last being shown (either door). Asked at every payment: a second top-up converts too, once per moment and offer. Confirming an email is not counted as a conversion. |

The server counts a refusal once a day per person, moment and door, so an agent that retries in a loop adds no
writes.

The rules of the funnel apply: Slatebox Cloud only, nothing for a browser that sends Do Not Track or Global Privacy
Control (its account has no funnel row, so nothing is counted for it on any surface), our own probes are kept apart
(`probe: true`) and never in the counts, and the counts hold no account id. An account from before the funnel counts
its prompts and what it pays.

### The page's report: `growth.prompt`

The page reports shown and clicked through one action, a Meteor method (DDP). It is the page's own: an agent can't see
what its person clicked, so a token never reports; the agent's part is counted by the server (above).

```json
{ "moment": "agent-limit", "stage": "clicked", "offer": "pro" }
```

- `stage` is `shown` or `clicked`; `clicked` names the `offer`, `shown` takes none. Converted is never reported.
  `via: "agent"` marks the click on an agent's link (`agent-limit`, `clicked` only).
- Who may: a person, and a guest (`agent-limit` only). Refused: nobody signed in (401), a guest on a Business or Live
  moment (403), a person with no team on `business-sso`, `business-scim` or `business-log` (403), an offer the moment
  does not make (400).
- It answers `{ on, counted }`: `on` false where nothing is counted (a self-hosted server), `counted` false when this
  person's report was already counted.
- A write that changes no slate, with an optional idempotency key. The activity log keeps nothing of it.

## Where to see it

**Admin › Growth › Next-step offers**: each moment shown and clicked in the app, shown to an agent and its links
opened, and converted, by offer, with the app's click rate and the conversion rate, and by week.

## How it works

- The moments, offers, kinds and steps: `web/app/imports/api/common/growth.mjs` (`PROMPT_*`, `MOMENT_OFFERS`).
- The offers as links: `web/app/imports/api/billing/next-step.mjs`.
- The refusal: `web/app/server/metering/meteor.js` `refusalError` and `aiRefusal`, with the details worked out in
  `refusal-pay.mjs` (`usedUpDetails`, `aiRefusalErrorArgs`, `aiRefusalDetails`); `policy.mjs` says which allowance ran
  out; every action's 402 is `web/app/server/actions/errors.mjs` `toActionError`.
- The counting: `web/app/server/growth/funnel-core.mjs` (`prompt`, `convert`, `growthSummary`); top-ups are reported
  as they are credited (`stripeHooks.js`, `growthTopUp`).
- The action: `web/app/server/actions/growth-prompt.mjs`.
- The page: `PayNotice.jsx`, `GuestSaveTurn.jsx`, `teams/security/BusinessGate.jsx`, `enterprise/client/live/GateAction.jsx`,
  `enterprise/client/live/TryEndOffer.jsx` (live-try-end),
  and the agent links in `billing/pay/PaySheetHost.jsx`, through `billing/report-prompt.js`.
- Tests: `scripts/growth-prompts.test.mjs`, `scripts/growth-prompt-action.test.mjs` (in `npm run test:growth`),
  `scripts/meter-refusal-action-error.test.mjs` (in `npm run test:exec`) and `scripts/live-gate-prompt.test.mjs` (in
  `npm run test:slatebox-live`).

## The pay sheet itself (Pro and Business)

When does a payment session start? The pay sheet makes a Checkout Session as soon as it opens a Pro or Business pane
(`sheet-machine.mjs`: `open` → `preparing`, then `pro.checkout` / `business.checkout` 250 ms later). It does so
because the card field, the wallet buttons and the processor's tax and totals need that session. It makes another
session for each change of month or year, and one more, silently, after an expiry. Sessions run in-app
(`ui_mode: 'elements'`, the Payment Element inside the sheet). The hosted page is used only where in-app payments are
off. Each session expires about 31 minutes after it is made (`expires_at`: the start of the minute plus 31 minutes). So
`checkout.session.expired` usually means that the sheet was opened, or its interval changed, and nobody paid. It is
not a failed payment, and nothing was charged. Top-ups and card changes make sessions the same way. Since this change,
`stripeEvents` keeps `product` (`pro`, `business`, `topup`, `card`) beside each Checkout event, so you can tell them
apart.

Steps, counted once per account per day per step and kind (`PAY_STEPS` in `growth.mjs`, `payStep` in
`funnel-core.mjs`):

| Step | Reported by | kind |
| --- | --- | --- |
| `pay-sheet-shown` | the page (`growth.pay`) | `<plan>.<surface>` |
| `checkout-started` | `pro.checkout`, `business.checkout` | `<plan>.<surface>` (the surface last shown) |
| `checkout-completed` | the webhook (`pay-funnel.mjs`) | `<plan>.<surface>` |
| `checkout-expired` | the webhook | `<plan>.<surface>` |
| `pay-sheet-closed` | the page | `<plan>.<surface>.<stage>`: `before-account` (a guest closed the account step; no session was made), `before-card`, `after-card` (something was typed in the card field), `after-error` (a payment was refused) |

`plan` is `pro` or `business`. `surface` is `menu`, `profile`, `team`, `site` (the site's /pro and /business links),
`link` (any other `?pay=` link), `manage` (Your Pro), `recovery` (the note below), `live` (the ended Listening bar after a free listening try), `security` (the Business notice on single sign-on, SCIM or the activity log), the in-place refusals by what the
person was doing (`draft`, `call`, `image`, …), or `other`. No card data, no email and no account id are stored in a
counted row. The card field reports only that it is no longer empty. The webhook counts a step only from the delivery
that first records the event in `stripeEvents`, so a retried or concurrent delivery is never counted twice.

### The note after a cancelled checkout

A signed-in person whose Pro checkout was cancelled or refused (they typed a card, or a payment was refused, and then
closed Get Pro) sees one small note right after, in the same tab. It says "Your card wasn't charged.", what Pro adds, and
offers **Get Pro** and **Not now**. **Not now** turns the note off for good. A sheet closed before a card was typed
never shows it, and neither does one whose payment has no answer from Stripe (it may have gone through), nor a later
page load: the server only answers within 2 minutes of the close. It shows at most once in 7 days. It takes the bottom of the screen first: while it shows, other bottom popups wait
(`imports/api/common/bottom-popups.mjs`). The lead says what the pricing page says: Pro credits each month for your
agent drafts and calls, $5 a month or $50 a year, plus tax where applicable. It never shows to guests, to Pro, to members whose team's
Business covers them (an active or past-due Business membership), where Pro is not sold (self-host), on a call, over a presentation or over the sheet. It is never
sent by email. The rules are in `web/app/server/pro-nudge.mjs`. They read `users.proNudge`, which is never published.
The page is `billing/pay/ProNudge.jsx`. Tests: `scripts/pay-funnel.test.mjs` (in `npm run test:billing`).
