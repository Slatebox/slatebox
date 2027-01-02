# Recipes

A recipe is an agent that keeps some of a project's slates up to date for one person: on a
schedule, on an integration's events, when you press Run now, or when your own systems post to it.
What it makes are real notes, connectors and boards on the SlateboxJS canvas, never an overlay.
People keep editing those slates as usual, and the recipe works around them.

Recipes live in `enterprise/` (source-available, free to run on Cloud and on every self-hosted
install). Projects, which recipes run in, are MIT core: see [projects.md](projects.md).

| Where | What |
|---|---|
| `enterprise/common/recipes/` | The manifest rules (`defineRecipe`), cron, events, UI words, the catalog |
| `enterprise/server/recipes/` | The runtime: store, scheduler, queue, runner, reconcile, ownership, permissions, budgets, webhooks, actions |
| `enterprise/server/recipes/vendors/<name>/` | GitHub, Slack, Google and Linear: sessions, routes, writes outside Slatebox |
| `enterprise/server/recipes/reading/` | The process that reads a repository's files: its program, and the app's side of it (`web/app/server/apart/` is the shared part) |
| `enterprise/recipes/<id>/` | One folder per built-in recipe: `manifest.mjs`, `run.mjs`, `render.mjs`, fixtures |
| `enterprise/recipes/custom/` | The one engine that runs a recipe built from words: `compile.mjs`, `reads.mjs`, `run.mjs` |
| `web/app/imports/api/common/recipe-spec.mjs` | The `slatebox.recipe/1` spec: check, card lines, strip (MIT) |
| `enterprise/client/recipes/` | The Recipes tab, runs, webhooks, permissions, switches |
| `enterprise/client/recipes/install/` | The install wizard (`/recipes/install/:key`): every recipe, every way in |
| `enterprise/common/recipes/install-plan.mjs` | Which wizard steps each recipe shows, and its defaults (pure) |
| `enterprise/server/recipes/install.mjs` | The wizard's server side: one setup per person, made at Preview, turned on once |

## Install a recipe

Every recipe installs through one wizard, at `/recipes/install/<key>`: a built-in by its id
(`/recipes/install/github-architecture`), a library item by its id, `new` to build one from words
(`/recipes/install/new?words=…`), or `pick` to choose one (a project's **Add a recipe** opens
`/recipes/install/pick?project=<id>`). slatebox.com's **Install this recipe** and **Build it in
Slatebox**, the library's **Use this recipe**, a project's Recipes tab, a draft's **Finish setting
up**, Ask Slatebox and **Make this a recipe** all open it. The older `/recipes/new?words=…` lands
there too. A setup link that has ended (after seven days, or someone else's) starts a new setup.

Nothing is made from a link alone: the preview, which makes the project and the draft, runs on its
own only after a click on the page, signing in there, or coming back from a vendor the setup sent
you to. Words in a link are filled in for you to **Build it**; they are not drafted on load.

It shows only the steps a recipe needs:

1. **Your account**, when you are signed out: make an account or sign in right there, and the setup
   goes on at the same address.
2. **Where it lives**: a new project named after the recipe, or the project you came from. One link
   puts it in another project where you are an editor or above. Nothing is made yet. This happens on
   its own, so it is not a numbered step, except for **Project index**, which lists a project's
   slates and so asks which project first.
3. **Connect**, for each integration not connected yet, with a sentence saying what it is given.
   GitHub, Slack and Linear open in the same tab and come back to the wizard (GitHub's install
   screen carries the setup in Slatebox's signed state; Slack's and Linear's sign-in name it). Google
   keeps its own small window. Where an integration is not set up on the server, an admin gets a link
   that comes back to the setup, and anyone else a link to send their admin.
4. **Choose** its repositories, channels, teams or files. Every repository is ticked when the GitHub
   installation covers no more than the recipe takes; a single channel or team is ticked for you.
5. **Options**: only the few settings the recipe names, set to its defaults, each with what it does.
   Living architecture shows **Name modules with the agent** (on, using your agent allowance) and
   **Update on every push and nightly** (on). The rest are under **More settings**. Shown once; its
   button is **Show what it makes**.
6. **Sync to GitHub**, on every recipe (built-in, built from words, from the library): one switch,
   **Keep these slates in a GitHub repo**, off by default, so **Continue** with nothing changed is
   fine. Turned on, it asks for the repository, the folder, how it writes and the branch, and shows
   what goes there, file by file, and the permission it gives. See
   [Sync to a GitHub repo](#sync-to-a-github-repo).
7. **Preview**: the project (when new) and the draft are made now, once, and the first run is worked
   out on your real data. Nothing is saved or posted, and nothing is allowed yet: the permission Sync
   to GitHub names is given at Turn on.
8. **Turn on**, with **Apply updates automatically** on: you just saw what it makes, so its first run
   saves directly, one undo per update (turn it off to keep each update by hand). The wizard follows
   the first run to **Your slates are ready**, with a link to each slate; you also get a note in the
   project when it finishes. A webhook recipe shows its address and secret once, with **Send a test**.
   A recipe with Sync to GitHub on says above the button what turning it on lets Slatebox write
   ("open one pull request in acme/web from slatebox/roadmap, changing only docs/roadmap/. You merge
   it"), and after, where it syncs. When Living architecture's slates are ready, **Also add PR impact**
   installs that recipe in the same project (Linear roadmap board offers **Also map releases from
   GitHub**).

Signed in with GitHub not connected yet, Living architecture is Connect (then GitHub's own screen),
**Show what it makes** and **Turn on**; connected already, it is the last two. A setup in progress
lasts seven days (at most 20 at once per person); leaving after the preview keeps its draft in the
project, to finish later.

## Sync to a GitHub repo

Every recipe can keep its slates in a folder of a GitHub repository, as files GitHub shows: turn on
**Keep these slates in a GitHub repo** in its install wizard (the **Sync to GitHub** step), in its
Settings (the **Sync to GitHub** section), by saying so in Ask Slatebox, or with
`recipes_set_repo_sync`. It is off until you turn it on, and free on Cloud and on every self-hosted
install: no plan, no license.

**The repository.** Any repository the Slatebox GitHub App is installed on that you can see; a
recipe that reads repositories (Living architecture: code and infrastructure) also offers **Each
repository it reads**. Slatebox checks it as you pick it (`recipes_check_repo_sync`) and says what to
fix in place: **Connect GitHub** when the App is not installed there (the same one-click install as
the wizard's Connect step), **Accept Slatebox's updated permissions on GitHub** when an older
installation cannot write yet, and **Use a pull request instead** when a branch is protected. On a
self-hosted install it uses the install's own GitHub App, which an admin sets up.

**How it writes.**

| Choice | What happens |
|---|---|
| **Pull request** (default) | Commits go to one branch (`slatebox/<recipe>`) and one open pull request is updated in place. You merge it. After it is merged, the branch moves forward to the default branch, never back. If that branch takes in files Slatebox wrote, Slatebox brings it in with a merge commit, so you can still merge. If somebody edits a file there that only Slatebox makes (such as `SPEC.md`), its newest text goes on, and the pull request and the recipe's card name the file. Any other file a person changed there is theirs: nothing is merged, the card names it, and after you merge or close the pull request the next save starts a fresh one. |
| **Commit to a branch** | Commits go straight to a branch you name, never the default one, with no pull request. Slatebox makes the branch if it is missing. Other people's commits on it are expected. |
| **Commit to the default branch** | Asks you first: "Changes go straight to main with no review. Anyone watching main sees each update." A protected default branch is refused, with **Use a pull request instead**. |

Whatever you choose, Slatebox writes only in the folder you picked (`docs/<recipe>/` by default),
only files that carry its "Kept by Slatebox" mark or do not exist yet, never in a hidden folder
(`.github/` and the like) and never at the top of the repository. It never forces a branch back,
deletes a branch or merges for you.

**What goes there**, file by file:

| Slate | File |
|---|---|
| A diagram (flowchart, C4, API, class, state, data) | `<name>.mmd` and a `<name>.md` page GitHub draws |
| A mind map | `<name>.mmd` (a Mermaid mind map) and its page |
| A launch plan | `<name>.mmd` (a Mermaid Gantt chart) and its page |
| A board | `<name>.md`: a table per board (lane, card, owner, due, link), in lane order |
| A document, index or presentation | `<name>.md` (a presentation: one heading per frame) |
| The status slate | `status.md`, when you include it |
| With the draw.io or Excalidraw format | `<name>.drawio` or `<name>.excalidraw` instead of `.mmd`, with no page |

Beside them, `README.md` lists every file with a link to each page (and **Open in Slatebox** for a
slate anyone may open), and `manifest.json` names each file, its slate, its kind and a hash of its
content, written the same way every time: a run that would write the same files writes nothing, and
moving notes changes nothing. Living architecture keeps its own layout under `docs/architecture/`
(see below); infrastructure's goes in `docs/architecture/infra/`. When both sync to the same
repository and branch they share one pull request, each keeping only its own files, and the code
README links the infrastructure one.

**One way.** The recipe rebuilds its slates, so these files are copies: an edit to one in the
repository is not read back, and the next sync replaces it. Edit the slate instead (a synced board
or document says "Synced to acme/web docs/roadmap/roadmap.md, edit here"). Slates you map by hand
in Sync to GitHub (`github-mermaid-sync`) stay two-way, as before.

**When it syncs.** After each run that changed a slate (two minutes later, gathered), ten minutes
after the last edit someone makes to a synced slate, and at once with **Save to repo now** (on the
recipe's card, in its Settings, on a synced slate, or "save it to the repo now" in Ask Slatebox; at
most 30 an hour per recipe).

**Public repositories.** If the repository is public and a slate it would hold is one only your
team can see, Slatebox asks first: "acme/api is public. Anyone on the internet will be able to read
these 3 slates, including ones only your team can see now." A recipe with no slates yet asks too.
Living architecture: infrastructure adds that the Runtime map and Drift, what runs in your cloud, are
among them once a cloud is connected. A yes is for the clouds connected when you gave it: connect
another, or another account, project or subscription of the same one, and Slatebox asks again before it
writes anything more of that recipe. The repository and the yes are read again right before each change
is sent, an approved one too: what waits for a yes stays on its card and says why. A slate you map by
hand (Diagrams as code) that shows what runs in your cloud, or a copy of one, asks the same way; the
others go on. A recipe you built in your own words that reads such a slate waits too, for its own pull
request: tick the box on its card, then approve it. Your yes is for what that card shows: its
repository, its clouds and its slates. If the card changed while your page was open, you are asked to
look again, and a card you decline takes your yes for its repository back. An agent asks its person
first: `recipes_set_repo_sync` with an empty `repoSync`, `confirmPublic` and the card's id as
`confirmCard` answers 409 with the words to show.
Nothing of that recipe is written until you tick it, and each recipe gives its own yes: one recipe's
yes never covers another's in the same pull request. Each run reads the slates again, so a slate made
team-only later, or a private repository made public, is held: the pull request and the recipe's
Settings say so (no files of that recipe are written) until you confirm again in its Settings.

**Held, never changed in secret.** Slatebox removes nothing from your slates' words. A file that
looks like it holds a secret is held, not edited: the pull request and the status slate list it, and
you fix the slate or choose **Sync it anyway**. What a format cannot carry (pictures, very long
labels) is listed under "Not carried over".

**Settings** show the last sync (when, the pull request or commit, files changed, held, waiting
for permission), **Save to repo now**, **Turn off** (the files already in the repository stay), and
which recipes share its pull request. The permission it holds is listed under **Changes outside
Slatebox** in its own words ("Open one pull request in acme/web from slatebox/roadmap, changing only
docs/roadmap/"), with **Revoke**, which turns the sync off. After five failures in a row the sync
pauses (the recipe keeps running) and says what to fix; press **Save to repo now** once it is fixed
to start it again. Only the person a recipe runs for changes where it syncs; a project manager can
turn it off. Living architecture: code always syncs each repository it reads to
`docs/architecture/` through one pull request from `slatebox/architecture`; its Settings show that,
not fields to change.

**Ask Slatebox:** "sync the roadmap recipe to acme/web docs/roadmap", "keep the infrastructure
diagrams in our repo", "stop syncing the roadmap recipe to GitHub", "save this slate to the repo now",
"where does the roadmap recipe sync to". Each answers with a card you check and press; nothing is
written until you press **Turn on sync**. An agent uses `recipes_set_repo_sync`,
`recipes_check_repo_sync`, `recipes_repo_sync_status` and `recipes_save_now`. To confirm a
public repository or the default branch it shows its person the words of the first answer (409, with a
`confirmationId`) and, only once they say yes, sends the same call again with that id; the id works
once, for 10 minutes.

Turning sync on, changing it, turning it off and each yes are in the activity log
(`recipe.repo_sync_changed`, `recipe.repo_sync_confirmed`). Each sync is a run of the recipe's
keeper, listed in its Runs with the files written, held and waiting. A team's log names the
repository only for a recipe in a project shared with the whole team. For a member's own recipe it
says "a repository of theirs" and the kind of recipe, never which repository.

Connecting a cloud, with a key, a role or a sign-in, and disconnecting one are there too
(`recipe.cloud_connected`, `recipe.cloud_disconnected`): who, and the cloud's name, nothing else.

## Build your own recipe

Say in plain words what should stay up to date, and Slatebox drafts the recipe:

> Every Monday at 9, put open Linear bugs for the Web team on a triage board and post the link in #eng.

Start from the install wizard's **Describe your own** (a project's **Add a recipe**), from Ask
Slatebox on any slate, from **Make this a recipe** on a slate's menu, or from a link
(`/recipes/install/new?words=…`, which slatebox.com's **Build it in Slatebox** opens). The draft comes
back as a card with four lines, each built from the recipe itself, never from the agent's words:

| Line | What it says | Change it |
|---|---|---|
| **When** | A schedule (no more often than every 15 minutes, in your time zone), an event in one of your tools, a post to its webhook, a saved slate, or by hand | Click it, or say "run it on Tuesdays at 10 instead" |
| **Reads** | What it reads: issues, projects or the current cycle in Linear; releases, new commits or a file on GitHub; decisions, commitments and questions in Slack channels; rows of a Google Sheet or a Google Doc; notes on slates in this project; what is posted to its webhook | Click it to pick the team, channel, repository or file, or say "also include bugs labeled urgent" |
| **Keeps** | The board, diagram, Mermaid diagram or summary it keeps, and on which slate | Click it, or say "put the cards in lanes by assignee" |
| **Posts** | The link or a short summary, posted to a Slack channel you pick. It asks you first each time, until you allow it to post on its own | Click it, or say "stop posting" |

A line with something to pick is filled in for you when exactly one of your choices matches what
you said. **Change it in words** sends a change. From there it goes on as any recipe does in the
wizard: Connect what it reads, Choose, Preview (nothing written, saved or posted) and Turn on. Ask
Slatebox and **Make this a recipe** answer with the card and **Set it up**, which opens the wizard with
that draft. On a recipe's card in its project:

1. **Save to library**: **Just me**, **My team** (everyone in your team can use it at once, no
   review), or **Everyone (reviewed)** (it goes through the library's review queue first).

What stays private: the library and every copy keep only what the recipe does (its spec). Your
picks (channels, teams, repositories, files), the permissions you gave it, its webhooks and their
secrets, and the slates it keeps never travel. Someone who uses your recipe picks and connects their
own, in their own project. A recipe that runs keeps its own copy of its spec: when the library item
it came from gets a new version, its card says **Update available · Review**, shows what changed
line by line, and changes nothing until you press Update.

People's edits still win: a recipe built from words reconciles its slate like every other recipe
(see below), and a note a person changed is theirs.

On a self-hosted install, an admin turns recipes on in **Admin, Recipes** (they are off until then).
Drafting and a recipe's agent use your install's agent keys. On Slatebox Cloud they use your agent
allowance, or your own key.

### What it never does

It runs no code, reads only from the fixed list above (read-only, and only from its own project's
slates), and changes things outside Slatebox in only two ways, asking first: it posts a link or
summary to Slack, or it opens a pull request with the diagram it keeps as one Mermaid file (see the
`write` row below). A spec is refused when it holds an
access token, a web address, an email address or phone number, a channel, team or file id instead of
a slot, runs more often than every 15 minutes, posts into a channel it reads, runs when its own
slate is saved, or runs after another recipe's events. Recipes that run on each other's changes stop
after three in a row, and the run says why. A spec is at most 16 KB, reads at most four things,
posts at most two, and asks its agent at most once a run.

### The spec format

A recipe built from words is a `slatebox.recipe/1` spec. `recipes.draft` writes one; you can also
send one to `recipes.preview` and `recipes.create`.

```json
{
  "schema": "slatebox.recipe/1",
  "engine": "custom",
  "name": "Monday bug triage",
  "summary": "Every Monday at 9, the open Linear bugs for a team on a triage board, with the link posted in a channel.",
  "agentName": "Triage keeper",
  "category": "track",
  "when": { "kind": "schedule", "cron": "0 9 * * 1" },
  "read": [{ "op": "linear.issues", "slot": "team", "filter": { "state": "open", "label": "Bug" }, "as": "bugs" }],
  "make": { "kind": "board", "component": "triage", "lanesBy": "status" },
  "into": { "slate": "new", "name": "Bugs", "per": "run", "merge": "replace" },
  "write": [{ "kind": "slack.post", "to": "{channel}", "text": "link", "mode": "approve" }],
  "slots": {
    "team": { "picker": "linear-teams", "label": "Linear team", "max": 1 },
    "channel": { "picker": "slack-channels", "label": "Channel to post in", "max": 1 }
  }
}
```

| Field | Values |
|---|---|
| `when` | `schedule` (`cron`, `tz`), `vendor` (`event`: `github.push`, `github.pull_request`, `github.release`, `linear.issue`, `linear.project`, `linear.cycle`, `slack.message`, `google.file_changed`; optional `slot`: an event only starts a run, so what it keeps is filtered in its reads), `inbound`, `slate_saved` (`slot`), `manual` |
| `read[].op` | `linear.issues`, `linear.projects`, `linear.active_cycle`, `github.releases`, `github.compare`, `github.contents` (`path`), `slack.channel_messages`, `google.sheet_values` (`range`), `google.document`, `inbound.payload`, `event` (after a call ends only), `slate.notes`; `since`: `last_run`, `1d`, `7d`, `30d`; `filter` (on `linear.issues` only): `state` (`open`, `closed`, `all`), `label`, `assignee`, `priority` (`urgent`, `high`, `medium`, `low`: Linear's priority, so "urgent" is never a label) |
| `make` | `board` (a component, `lanesBy` `status`, `assignee`, `label`, `project`, `channel` or `date`, or `cards` templates like `{bugs.label}`; a card's `link` is exactly the link of what it read, `{bugs.link}`, never an address the recipe writes), or `via: "agent"` with `kind` `board`, `graph`, `mermaid` or `text` and an `instruction` of at most 1,200 characters |
| `into` | `slate` `new` (a recipe keeps its own slate in the project; slates it reads are `slate.notes`), `name` (fills in only `{date}` and `{title}`), `per` `run` (one slate) or `key` (one a day), `merge` `replace` or `append` |
| `write` | `slack.post`, `to` a `slack-channels` slot, `text` `link` or `summary`, `mode` `approve`; or `github.pull_request`, `to` a `repos` slot with `max` 1, `path` the one `.mmd` or `.md` file it keeps (like `docs/architecture/overview.mmd`), `mode` `approve`, for a diagram its agent draws (`make` `graph` or `mermaid`) |
| `slots` | `picker`: `linear-teams`, `slack-channels`, `repos`, `google-file`, `slatemaps`; `label`, `max`, `optional` |

**A diagram in your repository, from words.** With `github.pull_request`, each run writes its
diagram as canonical Mermaid to the one file its `path` names, on its own branch,
`slatebox/recipe-<its id>` (the same branch after a rename, never shared with another recipe), and
keeps one open pull request from it. The file's first line says Slatebox keeps it, and Slatebox never
replaces a file it did not write: a path that already holds a person's file on the default branch is
refused (`not_ours`), and a spec may not name a project's own documents or agent instructions
(`README.md`, `CHANGELOG.md`, `CONTRIBUTING.md`, `LICENSE.md`, `SECURITY.md`, `AGENTS.md`, `CLAUDE.md`
and the like) or anything in a hidden folder such as `.github/`. The same limits as Sync to GitHub's
own files hold, and no permission lifts them: only `slatebox/` branches, never the default or a protected
branch, never merged, deleted or forced by Slatebox, never another file, and a person's commit on
the branch is never written over. Until you allow it, each run's file waits as an approval card with
the file to download; the permission you can give names exactly that repository, branch and file.
Changing the recipe's spec (what it reads, makes or writes) cancels its standing permissions: each
change waits for you again until you allow the new version.

A spec whose `engine` names a built-in recipe (`slack-digest`, `webhook-render`, …) carries only its
preset (how it looks and when it runs) and runs as that recipe: the library's Slatebox recipes are
these.

| Action | HTTP | What |
|---|---|---|
| `recipes.draft` | `POST /recipes/drafts` | `{ words, projectId?, spec?, from? }`: the spec, its card, its slots, what to connect. 30 a day |
| `recipes.preview` | `POST /recipes/previews` | `{ instanceId }`, or `{ spec, config, projectId }` before it is added: nothing saved or posted |
| `recipes.create` | `POST /projects/{projectId}/recipes` | `{ recipeId: "custom", spec, config }` |
| `recipes.update` | `PATCH /recipes/{instanceId}` | `{ spec }`: a change you confirmed; with `libraryVersion`, the library version that spec is (Update available) |
| `recipes.copyTo` | `POST /recipes/{instanceId}/copies` | `{ projectId }`: a copy with nothing personal, waiting for your picks |

The MCP tools are `recipes_draft`, `recipes_preview`, `recipes_create`, `recipes_copy_to`, and in the
library `save_library_draft` (`kind: "recipe"`: kept private), `library_set_audience`,
`use_library_item` (a recipe with `projectId`) and `submit_to_library`. An agent acting for its
person may do with recipes what that person could in the app (see [From an agent](#from-an-agent-a-script-or-the-cli)):
draft, try, save, add and turn on a recipe; one built from words that posts outside Slatebox, or one
from the library, needs `recipes:grant` on its token as well (403 `insufficient_scope` without it). A
recipe on only suggests until its person, or their agent with `recipes:grant`, lets it apply on its
own or post without asking. What a draft leaves out of what was asked (the slate chat, say) is said on
its card (`leftOut`).

## The built-in recipes

| Recipe | Agent | Runs on | Keeps |
|---|---|---|---|
| Living architecture: code (`github-architecture`) | GitHub architect | every push to the default branch (2-minute quiet time), each pull request (while **Comment on pull requests** is on), 03:00 daily (change it in Settings), Run now, inbound data | Linked slates from the system down to each part (System context, Containers, Components, Data, Modules), an API surface per repository and a "What changed" board. On each pull request, one slate in the Pull requests folder and one diagram comment, edited in place on each push (with your permission, given when you turn the switch on). **Keep Mermaid files in the repository in step** keeps the views as `.mmd` files through a pull request you merge. Extracts JS/TS, Python, Go, Java, Rust, Ruby, OpenAPI, GraphQL, proto, routes, compose, Dockerfiles, CODEOWNERS and cycles. |
| Living architecture: infrastructure (`github-infrastructure`) | Infrastructure mapper | every push to the default branch (2-minute quiet time), every 6 hours, Run now, inbound data | What runs where. An overview per repository (environments as frames; ways in, compute and data in bands; networks inside their environment), a slate per Kubernetes cluster (namespaces as frames: Ingress, Services, workloads, claims), "How it ships" from GitHub Actions deploy workflows (when they run, their jobs, the registry, where they deploy) and a Runtime map across repositories. Reads Terraform, Kubernetes manifests, Helm charts, docker-compose, GitHub Actions and Dockerfiles. Add what is actually running by connecting DigitalOcean, OVHcloud or Vultr (one-click sign-in), Hetzner Cloud or Linode (a read-only token, pasted once), Scaleway (a read-only API key), AWS (a read-only role added with AWS's own one-click stack), or a Kubernetes cluster (a read-only reporter, one kubectl command); Google Cloud and Azure are wired and wait for their connect page. A cloud whose setup on this server is not done is listed, switched off, saying what it waits for ([infra-providers.md](infra-providers.md)): drift is marked on the Runtime map's boxes and on a Drift board ("In the repo, not running", "Running, not in any repository"); a cloud that does not answer, or whose list may go on past what it sent, calls nothing missing; a name Terraform fills in (`"${var.env}-web"`, `var.name`) or a block with `count`/`for_each` is never called missing, only matched; and what a cloud makes on its own for something declared (Kubernetes nodes, `pvc-` volumes, a cluster's load balancers, a server's own primary IP) is never called "not in any repository". Read-only: it lists and describes, never changes anything, writes nothing outside Slatebox and uses no agent tokens. |
| Sync to GitHub (`github-mermaid-sync`; called Diagrams as code, agent Diagram keeper, before 2026-12-07) | Sync to GitHub | someone edits a synced slate (10 minutes after that slate's last edit), Living architecture changing a synced slate, a push to the default branch that touches a synced file, Run now, Save to repo now | Kept for the recipes added before 2026-12-03 and as what Living architecture: code's Mermaid switch runs; not offered on its own any more. The slates you map, kept in step with Mermaid files in the repository: canvas changes go to one pull request on `slatebox/architecture`, merged file edits update the slates in place. |
| Pull request impact (`github-pr-impact`) | PR reviewer | pull requests opened, updated, reopened, ready, closed | Folded into Living architecture: code (2026-12-03): one in the same project for the same person, reading the same repositories, becomes that recipe's **Comment on pull requests** (same settings, same comments, same permission). One with no such recipe keeps running; it is not offered any more. The fold copies every row it changes or removes to `recipeMigrationBackups` first; `undoFold` (fold-github-2026-12.mjs) puts them back. |
| Live roadmap from Linear (`linear-roadmap`) | Roadmap keeper | a Linear project, project update or initiative changes (2-minute quiet time), 03:00 daily, Run now; optionally issue changes | A Roadmap board per team (or initiative, or lead) with each open project in its target-date lane, a Dependencies map of which projects block which, and each project's latest health post. |
| Cycle board from Linear (`linear-cycle-board`) | Cycle keeper | a Linear issue or cycle changes, 03:30 daily, Run now | One slate per team cycle in the Cycles folder: a board of its issues by status, what is blocked and by whom (an issue of a team you did not pick is shown without its id or title), and how its scope moved. |
| Release map from Linear and GitHub (`linear-release-map`) | Release mapper | a GitHub release is published, 04:15 daily, Run now; optionally Linear issue changes | A frame per release with the Linear issues its commits name and each project's progress, and a board of what shipped but is still open in Linear. |
| Decision log (`slack-decision-log`) | Decision keeper | new messages in your channels (a look every 30 minutes on weekdays), 18:00 daily, Run now | A board of Decided, Revisited, Reversed and Maybe, each card linked to its thread. |
| Project timeline (`slack-timeline`) | Timeline keeper | new messages (a look every 30 minutes on weekdays), 18:30 daily, Run now | A launch plan with owners and dates, and a board of every commitment. A moved date shows the slip. |
| Concept map (`slack-concepts`) | Glossary keeper | Mondays 08:00, Run now | The channels' vocabulary as a mind map, each term linked to where it was defined. |
| Weekly channel digest (`slack-digest`) | Digest writer | Mondays 07:30, Run now | Last week on one slate and a presentation. Pick Linear teams to add a Linear frame: projects that slipped, got less healthy or are overdue, and the week's project updates (Linear is read only then). Can post it to a channel you allow. |
| Sheet-backed live board (`google-sheet-board`) | Sheet sync | the sheet changes (Drive push, with a poll behind it) | An org chart, kanban, hiring plan, pipeline or timeline driven by a sheet. |
| Design doc to diagram (`google-design-doc`) | Design doc reader | the doc changes | The doc's Mermaid diagrams, outline and components, each note linked to its section. |
| SharePoint diagram, kept in sync (`sharepoint-diagram`) | SharePoint diagram reader | the file changes in SharePoint or OneDrive (Microsoft Graph notifications, with a poll behind them), Run now | Each Visio, draw.io or other diagram file you give it, drawn where its shapes are, and drawn again when the file changes. Only on a server where SharePoint and OneDrive is turned on. Changes nothing in Microsoft 365 ([SharePoint and OneDrive](integrations.md#sharepoint-and-onedrive)). |
| Render from a webhook (`webhook-render`) | Webhook renderer | inbound data, Run now with data | A slate drawn from the graph, Mermaid, board or prose your systems post. |
| Project index (`project-index`) | Project librarian | hourly (change it in Settings) | One slate listing the slates in the project and which agent keeps each. Everybody in the project reads it, so a school student's own slates are left out. |

Without a recipe, the free [architecture GitHub Action](architecture-action.md) posts the same kind of diagram comment from a workflow, with an optional review check. It uses the same MIT extractors.

### Living architecture, kept in the repo too

Living architecture's [Sync to GitHub](#sync-to-a-github-repo) is on by default for code, set to
**Each repository it reads** (its setup's Sync to GitHub step and its Settings; the older **Keep
Mermaid files in the repository in step** setting became this, and its pull requests carry on).
Slatebox then adds one Sync to GitHub for each repository
it reads (named "Sync to GitHub · acme/api" and listed under the recipe as "GitHub architect · Sync to GitHub:
acme/api", running for you) and keeps its list of slates for you:

| Slate | File |
|---|---|
| System context — acme | `docs/architecture/c4/context/<repo>.mmd` |
| Containers — acme | `docs/architecture/c4/containers/<repo>.mmd` |
| Components — acme › api (each container's, at any depth) | `docs/architecture/c4/components/<part>.mmd` |
| Modules — acme › billing (a larger part, one level deeper) | `docs/architecture/c4/modules/<part>.mmd` |
| Data — acme | `docs/architecture/c4/data/<repo>.mmd` |
| API surface — acme/api | `docs/architecture/api.mmd` |

Beside them: a Markdown page per view that GitHub draws (`README.md` first) and `SPEC.md`, the
architecture in words (enterprise/server/recipes/companions.mjs). A slate that appears later is added
after the run that made it. Each repository keeps at most 40 slates as files (one run reads each file
once, and a pull request carries at most 40 files): System context, Containers and Data first, then
each part's Components, the API surface, then deeper levels. Turning it on yourself, signed in, gives each one the permission its words name: pull requests
from `slatebox/architecture` only, changing only `docs/architecture/**`, so Slatebox opens and
updates that pull request on its own; take it back in that Sync to GitHub's Settings and each update
waits as an approval card instead. Turned on with `recipes.activate`, a resume or a take-over, no
permission is given (an agent with `recipes:grant` gives it with `recipes.grant`, as you would in
Settings). When another Sync to GitHub already uses `slatebox/architecture` in that repository, the new
one gets its own branch (`slatebox/architecture-<tag>`); two never share a branch. It starts once you
keep Living architecture's first diagrams (or once a first build too large for suggestions is saved),
so it never writes a file with nothing in it; a slate with no notes is never written. The files are a
copy, one way: an edit merged into one of them is not brought onto the slate (those notes follow the
code), and the next update replaces it. Pausing Living architecture pauses them; resuming resumes
them. Taking Living architecture over removes them, and they are made again for the new owner,
without a permission, once it is resumed. Turning it off, or dropping a repository, removes that
Sync to GitHub (its pull request stays on GitHub for a person to merge or close). Nothing reaches
your default branch until a person merges the pull request. They count toward the 20 recipes a person
runs.

### Sync to GitHub for slates you map by hand

One Sync to GitHub (`github-mermaid-sync`) can also keep slates you pick by hand. Chat still finds it by its
older names, "Diagram keeper" and "Diagrams as code"; instances still called "Diagrams as code · <repo>"
are renamed "Sync to GitHub · <repo>" at start (a name you gave it is kept).


Set it up with the repository, a folder (default `docs/architecture/`), which slates of the project
are kept as which files (any slate: the agent's own or one you made; leave the file empty to name
it after the slate), and the branch (default `slatebox/architecture`). Then:

- **Edits go to the repository by themselves.** Ten minutes after the last edit to a synced slate
  (per slate: a slate you keep editing never holds back another), the slate is written as Mermaid
  and committed to the one open pull request on the branch. Moving notes changes nothing (the file
  lists notes by id, not by position), so it makes no commit. A person's commit on the branch is
  kept: the next commit goes on top, never a force-push. Nothing is ever pushed to the default
  branch or merged by Slatebox.
- **Save to repo now** on the synced slate (open the "Synced: checkout.mmd @ 1a2b3c4" chip at the
  canvas's bottom left for "Synced with acme/api docs/architecture/checkout.mmd @ 1a2b3c4") and on
  the recipe's card exports at once. The chip sits beside "Kept up to date by …"; a fitted view keeps
  the diagram clear of both.
- **After Living architecture** changes a synced slate, the export runs straight after its run.
- **Merged edits to the file** (a push to the default branch) update the slate in place: new
  notes and lines, changed labels and shapes; nothing moves, and people's own notes stay. Our own
  merged pull request is recognized by its content and changes nothing.
- **Changed in both places:** the canvas version is kept, a note on the slate says what the file
  had, and the pull request lists the element, until the canvas version is merged.
- **Without the permission** to open pull requests, each change waits as an approval card in the
  recipe's Changes outside Slatebox, with its `.mmd` files to download.
- **draw.io and Excalidraw files:** with **File format** `drawio` or `excalidraw` (or a mapped
  file named `.drawio` or `.excalidraw`), the slate is kept as that file instead, one way: the
  same pull request on the same branch carries it whenever the file would change (moving notes is
  a change there, since the file keeps the layout), and the same file is updated next time. An
  edit to the file in the repository is never read onto the slate: the next update carries the
  slate over it, in a pull request a person merges. A person's commit on the branch is still never
  written over. The slate says "Saved to acme/api docs/architecture/checkout.drawio @ 1a2b3c4".
- Its webhooks still send `mermaid.sync.pr_opened`, `mermaid.sync.pr_updated`,
  `mermaid.sync.imported` and `mermaid.sync.conflict`, for developers.

Under the hood: the app tells recipes of every slate save (`web/app/server/recipes-hooks.mjs`
`slateSaved`); `enterprise/server/recipes/slate-saves.mjs` keeps that cheap (a slate no recipe
watches is one cached lookup; a watched one is folded per slate into the instance's due time), and
the scheduler turns quiet slates into one `slate_saved` run. A recipe's own saves never count.

### The Linear recipes

**Connect Linear** once, from Add a recipe: Slatebox opens Linear's own page, you choose
**Authorize**, and it is connected. Slatebox reads Linear as you, with your access there, and asks
for `read`, `issues:create` (to change an issue's status, only when you allow it per recipe) and
`comments:create`. Your sign-in is kept encrypted for you alone and renewed by itself (Linear's
sign-ins last a day and renew for 30 days; each recipe's nightly run keeps it from lapsing). This is
not the Linear card in the agent gallery: that one is Linear's own MCP server, for asking Linear
from a slate. Recipes run with nobody there, so they use Linear's API.

**Live roadmap** (`linear-roadmap`). Pick the teams. You get three slates:

- **Roadmap**: a board per team (or per initiative, or per project lead), with lanes *Overdue*,
  *This quarter*, *Next quarter*, *Later* and *No target date*. Each open project is a card in the
  lane its target date puts it: "Checkout v2 · Dec 19 · at risk · slipped +9d". A board holds 24
  cards, so a bigger team gets more boards (8 a slate, then a second slate).
- **Dependencies**: each open project as a note colored by its health (green on track, amber at
  risk, red off track), inside a frame for its team, and a line from a project to each project it
  blocks, labeled with how many open issues block it. A dashed line marked *late* means the blocker
  is due after what it blocks.
- **Project health**: each project's latest update, worst health first, with how long ago it was
  posted; *Stale update* after 14 days (you choose). Turn on the weekly summary for three sentences
  by the agent from the week's updates (one call a week, at most 6,000 tokens in); off, the recipe
  uses no tokens.

When a target date moves in Linear, that project's card changes and says by how much it slipped;
nothing else on the board does. Move a card yourself to plan on the slate and it stays there until
Linear changes that project again; then it follows Linear. Your own notes and stickies stay.
Grouping by initiative needs a Linear admin to have installed Slatebox for the workspace; otherwise
the recipe groups by team and says so.

To plan in Linear from the slate, allow date changes once on the Integrations page (Linear ›
*Let recipes change project target dates*: Linear asks you to allow write access, because it has no
narrower access for a project's dates). Then moving a card to another lane proposes one change in
Linear: the project's target date becomes the last day of that quarter (*Later*: the quarter after
next), or none for *No target date*; *Overdue* is not a plan and changes nothing. With the recipe's
permission (`linear.update_project`) the change is made at once, otherwise it waits on an approval
card on the recipe's status slate. Linear wins: if the project's date changes in Linear first, the
waiting card is withdrawn and the card follows Linear. Nothing but the target date is ever changed.

**Cycle board** (`linear-cycle-board`). Pick up to five teams. Each team's current cycle is a slate
in the Cycles folder, "ENG cycle 48 (Nov 24 – Dec 7)":

- a board with lanes *To do*, *In progress*, *Done* and *Canceled* and a card per issue ("ENG-212
  Fix refunds · Ana · 3 pts · blocked"); past 24 issues the boards are split by assignee, each
  person's issues on one board;
- each blocked issue as an amber note with a line from each issue blocking it; another team's
  issues in a frame for that team; a blocker already done is gray;
- a scope note: how many issues were planned at the start, added after it started, and removed.

A status change in Linear moves that one card. When you move a card to another lane, the recipe
proposes moving the issue in Linear to the first status of that lane: with the permission
*Move Linear issues to another status* it does so; without it, the move waits as an approval card
on the recipe's status slate. When the next cycle starts it gets its own slate, and the last one
stays as it was.

**Release map** (`linear-release-map`). Pick the repositories (the Slatebox GitHub App must be
installed on them) and the Linear teams whose issue ids to look for. Each published GitHub release
becomes a frame on the Releases slate, oldest to newest, holding the Linear issues its commits name
(an id such as ENG-123 in a commit message, or in the branch a merged pull request came from), gray
when done and orange when still open in Linear, and a note per project with its progress at that
release against the release before ("Fraud rules: 40% → 55% done"). The board *Shipped but not
closed in Linear* lists what is still open; it empties as Linear catches up. A release is read once
(one compare against the release before it); later runs only check whether its open issues have
closed. It never changes anything in Linear or GitHub.

**What it costs Linear.** A roadmap run makes 2 to 10 calls, a cycle run 1 per 100 issues, a
release map 2 plus 1 per new release and 1 per 50 open issues. Linear's limits are per person (5,000
calls an hour), so this stays far below them. Every call counts against the run's own budget.

**Linear's events.** Linear calls `/integrations/linear/events` for every workspace that authorized
Slatebox (one address for all of them). Each call is checked first: the `Linear-Signature` header
must be the HMAC-SHA256 of the exact body under the app's signing secret, and its
`webhookTimestamp` within a minute, else it gets a 401 and nothing runs. Each delivery is handled
once and becomes a trigger after a short quiet time, never a run inline. When a workspace removes
Slatebox's access in Linear, its people's Linear sign-ins end here and their Linear recipes stop as
*Needs you to sign in again*. Linear gives up on a call after three tries, which is why each recipe
also runs nightly.

### The Slack recipes

**Connect Slack** once on the Integrations page. Slack recipes read Slack as you, with your access
there: only the channels you are in, and a channel you leave is skipped from then on. They use the
scopes the connection already has (`channels:read`, `groups:read`, `channels:history`,
`groups:history`, `search:read`, `users:read`, and `chat:write` for the digest's post), so adding a
recipe never asks Slack for more. Pick up to ten channels per recipe; the time zone you pick sets
the schedules and the dates.

**How new messages arrive.** When you set a recipe up, it reads the last 14 days of each channel
through Slack's search. After that it looks for new messages every 30 minutes on weekdays, 07:00 to
19:30 your time, and once each evening: one search per channel, and no agent tokens when nothing
is new. Recipes that read the same channel share each look and what it found, so a second recipe
costs no more Slack calls. A look reads back 15 minutes, so a message Slack had not finished
indexing is read next time, never twice. Busy threads (3 or more replies, or a decision) are read in
full one at a time, because Slack lets an app outside its Marketplace read a thread's history once a
minute per workspace; until then the run says *threads still loading*. If your Slack app sends
message events for the channels (`message.channels`, `message.groups`), new messages arrive as they
are posted and edits and deletions are followed too; a channel whose events arrive is not searched.

**What a recipe keeps from Slack.** Each channel has one ledger every Slack recipe reads:
decisions, dated commitments, open questions and the terms people use, each with a link back to its
message. It keeps short extracts (a quote is at most 280 characters), never whole messages, for 180
days. Deleting a recipe deletes its share of the ledger; its slates stay in the project.

**Decision log** (`slack-decision-log`). A board per channel, "Decision log — #proj-checkout", with
lanes *Maybe*, *Decided*, *Revisited* and *Reversed*. Each card says what was decided, who decided
and when: "Use Adyen as the EU PSP · Ana · Nov 20". A decision below your confidence setting goes to
*Maybe*; reopening the thread moves it to *Revisited*; walking it back in the same thread moves it
to *Reversed* with the new wording. Move or rename a card and it is yours: the agent never moves it
again, and a card you delete never comes back. A board holds 24 cards; decisions older than 30 days
move to that month's archive slate in the Decision archive folder. With two or more channels you
also get *All decisions*.

**Project timeline** (`slack-timeline`). The dates people commit to in a channel ("API frozen by Dec
5", "@dana will have the PSP contract signed next Friday"), on a launch plan of up to 12 tasks in
lanes named after the channel's most used terms (or the lanes you list), and a *Commitments* board
of every commitment in *Open*, *Done* and *Slipped*. Each card says who and when: "PSP contract
signed · Dana · Dec 9 · slipped +12d". A later message that moves the date moves the card and
shows the slip; "done", "shipped" or "merged" in the thread marks it done (so does a ✅ reaction,
when message events arrive: search does not return reactions). A commitment without a date
goes to the board only. A date or owner you change on the board stays yours.

**Concept map** (`slack-concepts`). Every Monday, a channel's vocabulary as a mind map: the channel
in the middle, related terms grouped, each term with its definition where someone gave one and a
link to that message; the ten most used are drawn bigger. One agent call a week groups the terms
(at most 6,000 tokens in); with the agent off the terms stand in one ring. Reword a definition and
it stays yours. A term that turns out to mean another ("3DS" and "3DS2") keeps its note and points
at the other.

**Weekly channel digest** (`slack-digest`). Every Monday, last week on one slate in the Digests
folder, "Week of Nov 16": a frame per channel with what was decided, what slipped, questions open
for three days or more, the most used terms and a three-sentence summary by the agent, and a
presentation made from it. A rerun the same week updates the same slate. It reads the ledger, and
searches only for a channel no other recipe looked at in the last 10 minutes; it never spends the
once-a-minute thread read. To post the digest, pick a channel and the format (a link, or five
bullets and the link). Without your permission the post waits as an approval card on the recipe's
status slate, and nothing goes to Slack until you approve it; with the permission *Post the weekly
digest in #leadership* it posts by itself, as you, only in that one channel. Either way it posts at
most once a week, with a link to that week's slate, and a post you decline stays declined for the
week.

**What it costs Slack.** A look is one call to list your channels and one search per channel; a
run reads at most 30 names. Every call counts against the run's own budget, and a Slack request to
slow down ends the run early with what it has, to carry on at the next look.

## How a run works

1. **Switches**, widest first: the server's `settings.recipes.off`, the install switch (Admin ›
   Recipes), the team's "Allow recipes", the owner's "Pause all my recipes", the project's "Pause
   recipes in this project", the recipe's own state. Any one of them off: the run is skipped and
   says why.
2. **Access.** The owner must still be an editor of the project (and in its team). If not, the
   recipe stops as `blocked_access` and a manager may take it over.
3. **Sign-in.** The run opens the owner's integration session. GitHub runs on the Slatebox GitHub
   App installation that holds the picked repositories, and only if the owner's own GitHub account
   was shown to see it. A lost sign-in stops the recipe as `needs_sign_in`.
4. **The recipe runs** under a 10-minute limit and a budget (vendor calls, model tokens,
   operations). It answers a *desired set*: the slates, notes, connectors and boards it wants, by
   key. It never touches Mongo, fetch or the registry itself (`scripts/recipe-imports.test.mjs`).
   Recipes that read a repository's files run in a process of their own, two at a time on a server
   and one at a time per person. Diagrams as code reads its files, merges their edits and lays them
   out there. When a repository takes too long to read, the run ends as failed, its slates stay as
   they were, and its note says what to leave out.
5. **Intercepts** may narrow what it does (see [webhooks.md](webhooks.md)).
6. **Reconcile** turns the desired set into operation plans on each slate, then saves them through
   the app's own `slates.applyOperations`, under the recipe's agent identity ("GitHub architect ·
   runs for Ana"), with a named cursor while it works and an undo record per slate.
7. **Writes outside Slatebox** (a check run, a PR comment, a Slack post) happen only under a
   standing permission (below).
8. **Finish:** the status slate is refreshed, events go to webhooks, and the activity log gets one
   `recipe.run` entry per recipe per hour. The status slate reads at fit-to-screen on a laptop: a
   frame about the recipe (who it runs for, when it runs, how its updates land, its next run), a
   frame of its runs (the last one, the latest five in a list, and a count of the rest), the approvals
   waiting (the first three, and how many more), and the slates it keeps in a grid, a frame per
   repository. Each run puts the recipe's own notes on it back in their places; a note you move,
   edit or lock, and notes you add, stay where you put them.

## People's edits always win

- Every note a recipe makes has an id from its key, and the recipe remembers which notes it keeps.
- It never moves or resizes a note a person moved, edited or locked; positions are people's. Its
  own notes stay where it put them, with one exception: a slate drawn so wide or tall that it no
  longer reads at fit-to-screen (an older layout) is laid out again once, its own notes only, when
  a run has room for the moves in its budget.
- A note a person rewords, restyles, relinks or deletes becomes theirs: the recipe never changes or
  deletes it again. **Stop updating** does the same on purpose: select notes a recipe keeps and the
  note bar says "These notes update automatically", with Stop updating and then Undo
  (`recipes.makeMine` and its undo `recipes.keepUpdating`: `POST` and `DELETE
  /api/v1/slates/{shareId}/recipe-notes/{noteId}/mine`, the `recipes_make_mine` and
  `recipes_keep_updating` tools). Undo works while nobody has changed the note since. Locking a note
  (More › Locked) is different: it keeps the note as it is for everyone, people included.
- The slate's "Kept up to date by …" pill lists each recipe keeping notes there: what it does
  ("Redraws this map from acme/api on every merge"), how many notes, its last run, Show notes and
  Open recipe (its project's Recipes tab, `?tab=recipes&recipe=<instanceId>`).
- Notes people add are invisible to the recipe.
- When the source drops something a person made theirs, the recipe leaves a comment on it instead
  of deleting it.
- A save that meets someone else's change is re-read and retried once, else tried on the next run.

## Suggest first, then automatic

Turned on in the install wizard with **Apply updates automatically** on (the default), a recipe's
first run saves directly, one undo per update: the preview already showed what it makes, so it is
never asked afterwards. Turned off there, or added another way (an agent's `recipes.create`), the
first run suggests: ghost notes with Keep all, in actions of at most 120 items (a first
build larger than 400 is saved as one undoable action instead, after the Preview). Right after the
person a recipe runs for keeps its suggestions, the slate asks once: **Apply future updates
automatically?** Yes (the default) lets its later runs save directly, each run one undo; Not now keeps
them as suggestions. After a first build saved directly (too large for suggestions) it asks when you
next open one of its slates. Closing the question without an answer asks again later; either answer
is the last time it asks; the switch stays on the recipe's card,
and its status slate says which it does ("Updates are saved on their own" or "Updates wait as
suggestions for you to keep"). The status slate, and slates the recipe did not make, always get
suggestions.

## When it runs

A built-in recipe's schedule is the recipe's own to change: Living architecture's 03:00, the project
index's hourly run and the others are only where they start. In its setup or Settings, **On a
schedule** picks another time (presets or five fields), in your time zone, at most every 15 minutes
(`recipes.update` with `triggers`; the server checks the gap in that time zone, and across all of a
recipe's schedules together). Its status slate
and the project index say the schedule as it is set ("Runs on every push to the default branch and every weekday at 06:00
(America/Puerto_Rico)").

## Changes outside Slatebox

A recipe never changes anything outside Slatebox on its own. Each kind is a separate permission the
owner grants on the recipe, showing exactly what and where: in the app, or through their agent
(`recipes.grant`, a token with `recipes:grant`; see below). The change is always made through the
owner's own connected account, and the limits below hold whoever granted it:

| Kind | Example scope | Limits no permission lifts |
|---|---|---|
| `github.check_run` | Add a neutral "Slatebox architecture" check to pushes in acme/api | — |
| `github.pr_comment` | Keep one diagram comment on pull requests in acme/api | One comment, edited in place |
| `github.pull_request` | Open pull requests on `slatebox/…` branches changing only `docs/architecture/*.mmd` | Never the default or a protected branch; never merge, delete or force |
| `slack.post` | Post the digest to #team-platform | Only the granted channels |
| `linear.update_item` | Move an issue's status when its card moves on the cycle board, for the ENG team | Only an issue's status, never another field; only the granted and picked teams; never create, delete or archive |
| `linear.update_project` | Change a project's target date when its card moves on the live roadmap, for the WEB team | Only a project's target date, never another field; only the granted and picked teams; never create, delete or archive. Needs date changes allowed when Linear was connected (Integrations › Linear) |

Without a permission, the change becomes an approval card on the recipe's status slate; approving it
(the owner, or their agent with `recipes.decideWrite`) runs it once. Every change made is recorded as
`recipe.outside_write`. Taking a permission back stops the recipe until it is resumed.

## Turning recipes on, and every switch

| Switch | Who | Where |
|---|---|---|
| `settings.recipes.off: true` | The operator | Meteor settings: no actions, no routes, no workers |
| Install switch | A server admin | Admin › Recipes. On from the start on Cloud; **off on a self-hosted install until an admin turns it on** |
| The server's GitHub App | A server admin | Admin › AI control › Integration apps › GitHub App: made in one click. Self-hosted installs make their own; until then the GitHub recipes' Connect step sends an admin there and tells everyone else to ask their admin |
| Pause every recipe | A server admin | Admin › Recipes |
| Allow recipes for this team | A team admin | Team settings |
| Pause all my recipes | Each person | Profile |
| Pause recipes in this project | Managers | The project's Recipes tab |
| Pause, resume, Run now, delete | The owner or a manager | Each recipe |
| Pause all agents | Anyone who can edit | On a slate |

Every switch is recorded in the activity log.

## Agent use and cost

A run's model calls go through AI control (`settings.ai.use.recipes`, then `connectors`, then the
default), on the owner's own key if they set one, else their agent allowance on Cloud. On a
self-hosted install they use the admin's keys. When a call is refused, the run still keeps what it
read without the model and ends `partial`.

A run that never asks its agent (a recipe built from words that lays out what it read, or a built-in
whose cost says no agent tokens) needs no allowance at all, so it runs for everyone
(`runsWithoutAgent`, `enterprise/server/recipes/metering.mjs`); only a run that may ask its agent
opens a metered action for its owner.

## From an agent, a script or the CLI

The `recipes.*` actions are on `/api/v1` and over DDP (scopes `recipes:read`, `recipes:write`,
`recipes:run`, `recipes:grant`). An agent acting for its person (their token, or an app they
connected) may do with recipes everything that person could do in the app (owner decision
2026-11-30). What reaches outside Slatebox needs `recipes:grant`, which the person picks when they
make the token or allow the app (**Let my recipes change things outside Slatebox, and approve their
changes**): turning on a recipe built from words that posts outside Slatebox or came from the
library, `recipes.grant`, `recipes.decideWrite`, and `recipes.update` with `applyMode: "auto"`.
Without it the call answers 403 `insufficient_scope` with `details.requiredScope`. The guardrails:

- **Never past the person.** Only the recipe's own person's agent: their recipes, their role in the
  project, their own connected accounts, the recipe's own offer and every hard limit above.
- **The switches win.** The server's and the team's recipes switches (Team settings, a team admin's)
  refuse an agent's grant, approval and turn-on with 409 `recipes_off`; "pause all my recipes" and a
  project's pause refuse an approval with 409 `recipes_paused`. The switches themselves
  (`recipes.team.set`, `recipes.admin.*`) stay in the app, never a token's.
- **In the activity log.** Each step is recorded as the agent's, for its person ("Claude, for Ana"),
  with the door it came through (`api`, `mcp`, `exec`).
- **Pausable and undoable.** The person (or any agent of theirs, with `recipes:write`) pauses,
  revokes (`recipes.revoke`, which pauses the recipe) or switches auto apply back; a changed spec ends
  every standing permission.
- **Connected apps.** An app connected over OAuth gets `recipes:grant` only when it asked for it and
  the person allowed it; an automation service's sign-in (Zapier, Make) and a recipe's own run never
  reach outside Slatebox.

The main ones:

| Action | HTTP |
|---|---|
| `recipes.catalog` | `GET /recipes/catalog` |
| `recipes.list` | `GET /projects/{projectId}/recipes` |
| `recipes.create` | `POST /projects/{projectId}/recipes` (`{ recipeId, config, triggers? }`, a draft) |
| `recipes.draft` | `POST /recipes/drafts` (a recipe built from words, nothing added) |
| `recipes.preview` | `POST /recipes/previews` (`{ instanceId }` or `{ spec, config, projectId }`: what it would make and post, nothing saved) |
| `recipes.activate` | `POST /recipes/{instanceId}/activate` |
| `recipes.run` | `POST /recipes/{instanceId}/run` (`{ reason?, data? }`, 30 an hour) |
| `recipes.saveNow` | `POST /recipes/{instanceId}/save-now` (`{ shareId? }`: a synced slate to its repository now; counted with Run now) |
| `recipes.syncedOn` | `GET /slates/{shareId}/recipe-sync` (the repository, file and commit a slate is synced with) |
| `recipes.pause`, `recipes.resume` | `POST /recipes/{instanceId}/pause`, `/resume` |
| `recipes.grant` | `POST /recipes/{instanceId}/permissions` (`{ kind, scope, expiresAt? }`, `recipes:grant`) |
| `recipes.revoke` | `DELETE /recipe-permissions/{grantId}` (the recipe pauses until resumed) |
| `recipes.decideWrite` | `POST /recipe-cards/{cardId}/decision` (`{ decision: "approve" \| "decline" }`, `recipes:grant`) |
| `recipes.runs` | `GET /recipes/{instanceId}/runs` |
| `recipes.undoRun` | `POST /recipe-runs/{runId}/undo` |
| `recipes.hooks.*` | `/recipes/hooks…` (see [webhooks.md](webhooks.md)) |
| `recipes.pauseProject` | `POST /projects/{projectId}/recipes/pause` |
| `recipes.pickerOptions` | `GET /recipes/picker-options` (GitHub repos, Slack channels, Linear teams) |

```sh
curl -X POST "$SLATEBOX/api/v1/recipes/$INSTANCE/run" \
  -H "Authorization: Bearer $SLATEBOX_TOKEN" -H 'Content-Type: application/json' \
  -d '{"reason":"nightly build","data":{"key":"deps","graph":{"nodes":[{"key":"web","label":"web"},{"key":"api","label":"api"}],"edges":[{"from":"web","to":"api"}]}}}'
```

## Writing a recipe

```js
// enterprise/recipes/my-recipe/manifest.mjs
import { defineRecipe } from '../../common/recipes/manifest.mjs'
export const manifest = defineRecipe({
  id: 'my-recipe', version: 1, label: 'Release notes board', agentName: 'Release scribe',
  summary: 'Every release, on a board.', integration: 'github',
  needs: { github: ['contents:read'] },
  triggers: [{ kind: 'vendor', event: 'github.push', debounceMs: 120000, default: true }, { kind: 'manual' }],
  configSchema: { type: 'object', additionalProperties: false, required: ['repos'], properties: { repos: { type: 'array', items: { type: 'string' }, 'x-slatebox-picker': 'repos' } } },
  inputSchema: null,
  outputs: [{ role: 'releases', name: 'Releases', kind: 'board', component: 'team-board' }],
  writes: [], events: ['releases.updated'], intercepts: ['output.ready'],
  cost: { class: 'low', tokensPerRun: [0, 0], vendorCallsPerRun: [1, 20] }, idPrefix: 'rn',
})
// enterprise/recipes/my-recipe/run.mjs: return what the project should hold, by key
export default async function run(ctx) {
  const head = await ctx.vendor.github.head(ctx.instance.config.repos[0])
  ctx.emit('releases.updated', { sha: head.sha })
  return { summary: 'Releases up to date', desired: { slates: [{ role: 'releases', key: 'releases', name: 'Releases', boards: [/* … */] }] } }
}
```

Add it to `RECIPE_MODULES` in `enterprise/server/recipes/index.mjs` and to `CATALOG` in
`enterprise/common/recipes/catalog.mjs`. Event data is flat: names, numbers and lists of them.

## Tests

```sh
npm run test:recipes                # the runtime: queue, scheduler, reconcile, webhooks, actions, recipes built from words, banking them, the Sync to GitHub screens
npm run test:recipes-github         # GitHub vendor, G1–G3, Mermaid, and G1 end to end through the runtime
npm run test:recipe-reading         # the process that reads a repository's files, and the GitHub recipes' suites run through it
npm run test:recipes:slack-google   # Slack, Google and webhook recipes, end to end through the runtime
npm run test:recipes-linear         # Linear connect, vendor (signed events, GraphQL, writes) and the three Linear recipes, end to end
npm run test:projects               # projects: roles, doors, actions
```

After changing a recipe that reads a repository, or anything it imports, run
`node scripts/repo-reading-program.mjs --write` and commit the bundles it makes (`test:recipe-reading` checks them).

`scripts/recipe-github-runtime.test.mjs` is the whole story in one test: a shared project, a
recipe added and kept, a signed push turned into one debounced run that updates in place while a
person's edit survives, signed outbound webhooks, an inbound webhook run, a scheduled run, every
switch, and the activity log.
