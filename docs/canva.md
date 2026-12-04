# Canva

Slatebox works with Canva in two ways, both from a person's own click:

- **Save to Canva** (Export › Save to › *Canva design* or *Canva graphic*, and an infographic's
  *Send to Canva*): a slate becomes a design you can edit in Canva (a PowerPoint file Canva imports:
  the slate's presentation when it has one, else its notes as shapes with their words and the lines
  between them: curved, elbow and straight, with their arrowheads, labels and colors), or a picture of
  it lands in your Canva uploads. The design's link is noted back on the slate.
- **Import from Canva** (+ › Import, *From Canva*): pick one of your designs, or paste its link. Canva
  exports it as PowerPoint (nothing in Canva changes) and it comes in as notes, lines and frames you can
  edit. A design Canva can't write as PowerPoint comes in as one picture a page.

Slatebox talks to **Canva's Connect API** directly ([canva.dev/docs/connect](https://www.canva.dev/docs/connect/)),
through one Canva integration the server's operator registers once. Canva's hosted MCP server is not
used: it only lets an allowlist of apps sign people in and refuses Slatebox's address.

People connect with one click: **Integrations › Canva › Connect**, then **Allow** on Canva's own page.
Nobody makes their own Canva app.

Until the server has a Canva integration, every Canva place says **"Canva isn't set up on this server
yet"**: the Canva tile on the Integrations page, the Save to rows and the Import picker. There is no
Connect button anywhere, so nobody reaches a dead end. That is also what a self-hosted install shows
until its admin adds its own Canva integration.

## What Slatebox asks Canva for

| Scope | Why |
| --- | --- |
| `design:meta:read` | List and search your designs for the Import picker |
| `design:content:read` | Export a design as PowerPoint (or PNG pages) to import it |
| `design:content:write` | Make a new design from the PowerPoint file you save to Canva |
| `asset:read` | Read back the picture you uploaded |
| `asset:write` | Upload a picture of the slate (Save to Canva as a graphic) |

Nothing else. A sign-in that is missing one Slatebox needs, or that grants a scope that writes beyond
these, is handed back to Canva and the person is told why.

## How it works

- **Sign-in**: OAuth 2.0 authorization code with PKCE (S256). The callback is the same one every
  Slatebox sign-in uses: `<your Slatebox address>/connectors/oauth/callback`. The code is exchanged at
  `https://api.canva.com/rest/v1/oauth/token` with the client id and secret in a Basic header.
- **Tokens**: the access token (about four hours) and Canva's single-use refresh token are sealed in
  the person's vault with the server's `SLATEBOX_KEY_ENCRYPTION_KEY` (address `canva://account`) and
  renewed under a lease. No Canva token reaches a browser, a log line or an answer.
- **Disconnect** ends the grant at `https://api.canva.com/rest/v1/oauth/revoke` and forgets it.
  Deleting a Slatebox account does the same.
- **Jobs**: design import (`POST /v1/imports`), asset upload (`POST /v1/asset-uploads`) and export
  (`POST /v1/exports`) are Canva jobs. Slatebox polls each one with growing waits (1 s up to 5 s)
  and gives up after two minutes with "Canva is still working on it. Try again in a minute; nothing
  was lost."
- **Limits**: Canva's own rate limits apply per person (for example 20 imports and 20 exports a
  minute). When Canva answers 429, the person is told when to try again. Titles and asset names are
  cut to Canva's 50 characters. An SVG over 3 MB is refused before it is sent (Canva's limit).
- **Hosts**: the Canva client only calls `api.canva.com` and `www.canva.com`, with no redirects.
  Export downloads are fetched only from canva.com, through the app's SSRF-safe fetch.

Code: `enterprise/server/canva/canva.mjs` (the client), `enterprise/server/canva/actions.mjs`
(`canva.status`, `canva.connect`, `canva.disconnect`), `enterprise/server/canva-handoff.mjs` (Save to
Canva), `enterprise/server/canva-import.mjs` (`canva.designs`, `canva.importDesign`). Tests run
against a stubbed Canva: `scripts/canva-connect.test.mjs`, `scripts/canva-import.test.mjs`,
`scripts/canva-save-to.test.mjs`, `scripts/infographic-canva.test.mjs`.

## Owner steps: create the Slatebox integration in Canva (once, for Slatebox Cloud)

Sign in as **tim@slatebox.com**. Do these steps yourself: Slatebox's agents never create vendor apps
or handle the secret. Canva asks for multi-factor authentication on the account before it lets you
create an integration: turn it on first if Canva asks (Settings › Login & security).

1. Open the Canva Developer Portal: [canva.com/developers/integrations](https://www.canva.com/developers/integrations)
   and choose **Create an integration**.
2. Choose **Public** (so anyone can connect once Canva reviews it). Until the review passes, only
   members of your own Canva team can connect, which is enough to test. Accept the Canva Developer
   Terms.
3. **Configuration**:
   - Integration name: `Slatebox`.
   - Description: "Save Slatebox slates to Canva as editable designs or graphics, and bring Canva
     designs into Slatebox as notes you can edit."
   - Under **Credentials**, choose **Generate secret**. Copy the **client ID** (it starts with
     `OC-`) and the **client secret** (it starts with `cnvca`) into your password manager. Canva
     shows the secret once.
4. **Scopes**: turn on exactly these five:
   - Design: `design:meta:read` (read), `design:content:read` (read), `design:content:write` (write)
   - Asset: `asset:read` (read), `asset:write` (write)
5. **Authentication › Add authentication**, under **Authorized redirects**, add both:
   - `https://app.slatebox.com/connectors/oauth/callback`
   - `https://test.slatebox.com/connectors/oauth/callback`
6. Save.

### Put the client id and secret on the server (sealed)

Pick one. The first is preferred.

- **Admin › AI control › Integration apps › Canva** (on app.slatebox.com, then on test.slatebox.com):
  paste the client ID and client secret and save. The secret is sealed with the server's vault key at
  once; the page only ever shows its fingerprint. It works within a few seconds on every pod, with no
  restart.
- **By script** (no UI, nothing printed): put the two values in the server's environment from your
  password manager, for example as a Kubernetes secret, then restart the app:
  `SLATEBOX_CANVA_CLIENT_ID` and `SLATEBOX_CANVA_CLIENT_SECRET`. Both must be set, or neither.
  An entry in Integration apps still wins over the environment.
- **Settings file**: `settings.connectors.oauthApps.canva` with `clientId` and `clientSecret`.

Then open **Integrations › Canva** and choose **Connect**. Canva asks you to allow Slatebox, and the
tile says Connected.

### Canva's review (public availability)

While the integration is unreviewed, only your own Canva team can connect. To let everyone connect:

1. In the Developer Portal, open the integration and fill in what the review asks for: a logo, a
   short description, a link to the privacy policy (`https://slatebox.com/privacy/`) and terms
   (`https://slatebox.com/terms/`), and a support address.
2. Choose **Submit for review**. Canva checks the integration against its Developer Terms and its
   Connect API guidelines (scopes match what the app does, the brand is used correctly, users start
   each action themselves). Canva says the review takes a few weeks.
3. Nothing changes in Slatebox when the review passes: the same client id and secret keep working, and
   people outside your team can connect.

## Self-hosted installs

A self-hosted install registers its own Canva integration the same way, with its own redirect URL:
`<your Slatebox address>/connectors/oauth/callback`. A company on Canva Enterprise can make it a
**Private** integration (only its own Canva organization uses it, no review). Without Canva
Enterprise, make it **Public** and skip the review: until Canva reviews it, only your own Canva team
can connect, which is usually what a company wants.
Then enter it in Admin › AI control › Integration apps › Canva, or set the two environment variables.
Until then Canva shows "Canva isn't set up on this server yet". Integrations are free everywhere.
