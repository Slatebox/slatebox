# Zapier and Make: the server side

The Slatebox app for Zapier is not listed on Zapier yet. This page describes what Slatebox Cloud
gives it: how Zapier signs in, what it may do, and the API it calls. Only Slatebox Cloud
(https://app.slatebox.com) offers it: a self-hosted server has no Zapier sign-in.

The Zapier app itself (its triggers, actions, searches, tests and the steps to publish it) is in
[`integrations/zapier`](../integrations/zapier/README.md).

## How Zapier signs in

Zapier is one of Slatebox's own OAuth clients (`slatebox-zapier`, in
`web/app/server/oauth/integrations.mjs`). Nobody registers it: it is built in, and off until a Slatebox
Cloud administrator turns it on.

- Each person connects their own Slatebox account from Zapier. Slatebox's consent page names Zapier
  as Slatebox's own (verified) and lists what it may do.
- The sign-in is the authorization code grant with PKCE S256 and the client secret
  (`client_secret_post`). Send the token request form-encoded.
- An access token lasts an hour. An expired one gets **401**, so Zapier refreshes on its own.
- The refresh token stays the same and lasts 90 days from the last refresh. When several refreshes
  with one refresh token arrive together, each gets the same access token and the connection stays.
  (Other connected apps still get a new refresh token on each refresh.)
- The connection is listed under **Profile › Developer › Connected apps** as "Zapier". **Disconnect**
  ends its access and its refresh at once.
- A Zapier token works on `/api/v1` for Zapier's actions only, never on `/mcp`. Anything else is
  refused with 403 `token_not_for_this`.

What Zapier may ask for: `slates:read`, `slates:write`, `projects:read`, `recipes:read`,
`recipes:write` (nothing it calls changes a project, so never `projects:write`). What it may call:
`account.get`, `slates.list`, `slates.get`,
`slates.importMermaid`, `slates.applyOperations`, `comments.list`, `comments.add`, `agentTasks.list`,
`agentTasks.create`, `presentations.create` (and `presentations.createForSlate`, the route
`POST /slates/{shareId}/presentation` the Create Presentation step calls), `projects.list`, `recipes.mine`, `recipes.list`, `recipes.runs`,
`recipes.hooks.add`, `recipes.hooks.remove`. It never deletes a slate, shares one or changes settings.
Notes it adds with an edit plan are an agent's suggestions, as every agent's are, until someone on the
slate keeps them or lets Zapier edit that slate directly from its pointer.

## Turning it on (Slatebox Cloud administrators)

**Admin › AI control › Apps that sign in to Slatebox › Zapier**:

1. Paste the redirect address Zapier gives for the app (`https://zapier.com/dashboard/auth/oauth/return/App…CLIAPI/`).
   Only https addresses without a fragment are taken, up to 10.
2. **Make secret**. The secret is shown once; Slatebox keeps only its hash. Give it to Zapier as
   `CLIENT_SECRET`, with `CLIENT_ID=slatebox-zapier`. **Replace secret** makes a new one, and the old
   one stops working at once.
3. Turn on **Allow sign-in**. Turning it off stops every Zapier connection until it is on again.

Each change is listed in AI control › Changes. The same actions are `oauthIntegrations.get` and
`oauthIntegrations.set` (a person who administers the server, in the app only).

## The API it uses

- **New slates**: `GET /api/v1/slates?sort=created` lists the newest slate first, and every slate in
  `slates.list` has `created` (ISO time, or null for an old slate whose creation time is not known).
- **Create a slate from an outline**: `POST /api/v1/slates/mermaid` takes `outline` instead of
  `mermaid`: one item per line, indented for children. Bullets and numbers are dropped and `#`
  headings nest by level. It is drawn as a mind map with each item's words exactly as written. The
  limits are 20,000 characters and 1,000 items (422 `mermaid_too_large`).
- **Recipe runs, as they finish**: `POST /api/v1/recipes/hooks` subscribes an address to a recipe's
  events ([Webhooks](webhooks.md)), and `DELETE /api/v1/recipes/hooks/{hookId}` ends it. When the
  receiver answers **410 Gone** (Zapier does for a Zap that was turned off or deleted), the hook is
  turned off at once and nothing is sent to it again. Zapier's sign-in may add only an outbound
  hook on one recipe (never inbound, intercept or project-wide hooks) and may remove only the hooks
  it added. The Zapier app keeps each hook's secret and drops any event Slatebox did not sign.
- **Recipes in a project**: `GET /api/v1/projects/{projectId}/recipes` (`recipes.list`) fills the
  Zapier app's recipe dropdown.

## Make

Make signs in the same way, as its own client `slatebox-make` in the same file: the same grant,
scopes, actions, 90-day stable refresh token and webhook rules, with tokens bound to
`/api/v1/integrations/make`. The consent page and **Connected apps** name it "Make", and a Make
token is refused anything outside its actions with Make's own words. Like Zapier's, Make's sign-in
is offered by Slatebox Cloud only. On a self-hosted server, Make connects with a personal API token
from **Profile › Developer**.

**Admin › AI control › Apps that sign in to Slatebox › Make**:

1. Paste Make's redirect address, `https://www.make.com/oauth/cb/app`.
2. **Make secret**, and give it to the Make app's sign-in connection (its common data), with
   `slatebox-make` as the client id.
3. Turn on **Allow sign-in**.

The Make app itself (its connections, modules, the per-recipe webhook and the steps to deploy it)
is in [`packages/make-slatebox`](../packages/make-slatebox/README.md). Its **Watch Recipe Events**
trigger adds an outbound webhook on the one recipe picked (`instanceId`, from
`GET /api/v1/projects/{projectId}/recipes`) when a scenario is turned on and removes it when the
scenario is turned off, as the Zapier app's Recipe Run Finished trigger does.
