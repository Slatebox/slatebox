# Signed-off diagram versions

A signed-off version is a slate that a person reviewed and marked as reviewed. Slatebox freezes
that version and keeps a record of the review. Auditors ask for this record: who reviewed the
diagram, when, what they checked, and proof that the file they see is the one that was reviewed.

Signed-off versions are free on every plan, on Slatebox Cloud and on a self-hosted server.

## Mark a version as reviewed

1. Open the slate menu (the cog beside the slate's name) and choose **Mark as reviewed**.
2. Write a review note: what you checked and why this version is right. The note is required.
3. Add links the version comes from, if you have them: a commit, a pull request, a ticket. Commit
   links on the slate's notes are added for you (recipes link their notes to the commit they came
   from).
4. Choose **Sign off this version**.

You sign off the slate as it is saved now. If the slate changes while the dialog is open, Slatebox
asks you to look again.

Who can sign off: people who can edit the slate, and people in the slate's team who can open it
(for example a security lead with view access). Guests cannot. Agents and access tokens cannot
either: a sign-off is a person's review.

## What the record holds

- the reviewer's name (their profile name, never their email address);
- the date and time;
- the review note and the source links;
- the slate's revision, and the SHA-256 hash of the version's canonical JSON;
- who changed the slate since its last sign-off;
- **Reviewed own change**, when the reviewer also changed the slate since its last sign-off (by
  hand or through their own agent). An auditor may ask for a second reviewer;
- for an imported diagram, the file's name and its SHA-256 hash.

Each record is chained to the slate's earlier sign-offs: its hash covers the hash of the one
before. A record that was changed or removed later breaks the chain, and Versions and the check
page say so. Each sign-off is also written to the activity log as `diagram.attested`, with the
record's id and hash (Team settings › Activity log, where your plan includes it).

## Versions

**Versions** in the slate menu lists the signed-off versions, newest first. Everyone who can open
the slate sees them. For each one you can:

- open its **check page**;
- download the **evidence bundle**, the **PDF**, the **PNG** picture or the **JSON**;
- **Restore** it onto the canvas (people who can edit the slate).

People who can edit the slate also see **Recent**: versions saved automatically in the last three
days.

## Files

- **slate.json**: the signed-off version as canonical JSON (keys sorted, no spaces). Its SHA-256 is
  the hash in the record, so `shasum -a 256 slate.json` (or `sha256sum slate.json`) prints the hash.
- **picture.png**: the diagram, drawn by the Slatebox server from slate.json. The server draws it in
  a separate process with no settings and a time limit, and the drawing names no outside address,
  so drawing it reaches no network. Pictures in notes that live at an outside address are drawn as a
  labeled box.
- **report.pdf**: a page with the record and a page with the picture.
- **evidence.zip**: report.pdf, slate.json, picture.png, record.json (this sign-off and its place in
  the chain), review-history.json (every sign-off of the slate up to this one) and a README that says
  how to check the hash.

Download links are signed and work for an hour. Open Versions again for new ones.

## The check page

Every signed-off version has a public page at `/verify/<id>`. Anyone with the link sees the hash,
who signed it off, when, and whether the chain of sign-offs is unbroken. People who can open the
slate (and anyone, for a public slate) also see the note, the sources and the download links.

Drop the slate JSON on the page to check it. The file is checked in your browser and is not
uploaded. A file opened and saved again by an editor (pretty-printed) is read as JSON and checked
too.

## Import a diagram

**Import a diagram** in the slate menu turns a diagram from another tool into a new private slate
you can edit and sign off:

- **draw.io**: `.drawio` files and draw.io's `.xml` export, compressed or not. Shapes keep their
  places (inside containers too), colors and labels; connectors become lines with their labels and
  arrows. Every page is drawn, side by side.
- **Visio**: `.vsdx` files. Shapes keep their places and sizes (from their master when the shape
  does not set them); connectors glued to two shapes become lines.
- **Lucid**: export from Lucid as Visio (`.vsdx`) to keep where shapes were. Lucid's CSV export
  works too, but it holds no positions, so the notes are laid out again.

Files can be up to 5 MB and 1,000 shapes. Choose **Mark as reviewed after the import** to sign off
the new slate at once; its record names the file and the file's SHA-256 hash.

## How long records are kept

Records, with their frozen JSON, are kept for at least 24 months. On Slatebox Cloud they are kept
for 24 months. On a self-hosted server, `SLATEBOX_REVIEW_RETENTION_DAYS` sets the number of days:
730 or more, or `0` to keep them until you remove them.

When a slate is deleted, its records stay without the frozen JSON, so a copy of the file can still
be checked against the hash.

## For scripts and other tools

`/verify/<id>.json` gives the public part of a record as JSON: the hash, the reviewer, the date
and whether the chain checks out (everything, for a public slate). Signing off, reading a slate's
sign-offs and importing are in the app; they are not on the API, MCP or exec yet.
