# n8n-nodes-slatebox

n8n nodes for [Slatebox](https://slatebox.com), the free, open-source canvas for your team and
agents. Make slates from text or outlines, add sticky notes and board rows, ask the Slatebox agent
to draw, make presentations, and start a workflow when a slate is made.

The nodes work with Slatebox Cloud (`https://app.slatebox.com`) and with your own Slatebox server.

[Installation](#installation) ·
[Credentials](#credentials) ·
[Operations](#operations) ·
[Trigger](#trigger) ·
[Example workflows](#example-workflows) ·
[Compatibility](#compatibility) ·
[Development](#development) ·
[Publishing](#publishing-maintainers)

## Installation

On self-hosted n8n, follow n8n's
[community nodes installation guide](https://docs.n8n.io/integrations/community-nodes/installation/):
in **Settings → Community Nodes**, choose **Install** and enter `n8n-nodes-slatebox`.

On n8n Cloud, community nodes install from the nodes panel once n8n has verified them.

## Credentials

The nodes sign in with a Slatebox personal API token.

1. In Slatebox, open your profile, then **Developer access**, and create a token.
2. In n8n, create a **Slatebox API** credential:
   - **API Token**: the token you created.
   - **Server Address**: keep `https://app.slatebox.com` for Slatebox Cloud, or enter the address
     of your own Slatebox server.
3. Save. n8n checks the token by reading your account (`GET /api/v1/me`).

The token acts as you: the nodes can open and change only the slates you can. Revoke it in
Slatebox at any time, under Developer access.

## Operations

Pick a slate from the list, or give its ID or its address (`…/canvas/<id>`).

| Resource | Operation | What it does |
| --- | --- | --- |
| Slate | Create From Text | Makes a diagram slate from plain-text steps (up to 1,200 characters and 24 notes; join two steps with `→` or `->`). |
| Slate | Create From Outline | Makes a mind map slate from an indented outline: one idea per line, nested by spaces, tabs or Markdown bullets. The name becomes the central idea. |
| Slate | Get Many | Finds slates by name: yours, your team's, or a project's, newest first (up to 100). |
| Slate | Get Share Link | Returns the slate's address, who can open it and its embed. With **Turn On Link Sharing**, turns on a link anyone holding can open, as reader, commenter or editor (slate owners only). |
| Sticky Note | Create | Adds sticky notes to a slate, one per line (up to 50), in a row. Optional fill color, and a note to start beside. |
| Board | Add Row | Adds a card to a lane of a board on a slate (a team board, a pipeline, a budget …), with an amount on pipeline and budget boards. Name the board when the slate holds more than one. |
| Agent | Ask To Draw | Asks the Slatebox agent to draw or change something on a slate, in plain words. The agent works in the open on the slate; removals wait for a person to approve them. On Slatebox Cloud it counts toward your agent use, as asking in the app does. |
| Presentation | Create | Plans a presentation of a slate, in a style you choose (or one the agent picks), with an optional brief. |

Each operation returns Slatebox's answer, including the slate's `shareId` and `url`, so the next
node can use them. The Slatebox node can also be used as a tool by n8n's AI Agent node.

When Slatebox refuses a change (for example, a lane that is full), the node fails with
Slatebox's own explanation. Turn on **Continue On Fail** to receive it as an `error` field
instead. If a board changes between reading it and adding the row, the node reads it again and
tries once more.

## Trigger

**Slatebox Trigger** starts a workflow when a slate is made: yours, your team's, or one
project's. It checks on n8n's polling schedule (for example every minute) and returns each new
slate once, oldest first. When you test the node, it returns your newest slate as a sample.

## Example workflows

Import these from the [`examples`](examples) folder (**Workflows → Import from File**), then pick
your Slatebox API credential in each Slatebox node:

- [`form-to-sticky-notes.json`](examples/form-to-sticky-notes.json): every answer to an n8n form
  becomes a sticky note on a slate.
- [`outline-to-mind-map.json`](examples/outline-to-mind-map.json): a webhook receives meeting
  notes as an outline, makes a mind map slate, and adds a "Review" row to a team board.
- [`new-slate-to-presentation.json`](examples/new-slate-to-presentation.json): each new slate of
  yours gets a presentation.

## Compatibility

Built and tested with n8n node API version 1 and `@n8n/node-cli` 0.58. Requires a Slatebox server
with the `/api/v1` API (Slatebox Cloud, or a self-hosted Slatebox of the same release). The
trigger lists slates newest made first (`GET /api/v1/slates?sort=created`), which arrives in the
same Slatebox release as the Zapier app; until a server has it, the trigger reports the server's
error. Only slates made after the trigger starts count as new: an old slate that is edited, moved
into the project or shared with you does not start the workflow.

Sign-in is by API token only for now: Slatebox has no sign-in (OAuth) client for n8n yet. The
trigger polls, because Slatebox does not yet offer webhooks for new slates.

## Development

```sh
npm install
npm run build
npm test        # builds, then runs the tests (node:test, no network)
npm run lint    # n8n's community node rules
npm run dev     # n8n with these nodes loaded (needs Docker or Podman)
```

The tests replace n8n's HTTP layer with recorded answers. Inside the Slatebox repository they also
check every request body against the app's API description
(`web/app/server/actions/generated/openapi.json`) and read every outline back with the app's
Mermaid reader.

This package is not an npm workspace of the Slatebox repository (the root `package.json` excludes
it), so its tooling never enters the app's install.

### Dependency alerts

Dependabot reports alerts on this folder's `package-lock.json` (in December 2026: zod, css-what,
glob, minimatch, qs, stream-json and uuid). None of that code ships or runs in n8n:

- They come in through `@n8n/node-cli` (the build and lint tooling) and the `n8n-workflow` peer
  that npm installs here for its types. n8n pins several exactly (zod 3.25.76, qs 6.16.0,
  stream-json 1.9.1), and the latest stable `@n8n/node-cli` (1.5.6) brings the same versions.
- npm `overrides` cannot fix them: n8n's lint rule `no-overrides-field` rejects the field, and
  `npm run release` runs that lint before it publishes.
- The published package is `dist/` only, has no `dependencies`, and loads nothing but its own
  files and `n8n-workflow`, which the user's n8n provides (`test/nodes.test.mjs` checks this).

Move to a newer `@n8n/node-cli` once it pulls patched versions.

## Publishing (maintainers)

n8n verifies only packages published from GitHub Actions with npm provenance. The workflow is
[`.github/workflows/n8n-nodes-slatebox-publish.yml`](../../.github/workflows/n8n-nodes-slatebox-publish.yml)
in the repository root. It publishes when a tag `n8n-nodes-slatebox@X.Y.Z` is pushed, after
checking that the tag matches `package.json` and running lint, build and tests.

One-time setup (owner). npm signs the workflow in with Trusted Publishing (GitHub Actions OIDC):
there is no npm token and no one-time password. npm can only add a trusted publisher to a package
that already exists, so:

1. Publish the first version by hand, from a clean checkout of `main` in this folder:
   `npm ci && npm test && RELEASE_MODE=true npm publish --access public` (npm asks for the
   one-time password). That version has no provenance; n8n verifies the next one.
2. On npmjs.com, open the package, **Settings → Trusted Publisher → GitHub Actions**:
   organization or user `Slatebox`, repository `slatebox`, workflow filename
   `n8n-nodes-slatebox-publish.yml`, environment empty. A new trusted publisher expires unless it
   publishes within 2 days, so add it just before pushing the next release tag.
3. Then, under **Settings → Publishing access**, require two-factor authentication and disallow
   tokens.

Each release:

1. Bump `version` in `package.json` and add a `CHANGELOG.md` entry; ship it to main.
2. Push the tag `n8n-nodes-slatebox@X.Y.Z` on that commit. The workflow publishes it.
3. Check the published package: `npx @n8n/scan-community-package n8n-nodes-slatebox`.
4. Submit it for verification at [creators.n8n.io/nodes](https://creators.n8n.io/nodes). n8n's
   review can take a few weeks. Once verified, it installs from the nodes panel on n8n Cloud too.

## License

[MIT](LICENSE.md)
