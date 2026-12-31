# Reporting a slate

People can report a slate somebody else made, and block its owner. An administrator of the server looks and decides.
It is **off until you turn it on**: `public.slateReports.on: true` in the settings. While it is off nothing of it shows and
nothing is stored.

Before you turn it on, know who looks at the queue, and what the law where you are asks of you when a child is at risk.

## For people

- **Report this slate** is the last line of the slate's menu, for everyone who can open it, guests and phones too. It is not
  there for the slate's owner or their team. A public slate, an embed and a published presentation have a small **Report**
  beside "Made with Slatebox".
- The form asks what is wrong, and for a few words if you like. **Also block this person** closes their slates to you and
  yours to them, and stops their invitations and mentions. They are not told. **Profile** lists whom you blocked, by the
  slate it was about, with Undo.
- Whoever made the slate never learns who reported it.
- In a class, the teacher sees reports of their students' slates on **Classes**, and says it is fine or deletes the slate.

## What closes a slate before a person has looked

- Three independent people report it within seven days. Only saved accounts with a confirmed address count, at least seven
  days old when they reported. People who share an account, a network, a team or a company's email domain count as one, and
  somebody whose reports keep being turned down stops counting. People whose address
  the server can't tell (on an office's own network, or behind a proxy it was not told about with `HTTP_FORWARDED_COUNT`)
  also count as one. Every other report still waits in the queue.
- Somebody says a child is at risk. One saved account that counts closes at most two slates in 24 hours this way, and at most one
  of the same owner. A guest or a newer account closes one, one of the same owner whoever says it, and one from the same network.
  A report past that closes nothing: it goes to the top of the queue.
- One report of harm, from an account that counts, about a public slate whose words the course policy blocks.

A slate that a person found fine is not closed by itself again for 30 days while it stays the same.

Closed, the slate opens for nobody: not the page, an embed, a drawing of it, a download, its presentation, a link preview, the
API, an agent or the library. Its owner and whoever could open it see "This slate is being checked." Nothing is deleted.

**Pictures and files on it still open at their own address while it is only closed.** Someone who saved that long address before,
or a page that shows the picture from there, still gets it. They close when an administrator chooses Remove.

## For administrators

**Admin**, **Library review**, **Reported slates**. Look at it draws the slate, lists its photos and files (the
drawing leaves them out; each opens only when you choose it, and one from another site says which), and lists every word on it, also what the picture does not show, such as
instructions hidden for agents. What an agent suggested and nobody kept yet comes first, under
its own heading. Then:

| Choice | What it does |
| --- | --- |
| **Restore**, or **Nothing wrong** | It opens again just as it was, with its sharing, comments and versions |
| **Remove** | It stays closed, its owner reads the reason you chose, and the pictures and files only this slate used stop opening at once. You can bring the slate back for 30 days, with all of them. Then it is deleted for good |
| **Remove and suspend the account** | The owner is signed out everywhere and can't sign in. Restore can undo both, but apps they connected are disconnected and stay so. Never a student or an administrator |

You get a notification and an email at once for harm, for anything sexual, and whenever a slate closes: one for a slate until
you decide, however many people report it. After three of them in an hour, the rest come as one message an hour that says how
many more slates wait. Everything else comes in one email a day. The queue has every report either way, in this order: open to
people while somebody says a child is at risk, closed, urgent, reported again after a restore, the rest. Nothing is sent to
Slatebox from a self-hosted server.

### What Remove closes, and what it can't

At once: uploads, pictures an agent made, files on the slate, its versions, its suggestions, its presentations and what was hidden with
it in the library, the picture its link showed, and its presentations' share pictures. Each file is set aside under a random name
that nobody is told, so its own address answers nothing. Restore puts it back at the same address. When the slate is deleted for
good, after 30 days or with its owner's account, the files are deleted within the hour.

A file that something else uses is kept where it is: another slate, a copy somebody made, a library item somebody else has. It is
looked at again once a day until the slate is deleted for good. If the file store fails, it is tried again every hour.

Two removed slates that name the same file: it stays set aside until neither is removed any more, and comes back with the first
one that is brought back. What decides is the moment a file is set aside: what names it by then keeps it where it is. An address
written into a slate, a version or a presentation later doesn't open the file again and doesn't keep it; it goes with the removed
slate.

Not reached: a copy somebody saved, or another service that keeps a preview it fetched; an old picture of the slate that nothing
names any more; and uploads from before 2026 that kept their original file name. A cache in front of the file store may serve
a file for up to a day if the server can't tell it to stop.

## Settings

`public.slateReports.on` is the switch. The limits are in `slateReports`, each optional; a wrong value stops the start.
The first start with it on makes 12 indexes, one of them on a collection already in use (`libraryItems`), by one server and beside
the start. Off, none of them is made.

| Setting | Default | Meaning |
| --- | --- | --- |
| `hideReporters`, `hideDays` | 3, 7 | This many independent people within this many days close a slate |
| `accountDays` | 7 | How old an account is before its reports count |
| `turnedDown`, `turnedDownDays` | 3, 90 | After this many reports turned down in these days, a person's reports stop counting |
| `quietDays` | 30 | How long an unchanged slate a person found fine is not closed by itself |
| `childHides` | `anyone` | Who closes a slate at once by saying a child is at risk: `anyone`, `established` or `nobody` |
| `childHidesADay` | 10 | How many slates in 24 hours that may close here for guests and new accounts |
| `keepMonths` | 12 | How long reports and decisions are kept after the decision |
| `mailTo` | empty | Where the administrators' email goes. Empty: `metering.alertEmail` |

## What is kept

A report: the slate and its version, the reason, the words, when, the account, and one-way hashes of the network address, which
go after 28 days. Reports and decisions go 12 months after the decision. A block stays until it is undone or one of the two
accounts is deleted. A person who deletes their account leaves their reports behind with nothing that says whose they were.

When a slate is deleted for good, or its owner's account is, the reports and the decision stay their 12 months without the slate's
name, its address or the owner's account. A slate that waits for a decision while its owner deletes the account keeps all three
until someone decides, 30 days at most.

For 24 hours after somebody closes a slate by saying a child is at risk, a short list keeps who did and whose slate it was, for the
limit above.

## Presentations and previews

A published presentation is a record of its own and stays when its slate is closed, removed or deleted for good. So everything that
looks one up has to look at the slate too. The places, all closed with it:

| Place | How |
| --- | --- |
| `/present/<id>` and its page's title and picture, its preview in Slack, `/embed`, oEmbed, a shared link (`/s/<id>`) and its files, search engines' listing | Read the slate first |
| The API, MCP, `exec`, exports of a presentation, the library, copies, LTI | Read the slate first |
| A person's own version of the presentation: played, listed or opened to edit | `slateIsGone` (`server/slate-reports/gone.js`) |
| What goes with a student or a class, said before it is deleted | Opens none. Whoever deletes reads the titles of their own and how many others made, a closed slate's too, since those go along |
| Whose look a slate and its presentation wear (`server/teams/look-team.js`) | Opens none. It is handed the slate as it was read, and reads only which team the presentation was made in |

Courses open by their own record. A course's slate can't be reported here; the course has its own report.

## In the code

`server/slate-reports/core.mjs` (the rules), `files.mjs` (what Remove deletes), `meteor.js` (this server), `server/blocks` (who is kept apart),
`server/trash/core.mjs` (`checking`: a closed slate waits in the trash's store, out of the slates collection, so every door
that reads slates finds none), `imports/api/common/slate-reports` (words, reasons, limits). `confirmHarmful` in `meteor.js` is
the one place for an automatic look at a reported slate, and `slateReports.queue` for a slate nobody reported: it only puts
it in the queue and can never close it. No model reads a slate today.
