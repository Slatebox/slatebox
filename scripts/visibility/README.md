# Visibility scoreboard (AEO + SEO)

A daily, append-only tally of how visible Slatebox is in answer engines and
search, plus the owned signals that show whether it turns into visits and
sign-ups. Code lives here; data lives outside the repo.

## What it measures

| Signal | Source | Where it runs |
|---|---|---|
| Answer engines: named? rank among products? slatebox.com cited? claims right? | Gemini (Google Search grounding), OpenAI Responses + `web_search`, Anthropic Messages + `web_search` | roscoe |
| Search rank (best slatebox.com position in top 50) | Brave Search API, only when `BRAVE_SEARCH_API_KEY` exists; otherwise `n/a` | roscoe |
| Crawler hits per bot per host, and hits on /llms.txt, /mcp, robots, sitemaps | Cloudflare zone analytics (`CF_SLATEBOX_TOKEN`) | roscoe |
| Site visits by referrer (AI assistants, search) | Cloudflare Web Analytics (wrangler login, or `CF_ANALYTICS_TOKEN`) | Mac |
| App visits, sign-ups and guests by first-touch source | prod `growthEvents` + `users.firstTouch`, read-only mongosh | Mac (only it has the `roscoe-k8s` context) |

`panel.v1.json` is the fixed query panel: 40 queries in four groups (brand,
category, education, agent). Never edit a published version; copy to
`panel.v2.json`, bump `panelVersion`, add a `changes` line. Rates are only
compared within one panel version.

Grading (`grade.mjs`) is deterministic, no model in the loop: products are
recognised from `lexicon.json`, rank is the order of first appearance, and
correctness is judged only on sentences that name Slatebox (closed-source,
paid-only, stale $6/$8 pricing or retired Solo-Pro/Team-Pro claims make an
answer wrong). On brand queries every sentence that names no other product is
judged, since the whole answer is about Slatebox. "Cited" means the answer
itself links a Slatebox page; Anthropic's raw search results only set
`retrievedSlatebox`.

The panel is guarded twice: a test pins `panel.v1.json`'s sha256, and the data
folder's `panels.jsonl` records each version's hash on first run; a run whose
panel bytes differ for the same version stops before any call or score.

## Cost

Each engine answers one third of the panel a day (`sliceFor`), so the whole
panel is covered every 3 days, and a day's score uses each query's latest
answer in a 3-day window. About 40 calls a day, roughly $0.02 each by the
conservative price table in `engines.mjs`. `--max-usd` (default 1) is a hard
cap on the estimated spend per UTC date; the run stops before a call that
would cross it.

## Run

```bash
# full daily run (what the schedule does), data in ~/slatebox-visibility
node scripts/visibility/run.mjs --data ~/slatebox-visibility
# only some steps, a dry run, or a one-off full panel pass with its own cap
node scripts/visibility/run.mjs --steps aeo --dry
node scripts/visibility/run.mjs --steps aeo,score,report --full --max-usd 3
# tests
node --test scripts/visibility/visibility.test.mjs
```

Keys come from `<data>/.env` (chmod 600, never in git) or `VIS_ENV_FILE`.
Only these names are read: `GEMINI_API_KEY`, `OPENAI_API_KEY`,
`ANTHROPIC_API_KEY`, `CF_SLATEBOX_TOKEN`, `CF_SLATEBOX_ACCOUNT_ID`, and the
optional `BRAVE_SEARCH_API_KEY`, `CF_ANALYTICS_TOKEN`. Models can be changed
with `VIS_GEMINI_MODEL`, `VIS_OPENAI_MODEL`, `VIS_ANTHROPIC_MODEL`, in `<data>/.env`
or the environment (read per call). Gemini defaults to `gemini-3.6-flash` with
Google Search grounding; it decides per question whether to search, so some
answers carry no citations. Each row records its `model`.

## Files (in the data folder)

- `aeo-queries.jsonl`: one row per engine x query x date (grade, cost, model)
- `raw/<date>/<engine>.jsonl`: the full answer text and citations
- `daily.jsonl`: `{date, panelVersion, engine, group, mentionRate, avgRank, citationRate, correctRate, serpTop10, serpTop50, aiReferrals, signups, ...}`
- `serp.jsonl`, `crawlers.jsonl`, `crawler-paths.jsonl`, `owned.jsonl`, `rum.jsonl`, `runs.jsonl`
- `report.html`: regenerated every run

Rows are never rewritten. A corrected row is appended with a later `at`, and
readers keep the latest per key, so re-running a date is safe.

## Schedule

- roscoe: `install-roscoe.sh` loads `com.slatebox.visibility.daily` (launchd).
  It fires 04:00, 05:00 and 09:00 Central; `daily.sh` runs once per UTC date at
  or after 06:00 AST, under a lock, exporting this folder from `community/main`
  (or the branch until it lands) with `git archive`.
- Mac: `install-mac.sh` loads `com.slatebox.visibility.macsync` at 06:45 AST.
  It collects the Mac-only signals, pushes them to roscoe's `inbox/`, re-scores
  there, and copies data + report to `~/Projects/node/slatebox/visibility-data/`
  (git-ignored by its own `.gitignore`).
