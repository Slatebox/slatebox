# Send feedback

Every Slatebox has one way to send an idea, a problem or a question: **Send feedback**. It works the
same on Slatebox Cloud (app.slatebox.com) and on every self-hosted install.

## Where people find it

- **Help and support › Send feedback**, in the navigation of every page. It is first after the
  support chat (when that is loaded). Anyone signed in can use it, guests too.
- **Ask Slatebox**, in plain words. These openers are feedback, and nothing else is:
  - `feedback: …`, `send feedback - …`
  - `feature request: …`, `idea: …`, `bug: …`
  - `report a bug …`, `report a problem …`
  - `I wish Slatebox could …` (also `it`, `this`, `you`; `could`, `would`, `had`)
  - `it would be nice if Slatebox …`, `it would be great if Slatebox …`

  The conversation answers with a card showing the draft and its kind, with **Send**, **Edit** and
  **Dismiss**. Nothing is sent until the person presses Send. Edit opens the dialog with the draft.
  No agent call is made. A drawing request that mentions bugs ("draw a flowchart of how a bug report
  moves") is a drawing request, not feedback.
- **Agents**: the `send_feedback` MCP tool, `slatebox.feedback.send` in an exec script, or
  `POST /api/v1/feedback`. An agent's call always waits for the person to agree: it answers
  `confirmation_required` first (see [MCP](https://docs.slatebox.com/developers/slatebox-api/mcp/)).
  An agent sends text only: it cannot attach a picture.

## The dialog

- One text box (up to 4,000 characters and 5 links).
- Optional kind: Idea, Problem or Question.
- **Attach a picture of this slate**: shown only on a slate, off until ticked, and shown before it is
  sent. The picture is a JPEG of at most 1 MB and is never made into a public link.
- **OK to contact me**: off until ticked. A member's email is filled in; a guest types one.
- Where it goes:
  - Slatebox Cloud: one button, **Send to Slatebox**.
  - Self-hosted, with sending to Slatebox on: **Send to Slatebox** and **Send to my admin**, with the
    line "This goes to the Slatebox team, not your admin." Neither is chosen for the person.
  - Self-hosted, with sending to Slatebox off: **Send to my admin** only.
  - If Slatebox Cloud can't be reached, the dialog says "Couldn't reach Slatebox. Send it to your
    admin instead?" and offers that.

Limits: 5 a minute per person and 10 per address; per day 20 per person, 3 per guest, 20 per account
through agents, and 30 per address.

## Admin › Feedback

A section of the admin area on every install, for the server administrator only.

- Slatebox Cloud: the Slatebox team's queue, from Cloud and from self-hosted installs.
- A self-hosted server: what people there sent to their admin. What they sent to Slatebox is not
  kept on the server.

It has a weekly digest (this week against last, counts by kind, status and source, top tags, the
items waiting longest), status tabs (New, Planned, Done, Won't do) with counts, search, and tag and
source filters. Each item shows its words, kind, where it came from, app version, browser, page, the
install (verified or not), the picture, a status, tags and Delete.

- **Reply** sends one email, from the app's own mail, only to someone who ticked "OK to contact me".
  It is sent when the administrator sends it, one item at a time.
- **Copy for GitHub Discussions** copies the words and the kind, never who sent them or how to reach
  them, and opens a new discussion. Nothing is posted anywhere on its own.

The activity log records `feedback.sent` (its kind and where it went), `feedback.statusChanged`,
`feedback.replied`, `feedback.deleted` and `feedback.centralChanged`. It never records the words.

## A self-hosted install and Slatebox Cloud

A self-hosted server sends feedback to Slatebox only when a person picks **Send to Slatebox** (or
agrees to an agent sending it there). That one choice is the consent. The person's browser sends it
to their own server, and the server makes one `POST` to Slatebox Cloud. Nothing else is ever sent,
and nothing is sent on its own.

**Turning it off**: Admin › Feedback › Send feedback to Slatebox. To keep it off for good, set
`selfHosted.feedback.central` to `false` in the server's settings; the switch is then locked off.

What is sent (`POST https://app.slatebox.com/api/v1/feedback-intake`, at most 1.5 MB, no cookies):

```json
{ "v": 1, "kind": "idea", "text": "…", "contact": null, "screenshot": null,
  "app": { "version": "2.2.1", "build": "abcdef012345", "edition": "selfhost" },
  "browser": "Firefox 133 on Linux", "page": "canvas", "install": null }
```

- `contact` is `{ "email" }` only if the person ticked "OK to contact me".
- `screenshot` is `{ "type": "image/jpeg", "data" }` only if they attached it.
- `install` is `{ "id", "ts", "proof" }` only while the install is
  [registered](install-registration.md). `proof` is an HMAC-SHA256 (base64url) of
  `feedback:<id>:<ts>:<sha256 of the text>` under the install's removal token. Slatebox Cloud works the
  token out again from the install id, so the token itself is never sent.
- Never sent: slate ids, slate content (other than an attached picture), user ids, host names, team
  names or addresses.

Answers: `201 { ok, id }`, `400 { ok: false, error: "invalid", fields }`, `413 too_large`,
`429 { retryAfter }`, `503 unavailable`. Off Slatebox Cloud the route is the API's unknown route.

Slatebox Cloud's checks: the time stamp within 10 minutes; a good proof marks the install verified;
a verified install sends up to 60 a day (counted by install, since one server stands for all its
people); anything else up to 10 an hour per address and 200 a day together; the same words are kept
once a day; at most 5 links. Slatebox Cloud keeps only a keyed hash of the address, for limits.

## What is kept, and for how long

Items are kept 24 months and pictures 12 months, then deleted. An administrator can delete an item
at any time, and deleting an account deletes the feedback it sent and its pictures. To have feedback
sent from a self-hosted install deleted, contact Slatebox (https://slatebox.com/contact/).

## Where it lives

- `web/app/imports/api/common/feedback.mjs`: the shared rules and words.
- `web/app/server/feedback/`: the service (`core.mjs`), the intake (`intake.mjs`), the relay
  (`relay.mjs`) and the Meteor side (`meteor.js`).
- `web/app/server/actions/feedback.mjs`: `feedback.send`.
- `web/app/imports/ui/components/feedback/`: the dialog, the Ask Slatebox card and the picture.
- `web/app/imports/ui/pages/admin/Feedback.jsx`: Admin › Feedback.
- Tests: `npm run test:feedback`.
