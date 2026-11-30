# Slatebox for Make (custom app)

The Slatebox app for [Make](https://www.make.com): its Base, connections, modules, RPCs and webhook
as Make app source, in the layout the Make Apps SDK VS Code extension deploys from
(`src/makecomapp.json` and the IMLJSON files it names).

**Status: not uploaded and not published.** Nothing in this folder runs until the owner creates
the app in a Make account and deploys these files (steps below). Publishing in Make cannot be
undone, so it stays with the owner.

## What it offers

| Module | Kind | Slatebox call |
| --- | --- | --- |
| Watch New Slates | Polling trigger | `GET /api/v1/slates?sort=created` (yours, your team's or one project's; up to 100 of the newest per check) |
| Watch Project Events | Instant trigger | A project webhook: `POST /api/v1/recipes/hooks` when the scenario is turned on, `DELETE /api/v1/recipes/hooks/{hookId}` when it is turned off |
| Create a Slate from an Outline | Action | `POST /api/v1/slates/mermaid` with `outline` |
| Draw a Mermaid Diagram | Action | `POST /api/v1/slates/mermaid` with `mermaid` (a new slate, or beside a slate) |
| Add a Sticky Note | Action | `GET /api/v1/slates/{shareId}` for the revision, then `POST …/operations` (one `add_nodes`) |
| Add a Card to a Board | Action | `GET /api/v1/slates/{shareId}` for the board's revision, then `POST …/operations` (one `workshop_edits` `add_card`) |
| Add a Comment | Action | `POST /api/v1/slates/{shareId}/comments` |
| Ask the Slatebox Agent | Action | `POST /api/v1/slates/{shareId}/agent-tasks` |
| Create a Presentation | Action | `POST /api/v1/slates/{shareId}/presentation` |
| Get a Slate | Action (read) | `GET /api/v1/slates/{shareId}` |
| Search Slates | Search | `GET /api/v1/slates` |
| List Comments | Search | `GET /api/v1/slates/{shareId}/comments` |
| List Agent Tasks | Search | `GET /api/v1/slates/{shareId}/agent-tasks` |
| Make an API Call | Universal | Any path under `/api/v1`, signed by the connection |

RPCs fill the pickers: `listSlates`, `listProjects`, `listBoards` (the boards on the chosen slate)
and `listNotes` (its notes, for comments, the agent and "next to"). Writes send an
`Idempotency-Key`, so Slatebox runs one intended write once.

Connections:

- **Slatebox (API token)** (`slateboxToken`, basic): a personal API token from Profile ›
  Developer access, and the server address (`https://app.slatebox.com`, or a self-hosted server's
  https origin). Checked with `GET /api/v1/me`. Works with Slatebox Cloud and self-hosted
  Slatebox.
- **Slatebox (sign in)** (`slateboxOauth`, OAuth 2.0): Slatebox Cloud's authorization server, as
  the pre-registered confidential client `slatebox-make`, the same design as the Zapier app
  (authorization code with PKCE S256, `client_secret_post`, resource
  `https://app.slatebox.com/api/v1/integrations/make`, a stable refresh token). The client secret
  lives only in the connection's common data in Make.

Every module, RPC and the webhook takes either connection. Every action the modules call is one
of the actions an automation service's sign-in may call (`AUTOMATION_ACTIONS` in
`web/app/server/oauth/integrations.mjs`), so both connections offer the same modules.

## What it depends on in Slatebox

Built against the API the Zapier app shipped with (on Slatebox main since 2026-11-29). The sign-in
asks for `slates:read`, `slates:write`, `projects:read`, `recipes:read` and `recipes:write`, the
automation scopes Slatebox offers (`AUTOMATION_SCOPES`; it no longer offers `projects:write`).

1. `slates.list` with `sort: "created"` and a `created` time on each slate (Watch New Slates).
2. `slates.importMermaid` with `outline` (Create a Slate from an Outline).
3. The automation sign-in clients (`web/app/server/oauth/integrations.mjs`). **Missing for Make:**
   that file offers `zapier` and reserves `n8n`; there is no `make` entry yet. The sign-in
   connection needs `INTEGRATIONS.make` (client `slatebox-make`, resource
   `/api/v1/integrations/make`, offered: true) and an administrator turning it on. Until then,
   use the API token connection.
4. Watch Project Events uses recipe webhooks (`recipes.hooks.add` and `recipes.hooks.remove`),
   which are part of Slatebox Enterprise (`enterprise/`). On a server without recipes, the webhook
   cannot be added and the scenario reports Slatebox's answer. **Sign-in connection:** Slatebox lets
   an app that signs in add only an outbound webhook on one recipe, never a whole project, so with
   the sign-in connection this module's project-wide webhook is refused (403 `not_for_this_app`).
   It works with the API token connection. Before review, change it to pick one recipe
   (`instanceId`, as the Zapier app's Recipe Run Finished trigger does). Slatebox has no account-wide event
   webhook yet (for example "a slate was made" or "a comment was added"): those would need a new
   subscribe and unsubscribe API, so Watch New Slates polls.

Not offered, because an automation sign-in may not call them: making a slate from a text brief
(`slates.create`), share links (`slates.issueInvite`) and copying a slate (`slates.copy`).

## Owner steps

### 1. Turn on Make's sign-in in Slatebox (once item 3 above is in Slatebox)

1. On app.slatebox.com, open **Admin › AI control › Apps that sign in to Slatebox › Make**.
2. Add the redirect `https://www.make.com/oauth/cb/app`.
3. Make the client secret. Slatebox shows it once: keep it for step 3.4 and do not save it in any
   file.
4. Turn Make on.

Skip this until then; the API token connection needs nothing in Slatebox Admin.

### 2. Create the app in Make

1. Sign in to Make with the Slatebox account and team that will own the app.
2. Open **Custom apps** (in the left menu; on some plans under **More**), choose **Create a new
   app**, and enter:
   - Name: `slatebox` (Make may add a suffix; note the app ID it shows)
   - Label: `Slatebox`
   - Description: `The free, open-source canvas for your team and agents.`
   - Theme: `#24443a`
   - Language: English; Audience: Global
3. Upload the logo: `assets/slatebox-icon-512.png` (512 × 512 PNG).
4. The app is private: only you can use it. Leave it that way until review.

### 3. Deploy these files

With the Make Apps SDK VS Code extension (`integromat.apps-sdk`):

1. In Make, open your profile › **API access** and add a token with the `sdk-apps:read` and
   `sdk-apps:write` scopes.
2. In VS Code, install the extension and add an environment for your Make zone (for example
   `us1.make.com` or `eu1.make.com`) with that token.
3. Edit `src/makecomapp.json` › `origins[0]`: set `baseUrl` to your zone's
   `https://<zone>.make.com/api`, `appId` to the app ID from step 2, and `label` to a name you
   like. Save the API token in `packages/make-slatebox/.secrets/apikey` (git ignores `.secrets/`).
4. Right-click `src/makecomapp.json` › **Deploy to Make**. When the extension asks how to pair
   components it does not find in Make, choose to create them. Deploy creates the two
   connections, the webhook, the four RPCs, the 14 modules, the Base, the groups and the app's
   readme.
5. For the sign-in connection only: in Make open **Connections › Slatebox (sign in) › Common
   data** and paste `{"clientSecret": "<the secret from step 1.3>"}`. Local files never hold it
   (`common` is `null` in `makecomapp.json`; see `connections/slatebox-oauth/common.example.json`).

Without VS Code, the same files go into Make's web editor: open each component in the app and
paste each file into its tab (Communication, Static parameters, Mappable parameters, Interface,
Samples, Scope, Epoch; Attach and Detach for the webhook; Base and Groups for the app). Create
the connections first, then the webhook and RPCs, then the modules, and pick each component's
connection (Slatebox (sign in)) and alternative connection (Slatebox (API token)) as
`makecomapp.json` lists them.

### 4. Test in your team

1. Create a **Slatebox (API token)** connection with a token from a test account. A wrong token
   must fail with Slatebox's message.
2. Make a scenario per module (Make's review asks for one test scenario per module, and one that
   shows an error). For example:
   - Watch New Slates → Add a Sticky Note ("Welcome") on that slate.
   - Webhooks › Custom webhook → Create a Slate from an Outline → Ask the Slatebox Agent.
   - Search Slates → Get a Slate → Add a Card to a Board (a slate with a team board).
   - List Comments → Add a Comment; List Agent Tasks; Create a Presentation; Draw a Mermaid
     Diagram; Make an API Call (`GET /me`).
   - Watch Project Events on a project with a recipe (a Slatebox server with recipes): turn the
     scenario on, run the recipe, check the bundle, turn the scenario off and check that the
     webhook is gone from the project.
   - An error scenario: Get a Slate with an ID that does not exist (Slatebox answers 404).
3. Run each RPC from the module forms (slate, project, board and note pickers).
4. When the sign-in connection is available, create one and repeat a few scenarios with it.
5. Check the scenario logs: the token, the client secret, the webhook's secret and Make's
   webhook address are sanitized.

### 5. Request review (owner only)

1. Run all test scenarios again just before submitting.
2. In the app, open the **Review** tab › **Publish app** › **Prepare for review**. Publishing
   gives the app an invite link and cannot be undone (the app and its modules can no longer be
   deleted).
3. Fill in the form: author and vendor (Slatebox LLC, the vendor of the service), support contact,
   the links to the test scenarios and the error scenario, the API documentation
   (https://docs.slatebox.com/developers/slateboxapi/exec/ and `/api/v1/openapi.json`), homepage
   https://slatebox.com, categories, and the compliance checkboxes.
4. Make's review can take a while; answer their comments in the same tab.

## Limits

- Slatebox signs each webhook delivery (`Slatebox-Signature`), but a Make app cannot read the raw
  request body, so the app does not check the signature. The webhook address Make creates is
  long and secret, and Slatebox sends only IDs, counts and Slatebox addresses (never note text).
  Each bundle carries `deliveryId` (Slatebox-Delivery): the same on a repeated delivery.
- Watch New Slates reads up to the 100 newest slates per check. A slate made before Slatebox kept
  creation times never counts as new, even when someone edits it.
- Add a Card to a Board fails with `slate_changed` when someone moved a card on that board after
  the module read it; run it again (or add a Retry error handler).

## Tests

```sh
node --test packages/make-slatebox/test/
```

From the repository root (also `npm run test:make-app`). The tests need no Make account and no
network:

- every file named in `makecomapp.json` exists and parses, and every connection, webhook, RPC
  and group a component names exists;
- every file passes Make's editor schemas (vendored in `test/editor-schemas/`, from
  `integromat/vscode-apps-sdk`), when Ajv is installed (`npm install` at the repository root);
- each module, RPC, the webhook and both connections are rendered with a model of IML
  (`test/iml.mjs`) against recorded Slatebox answers: every request must fit Slatebox's API
  description (`web/app/server/actions/generated/openapi.json`), every output must fit its
  interface, and every action called must be one an automation sign-in may call.

The model is not Make's engine: it shows that the files say what we mean, not that Make runs them.
The test scenarios in step 4 are the proof.

## License

MIT, as the rest of Slatebox's core. The schemas in `test/editor-schemas/` are Make's, under their
own MIT-style license (`test/editor-schemas/LICENSE.md`).
