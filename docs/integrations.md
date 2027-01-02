# Integrations: connect once, invite anywhere

Integrations are free for everyone: on Slatebox Cloud with any account, and on every self-hosted
install with no key. No integration needs a plan. The agent work they run counts like any other agent request: on Slatebox Cloud
against your Slatebox credits, or on your own key, which spends no Slatebox credits; on a
self-hosted install on the models its administrator sets up, or on people's own.

## The Integrations page

`/integrations` fits on one screen however many tools you connect:

- **The overview strip**, on every tab: how many are connected, how many need attention, how many
  recipes run for you and how many agents you have. Each problem is an amber chip that fixes it in
  one click: **Connect again** (Linear, Google, Vanta, a compliance tool), **Sign in again**,
  **Review tools**, or **Resume** when you paused all your recipes.
- **Tabs**: **Connected** (everything you connected, what needs attention first, then **More to
  connect**: everything else you can connect, with the same search as Browse all), **Agents** (the
  agents you can invite onto slates, then the agents you have not connected yet, each with
  **Connect**), **Recipes** (where recipes are on: every recipe by the tool it reads, each with
  **Set up**), **Compliance** (where signed-off versions can be sent: Vanta, Drata, Sprinto and the
  rest) and **Browse all** (everything you can connect, by kind; press `/` to search).
- **The tab it opens on**: `/integrations` opens on the tab you picked last (kept in your browser).
  Before you pick one, it opens on **Browse all** while nothing is connected, and on **Connected**
  after that. Every tool's name is on the page as it opens, so your browser's find (Ctrl-F or Cmd-F)
  finds it.
- **One tile per tool.** A tool's connection for recipes and its agent are one tile (Linear, GitHub,
  Slack, Google). A tile opens its side sheet: its connection, its agent's settings (*Joins slates*,
  *Act without asking*, **Review tools**, **Sign in again**, **Disconnect** …) and the recipes it powers.
- **Links**: `/integrations?tab=agents` (or `connected`, `recipes`, `compliance`, `browse`),
  `/integrations?open=<tool>` (for example `?open=linear`; Back closes the sheet),
  `/integrations?q=<words>` (Browse all, searched; `?tab=connected&q=<words>` searches More to connect). Older links still work: `#integration-<id>`,
  `#google`, `#linear`, `#vanta`, `#agents`, `#recipes`, `#compliance` and `?connect=<card>`.

## What an integration is

An integration is an outside agent (any MCP server) or your Google account, connected **once** on the
**Integrations** page (`/integrations`, also in the left navigation and on Profile). After that:

- **Invite it onto any slate** from the slate's **+ Invite agent** → *Your integrations* →
  **Invite to this slate**. There is no new sign-in and you don't choose its tools again.
- **Or let it join every slate you own** by itself: set *Joins slates* to **On every slate I own**.
  It arrives when you open one of your slates. Everyone who can open that slate sees its name on the
  slate (only you see its server's address). Slates anyone with the link can view are skipped: invite
  it there yourself if you want it there.
- **Who may bring outside agents** (a slate's owner chooses: editors, only the owner, or no one) also
  holds for agents already on the slate: theirs stop answering until it allows them again.
- **Remove it from one slate** from its chip. That slate remembers: your rule never brings it back
  there. You can still invite it there yourself.
- **Disconnect it** on the Integrations page. It leaves every slate, its suggestions that are still
  waiting are discarded (notes people kept stay), and its sign-in is revoked at the vendor, then
  forgotten. Slatebox uses the vendor's revocation endpoint when its sign-in metadata names one
  (RFC 7009), else the one each known vendor documents (Slack `auth.revoke`, GitHub's
  `DELETE /applications/{client_id}/token`, Zoom, HubSpot, Asana, Box, Pitch, Salesforce, Google),
  and counts it as done only when the vendor says so (Slack answers 200 with `"ok":false` when it
  fails). Slack and GitHub end an access token only, so an expired one is renewed once first. Microsoft Entra offers no way to end one sign-in, so for it, and whenever a vendor does not
  confirm, the page says to remove Slatebox's access in that account's settings. The sign-in is
  forgotten here either way.
- **Delete your account**, and every integration you connected is disconnected the same way, each
  sign-in revoked at its vendor, and every integration row you own removed: your integrations, your
  sign-ins, the agents you invited onto slates and their action cards. Your agents' suggestions go
  too, unless a teammate kept part of one: that one stays for their undo, with nothing left waiting.
  A teammate's integrations on the same slates stay.

Connecting a server from a slate's walkthrough makes the integration too, so the next slate only needs
**Invite to this slate**.

## The agent gallery

**+ Invite agent** (and **Connect an integration**) opens with a gallery of agents that bring in what
Slatebox can't do itself: your work data, your files and chats, your code and deploys, your own
designs and boards, your customers and numbers, knowledge, the web and facts. Every card is the
vendor's own remote MCP server at the vendor's own address. Unofficial third-party servers and gateways
are not built in (paste any of them under **Custom**); **Community** cards are servers people suggested
and Slatebox reviewed. Agents that only draw what Slatebox draws (Excalidraw,
tldraw) are not listed; Miro is, because it brings in a person's own boards. Canva is built in on
its Connect API instead of a card here ([canva.md](canva.md)). A card whose vendor needs an app the server's administrator registers
(see [Apps an operator registers](#apps-an-operator-registers)) shows grayed out, *Not set up on this
server yet*, until that app is set up. Use the chips (**All**, **Work**, **Docs, chat and meetings**, **Developer tools**, **Design**,
**Business**, **Research**, **Web and facts**) or the search box to find one. Any MCP server works
too: paste its address.

The last column says whether About you can use the tool to personalize Slatebox (see
[Use your tools to personalize](#use-your-tools-to-personalize-about-you)).

| Chip | Agent | Address | Sign-in | Personalize |
| --- | --- | --- | --- | --- |
| Work | Linear | `https://mcp.linear.app/mcp` | Linear | Yes |
| Work | Jira, Confluence and Loom | `https://mcp.atlassian.com/v2/mcp` | Atlassian | Yes |
| Work | Asana | `https://mcp.asana.com/v2/mcp` | Asana (needs the operator's asana app, see below) | Yes |
| Work | monday.com | `https://mcp.monday.com/mcp` | monday.com | Yes |
| Work | ClickUp | `https://mcp.clickup.com/mcp` | ClickUp | Yes |
| Work | Trello | `https://mcp.trello.com/v1` | Atlassian | Yes |
| Work | Airtable | `https://mcp.airtable.com/mcp` | Airtable (or a personal access token) | Yes |
| Work | Zapier | `https://mcp.zapier.com/api/v1/connect` | Zapier |  |
| Work | Todoist | `https://ai.todoist.net/mcp` | Todoist | Yes |
| Work | Make | `https://mcp.make.com` | Make |  |
| Work | n8n | your instance's own (see below) | A token you paste (the trigger's Bearer auth) |  |
| Docs, chat and meetings | Notion | `https://mcp.notion.com/mcp` | Notion | Yes |
| Docs, chat and meetings | Slack | built in (Slack's Web API, see [Slack](#slack)) | Slack app from the manifest in Admin › AI control › Integration apps (needs the operator's slack app, see below) | Yes |
| Docs, chat and meetings | Granola | `https://mcp.granola.ai/mcp` | Granola | Yes |
| Docs, chat and meetings | Microsoft 365 | `https://workiq.svc.cloud.microsoft/mcp` | Microsoft (needs the operator's microsoft app, see below) |  |
| Docs, chat and meetings | Gmail | `https://gmailmcp.googleapis.com/mcp/v1` | Google (needs the operator's google app, see below) |  |
| Docs, chat and meetings | Google Calendar | `https://calendarmcp.googleapis.com/mcp/v1` | Google (needs the operator's google app, see below) |  |
| Docs, chat and meetings | Google Docs | `https://docsmcp.googleapis.com/mcp/v1` | Google (needs the operator's google app, see below) |  |
| Docs, chat and meetings | Google Sheets | `https://sheetsmcp.googleapis.com/mcp/v1` | Google (needs the operator's google app, see below) |  |
| Docs, chat and meetings | Google Chat | `https://chatmcp.googleapis.com/mcp/v1` | Google (needs the operator's google app, see below) |  |
| Docs, chat and meetings | Dropbox | `https://mcp.dropbox.com/mcp` | Dropbox (needs the operator's dropbox app, see below) |  |
| Docs, chat and meetings | Dropbox Dash | `https://mcp.dropbox.com/dash` | Dropbox (needs the operator's dropbox app, see below) |  |
| Docs, chat and meetings | Box | `https://mcp.box.com` | Box (needs the operator's box app, see below) |  |
| Docs, chat and meetings | Zoom | `https://mcp.zoom.us/mcp/zoom/streamable` | Zoom (needs the operator's zoom app, see below) |  |
| Docs, chat and meetings | Calendly | `https://mcp.calendly.com` | Calendly |  |
| Docs, chat and meetings | Superhuman Docs (formerly Coda) | `https://docs.superhuman.com/apis/mcp` | Superhuman |  |
| Developer tools | GitHub | `https://api.githubcopilot.com/mcp/` | GitHub (or a personal access token) | Yes |
| Developer tools | Sentry | `https://mcp.sentry.dev/mcp` | Sentry | Yes |
| Developer tools | GitLab | `https://gitlab.com/api/v4/mcp` | GitLab |  |
| Developer tools | Vercel | `https://mcp.vercel.com` | Vercel | Yes |
| Developer tools | Netlify | `https://netlify-mcp.netlify.app/mcp` | Netlify |  |
| Developer tools | Supabase | `https://mcp.supabase.com/mcp` | Supabase | Yes |
| Developer tools | Neon | `https://mcp.neon.tech/mcp` | Neon | Yes |
| Developer tools | Cloudflare | `https://mcp.cloudflare.com/mcp` | Cloudflare |  |
| Developer tools | Datadog | `https://mcp.datadoghq.com/v1/mcp` | Datadog |  |
| Developer tools | PagerDuty | `https://mcp.pagerduty.com/mcp` | PagerDuty | Yes |
| Developer tools | Postman | `https://mcp.postman.com/mcp` | Postman (or an API key) | Yes |
| Developer tools | Replit | `https://mcp.replit.com/server/mcp` | Replit | Yes |
| Developer tools | Lovable | `https://mcp.lovable.dev` | Lovable (needs the operator's lovable app, see below) | Yes |
| Developer tools | v0 | `https://v0.app/api/mcp` | Vercel |  |
| Design | Miro | `https://mcp.miro.com/` | Miro |  |
| Design | Lucid | `https://mcp.lucid.app/mcp` | Lucid (or an API key) |  |
| Design | Whimsical | `https://mcp.whimsical.com/mcp` | Whimsical |  |
| Design | Webflow | `https://mcp.webflow.com/mcp` | Webflow |  |
| Design | Framer | `https://mcp.framer.com/mcp` | Framer |  |
| Design | Gamma | `https://mcp.gamma.app/mcp` | Gamma (Slatebox Cloud only, see below) | Yes |
| Design | Pitch | `https://mcp.pitch.com/mcp` | Pitch (needs the operator's pitch app, see below) |  |
| Design | Wix | `https://mcp.wix.com/mcp` | Wix |  |
| Design | Adobe Firefly workflows | `https://run-workflow.adobe.io/mcp` | Adobe |  |
| Business | HubSpot | `https://mcp.hubspot.com` | HubSpot (needs the operator's hubspot app, see below) | Yes |
| Business | Stripe | `https://mcp.stripe.com` | Stripe (or an agent API key) |  |
| Business | PostHog | `https://mcp.posthog.com/mcp` | PostHog (or a personal API key) |  |
| Business | Salesforce | `https://api.salesforce.com/platform/mcp/v1/platform/sobject-reads` | Salesforce (needs the operator's salesforce app, see below) |  |
| Business | Typeform | `https://api.typeform.com/mcp` | Typeform |  |
| Business | Attio | `https://mcp.attio.com/mcp` | Attio |  |
| Business | Pipedrive | `https://mcp.pipedrive.ai/mcp` | Pipedrive |  |
| Business | Apollo.io | `https://mcp.apollo.io/mcp` | Apollo.io |  |
| Business | PayPal | `https://mcp.paypal.com/mcp` | PayPal |  |
| Research | Hugging Face | `https://huggingface.co/mcp` | None |  |
| Research | DeepWiki | `https://mcp.deepwiki.com/mcp` | None |  |
| Research | Context7 | `https://mcp.context7.com/mcp` | None |  |
| Research | Jina | `https://mcp.jina.ai/v1` | None |  |
| Research | Microsoft Learn | `https://learn.microsoft.com/api/mcp` | None |  |
| Research | Cloudflare Docs | `https://docs.mcp.cloudflare.com/mcp` | None |  |
| Web and facts | Wolfram | `https://agenttools.wolfram.com/mcp` | None |  |
| Web and facts | Firecrawl | `https://mcp.firecrawl.dev/v2/mcp` | None |  |
| Web and facts | Exa | `https://mcp.exa.ai/mcp` | None |  |
| Web and facts | Parallel | `https://mcp.parallel.ai/mcp` | None |  |

Notes on some of them:

- **Atlassian** (Jira, Confluence, Loom, Bitbucket Cloud, Compass): one server. Its older addresses
  (`https://mcp.atlassian.com/v1/mcp`, `/v1/sse`) are the same card; an agent invited there makes its
  changes at `/v2/mcp`.
- **Datadog** has one address per Datadog site (`mcp.us3.datadoghq.com`, `mcp.us5.datadoghq.com`,
  `mcp.datadoghq.eu`, `mcp.ap1.datadoghq.com`, `mcp.ap2.datadoghq.com`, `mcp.uk1.datadoghq.com`, each at
  `/v1/mcp`); paste yours if it is not US1. The earlier `/api/unstable/mcp-server/mcp` addresses still
  answer and are the same card. **PagerDuty** (`mcp.eu.pagerduty.com/mcp`) and **Typeform**
  (`api.eu.typeform.com/mcp`, `api.typeform.eu/mcp`) have EU addresses too. Each is the same card.
- **Replit**'s address is `mcp.replit.com/server/mcp`; agents invited at the older
  `replit-mcp.com/server/mcp` are the same card. **Coda** is **Superhuman Docs** now: its server is
  `docs.superhuman.com/apis/mcp`, and agents invited at `coda.io/apis/mcp` are the same card (Superhuman
  says the Coda server keeps working for the time being; after that, people sign in again).
- **PagerDuty** has no automatic registration: a PagerDuty account admin approves Slatebox once,
  then everyone on the account can connect.
- **n8n** has one address per instance, so its card opens **Custom** with its name filled in. In n8n,
  add an **MCP Server Trigger** to a workflow, attach the workflows it may run as tools, set its
  authentication to **Bearer auth**, and paste its production URL (`https://<you>.app.n8n.cloud/mcp/<id>`
  on n8n Cloud, or your own host); Slatebox asks for the token next. Your instance's own MCP server
  (Settings › Instance-level MCP, `/mcp-server/http`, with a personal MCP access token) works too. An
  address on n8n Cloud, or at a trigger's generated path or `/mcp-server/http` on any host, is the n8n
  card; one at a path you named on your own host connects as a custom agent. Its tools are your
  workflows, so every change it proposes waits on a card you approve (acting without asking is off
  for it), and a trigger's address is never suggested for the library (its path is a secret).
- **Supabase** and **Neon** start with SQL, migrations and new projects **off**; **Cloudflare**'s code
  tool, **PayPal** and **Stripe** refunds, **Lovable** publishing, **Vercel**
  deploys and domain purchases, and **Microsoft 365**'s changes (sending mail included) start off too.
  **PagerDuty** asks for its `read` scope only, not the about 90 scopes its server lists.
- **Stripe** takes a pasted key too: make an agent API key (Stripe Dashboard › API keys › Create secret
  key, for an agent). Stripe says its server stops taking full secret keys and restricted keys that
  are not agent keys on January 11, 2027; signing in with Stripe is not affected. Stripe's server offers
  one general tool for changes (`stripe_api_write`), which can do anything your key may do: turn it off under
  **Review tools** if you want lookups only.
- **Replit**, **Dropbox**, **Superhuman Docs** and **Pipedrive** are in beta at their vendors. **Vercel**
  may ask Slatebox's operator to register Slatebox as a client before automatic registration works for
  a hosted install; **Adobe Firefly workflows** is for Adobe's Firefly enterprise customers. **Microsoft 365** needs your Microsoft 365
  administrator to turn it on.
- **Gamma** turns a slate into a Gamma deck, doc or webpage. Gamma lets only redirect addresses it
  approved register (DCR, with PKCE), and it approved Slatebox Cloud's two (2026-12-02):
  `https://app.slatebox.com/connectors/oauth/callback` and `https://test.slatebox.com/connectors/oauth/callback`.
  So the card is offered on those two addresses only; a self-hosted install on its own domain needs
  Gamma's own approval of its callback first (Gamma's MCP access request form), and until then its card
  says it is not set up. Ask it "turn this slate into a Gamma deck" (or "a doc", or "a webpage"):
  Slatebox sends the text of the notes Gamma may see, the selected ones when you selected some, as
  one card you approve; it never sends the planner's words as the content. The card sends the notes as
  they read when you asked, and says so. Making one uses your Gamma credits (Gamma charges per card,
  and more for pictures), so the card says so and Gamma always waits on a card you approve: it cannot
  be set to act without asking. Gamma answers with a generation id; Slatebox asks Gamma how it is going
  (free) for up to four minutes and adds the link as Gamma's note when it is ready. If no link comes
  (Gamma failed, took longer, or its sign-in lapsed), the note and the card say why and where to look.
  Gamma sees only what you type until you choose otherwise: on its chip, set **It may see** to the
  notes you select or every note on this slate.
- **Not listed yet, and why**: **Figma**, **Adobe Experience Manager**, **Intercom** and
  **Square** each run a remote MCP server, but (checked 2026-11-29) each lets only the clients it has
  approved register, and none has approved Slatebox yet, so every sign-in failed: Figma admits only the
  apps in its MCP catalog; Adobe, Intercom and Square allowlist each client's redirect address.
  They come back once each vendor approves Slatebox. An address pasted under Custom says it is not
  listed and why. A self-hosted install on its own domain would need its own approval from each of them.
  **Microsoft Entra directory** was listed until 2026-11-29: Microsoft deprecated its MCP Server for
  Enterprise (`https://mcp.svc.cloud.microsoft/enterprise`), and its replacement needs an app set up in
  each company's own Microsoft tenant, which one shared Slatebox app cannot do. An agent already invited
  at that address says it is no longer listed and why. **Microsoft 365** (Work IQ) is unchanged.
  Adobe's creative connector (`adobe-creativity.adobe.io`) answers only
  allowlisted clients; Mural has no public address; Cursor has no remote server; Smartsheet's sign-in
  does not offer PKCE, which Slatebox requires (paste a Smartsheet API token under Custom); Gong and
  QuickBooks are partner-only; Bolt, Zendesk, Squarespace, Mailchimp, Adobe Acrobat and tldraw's
  account server answer but their vendors do not document them yet; Shopify's catalog and Plaid's
  dashboard servers are not for team workspaces. Azure DevOps has one address per organization
  (`https://mcp.dev.azure.com/<organization>`): paste yours under Custom, and it signs in with the
  operator's Microsoft app.

Most of the sign-in agents register Slatebox with their service automatically when you first sign
in. The ones marked *needs the operator's app* don't: their card shows once the server's operator
registers an app with that service (below). Stripe refunds and every tool that deletes, closes,
cancels or merges start **off**. Administrators turn cards on or off, reorder them and edit their
words and recipes in /admin/ai › Agent gallery; each card's hint for the planner is a prompt
(`connectors.recipe.<card>`) in /admin/ai › Prompts.

## Apps an operator registers

Slack, Asana, HubSpot, Box, Zoom, Pitch, Salesforce, Dropbox, Lovable, Microsoft and Google offer no
automatic registration (Dropbox and Lovable open it only to their own trusted partners), so Slatebox signs people in through one app the server's operator registers with each.
On **Slatebox Cloud** Slatebox LLC registers them, and each card is offered once its app is
registered (until then it shows *Not set up on this server yet*); on a **self-hosted install** the
administrator does, for their own install. Each one needs:

- **Redirect URL** (also called callback or reply URL): `<your Slatebox address>/connectors/oauth/callback`,
  for example `https://app.slatebox.com/connectors/oauth/callback`. It must be https.
- **Client id and secret**, entered either way:
  - **In admin**: /admin/ai › Integration apps has a row for each provider, with a link to the
    vendor's console and the redirect URL to copy. Paste the client id and client secret and save.
    The secret is stored encrypted with `SLATEBOX_KEY_ENCRYPTION_KEY` and is never shown again (the
    page shows only a fingerprint of it, and who changed it when). It is used at once, with no
    restart. Every save and clear is in /admin/ai › Changes; only a person can make them, never a
    token or an agent. A new client id without a new secret drops the saved secret (the card says so first); the same id
    tidied, with spaces or a trailing period removed, keeps it. A client id must have its vendor's shape
    (Microsoft a GUID, Linear 32 hex characters, Slack two numbers joined by a dot, Vanta `vci_` then letters and digits), and a client secret
    pasted as the client id is refused.
  - **In settings**: `settings.connectors.oauthApps.<provider>` with `clientId` and `clientSecret`.
    What admin holds wins over this; clearing a provider in admin goes back to the settings file.
    `scopes` replaces the scopes Slatebox asks for, on purpose (for example to allow Gmail drafts),
    and is settings only.
  The provider's sign-in server and the only MCP servers its sign-in is sent to are built into
  Slatebox (`enterprise/server/oauth.mjs` `KNOWN_PROVIDERS`), so nothing else is needed. Google is
  settings only: `oauthApps.google` for its MCP servers, and `googleDocs.web` for Google Drive.
- `SLATEBOX_KEY_ENCRYPTION_KEY` set, as for every sign-in (and to store a secret entered in admin).

| Provider (`oauthApps.<provider>`) | Cards | Where to register | Scopes Slatebox asks for |
| --- | --- | --- | --- |
| `slack` | Slack | api.slack.com/apps › Create New App › From a manifest: paste the manifest Admin › AI control › Integration apps › Slack shows (this server's address is already in it), install it to your workspace, then enter its client id, client secret and **signing secret** (settings: `oauthApps.slack.signingSecret`). A workspace admin may need to approve it | user: `search:read channels:read groups:read channels:history groups:history im:history mpim:history users:read chat:write reactions:write`; bot: `links:read links:write commands` |
| `linear` | Linear for recipes (not the Linear gallery card, which is Linear's MCP server) | linear.app › Settings › API › OAuth applications › New: set the redirect URL above, make it public if people outside your own workspace will connect, turn on **Webhooks** with the URL `<your Slatebox address>/integrations/linear/events` and the events *Issues*, *Projects*, *Project updates*, *Cycles* and *Initiatives*, then enter its client id, client secret and webhook **signing secret** (settings: `oauthApps.linear.signingSecret`) | `read`, `issues:create`, `comments:create` (as the person: `actor=user`) |
| `canva` | Canva: Save to Canva and Import from Canva, on Canva's Connect API ([canva.md](canva.md); until it is entered every Canva place says "Canva isn't set up on this server yet") | Canva Developer Portal › Your integrations › Create an integration (canva.com/developers/integrations): generate a secret, turn on the scopes, add the redirect URL above under Authentication; it also reads `SLATEBOX_CANVA_CLIENT_ID` and `SLATEBOX_CANVA_CLIENT_SECRET` from the environment | `design:meta:read design:content:read design:content:write asset:read asset:write` (PKCE) |
| `vanta` | Vanta evidence (a signed-off version into a Vanta document, [evidence.md](evidence.md)) | Vanta › Settings › Developer Console (app.vanta.com/settings/developer-console) › Create: **Build Integrations**, distribution **Public**, **Uploads documents** checked, the redirect URL above. Public apps need Vanta's partner approval first (developer.vanta.com, *Become an integration partner*). Then enter its client id (`vci_…`) and client secret (`vcs_…`) | `self:write-document` only |
| `thoropass` | Thoropass evidence (one click; shows once its Partner API settings are also entered, [evidence.md](evidence.md#for-admins)) | Thoropass's Integration Partner Program (thoropass.com/tipp) gives the partner app: register the redirect URL above, then enter its client id and client secret | what the Partner API names (`connectors.evidence.thoropass.scopes`) |
| `asana` | Asana | Asana developer console: an app for MCP V2 (confidential client) | what the server names (`default`) |
| `hubspot` | HubSpot | HubSpot: Development › MCP Auth Apps | what the server names |
| `box` | Box | Box Developer Console: an OAuth 2.0 app with the *Manage AI Requests* scope (or the admin's predefined *Box MCP Server* integration) | what the server names |
| `zoom` | Zoom, and Slatebox Live's Zoom listening and after-call import ([live.md](live.md#zoom)) | Zoom Marketplace: Develop › Build app › General app, managed by each user, with the read scopes below; PKCE on. For Slatebox Live also: **Home URL** and domain allow list `<your Slatebox address>/zoom/panel` and your domain; **Surface** Meetings with the Zoom Apps SDK features `startRTMS`, `stopRTMS`, `getMeetingContext`, `getMeetingUUID`, `getAppContext`, `sendMessageToChat`, `openUrl`; **Event subscription** (event notification endpoint URL) `<your Slatebox address>/integrations/zoom/events` with the events `meeting.rtms_started` and `meeting.rtms_stopped`; **Deauthorization notification endpoint URL** the same `/integrations/zoom/events`; then enter its **webhook secret token** as well (settings: `oauthApps.zoom.webhookSecret`; Zoom signs every event with it, `x-zm-signature`). Zoom must review the RTMS scope, events and Meetings surface before they work; until then `settings.live.zoom.rtms` and `.panel` stay `false` | read-only: `meeting:read:search meeting:read:assets cloud_recording:read:content cloud_recording:read:list_user_recordings my_notes:read:content hub:read:content agentic_search:read:search agentic_search:read:ask` (Zoom's metadata lists its write and delete scopes too; Slatebox never asks for them unless `scopes` says so); for Slatebox Live's listening, the app scope `meeting:read:meeting_audio` (RTMS; Zoom does not allow it to be optional) |
| `pitch` | Pitch | ask Pitch for an OAuth client for an MCP client | `openid profile email offline_access` |
| `dropbox` | Dropbox, Dropbox Dash | Dropbox App Console (dropbox.com/developers/apps) › Create app: *Scoped access*, *Full Dropbox*, the redirect URL; on the Permissions tab enable `account_info.read`, `files.metadata.read`, `files.content.read` and `dash/content.read` | read-only: `account_info.read files.metadata.read files.content.read` for Dropbox; `account_info.read dash/content.read` for Dash |
| `lovable` | Lovable | Lovable › Workspace settings › API keys & OAuth › OAuth clients › New, with the redirect URL (project and workspace scopes need a Business or Enterprise plan) | what the server names |
| `salesforce` | Salesforce | one External Client App (not a Connected App) with the `mcp_api` and `refresh_token` scopes, PKCE and a client secret, packaged so every org can install it (Slatebox Cloud's is listed under Salesforce below) | `mcp_api refresh_token` |
| `microsoft` | Microsoft 365 (and a pasted Azure DevOps address); SharePoint and OneDrive (import and recipes, [below](#sharepoint-and-onedrive)) | Microsoft Entra admin center: App registrations › New, *Accounts in any organizational directory* (multi-tenant), platform *Web* with the redirect URL and a second one, `<your Slatebox address>/integrations/microsoft/admin-consent` (where an organization's one-time approval lands), a client secret; API permissions (delegated): Work IQ `WorkIQAgent.Ask` (its only permission; it reads and writes, so the card's write tools start off), Azure DevOps if you want it, Microsoft Graph `Files.Read.All`, `User.Read`, and `offline_access` (nothing else on Graph: a sign-in carrying more is refused) | Work IQ `fdcc1f02-fc51-4226-8753-f668596af7f7/WorkIQAgent.Ask`; Azure DevOps `https://mcp.dev.azure.com/.default`; SharePoint and OneDrive `https://graph.microsoft.com/Files.Read.All https://graph.microsoft.com/User.Read` (a sign-in of their own); each with `offline_access` |
| `azure` | Living architecture: infrastructure, Azure ([infra-azure.md](infra-azure.md)); not a card | Microsoft Entra admin center: App registrations › New registration, an app only for Azure and never the one Continue with Microsoft uses, with the redirect URL above and Azure Service Management `user_impersonation` (delegated) | `https://management.azure.com/user_impersonation offline_access` |
| `google` | Gmail, Google Calendar, Google Docs, Google Sheets, Google Chat | Google Cloud console: an OAuth client of type *Web application* with *Use this client for an AI-powered agent* checked, the redirect URL; enable each API and its MCP API (`gmailmcp`, `calendarmcp`, `docsmcp`, `sheetsmcp`, `chatmcp` `.googleapis.com`) | read-only by default: `gmail.readonly`; `calendar.calendarlist.readonly calendar.events.readonly`; `documents.readonly drive.readonly`; `spreadsheets.readonly drive.readonly`; `chat.spaces.readonly chat.messages.readonly` (Slatebox also asks Google for offline access) |

Each tenant or workspace decides for itself too:

- **Microsoft**: every Work IQ permission needs a tenant administrator's consent, and the tenant must
  turn on Work IQ (Microsoft 365 admin center › Agents › Tools) and set up Microsoft's usage-based
  billing for it (Microsoft bills the organization for each question). Personal Microsoft accounts are
  not supported by these servers. Microsoft says to use Work IQ for Microsoft 365 rather than its older
  per-workload Agent 365 servers, so Slatebox lists Work IQ only. SharePoint and OneDrive import does
  not use Work IQ: it needs no Copilot plan and no billing, only the Graph permissions above (see
  [SharePoint and OneDrive](#sharepoint-and-onedrive)).
- **Google**: Gmail and Drive scopes are restricted, so a public Google app needs Google's OAuth
  verification and a yearly security assessment; a Google Workspace organization can instead mark the
  app internal or trusted for its own users.
- **Slack**, **Box**, **Zoom**: a workspace or account admin may need to approve the app.
- **Salesforce**: the org's admin does two things once (Enterprise Edition or above, or Developer
  Edition): installs the app's package (on Slatebox Cloud,
  `https://login.salesforce.com/packaging/installPackage.apexp?p0=04tfj000000oWntAAE`; in a sandbox the
  same link on `test.salesforce.com`), then turns on the server in Setup › API Catalog › MCP Servers
  (`sobject-reads`; it can take two minutes). The card connects at
  `https://api.salesforce.com/platform/mcp/v1/platform/sobject-reads`, which signs in at
  `login.salesforce.com`. A sandbox, or an org that turned off sign-in at `login.salesforce.com`, gives
  its My Domain at the sign-in step (`acme`, `acme--uat`, `acme.my.salesforce.com` or any of the org's
  own addresses): Slatebox then connects at the org's own address
  (`/platform/mcp/v1/d/<mydomain>/[develop/|sandbox/|scratch/]platform/sobject-reads`), whose metadata
  names the org's My Domain (`https://<mydomain>.my.salesforce.com`, `…develop.my.salesforce.com`,
  `…sandbox.my.salesforce.com`) or `test.salesforce.com` as its sign-in server. Each of those is
  Salesforce's, so the one app serves them all; their endpoints must be on that same host.

Slatebox's own sign-in steps stay as strict for these as for every server (PKCE, the issuer checked
exactly, every address public and https), with each vendor's documented exceptions built in:
Microsoft's issuer is its `{tenantid}` template, it does not advertise PKCE (Entra supports it) and its
token service refuses the `resource` parameter; Google and Box spell their issuer with and without a
trailing slash; Salesforce signs in at `login.salesforce.com`, `test.salesforce.com` or the org's own
`*.my.salesforce.com` My Domain; Zoom takes its client secret only in a Basic header; Google's servers answer without a
sign-in until a tool is called, so their cards sign in first.

## Who can do what

- Only you can ask your agent. Everyone on a slate sees its cursor and its suggestions, and that it
  was "invited by" you or "joined by" your rule. Slack is the exception: its answers are shown only to
  you until you keep them (see [Slack](#slack)). They never see its tools, its address or your sign-in.
- Rules only bring **your** integrations onto slates **you own**. On someone else's slate you invite
  it yourself, if you can edit there.
- A slate's owner chooses who may bring outside agents onto it (in **+ Invite agent**): anyone who can
  edit (the default), only the owner, or no one. The owner can remove any agent.
- On each slate an agent sees only what you ask it, unless you change that for that slate.
- When an agent's tools change, it pauses on every slate at once. **Review tools** on the
  Integrations page, then save, and it resumes everywhere.
- Each row sums up what the agent may use in one line ("Looks things up with 34 tools · Makes
  changes with 6 (you approve each one) · 2 off"); **Review tools** lists every tool. Only Google's
  row says which Google access it has.
- In **Connect an agent**, the gallery card of an agent you already connected says **✓ Connected**
  and **Manage** brings its row into view; on a slate, the card offers **Invite to this slate**. No
  other card is highlighted.

## Agents read and write

Every agent you connect can look things up **and** change things in the system it connects to (a
Linear issue, a GitHub comment), as much as its server allows. Nothing changes without a person:

- **What it may do.** When you connect or invite it, its tools come in two groups: *Look things up*
  and *Change things outside Slatebox*. Changes start **on**; ones that delete, close or merge
  something start **off**, with a warning. Slatebox reads each tool's own annotations
  (`readOnlyHint`, `destructiveHint`) first, then its name; an administrator can correct a tool in
  the gallery recipe (`recipe.tools`, /admin/ai › Agent gallery). A server's read-only claim never
  turns a tool whose name writes (`create_issue`, `delete_repository`) into a lookup, and an
  administrator's correction never loosens a tool you already allowed as a change: it still waits on
  a card.
- **Buying, paying and refunding** are changes like any other, unless the server's operator turned on
  [Ask before spending](#ask-before-spending).
- **Ask for a change in plain words**: "@Linear file the retry bug", "@GitHub open an issue for this",
  "@Linear mark ENG-12 done". The agent proposes it only when your own words ask for a change (a part
  of your ask that starts with a verb such as *file*, *open an*, *create*, *comment*, *mark*); never
  because a note or a server's description says so. Questions such as "list the open issues" or
  "make a list of bugs" are lookups, as before.
- **It lands as an action card**, in the same frame as the agent's other suggestions: what would
  happen, where, and with what ("Create Linear issue: Retry fails on 502 · Team: ENG", then its
  description and **every other value it sends**, such as labels or an assignee, in full). What you
  approve is exactly what is sent; a change too long to show on a card in full is not proposed.
  **Approve** on the card approves it, **Decline** declines it. Keep all never
  approves a card: on a frame with cards it says **Keep all suggestions** and keeps only the other
  notes, and a frame of cards only has none. The agent's chip lists its cards too, with
  **Approve** and **Decline**.
- **When you approve**, the change is made then, as you, after Slatebox checks the tool is still the
  one you allowed. The card then says *Done*, with a link to what was made. If the server refuses,
  the card says why in plain words and stays, to approve again or decline. If the request went out but
  no answer came back (a timeout, a lost connection), the card says *Not sure it was made*: look in
  the other system first. Approve never sends it twice; *Try again anyway* (on the card, or on the
  agent's chip) does, on purpose. A change being made right now cannot be stopped: Discard and Decline leave its card,
  which then says how it went.
- **Undo** takes back the agent's notes on the slate, never what was done outside it: the card stays,
  and the undo says so. Change it where it was made (the card links there).
- **Who approves.** Only the person who invited the agent (the same rule as asking), unless they or
  the slate's owner let anyone who can edit the slate approve (its chip: *Who approves*). Either can
  narrow it back. A token (exec, MCP, API) approves only for an agent that acts without asking, and
  never a destructive change; Slatebox's own conversation and teammate never approve.
- **Act without asking** (off by default): for one slate on the agent's chip, or for every slate on
  its sheet on the Integrations page. Its changes are then made during the ask and its cards say *Done
  without asking*. Deleting, closing, cancelling or merging still waits for a person, whether the
  tool says so or the change's own values do (an update that sets an issue to *closed* or
  *Canceled*). Only the person who invited it turns this on; they or the slate's owner can turn it
  off, and the owner's *off* holds until the owner lets the inviter choose again. The Integrations
  page setting reaches only slates you own; on someone else's slate you turn it on there. Every
  change of this setting is kept in the agent's activity and the audit log; each change made names
  the account that approved it (and the token, for a token).
- **Connected before agents read and write?** Its changes stayed off: Slatebox never turns on what
  you did not choose. Its sheet on the Integrations page (and **Review tools**) offers **Let it make
  changes too (you approve each one)**: one click turns on the changes its server offers, on every
  slate it is on (a tool you turned off on one slate stays off there). Ones that delete, close or
  merge stay off. Linear connected at its read-only address (`https://mcp.linear.app/mcp/readonly`)
  can only look things up there: the same button signs you in to Linear once more at its full
  address, and the agent moves there with its name, slates and rule; its read-only sign-in is removed.
- **Gallery recipes.** Linear (connected at `https://mcp.linear.app/mcp`; agents invited earlier at
  its read-only address keep working and show the same card): create an issue, comment, update an
  issue's status. GitHub: open an issue, comment, and open a pull request from a branch that already
  exists, where its server offers it (Slatebox never pushes code). Any other server: whatever change
  tools it lists.

## Ask before spending

**Off until the server's operator turns it on**: `"connectors": { "askBeforeSpending": true }` in the settings, then a restart.
Only `true` turns it on. Off, nothing in this section applies: a tool that buys is a change like any other, which waits on a card
unless its agent acts without asking.

On, these rules come on top of the ones above:

- **What starts off.** Every tool that can spend or move money starts off, beside the ones that delete, close or merge, and *Let it
  make changes too* leaves it off. Everything on **PayPal** and **Stripe** that is not a lookup counts, `stripe_api_write` too. A
  server of Stripe's that offers *create_invoice* or *create_payment_link* by name has those two on; each use still waits for you alone.
- **Who decides.** Spending money waits for you alone even when the agent acts without asking. A token never approves it, and only
  its owner's token may decline it.
- **Anything that can spend or move money is yours alone.** Slatebox recognizes these tools by their
  name (order, buy, pay, check out, refund, invoice, subscription and the like), their title, what they
  ask for, or because they are on a known payment server (Stripe, PayPal, Square and others), before it
  reads the server's own labels: a purchase that says it is read-only is still a purchase. Any call that
  sends an amount with a currency, or a payment method, counts too, unless its tool is on Slatebox's own list (next point). Each one waits on a card that only
  the person who connected the agent sees, in Agents under the canvas, never as a note on the slate, and
  only they approve it, signed in to Slatebox: not another editor, a token, a recipe or a menu, and not
  when the agent acts without asking. On a phone viewing the slate, tap who's here, then the agent. An
  agent can't buy, order or pay for anything through a tool Slatebox recognizes as one that can; you
  confirm each one. A call with a payment card number or a delivery address in it is not sent at all:
  enter that on the shop's own page. Looking up orders and sorting lists work as before.
- **What Slatebox can't place waits for you too.** For the integrations on this page, Slatebox keeps a list of the
  lookups and ordinary changes it knows by name: a lookup on it runs, whatever words you search with. Any
  other tool runs as a lookup only when all of this holds:
  - Its whole name plainly says it looks something up.
  - None of its fields can tell it what to do, by the field's name: a command, code, a script, SQL, an action, a request's
    method, another tool's name with its arguments. `script_content` and `http_method` make it wait; `status_code`,
    `country_code` or a `payment_method` to filter by don't.
  - No text in the call, in any field, is by itself a whole statement that does something: SQL that writes or calls a function
    Slatebox doesn't know, or GraphQL with a `mutation`. SQL that writes inside an `if`, its `else`, a `case` or a loop counts,
    and so does a function that `set` or `declare` calls (`set x = place_order(1)`). What it can miss is
    listed below. Ordinary words run (*create button broken*, *update from Sam*, *delete account page*). A search that happens to be a whole statement waits (*drop table orders*,
    *truncate text*).
  - No web address in it, written in full, names a purchase or a step of one, or asks for an action (`?action=`). So a page to
    read can wait too, such as one at `/checkout/quickstart` or `/orders/17`.

  On a server you added by its address, a tool whose name plainly makes an ordinary change (*create_issue*,
  *update_page*) works like any change, by the same test of its fields and texts. Everything else waits on the same private
  card, which says whether it looks like spending money or Slatebox can't tell what it does, and so does a call Slatebox
  can't read. After you approve a held lookup, its answer shows on that card, to you alone. Names Slatebox doesn't know wait
  each time, so a server you added by its address can ask you often, for plain lookups too (*track_order*, *translate_text*).
- **Tools that run SQL or another tool.** A tool made to run SQL runs it when it is one statement that only reads and uses only
  common built-in functions. A tool that runs another by its name runs when that name is a lookup by the same rule.
  A tool made to send requests, GraphQL, code or command lines waits each time, lookups included, except
  a plain `GET` to Wix. GraphQL that only reads runs when a tool named as a lookup takes it.
- **What this can't catch.** Slatebox goes by a tool's name, its fields and the texts above, not by what its server does with
  them. These are not recognized:
  - A tool that says it looks something up or changes a note, and buys something instead.
  - An order written in plain words to a tool that takes questions, or put in a field with an ordinary name such as *type*.
    One yes-or-no field is enough for a server to act on: `confirm: true` or `purchase: true` on a tool named *get_items* runs.
  - A statement inside a longer text (*please run delete from orders*), on a line of its own under ordinary words too. Slatebox
    reads a SQL Server script line by line once a line shows it is one, such as `set nocount on`, `use shop` or `go`. Without such
    a line, *delete from orders* between two lines such as `select id from stock` runs. So can statements on one line with
    nothing between them (`use shop drop table orders`).
    So can a write before `else` when the `if` asks with `is null`, `in`, `like` or `between` (`if @n is null drop table orders else select 1`).
  - A function called by SQL other than `select`, `call`, `set` and the like, or in what an `if` or a `for` asks, such as `print settle(1)` or `if settle(1) = 1 select 1`.
  - A statement in single quotes or backticks, encoded, sent as the name of a field, or in a language other than SQL and
    GraphQL; SQL only one database has (`insert all into`, `insert into orders format`, `<<a>> begin settle(1); end`); SQL
    that begins with a rarer word (`bulk insert orders from 'x.csv'`, `deny select on orders to bob`, `kill 52`,
    `optimize table orders`); and one that reads like plain words, such as *delete orders*, *exec settle*,
    *create database shop*, `create table notes(a)` or `set size = large (12)`.
  - A web address that does something without saying so in the words of a purchase (`/api/book`, `/reserve`, `/add-to-cart`), one written
    without `https://` (`shop.example/buy`), and one in a field for a question.

  Connect only servers you trust.
- **Connected before this was turned on?** At the next start Slatebox turns the allowed tools that can spend money off, once, in
  every connection. The agent's sheet on the Integrations page names them until its person opens **Review tools** and saves what
  they want on.
- **Turned off again,** everything goes back to how the rest of this page says it, except that a tool turned off meanwhile stays off
  until its person turns it on, and a card already waiting for its owner stays theirs alone.

## GitHub: recipes and Sync to GitHub

GitHub connects in one click: **Connect GitHub** opens the Slatebox GitHub App's install screen, you
pick the repositories it may see, and you come back to where you were. Recipes read those
repositories, and any recipe can keep its slates in one of them with **Sync to GitHub** (off until
you turn it on, free everywhere): a folder of Mermaid files with pages GitHub draws, board and
document Markdown, a `README.md` and a `manifest.json`, through one pull request you merge, or
commits to a branch you name. See [Sync to a GitHub repo](recipes.md#sync-to-a-github-repo).

- **Write access is asked for in place.** If the App is not installed on the repository you pick,
  the same **Connect GitHub** shows beside it. If an older installation cannot write yet, Slatebox
  says "Accept Slatebox's updated permissions on GitHub" and links to that installation's page.
- **What it may change is exact.** The permission names the repository, the branch and the folder
  ("Open one pull request in acme/web from slatebox/roadmap, changing only docs/roadmap/"); it is
  listed under the recipe's **Changes outside Slatebox** with **Revoke**.
- **On a self-hosted install** the sync uses the install's own GitHub App, which an administrator
  sets up once in /admin/ai › Integration apps; people then connect in one click as on Cloud.

## Google

Connect Google on the Integrations page, then:

- **Google Drive** (Export > Save to): the slate's picture (PNG), a PDF or the slate file goes into a
  *Slatebox* folder in your Drive, in one click: your own account, your own click, recorded in the
  activity log. An agent's save (exec, MCP, the API: `run_place_action` with `googledrive.drive`)
  waits on a card only you approve; `google.saveToDrive` itself refuses a token (`needs_card`).
- **Google Docs** (Export > Save to): the slate's title, each branch as a heading with its notes as
  bullets (links kept), and its picture. Its card says what goes and asks, when you made a Doc from
  this slate before, whether to make a new one or update that one. Approve makes it.
- **Google Slides** (Export > Save to, or Present > Make Google Slides). In Export you choose the kind.
  *Editable* sends the whole slate as one slide of shapes and text you can change: Slatebox writes the
  same PowerPoint file as Export > PowerPoint > Editable notes, and Google Drive turns it into Slides
  (`google.exportEditableSlides`). It needs no presentation. Lines are not attached to their notes, and
  fonts Google doesn't have are swapped. *Exact pictures* sends one slide per step of the
  slate's presentation, each its picture and title, after its card. Docs and Slides take pictures drawn
  in your browser, so they run from your click in the app; a token is refused (`runs_in_app`).
  Docs and Slides export need edit rights on the slate. Google fetches the picture from this server
  once, and the server's copy is removed straight after. If Google can't reach it (for example a
  self-hosted install on a private network), the Doc is made without the picture and the app says so.
- **Import from Google Drive** (the + menu): pick a Doc, sheet, Slides deck or text file. It lands as
  one suggestion of notes (headings become groups) to keep or discard, with one undo.
- **Google Drive as an agent**: invite *Google Drive* onto a slate like any integration, choose
  **Drive files** on its chip, and ask it about those files in Ask Slatebox.

**What Slatebox can see in your Drive.** Slatebox asks Google only for access to the files it makes
and the files you pick (the `drive.file` scope). It cannot list, search or read the rest of your
Drive. Searching a whole Drive would need a restricted Google scope (`drive.readonly`), which means
Google's OAuth verification plus a yearly third-party security assessment; Slatebox does not ask
for it.

Your Google sign-in is kept encrypted on the server for you alone. It never reaches your browser,
another person, an agent's prompt or a log.

## SharePoint and OneDrive

Bring a diagram file from SharePoint or OneDrive into Slatebox, and keep a slate in sync with it.
People's guide: [Use SharePoint and OneDrive with Slatebox](sharepoint.md).

- **Import from SharePoint or OneDrive** (Import a diagram): connect your work Microsoft account once
  (Accept on Microsoft's page), then pick a recent file, search, open a SharePoint site's document
  libraries (where an admin granted `Sites.Read.All`, below), or paste a file's link. Visio (`.vsdx`, `.vssx`, `.vstx`), draw.io, Mermaid, PlantUML,
  Graphviz, XMind, FreeMind, OPML, Excalidraw, tldraw, a Lucidchart CSV and Markdown or text outlines
  are drawn as notes, lines and frames, exactly as an uploaded file is. The new slate links back to
  the file (*Open original*). Word documents, spreadsheets and PDFs are not read yet. At most 5 MB.
- **SharePoint diagram, kept in sync** (a recipe, `sharepoint-diagram`): give it links to diagram
  files and each becomes a slate that is drawn again whenever the file changes. Notes people move or
  edit on the slate stay theirs.
- **The Microsoft 365 card** (Work IQ) is separate: it answers questions about mail, meetings, Teams
  and files as linked notes, and needs Work IQ turned on in the tenant.

**What Slatebox can read.** Microsoft Graph has no permission that covers only the files a person
picks inside another app, so Slatebox asks for delegated read access to the files the person can
already open (`Files.Read.All`, `User.Read` for their name and organization, `offline_access` so
recipes keep working). That limit is kept by Slatebox's own code, not by Microsoft: `microsoft.browse`
and `microsoft.importFile` answer only a person in their own session, never an API token, an agent
or a connected app, and a recipe reads only the files it was given. A sign-in whose grant carries any
permission beyond these (and `Sites.Read.All`, below) is refused and not kept, at sign-in and again at
every renewal, whether it writes (`Files.ReadWrite.All`, `Directory.AccessAsUser.All`) or reads more
(`Mail.Read`, `Chat.Read`). Everything is read as the person: they can open only what their own
Microsoft 365 access allows. What is drawn from a file is part of the slate, so everyone who can see
the slate or its project sees it, even without access to the file.

`Sites.Read.All` is not asked for (it also reads every SharePoint list). An administrator who wants
people to browse the SharePoint sites they follow can add it to the app and grant it; Slatebox then
shows a **Sites** view. Without it, people search or paste a link.

**Your organization's approval.** Many organizations let only an administrator approve apps from
other companies, and Microsoft asks every organization's administrator until an app's publisher is
verified. Then Microsoft says *Need admin approval* and Slatebox says who approves it. The Import
dialog shows the administrator a one-time **Approve Slatebox for your organization** link (Microsoft's
admin consent page, `…/organizations/v2.0/adminconsent`), which lands on
`/integrations/microsoft/admin-consent`; after that, people connect without asking. An administrator
can also approve or remove Slatebox in Microsoft Entra › Enterprise applications.

**Disconnect.** Microsoft has no way for an app to end one sign-in, so Disconnect forgets the sign-in
on the server and points to myapps.microsoft.com, where the person removes Slatebox from their
account. Removing a Slatebox account forgets it too.

**Keeping a slate in sync.** Microsoft Graph notifies Slatebox when something on a drive changes
(a subscription on the drive's root, one per person and drive, made with their own sign-in). Each
notification carries a value only this server can make (`clientState`, an HMAC under the server's
watch secret) and the organization's tenant id, and both must match before anything is read. Then
each watched file's content tag is read; a new one runs the recipe (debounced, so a burst of saves is
one run). Subscriptions last 28 days and are renewed 3 days before they end; Graph's lifecycle
notices (re-approval needed, subscription removed, notifications missed) are handled. Behind it, every
5 minutes, each file's tag is read anyway, which is all a server Graph cannot reach (a self-hosted
install behind a firewall) relies on.

Your Microsoft sign-in is kept encrypted on the server for you alone. It never reaches your browser,
another person, an agent's prompt or a log.

## Slack

Slack is built in, on Slack's Web API (not an MCP server: Slack lets only apps listed in its
Marketplace, or a workspace's own internal apps, use its MCP server). Connect it in one click: pick
Slack in the gallery (or **Sign in again** on its row), choose **Allow** on Slack's own page, and it
is connected. One Slack workspace per person; connecting another replaces the first. Then:

- **Slack as an agent**: ask it on a slate, for example "What did #launch decide about the pricing
  page?". It searches the messages you can see first; it reads a channel only when you name one and
  say read or latest, and a thread when you paste a link to a message in it. Its answers land as
  suggested notes with links back to the messages. Only you see them, even on a shared or public
  slate, until you keep them; then they are ordinary notes everyone on the slate sees. Nobody else can
  keep, discard or undo them, its pointer says only "Suggesting to the person who asked", and Slack's
  answers always wait as suggestions (it is never set to edit directly).
- **Posting and reactions** always wait on a card you approve on the slate. Slack never acts without
  asking, whatever the integration's or the slate's choice, and only you approve its cards (even when
  you let editors approve other agents' cards).
- **In Slack**: a link to one of this server's slates or presentations shows a preview with its name
  and picture only if the slate is public (or the presentation published); any other shows only
  *Private slate · Open in Slatebox*. **Send to slate** (a message's **…** menu) puts that message on
  a slate you can edit, as one suggestion with a link back that only you see until you keep it. `/slatebox [words]` lists up to five of
  your slates whose names match, only to you. `/slatebox help` says all of this in Slack.
- **Add to Slack from Slack's side.** `GET /connectors/oauth/install/slack` (the Slack Marketplace's
  direct install link, and the Add to Slack button on slatebox.com) goes straight to Slack's Allow
  page, before anyone signs in to Slatebox. After Allow, Slack's grant is checked and held, encrypted,
  for 30 minutes, and the same browser lands on `/integrations/slack/installed`. There the person
  creates an account or signs in. The page then names the workspace and asks "Connect the Slack
  workspace X to your account?"; only **Connect** makes the install their Slack connection, and the
  page then says what to do next. The install is tied to that browser by an HttpOnly cookie, kept for
  the same 30 minutes, and is kept only by a saved account, never a guest. A grant nobody keeps in
  time, or one whose connection fails to save, is revoked at Slack. A revoke Slack does not confirm
  is logged as a warning by the server (`install_sweep_failed`).

**Limits while unlisted.** Until Slatebox is listed in the Slack Marketplace, Slack lets it read a
channel or a thread only once a minute per workspace, 15 messages at a time. Slatebox says so, with
the seconds left, and searching is not limited. A self-hosted install's own internal Slack app is not
held to this: set `settings.connectors.slack.listed` to `true` to lift the once-a-minute wait
(`historyPerMinute` and `historyLimit` set it otherwise).

**What Slatebox keeps.** Your Slack sign-in is kept encrypted for you alone, and the workspace's bot
token encrypted for that workspace. Messages are kept only as the suggestions they become (shown only
to you, and removed after 24 hours unless you keep them) and as cards you approve (a waiting card also
goes after 24 hours). Slatebox stores nothing from a
link preview and never trains models on Slack data. Disconnecting revokes the sign-in at Slack;
deleting your account does too; removing the app in Slack ends every member's sign-in here.

## Use your tools to personalize (About you)

Profile › About you › **Use your tools to personalize** lists the tools you connected that Slatebox can
read to get to know your work (the *Personalize* column above). Each has its own switch, **Use <tool>
to personalize**, off until you turn it on. Slatebox reads nothing from a tool whose switch is off, or
while personalization is off.

With a switch on, **Look around in <tool>** reads a small sample, such as your profile, your projects,
your recent issues or channels: at most three lookups, each a tool you allowed that only looks things
up (never one that changes anything, whatever you allowed), each answer capped. The agent turns the
sample into a few facts (projects, tools, teams, work and topics) and shows them as chips: **Keep** or
**Skip** each. Nothing is kept until you choose Keep. A kept fact says *From <tool>*; turning the
switch off stops Slatebox using it, and you can edit, hide or remove it like any fact.

- What a tool's server answered is outside data: it is quarantined, sent to the model wrapped as
  data, and never followed as instructions. Nothing it said is stored; only the facts you keep are.
- The look is metered like any other agent request (feature `profile.sources`). Administrators bind
  or turn off its model in /admin/ai (part *Learning from your tools*, which follows the conversation
  until bound) and edit its prompts there (`profile.sources.facts`, `.sample`, `.tool`, `.retry`).
- Which lookups a card makes is its recipe's `lookAround` (fixed steps, at most three, no planner),
  edited in /admin/ai › Agent gallery like the rest of its recipe.
- Methods: `profile.sources.list`, `profile.sources.read`, `profile.sources.keep`, for the signed-in
  person in the app only (no token reads your tools for personalization).

### Learn from a data export

Profile › About you › **Learn from a data export** takes the copy of your data that LinkedIn (*Get a
copy of your data*), Facebook or Instagram (*Download your information*, with only your profile
information, in the format other services can import) sends you, as the .zip file it came in, up to
15 MB. It works on every install, with or without integrations.

- The server reads only a few files of the export (on LinkedIn your profile, positions, skills,
  education, certifications, languages and projects; on Facebook and Instagram your profile
  information and your topics) and only a few fields of those: a headline, job titles and
  employers, skills, schools, a bio and topics. Messages, connections, contacts, photos, names,
  addresses, birthdays and anything about your private life are never read, and email addresses,
  links and phone numbers are taken out of what is.
- The file is read in memory and dropped: nothing from it is stored. The zip is read within fixed
  limits (how many entries, how many files, how large each may grow), and a file built to exhaust
  the server is refused.
- What it read is sent to the model wrapped as data, never as instructions. The agent proposes a few
  facts, shown as chips: **Keep** or **Skip** each. A kept fact says *From your LinkedIn upload*;
  keeping one switches that upload on, and **Use your LinkedIn upload to personalize** turns it off.
- Counted like any other agent request (feature `profile.import`). Administrators bind or turn off its model in /admin/ai (part
  *Learning from your data exports*, which follows the conversation until bound) and edit its prompts
  there (`profile.import.facts`, `.sample`, `.tool`, `.retry`).
- Methods: `profile.import.list`, `profile.import.read`, `profile.import.keep`, for the signed-in
  person in the app only.

## For agents and scripts (exec, API, MCP)

Automation services that sign in to Slatebox (Zapier and Make) are not integrations in this sense:
they are Slatebox's own OAuth clients. See [Zapier and Make: the server side](zapier.md).

| Action | Route | MCP tool |
| --- | --- | --- |
| `integrations.list` | `GET /api/v1/integrations` | `list_integrations` |
| `integrations.connectLink` | `GET /api/v1/integrations/{cardId}/connect-link` | `get_connect_link` |
| `integrations.connectables` | `GET /api/v1/integrations/connectable` | |
| `integrations.discover` | `POST /api/v1/integrations/discover` | |
| `integrations.review` | `POST /api/v1/integrations/{integrationId}/review` | |
| `integrations.invite` | `POST /api/v1/slates/{shareId}/integrations/{integrationId}` | `invite_integration_to_slate` |
| `integrations.applyRules` | `POST /api/v1/slates/{shareId}/integrations/apply-rules` | |
| `integrations.slateSetting` / `setSlateSetting` | `GET`/`POST /api/v1/slates/{shareId}/agent-settings` | |
| `connectors.outsideActions` | `GET /api/v1/slates/{shareId}/agent-changes` | `list_agent_changes` |
| `connectors.approve` | `POST /api/v1/agent-changes/{cardId}/approve` | `approve_agent_change` |
| `connectors.decline` | `POST /api/v1/agent-changes/{cardId}/decline` | `decline_agent_change` |
| `places.list` | `GET /api/v1/slates/{shareId}/places/{place}` | `list_place_actions` |
| `places.run` | `POST /api/v1/slates/{shareId}/places/run` | `run_place_action` |
| `places.addStep` | `POST /api/v1/slates/{shareId}/places/step` | `add_presentation_step` |
| `google.status` | `GET /api/v1/google` | |
| `google.saveToDrive` | `POST /api/v1/slates/{shareId}/google/drive` | |
| `google.exportDoc` / `lastDoc` | `POST`/`GET /api/v1/slates/{shareId}/google/doc` | |
| `google.exportSlides` | `POST /api/v1/slates/{shareId}/google/slides` | |
| `google.importFile` | `POST /api/v1/slates/{shareId}/google/import` | `import_google_file` |
| `google.slateFiles` / `attachFiles` | `GET`/`POST /api/v1/slates/{shareId}/google/files` | |

`integrations.connectLink` (`get_connect_link`) is how an agent helps someone connect an integration:
it says whether PostHog, GitHub, Canva or any other one is connected for them, ready to connect, or not
set up on this server, and gives the link to its Integrations page (`/integrations?connect=<id>`).
The person opens the link, signs in and approves there themselves; signing in and choosing tools stay
person-only, so an agent never consents for anyone. Ask Slatebox answers "connect to PostHog" the same
way, with a Connect card whose button opens the sign-in in the person's own window, and also answers
"disconnect GitHub" (it confirms first), "what's connected" and "invite GitHub onto this slate".

Places are what connected agents offer in Slatebox's own menus: the Present menu (`present.menu`),
Export > Save to (`export.saveTo`), Ask Slatebox's suggestions (`ask.suggest`) and others, such as
"Make a Gamma version" or "Google Drive". `places.list` gives the same entries a person sees, with
what each sends and what approving costs; `places.run` never sends anything: it makes the entry's
action card, which waits for approval like every change outside Slatebox. A token never widens what
an agent may see (`needs_see` says how a person does it), and entries that draw the slate's pictures
in the browser (Google Docs and Slides) run from a person's click in the app (`runs_in_app`). A
finished result lands as a linked note; `places.addStep` adds that note as the last step of your own
presentation of the slate. Where nothing is connected yet, `discover: true` lists up to two Connect
rows; the app opens that agent's page on Integrations from them, and a person can hide them.

Connecting, pasting a key, setting a standing rule and disconnecting (`integrations.connect`,
`integrations.useKey`, `integrations.setRule`, `integrations.disconnect`) are for people in their own
signed-in browser only: they decide what reaches every slate you own, so no token can do them.
Removing an agent from one slate is `connectors.disconnect` (`remove_agent`). A token approves an
action card only for an agent its inviter lets act without asking, and never one that deletes,
closes or merges; any token that may edit the slate may decline one. Letting an agent act without
asking, or letting others approve its changes (`connectors.setActing`, `integrations.setActing`), is
a person's choice in the app only. `suggestions.decide` keeps an action card's note (approving it)
only when the note is named on its own (`itemIds`); its answer's `held[]` says why a card waits. Signing in (to an MCP
server or to Google) happens only in your own signed-in browser: no token, route or tool can start
one. The Google Picker is browser-only, so over exec or the API `google.importFile` works on files
Slatebox may already open (ones it made, or ones picked before).

## Self-hosting: setting up Google

1. In Google Cloud, use the project of the OAuth client in `settings.googleDocs.web`, and enable the
   Google Drive, Docs, Slides and Picker APIs.
2. On the OAuth consent screen, ask only for `https://www.googleapis.com/auth/drive.file`, and publish
   it (brand verification applies; no restricted-scope assessment is needed).
3. Add your app's origin to the client's *Authorized JavaScript origins*. No redirect address is
   needed (the sign-in uses Google's popup).
4. Create an API key restricted to your app's address (HTTP referrer) and to the Picker API, and set
   `settings.public.google.pickerApiKey` to it and `settings.public.google.appId` to the project
   number.
5. `SLATEBOX_KEY_ENCRYPTION_KEY` must be set (the same key that seals agents' sign-ins).

/admin/ai › Gallery shows each of these as set or missing, and turns Google on or off.

## Self-hosting: setting up SharePoint and OneDrive

1. In the Microsoft Entra admin center (entra.microsoft.com), open **App registrations › New
   registration**. Name it (for example *Slatebox*), choose **Accounts in any organizational
   directory** (or *this organizational directory only* if only your own organization will use it),
   and add a **Web** redirect URI: `<your Slatebox address>/connectors/oauth/callback`.
2. Under **Authentication**, add a second Web redirect URI:
   `<your Slatebox address>/integrations/microsoft/admin-consent`.
3. Under **Certificates & secrets**, make a client secret and copy its **Value**.
4. Under **API permissions › Add a permission › Microsoft Graph › Delegated permissions**, add
   `Files.Read.All`, `User.Read` and `offline_access`. Add nothing else from Microsoft Graph: a
   sign-in that carries any other Graph permission is refused. (Optional: `Sites.Read.All` lets
   people browse the SharePoint sites they follow; it also reads SharePoint lists.) If your
   organization lets only administrators approve apps, choose **Grant admin consent for <your
   organization>**.
5. In Admin › AI control › Integration apps › Microsoft, enter the **Application (client) ID** from
   the app's Overview page and the client secret, and save. The same app serves the Microsoft 365
   card, if you use it.
6. `SLATEBOX_KEY_ENCRYPTION_KEY` must be set (it seals the secret and every Microsoft sign-in).
7. For recipes: Microsoft Graph reaches this server at `<your Slatebox address>/integrations/microsoft/notify`
   and `/integrations/microsoft/lifecycle`, so it must be reachable from the internet over https.
   Set `settings.recipes.microsoftWatchSecret` (at least 16 characters; without it one is derived
   from `settings.recipes.googleWatchSecret`). Without either, or behind a firewall, recipes still
   notice a change within 5 minutes.
8. Turn it on: set `settings.connectors.microsoftImport.enabled` to `true` in the server's settings and
   restart. It is off by default.

Until steps 5 and 8, nothing about SharePoint or OneDrive shows: no Import entry, no recipe, the
`microsoft.*` actions answer `not_available`, and its addresses answer 404. Your app's client secret expires (Entra
allows at most two years); make a new one before it does and enter it in step 5 again.

## Self-hosting: setting up Linear for recipes

1. In Linear, open **Settings › API › OAuth applications** and create an application. Its callback
   URL is `<your Slatebox address>/connectors/oauth/callback`.
2. Turn on **Webhooks** for the application with the URL `<your Slatebox address>/integrations/linear/events`
   and the events *Issues*, *Projects*, *Project updates*, *Cycles* and *Initiatives*. Linear then
   sends events for every workspace that authorizes the application. This server must be reachable
   from the internet over https for them; without it the recipes still run nightly and on Run now.
3. In Admin › AI control › Integration apps › Linear, enter the application's **client id**,
   **client secret** and webhook **signing secret**, and save.
4. `SLATEBOX_KEY_ENCRYPTION_KEY` must be set (it seals the secrets and every Linear sign-in).
5. Turn recipes on in Admin › Recipes. People then connect Linear from Add a recipe.

## Self-hosting: setting up Vanta for evidence

1. Become a Vanta integration partner (free; email integrationpartners@vanta.com, see
   developer.vanta.com, *Become an integration partner*). Public Vanta apps need it.
2. In Vanta, open **Settings › Developer Console › Create**. Pick **Build Integrations**, then
   **Public**, and check **Uploads documents**. Add the redirect URL
   `<your Slatebox address>/connectors/oauth/callback`, then generate a client secret.
3. In Admin › AI control › Integration apps › Vanta, enter the **client id** and **client secret**, and save.
4. `SLATEBOX_KEY_ENCRYPTION_KEY` must be set (it seals the secret and every Vanta sign-in).
5. People then connect Vanta on the Integrations page. Until step 3, nothing about Vanta shows.

## Self-hosting: setting up Slack

1. In Admin › AI control › Integration apps › Slack, choose **Show the Slack app manifest** and copy
   it. It already has this server's address in every URL and domain.
2. At api.slack.com/apps choose **Create New App › From a manifest**, pick your workspace, and paste
   it. Slack checks the events address, so this server must be reachable from the internet over https.
3. Install the app to your workspace.
4. Back in Integration apps, enter the app's **client id**, **client secret** and **signing secret**
   (Slack shows all three under *Basic Information*) and save. The Slack card then shows in the
   gallery.
5. `SLATEBOX_KEY_ENCRYPTION_KEY` must be set (it seals the secrets and every Slack sign-in).

An internal app installed only to your own workspace is not held to Slack's limits for unlisted
apps: set `settings.connectors.slack.listed` to `true`.
