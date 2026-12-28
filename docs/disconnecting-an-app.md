# Disconnecting an app

What happens to what a connected app left in Slatebox once its connection is over. The code is
`web/app/server/connections/`; the words people read are `web/app/imports/api/common/disconnect-app.mjs`.

It is **off until you turn it on**: `connections.forgetOnEnd: true` in the settings.

| | `forgetOnEnd: false` (the default) | `forgetOnEnd: true` |
| --- | --- | --- |
| Disconnect in Profile › Developer access | Ends the app's access at once and asks nothing | First says what goes and what stays |
| What the app left | Nothing is deleted because of the disconnect. Each record goes by its own date, in the table below, or with the account | Goes, as this page says |
| Records made meanwhile | Hold no connection id | Hold the connection's id where it is needed to find them again |

Turned on, it covers connections that end from then on. Turned off again, nothing more is deleted; what was still waiting then
goes on waiting, and is looked at again if it is turned back on. A connection that ended
before it was turned on, or while it was off, is left alone, unless `forgetEarlier` is on too. Tasks and course drafts made
while it was off do not say which app made them, so they go by their own 30 days.

The rest of this page is about `forgetOnEnd: true`.

## When

One connection is one row of `slateApiTokens` (kind `oauth`). It is over when its `revokedAt` is set or its account is
deleted, whoever did it:

| What ended it | When its records go |
| --- | --- |
| The person presses **Disconnect** in Profile › Developer access | At once |
| The account is deleted | At once |
| The app ends its own access (`/oauth/revoke`, or `apiTokens.revoke` with `current`) | After 7 days |
| The team it was connected in is deleted | After 7 days |
| A refresh token arrives a second time (a copied sign-in, or an answer lost on the way) | After 7 days |
| The person leaves a team, or an admin removes them | After 7 days |
| Single sign-on or directory sync turns them off, or their team starts to require single sign-on | After 7 days |
| An administrator suspends the account after a report | After 7 days |
| A phone is signed out | After 7 days |

At once means that nobody has to wait for a date: the work starts within a minute and usually takes minutes, with a last look
20 minutes later.

In the 7 days nothing is deleted, and nothing is if in that time

- the same person connects the same app again (the same client, or an app of the same name), or has another connection of it
  that still stands, or
- a person who was put out is let in again: back in the team, or the account turned on.

What the app left then goes when that other connection ends, or by its own date. An app's access itself always ends at once: a refresh token
that comes twice still closes every token of that sign-in, as OAuth asks. Letting a person back in does not bring their apps back.

Every server looks once a minute for connections that ended, so a new way to end one needs
no code of its own. Code that removes token rows must call `connections.accountEnding(userId)` first; a test holds it to that.

A personal token (`sbx_`) that is turned off keeps its records, because turning one off is mostly how a key is changed. They
go with the account, or by their own dates. A connection nobody used for 30 days lapses; that is not a disconnect either.

## What goes

| Record | Without a disconnect it is kept |
| --- | --- |
| Receipts of its changes, with what is needed to undo them (`slateOperationRuns`) | 90 days |
| Answers kept for its retries (`apiIdempotencyRecords`) | 24 hours |
| Records of its scripts and confirmations (`execRuns`, `execConfirmations`) | 30 days |
| Suggestions nobody kept (`agentSuggestions`), except one somebody is keeping at that moment, and its "edit directly" switches (`agentSlateControls`) | 7 days |
| Tasks it asked for (`agentTasks`), with what the Slatebox agent left waiting for them | 30 days |
| Course drafts it started and nobody else worked on, unless published, with the pages and files read for them. One that changed in the last half hour waits until it has been quiet that long | 30 days |
| Invitations and cards waiting for the person's approval | days |
| Project tidy-ups nobody applied (`projectReorgs`) | 90 days |
| Its pointer, view and download tickets, and sign-in leftovers | minutes to days |

## What stays

- Slates, notes, comments, presentations, published courses, and suggestions somebody kept.
- What the person wrote in a task the app asked for. The task is closed, without the app's words, id and name.
- Share links the app opened. They stay open until the person closes them, and the dialog says so.
- The team activity log: 365 days, the team's own record.
- The slate's save log, a task somebody else worked on, an invitation already sent, a tidy-up somebody applied: the row stays,
  the app's id and name come off it.
- That the app was connected, and when it ended.
- [Reports of a slate](slate-reports.md), decisions about them and blocks. They never name an app: no app can report or block.

What the app changed can no longer be undone from its receipts. A slate's own versions are not touched.

Suggestions nobody kept go also from a slate that was reported and waits for a decision. An administrator who has not looked yet
no longer sees them.

## How

Every door that ends a connection writes `revokedAt`, and the ones that mean it write why beside it (`why.mjs`). A new door that
says nothing waits the 7 days. `forget.mjs` works in small batches and may be run again at any point. `ended.mjs` keeps a queue
(`endedConnections`): the wait, one pass, and a last one 20 minutes later for what a call already under way wrote after the
first, and for what the Slatebox agent still saved for a task the first pass removed. A server that stops half way
leaves its row, and another server goes on from there within minutes. An error is tried again, at growing intervals.

Adding a collection? `scripts/forget-app-decisions.test.mjs` fails until `scripts/fixtures/connection-records.mjs` says
whether its rows go, stay (and why), or never name a connection.

## Settings

```json
"connections": {
  "forgetOnEnd": false,
  "forgetEarlier": false,
  "endDates": { "saveLogDays": null, "firstActionDays": null, "usageDays": null, "courseFileDays": null }
}
```

The first start with `forgetOnEnd: true` makes 16 indexes, 15 of them on collections already in use, by one server and beside the
start. Nothing is removed before they are there; what ends meanwhile waits in the queue. Off, none of them is made.

`forgetEarlier: true` does the same for apps that were disconnected before `forgetOnEnd` was turned on, and works only together
with it. There is no way back.

`endDates` gives a date to four records that have none, whether `forgetOnEnd` is on or off. Each is off while it is `null`:

| Setting | What it does | Fewest |
| --- | --- | --- |
| `saveLogDays` | Removes the save log of a slate this many days after the slate was deleted for good. The log of a slate that is still there is never touched. | 1 (335 at most) |
| `firstActionDays` | Takes the app's name off the row about an account's first agent action. | 30 |
| `usageDays` | Removes the usage record of each model request. What a request cost is not touched. | 90 |
| `courseFileDays` | Dates a page or file kept for a published course once no published course uses it. | 30 |
