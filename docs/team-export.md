# Team export format (version 5)

Team settings › Export your team writes one file: the team's slates with what hangs off them, its
people, files and settings. It does not hold everything a team has (see
[What stays behind](#what-stays-behind)). Any up-to-date Slatebox server imports it (Admin tools › Import a team export, or the `teamImports.*` actions). The format
is open: this page describes every part of it. The code is `web/app/server/team-export/`.

## What stays behind

No file holds these. They stay on the server the team came from, so keep it until you no longer need them:

- What people answered in a quiz, their course progress and their certificates.
- Projects and folders, and who they are shared with.
- Recipes, integrations and synced cards.
- Classes, class lists and assignments.
- Sign-offs, votes, recorded walkthroughs and slates in the trash.
- Chat on slates, call transcripts and the activity log.
- Links that anyone can open without an account: make them again where the team goes.
- Icon packs and single sign-on setup.
- Courses, recipes and integrations you published in the library.
- Pictures used only in older versions of a slate. Those versions still point at the old server.

## The file

- **Lines.** The content is NDJSON: one JSON object per line, in the order below.
- **Compression.** The lines are always gzipped.
- **Encryption.** When the person gives a passphrase (Team settings always asks for one), the
  gzip stream is encrypted:
  - Header (49 bytes): `SBXTEAM\x02`, then the key-derivation id (`1` = scrypt) and log2 N (15),
    a 16-byte random salt, a 7-byte random nonce prefix, and a 16-byte key check
    (HMAC-SHA256 of the key over `"slatebox team export key check"` and the header so far).
  - Key: scrypt(passphrase NFKC, salt, N, r = 8, p = 1), 32 bytes.
  - A passphrase is 12 to 1,024 characters. One that encrypts a file may not start or end with
    white space or hold control characters, so it can always be typed and sent back to import.
  - Frames: a 1-byte last flag, a 4-byte big-endian length, then AES-256-GCM ciphertext and
    its 16-byte tag. Each frame holds up to 64 KiB. The nonce is the prefix, the frame number
    (4 bytes, big-endian) and the last flag. Every frame authenticates the whole header.
  - What this catches: a reordered, dropped, cut-off or moved frame fails to decrypt. A wrong
    passphrase fails the key check.
- **Integrity.** The last line carries:
  - the SHA-256 of every earlier line (each with its newline);
  - the line count;
  - when the server has a signing key, an Ed25519 signature of that digest, with the public
    key and its fingerprint (first 32 hex characters of the SHA-256 of the SPKI DER).

## Lines

| Line | Holds |
|---|---|
| `{"t":"head"}` | `format: "slatebox-team-export"`, `version` (5 when the file holds [lines a presentation keeps from its visitors](#lines-a-presentation-keeps-from-its-visitors) or a link with a password or an end date, 4 when it holds quiz results, 3 when it holds quiz answers, else 2), `results` and `quizAnswers` (`included`; `needs_passphrase`: left out because the file is not encrypted; `update_command` (`results` only): left out for an older `slatebox` command; `none`: there are none), `createdAt`, `source {instance, name, team}`, `encrypted`, `classMarks` (true: a slate or library item with no `pictureSearch` may have pictures looked for by its words) |
| `{"t":"doc","s":"team"}` | `_id`, `name`, `createdOn`, `classes` (it holds a teacher's classes), `students: false` (checked: no student accounts) |
| `{"t":"doc","s":"members"}` | one per person: `_id`, `email`, `emailVerified`, `firstName`, `lastName`, `owner`, `roles` (team claims), `createdAt` |
| `{"t":"doc","s":"index"}` | `slates: [{id, shareId}]` for every slate that follows |
| `{"t":"file"}` + `{"t":"chunk"}`… | an uploaded file the slates, the brand kit, the presentations or the library items use: `id`, `url`, `ext`, `size`, `sha256`; then its bytes as base64 in chunks of up to 512 KiB |
| `{"t":"doc","s":"slates","h":…}` | a slate, with its boards, smart components and board rules; `h` is its content hash (below) |
| `{"t":"doc","s":"results"}` | one submitted quiz attempt of a person in the team: `slateId`, `boardId`, `personId`, `n` (which attempt), `score`, `max`, `via`, `submittedAt`. Never what they answered. Only in an encrypted file |
| `{"t":"doc","s":"quizAnswers"}` | the answers of one quiz: `slateId`, `boardId`, `answers {name: {keyRef: answer}}`. The name is the board's id, or the component's (`learn.componentId`) on a published course's slate. Only in an encrypted file |
| `{"t":"doc","s":"versions"}` | up to 20 recent saved versions per slate; `snapshot` is the whole slate as it was, as one JSON string |
| `{"t":"doc","s":"events"}` | up to 500 event-log rows per slate from the last 90 days |
| `{"t":"doc","s":"comments"}` | comments on the slates |
| `{"t":"doc","s":"presentations"}` | presentations of the slates; one published and changed since has `publishedAs`: `words`, and `kept`, what its visitors play. Where a line has no room for both, the change is a line of its own, published nowhere, with `changesOf` and a name that ends in "(latest changes)"; the import's report names it |
| `{"t":"doc","s":"heldWords"}` | what one presentation keeps from its visitors: `presentationId`, `heldWords {ids, words}`, `beforeStyle {id, style, direction, viewpoints, steps}` |
| `{"t":"doc","s":"presentationChats"}` | the conversations that made them |
| `{"t":"doc","s":"links"}` | `slateId`, `type` (private, unlisted, public), `userId` (or null for the published link), `role` |
| `{"t":"doc","s":"settings"}` | team settings such as branding |
| `{"t":"doc","s":"ai"}` | `connections [{name, provider, baseUrl, model, hadKey}]`, `use` (which connection each feature uses) |
| `{"t":"doc","s":"tokens"}` | `userId`, `name`, `scopes`, `createdAt`, `revoked` |
| `{"t":"doc","s":"library"}` | a shared-library item a member wrote: `_id`, `kind`, `authorId`, `title`, `summary`, `description`, `category`, `synonyms`, `status`, `sourceShareId`, `content` (the published version, else the one waiting for review, else the draft). Built-in items never travel |
| `{"t":"skip"}` | something left out: `s` its section, `id`, `reason` (`another_team`, a file another team uploaded; `missing`; `too_large`) and, for a slate, a presentation, a library item or a person, `name` |
| `{"t":"end"}` | `lines`, `bytes`, `counts`, `digest`, `signer {alg, publicKey, fingerprint, signature}` |

**Never in a file:** passwords and their hashes, sessions and sign-in links, API, MCP and exec token
secrets, hashes or prefixes, AI and call keys or their ciphers, published-link keys, and payment,
wallet and meter records. These fields are removed wherever they appear (`format.mjs` `scrubSecrets`).

**What counts as the team's:**
- the team document;
- the people whose team it is (never guests);
- the slates whose team it is, and what belongs to those slates;
- a file a member uploaded, or a picture of one of the team's slates;
- a file the team's slates, brand kit, presentations or library items use whose uploader has no
  account on the server any more;
- the library items its members wrote.

A slate that shows another team's file keeps that file's address, and the file is not copied. A cut-out photo brings the
photo it was made from, so **Put the original back** works on the new server too.

**Content hash:** the SHA-256 of the slate's canonical JSON (keys sorted). These are left out:
- its ids (including the share address its options repeat), owner, team, dates, revision,
  visibility, search and directory flags.

An importer also takes the hash of a slate whose options' share address was hashed with it.

Two kinds of address are replaced before hashing:
- files are named `sbx-file:<sha256>`;
- links to other slates become `/canvas/*`.

So a slate whose files and links moved to new addresses still hashes the same.

## Quiz answers

The answers of a graded quiz are kept apart from its slate ([knowledge checks](knowledge-checks.md)): only people
who may edit the slate can read them, never someone taking the quiz. They move with the team, and stay that private:

- **Who.** Only a team admin who may export the whole team, as for every export.
- **Only in an encrypted file.** Without a passphrase they are left out. `team.export` says how many quizzes that
  affects (`quizAnswers`, `quizAnswersNote`), and the import report says why (`quizAnswers: "needs_passphrase"`). To
  get them, export the team again with a passphrase.
- **On arrival** each answer is read against its own question, then kept apart from the slate again. One that does not
  fit is left out and listed (`answer_does_not_fit`). The report counts the quizzes that still need an answer
  (`quizzesWithoutAnswers`, in all and for each slate) and never shows one. Discarding the import deletes the answers.
- **Older servers.** A file with quiz answers is version 3. A server that reads only version 2 refuses it before it
  writes anything, and asks to be updated first. A team with no quiz answers still gets a version 2 file.

What a quiz holds back on the slate itself, a hidden note or the reason beside a question, is part of the slate and is in every
file, encrypted or not. Slates that are sent again after a move bring their quiz answers too, but only of slates the sender may change, and never anybody's score.

The quiz's rules arrive switched off, like every board's: open the slate and type "Turn the rules back on" to Slatebox.

**When a file from an older server brings a quiz without its answers:**

1. On the old server, ask an agent connected to Slatebox for the quiz's answers (`get_check_key`, `learn.getKey`).
   It needs someone who can edit the slate.
2. On the new server, ask your agent to set the same answers (`set_check_key`, `learn.setKey`).
3. Open the slate there and type "Turn the rules back on" to Slatebox.

### Quiz results

The scores of people in the team move with it: the quiz, the score, which attempt it was and when. What a person
answered stays on the old server, because it is theirs alone.

The scores of a guest, of someone who was turned off and of someone a school's roster lists as a student stay on the old server too,
whatever account they used. When a school's list lets go of a former student, 30 days after they left it, what they took until then
stays too. Slatebox can't tell for a student whose list let go of them before this release. `team.export` counts what stays
(`staysBehind`).

Scores that came here with an earlier move go along when the team moves on, once their person accepted them, and still say which
server they first came from. When the same team is moved twice, each score is shown once.

- **Only in an encrypted file**, like quiz answers. `team.export` says how many can move (`results`, `resultsNote`), and the
  import report says why none came (`results: "needs_passphrase"`). Such a file is version 4; an older server refuses it.
- **Only when the passphrase is kept apart from the file.** `slatebox` 0.9.4 and older write it next to the file, so for them the
  server leaves the scores out, moves everything else, and the import report says `results: "update_command"`. Newer versions
  say `Slatebox-Passphrase-Kept: apart` when they download the file. A script that keeps the two apart may say the same. The
  app's own export page and a move from the app need nothing.
- **Only for the person they belong to.** Each result waits for the person it is about. They see it on their profile once they
  accept the invitation with that address confirmed. The app shows it to nobody else: not the mover, an administrator or a slate's
  editors. Whoever has the file and its passphrase can read everyone's quiz scores.
  - Each result keeps the address it came for, and that address decides whose it is, whatever changes on the account later.
  - Whoever accepts the emailed invitation has them, also when their account has another address by then: the invitation went to
    the address they came for. A link handed over on a server without email proves no address, so there they wait.
  - The mover gets the results for any address confirmed on their account. For another one (theirs but not confirmed, or the owner's
    when they took the owner's place), none is deleted: the results wait with the mover's account until that address is confirmed on it, for
    12 months at most, and nobody is shown them. How many is said before the move goes live (`yourPlace.says`) and after
    (`seats.scoresWait`), and to somebody who joins by a link (`scoresWait`). A server that sends no email can't confirm an address:
    there they go on waiting until it can.
- **Theirs to delete.** On their profile, one by one or all at once. The invitation email links to a page that does the same
  without an account, until they accept. Anyone with the link can use it. Its token is after the `#`, so no server log holds it,
  and it is taken off the address bar. Deleting here changes nothing on the old server,
  so a second move from there brings a deleted result again.
- **Never more than a score.** The file could have been edited, so a moved result does not count as an attempt here, toward a
  course or toward a certificate.
- **Deleted after 12 months** when the person does not accept. The 12 months start with their first invitation, or with the move
  when nobody invited them. A second invitation does not start them over.
- They also go with the slate, with the account and when the import is discarded. Taking somebody out of the team before they
  accept deletes theirs, and the dialog says so first.
- **At most 200 for one quiz and 2,000 in all for one person.** The import report lists what was left out (`too_many`).

## Lines a presentation keeps from its visitors

A board can hide a note until somebody answers. While it does, a published presentation goes out without the lines that give that note
away, and the server keeps those lines beside the presentation for its owner. They move in a section of their own (`heldWords`), one
record for each presentation that has any:

- **`heldWords`**: `ids`, the notes that were hidden, and `words`, the presentation's fields with every line.
- **`beforeStyle`**: the presentation's look before its first style, which "Revert to original" brings back.
- **On arrival** they are kept beside the presentation again, where no page reads them. Once no board hides the note any more, the owner
  has every line back in the presentation. Visitors get them when the owner publishes the presentation again.
- **Encrypted or not.** They are in a file without a passphrase too: the presentation's slate is in the same file, with the hidden note.
- **Older servers.** Such a file is version 5. A server that reads only older versions refuses it before it writes anything, and
  asks to be updated first. A team with no such presentation still gets the older version.

## Limits

| What | Limit |
|---|---|
| Whole file, uncompressed | 10 GB |
| One slate | 15 MB |
| One file | 50 MB |
| Any other record | 2 MB |
| People | 2,000 |
| Slates | 20,000 |

The reader enforces the same limits while it decompresses. A file that expands past them is refused.

## Versions

A server reads every version from the oldest it supports (2) up to the newest it writes (5). It writes the oldest version
that holds the team: 3 only with quiz answers, 4 only with quiz results, 5 only with lines a presentation keeps from its visitors. A
change an older reader can skip safely keeps the version. A file from a newer server, or with a section the
server does not know, is refused with "update this server to the latest Slatebox, then import it
again" (`version_unknown`, `section_unknown`). A file older than the server reads is refused with
`version_too_old`. Slatebox Cloud is updated first, so it reads files from any older server.

Files exported by 2.71.0 up to 2.82.0 aren't read whole by servers older than 2.71.0: slates are left out. Update that
server first, or export the team again with a newer one.

**The rule for anything new:** what a page must not show travels in a section an older server refuses, never as an extra field
of a row. An older server would store such a field with the row and send it to its pages.

## Teams with student accounts

A team with student accounts, or with accounts made by a school's roster, can't be moved yet. Neither end takes it, and
nothing is written first (409 `student_accounts`):

- **Export and move:** refused before a file is made and before anything is paid. So is a team that holds slates of a
  student who has left it.
- **Import:** a file from an older server doesn't say whether it was checked. It is refused when its team held classes,
  or when a person in it has neither an address nor a role. Update that server and export again.
- **An import already waiting** is asked the same when someone confirms it. It can still be discarded.

The slates stay where they are. The school's own data export is on the Classes page of the server the team is on: Export
everything, on the school's roster. A class team without student accounts moves like any other.

## Import

The file is treated as hostile.

- **New ids.** Every document gets a new id, and every slate a new share address.
  `teamImportMap {importId, section, sourceId, newId}` is the only link back to the source.
- **Ownership.** Nothing is looked up or overwritten by a source id. Owners and teams are set by
  the importer.
- **Hidden team.** The import makes a new hidden team (`hidden: true` until it is confirmed). Only
  administrators see it, in Admin tools › Import a team export. The team is published to no one, and the
  administrators' user search leaves out its people. (Limiting it to named administrators comes
  with the move to Cloud.)
- **People** become placeholders:
  - no sign-in and no email address an account could be found by;
  - roles of that team only.
  - A person record with sign-in secrets, a server-wide role or unknown fields is refused.
- **Slates:**
  - Slates arrive private. Their visibility comes back when the import is confirmed.
  - A slate, a version, a comment and a presentation bring the fields this server knows, each in
    its shape. Any other field is left out and counted in the import's report.
  - Template and directory flags are dropped.
  - Board rules arrive switched off, and the report says how many. Two kinds stay on: a rule that
    hides notes until somebody answers, and one that locks cards in place. To switch a board's rules on,
    open its slate and type "Turn the rules back on" to Slatebox.
  - A quiz's answers are kept apart from its slate ([Quiz answers](#quiz-answers)). The report says how many quizzes
    arrived without them.
  - Links between imported slates open them on this server, and links to imported files its own copies.
    A link to a slate that was left out keeps its address, so it opens the slate on the server it came
    from. This holds for a slate's canvas, presentation and embed address, wherever it stands: a note's
    link or words, a board's card, a comment, a presentation, a version. Links to other sites stay as
    they are. So does a link made in the Share window: its key isn't in the file, so it opens the slate
    on the server it came from. A file that doesn't say which server that was changes no link, and the
    report says so.
  - Versions are read as slates: the ids and links inside them are rewritten, and each names its
    new slate and share address. Restoring a version keeps the open slate's own id and share
    address.
- **Files** are checked by their first bytes, their size and their hash.
- **Published links** get new keys.
- **Links with a password or an end date** do not move, and neither does the password: the file holds only that the link gives
  no role (`role: "NONE"`), as for a link that was turned off. A file can't say which it was, so an unlisted slate with such a
  link arrives private. Its owner, the team's admins and the people named on it have it as before. The report counts them
  (`links.closed`) and marks each slate (`slates[].linkClosed`), and the page names them: make the link again in the slate's
  Share window, with its password or end date. A file with a password or an end date in it is version 5, so a server that would
  open such a slate refuses it and asks to be updated first.
- **AI connections** arrive without keys, and only when their address is public (HTTPS, not
  localhost, not a private or link-local address).
- **Tokens** are never made. The report lists them to make again.
- **Library items** arrive as their authors' drafts while the import is pending. On confirm, each
  is sent to the receiving server's review queue as its author's submission (version 1, source
  `move`). Nothing reaches that server's library until its own review approves it. The report
  lists each with the status it had; the confirm answers `library.submitted`.
- **Event log.** The event log starts again: the source's events stay in the file.
- **Failure.** A refused file removes everything the import wrote.
- **Confirm or discard.** Confirm makes the team live. Discard deletes everything the import wrote.
- **Invitations.** With "invite", confirm emails each person whose address the source had
  verified and no account here uses, in any letter case. The answer lists:
  - `asked`: addresses an account here already uses. That account gets an invitation to join
    instead (`/team-move/join`, 14 days, used once, stored by hash). Signed in as that account, in
    no team or already in that team, the person accepts (`teamMove.join`) and takes the
    placeholder's seat. Nothing changes for them until they do. `joined` lists those who accepted.
  - `needsConsent`: addresses no invitation could go to (two accounts share it in different
    letter case). That person has to agree to move.
  - `unverified`: addresses the source had not verified. An administrator checks each one and
    invites it with `teamImports.invite` (Admin tools shows a button per address).
  - `turnedOff`: people who were turned off in the old team. Invite one the same way if you want them here.
  - `mailDisabled`: how many got nothing, because this server sends no email. An invitation asked
    for after the confirm (`teamMove.invite`, `teamImports.invite`) then answers with a `link`
    (14 days, once, stored by hash) to hand over. It works for the account that has the address, or
    for whoever signs up with it. The address does not count as confirmed because of it.
  - People who are not invited stay placeholders. Team pages show them as "Not yet invited".
- **Unconfirmed imports.** An import still pending after 14 days is discarded.
- **A server that stops in the middle.** Work on an import says every 20 seconds that it goes on; after two minutes of silence
  it has stopped (`stopped: true`).
  - While the file is read (`running`): discard it at any time, or upload the file again once it has stopped. What it had
    written is deleted.
  - On its way live (`confirming`): confirm it again. It goes on from where it stopped and ends the same as in one go; nobody
    is invited twice, except the one person whose email was on its way at that moment. A new team is visible only once its
    owner is in it. It can be discarded only while nothing of it is live. When an error stopped it (`409 move_stopped`), it can
    be confirmed again at once.

A file whose head has no `turnedOff: true` was made by an older server and doesn't say who was turned off. The report says so before
a move goes live: update that server and export the team again if somebody was.

**People you turned off** (their account, their place in the team, or by your company's sign-in) come with their work, in
their name and without a role. No invitation goes to them, now or when you send the invitations again. The report names them,
and you can invite each one yourself. Someone who has left the team altogether is not in the file: their slates go to the
team's owner. A file is a picture of the day it was made, so export again after you change who is in the team.

## Moves

A move is an import that the team's own owner makes, without an administrator of the receiving
server. Use it to move a team from your own server to Slatebox Cloud, or back
(`npx slatebox migrate --to cloud`, `npx slatebox import --from cloud`).

- **Who.** A signed-in person who owns their team on the receiving server, or who is in no team
  yet. Only they can read, confirm or discard their move. One move waits at a time.
- **Where it lands.** In no team, the moved team becomes theirs. As a team owner, it joins their
  team.
- **Pending.** The archive lands in the same hidden team as an import, with the same checks.
- **Confirm (`teamMove.confirm`):**
  - The mover takes the seat of the moved person with an address they have verified here (any of
    theirs), if the source had verified it too. Only if none of their addresses, verified or not, is anybody
    else's in the team do they take the moved owner's. Otherwise they take no seat. Slates, comments,
    presentations and library drafts of the seat become theirs. `yourPlace` in `teamMove.get` says
    which it will be, before the confirm.
  - In no team, the mover is the new team's owner and admin whichever seat they take, or none. A
    seat that waits makes nobody an owner.
  - Into a team, a moved person's seat goes to the member of that team who has verified the same
    address, if the source had verified it too. Any other seat keeps its slates and the rest, and
    waits until its person accepts an invitation. The team's own brand kit, agent choices and connection names are kept;
    the moved ones are used only where the team has none.
  - Into a team, everybody who comes is a member: the roles of the old team stay behind. The report's `note` and `seats.note`
    name who had which role, so the mover can give it on the team page. A move that makes a new team keeps the roles.
  - `seats.waiting` names everybody who waits, and why; `seats.note` says what that means. The
    command and Move to Slatebox Cloud show both, with the way to invite one address
    (`npx slatebox migrate invite <move id> --email <address> --to cloud`).
  - Nobody else gets an account they can sign in to. With `invite`, the other people whose
    address the source had verified get the email to claim their placeholder (or, with an
    account here, the invitation to join), as for an import.
  - Library items go to the review queue, as for an import.
- **Invite later (`teamMove.invite`).** After the confirm, the mover invites everyone nobody
  invited yet, or one address they checked (`email`).
- **The same archive twice** (same digest, same person) answers with the first move, and the
  second copy is removed.
- **No staff review.** Nobody at the receiving server reviews a move. Instead:
  - A move holds at most 2 GB uncompressed, and the archive gets every check an import gets.
  - A person starts at most 3 moves a day (`429 move_limit`), counted when the address is asked
    for and again at upload.
  - Each step is written to the administrators' audit trail (`audit`: `team-move-uploaded`,
    `-confirmed`, `-discarded`, `-invited`, `-joined`, `-limit`). Admin tools › Import a team
    export lists moves with who moved each (`kind: "move"`, `movedBy`).

## Signing in for a move

On Slatebox Cloud, `npx slatebox migrate` and `import --from cloud` sign in with a device code
(RFC 8628, client `slatebox-cli`, scope `team:export team:move`). The consent page is titled
"Move your team". The token (`sbo_`) lasts an hour, has no refresh token, and is bound to the
resource `/api/v1/team/moves`: `/api/v1` takes it for `team.export` and `teamMove.*` only, and
answers `403 token_not_for_this` for anything else. It never works on `/mcp`. A personal access
token with the same two permissions (`SLATEBOX_CLOUD_TOKEN`) still works for scripts.

## A move started from a self-hosted server

A self-hosted server's administrator can move their team from the app itself (the header's
**Move to Cloud**; `web/app/server/selfhost-options`). The server
plays the CLI's part: it signs in to Slatebox Cloud with a device code as client `slatebox-server`
("Your Slatebox server", purpose `move`: the same scopes, resource and hour as above; a Cloud that
does not know that client yet is asked as `slatebox-cli`), writes the export in-process and streams
it to the move's upload address, encrypted with a random passphrase it then forgets. It compares
the archive's end counts with Cloud's report section by section, and confirms only when the
administrator says so. The token is kept in memory only: after a restart, or after its hour, the
move asks for a new sign-in and goes on from the step that stopped (an uploaded move is never sent
twice). Writes carry the flow's own Idempotency-Keys, so a retried confirm is one confirm.

**Slates that were left out** can be sent again from the same place, once the move is live. When the
server knows every slate that was left out, all of them are ticked; a move that recorded only the
first 20 gives a list of the team's slates to pick from, and a slate that is there already then comes
a second time. The list holds only slates the administrator can open, and that is asked again when
they are sent. At most 500 go at a time, with their files, versions, comments and presentations and
nothing else of the team. They go into the team the move made, for the account that moved it: another
account is refused, nobody is invited and nothing is paid. Links to them on slates that moved earlier
still open the copy on this server. An administrator whose move didn't name what it left out gets one
notice in the app, and closing it is final.

## Addresses

`team.export` and `teamImports.start` return a one-time address:
- an export address lasts 15 minutes;
- an import address lasts 1 hour.

Each address works once, only for the person it was issued to, and is stored by its hash.

- `POST /team-transfer/export/<ticket>`: the file.
  - The passphrase goes in the form or JSON field `passphrase`, or in a header (below).
  - With no passphrase, the file is signed but not encrypted, and holds no quiz answers or scores.
- `POST /team-transfer/import/<ticket>`: send the file as `application/octet-stream`.
  - The passphrase goes in a header (below).
  - The answer is the import report.
- `POST /team-transfer/move/<ticket>` (from `teamMove.start`, 1 hour): the same for a move. It
  answers 201 with the report, or 200 with the first move when this archive was moved already.

**Passphrase headers:**
- `Slatebox-Export-Passphrase-Base64`: base64url of the passphrase's UTF-8 bytes. Use it for any
  passphrase; a header cannot carry text that is not ASCII.
- `Slatebox-Export-Passphrase`: the passphrase as it is, for a plain ASCII passphrase.
- When both are sent, the base64 header is used.

**Token scopes:**
- `team:export` lets a token export (a team admin's token).
- `team:import` lets a token import, list, read, confirm, invite and discard imports (an
  administrator's token).
- `team:move` lets a token start, list, read, confirm, invite for and discard its person's own moves. Exec
  scripts cannot call these: a script cannot send an archive.
