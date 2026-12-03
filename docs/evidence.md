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
  OneTrust).

A version whose stored file no longer matches its hash is never sent.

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
(app.vanta.com, app.eu.vanta.com, app.aus.vanta.com) · [How Vanta connects apps](https://developer.vanta.com/docs/oauth-flow).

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
[Drata API docs](https://developers.drata.com/docs/). Drata publishes no Europe or Asia-Pacific app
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
Probo shows it once: [Probo's guide](https://www.probo.com/docs/api/mcp/authentication)). Slatebox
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
