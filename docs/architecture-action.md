# The architecture GitHub Action

[Slatebox/architecture-action](https://github.com/Slatebox/architecture-action) is a free GitHub Action (MIT). On every pull request it posts one comment with a Mermaid diagram of what the pull request changes in the architecture: services, data stores, queues, ways in (ingresses, load balancers, gateways) and the connections between them, plus modules, dependencies and endpoints. The comment is edited in place on each push. It needs no Slatebox account.

```yaml
on:
  pull_request:
    types: [opened, synchronize, reopened, ready_for_review]
permissions:
  contents: read
  pull-requests: write
jobs:
  diff:
    runs-on: ubuntu-latest
    steps:
      - uses: Slatebox/architecture-action@v1
```

The action's README has every input and output.

## The review check

With `review-check: true` (and `statuses: write`, plus the `issue_comment` and `pull_request_review` events), a pull request that changes the architecture gets the commit status **Slatebox architecture review**, waiting. It turns green when someone signs off with a comment whose first line is `/architecture reviewed` or `/architecture no-change <why>`. The sign-off counts only from someone with write access who is not the author and not a bot, and only after the diagram was posted and the diff last changed. A sign-off made before the diagram was posted (a fork's first run) is listed as not counted, and is made again. A pull request with no architecture change passes on its own. The check keeps its state in the comment, so it does not run with `comment-on: never`.

The result is a dated sign-off on the pull request.

### What this check proves

- It records sign-offs. It does not stop someone with write access who wants to get around it: the status is a plain commit status, named only by its context, and anyone with write access (the pull request's author too) can set the same context, or change the workflow on their own branch.
- To harden it, protect `.github/workflows/` with CODEOWNERS and "Require review from Code Owners", and limit who can write. Running it on `pull_request_target` instead of `pull_request` takes the workflow from the default branch, not the pull request. In a public repository GitHub [blocks that event by default](https://github.blog/changelog/2026-11-02-pull_request_target-blocked-by-default-december-2), and the run fails before it starts, until a policy under **Settings › Actions › Policies** allows it ([GitHub's guide](https://docs.github.com/en/actions/how-tos/administer/control-workflow-execution)). The action's README has [the steps](https://github.com/Slatebox/architecture-action#comment-on-fork-pull-requests-from-the-first-push).
- It is not a signed attestation. Sign-offs from the action are not Slatebox signed-off versions: a person makes one on the live slate in Slatebox (**Mark as reviewed**, [signed-off versions](signed-off-versions.md)), and an API token cannot.

### Comments and forks

On `pull_request`, GitHub gives a run for a pull request from a fork a read-only token and none of the repository's secrets. That run cannot comment (the diagram is in the job summary), set the review status, even when nothing in the architecture changed, or draw the live slate. A writer signs off on a fork pull request with a comment, not with a review: GitHub gives a review there the same read-only token. The first `/architecture` comment posts the diagram.

`issue_comment` runs in the base repository with a write token and its secrets, so the action acts on a comment or review only from someone GitHub names a writer (`OWNER`, `MEMBER` or `COLLABORATOR`). Anyone else's `/architecture` comment does nothing: no comment, no status, no Slatebox call. It finds its own comment only among `github-actions[bot]`'s (or `comment-author`'s) comments.

## The live slate

With `slatebox-token` (an API token with `slates:write`, from Profile › Developer access), the diagram is also drawn on a private slate of the token's owner, through `POST /api/v1/slates/mermaid`. It is not drawn for a pull request from a fork unless `slate-on-forks: true` is set (a fork's names would land on the token owner's account). Later pushes read the new diagram onto the same slate (`sync: true` with the last diagram as `base`), so notes people add there stay. For a self-hosted Slatebox, set `slatebox-url`.

## Where the code lives

The extractors and the diff are Slatebox's MIT architecture core, `web/app/imports/api/common/architecture/` (relicensed from `enterprise/` on 2026-11-30): `model.mjs` builds a model of a repository, `diffModels` compares two, and `impact.mjs` turns the difference into the module view (`impactOf`, `impactMermaid`) and the system view (`systemImpact`, `systemMermaid`). Living architecture: code's pull request comments (`enterprise/recipes/_github-code/pr-impact.mjs`, which Pull request impact also runs for the recipes added before it was folded in on 2026-12-03) use the same core. The action copies it into its own `src/core` (`scripts/sync-core.sh`, which records the commit).

Tests: `npm run test:architecture` here; `npm test` in the action's repository.
