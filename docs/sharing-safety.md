# Sharing safety: link passwords, end dates and the trash

Free for everyone, on Slatebox Cloud and self-hosted.

- A **password** on a slate's invitation link: people who open the link enter it before the slate opens.
- An **end date** on the link: after that day the link opens for nobody.
- A **trash**: a deleted slate is kept for 30 days. Its owner, or the owner of its project, can restore it
  with its sharing, comments and messages, or delete it for good.

People and their agents use the same actions (one action contract: the app, `/api/v1`, MCP and the CLI
through `slatebox exec`). An agent can do what its person can, and nothing more.

## Link password and end date

Open **Share**, choose **Unlisted**, and make the link. Open **Add a password or an end date** under it:

- **Set password** (6 to 128 characters). **Remove password** takes it off. A new password signs out
  everyone who entered the old one. Setting the same password again changes nothing.
- **Link works until** a day (up to two years from today), then **Set end date**. The link stops at the end
  of that day. **Remove end date** takes it off. A link that has ended can be given a new date.

When a link ends, or its sharing changes so someone may no longer open the slate, a canvas they already have
open stops too: its live updates end with the link, and its comments, chat and transcripts stop arriving.

A slate can also have a link that opens without an account and shows the slate as it was shared
([shared-links.md](shared-links.md)). It is another link: the password and end date here are not asked there.

Only an unlisted link has these. Making the slate public removes them; making it private removes the link. Either way the stored password
hash is deleted.
Changing what the link lets people do (view, comment, edit) keeps them.

Who can set them: the slate's owner, or the owner or a manager of the project the slate is in (the same
people who can change its sharing).

What visitors see: someone who opens a protected link meets a page that asks for the password, or says the
link has ended. Nothing of the slate is on that page: not its name, its owner or its notes. To enter the
password a visitor needs an account, so a visitor without one becomes a guest first. Tries are limited: five
a minute per browser, ten an hour per account, thirty wrong ones an hour per network address, and twenty wrong passwords
an hour per link from everyone together. After that the link takes no more tries until the hour is over;
people who already entered the password keep the slate.

Who still opens the slate without the password: its owner, people the sharing names, a team admin, and the
people of its project. They open it as they would by its own address.

### For agents

`protect_slate_invite` (exec: `slatebox.invites.protect`, REST: `PUT /api/v1/slates/{shareId}/invite/protection`,
scope `slates:share`):

```json
{ "shareId": "a1b2c3d4e5", "password": "a long phrase", "expiresAt": "2026-12-31T23:59:59Z" }
```

`password` or `expiresAt` set to `null` removes it; left out, it stays as it is. The answer says
`passwordProtected` and `expiresAt`, never the password. Turn the link on first with `create_slate_invite`.
In an exec script the call is held until it is confirmed (it can open a link wider).

## The trash

**Delete** (the slate menu, My slates, the canvas header, `delete_slate`, deleting a project) moves a slate to
the trash. It closes for everyone, and no list, link or search finds it. Its sharing, comments and messages
wait with it. Its address stays its own: opening it takes its owner to the Trash page, turns anyone else
away, and never makes a new slate there. Open **Trash** in the side menu:

- **Restore** puts it back, in its project if that is still there, otherwise among its owner's slates. A
  vanity address another slate took meanwhile stays with that slate.
- **Delete** deletes it now, with its sharing, comments, chat, transcripts and versions. This cannot
  be undone.
- **Delete all** (top of the Trash page, with the count) empties the trash after one confirm that
  names how many slates go. It deletes only the slates you could delete for good one by one, the same way.

The presentations made from a slate wait in the trash with it and go with it, whoever made them.
After 30 days a slate in the trash is deleted for good (an hourly job). Deleting an account or a team empties
its trash at once.

**Removing a member from a team** hands the slates and projects they own in that team to the team's owner, private
slates too, as when they leave by themselves. Links, names and comments on those slates stay as they are. The owner
sees them in their own list. Slates other people put in those projects stay with those people, and the team's slates
in the person's trash go to the owner's trash. Their Slatebox account stays, and so do the slates they made outside
the team; one of those that sat in a project of the team comes out of it. If the company signed them in, their next
sign-in is their own again: a new password, Google or any other way. The dialog says how many slates and projects go,
and to whom, before you confirm. If more would go by then, or to somebody else, nothing is removed and the dialog asks
you again. A team without an owner can't remove anyone.

For 30 days Slatebox keeps a record of each removal: who was removed, who did it, who got their slates and projects,
and which ones, by id. It holds no names or titles. A slate or project that was handed over keeps the id of the
account that had it before, until that account is deleted.

If the server stops while someone is being removed or is leaving, it finishes the rest by itself within about 20 minutes
of being back. Until a removal has ended their membership, they are still in the member list.

Two kinds of account are deleted with the removal: a student account a school made, with the slates it owns in the
team (for everyone, also the notes classmates added to them), and an account the team's invitation or its company directory made that nobody ever signed in to and that owns
nothing. An account from before Slatebox kept track of this always stays. The dialog says so, and that can't be undone.

Someone who was removed can be invited again with the same address. They sign in to the account they have and accept the
invitation from their account menu or the Team page. They come back as a new member: the slates that went
to the team's owner stay with the owner, and their role and slates that were shared with them by name don't come back. Where people can be in one team only, this
works for anyone who is in no team.

Someone in several teams can be turned off in one of them only, by its company directory or a school's roster. If that
team's single sign-on signed them in, it no longer does. They sign in for their other teams with a new password, a passkey,
Google, GitHub, Microsoft or an emailed link, unless one of those teams requires its own single sign-on: then only that one
works. Turned on again, the company's sign-on works for them as at a first time: it needs an address in the company's
verified domain that is still on their account. School-made student accounts keep the school's sign-on.

An account that a company's directory turned off is turned on again on Slatebox Cloud when it leaves its last team. On a
self-hosted server it stays off, and the dialog says so.

**Turn on, on a self-hosted server.** While a company directory (SCIM) is connected, it turns accounts on and off, and
Slatebox doesn't. Once no directory is connected any more, this server's administrator can: search for the person in Admin
and press **Turn on**. The person can sign in again. If they are still in a team, they are back in it and a paid seat
counts for them again; otherwise a seat counts only once they are in a team. Slates that were handed to somebody else when
the account was turned off stay with them. A student account is managed in its class and has no button. The activity log
says who turned the account on. If a directory is connected again later and still lists the person as turned off, the
directory wins: its next sync turns the account off again. An administrator's agent can do the same with
`accounts.turnedOff` and `accounts.turnOn`; the administrator agrees before anything changes.

A paid self-hosted server doesn't pay for someone who was removed
or left and is in no team, unless a team's project is shared with them by name.

**When someone leaves a team** and keeps their account, the team's slates in their trash move to the trash of the
person who takes over their other slates there, with the days each has left. A team's slate is restored by its owner
while they are in the team, or by the owner of its project. When its owner is out of the team, the team's owner can
restore it, and it is then theirs. Someone who opens a slate of a team they were in reads that they are no longer on
that team; nobody else is told that the slate exists.

The trash lists your own deleted slates and those deleted from projects you own. Restoring a teammate's slate
from your project gives it back to them.

### For agents

| Tool | exec | REST | Scope |
| --- | --- | --- | --- |
| `list_trash` | `slatebox.trash.list({})` | `GET /api/v1/trash` | `slates:read` |
| `restore_slate` | `slatebox.trash.restore({ shareId })` | `POST /api/v1/trash/{shareId}/restore` | `slates:delete` |
| `delete_slate_for_good` | `slatebox.trash.purge({ shareId })` | `DELETE /api/v1/trash/{shareId}` | Refused: a person only |
| `empty_trash` | `slatebox.trash.purgeAll({})` | `DELETE /api/v1/trash` | Refused: a person only |

Only a person can delete a slate for good or empty the trash, on the Trash page. `delete_slate_for_good` and
`empty_trash` are still listed, but every token gets 403 `person_required`, whatever its permissions and with or
without a confirmation: over MCP, exec, the API and the command line. An agent can move a slate to the trash
(`delete_slate`) and bring it back (`restore_slate`). `list_trash` answers `total`, how many slates are in the trash.

## Team invitations

Everyone you invited to your team shows on the **Team** page until they answer. **Resend invite** emails the invitation
again, and **Take back invitation** ends it. You see the name and address that were typed, nothing else about the person.

### For agents

- `teamInvitations.list`: who was invited and has not answered yet, each with an `invitationId`.
- `teamInvitations.resend`: emails that invitation again. It waits for the person's yes.
- `teamInvitations.takeBack`: ends that invitation. It waits for the person's yes.

An agent can do here what its person can in the team they are in now, and its access must include `team:invites`, which no
app gets unless it asks for it. An invitation that was answered or taken back answers `invitation_gone`.

An app acts only in the team its access was given in. If you move to another team, connect the app again there.

## How it works (for developers)

- `server/link-protection/guard.mjs`: the rule. A protected link's grant keeps `slateAccessPermissionId: 'NONE'`
  and its role under `guard: { role, password, expiresAt, stamp }`, so a door of the slate rule that does not
  know about protection lets nobody in through the link (fail closed). `openGuardedRows` gives the role back
  per person: before the end date, and for a password once they entered it.
- `server/link-protection/core.mjs`: `protect`, `gate` and `unlock`. The password is kept only as a salted
  scrypt hash in `slateLinkSecrets` (never on the grant, which the owner's browser is sent). Who entered it is
  kept in `slateLinkUnlocks` under the password's stamp, so a new password makes every earlier entry stale.
- The doors: `common/slate-open-role.mjs` (the canvas, the relay, presentations), `common/slate-access.js`
  (`canReadSlate`, `canCommentSlate`, `canEditSlate`), `methods/native-slate-save.mjs` (saves), guest admission
  (`methods/organizations.js`) and the team names a guest sees (`publications.js`).
- `server/trash/core.mjs` and `meteor.js`: the trash. A deleted slate moves from `slates` to `slateTrash`
  whole; what used to go at once (pictures, suggestions, sharing, comments, messages, what enterprise code kept)
  goes when it is deleted for good. The picture sweep reads `slateTrash`, so a picture on a slate in the trash
  is kept. A slate in the trash keeps its ids: `trash.lookup` answers `slates.open` for its address, a first
  save under its id or share id is refused (`trash.holds`), and a restore is refused (409 `share_id_taken`)
  if another slate has its share id. Deleting for good claims the row first (`purgingAt`, a 10-minute lease),
  so two servers never delete one slate twice, and a restore refuses a row being deleted (409 `being_deleted`).
- `server/link-protection/live-recheck.mjs`: what a person has open of a slate or a project asks the rule again when
  something its answer rests on changes and when a link ends, and stops when the answer is no: one watch for each
  person and slate, whatever they have open, and changes close together asked about once. Every half minute
  `regular-pass.mjs` and, for projects, `projects/project-prints.mjs` read together what all of it rests on, and
  only what changed since the last time is asked again. While the database is away nobody is asked; when only that
  reading fails, twice in a row, everyone it was for is. The relay's room token
  ends no later than a protected link's end date (`linkEnd` in `slate-open-role.mjs`).
- Activity log: `sharing.linkProtected`, `slate.deleted` (to the trash), `slate.restored`, `slate.purged`.
- Tests: `scripts/link-protection.test.mjs` and `scripts/slate-trash.test.mjs` (in `npm run test:slate-operations`).

Version history and its retention are not part of this.
