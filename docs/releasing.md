# Versioning and releases

Slatebox ships three artifacts from this repository. Each one has its own version, tags and
changelog, and all three follow [Semantic Versioning 2.0](https://semver.org/spec/v2.0.0.html).

| Artifact | Where it is published | Version lives in | Tag | Changelog |
| --- | --- | --- | --- | --- |
| **Slatebox**: the app (app.slatebox.com) and the self-host image | `ghcr.io/slatebox/slatebox:X.Y.Z` | root `package.json` | `vX.Y.Z` | [CHANGELOG.md](../CHANGELOG.md) |
| **slatebox**: the installer and CLI (`npx slatebox`) | npm [`slatebox`](https://www.npmjs.com/package/slatebox) | `packages/slatebox/package.json` | `slatebox@X.Y.Z` | [packages/slatebox/CHANGELOG.md](../packages/slatebox/CHANGELOG.md) |
| **slatebox-mcp**: the MCP server and its local CLI | npm [`slatebox-mcp`](https://www.npmjs.com/package/slatebox-mcp), the MCP registry (`server.json`) | `packages/slatebox-mcp/package.json` and `server.json` (and `web/app/server/mcp/mcp-release.json`, the hosted server's `serverInfo.version`) | `slatebox-mcp@X.Y.Z` | [packages/slatebox-mcp/CHANGELOG.md](../packages/slatebox-mcp/CHANGELOG.md) |

`packages/create-slatebox` follows `slatebox`: the release script moves its pin and its patch
version with every `slatebox` release. The installer runs one exact `slatebox-mcp`, so every
`slatebox-mcp` release also moves the `slatebox-mcp` pin in `packages/slatebox/package.json` (and
its lock entry). The installer's own version does not move with it: `npx slatebox mcp` serves the
new MCP server only once `slatebox` is released as well, so release the two together
(`--release slatebox-mcp:<bump> --release slatebox:patch`). The ship always runs the MCP server's
release first, whatever order the flags are typed in, so the `slatebox` tag points at a commit that
already pins the new `slatebox-mcp` (tags can't be moved afterwards), and the installer's notes
get a generated line, "Runs slatebox-mcp X.Y.Z". The canvas
engine, SlateboxJS, is versioned in its own repository: npm
[`slateboxjs`](https://www.npmjs.com/package/slateboxjs), tags `vX.Y.Z` in
[Slatebox/slateboxjs](https://github.com/Slatebox/slateboxjs).

## What a version number means

- **App and image.** Major: something people or self-hosters rely on goes away or changes
  incompatibly (a feature removed, a public link parameter or `/api/v1` behavior changed, an upgrade
  that needs manual steps or cannot be rolled back). Minor: new features, and data migrations that
  run on their own. Patch: fixes only. The hosted app always runs the newest build of `main`; the
  version marks what self-hosters get.
- **slatebox (installer).** Major: a command, flag or the install layout changes incompatibly.
  Minor: a new command, option or install target. Patch: fixes, and pinning a newer self-host image
  of the same major.
- **slatebox-mcp.** Major: a tool, prompt or resource removed or renamed, or its arguments changed
  incompatibly. Minor: new tools or options. Patch: fixes and wording.
- Before 1.0.0 a minor bump may include breaking changes (the npm packages are 0.x today).
- Pre-releases use `X.Y.Z-rc.N` (or `-beta.N`) and tag the same way (`v2.1.0-rc.1`).

## Version history

The app has had three version lines:

- **1.0 to 1.3.21**: the hosted app, until July 2026 (the older sections of
  [CHANGELOG.md](../CHANGELOG.md)).
- **0.1.0 to 0.2.2**: self-host image previews, November 2026, built from the same code.
- **2.0.0 onward**: one version for the app and the image. 2.0.0 is above every version anyone had
  seen, and its changes include breaking ones (themes and the `themeId` creation link parameter
  are gone). 2.0.0 was an app release only; **2.1.0** is the first image GitHub built and signed
  from a release tag. Installer 0.3.0 and later pin the newest published image (`npx slatebox
  status` shows which one a server runs).

The earlier versions were tagged afterwards (see [Earlier versions](#earlier-versions)).

## Commits become the changelog

Commits follow [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) (see
[CONTRIBUTING.md](../CONTRIBUTING.md#commit-messages-conventional-commits)).
[git-cliff](https://git-cliff.org), configured by [cliff.toml](../cliff.toml), turns them into
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) sections: `feat` is Added, `fix` is Fixed,
`perf`/`refactor`/`polish` is Changed, removals are Removed, `fix(security)` is Security; `docs`,
`test`, `chore`, `ci`, `build` and `style` are left out, and so is any commit scoped `release`
(the release tooling). Each artifact only sees commits that touch its paths: the npm packages
their `packages/...` folder, the app everything else except the release tooling.

Hand-written notes under `## [Unreleased]` in a changelog are kept: at release time they become the
release's **Highlights**, above the generated list. Use them for what a commit list cannot say well.

Every minor or major app release carries Highlights (owner rule, 2026-11-26). They are the public record:
`scripts/build-changelog.mjs` in the site repository turns them into slatebox.com/changelog and its
`feed.json`, and What's new in the app's Help and support opens that page at the release line. Write a
few plain sentences for people who use Slatebox, not a commit list: what they can do now, in US spelling,
saying "agent" rather than "AI" where it means something that acts. Since 2026-12-13 the rule is enforced:
a minor or major `app` release with an empty `[Unreleased]` (or only a bare "Highlights" heading) is refused
before anything is written, so the ship's release step fails with nothing pushed. Write the notes, commit
them, and ship again. Patch releases, prereleases and the npm packages need none.

The app's version lives in two files that move together: `package.json` and
`web/app/imports/ui/common/release.json` (what What's new reads for its unread dot).

To preview the app's next section: `npm run changelog:preview`.

## Cutting a release

A release is a step of the ship, not a separate process: there is no release pull request and no
release bot.

```sh
# on the build box, through the maintainers' ship script (it tests, builds, deploys and pushes)
ship --test --release slatebox-mcp:minor
ship --both --release app:minor --release slatebox:patch
```

`ship` is the maintainers' release script on the build box; it is not in this repository. Without
it, see [Without the ship script](#without-the-ship-script). `--release
<artifact>:<major|minor|patch|X.Y.Z>` (repeatable) runs, after the stale-tree gate and
before anything is built:

1. `node scripts/release.mjs <artifact> <bump>` on the app checkout, which
   - computes the new version from the artifact's version file,
   - runs git-cliff over the commits since the artifact's previous tag,
   - writes the new changelog section (Highlights from `[Unreleased]`, then the generated groups)
     and the compare links,
   - updates the version files (and `package-lock.json`; `server.json` and the installer's
     `slatebox-mcp` pin for the MCP server; the `create-slatebox` pin for the installer),
   - commits `chore(release): <tag>` and creates the annotated tag, whose message is the notes.
2. The ship builds and checks that commit as usual, so the shipped identity is the release commit.
3. The ship pushes `main` and the new tags together, atomically. If any step before the push fails,
   the ship deletes the tags and drops the release commit, so nothing is left behind and a rerun
   starts clean. The cleanup names the dropped commit and any image tags already pushed for it
   (they point at a commit on no branch; nothing deploys them).

**The image TEST proved goes to PROD.** `ship --test --prepare app:patch` cuts the release commit
before TEST, so TEST builds, tests and runs the release itself. Only the release commit and its tag wait,
in the ship's own checkout: `main` is pushed at the commit below them, so **the fixes themselves are
public from TEST on**, as with every TEST ship. A security release therefore needs the yes for PROD
before its TEST ship starts, and its PROD ship right after TEST; never leave one between the two.
When that TEST ship ends green, `ship --prod --release app:patch` sends the very same image
to PROD and pushes the release commit and the tag together, without a second build. If anything
differs from what TEST proved (a new commit, the engine, a tool, a ship script, the image TEST runs),
the ship says what, and builds and tests everything itself as described above. After a fix on `main`,
run `--test --prepare` again: no version number is skipped.

**Reading a stack from a server's log.** The images carry no source maps of the server, so a log names
lines of the built files (`app/app.js:350504:15`). The maps are in a stage of the same Dockerfile, so after a
build they cost a second, with the old builder too. They belong beside the release (47 MB, 12 MB zipped):

```sh
docker build --target source-maps --tag source-maps:<version> web
id=$(docker create source-maps:<version> none)
docker cp "$id:/source-maps/." <folder> && gzip -r <folder>
docker rm "$id" && docker image rm source-maps:<version>
```

`node scripts/translate-stack.mjs <folder> <log>` puts our own files and lines in place of the built ones.
Another release's maps give wrong lines.

Release commits and tags made by a ship that was killed (so its cleanup never ran) are caught at
the start of the next ship: it refuses while `community/main..main` holds a `chore(release)`
commit or a local release tag is not on GitHub, and prints the command that removes them.

**Retrying after the push.** Once the push has succeeded the release is on `main`: the version
files already carry the new version and the tag is on GitHub. If a later step fails (deploy,
rollout, smoke), fix forward and rerun the ship **without** `--release`. A rerun with the same
`--release` for a tag that is already on GitHub at `HEAD` is treated as done and skipped; any
other repeat is refused, because the version is no longer above the current one.

**Push protection.** GitHub's secret-scanning push protection can reject the push (`GH013`). The
ship prints GitHub's message and stops, with nothing on `main`. Remove the secret and ship again,
or, for a false positive, use the bypass link GitHub prints. Never force-push.

Then `.github/workflows/release.yml` turns each pushed tag into a GitHub Release with the
changelog section as its notes. For an app tag it adds the self-host image's digest when
`ghcr.io/slatebox/slatebox:X.Y.Z` exists. "Latest" on the repository is always the newest stable
app release.

### After the tag: publishing

- **The website's changelog (one command):** in the website's repo, on its live branch:
  `node scripts/build-changelog.mjs --pull`, commit what it wrote, deploy. It reads this repo's
  `CHANGELOG.md` from `main` and changes nothing when nothing is new.
- **Self-host image (automatic):** `.github/workflows/selfhost-image.yml` builds
  `ghcr.io/slatebox/slatebox:X.Y.Z` from the tag, on a native runner per architecture, from the
  engine and relay commits the tag pins in `self-host/sources.json` (written by `release.mjs app
  --engine <sha> --relay <sha>`, which the ship passes from the engine build it consumed). It
  smoke-tests each architecture, pushes by digest, joins one index (exactly linux/amd64 and
  linux/arm64), signs it with cosign (keyless) with SLSA provenance, moves `X.Y`, `X`, `stable` and
  `latest` when it is the newest stable release (`preview` for an `-rc` tag), then publishes the
  signed release manifest and updates the signed update feed. Beside that, once the image is out,
  the job "Image tests" runs all of `test:self-host-image` against it on both architectures; nothing
  waits for it, and a red one is fixed forward (`node self-host/test-image.mjs <image>` runs the same
  by hand). A self-hosted Slatebox on 2.1.0 or
  later sees the release in Admin › Updates within 6 hours and can update itself; an older install
  runs `npx slatebox@latest upgrade` once (after installer 0.3.0 is on npm) to get there. It
  publishes; it gates nothing. A dry run: Actions,
  Self-host image, Run workflow, the tag, `push` off (both architectures build and are
  smoke-tested, nothing is published). To publish by hand (a re-run), choose **Use workflow from:
  the tag** `vX.Y.Z` itself and give the same tag with `push` on: a run from a branch never
  publishes (its cosign identity would be `refs/heads/...`, which the published verify command
  refuses, and the `release` environment would not finish the manifest). Every write of the update
  feed (each release's `feed` job and the daily refresh) runs in the one concurrency group
  `update-feed`, so none loses another's change; the feed never puts an older version on a channel
  than it has. GitHub keeps only one waiting run per group, so if two releases are tagged minutes
  apart, check that the earlier one's `feed` job ran and re-run it if it was cancelled. `self-host/build-images.sh` and
  `self-host/release-images.py` stay as the manual fallback.
- **npm packages (automatic):** `.github/workflows/npm-publish-slatebox-mcp.yml` and
  `.github/workflows/npm-publish-slatebox.yml` publish from the tag, with
  npm Trusted Publishing (GitHub Actions OIDC: no npm token, no one-time password) and provenance.
  It checks that the tag matches the package's `package.json` and is on `main`, runs the package's
  tests, and publishes: `slatebox-mcp@X.Y.Z` publishes `slatebox-mcp`; `slatebox@X.Y.Z` waits until
  the `slatebox-mcp` version it pins is on npm, publishes `slatebox` (its `prepublishOnly` image-pin
  checks run first), then `create-slatebox` at the version that commit carries. A version already
  on npm is skipped, so a re-run is safe. A pre-release goes to the `next` dist-tag. The
  `slatebox-mcp` tests load the app's server code, which imports the engine, so the workflow checks
  out [Slatebox/slateboxjs](https://github.com/Slatebox/slateboxjs) `main` (its `dist/` is
  committed) and links it as `node_modules/slateboxjs`; the published package never imports the
  engine. A failed run opens an issue titled `npm publish failed: <package>` (closed by the next
  good run). To publish a tag whose run failed, fix forward on `main`, then run the workflow from
  `main` with the tag: `gh workflow run npm-publish-slatebox-mcp.yml --ref main -f
  tag=slatebox-mcp@X.Y.Z` (or `npm-publish-slatebox.yml -f tag=slatebox@X.Y.Z`). GitHub starts
  no workflow for a push of more than three tags at once, so a ship releases at most three
  artifacts. `n8n-nodes-slatebox@X.Y.Z` tags publish through
  `.github/workflows/n8n-nodes-slatebox-publish.yml` (see that package's README).
- **MCP Registry (automatic once its key is set):** after a green `slatebox-mcp@X.Y.Z` npm publish,
  `.github/workflows/mcp-registry-publish.yml` publishes `packages/slatebox-mcp/server.json` to the
  official MCP Registry as `com.slatebox/slatebox`, then checks that the registry lists that version
  as the latest. It signs in with DNS auth for `slatebox.com`, using the Ed25519 private key (hex) in
  the repository secret `MCP_REGISTRY_KEY`, which the owner adds. Until then it publishes nothing
  and ends green with a notice. To publish a release again: `gh workflow run
  mcp-registry-publish.yml --ref main -f tag=slatebox-mcp@X.Y.Z`.

### Self-host updates

Self-hosted servers update from GitHub, never from anywhere else:

| File | Where | Signed with |
| --- | --- | --- |
| the image `ghcr.io/slatebox/slatebox@sha256:…` | GHCR | cosign keyless (identity `https://github.com/Slatebox/slatebox/.github/workflows/selfhost-image.yml@refs/tags/vX.Y.Z`, issuer `https://token.actions.githubusercontent.com`) + provenance |
| `release-manifest.json` (+ `.sig`): version, index and per-platform digests, notes, `minUpgradeFrom`, `downgradeSafeTo`, migrations | assets of the release `vX.Y.Z` | the project release key (Ed25519, `sbrel1`) |
| `channels.json` (+ `.sig`): stable and preview versions, withdrawn versions, a sequence and an expiry | assets of the rolling release `update-feed` | the project release key |

The app (Admin › Updates) checks the feed every 6 hours and records what the admin wants. The host
updater (`updater.sh`, set up by the installer, every five minutes) asks the container over `docker
exec`, then fetches and verifies the feed and the manifest itself, refuses anything they do not
name, pulls by digest and runs the installer's upgrade (backup, health check, rollback). After an
update or a rollback, the version now running (2.1.2 on) writes `updater.sh` again from the options
the installer kept in `updates/host-script.json`, so a fix to the host side reaches servers the same
way. A host updater set up before that file existed (installer 0.3.0) has neither, until
`npx slatebox updates enable` is run there once. Auto-apply
waits `holdBackDays` (2) after a release and then for the maintenance window; **Update now** (or
`slatebox updates apply`) skips both, never a withdrawal or a major release's approval.
`update-feed-refresh.yml` re-signs the feed every day so it never expires; run it by hand with
`yank: X.Y.Z=why` to withdraw a release (servers on it are told to update; nobody else installs it).

#### One-time setup (owner)

1. **Tag ruleset:** in the repository's Settings, Rules, a tag ruleset for `v*` that only the
   owner and the build box's deploy key may create, update or delete. Whoever can create a `v*`
   tag can ship to every self-hosted server.
2. **Release key:** `node scripts/release-manifest.mjs keygen --id slatebox-rel-2026-11 --out
   ~/slatebox-release-keys` (keep that folder off every repository). Add the printed public half
   to `RELEASE_KEYS` in `packages/slatebox/src/updater/verify.mjs` and its copy
   `web/app/server/updates/verify.mjs` in a commit before the first release. Make a second key the
   same way and keep it offline: it is added to `RELEASE_KEYS` only to rotate or to recover.
3. **Environment `release`:** Settings, Environments, New environment `release`, deployment
   branches and tags: selected, the tag rule `v*` **and** the branch `main`. Secret
   `SLATEBOX_RELEASE_KEY` = the private key file's contents; variable `SLATEBOX_RELEASE_KEY_ID` =
   `slatebox-rel-2026-11`. The branch is needed by `update-feed-refresh.yml`: its daily schedule
   always runs on `main`, and with tags only every refresh is refused, so the feed expires 30 days
   after the last release and every self-hosted server stops applying updates ("feed-expired").
   The choice: one environment for both rather than a second one holding the same key, because
   whoever can push a workflow to `main` could use either (the shipping policy pushes to `main`
   without review), so a second environment would add a copy of the key and no protection. The
   key reaches only the steps that sign (never checkout, setup-node or `gh`).
4. **GHCR:** the package `ghcr.io/slatebox/slatebox` was first pushed from a laptop. In its package
   settings, Manage Actions access, add `Slatebox/slatebox` with the Write role, so the workflow's
   `GITHUB_TOKEN` can push.
5. **The feed release, once:** `gh release create update-feed --title "Self-host update feed"
   --notes "Signed channel feed for self-hosted updates. Do not delete." --latest=false
   --prerelease` (from the default branch).
6. **Ship script:** pass `--engine <sha> --relay <sha>` to `release.mjs app` with `--release app:…`.
7. **npm Trusted Publishing:** on npmjs.com, the package's Settings, Trusted Publisher, GitHub
   Actions, organization or user `Slatebox`, repository `slatebox`, environment empty, workflow
   filename `npm-publish-slatebox-mcp.yml` for `slatebox-mcp` and `npm-publish-slatebox.yml` for
   both `slatebox` and `create-slatebox`.
   npm does not check the entry when it is saved, and one that has not published within 2 days
   expires (delete it and add it again), so add it shortly before the next release. Then, under
   Publishing access, require two-factor authentication and disallow tokens. A tag ruleset for
   `slatebox@*`, `slatebox-mcp@*` and `n8n-nodes-slatebox@*` (like the one for `v*`) keeps
   publishing to whoever may cut a release.

### Without the ship script

To try the script, or to cut a release on a branch:

```sh
node scripts/release.mjs slatebox patch --dry-run   # shows the version, files and section
node scripts/release.mjs slatebox patch             # commits and tags locally; pushes nothing
node scripts/release.mjs notes slatebox@0.2.4       # prints a release's notes
node scripts/release.mjs current app                # prints a version
```

The script refuses a dirty tree, a branch other than `main` (unless `--any-branch`), an existing
tag, and a version that is not above the current one. When an artifact has no earlier tag, pass
`--since <ref>`.

## Earlier versions

The versions published before this scheme were tagged afterwards, at the commits they were built
from: the npm packages by matching each published tarball's files to a commit, and the image
previews by the commit recorded in each image's `org.opencontainers.image.revision` label.
`slatebox-mcp` 0.3.4 (published from an uncommitted version change) and 0.1.0 (published from
history that predates this repository) have no tag; their changelog entries say so.

## Pages that are still open

A page open when a release goes out may keep running the previous release's code for hours: it loads the new one by
itself only when nobody has touched it for two minutes, it is out of view or was never touched, nothing would be lost by
it (`web/app/imports/api/common/release-reload.mjs` says what it waits for) and the server has just answered. In every
other case its notice stays, and the person chooses.
Its requests for code are refused by a server of another release, but its method calls are answered. So a release that
changes what a method takes or returns must still accept the call the previous release's page makes, and answer in a
shape that page can read. Remove the old shape one release later at the earliest.

A new screen that keeps something only in the page (a preview, a filled-in step, a secret shown once, an upload) says
so with `useReleaseHold` (`web/app/imports/api/client/release-hold.mjs`). What takes or sends a file is found by
`scripts/release-hold-parts.test.mjs`, which fails until it holds the page.

`node --import ./scripts/enterprise-resolve.mjs scripts/previous-page.mjs --from <live sha>` names every call the live release's page has
that this server no longer defines or takes less of (a few seconds; `npm run test:meteor-methods` runs it too). It reads
names, the actions' input schemas and the `check()` calls of plain methods. It cannot see a changed answer, nor a rule
further inside the code: those stay with whoever writes the change.

A change that is fine for such a page is written into `scripts/previous-page-accepted.json`, with why. Nobody has to take it
out again: the app release that carries the change stamps the entry with its version, from then on it excuses only pages
older than that release, and the next app release removes it.

Before a ship, always pass the sha that is live where the ship goes. More releases ship than are tagged, and without
`--from` it compares with the newest `v*` tag, so it would miss a call that only an untagged release had. It exits 0 when
nothing is lost, 1 when something is, and 2 when it could not compare (the sha is not in this clone, or none was given).
