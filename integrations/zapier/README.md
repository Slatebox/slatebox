# Slatebox for Zapier

The Slatebox app for Zapier. It connects Slatebox Cloud (https://app.slatebox.com) to the apps
people already use: a new slate, comment, board card, finished agent task or recipe run can start a
Zap, and other apps can create slates, add notes and board cards, comment, ask the Slatebox agent
and make presentations.

It is not listed on Zapier yet. This file is for the owner who registers and publishes it. How the
server side works (sign-in, scopes, what Zapier may call) is in [docs/zapier.md](../../docs/zapier.md).

## What it offers

| Kind | Key | Name | How |
|---|---|---|---|
| Trigger | `new_slate` | New Slate | polling, newest first by creation time |
| Trigger | `new_comment` | New Comment | polling, per slate (optionally one note, unresolved only) |
| Trigger | `new_board_card` | New Board Card | polling; with a lane, fires once when a card first arrives in it |
| Trigger | `agent_task_finished` | Agent Task Finished | polling, per slate (needs edit access) |
| Trigger | `recipe_run_finished` | Recipe Run Finished | instant (REST hook on one recipe) |
| Action | `create_slate` | Create Slate | from an outline or Mermaid |
| Action | `add_notes` | Add Notes to Slate | sticky notes; they are suggestions until someone keeps them |
| Action | `add_board_card` | Add Card to Board | saves at once; a board holds at most 24 cards |
| Action | `add_comment` | Add Comment | `@Slatebox` asks the Slatebox agent |
| Action | `ask_agent` | Ask the Slatebox Agent | returns at once; pair with Agent Task Finished |
| Action | `create_presentation` | Create Presentation | the agent picks the steps |
| Search | `find_slate` | Find Slate | with Find or Create Slate |
| Search | `find_project` | Find Project | |

Hidden triggers fill the dropdowns: `slate_list`, `project_list`, `board_list`, `lane_list`,
`note_list` and `recipe_list`.

Sign-in is OAuth 2 with PKCE. Slatebox is the authorization server and Zapier is its built-in client
`slatebox-zapier` (client secret sent in the form body). Access tokens last an hour and Zapier
refreshes them on its own. The refresh token stays the same and lasts 90 days from the last refresh.

## Work on it

```sh
cd integrations/zapier
npm install
npm test                                     # every step, against recorded Slatebox answers (nock)
npx zapier-platform validate --without-style # Zapier's schema check, offline
```

This folder is not an npm workspace of the app (the root's workspaces are `packages/**`, `desktop`
and `web`), so `npm install` here never touches the app's lock file, and the zip Zapier builds holds
only this package.

Tests never call Slatebox or Zapier. The fixtures in `test/fixtures.js` follow the answers in the
app's generated contract (`web/app/server/actions/generated/openapi.json`); `test/app.test.js` also
checks each sample in `lib/samples.js` against what its step returns.

## Before publishing: the app side

The server side must be live on Slatebox Cloud first: the `feat/zapier-api` changes (Zapier's OAuth
client, `slates.list` sorted by creation, outlines for `slates.importMermaid`, 410 turning a recipe
webhook off, and `recipes.list` for Zapier's recipe dropdown). Check on Cloud that **Admin › AI
control › Apps that sign in to Slatebox** lists Zapier.

## Publish (owner only)

These steps need the owner's Zapier account. Use an account on an @slatebox.com address, so Zapier
can verify that the integration is Slatebox's own.

1. **Log in** (once per machine). It asks for your Zapier email and password and stores a deploy key
   in `~/.zapierrc`:

   ```sh
   cd integrations/zapier
   npm install
   npx zapier-platform login
   ```

2. **Register** the integration. It accepts Zapier's Developer Terms and writes `.zapierapprc`
   (commit that file afterwards: it holds only the integration's id):

   ```sh
   npx zapier-platform register "Slatebox" \
     --desc "Slatebox is a free, open source canvas where teams and agents map ideas, plans and boards together." \
     --url https://slatebox.com --audience global --role employee --category team-collaboration
   ```

3. **Get the redirect address**:

   ```sh
   npx zapier-platform describe
   ```

   Copy the **Redirect URI** under Authentication. It looks like
   `https://zapier.com/dashboard/auth/oauth/return/App123456CLIAPI/`.

4. **Turn Zapier on in Slatebox Cloud**: in **Admin › AI control › Apps that sign in to Slatebox ›
   Zapier**, paste the redirect address, choose **Make secret** and copy the secret (it is shown
   once), then turn on **Allow sign-in**.

5. **Push** the first version, then give it the client id and secret:

   ```sh
   npx zapier-platform push
   npx zapier-platform env:set 1.0.0 CLIENT_ID=slatebox-zapier CLIENT_SECRET=<the secret from step 4>
   ```

   Type the secret straight into the terminal. Never put it in a file in this repository (`.env` is
   ignored by git, but keep it out of the repo anyway). Each new version copies these values
   forward.

6. **Add the logo and listing**: in the Zapier developer platform (https://developer.zapier.com),
   open Slatebox › Settings. Upload `assets/slatebox-icon-256.png` (256×256 PNG) as the logo, set
   the category to Team Collaboration (or Productivity), the homepage to https://slatebox.com and the
   docs link to https://docs.slatebox.com/developers/.

7. **Test with a Slatebox account**: in Zapier, connect Slatebox with your own account (the consent
   page names Zapier as verified). Make a Zap for every trigger and action, with a test run each
   (13 in all). For Recipe Run Finished you need a project with a recipe; run it once.

8. **Invite testers** to the private version, and add teammates who help maintain it:

   ```sh
   npx zapier-platform users:add someone@example.com 1.0.0   # a tester
   npx zapier-platform team:add teammate@slatebox.com admin  # a maintainer
   ```

   Zapier needs at least 3 people other than the team using the integration in live Zaps before it
   can be published.

9. **Set up Zapier's review account**: make a Slatebox Cloud account for
   integration-testing@zapier.com that does not expire, with a slate that has a board, a project
   with a recipe, and agent credits. Give its sign-in in the submission form.

10. **Submit for review**: in the developer platform, open Slatebox › Publishing, finish the
    checklist and submit. Zapier reviews it and answers by email. After approval it is listed at
    https://zapier.com/apps/slatebox.

## A private test copy (optional)

To try changes against https://test.slatebox.com, register a second, never-published integration
(for example "Slatebox Test") from a copy of this folder and set its environment:

```sh
npx zapier-platform env:set 1.0.0 SLATEBOX_BASE_URL=https://test.slatebox.com CLIENT_ID=slatebox-zapier CLIENT_SECRET=<the test server's secret>
```

Only https addresses on slatebox.com are taken; anything else falls back to Cloud. The published
integration never sets `SLATEBOX_BASE_URL`.

## Release a new version

1. Raise `version` in `package.json` and add a line to `CHANGELOG.md`.
2. `npm test` and `npx zapier-platform validate --without-style`.
3. `npx zapier-platform push`, try it, then `npx zapier-platform promote <version>` and
   `npx zapier-platform migrate <old> <new>` (owner only).

## License

MIT (see [LICENSE.md](LICENSE.md)).
