# Signed-off diagram versions

A signed-off version is a slate that a person reviewed and marked as reviewed. Slatebox freezes
that version and keeps a record of the review. Auditors ask for this record: who reviewed the
diagram, when, what they checked, and proof that the file they see is the one that was reviewed.

Signed-off versions are free for everyone, on Slatebox Cloud and on a self-hosted server.

## Mark a version as reviewed

1. Open the slate menu (the cog beside the slate's name), then **Versions and sign-off**, and choose
   **Mark as reviewed**.
2. Write a review note: what you checked and why this version is right. The note is required.
3. Add links the version comes from, if you have them: a commit, a pull request, a ticket. Commit
   links on the slate's notes are added for you (recipes link their notes to the commit they came
   from).
4. If the save log cannot tell whether you changed the slate yourself, the dialog says so and offers
   a statement you may tick: "I made no changes since the last sign-off." It is optional.
5. Choose **Sign off this version**.

You sign off the slate as it is saved now. If the slate changes while the dialog is open, Slatebox
asks you to look again.

Who can sign off: people who can edit the slate, and people in the slate's team who can open it
(for example a security lead with view access). Guests cannot. Agents and access tokens cannot
either: a sign-off is a person's review.

## What the record holds

- the reviewer's name (their profile name, never their email address). A student's name is only for the slate's team:
  anyone else reads "A student", also after the student's account is deleted (for an account deleted before this rule, in
  December 2026, others may still read the name);
- the date and time;
- the review note and the source links;
- the slate's revision, and the SHA-256 hash of the version's canonical JSON;
- who saved the slate since its last sign-off (someone outside the slate's team reads how many people,
  not who);
- **Own change**: whether the reviewer also changed the slate since its last sign-off (see below);
- the reviewer's own statement that they made no changes, when they made one;
- for an imported diagram, the file's name and its SHA-256 hash.

The hash covers the slate's notes, lines and name, and the security properties of its notes and
lines (what each part is, the data it holds, encryption in transit and at rest, and sign-in; see
[Security architecture](security-architecture.md)). A change to any of them makes a different
version.

What is signed is everything a person can read on the slate, with one exception: questions people sent from
their phones (Join by phone), because a round's words are deleted a day after it ends and a record is kept for
years. The results of a poll or a rating are part of it, as counts.

- Only a question as Slatebox itself drew it is left out. Once somebody writes in it, puts a picture or a link
  on it or draws a line to it, it is signed like any other note. So is a question on a copy of the slate.
- **Mark as reviewed** says how many are left out before you sign. So do the record (`leftOut.questions`, and
  `canonicalVersion` 2), its public page, the PDF and the bundle.
- The signed file holds a seal of the whole slate, those questions included and without their words. When any of
  them is changed, moved, added or taken off afterwards, the slate counts as changed since the sign-off.
- A version signed off before this rule keeps the questions it was signed with.

Each record is chained to the slate's earlier sign-offs: its hash covers the hash of the one
before. A record that was changed, or removed from between two others, breaks the chain, and
Versions and the check page say so. Each sign-off is also written to the activity log as
`diagram.attested`, with the record's id, hash, place in the chain (`seq`) and chain hash (Team
settings › Activity log, where your plan includes it). The chain is checked against the newest of
those entries too, so a sign-off removed from the end, or every record written again, breaks it.
That check needs the activity log entry: on Slatebox Cloud a slate in a team has one; a personal
slate does not. The oldest record may be missing only when it could have expired.

### Own change

The record gives one of three answers. They are about what is on the slate, not who may open or copy
it: changing only the sharing settings is not an own change.

- **Yes** (**Reviewed own change** in Versions): the save log names the reviewer, by hand or through
  their own agent. An auditor may ask for a second reviewer.
- **No**: nothing changed since the last sign-off, or every save since then was made by someone
  else's agent working on the slate itself, or by the server's own upkeep. On a first sign-off, the
  save log must also go back to the slate's creation as a new slate.
- **Could not be confirmed**: everything else. When people edit together, one person's save can carry
  a change another person just made. The same goes for copies, imports and library items, a shape from
  the shape library, the team's brand kit, an agent's undo or redo, workshops, revealed private ideas
  and Join by phone answers, the course's text in a group exercise, synced cards, Slatebox Live,
  recipes, connectors and @Slatebox tasks, which can bring in other people's work, for a save that is
  missing from the log, and for a slate that sits in a trail (or did at its last sign-off), because its
  place there is part of the record but not of the save log.

Where it could not be confirmed, the reviewer can add a statement: "I made no changes since the last
sign-off." The record shows it as their own statement, which Slatebox did not check. It never turns
the answer into No. Where the log names the reviewer, no statement is offered.

Sign-offs made before the record gave these three answers show only **Reviewed own change**, or
nothing. On those, "Own change" and "Changed by" come from a save log that could miss a change, or
credit it to the wrong person, when people edited together. If such a record doesn't show **Reviewed
own change**, that doesn't prove the reviewer made no changes.

The API and agents read the same answers: `ownChange` is `yes`, `no` or `unconfirmed`, and
`statement` holds the reviewer's words. `selfReview` is true only for `yes`; false does not mean no.
The PDF, the check page and the evidence bundle say the same.

A board can hide notes until it is answered. They are part of the version all the same, so **Mark as
reviewed** says when some are still hidden. If they were hidden from the person who signed, the record
says so (`notesHidden` in the API). People who can edit the slate see such notes marked, so nothing
counts as hidden from them. Older records don't say it either way.

## Versions

**Versions** (slate menu › **Versions and sign-off**) lists the signed-off versions, newest first. Everyone who can open
the slate sees them, with the note and the sources. For each one you can:

- open its **check page**;
- download the **evidence bundle**, the **PDF**, the **PNG** picture or the **JSON**. People who can
  edit the slate, and people in its team, download every version. Other readers download the
  version that is the slate as it is now: an older version can hold something that was removed
  since. The JSON is not always offered; the bundle says what is in it. While a board on the slate
  hides notes, only people who can edit it download these files;
- **Send to compliance tool**: put the PDF (or the bundle) on a control in Vanta, Drata, Sprinto and
  others ([evidence.md](evidence.md)), on the versions whose files you may download;
- **Restore** it onto the canvas, with its security properties (people who can edit the slate). The
  questions people sent from their phones that it left out stay as they are on the slate now.

People who can edit the slate also see **Recent**: versions saved automatically in the last three
days. Open one to see it large. **Restore this version** is there, with the names of who has changed
the slate since then, and the slate as it is now stays in the list as **Before the restore**.

## Files

- **slate.json**: the signed-off version as canonical JSON (keys sorted, no spaces). Its SHA-256 is
  the hash in the record, so `shasum -a 256 slate.json` (or `sha256sum slate.json`) prints the hash.
- **picture.png**: the diagram, drawn by the Slatebox server from slate.json. The server draws it in
  a separate process with no settings and a time limit, and the drawing names no outside address,
  so drawing it reaches no network. Pictures in notes that live at an outside address are drawn as a
  labeled box. Drawings (icons and illustrations kept as SVG) are left out, and a line under the picture
  says how many; slate.json holds them.
- **report.pdf**: a page with the record and a page with the picture. When the picture leaves drawings
  out, the record page says so too.
- **evidence.zip**: report.pdf, slate.json, picture.png, record.json (this sign-off and its place in
  the chain), review-history.json (every sign-off of the slate up to this one) and a README that says
  how to check the hash.

Download links are signed and work for an hour, while the person they were made for can still have the files. On a
slate that is public and was public when it was signed off, anyone can use them. Open Versions again for new ones.

The files are drawn from the frozen JSON. If that JSON no longer matches the record's hash, no file
is made: the download answers that the stored version no longer matches its hash.

## The check page

Every signed-off version has a public page at `/verify/<id>`. Anyone with the link sees the hash,
who signed it off, when, and whether the chain of sign-offs is unbroken. The page does not know who
is reading it, so it shows the same to everyone. For a public slate that was also public when the
version was signed off, it shows the note, the sources and the download links too. People who can
open the slate read the note, the sources and the files in **Versions**.

Drop the slate JSON on the page to check it. The file is checked in your browser and is not
uploaded. A file opened and saved again by an editor (pretty-printed) is read as JSON and checked
too.

## Import a diagram

**Import a diagram** (slate menu › **Import and export**, the **+** menu or the start page) turns a diagram from another
tool into native notes, lines and frames: draw.io, Visio (`.vsdx`), Lucidchart (`.vsdx` or CSV),
Excalidraw, tldraw, Graphviz, PlantUML, Mermaid, XMind, FreeMind, OPML and Markdown outlines. Agents
call `slates.importDiagram` (the `import_diagram` tool). Files can be up to 20 MB and 1,000 shapes;
an agent sends up to 5 MB as `data`, or a link to a picture or document of up to 20 MB as `url`.

A photo can be up to 80 MB: the browser makes one over 5 MB smaller (2,560 pixels on its longer side,
the most the agent is shown of any picture) before it is sent. A PNG that holds a draw.io diagram is
always sent as it is. A PDF the agent reads can have up to 100 pages, and a picture more than ten times
as long as it is wide has to be cropped into parts. Either is refused before the agent is asked, so it
costs nothing. Large files are read a few at a time: yours may wait a few minutes for its turn, while
files up to 5 MB go ahead.

On a server of your own, the proxy in front of Slatebox has to let 20 MB through: in nginx,
`client_max_body_size 20m;`. Where it takes less, files up to 5 MB still arrive another way.

A new slate made this way remembers the file's name and SHA-256 hash. Choose **Mark as reviewed
after the import** to sign it off at once; its record names the file and its hash. For a photo that was
made smaller, that is the hash of the picture as it was sent, not of the original photo.

## How long records are kept

Records, with their frozen JSON, are kept for at least 24 months. On Slatebox Cloud they are kept
for 24 months. On a self-hosted server, `SLATEBOX_REVIEW_RETENTION_DAYS` sets the number of days:
730 or more, or `0` to keep them until you remove them.

A record never leaves before the records signed off before it. If you lower the number of days, new
records stay as long as the last record before them. If you go from `0` to a number of days, the
slate's new records are kept until you remove them too, like the ones before.

When a slate is deleted, its records stay without the frozen JSON, so a copy of the file can still
be checked against the hash.

## For scripts and other tools

`/verify/<id>.json` gives the public part of a record as JSON: the hash, the reviewer, the date
and whether the chain checks out (everything, for a public slate that was public when it was signed
off). Signing off, reading a slate's
sign-offs and importing are in the app; they are not on the API, MCP or exec yet.
