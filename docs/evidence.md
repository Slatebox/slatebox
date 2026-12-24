# Evidence: sending signed-off diagrams to your compliance tool

A [signed-off diagram version](signed-off-versions.md) records who reviewed it, when, the source
commit and a content hash. This page says how that record reaches the compliance tool your auditor
reads: Drata, Sprinto, Vanta and the others below. It is free on Slatebox Cloud and on every
self-hosted install.

Slatebox sends one of two files:

- **The PDF report** (`report.pdf`): the diagram, who signed it off and when, the source commit, the
  SHA-256 content hash and the address of the public page that checks it. This is the default, and
  every tool below takes it.
- **The full evidence bundle** (`evidence.zip`): the PDF, the picture, the slate as JSON and the
  sign-off record. You can pick it for tools that take ZIP files (Drata, Sprinto, Hyperproof,
  OneTrust). The bundle's README lists what is in it.

A version whose stored file no longer matches its hash is never sent. While a board on its slate still
hides notes, a version isn't sent either: show the notes first, then send it.

## Send a signed-off version

1. Connect your tool once: **Integrations › Compliance tools › Connect** (see each tool below).
2. Open a slate's **Versions › Signed off**. Under a version, click **Send to compliance tool**.
3. Pick the tool. Then pick the control (or document, test or task) the diagram is evidence for:
   from a list where the tool offers one, or by pasting its id or its address from the tool.
4. Where the tool takes both, pick **PDF report** or **Full bundle (ZIP)**. Click **Send**.

Only connected tools are offered. Slatebox lists where each version went and when. The activity log
records each send: the slate, the signed-off version, the tool, the file type and where it went in
the tool. It never records a key.

## Connecting: your key stays on the server

Most tools let a company admin make an API key (or a client id and secret) for Slatebox. You paste
it once under **Integrations › Compliance tools**. Slatebox checks it with the tool, then keeps it
encrypted on the server (Sprinto has no way to check a key ahead of time: the page shows it as not
checked until your first send). It is never shown again, and it never reaches a browser, an agent
or a log. **Disconnect** forgets it here; also delete the key in the tool, where it stays valid
until you do. Files already sent stay in the tool. Give the key only the access the tool lets you
narrow it to (adding evidence, and reading controls for the list).

## Tools Slatebox sends to

| Tool | How you connect | Where a file goes | Files | Limit |
|---|---|---|---|---|
| Vanta | One click (Connect Vanta) | A document (paste its link) | PDF | |
| Drata | API key and region | A control (list) | PDF, ZIP | 50 MB |
| Sprinto | API token | A control or workflow check (paste its PK) | PDF, ZIP | 10 MB |
| Strike Graph | Client id and secret | An evidence item (paste its API Route) | PDF | 10 MB |
| Oneleet | Service key | A control (list) | PDF | |
| TrustCloud | API key | A test (list) | PDF | |
| Comp AI | API key and your user id | A task (list) | PDF | |
| Probo | Your Probo address and API token | An internal control (paste its id) | PDF | |
| Hyperproof | Client id, secret and region | A control (list) | PDF, ZIP | |
| OneTrust | Your OneTrust address, client id and secret | A control implementation (paste its id) | PDF, ZIP | 64 MB |
| Thoropass | One click | An evidence request | PDF | |
| AuditBoard | Your AuditBoard address, client id and secret | A control | PDF | |

Every signed-off version's file is at most 20 MB.

### Vanta

Slatebox is a public Vanta integration. It sends a signed-off version's PDF into the Vanta document
you pick. **What Slatebox may do in Vanta:** upload documents (the `self:write-document` scope), and
only when you send one. It reads nothing else there and changes nothing else.

1. Open **Integrations** and find **Vanta evidence**. It shows once your server's admin has set up
   Vanta (on Slatebox Cloud, Slatebox does this).
2. Pick the region your Vanta account is in: United States, Europe or Australia. Vanta Gov is a
   separate deployment and is not offered. Click **Connect Vanta**, then **Allow** on Vanta's page.
3. To send, open the document in Vanta that should hold the diagram (for example your system
   architecture or network diagram document) and copy its address. In Slatebox, use **Send to
   compliance tool**, pick Vanta and paste the address (an id such as `access-requests` works too).
   Vanta's API has no way for an integration to list your documents.
4. In Vanta, check the file and submit the document.

Links: [Vanta regions and sign-in](https://help.vanta.com/en/articles/14667543-vanta-eu-and-aus-regions-sign-in-integrations-and-data-residency)
(app.vanta.com, app.eu.vanta.com, app.aus.vanta.com).

**Integrations › Vanta evidence › Disconnect** ends Slatebox's access at Vanta at once. Files you
sent stay in Vanta.

### Drata

1. In [Drata](https://app.drata.com) (an admin): **Settings › API Keys › Create API Key**, with
   access to evidence and controls. Drata shows the key once. Someone
   in your company must have accepted Drata's API terms; until then Drata refuses every call and
   Slatebox says so.
2. In Slatebox: paste the key and pick the region your Drata account is in (North America, Europe or
   Asia-Pacific; a key works only in its own region). Leave the workspace empty to use your first.
3. Slatebox uploads the file, then adds it to Drata's evidence library linked to the control you
   picked, renewed yearly.

Links: [Drata: making an API key](https://help.drata.com/en/articles/6695964-drata-public-api) ·
[Drata API docs](https://developers.drata.com/). Drata publishes no Europe or Asia-Pacific app
address: open Drata where you always do.

### Sprinto

1. In [Sprinto](https://app.sprinto.com) (as an Admin): **Settings › Developer API › Generate API
   key** ([Sprinto's guide](https://docs.sprinto.com/settings/developer-api), [API docs](https://developer.sprinto.com/)).
2. In Slatebox: paste the token. Sprinto offers no call to check it, so the first send does.
3. To send, paste the PK of the control or workflow check (from its address or its details in
   Sprinto). A workflow check must be active, with no reviewer assigned.

### Strike Graph

1. In Strike Graph: **Integration Manager › Public Evidence API › Connect** gives a client id and
   secret (your plan must include it; the secret is shown once). It needs permission to create
   attachments. [Strike Graph's guide](https://help.strikegraph.com/en/articles/12239042-evidence-api).
2. To send, open the evidence item in **Evidence Repository**, click **API Route** and paste it.
   Strike Graph takes PDFs, not ZIP files, and 50 requests a minute.

### Oneleet

1. In [Oneleet](https://app.oneleet.com/) (a Tenant Admin): **Settings › API › Manage API keys ›
   New service key**, with **Write evidence** and **Read controls**. It lasts 90 days by default;
   connect again with a new one when it ends. [Oneleet's guide](https://docs.oneleet.com/api-and-mcp/service-keys-and-mcp/).
2. In Slatebox: paste the key. Slatebox reads its workspace and checks it may add evidence (the
   tenant id is optional).
3. Pick the control from the list. The file is added as evidence on it.

### TrustCloud

1. In [TrustCloud](https://app.trustcloud.ai/) (a Compliance Admin): **Integrations › API Access ›
   Begin Setup › Configure API Key** ([TrustCloud's guide](https://community.trustcloud.ai/docs/trustcloud-api/guides/getting-started/)).
2. Pick the test from the list (or paste its id, the long id with dashes, not its short name). The
   file is added as its evidence, dated the day the version was signed off.

### Comp AI

1. In Comp AI: **Settings › API keys** ([Comp AI's guide](https://www.trycomp.ai/docs/api-reference/organization/create-api-key)),
   with evidence create (and task read, for the list). Comp AI
   records an upload as a person, so also paste your own user id (`usr_…`).
2. To send, pick the task from the list, or paste its id (`tsk_…`) or its address.

### Probo

Probo runs as Probo Cloud (`https://us.probo.com` or `https://eu.probo.com`) or on your own server.
Paste the address you open Probo at and a token from your account menu in Probo (**Create token**;
Probo shows it once: [Probo's guide](https://www.probo.com/docs/developers/api/mcp/authentication)). Slatebox
checks both with Probo. To send, paste the internal control's id.

### Hyperproof, OneTrust and AuditBoard (turned on by your server's admin)

These are built, but parts of each tool's API are not public: Hyperproof does not publish its token
address, OneTrust leaves out how a file is tied to a control implementation, and AuditBoard gives
its reference only to customers. They show once your server's admin has checked them against a real
account and turned them on (see [For admins](#for-admins)).

- **Hyperproof:** an admin turns on M2M API access, then **Settings › API clients › Service account
  › New** ([Hyperproof's guide](https://help.hyperproof.app/en/articles/14303587-enabling-m2m-api-authentication)). Paste
  the client id and secret and pick the region (United States, Europe or Hyperproof Gov). Files go
  to the control as proof. Until it is turned on, attach the PDF by hand, or save it to a Google
  Drive, Dropbox or Box folder and use Zapier's "new file in folder → **Hyperproof › Upload Proof to
  Control**" Zap.
- **OneTrust:** **Global Settings › Access Management › Client Credentials**
  ([OneTrust's guide](https://developer.onetrust.com/onetrust/reference/quick-start-guide)), with the Attachment and
  Control scopes. Paste your OneTrust address, the client id and secret. To send, paste the control
  implementation's id; the file is uploaded and attached to it.
- **AuditBoard:** an admin makes an OAuth client (AuditBoard's API docs are not public: ask your
  AuditBoard admin). Paste your AuditBoard address
  (`<company>.auditboardapp.com`), the client id and secret, and the control's id to send.

### Thoropass (one click, coming with its partner program)

Thoropass connects in one click through a Thoropass partner app. It shows once Slatebox (or your
server's admin) has that app and has entered Thoropass's Partner API addresses.

## Training and exercise evidence

Auditors ask for proof that your team took its security training and that you test your incident
response. Slatebox makes two signed reports for that, and sends them through the same **Send to
compliance tool** path as a signed-off diagram, to any tool above. It is free on Slatebox Cloud and
on every self-hosted install, like the rest of this page. Slatebox gives evidence: it is not a SOC 2
report, an ISO 27001 certificate or an auditor's opinion.

**Training evidence** covers one of your team's courses over a period (by default the last 12
months): Security awareness, Incident response, Ransomware tabletop, Threat modeling as a team,
Personal data at work, Secure your startup, or any course your team assigns. It lists:

- who completed it in the period, when, their score, the certificate id and the address that checks
  the certificate (each certificate is also a signed Open Badges 3.0 credential);
- who has not completed it yet: not started, in progress, overdue, completed outside the period, or
  whose certificate was revoked. A revoked certificate never counts as completed.

Everyone on the team is in scope, the course's owner too. Slatebox reads every certificate each
person has for the course, so a report for a past period stays right after people renew. People who
completed the course in the period but are not on the team now are listed as completed and marked as
not on the team. A report lists at most 2,000 people; a larger team's report says so.

**An after-action report** covers one run of a group exercise (a ransomware or incident tabletop,
run live or in people's own time) that has ended:

- the scenario, the date and how long it ran;
- the facilitator, and each participant with their role and whether they earned credit;
- each inject, and what the team chose most in its vote;
- the findings and gaps, the action items with owners and due dates, and a summary, which the person
  signing adds.

The facilitator or a team admin signs it off, while they still have access to the course. Each run is
signed off once. A training report is made and signed by a team admin. When their agent makes it, or
a recurring send does, the report says so.

### Make, download and send a report

1. Open **Team settings › Data › Team learning report** and scroll to **Compliance evidence**.
2. For training, pick the course and the period, then click **Make training evidence**. For an
   exercise, pick it, type the findings and the action items (one per line: the action, its owner and
   its due date, as `Set up offline backups - Cy - 2027-01-15`), add a summary if you like, then click
   **Sign off**.
3. Under the report, click **PDF** or **ZIP** to download it, or **Send to compliance tool** to send
   it: pick the tool and the control, as for a signed-off diagram.

You can also ask in Ask Slatebox: "send our security training evidence to Sprinto" or "send the
tabletop after-action report to Drata". Slatebox shows the Send card, with the suggested control
filled in where your tool lists one. For training, your click on **Send** makes the report, signs it
as you and sends it: nothing is made before that. For an exercise, it sends the latest after-action
report you can read, as it was signed. Agents and scripts use the same actions:
`learn.evidence.training`, `learn.evidence.exercise`, `learn.evidence.list`, `learn.evidence.file`,
`learn.evidence.controls`, `learn.evidence.send` and `learn.evidence.schedule` (exec, `/api/v1`,
and the MCP tools `make_training_evidence`, `list_training_evidence` and
`get_training_evidence_file`). Sending stays a person's own click. An agent can download a report's
PDF, never its ZIP.

### What the files hold

- **The PDF report** (`training-evidence-….pdf` or `after-action-….pdf`): everything above, the
  suggested controls, who signed it and when, and the SHA-256 hash of `record.json`.
- **The evidence ZIP**: the PDF, `record.json` (the report's data as canonical JSON), CSV files
  (`completions.csv` and `not-completed.csv`, or `participants.csv` and `action-items.csv`) and, for
  training, each signed credential under `credentials/`. Run `shasum -a 256 record.json` and compare
  it with the hash in the PDF. Each credential's own hash is in `record.json` too.

A report is frozen when it is signed. To cover a later period or another run, make a new one. Making
the same training report again within 10 minutes (same course, default period) gives back the one
you just made.

The report's SHA-256 hash is also in your team's activity log: the entry for the report being made
(`learn.evidence_made`) and each entry for it being sent (`export.training_evidence`) carry it. The
log is hash-chained, so a report changed afterwards no longer matches the hash the log kept.

### Who can see a report

- A training report: your team's owner and admins, as they are now. Someone who is no longer an
  admin, or has left the team, cannot list, download or send it, even one they made.
- An after-action report: your team's owner and admins, and the person who signed it off while they
  still have access to the course. For a course outside any team, only the person who signed it.

### How long reports are kept

Reports are kept for as long as your team exists, so you can send them again in later audits. When
the team is deleted, its reports and recurring sends are deleted with it. When an account is deleted,
its recurring sends and the after-action reports it signed for courses outside any team are deleted.

### Privacy

The evidence ZIP holds each person's name, score and certificate. Each signed credential under
`credentials/` identifies its holder by a salted hash of their email address, as Open Badges 3.0
does. Anyone with the ZIP and a list of your staff's email addresses can match those hashes to
people, so share the ZIP only with your compliance tool and your auditor. The PDF has no email
hashes.

### Suggested controls

Slatebox suggests controls; you pick where each file goes. Where your tool lists its controls,
Slatebox fills in the first one whose name carries a suggested code.

| Report | SOC 2 | ISO 27001 |
|---|---|---|
| Training evidence | CC1.4 (commitment to competence), CC2.2 (internal communication) | A.6.3 (awareness, education and training) |
| After-action report | CC7.4 (responding to incidents), CC7.5 (recovering from incidents) | A.5.24 to A.5.27 (incident planning, assessment, response and learning) |

### Send on a schedule

A team admin can set a recurring send (`learn.evidence.schedule`):

- **Each year**: a fresh training report for a course, to the tool and control you name. Each report
  starts where the last one ended, so no day is left out; the first covers the 12 months before. The
  first goes within the hour unless you set `firstAt` (within the next year).
- **After each exercise**: each after-action report of an exercise is sent as soon as it is signed
  off.

Sends go out as the admin who set them up, through their own connection to the tool. If they are no
longer an admin, the send stops for good (`stopped`, with why) until an admin sets up a new one.
`learn.evidence.schedules` lists them, with the last error if a send failed. They run on the team
learning hourly sweep; with more than one server process, each send still goes out once.

## Tools with no way to receive a file yet: attach the download

These tools have no API that takes a file from another app, so attach the file by hand. Download
it from **Versions › Signed off** (**PDF** or **Evidence bundle**).

- **Secureframe:** **Tests**, open the test, then **Pass with Upload**, and pick the evidence type
  that fits (for example a network or architecture diagram), not *Additional evidence* or *Other*.
- **Scrut:** **Compliance › Evidence tasks**, open the task and upload the PDF (up to 100 MB).
- **Scytale:** open the control's evidence and upload the PDF. Scytale's API takes records, not
  files.
- **ControlMap (ScalePad):** open the evidence request and upload the PDF (up to 10 MB).
- **Apptega, Anecdotes, Cypago, Trustero, JupiterOne, Workiva, Delve and others:** open the control
  or evidence request the diagram is for and attach the PDF (or the ZIP where the tool takes it).

The PDF carries the address of the public check page, so an auditor can confirm the file matches
what was signed off without a Slatebox account.

## For admins

How it works:

- Each tool is a connector in `enterprise/server/evidence/connectors/` behind one interface
  (`enterprise/server/evidence/service.mjs`): connect, list targets, send, disconnect. The file
  comes from the signed-off versions' registry (`web/app/server/evidence/bundles.mjs`), asked as
  the person sending, with the file types the tool takes.
- Keys and client secrets are encrypted with `SLATEBOX_KEY_ENCRYPTION_KEY`. Without it, connecting
  says the key-encryption key is not set. Tokens from a client id and secret stay in memory only.
- Each connection reaches only its tool's own hosts, over https, with no redirects. A call has 30
  seconds and an upload 90.
- Each person's connections and sends are kept in `evidenceAccounts` and `evidenceDeliveries`, and
  removed with the account.
- Training and exercise evidence is `enterprise/server/learn/evidence.mjs`: reports in
  `learnEvidenceReports` (the frozen `record.json`, its hash and the signed credentials; one
  after-action report per run, by a unique index on `sessionId`), recurring sends in
  `learnEvidenceSchedules` (each claimed by moving its `nextAt` on before it is sent). Each report is another bundle source (`addEvidenceSource`), so
  every tool takes it with no change to its connector. Exercise runs keep what each inject's vote
  chose (`learnSessions.decisions`: dots per note, never who).
- Vanta: sign-in is Vanta's authorization code grant on your region's Vanta page; the token is
  sealed with `SLATEBOX_KEY_ENCRYPTION_KEY` and renewed under a lease, so two server processes never
  spend one refresh token. Uploads go to `POST https://api.vanta.com/v1/documents/{id}/uploads`.
  Disconnect calls Vanta's Suspend API. Vanta sends are kept in `vantaDeliveries`. Setup steps are in
  [integrations.md](integrations.md#self-hosting-setting-up-vanta-for-evidence).

Turning on the tools that need checking, in the server's settings:

```json
{
  "connectors": {
    "evidence": {
      "enable": ["hyperproof", "onetrust", "auditboard", "thoropass"],
      "hyperproof": { "tokenUrl": { "us": "https://…/oauth/token" } },
      "auditboard": { "tokenPath": "/…", "attachmentsPath": "/…", "attachableType": "Control" },
      "thoropass": {
        "authorizeUrl": "https://…", "tokenUrl": "https://…", "apiBase": "https://…",
        "uploadPath": "/…/{target}/…", "revocationUrl": "https://…", "scopes": ["…"]
      }
    }
  }
}
```

List a tool in `enable` only after sending a test file to a real account. `hyperproof.tokenUrl` is
optional (Slatebox uses Hyperproof's accounts host for each region). AuditBoard needs the paths
from its API reference, and Thoropass the Partner API's addresses (`revocationUrl`, where Thoropass
offers one, lets Disconnect end the sign-in at Thoropass too). Thoropass also needs its app:
**/admin/ai › Integration apps › Thoropass** (client id and secret, from Thoropass's Integration
Partner Program), with the redirect URL shown there.
