// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The shapes recipes.* actions take and answer (the registry checks inputs; outputs are documented
// for the OpenAPI document, exec and MCP).
import { shareIdInput } from '/server/actions/slate-schemas.mjs'

const obj = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false })
const open = (properties) => ({ type: 'object', properties })
export const idText = (description) => ({ type: 'string', minLength: 1, maxLength: 80, pattern: '^[A-Za-z0-9_:.-]+$', description })
export const instanceIdInput = idText('The recipe in a project (recipes.list instanceId).')
export const projectIdInput = idText('The project (a drive or a folder).')
export const runIdInput = idText('A run (recipes.runs runId).')
export const hookIdInput = idText('A webhook (recipes.hooks.list hookId).')
export const grantIdInput = idText('A standing permission (recipes.get permissions[].grantId).')
export const cardIdInput = idText('A change outside Slatebox waiting for approval (recipes.get waiting[].cardId).')
export { shareIdInput }

export const triggerInput = {
  type: 'object',
  additionalProperties: false,
  required: ['kind'],
  properties: {
    kind: { type: 'string', enum: ['vendor', 'schedule', 'manual', 'inbound'] },
    cron: { type: 'string', maxLength: 100, description: 'schedule: five fields, minute hour day month weekday, at most every 15 minutes ("0 18 * * 1-5").' },
    tz: { type: 'string', maxLength: 64, description: 'schedule: an IANA time zone (America/New_York). UTC by default.' },
    event: { type: 'string', maxLength: 60, description: 'vendor: the event, one the recipe takes (github.push).' },
    debounceMs: { type: 'integer', minimum: 0, maximum: 21600000, description: 'vendor: wait this long after the last event, so a burst is one run.' },
  },
}

// A Sync to GitHub pull request (web/app/imports/api/common/pr-ready-words.mjs shownPullRequest)
export const pullRequestOutput = open({
  number: { type: 'integer' }, repo: { type: 'string' }, url: { type: 'string' }, state: { type: 'string', enum: ['open', 'merged', 'closed'] },
  openedAt: { type: ['string', 'null'] }, mergedAt: { type: ['string', 'null'] }, base: { type: ['string', 'null'] },
})
export const recipeOutput = open({
  instanceId: { type: 'string' }, recipeId: { type: 'string' }, projectId: { type: 'string' }, name: { type: 'string' },
  displayName: { type: 'string', description: 'The name lists show. Sync to GitHub under the recipe it belongs to: "GitHub architect · Sync to GitHub: acme/api"; else the name.' },
  parentInstanceId: { type: 'string', description: 'Sync to GitHub only: the recipe it belongs to (it syncs that recipe\'s slates).' }, parentAgentName: { type: ['string', 'null'] },
  agentName: { type: 'string' }, runsFor: { type: 'string', description: '"GitHub architect · runs for Ana"' },
  state: { type: 'string', enum: ['draft', 'active', 'paused', 'needs_sign_in', 'blocked_access', 'blocked_limit', 'failed'] }, stateText: { type: 'string' },
  pausedReason: { type: ['string', 'null'] }, applyMode: { type: 'string', enum: ['suggest', 'auto'] }, firstRunKept: { type: 'boolean' }, canAuto: { type: 'boolean' },
  config: { type: 'object' }, triggers: { type: 'array', items: { type: 'object' } }, nextRunAt: { type: ['string', 'null'] },
  lastRun: { type: ['object', 'null'] }, slates: { type: 'array', items: open({ role: { type: 'string' }, slateId: { type: 'string' } }) },
  colorIndex: { type: 'integer' }, mine: { type: 'boolean' }, created: { type: 'string' },
  spec: { type: 'object', description: 'A recipe built from words: its own copy of the spec (slatebox.recipe/1).' },
  specHash: { type: 'string' }, configSchema: { type: 'object', description: 'A recipe built from words: the settings its slots make (each person picks their own).' }, card: { type: 'array', items: { type: 'object' }, description: 'Its card: When, Reads, Keeps and Posts, from the spec.' },
  libraryItemId: { type: 'string', description: 'The library item it was added from.' }, libraryVersion: { type: ['integer', 'null'] },
  repoSync: { type: ['object', 'null'], description: 'Sync to GitHub (recipes.repoSyncStatus answers the same).' },
  pullRequest: { ...pullRequestOutput, type: ['object', 'null'], description: 'Its Sync to GitHub pull request: state open means it waits for a person to review and merge it on GitHub (url).' },
})

// A recipe built from words (slatebox.recipe/1, web/app/imports/api/common/recipe-spec.mjs): a plain
// object, checked on the server (validateSpec). Make one with recipes.draft.
export const specInput = { type: 'object', maxProperties: 14, description: 'A recipe\'s spec, as recipes.draft answered it (schema slatebox.recipe/1). Checked on the server; it never holds a channel, team or file id: those are config, picked by the person.' }
export const draftOutput = open({
  repoSync: { type: ['object', 'null'], description: 'Sync to GitHub when the words ask for a repository: on, repo (when named), folder and mode. Pass it to recipes.create or the wizard.' },
  spec: { type: ['object', 'null'] }, lines: { type: 'array', items: open({ key: { type: 'string' }, label: { type: 'string' }, text: { type: 'string' }, slots: { type: 'array', items: { type: 'string' } } }) },
  slots: { type: 'array', items: open({ slot: { type: 'string' }, picker: { type: 'string' }, label: { type: 'string' }, optional: { type: 'boolean' }, picked: { type: 'array', items: { type: 'string' } } }) },
  missing: { type: 'array', items: open({ integration: { type: 'string' }, connectUrl: { type: 'string' } }) },
  problems: { type: 'array', items: { type: 'string' } }, configSchema: { type: 'object', description: 'The settings its slots make, for a form that picks them.' }, config: { type: 'object', description: 'The picks it could fill in (one match each): pass them as config to recipes.preview or recipes.create.' },
  changes: { type: 'array', items: open({ key: { type: 'string' }, before: { type: ['string', 'null'] }, after: { type: 'string' } }) },
})
export const setupOutput = {
  slots: { type: 'array', items: open({ slot: { type: 'string' }, label: { type: 'string' }, picker: { type: ['string', 'null'] } }), description: 'What it still needs picked before it turns on.' },
  missing: { type: 'array', items: open({ integration: { type: 'string' }, connectUrl: { type: 'string' } }), description: 'Integrations to connect first, with where Connect goes.' },
}

export const runOutput = open({
  runId: { type: 'string' }, trigger: { type: 'object' }, state: { type: 'string', enum: ['queued', 'running', 'done', 'partial', 'failed', 'skipped', 'cancelled'] },
  created: { type: 'string' }, startedAt: { type: ['string', 'null'] }, finishedAt: { type: ['string', 'null'] }, durationMs: { type: ['integer', 'null'] }, attempts: { type: 'integer' },
  stats: { type: ['object', 'null'] }, changes: { type: 'array', items: { type: 'object' } }, writes: { type: 'array', items: { type: 'object' } },
  log: { type: 'array', items: open({ at: { type: 'string' }, level: { type: 'string' }, code: { type: 'string' }, msg: { type: 'string' } }) },
  error: { type: ['object', 'null'] }, skippedReason: { type: ['string', 'null'] },
})

export const hookOutput = open({
  hookId: { type: 'string' }, direction: { type: 'string', enum: ['outbound', 'inbound', 'intercept'] }, host: { type: ['string', 'null'] }, url: { type: ['string', 'null'] },
  events: { type: ['array', 'null'], items: { type: 'string' } }, point: { type: ['string', 'null'] }, failMode: { type: 'string' }, state: { type: 'string', enum: ['active', 'disabled'] },
  failures: { type: 'integer' }, disabledReason: { type: 'string', enum: ['failures', 'gone'], description: 'Why a turned-off hook is off: it failed 8 times in a row, or its receiver answered 410 Gone (it no longer wants the events).' }, scope: { type: 'object' }, secrets: { type: 'array', items: { type: 'object' }, description: 'When each secret was made and when an old one stops signing; never the secret.' },
  lastDelivery: { type: ['object', 'null'] }, created: { type: 'string' },
})

// Sync to GitHub (enterprise/common/recipes/repo-sync.mjs: REPO_SYNC_SCHEMA is the input form)
export { REPO_SYNC_SCHEMA as repoSyncInput } from '../../common/recipes/repo-sync.mjs'
const problemOutput = open({ code: { type: 'string' }, words: { type: 'string' }, fix: { type: 'string' }, url: { type: 'string' } })
const peerOutput = open({ instanceId: { type: 'string' }, name: { type: 'string' } })
export const repoSyncViewOutput = open({
  on: { type: 'boolean' }, repo: { type: ['string', 'null'] }, folder: { type: ['string', 'null'] }, mode: { type: 'string', enum: ['pull_request', 'branch', 'default_branch'] },
  branch: { type: ['string', 'null'] }, include: { type: 'object' }, diagramFormat: { type: 'string' }, pages: { type: 'boolean' }, reviewers: { type: 'array', items: { type: 'string' } },
  keeperId: { type: ['string', 'null'] }, state: { type: 'string', enum: ['off', 'waiting', 'syncing', 'ok', 'held', 'failing', 'paused'] },
  last: { type: ['object', 'null'], properties: { at: { type: 'string' }, pr: { type: ['object', 'null'] }, commit: { type: ['object', 'null'] }, written: { type: 'integer' }, held: { type: 'array', items: open({ path: { type: 'string' }, why: { type: 'string' } }) }, waiting: { type: 'array', items: { type: 'string' } }, warnings: { type: 'array', items: { type: 'string' } }, error: { type: ['object', 'null'] } } },
  sharesWith: { type: 'array', items: peerOutput }, grants: { type: 'array', items: open({ grantId: { type: 'string' }, kind: { type: 'string' }, describe: { type: 'string' } }) },
  line: { type: 'string', description: 'In words: "acme/api docs/roadmap/, through a pull request you merge".' },
  pullRequest: { ...pullRequestOutput, type: ['object', 'null'], description: 'Its pull request now: state open means it waits for a person to review and merge it on GitHub (url); merged, with mergedAt, once it is in.' },
})
export const repoCheckOutput = open({
  repo: { type: 'string' }, installed: { type: 'boolean' }, canRead: { type: 'boolean' }, canWrite: { type: 'boolean' }, private: { type: 'boolean' }, defaultBranch: { type: ['string', 'null'] },
  branchExists: { type: 'boolean' }, branchProtected: { type: 'boolean' }, folderTaken: { type: ['object', 'null'], properties: { instanceId: { type: 'string' }, name: { type: 'string' } } },
  sharesWith: { type: 'array', items: peerOutput }, publicWarning: { type: ['object', 'null'], properties: { privateSlates: { type: 'integer' } } }, fix: { ...problemOutput, type: ['object', 'null'] },
})

export const empty = obj({})
export { obj, open }
