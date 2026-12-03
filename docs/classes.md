# Slatebox Classes: rosters into teacher teams

Slatebox Classes brings a teacher's classes into Slatebox. Each teacher has their own team. Each class is a project in that team, named like "Biology 1 · P3 · Spring 2027". Students are members of the teacher's team with a student role and see only their own classes. The code is in `web/app/server/roster/` (MIT) and the tests are `scripts/roster-*.test.mjs`.

## Ways in

| Way in | Who | Needs |
|---|---|---|
| A picture of the roster | A teacher | Nothing. The agent reads the names once; the picture is not kept. The teacher reviews the list before anything is saved. |
| Typed or pasted names | A teacher | Nothing |
| OneRoster CSV zip (1.1 or 1.2) | A teacher (their own classes) or a district admin (the whole district) | An export from the student information system |
| OneRoster REST feed | A district admin | The feed's address, client ID and secret (PowerSchool, Infinite Campus, Skyward, Aeries, Ed-Fi) |
| ClassLink | The district adds Slatebox in ClassLink | The ClassLink app in Admin › AI control › Integration apps |
| Clever | The district adds Slatebox in Clever | The Clever app in Admin › AI control › Integration apps |

Until the Clever or ClassLink app is entered, no Clever or ClassLink button shows anywhere and their sign-in addresses say "not set up yet".

## How students sign in

- **Under 13 (or grade unknown):** a printed sign-in card with a QR code, one per student. No email. Printing again makes new cards and the old ones stop working.
- **13 and over:** the class code or QR link, then they pick their name (once). After that, their card.
- **Clever and ClassLink districts:** the Clever Portal, Instant Login, "Log in with Clever", or a ClassLink LaunchPad tile. A new launch replaces whoever was signed in on the device.

A teacher adding students under 13 without a district ticks "My school has authorized using Slatebox for my class." The tick is kept with the teacher, the time and the wording's version.

## What a student account cannot do

Checked on the server today: agents (unless the school switches chosen ones on), publishing a slate or making a link to it, sharing a project or inviting people to it, API, MCP and CLI tokens (a student's token never acts), and making teams. In the teacher's team a student holds no team claims, so the teammates list and team admin rights never reach them, and the team's team-wide project grants are left out for them. The rule is `imports/api/common/classroom.mjs`; payments, Slatebox Live and analytics are listed there and still need their own checks.

## What is kept

- Students: first name, last initial, grade and age band. No email, no birth date, no photo, no password.
- Never read: demographics (birth date, sex, race, ELL, IEP), parents, guardians and contacts. `demographics.csv` is never opened; Clever contacts are dropped.
- Class codes and sign-in cards: only a fingerprint (an HMAC).
- OneRoster and Clever secrets: encrypted with the server's key (`SLATEBOX_KEY_ENCRYPTION_KEY`).

## Syncs

A full sync when a roster connects, then daily, plus Sync now. The same roster twice changes nothing. A sync that cannot read the roster archives nothing. A student who leaves loses access at once; their work waits 30 days and comes back if they return. A district admin may delete one student now, and the next sync never makes them again. When a term ends, the class turns read-only with a "Last term" badge.

Disconnecting a roster ends its students' access at once. 30 days later the sweep deletes every student account, class, slate and attempt it made, and the district admin can download a deletion confirmation. Teacher accounts are kept.

## Actions (UI, API, CLI and MCP)

`classes.list`, `classes.get`, `classes.create`, `classes.readPhoto`, `classes.addStudents`, `classes.removeStudent`, `classes.rotateCode`, `classes.cards`, `classes.setGroupWork`, `rosters.status`, `rosters.sync`, `rosters.disconnect`, `rosters.importCsv`, `rosters.setPolicy`, `rosters.setSchoolBand`, `rosters.deleteStudent`, `rosters.export`. Token scopes: `classes:read`, `classes:write`. `rosters.connectOneRoster` is in the app only, because a person pastes the feed's secret.

## Setting up Clever and ClassLink (operator)

1. Clever: in the Clever developer dashboard, add an app named Slatebox. Redirect URI: `https://<your server>/oauth/clever`. Ask Clever for Secure Sync scopes. Enter its client ID and secret in Admin › AI control › Integration apps › Clever.
2. ClassLink: in the ClassLink Partner Portal, add an OAuth2 app and a roster connection. Redirect URI: `https://<your server>/oauth/classlink`. Enter its client ID and secret in Admin › AI control › Integration apps › ClassLink. The secret is also the key Slatebox lists districts with through ClassLink's OneRoster proxy; confirm that in the Partner Portal.
3. Each vendor's addresses can be changed without code in `settings.roster.clever` and `settings.roster.classlink` (keys `authorize`, `token`, `userinfo`, `me`, `info`, `proxy`).
