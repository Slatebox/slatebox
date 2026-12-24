# Send feedback

Every Slatebox has one way to send an idea, a problem or a question: **Send feedback**. It works the
same on Slatebox Cloud (app.slatebox.com) and on every self-hosted install.

## Where people find it

- **The Feedback button** in the header of every page and on the canvas toolbar: one click,
  signed in or not (a viewer of a public slate, a sign-in page). Someone not signed in becomes a guest
  when they press Send, not before, so a guest's limits (below) and the limit on new guests from one
  address apply. On a server that takes no guests (single sign-on only, or by invitation) the dialog
  says so and links the contact form on slatebox.com.
- **Help and support › Send feedback**, in the navigation of every page. It is first after the
  support chat (when that is loaded). Everyone can use it, signed in or not.
- **Ask Slatebox** (and a workshop's chat), in plain words. Only clear openers are feedback:
  - `send feedback: …`, `feedback for Slatebox: …`, `feature request: …`, `bug report: …`
  - `report a bug …`, `report a problem …`
  - `feedback: …`, `idea: …`, `bug: …`, unless a drawing follows ("Idea: a mind map of our launch
    plan" is a drawing)
  - `I wish Slatebox could …` (`could`, `would`, `had`, …) and `it would be nice/great if Slatebox …`.
    In the conversation "you" is the agent and "it" or "this" is the slate, so "I wish it had more
    color" is a request for the slate, not feedback.
  - `send feedback`, `I have some feedback` and the like, with nothing more, open the dialog empty.

  The conversation answers with a card showing the draft and its kind, with **Send**, **Edit**,
  **Dismiss** and **No, do it on the slate** (which asks again, as a request for the slate). Nothing
  is sent until the person presses Send. Edit opens the dialog with the draft. No agent call is made.
- **Agents**: the `send_feedback` MCP tool, `slatebox.feedback.send` in an exec script, or
  `POST /api/v1/feedback`. An agent's call is always held until it is confirmed: it answers
  `confirmation_required` first, and the agent is told to ask the person (see [MCP](https://docs.slatebox.com/developers/slatebox-api/mcp/)).
  An agent sends text only: it cannot attach a picture. On a self-hosted server an agent sends to the
  admin only (`to: "slatebox"` is refused): only a person, in the app, sends from there to Slatebox.

## The dialog

- One text box (up to 4,000 characters and 5 links).
- Optional kind: Idea, Problem or Question.
- **Attach a picture of this slate**: shown only on a slate, off until ticked, and shown before it is
  sent. The picture is a JPEG of at most 1 MB and is never made into a public link.
- **OK to contact me**: off until ticked. A member's email is filled in; a guest types one.
- Where it goes:
  - Slatebox Cloud: one button, **Send to Slatebox**.
  - Self-hosted, with sending to Slatebox on: **Send to Slatebox** and **Send to my admin**, with the
    lines "This goes to the Slatebox team, not your admin." (and, when they apply, that the picture
    goes too and that the install id goes with it while the install is registered) and "Send to my
    admin: it stays on this server, in Admin > Feedback." Neither is chosen for the person.
  - The server's own admin gets **Send to Slatebox** alone (Send to my admin would be their own queue).
  - Self-hosted, with sending to Slatebox off: **Send to my admin** only (**Keep it here** for the admin).
  - If Slatebox Cloud can't be reached, the dialog says "Couldn't reach Slatebox. Send it to your
    admin instead?" and offers that. A send that never reached Slatebox does not count against the
    person's daily limit.
  - The thanks says where it went: "Sent to the Slatebox team." or "Sent to your admin."

Limits: 5 a minute per person and 10 per address; per day 20 per person, 3 per guest, 20 per account
through agents, 30 per address, 300 from all guests together, and 300 pictures on the server (past
that, feedback goes without the picture).

## Admin › Feedback

A section of the admin area on every install, for the server administrator only.

- Slatebox Cloud: the Slatebox team's queue, from Cloud and from self-hosted installs.
- A self-hosted server: what people there sent to their admin. What they sent to Slatebox is not
  kept on the server.

It has a weekly digest (this week against last, counts by kind, status and source, top tags, the
items waiting longest), status tabs (New, Planned, Done, Won't do) with counts, search, and tag and
source filters. Search finds part of a word, a tag, or the email address someone gave (to answer a
request to delete what they sent). The status of each item can be changed from the list; the item
drawer has **Next**. The admin sections and the Overview say how many items are new. Each item shows
its words, kind, where it came from, app version, browser, page, the install (verified or not), the
contact address (marked "not verified" when it was typed in rather than the account's own), the
picture, a status, tags and Delete.

- **Reply** sends one email, from the app's own mail, only to someone who ticked "OK to contact me".
  It is sent when the administrator sends it, one item at a time. It quotes what the person wrote only
  when the address is their account's own. A self-hosted admin's reply says it is from their admin,
  not the Slatebox team. Replies go to `feedback.replyTo` in settings, else to the sender address.
- **Copy for GitHub Discussions** copies the words and the kind, never who sent them or how to reach
  them, and opens a new discussion. Nothing is posted anywhere on its own.

The activity log records `feedback.sent` (its kind and where it went), `feedback.statusChanged`,
`feedback.replied`, `feedback.deleted` and `feedback.centralChanged`. It never records the words.

## A self-hosted install and Slatebox Cloud

A self-hosted server sends feedback to Slatebox only when a person picks **Send to Slatebox** in the
app. That one choice is the consent. An agent there cannot send to Slatebox. The person's browser sends it
to their own server, and the server makes one `POST` to Slatebox Cloud. Nothing else is ever sent,
and nothing is sent on its own.

**Turning it off**: Admin › Feedback › Send feedback to Slatebox. To keep it off for good, set
`selfHosted.feedback.central` to `false` in the server's settings; the switch is then locked off.

What is sent (`POST https://app.slatebox.com/api/v1/feedback-intake`, `application/json` only, at
most 1.5 MB, no cookies, no CORS: only servers call it):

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
`415 json_only`, `429 { retryAfter }`, `503 unavailable`. Off Slatebox Cloud the route is the API's
unknown route.

Slatebox Cloud's checks: the time stamp within 10 minutes; a good proof from a **confirmed**
registration marks the install verified (a new, unconfirmed registration or a removed one proves
nothing); a verified install sends up to 60 a day (counted by install, since one server stands for
all its people) and all verified installs together up to 1,000 a day; anything else up to 10 an hour
per address (the caller's own address, not a proxy's) and 200 a day
together; the same words from the same install (or address) are kept once a day; at most 5 links;
at most 300 pictures a day on Slatebox Cloud, past which the words are kept without the picture.
Slatebox Cloud keeps only a keyed hash of the address, for limits. Email addresses that come this
way are never checked, so a reply to them never quotes what was written.

## What is kept, and for how long

Items are kept 24 months and pictures 12 months, then deleted. An administrator can delete an item
at any time, and removing an account (the person deleting it, a team owner deleting the team, or an
admin removing a student account or an account the team made that nobody ever used) deletes the feedback it sent and its
pictures. To have feedback
sent from a self-hosted install deleted, contact Slatebox (https://slatebox.com/contact/).

## Where it lives

- `web/app/imports/api/common/feedback.mjs`: the shared rules and words.
- `web/app/server/feedback/`: the service (`core.mjs`), the intake (`intake.mjs`), the relay
  (`relay.mjs`) and the Meteor side (`meteor.js`).
- `web/app/server/actions/feedback.mjs`: `feedback.send`.
- `web/app/imports/ui/components/feedback/`: the dialog, the Ask Slatebox card and the picture.
- `web/app/imports/ui/pages/admin/Feedback.jsx`: Admin › Feedback.
- Tests: `npm run test:feedback`.
