# Courses

A course is a project with a path of its own slates. There is no separate learning system: the slates are the
lessons, the project's sharing says who can take the course, and the canvas is where people learn. Courses are part
of Slatebox Learn, free for everyone and MIT licensed.

## The path

Each step of the path is a slate of the project:

- **Lesson** (`read`): a slate to read. It counts as done once it has been open 20 seconds in learn mode and every
  drill-in under it has been opened.
- **Overview** (`present`): a slate played as a deck. Present opens when the step opens, and the step is done once the
  deck reaches its last slide.
- **Knowledge check** (`check`): a quiz board (see [Knowledge checks](knowledge-checks.md)). It is done once the
  learner's own attempt scores at least its pass mark. An attempt an agent made is practice and never counts.
- **Group exercise** (`exercise`): done once the facilitator credits the learner.

A step can be a drill-in moment under a lesson or an overview (`parentStepId`), one level deep. The "›" notes on the
overview open them, and the slate trail shows the way back up (`trail.setParent` sets the slate above another).

A path holds at most 60 steps, and every step's slate must be in the project. Moving a step's slate out of the
project asks first and then takes the step out of the course.

## Learn mode

`/canvas/<shareId>?learn=<projectId>` opens a step with the course bar: the course's name, "Step 4 of 18", Back and
Next. The project page's Course tab shows the path with ticks, the learner's highest check scores and a progress
ring, and Start or Continue opens the next step. "My learning" on the Projects page lists the courses a person has
started.

Anyone who can open the project can take its course, including a guest with the project's link. A guest's progress
and check attempts move to their account when they sign up.

## Publishing

Editors build the path; managers publish. Publishing freezes what learners take as a hash of the path, each step
slate's saved revision and the revision of each slate's answers (`contentHash`). The version goes up by one only when
that hash changed. Publishing is refused while a step's slate is outside the project, a check step's slate has no
knowledge check, or a check has questions with no answers kept.

## Actions

Every surface (the app, `/api/v1`, exec scripts, MCP tools and the CLI) calls the same actions:

| Action | MCP tool | Who |
|---|---|---|
| `learn.setCourse` | `set_course` | an editor (a manager to take the course away) |
| `learn.updatePath` | `update_course_path` | an editor |
| `learn.publishCourse` | `publish_course` | a manager |
| `learn.progress` | `get_course_progress` | anyone who can open the project |
| `learn.markSeen` | `mark_step_seen` | the learner |
| `learn.mine` | `list_my_learning` | the learner |
| `trail.get` | `get_slate_trail` | anyone who can open the slate |
| `trail.setParent` | `set_slate_parent` | an editor of the slate || `learn.certificates` | `list_certificates` | the learner: their own certificates |
| `learn.getCertificate` | `get_certificate` | anyone with the certificate's id (with its signed credential and its check) |
| `learn.revokeCertificate` | `revoke_certificate` | a manager or the owner of the project, or an admin of its team |
| `learn.setCertificateSharing` | `set_certificate_sharing` | the learner who earned it: their name on its share card and README badge, or not |
| `learn.assign` | `assign_course` | a manager |
| `learn.unassign` | `unassign_course` | a manager |
| `learn.report` | `course_report` | a manager or the owner |

## Badges and certificates

A course has a badge (`badge.name`, `badge.color`, `badge.criteria`; the course title when none is set). A learner who
completes the course earns its certificate on their own: there is no action that issues one. It is issued when:

- the learner is signed in (a guest's progress is claimed when they sign up, and the certificate is issued then);
- every required step is done; and
- every required knowledge check was passed by an attempt the learner made in the app. An attempt an agent started,
  answered or submitted is practice: it never earns a certificate. The attempts are read again when the certificate
  is issued, never taken from the progress record.

A learner holds one certificate per course. With `recertMonths` (the course's, or the one on their assignment) it lapses
that many months after it was issued. From 30 days before then, passing the checks again issues the next certificate,
which names the one it renews.

Each certificate is a record on the same hash chain the signed-off diagram versions use
(`server/attestations/core.mjs`), one chain per course. The record's hash covers the learner's name, the course, its
version and `contentHash`, the score, the dates and the issuer. The team's activity log keeps a
`learn.credential_issued` entry with the record's place in the chain, so a changed or removed certificate is seen.

Anyone with a certificate's address checks it:

- `/verify/<id>`: the certificate itself, who earned it, the course and version, the score, the dates, and whether the
  course's chain of certificates checks out, with Download PDF, Print, Save as picture, Copy the address, Add to LinkedIn
  (LinkedIn's own add-to-profile link) and the badge to download;
- `/verify/<id>/certificate.pdf`, `certificate.png` and `certificate.svg`: the certificate to print, frame or post, on US
  Letter or A4 (`?paper=letter` or `?paper=a4`; with neither, the paper the reader's language and region use). The PDF's
  words are real text. Its color is the badge's, its emblem the course's (`imports/api/common/learn/badge-emblems.mjs`),
  its code to scan opens this page. Older certificates are drawn the same way from the facts they always had. A revoked
  certificate gives none of these;
- `/verify/<id>.json`: the record;
- `/verify/<id>/badge.svg` and `/verify/<id>/badge.png`: the badge;
- `/verify/<id>/share.png`: the share card (1200 by 627), the page's `og:image`, so a LinkedIn post of the address
  shows a large preview: the course's medal, the course, the date, "issued by … · verified at …", and the learner's name only when they
  turned that on (`learn.setCertificateSharing`, the holder only; off by default);
- `/badges/<id>.svg`: the live README badge ("Slatebox · <course>" and verified, expired or revoked; cached 5 minutes,
  rate-limited per address; no name unless the holder turned it on, and then only in its tooltip). /verify's Copy
  Markdown gives the Markdown that links it back to /verify.

The /verify page also has Share on LinkedIn (LinkedIn's share-offsite link), Copy a suggested post (LinkedIn ignores
pre-filled text), and, beside Add to LinkedIn, "If LinkedIn didn't fill these in": each field of LinkedIn's form
(name, issuing organization, dates, credential ID and URL) to copy, since LinkedIn's form may open empty. Add to
LinkedIn is also on the certificate toast, after Claim your badge, on My courses (with the sharing choices) and on
Badges earned. A badge's alignments are shown as "Aligned to": never a claim that the course complies with, or is
approved by, the framework's body.

Each certificate is also an **Open Badges 3.0 credential** (a W3C Verifiable Credential, Data Model 2.0, type
`OpenBadgeCredential`), signed when it is issued by the server's issuer key with an `eddsa-rdfc-2022` Data Integrity
proof (Cloud: `did:web:slatebox.com`; see `docs/credentials-signing.md`). Its achievement is the course's badge: name,
description, criteria, the badge art (an SVG `data:` image), the course `version` and its `contentHash`
(`otherIdentifier`, `ext:CourseContentHash`). The learner is named by a salted hash of their email address
(`sha256$` + SHA-256 of address + salt, as OB 3.0 recommends) and the name `/verify` shows; never a DID from the
profile (a browser writes its own profile, so it proves nothing). A student account under 13, or of unknown age, gets
the record alone and no signed credential. Revoking sets the credential's status-list bit even while the server has no
signing key. The record and the credential point at each other: the record keeps the credential's id (outside its hash), and
the credential's evidence is the record's `/verify` address, hash and place in the chain. An agent's request never
earns one: not a check an agent took, and not a step an agent marked seen (the learner opens it themselves to count it).

- `/verify/<id>` checks the credential against the issuer's published key and its revocation list and shows
  **Verified · signed by slatebox.com**, **Revoked**, or why it failed;
- `/verify/<id>/credential.json`: the signed credential;
- `/verify/<id>/credential.png` and `credential.svg`: the badge with the credential baked in (OB 3.0 baking: a PNG
  `iTXt` chunk `openbadgecredential`, an SVG `<openbadges:credential>` element);
- Add to LinkedIn fills in LinkedIn's add-to-profile link (`organizationId` 10812745, Slatebox's page, for a Slatebox
  library course on Cloud only; any other course names its author as `organizationName`), with the name, issue date,
  `certUrl` (`/verify/<id>`) and `certId`. A plain link: nothing is sent to LinkedIn.

**Who issued it.** Only a Slatebox library course is issued by "Slatebox". That status is a server-side flag on the
project (`drive.libraryCourse { itemId }`, naming a built-in library course; `isLibraryCourseDrive` in
`server/learn/course-pack.mjs`), never the course's title, badge or content, which an editor writes. No action sets
it, and Start course never does: a started copy is the copier's course. Every other course names its real author: the
team of its project, or the owner's name for a personal project (a name that reads as Slatebox's gets "(independent
author)"). Its credential is still signed by the server's DID (the hosting platform attests that the record is
genuine), but the credential's `issuer` profile and the achievement's `creator` name the author, with the note "Issued
on Slatebox", and none of the platform's own profile (page, email, logo); its Open Badges 2.0 copy has its own issuer
(`/credentials/<id>/ob2/issuer`). `/verify` reads "<Course> · issued by <author or team> · verified by slatebox.com"
("issued by Slatebox" for a library course). Who issued it (`issuer`, `issuedBy.kind`) is in the record's hash.

A student account under 13, or of unknown age (classroom mode), is named by initials only ("A. R."): in the record
itself (so `/verify`, its JSON and the PDF), and `/verify` shows initials for an older record too once the account says
so.

A manager or the owner of the course's project, or an admin of its team, revokes a certificate (`learn.revokeCertificate`,
Revoke in the Learners table). The record is marked (its hash and the chain stay as they were), the credential's bit is
set in its Bitstring Status List, the team's log keeps `learn.credential_revoked`, and the learner does not earn it again
on their own. With no signing key on the server a certificate is the record alone;
the learner gets its credential the next time they read their certificate once signing is on.

A certificate never shows the learner's account id or email address. Certificates stay when a project or an account is
deleted, because each is chained to the course's others. A school's student account is the exception: when the school
deletes it (on day 30, or at once), their certificates are erased. Only each one's place in the course's chain is left, so
the others still check; its check link answers that it no longer exists (410, no name), and its signed credential is
revoked, so a downloaded copy checks as revoked. Share pictures held in memory go within the hour.

**Moving them to a personal account.** Where the school allows it (the roster's switch "Students 13 and older may move
their certificates to a personal account", off at first, set by a person at the school in the roster settings only:
`rosters.setCertificateMoves` is a Meteor method alone, and `rosters.setPolicy` refuses the field from a tool, an API key
or a script with "Turn this on in the roster settings in Slatebox."; in the activity log as
`roster.certificateMovesChanged`, naming who and which way; the move reads the roster's own switch, so turning it off
counts at once), a
student 13 or older moves their certificates to their own account before the class account is deleted
(`server/learn/certificate-move.mjs`). They start in their own account (My learning › Bring certificates), sign in to
the class account in the same tab, and confirm there; the page names the account they go to (first name, last initial,
how it signs in). The request lasts 15 minutes; only its hash is kept. Each certificate becomes a new link in the
course's chain for the personal account, with the same course, score, issue date and expiry, and says "Earned in a
school account and moved to this account on <date>. The name is this account's." The old one's credential is revoked
and its check link says only "This certificate moved to its holder's own account. Ask them for its new address." The
school's report keeps the class account's row with "Moved to the student's own account"; nothing the school sees (the
report, the team report, training evidence, the activity log, the old check link and its downloads) leads to the
personal account. A revoked certificate never moves, and a school's revoke of the old one reaches the moved one at any
step of the move. Once the class account is deleted, the school can no longer revoke a moved certificate. A moved
certificate belongs to the personal account and is deleted with it, on every path that deletes an account
(`learn/student-certificates.mjs`; the certificates it earned itself stay): the school's log says a certificate of the
course was deleted, with no id and no person, and the old check link then says the certificate no longer exists. One
that moved never moves again; one whose move the personal account's deletion interrupted may move to another account. Moving works in the app only: no
agent, MCP tool, API key or script can ask for or confirm one (the methods `learn.requestCertificateMove`,
`learn.previewCertificateMove`, `learn.confirmCertificateMove` and `learn.certificateMoveStatus` are on DDP alone). An
agent may list and explain certificates.

### Badge standards

What a course sets so its credential is a complete, standards-true Open Badges 3.0 credential
(`imports/api/common/learn/badge-standards.mjs`; `learn.setCourse` keeps them, the agent's outline proposes them):

| Field | What it is | In the credential |
| --- | --- | --- |
| `badge.criteria` (required) | What someone does to earn it, in plain words: the steps, the pass mark, "taken again every 12 months". Never "official", "accredited", "certified by", "endorsed by" (refused at publish and at issue). | `achievement.criteria.narrative` |
| `badge.alignment` (when the sources name a framework) | Up to 10 `{ targetName, targetUrl, targetFramework?, targetCode?, targetDescription?, targetType? }`: a NICE work role or task, an ESCO skill, an OWASP Top 10 category, EU AI Act Article 4, a NIST SP 800-53 control. Only what the course really teaches. `targetUrl` is a web address; `targetType` an OB 3.0 type or `ext:<name>`. | `achievement.alignment` (and the 2.0 copy's) |
| `badge.basedOn` (when adapted from licensed material) | Up to 5 `{ title, url, license, licenseUrl?, author? }`: the openly licensed sources the course was adapted from (not every page it cites). | A line in `achievement.description`: "Adapted from <title> (<author>), <license>, <url>. The authors of that source do not issue or endorse this badge." |
| `language` | BCP 47 (`en`, `en-US`). | `achievement.inLanguage` |
| `recertMonths` | 0, 6, 12 or 24: 12 for topics audits expect yearly (security awareness, privacy, AI literacy). | `validUntil`; the learner renews from 30 days before by passing the checks again |

Every credential also carries, with nothing for the author to set: `credentialSchema` (the 1EdTech JSON schema,
`1EdTechJsonSchemaValidator2019`, with the 1EdTech extensions context that defines it), `awardedDate`, the achievement's
`creator` (the author, or Slatebox for a library course), a `resultDescription` per knowledge check (`Percent`, its pass
mark as `requiredValue`) with the learner's `result`, the per-check scores in the evidence narrative, and a wallet
`description` and `image` (the badge PNG). `/verify` shows the checks, **Aligned to** and **Based on**.
A Slatebox library course keeps its standards beside its entry (`library-courses/badges.mjs`), so they never make a new
course version. The achievement type is always `CertificateOfCompletion`, never `Certification`.

## Badge checks in a library course

A knowledge check that counts for a library course's badge says only the score until it is passed. The pass mark, the
three attempts and the wait after the third are the server's rules (`imports/api/common/learn/assessment.mjs`).
A badge check is passed only by an attempt whose every answer the learner gave. One answer of an agent makes the attempt the
agent's: it uses up one of the three, shows its score and no answers, and the learner's own attempt is open.

- **After an attempt that does not pass**, `learn.checkCard` names the one to three stops that teach what was missed,
  each with one short practice question (`learn.checkPractice`). The next attempt opens once each stop is done. It never
  says which question was wrong: when a list of stops would tell, all of the check's stops are named instead.
- **After a pass**, the card lists every question with its right answer and its reason, also the ones missed earlier.
- **Both are for the learner alone**, a person or a guest. An agent gets neither.

A question may have other questions beside it, asked in turn by the next attempts. They stay on the server until then:

```js
{ type: 'truefalse', prompt: 'A backup kept offline survives ransomware.', answer: true, explain: '…', factId: 'rw-f7',
  alternates: [
    { type: 'truefalse', prompt: 'Ransomware can always reach an offline backup.', answer: false, explain: '…', factId: 'rw-f7' },
  ] }
```

Write one to six `alternates`, each a whole question of the same `type` about the same facts (`factId`, `factIds` or
`cites`), so every attempt proves the same thing. They are optional: a course without them, one an agent built included,
asks the same questions with their choices in another order. The first attempt shows them in an order of the learner's
own as well, so it doesn't matter where you write the right one.

The library's own courses keep theirs in `library-courses/<slug>.questions.mjs`, two for each question, written with the
short makers of `other-questions.mjs`. `scripts/learn-other-questions.test.mjs` holds them to the first question's kind,
facts and room, and to being taught before they are asked.

## The end of a course

The last stop of a course, and of its quick run, opens a card that answers three things in order: whether the badge is
earned, what is left (a button for each step), and that the place is saved. The words and states are in
`imports/api/common/learn/course-cards.mjs`, drawn by `ui/components/learn/CourseCards.jsx`; the slate's own last stop,
with its rating, is one press behind it (**Rate this course**). Progress is counted in steps everywhere. An earned badge is
kept under Profile, **Badges**, and in My courses.

## Assigning a course and the learners report

A manager asks a person (by email address or account), their own team, or an address nobody confirmed yet to take the
course, with a due date and, if wanted, their own `recertMonths`. Anyone who cannot open the project is let in as a
viewer through the project's Share, so its limits and activity log entries apply. An address nobody confirmed gets a
project invitation; when they sign in with that address confirmed, the invitation becomes their access and the
assignment becomes theirs. A role someone already has is never lowered.

Assigned by email address, the address gets one plain invite through the server's mail: the course's name, who
assigned it, its due date, a link to the course, and a link to stop course emails or say "this is not me" (which also
takes back that course's pending invitation). `learn.assign` answers `emailed`. Slatebox sends at most one email per
course and address, at most 3 course emails a day to one address, and at most 20 an hour (100 a day) from one person.
The email goes to the address exactly as it was assigned. On Slatebox Cloud only a person who confirmed their own
email address sends course emails. No email goes when the person assigning is a K-12 teacher, when the address is at a K-12 school or looks like a
student's, or when the address stopped course emails. A test server (`settings.public.env` not `prod` or `selfhost`)
mails only the addresses listed in `settings.learn.testInboxes` (exact addresses, or `@domain`).
`settings.learn.assignmentMail: false` turns course emails off.

The Course tab shows managers and the owner a Learners table: everyone assigned and everyone who started, with their
status (not started, in progress, finished, certified, certificate lapsed), steps done, highest score of their own on
each check, certificate and lapse date, due date and whether it is overdue. Download CSV saves it. Members, editors and
learners never see anyone else's progress.

## Team extras (Enterprise License)

For a team's owners and admins, in `enterprise/server/learn` (team admins only):

- `learn.teamReport` (`team_learning_report`): every course of the team's projects and every member: who is
  assigned, started and finished, their scores on each knowledge check, and their certificates. Team settings › Data ›
  Team learning report shows it, filtered by course, with Download CSV;
- `learn.teamRules.get` and `learn.teamRules.set` (`get_team_course_rules`, `set_team_course_rules`): courses the team
  assigns to every member and to everyone who joins later, with a due date, how often they are taken again, and a
  reminder before a certificate lapses;
- a member's certificate as a PDF, sent to a compliance tool through Send to compliance tool.

## Building a course with the agent

An editor of the project builds the course with the agent on the Course tab (Build with the agent), or over MCP, the
API and exec. The agent only proposes; the author keeps or discards each part, and a kept part can be undone for 30 days.

- **Outline** (`learn.build.propose`, MCP `propose_course_outline`): from a topic, a document's text or a page (read
  first, as outside data), the agent proposes modules and steps: lessons, an overview (a timeline whose drill-in moments
  are in date order), knowledge checks and group exercises, each lesson's goal and two to four key facts, each with the
  address it comes from. A fact with no address is kept and marked. Proposing changes nothing in the project.
- **Keep or discard** (`learn.build.apply`, `apply_course_suggestion`): keep all of it or some steps (by ref). Keeping it
  makes the course (a new project when the outline named none), an empty slate per step in the project, and keeps each
  lesson's facts for the drafts and the review. `keep: []` discards it. A script or agent is told to ask the person first.
- **Draft a step** (`learn.build.draftStep`, `draft_course_step`) and **change it** (`learn.build.revise`,
  `revise_course_step`, in the author's words):
  - a lesson: its notes, and a few moments worth a closer look, each a slate of its own linked from the lesson with a
    "›" note, its trail parent the lesson and a drill-in step under it (a lesson that is itself a drill-in keeps them as
    linked slates only: drill-ins go one level deep);
  - an overview: its dated moments, each linking with a "›" note to the moment's slate, and its deck;
  - a knowledge check: its questions, each testing one lesson fact that has a source (named by factId). A question that
    cites none is thrown away in code, and a check whose lessons have no fact with a source is refused. Its answers go
    to the key store when it is kept, never onto the slate;
  - a group exercise: its board (from a template), prompt, roles and injects. The injects stay on the server.
- **Undo** (`learn.build.undo`, `undo_course_suggestion`): an outline's steps leave the course (exactly as it was before
  when nobody changed it since), the slates it made go while nobody changed them, and a project it made goes while it
  holds nothing else. A step's draft: the slate goes back to how it was; refused when someone changed the slate since.
- **Review** (`learn.build.review`, `review_course`): a checklist of fixes before publishing: what stops publishing,
  a lesson with no knowledge check after it, a fact with no source, an overview that does not link each moment, a
  timeline out of date order, and minutes that do not fit the steps. It spends nothing.
- **Make it into slates** (`learn.build.slates`, `make_course_slates`): a course IS a slate. What was kept (the path,
  each lesson's facts with their sources, each knowledge check's kept questions) goes through the one course compiler,
  the same one the library's courses use: locked notes with the art baked in, a smart component board for every
  question (its answers go to the key store, never onto a slate), and the tour saved as the root slate's presentation.
  The slates belong to the project's owner and are read-only to everyone else; each run is a new version. A check with
  no kept questions is left out and listed. It spends nothing.

After every kept change the course is checked; a keep that would break the path is refused with a plain sentence.
Each proposal or draft is one agent request (surface `learn`, meter feature `course-build`): the free agent allowance,
then Pro credits, a balance or the person's own key. The model is chosen in Admin, AI control, and the prompts are
versioned there (`server/ai-control/prompts/learn.mjs`).

## Make a course from a slate

Team training from the slates a team already has: an onboarding map, a product walkthrough, a process, a Living
architecture view. Choose **Make a course from this slate** in the slate menu (on the canvas, under **Make a copy or course**,
or on a slate in your lists), say "turn this into a training course" in Ask Slatebox, or call `courses.fromSlate` (MCP
`make_course_from_slate`, CLI `slatebox course from-slate SHAREID`).

- **What is read** (`server/learn/slate-source.mjs`): each frame (a note with a frame role, or one whose box holds other
  notes) and each group becomes a module; its notes are what the module teaches, in reading order; lines say how the
  parts connect, with their labels; and the slates its "›" drill links open come along, one level down. Every note keeps
  its id: the source gives each note its own address (`/canvas/<shareId>?note=<id>`), so a fact the agent cites points
  back at the real note and the course's exhibits drill into the original slate.
- **Only what the person can already see**: the slate and each linked slate are read through the canvas's own access
  rule; a linked slate they cannot open is left out, and so are hidden notes, notes private to someone else and
  decoration. The source is capped (20,000 characters, 240 notes, 8 linked slates of 40 notes each).
- **Read only**: nothing is written to the slate. A recipe-kept (locked) Living architecture slate is read like any
  other and never changed.
- **The same build as a course from a post**: the same talk (at most three skippable questions, or "go now"), defaults,
  quality review, teach-before-test audit and publish gate. A person's own slate needs no confirmation; someone else's
  needs their word that they may use it. The course is private (preview it as slates); publishing is a separate step
  the person asks for (`courses.publish`).
- **In a project**: `learn.build.propose` takes `slateId` too, so an editor can plan a project course from a slate; its
  outline facts keep the cited note's id.

## Courses in the library

Slatebox puts two courses in the library, as items of kind `course`, refreshed at every start like the other built-in
items (`server/learn/course-pack.mjs`, content in `imports/api/common/learn/library-courses/`):

Taking a library course (`/library/<slug>/play`) plays its real slates in the presenter's learn mode under the course
bar: pan and zoom between stops, every poll, scale, prediction, check, reflection and era check answered on the slate's
own smart component (graded on the server, kept for the learner alone), and stop and resume anytime, as a guest or
signed in. There is no other player. A preview server (dev, test, stage) seeds every library course; production and
self-hosted servers keep held courses out of the library until they are released.

- **AI from 2010 to 2026**: an overview played as a deck, a drill-in slate for each of 19 moments in date order, a
  knowledge check after each era, a badge, and a closing retro (optional, run with your team).
- **Security awareness basics**: lessons on phishing, passwords and multifactor sign-in, social engineering, data
  handling and reporting, a check after each, a phishing tabletop (optional, run with your team), and a badge that
  lapses after 12 months.

Every fact sits on its slate as a note that names its source and opens it. Each fact keeps a phrase copied from its
page when it was written; `node scripts/learn-course-sources.mjs` fetches every page again and says which facts a page
no longer confirms. A fact no page confirmed was left out, so the AI course has no 2026 moment yet.

On a library item page, the course shows its path and each step's slate, walked with Back and Next, without making
anything. **Start course** (`library.fork`, MCP `use_library_item`; preview mode gives the path) makes a project of the
person's own with every step's slate, the overview's deck, the drill-in links and trail, and the course published, the
same course an author builds with the agent. Starting needs an account: a guest is asked to sign up first.

A library version is read by everyone, so it never holds a check's answers or an exercise's injects. Those are kept by
version in their own store (`learnCoursePacks`) and reach the key store of the person who starts the course, where only
the course's editors read them.

### How a lesson is laid out

The compiler (`course-compile.mjs`) lays every course out the same way: the library's, a new one and one a person makes. A
lesson is a page a 1440 by 900 screen shows whole with its text at 18 px or more. One that is longer goes on to a second page,
which Next turns to. The paper and the videos stand beside the page and its questions stand under it, and the player
covers all of them until the course goes there. The other sources stand at the foot of the page, so every link is in reach on a
phone and with the Tab key, which reaches what the screen shows. On a phone the same notes are set again in a column (`course-phone.mjs`), cut
into pages a phone shows whole, with the text at 16 px or more. Lines of code, file names and credits are smaller.
`scripts/learn-lesson-reads.test.mjs` measures every step of every library course at both sizes.

The library's courses get a new version when the server starts. Someone partway through one goes on in the version they started.
A course a person published keeps the layout it was published with. Publish it again to give it this one.

## Group exercises

An exercise step is a smart component on its slate (lanes, cards and drag rules as data, so chat can reshape it) run
with the slate's private rounds, dot votes and shared timer. Templates: incident tabletop (Injects and roles, Detect,
Contain, Communicate, Recover), private round then reveal, dot-vote decision and retro.

- The facilitator, an editor of the course, runs it from the strip under the course bar or over MCP:
  `learn.exercise.start` (`start_exercise`), `learn.exercise.next` (`next_inject`: the next inject as a note, with a
  private round on it and the timer), `learn.exercise.reveal` (`reveal_exercise_round`: the ideas as notes, then a dot
  vote), the slate's timer (`timer.set`), and `learn.exercise.close` (`end_exercise`, with an optional debrief note).
  Nobody else can use these controls.
- Learners join (`learn.exercise.join`, a guest with the course's link too), add private ideas
  (`learn.exercise.idea`) and put dots on the revealed ideas (`learn.exercise.vote`). `learn.exercise.get` reads it: an
  inject not yet revealed has no words for anyone.
- A run is live (while the facilitator presents or huddles) or in people's own time until its closing time
  (`schedule: 'async'`, `closesAt`); past that it ends the first time anyone reads it.
- Ending it credits the exercise step to everyone who joined and took part: an idea, a dot, or a card moved on its
  board while it ran (the move log names who moved each card). Someone who joined and did nothing is not credited.
