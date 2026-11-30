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

With `review-check: true` (and `statuses: write`, plus the `issue_comment` and `pull_request_review` events), a pull request that changes the architecture gets the commit status **Slatebox architecture review**, waiting. It turns green when someone signs off with a comment whose first line is `/architecture reviewed` or `/architecture no-change <why>`. The sign-off counts only from someone with write access who is not the author and not a bot, and only after the diff last changed. A pull request with no architecture change passes on its own.

## The live slate

With `slatebox-token` (an API token with `slates:write`, from Profile › Developer access), the diagram is also drawn on a private slate of the token's owner, through `POST /api/v1/slates/mermaid`. Later pushes read the new diagram onto the same slate (`sync: true` with the last diagram as `base`), so notes people add there stay. For a self-hosted Slatebox, set `slatebox-url`.

## Where the code lives

The extractors and the diff are Slatebox's MIT architecture core, `web/app/imports/api/common/architecture/` (relicensed from `enterprise/` on 2026-11-30): `model.mjs` builds a model of a repository, `diffModels` compares two, and `impact.mjs` turns the difference into the module view (`impactOf`, `impactMermaid`) and the system view (`systemImpact`, `systemMermaid`). The Pull request impact recipe (`enterprise/recipes/github-pr-impact`) uses the same core. The action copies it into its own `src/core` (`scripts/sync-core.sh`, which records the commit).

Tests: `npm run test:architecture` here; `npm test` in the action's repository.
