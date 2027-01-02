// The recipes UI (design E): the project's Recipes tab, the install wizard (pick, connect, choose,
// preview, turn on: enterprise/client/recipes/install), the run history, webhooks (secret shown once, test, delivery log), standing permissions
// (off by default, exact scope), the switches, and the "Kept up to date" panel on a slate. The words
// and rules are pure (enterprise/client/recipes/recipesModel.mjs); the wiring is checked in source.
// Living architecture ready (2026-11-30): a fresh draft's switches show their defaults, the schedule
// is the recipe's own, a server without a GitHub App sends an admin to set it up and tells everyone
// else to ask, and "Apply future updates automatically?" is asked once after a Keep.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, readdirSync } from 'node:fs'
import {
  COMMON_EVENTS, CRON_PRESETS, RECIPES_OFF_COPY, ago, canPause, canResume, configFields, cronWords, defaultConfig,
  deliveryRow, formatDuration, formatTokens, groupCatalog, hookEvents, hookUrlProblem, inboundCurlSample,
  interceptPoints, lastRunLine, maintainedPill, maintainedRows, nextRunLine, outputsLine, recipeDoesLine, recipeWhenWords, resumedWords, selectionNotice, stoppedWords,
  permissionRows, previewSummary, recipeErrorWords, recipesAvailability, runRow, runsFor, stateChip, STOP_VS_LOCK, EDITING_STOPS, PANEL_HINT, triggerWords,
  until, validateConfig, validateCron, writePermissionText,
} from '../enterprise/client/recipes/recipesModel.mjs'
import * as living from '../enterprise/client/recipes/recipesModel.mjs'
import { createMaintainedStore, eachNote } from '../enterprise/client/recipes/maintainedStore.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const ent = (path) => read('enterprise/client/' + path)
const NOW = Date.parse('2026-11-27T12:00:00Z')

const architecture = {
  id: 'github-architecture', version: 1, label: 'Living architecture', agentName: 'GitHub architect', integration: 'github', connected: true,
  triggers: [
    { kind: 'vendor', event: 'github.push', debounceMs: 120000, default: true },
    { kind: 'schedule', cron: '0 3 * * *', default: true },
    { kind: 'manual' }, { kind: 'inbound' },
  ],
  configSchema: {
    type: 'object', additionalProperties: false, required: ['repos'],
    properties: {
      repos: { type: 'array', title: 'Repos', items: { type: 'string' }, minItems: 1, maxItems: 10, 'x-slatebox-picker': 'repos' },
      depth: { type: 'integer', minimum: 1, maximum: 4, default: 2 },
      includeTests: { type: 'boolean', title: 'Include test folders' },
      layout: { type: 'string', enum: ['layered', 'tree'], default: 'layered' },
      paths: { type: 'array', items: { type: 'string' }, 'x-slatebox-picker': 'paths' },
    },
  },
  outputs: [
    { role: 'service-map', name: 'Service map', kind: 'diagram' },
    { role: 'modules', name: 'Modules — {repo}', kind: 'diagram', per: 'repo' },
    { role: 'changes', name: 'What changed', kind: 'board', component: 'team-board' },
    { role: 'status', name: 'Status', kind: 'diagram' },
  ],
  writes: [{ kind: 'github.check_run' }, { kind: 'github.pull_request' }, { kind: 'google.write_sheet', offered: false }],
  events: ['architecture.updated', 'architecture.new_dependency'],
  intercepts: ['graph.ready', 'output.ready'],
  cost: { class: 'medium' },
}

test('state chips, and which states Pause and Resume apply to', () => {
  assert.equal(stateChip('active').label, 'On')
  assert.equal(stateChip('blocked_access').label, 'Lost access')
  assert.match(stateChip('failed').help, /3 times/)
  assert.equal(stateChip('weird').label, 'Unknown')
  assert.equal(canPause('active'), true)
  assert.equal(canPause('paused'), false)
  assert.deepEqual(['paused', 'failed', 'blocked_limit', 'needs_sign_in', 'blocked_access', 'draft'].map(canResume), [true, true, true, false, false, false])
})

test('"GitHub architect · runs for Ana": the agent and whose sign-ins it uses, by first name', () => {
  assert.equal(runsFor('GitHub architect', 'Ana Souza'), 'GitHub architect · runs for Ana')
  assert.equal(runsFor('GitHub architect', ''), 'GitHub architect')
})

test('times read plainly, both ways', () => {
  assert.equal(ago(NOW - 10e3, NOW), 'just now')
  assert.equal(ago(NOW - 2 * 60e3, NOW), '2 min ago')
  assert.equal(ago(NOW - 3 * 3600e3, NOW), '3 h ago')
  assert.equal(ago(NOW - 30 * 3600e3, NOW), 'yesterday')
  assert.equal(ago(NOW - 5 * 86400e3, NOW), '5 days ago')
  assert.equal(ago('nonsense', NOW), '')
  assert.equal(until(NOW + 5 * 60e3, NOW), 'in 5 min')
  assert.equal(until(NOW + 30e3, NOW), 'any moment')
  assert.equal(until(NOW + 30 * 3600e3, NOW), 'tomorrow')
})

test('an instance card’s last and next run lines', () => {
  assert.equal(lastRunLine(null, NOW), 'No runs yet')
  assert.equal(lastRunLine({ at: NOW - 2 * 60e3, outcome: 'done', ops: 3 }, NOW), '2 min ago · 3 notes changed')
  assert.equal(lastRunLine({ at: NOW - 2 * 60e3, outcome: 'done', ops: 1 }, NOW), '2 min ago · 1 note changed')
  assert.equal(lastRunLine({ at: NOW - 2 * 60e3, outcome: 'done', ops: 0 }, NOW), '2 min ago · nothing changed')
  assert.equal(lastRunLine({ at: NOW - 60 * 60e3, outcome: 'failed' }, NOW), '1 h ago · failed (Runs says why)')
  assert.equal(lastRunLine({ at: NOW - 2 * 60e3, outcome: 'partial', ops: 2 }, NOW), '2 min ago · 2 notes changed · done in part')
  // A recipe the runtime paused says why, and how to fix it.
  assert.equal(nextRunLine({ state: 'paused', pausedReason: 'failures' }, NOW), 'It failed 3 times in a row and paused itself. Runs says why; Resume tries again.')
  assert.equal(nextRunLine({ state: 'paused', pausedReason: null }, NOW), 'Paused. Nothing runs until it is resumed.')
  assert.equal(nextRunLine({ state: 'active', nextDueAt: NOW + 5 * 60e3 }, NOW), 'Next run in 5 min')
  assert.equal(nextRunLine({ state: 'active', triggers: [{ kind: 'vendor', event: 'github.push' }] }, NOW), 'Runs on every push')
  assert.equal(nextRunLine({ state: 'active', triggers: [{ kind: 'manual' }] }, NOW), 'Runs when someone clicks Run now')
  assert.equal(nextRunLine({ state: 'active', triggers: [{ kind: 'inbound' }] }, NOW), 'Runs when a webhook calls it')
  assert.equal(nextRunLine({ state: 'paused' }, NOW), stateChip('paused').help)
})

test('schedules: presets read as words; custom ones are five valid parts, at most every 15 minutes', () => {
  assert.equal(cronWords('0 18 * * 1-5'), 'Every weekday at 18:00')
  assert.equal(cronWords('30 7 * * 1'), 'Every Monday at 07:30')
  assert.equal(cronWords('5 4 * * *'), 'On the schedule 5 4 * * *')
  for (const p of CRON_PRESETS) assert.equal(validateCron(p.cron).ok, true, p.id)
  assert.equal(validateCron('0 3 * *').ok, false)
  assert.equal(validateCron('61 3 * * *').ok, false)
  assert.equal(validateCron('0 25 * * *').ok, false)
  assert.equal(validateCron('0 3 * * 8').ok, false)
  assert.equal(validateCron('* * * * *').ok, false)
  assert.equal(validateCron('*/5 * * * *').ok, false)
  assert.equal(validateCron('*/5 9 * * *').ok, false, 'every 5 minutes inside one hour is still too often')
  assert.equal(validateCron('0,10 * * * *').ok, false)
  assert.equal(validateCron('0,15,30,45 * * * *').ok, true)
  assert.equal(validateCron('*/20 8-18 * * 1-5').ok, true)
  assert.match(validateCron('*/5 * * * *').error, /every 15 minutes/)
})

test('triggers read as words', () => {
  assert.equal(triggerWords({ kind: 'vendor', event: 'github.push' }), 'On every push')
  assert.equal(triggerWords({ kind: 'schedule', cron: '0 3 * * *' }), 'Every day at 03:00')
  assert.equal(triggerWords({ kind: 'manual' }), 'When someone clicks Run now')
  assert.equal(triggerWords({ kind: 'inbound' }), 'When a webhook calls it')
})

test('the catalog groups by integration, GitHub first and webhook recipes last', () => {
  const groups = groupCatalog([
    { id: 'webhook-render', label: 'Draw from a webhook', integration: null },
    { id: 'slack-digest', label: 'Weekly digest', integration: 'slack' },
    architecture,
    { id: 'github-pr-impact', label: 'Pull request impact', integration: 'github' },
  ])
  assert.deepEqual(groups.map((g) => g.label), ['GitHub', 'Slack', 'Webhooks and schedules'])
  assert.deepEqual(groups[0].recipes.map((r) => r.id), ['github-architecture', 'github-pr-impact'])
  assert.deepEqual(groupCatalog(null), [])
})

test('what a recipe makes, in plain words (the status slate is not listed)', () => {
  assert.equal(outputsLine(architecture), 'Makes: Service map, Modules for each repo, What changed (board)')
})


test('a recipe that needs sign-in: Sign in again until its integration is connected, then Resume (what its pause email says)', () => {
  const card = ent('recipes/ProjectRecipes.jsx')
  assert.match(card, /instance\.state === 'needs_sign_in' && mine && \(manifest\?\.connected\s*\? <Button size="small" disabled=\{busy\} data-recipe-resume-signed-in=\{instance\._id\} onClick=\{\(\) => act\(\(\) => recipesApi\.resume\(/)
  assert.match(card, /: <Button size="small" component=\{Link\} to="\/integrations">Sign in again<\/Button>\)\}/)
})

test('every recipe that needs an integration gets a one-click Connect in the same tab (Slack, Linear, Microsoft and GitHub), Google its own window', () => {
  // Every integration a recipe on this server reads has a Connect path (none falls through to "not set up").
  const manifests = readdirSync(new URL('../enterprise/recipes/', import.meta.url), { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('_'))
    .map((d) => read(`enterprise/recipes/${d.name}/manifest.mjs`).match(/integration: '([a-z]+)'/)?.[1]).filter(Boolean)
  assert.ok(manifests.includes('slack') && manifests.includes('google'))
  const connect = ent('recipes/install/steps/Connect.jsx')
  for (const integration of new Set(manifests)) assert.ok(['github', 'slack', 'linear', 'google', 'microsoft'].includes(integration), integration)
  // Slatebox's sign-in for Slack, Linear and Microsoft, naming the setup, in this tab (no window to block)
  assert.match(connect, /const SIGN_INS = \{ slack: 'slack\.connect', linear: 'linear\.connect', microsoft: 'microsoft\.connect' \}/)
  // Microsoft: no Connect button that can only fail (its app not set up, or the server's switch off)
  assert.match(connect, /const SET_UP_CHECKS = \{ microsoft: 'microsoft\.status' \}/)
  assert.match(connect, /await Meteor\.callAsync\(SIGN_INS\[row\.vendor\], \{ installId \}\)/)
  assert.match(connect, /window\.location\.assign\(await claimFlow\(started\.flowId\)\)/)
  // GitHub's install screen, carrying the setup in Slatebox's signed state, in this tab
  assert.match(connect, /if \(row\.vendor === 'github'\) \{ window\.location\.assign\(row\.url\); return \}/)
  assert.doesNotMatch(connect, /openSignInWindow|followSignIn|setInterval/, 'no pop-up and no polling for GitHub, Slack or Linear')
  // Google's own window, opened inside the click (its script loaded first)
  assert.match(connect, /connectGoogle\(google\.clientId\)/)
  assert.match(connect, /Meteor\.callAsync\('google\.status'/)
  assert.match(connect, /preloadGoogle\(\)/, 'Google\'s script is loaded before the click, so its window opens inside it')
  // each row says what it is given, from the recipe
  assert.match(connect, /<Typography variant="body2">\{row\.access\}<\/Typography>/)
})

test('the settings form comes from configSchema, with pickers', () => {
  const fields = configFields(architecture.configSchema)
  assert.deepEqual(fields.map((f) => [f.key, f.kind]), [['repos', 'repos'], ['depth', 'number'], ['includeTests', 'boolean'], ['layout', 'select'], ['paths', 'paths']])
  assert.equal(fields[0].label, 'Repos')
  assert.equal(fields[0].required, true)
  assert.equal(fields[0].multiple, true)
  assert.equal(fields[1].label, 'Depth')
  assert.deepEqual(defaultConfig(architecture.configSchema), { repos: [], depth: 2, includeTests: false, layout: 'layered', paths: [] })
  assert.deepEqual(configFields(null), [])
})

test('settings are checked against the schema before the preview (the server checks again)', () => {
  const schema = architecture.configSchema
  assert.deepEqual(validateConfig(schema, { repos: ['acme/api'], depth: 2 }), { ok: true, errors: {} })
  assert.equal(validateConfig(schema, { repos: [] }).errors.repos, 'Fill this in.')
  assert.equal(validateConfig(schema, { repos: ['a'], depth: 9 }).errors.depth, 'At most 4.')
  assert.equal(validateConfig(schema, { repos: ['a'], depth: 1.5 }).errors.depth, 'Enter a number.')
  assert.equal(validateConfig(schema, { repos: ['a'], layout: 'circle' }).errors.layout, 'Choose one of the options.')
  assert.equal(validateConfig(schema, { repos: ['a'], extra: 1 }).errors.extra, 'This recipe has no such setting.')
  assert.equal(validateConfig(schema, { repos: Array.from({ length: 11 }, (_, i) => `r${i}`) }).errors.repos, 'Choose at most 10.')
  const cron = { type: 'object', properties: { at: { type: 'string', 'x-slatebox-picker': 'cron' } } }
  assert.match(validateConfig(cron, { at: '* * * * *' }).errors.at, /15 minutes/)
})

test('changes outside Slatebox: exact words and scope, off by default, unverified kinds left out', () => {
  const rows = permissionRows(architecture, { repos: ['acme/api', 'acme/web'] }, [])
  assert.deepEqual(rows.map((r) => r.kind), ['github.check_run', 'github.pull_request'])
  assert.ok(rows.every((r) => r.granted === false))
  assert.equal(rows[0].text, 'Add a check to pushes in acme/api and acme/web')
  assert.equal(rows[1].text, 'Open pull requests in acme/api and acme/web on branches named slatebox/…, changing only docs/architecture/*.mmd')
  assert.deepEqual(rows[1].scope, { repos: ['acme/api', 'acme/web'], paths: ['docs/architecture/*.mmd'] })
  const granted = permissionRows(architecture, { repos: ['acme/api'] }, [{ _id: 'g1', kind: 'github.check_run' }, { _id: 'g2', kind: 'github.pull_request', revokedAt: new Date() }])
  assert.deepEqual(granted.map((r) => [r.granted, r.grantId]), [[true, 'g1'], [false, null]])
  assert.equal(writePermissionText('slack.post', { channels: ['eng', '#launch'] }), 'Post to #eng and #launch')
  assert.equal(writePermissionText('github.pr_comment', {}), 'Comment on pull requests in the chosen repos, one comment kept up to date')
  // Linear's writes in plain words, never the internal kind name
  assert.equal(writePermissionText('linear.update_project', { teams: ['t1'], fields: ['targetDate'] }), 'Change Linear projects\' target dates in one team, and change nothing else')
  assert.equal(writePermissionText('linear.update_item', { teams: ['t1', 't2'] }), 'Move Linear issues to another status in 2 teams, and change nothing else')
  assert.equal(writePermissionText('linear.comment', {}), 'Comment on Linear issues in the chosen teams')
})

test('webhooks: the common events then the recipe’s own; intercept points; https public addresses only', () => {
  const events = hookEvents(architecture).map((e) => e.id)
  assert.deepEqual(events.slice(0, COMMON_EVENTS.length), COMMON_EVENTS.map((e) => e.id))
  assert.deepEqual(events.slice(COMMON_EVENTS.length), ['architecture.updated', 'architecture.new_dependency'])
  for (const id of ['run.finished', 'diagram.changed', 'approval.needed', 'writeback.done', 'recipe.paused']) assert.ok(events.includes(id), id)
  assert.deepEqual(interceptPoints(architecture).map((p) => p.id), ['graph.ready', 'output.ready', 'writeback.proposed'])
  assert.deepEqual(interceptPoints({ intercepts: [] }), [])
  assert.equal(hookUrlProblem('https://hooks.acme.com/slatebox'), null)
  assert.match(hookUrlProblem('http://hooks.acme.com'), /https/)
  assert.match(hookUrlProblem('https://localhost:3000'), /internet/)
  assert.match(hookUrlProblem('https://10.0.0.4/x'), /internet/)
  assert.match(hookUrlProblem('https://192.168.1.2/x'), /internet/)
  assert.match(hookUrlProblem('https://172.20.0.1/x'), /internet/)
  assert.match(hookUrlProblem('not a url'), /full address/)
})

test('the inbound curl sample signs the body like Slatebox does and never holds the secret', () => {
  const sample = inboundCurlSample('https://app.slatebox.com/hooks/recipes/h1', { nodes: [] })
  assert.match(sample, /curl -X POST 'https:\/\/app\.slatebox\.com\/hooks\/recipes\/h1'/)
  assert.match(sample, /Slatebox-Signature: t=\$T,v1=\$SIG/)
  assert.match(sample, /Slatebox-Delivery: /)
  assert.match(sample, /printf '%s\.%s' "\$T" "\$BODY" \| openssl dgst -sha256 -hmac "\$SLATEBOX_HOOK_SECRET"/)
  assert.match(sample, /"data":\{"nodes":\[\]\}/)
  assert.doesNotMatch(sample, /whsec|sk_|secret_[a-z0-9]{8}/i)
})

test('the run history rows', () => {
  const row = runRow({
    _id: 'r1', state: 'done', mode: 'run', trigger: { kind: 'vendor', event: 'github.push' }, startedAt: NOW - 120e3, durationMs: 72000,
    stats: { tokensIn: 9000, tokensOut: 3300, added: 4, updated: 2, removed: 0, keptByPerson: 1 },
    changes: [{ slateId: 's1', outcome: 'saved' }, { slateId: 's1', outcome: 'saved' }, { slateId: 's2', outcome: 'suggested' }],
    writes: [{ kind: 'github.check_run', target: { repo: 'acme/api' }, state: 'card' }],
    log: [{ at: NOW - 100e3, level: 'info', code: 'fetch', msg: 'Read 12 files' }],
  }, NOW)
  assert.equal(row.when, '2 min ago')
  assert.equal(row.trigger, 'On every push')
  assert.equal(row.state, 'Done')
  assert.equal(row.duration, '1m 12s')
  assert.equal(row.tokens, '12k')
  assert.equal(row.changes, '4 added, 2 updated')
  assert.equal(row.kept, '1 note kept as people left them')
  assert.deepEqual(row.slates, ['s1', 's2'])
  assert.deepEqual(row.writes, [{ text: 'github.check_run · acme/api', state: 'waiting for approval' }])
  assert.equal(row.asksUndo, true, 'the server says whether it can be undone')
  assert.equal(row.log[0].when, '1 min ago')
  const skipped = runRow({ state: 'skipped', skippedReason: 'paused', trigger: { kind: 'schedule' } }, NOW)
  assert.equal(skipped.state, 'Skipped: paused')
  assert.equal(skipped.trigger, 'Schedule')
  assert.equal(skipped.asksUndo, false)
  assert.equal(skipped.changes, 'No changes')
  const failed = runRow({ state: 'failed', error: { name: 'VendorError', status: 502, code: 'bad_gateway' } }, NOW)
  assert.equal(failed.error, 'VendorError · bad_gateway · 502')
})

test('numbers in tables', () => {
  assert.equal(formatDuration(450), '450 ms')
  assert.equal(formatDuration(9000), '9 s')
  assert.equal(formatDuration(600000), '10m 00s')
  assert.equal(formatDuration(undefined), '')
  assert.equal(formatTokens(0), '0')
  assert.equal(formatTokens(950), '950')
  assert.equal(formatTokens(1500), '1.5k')
  assert.equal(formatTokens(32000), '32k')
  assert.equal(formatTokens(2_400_000), '2.4M')
})

test('the delivery log rows', () => {
  assert.deepEqual(deliveryRow({ _id: 'e1', event: 'run.finished', attempt: 2, state: 'pending', responseCode: 503, durationMs: 120, nextAt: NOW - 60e3 }, NOW),
    { id: 'e1', event: 'run.finished', attempt: 2, state: 'Waiting to retry', code: 503, duration: '120 ms', when: '1 min ago' })
})

// Owner feedback 2026-11-30: the panel said "Maintained by … · runs for Tim: 175 notes", "Select them" and a
// mystery "Make it mine" under a broken sentence. Now: one row per recipe (what it does, notes, last run, Show
// notes, Open recipe), and Stop updating only where the notes are, in the note bar, with Undo.
const KEPT = [
  { instanceId: 'i1', recipeId: 'github-architecture', agentName: 'GitHub architect', ownerName: 'Tim Heckel', integration: 'github', state: 'active',
    source: { repo: 'Slatebox/slatebox', more: 0 }, trigger: { kind: 'vendor', event: 'github.push' }, lastRunAt: new Date(NOW - 2 * 3600e3).toISOString(),
    projectId: 'p1', noteIds: ['ga_1', 'ga_2', 'ga_3'] },
  { instanceId: 'i2', recipeId: 'github-mermaid-sync', agentName: 'Sync to GitHub', ownerName: 'Tim', integration: 'github', state: 'paused',
    source: { repo: 'acme/api', more: 2 }, trigger: { kind: 'vendor', event: 'github.push' }, lastRunAt: null, noteIds: ['dk_1'] },
  { instanceId: 'i3', agentName: 'Decision keeper', ownerName: 'Bo', noteIds: [] },
]

test('the slate panel: one row per recipe keeping notes here, in plain words', () => {
  const rows = maintainedRows(KEPT, NOW)
  assert.deepEqual(rows.map((r) => r.title), ['GitHub architect', 'Sync to GitHub · acme/api'], 'a recipe keeping no notes here is not listed')
  assert.equal(rows[0].does, 'Redraws this map from Slatebox/slatebox on every merge')
  assert.equal(rows[0].meta, '3 notes · last run 2 h ago · runs for Tim')
  assert.equal(rows[0].integration, 'github')
  assert.equal(rows[0].openPath, '/projects/p1?tab=recipes&recipe=i1')
  assert.deepEqual(rows[0].noteIds, ['ga_1', 'ga_2', 'ga_3'])
  assert.equal(rows[1].does, 'Keeps this diagram in step with acme/api and 2 more repositories on every merge')
  assert.equal(rows[1].meta, '1 note · no runs yet · Paused · runs for Tim')
  assert.equal(rows[1].openPath, null, 'no Open recipe for someone outside its project')
  assert.equal(maintainedPill(KEPT), 'Kept up to date by 2 recipes')
  assert.equal(maintainedPill(KEPT.slice(0, 1)), 'Kept up to date by GitHub architect')
  assert.equal(maintainedPill([]), '')
  assert.deepEqual(maintainedRows(null), [])
})

test('what a recipe does, in one phrase, for every trigger kind', () => {
  assert.equal(recipeWhenWords({ kind: 'schedule', cron: '0 3 * * *' }), 'every day at 03:00')
  assert.equal(recipeWhenWords({ kind: 'vendor', event: 'github.pull_request' }), 'on every pull request')
  assert.equal(recipeWhenWords({ kind: 'inbound' }), 'when its webhook is called')
  assert.equal(recipeWhenWords({ kind: 'manual' }), '')
  assert.equal(recipeWhenWords(null), '')
  assert.equal(recipeDoesLine({ recipeId: 'linear-roadmap', integration: 'linear', trigger: { kind: 'vendor', event: 'linear.project' } }), 'Updates this roadmap from Linear as projects change')
  assert.equal(recipeDoesLine({ recipeId: 'custom', integration: 'slack', trigger: { kind: 'schedule', cron: '0 9 * * *' } }), 'Updates these notes from Slack every day at 09:00')
  assert.equal(recipeDoesLine({ recipeId: 'custom', integration: null, trigger: null }), 'Updates these notes')
  assert.equal(recipeDoesLine({ recipeId: 'webhook-render', trigger: { kind: 'inbound' } }), 'Redraws these notes when its webhook is called')
})

test('the note bar notice: only for selected notes a recipe keeps, with the words that explain it', () => {
  assert.equal(selectionNotice(KEPT, ['mine_1']), null, 'a person’s own note: no notice')
  assert.equal(selectionNotice(KEPT, []), null)
  const one = selectionNotice(KEPT, ['dk_1', 'mine_1'])
  assert.deepEqual(one.noteIds, ['dk_1'], 'Stop updating takes only the kept notes')
  assert.equal(one.title, 'This note updates automatically')
  assert.equal(one.explain, 'Sync to GitHub changes it when the source changes. Locked while it updates automatically. Stop updating to move or edit it.')
  assert.equal(one.button, 'Stop updating')
  assert.equal(one.buttonLabel, 'Stop updating this note')
  const many = selectionNotice(KEPT, ['ga_1', 'ga_2', 'dk_1'])
  assert.equal(many.title, 'These 3 notes update automatically')
  assert.equal(many.explain, '2 recipes change them when the source changes. Locked while they update automatically. Stop updating to move or edit them.')
  assert.equal(many.buttonLabel, 'Stop updating these 3 notes')
  assert.deepEqual(many.agents, ['GitHub architect', 'Sync to GitHub'])
  assert.equal(STOP_VS_LOCK, 'Locking a note (More › Locked) keeps it as it is for everyone, people included.')
})

test('after Stop updating, and after its Undo', () => {
  assert.equal(stoppedWords({ agents: ['GitHub architect'], done: 3 }), 'GitHub architect won’t change these 3 notes again.')
  assert.equal(stoppedWords({ agents: ['Sync to GitHub'], done: 1 }), 'Sync to GitHub won’t change this note again.')
  assert.equal(stoppedWords({ agents: ['A', 'B'], done: 2, failed: 1 }), 'The recipes won’t change these 2 notes again. 1 note couldn’t be changed. Try again.')
  assert.equal(resumedWords({ agents: ['GitHub architect'], done: 3 }), 'GitHub architect updates these 3 notes again.')
  assert.equal(resumedWords({ agents: ['GitHub architect'], done: 1, kept: 1 }), 'GitHub architect updates this note again. 1 note changed since, so it stays yours.')
  assert.equal(resumedWords({ agents: ['A'], done: 0, kept: 2 }), '2 notes changed since, so they stay yours.')
})

test('the slate panel copy: plain words, no "Make it mine", no "Maintained by", no broken sentences', () => {
  const words = [
    ...maintainedRows(KEPT, NOW).flatMap((r) => [r.title, r.does, r.meta]), maintainedPill(KEPT),
    ...Object.values(selectionNotice(KEPT, ['ga_1', 'dk_1'])).filter((v) => typeof v === 'string'),
    ...Object.values(selectionNotice(KEPT, ['ga_1'])).filter((v) => typeof v === 'string'),
    STOP_VS_LOCK, EDITING_STOPS, PANEL_HINT, stoppedWords({ agents: ['X'], done: 2 }), resumedWords({ agents: ['X'], done: 2, kept: 1 }),
  ]
  for (const w of words) {
    assert.doesNotMatch(w, /Make it mine|Maintained by|Select them|\bAI\b|colour|behaviour|\bnote change\b|notes changes\b|undefined|null|NaN|\s{2}/, w)
    assert.doesNotMatch(w, /^[a-z]/, `${w} starts with a capital`)
  }
  for (const f of ['MaintainedNotes.jsx', 'SelectionRecipeNotice.jsx', 'StoppedUndo.jsx']) {
    const src = ent('recipes/' + f).replace(/\/\/.*$/gm, '')
    assert.doesNotMatch(src, /Make it mine|Maintained by|Select them|\bAI\b/, f)
  }
})

test('one shared answer per slate; Stop updating drops the notes at once and keeps its Undo', async () => {
  let asked = 0
  const store = createMaintainedStore({ fetch: async () => { asked += 1; return { recipes: KEPT } }, refreshMs: 0 })
  const releaseA = store.use('s1')
  const releaseB = store.use('s1')
  await new Promise((r) => setTimeout(r, 0))
  assert.equal(asked, 1, 'the panel and the note bar share one answer')
  assert.equal(store.get().recipes.length, 3)
  store.dropNotes(['ga_1'])
  assert.deepEqual(store.get().recipes[0].noteIds, ['ga_2', 'ga_3'])
  store.setStopped({ agents: ['GitHub architect'], noteIds: ['ga_1'], done: 1 })
  assert.equal(store.get().stopped.done, 1)
  store.use('s2')
  assert.equal(store.get().stopped, null, 'another slate forgets the last Undo')
  releaseA(); releaseB()
  const r = await eachNote(['a', 'b', 'c'], async (id) => {
    if (id === 'b') throw Object.assign(new Error('x'), { error: 'changed_by_person' })
    if (id === 'c') throw new Error('down')
  })
  assert.deepEqual(r, { done: ['a'], failed: ['c'], refused: ['b'] })
})

test('Stop updating lives in the note bar (slot note.recipes), not in the panel', () => {
  const bar = read('web/app/imports/ui/components/stylebar/StyleBar.jsx')
  assert.match(bar, /<EnterpriseSlot name="note\.recipes" slate=\{slate\} noteIds=\{frame\?\.ids \?\? \[\]\} editable=\{editable\}/)
  assert.match(ent('index.jsx'), /api\.fill\('note\.recipes', SelectionRecipeNotice\)/)
  const notice = ent('recipes/SelectionRecipeNotice.jsx')
  assert.match(notice, /stopUpdating\(shareId, notice\.noteIds, notice\.agents\)/)
  assert.match(notice, /aria-label=\{notice\.buttonLabel\}/)
  assert.match(notice, /STOP_VS_LOCK/)
  const hook = ent('recipes/useMaintained.js')
  assert.match(hook, /recipesApi\.makeMine\(\{ shareId, noteId \}\)/, 'one note per call: the action takes noteId')
  assert.match(hook, /recipesApi\.keepUpdating\(\{ shareId, noteId \}\)/)
  assert.match(ent('recipes/StoppedUndo.jsx'), />Undo</)
  assert.match(ent('recipes/CanvasRecipes.jsx'), /<StoppedUndo slate=\{props\.slate\} \/>/)
  const panel = ent('recipes/MaintainedNotes.jsx')
  assert.doesNotMatch(panel, /makeMine|Stop updating<\/Button>/, 'the panel takes no notes over')
  assert.match(ent('recipes/ProjectRecipes.jsx'), /get\('recipe'\)/, 'Open recipe opens that recipe')
})

test('the first run’s preview in one line', () => {
  assert.equal(previewSummary({ slates: [{ counts: { notes: 30, connectors: 18 } }, { counts: { notes: 12, cards: 6 } }, { counts: {} }], tokens: { in: 9000, out: 3000 } }),
    'Makes 3 slates · 42 notes, 18 connectors, 6 cards · about 12k tokens a run')
  assert.equal(previewSummary({ slates: [] }), 'It makes no slate from what you chose yet.')
  assert.equal(previewSummary({ slates: [] }, { inbound: true }), 'Nothing to show yet: the first slate comes when something is posted to it.')
})

test('where recipes are off, a server admin sees the switch and everyone else sees nothing', () => {
  const off = { error: 'recipes_off' }
  assert.equal(recipesAvailability({ answer: { recipes: [] } }), 'on')
  assert.equal(recipesAvailability({ error: off, admin: true }), 'off-admin')
  assert.equal(recipesAvailability({ error: off, admin: false }), 'hidden')
  assert.equal(recipesAvailability({ error: { error: 'enterprise_locked' }, admin: true }), 'hidden')
  assert.equal(recipeErrorWords(off), RECIPES_OFF_COPY)
  assert.equal(RECIPES_OFF_COPY, 'An admin turns recipes on in Admin › Recipes.')
  assert.equal(recipeErrorWords({ error: 'zzz', reason: 'No.' }), 'No.')
})

test('enterprise fills the recipe slots, outside the invited-agents switch', () => {
  const index = ent('index.jsx')
  for (const slot of ['project.recipesTab', 'project.recipes', 'project.addRecipe', 'canvas.recipes', 'admin.recipes', 'team.recipes', 'profile.recipes']) {
    assert.match(index, new RegExp(`api\\.fill\\('${slot.replace('.', '\\.')}'`), slot)
  }
  assert.ok(index.indexOf("api.fill('project.recipes'") < index.indexOf('if (!context?.agentInvite) return'), 'recipes do not depend on invited agents')
  const app = (p) => read('web/app/imports/ui/' + p)
  assert.match(app('pages/Canvas.jsx'), /<EnterpriseSlot name="canvas\.recipes"/)
  assert.match(app('pages/AdminTools.jsx'), /<EnterpriseSlot name="admin\.recipes" \/>/)
  assert.match(app('pages/TeamSettings.jsx'), /<EnterpriseSlot name="team\.recipes" \/>/)
  assert.match(app('pages/Profile.jsx'), /<EnterpriseSlot name="profile\.recipes" \/>/)
})

test('the UI calls the recipes.* actions by id; grant and revoke stay browser-only', () => {
  const api = ent('recipes/recipesApi.js')
  for (const id of ['catalog', 'list', 'get', 'create', 'update', 'preview', 'activate', 'run', 'pause', 'resume', 'delete', 'runs', 'undoRun',
    'notesOn', 'makeMine', 'keepUpdating', 'transfer', 'grant', 'revoke', 'hooks.list', 'hooks.add', 'hooks.remove', 'hooks.rotate', 'hooks.test', 'deliveries', 'admin.setEnabled']) {
    assert.match(api, new RegExp(`call\\('recipes\\.${id.replace('.', '\\.')}'`), id)
  }
  assert.match(api, /enterpriseSlots\.lockIfRefused\(error\)/)
})

test('the install wizard: a preview that saves nothing, then one switch and Turn on; permissions stay off by default', () => {
  const wizard = ent('recipes/install/InstallWizard.jsx')
  // the preview runs on its own when its step is reached by a click on the page (or signing in there, or a
  // vendor's return to this setup), never from a link alone; words from a link are filled in, not drafted
  assert.match(wizard, /if \(armed && current === 'preview' && view && !view\.previewed && !busy && !error\) runPreview\(\)/)
  assert.match(wizard, /useState\(\(\) => signedInHere \|\| Boolean\(note\?\.tone === 'info' && new URLSearchParams\(location\.search\)\.get\('i'\)\)\)/)
  assert.match(wizard, /act\('load', begin, \{ user: false \}\)/, 'loading the page is not a click')
  assert.doesNotMatch(wizard, /recipesApi\.install\.describe/, 'no drafting on load')
  assert.match(wizard, /if \(!setupGone\(e\)\) throw e/, 'a setup that is gone starts again')
  const shown = ent('recipes/install/steps/Preview.jsx')
  assert.match(shown, /\{error \? 'Try again' : 'Show what it makes'\}/)
  const options = ent('recipes/install/steps/Options.jsx')
  assert.match(options, /\{view\.previewed \? 'Continue' : 'Show what it makes'\}/)
  assert.match(options, /props\[key\]\.description/, 'each option says what it does (keeping the diagrams in the repo names its pull request)')
  assert.match(wizard, /recipesApi\.install\.preview\(\{ installId \}\)/)
  assert.match(ent('recipes/install/steps/PreviewShown.jsx'), /<SnapSlate slate=\{s\.slate\}/)
  const on = ent('recipes/install/steps/TurnOn.jsx')
  assert.match(on, /recipesApi\.install\.turnOn\(\{ installId \}\)/)
  assert.match(on, /'Turn on'/)
  assert.match(on, /checked=\{view\.applyAuto !== false\}/, 'Apply updates automatically: on by default')
  assert.match(on, /Meteor\.subscribe\('recipes\.runsFor', view\.instanceId, 5\)/, 'its first run, live')
  assert.match(on, /\{turnOnWrites\(view\) && <Typography/, 'what Turn on lets it write, above the button')
  assert.match(on, /\{done && also && <Button component=\{RouterLink\} to=\{also\.to\}/, 'the recipe often added beside it, one click away')
  const perms = ent('recipes/RecipePermissions.jsx')
  assert.match(perms, /checked=\{row\.granted\}/)
  assert.match(perms, /Off unless you turn them on/)
})

test('webhooks: the secret is shown once, test sends, delivery log, rotation keeps the old one 24 h', () => {
  const hooks = ent('recipes/RecipeHooks.jsx')
  assert.match(hooks, /Copy the secret now\. It is not shown again\./)
  assert.match(hooks, /recipesApi\.hooks\.test\(/)
  assert.match(hooks, /recipesApi\.hooks\.rotate\(/)
  assert.match(hooks, /recipesApi\.deliveries\(/)
  assert.match(hooks, /inboundCurlSample\(/)
  assert.match(hooks, /hookUrlProblem\(url\)/)
})

test('runs: live from recipes.runsFor, a log per run, and Undo this run', () => {
  const runs = ent('recipes/RecipeRuns.jsx')
  assert.match(runs, /Meteor\.subscribe\('recipes\.runsFor', instance\._id, limit\)/)
  assert.match(runs, /Undo this run/)
  assert.match(runs, /recipesApi\.undoRun\(\{ runId: run\._id \}\)/)
  // the last edit of whoever asks is never what a run is undone by
  assert.doesNotMatch(readFileSync(new URL('../enterprise/server/recipes/meteor.js', import.meta.url), 'utf8'), /'slates\.undo'/)
  assert.match(ent('recipes/ProjectRecipes.jsx'), /Meteor\.subscribe\('recipes\.forProject', projectId\)/)
  assert.match(ent('collections.js'), /new Mongo\.Collection\('recipeInstances'\)/)
  assert.match(ent('collections.js'), /new Mongo\.Collection\('recipeRuns'\)/)
})

test('switches: project pause for managers, the owner’s pause, the team toggle, the install switch', () => {
  assert.match(ent('recipes/ProjectRecipes.jsx'), /atLeast\(role, 'manager'\) && instances\.length > 0 && \([\s\S]{0,200}Pause recipes in this project/)
  assert.match(ent('recipes/ProfileRecipes.jsx'), /Pause all my recipes/)
  assert.match(ent('recipes/TeamRecipes.jsx'), /Allow recipes for this team/)
  assert.match(ent('recipes/RecipesAdmin.jsx'), /recipesApi\.admin\.setEnabled\(\{ enabled/)
  assert.match(ent('recipes/RecipesAdmin.jsx'), /Turn on recipes/)
})

test('the slate panel selects with the engine and never draws over the canvas', () => {
  const panel = ent('recipes/MaintainedNotes.jsx')
  assert.match(panel, /v2\.selectNodes\(nodes, false\)/)
  assert.match(panel, />Show notes</)
  assert.match(panel, />Open recipe</)
  assert.match(panel, /aria-expanded=\{open\} aria-controls="maintained-notes-panel"/)
  assert.doesNotMatch(panel.replace(/\/\/.*$/gm, ""), /<svg|getBoundingClientRect|overlay/i, "no drawing of its own over the canvas")
})

test('recipe copy says agent not AI, US spelling, sentence case buttons', () => {
  for (const f of ['recipesModel.mjs', 'install/InstallWizard.jsx', 'install/wizardModel.mjs', ...readdirSync(new URL('../enterprise/client/recipes/install/steps/', import.meta.url)).map((n) => `install/steps/${n}`), 'ConfigForm.jsx', 'ProjectRecipes.jsx', 'RecipeHooks.jsx', 'RecipeRuns.jsx',
    'RecipePermissions.jsx', 'RecipesAdmin.jsx', 'TeamRecipes.jsx', 'ProfileRecipes.jsx', 'MaintainedNotes.jsx', 'SelectionRecipeNotice.jsx', 'StoppedUndo.jsx']) {
    const src = ent('recipes/' + f)
    assert.doesNotMatch(src, /\bAI\b/, f)
    assert.doesNotMatch(src, /colour|organis|behaviour|licence|favourite/i, f)
    assert.doesNotMatch(src, />(Run Now|Add A Recipe|Turn On|Send Test|New Secret|Undo This Run|Make It Mine|Select Them|Show Notes|Open Recipe|Stop Updating)</, f)
  }
})

test('on a phone the Recipes tab is watched, not changed: no Run now, Resume or options; Pause stays; Add a recipe is the wizard, which works there', () => {
  const src = ent('recipes/ProjectRecipes.jsx')
  assert.match(src, /import usePhoneView from '\/imports\/ui\/common\/usePhoneView'/)
  assert.match(src, /if \(state !== 'on' \|\| !atLeast\(role, 'editor'\)\) return null/)
  assert.match(src, /const adder = atLeast\(role, 'editor'\)/)
  assert.match(src, /to=\{wizardPath\('pick', \{ project: projectId \}\)\}/)
  assert.match(src, /const canEdit = !phone && \(mine \|\| manager\)/)
  assert.match(src, /const editor = !phone && atLeast\(role, 'editor'\)/)
  assert.match(src, /canPause\(instance\.state\) && canStop && <Button/)
  assert.match(src, /canEdit=\{!phone && \(open\.instance\.ownerId/)
})

test('build your own recipe: describe first in the wizard, chat and the slate menu hand their draft to it; Save to library on its card', async () => {
  const describe = ent('recipes/install/steps/Describe.jsx')
  assert.match(describe, /recipesApi\.install\.describe\(\{ installId, words: String\(text\)\.trim\(\) \}\)/)
  assert.match(describe, /RECIPE_CHIPS\.map/)
  assert.match(describe, /c\.recipeId \? navigate\(wizardPath\(c\.recipeId/, 'a chip naming a built-in installs it')
  assert.doesNotMatch(describe, /groupCatalog|RecipeChoice/, 'no catalog grid in the words step')
  for (const words of ['Build it', 'Change it in words']) assert.ok(describe.includes(words), words)
  const handOff = ent('recipes/ChatRecipeCard.jsx')
  assert.match(handOff, /recipesApi\.install\.start\(\{ key: 'new', spec: draft\.spec/)
  assert.match(handOff, /navigate\(wizardPath\('new', \{ words, project: projectId \}\)\)/, 'a slate in no project: the wizard, with the words')
  assert.match(ent('recipes/MakeRecipeMenuItem.jsx'), /<RecipeHandOff draft=\{answer\.recipe\} projectId=\{answer\.projectId\}/)
  assert.match(ent('recipes/SaveToLibrary.jsx'), /Meteor\.callAsync\('library\.saveDraft', \{ kind: 'recipe'/)
  const { AUDIENCE_CHOICES, customManifestOf, updateLine } = await import('../enterprise/client/recipes/recipesModel.mjs')
  assert.deepEqual(AUDIENCE_CHOICES.map((c) => c.label), ['Just me', 'My team', 'Everyone (reviewed)'])
  assert.equal(updateLine(3), 'Update available (version 3) · Review')
  const custom = customManifestOf({ spec: { name: 'Bugs', summary: 's', write: [{ kind: 'slack.post', to: '{channel}' }], make: { kind: 'board' }, into: { name: 'Bugs' } } })
  assert.deepEqual(custom.writes, [{ kind: 'slack.post', slot: 'channel' }])
  const { permissionRows } = await import('../enterprise/client/recipes/recipesModel.mjs')
  assert.deepEqual(permissionRows(custom, { channel: ['C0123ABCD45'] })[0].scope, { channels: ['C0123ABCD45'] }, 'its grant names the channel its slot picked')
  // a webhook recipe's address and secret, shown once, at Turn on, with Send a test
  const on = ent('recipes/install/steps/TurnOn.jsx')
  assert.match(on, /<WebhookShownOnce hook=\{hook\} \/>/)
  assert.match(on, /recipesApi\.hooks\.test\(\{ hookId: hook\.hook\?\.hookId \}\)/)
  const { hookSnippets } = await import('../enterprise/client/recipes/WebhookShownOnce.jsx').catch(() => ({ hookSnippets: null }))
  assert.ok(hookSnippets === null || hookSnippets('https://x', 's').length === 4)
  const once = ent('recipes/WebhookShownOnce.jsx')
  assert.match(once, /'curl'[\s\S]*'n8n'[\s\S]*'Zapier'[\s\S]*'Make'/)
  // the row: Save to library, Share with my team, Make a copy in my project, Update available; Finish setting up is the wizard
  const row = ent('recipes/ProjectRecipes.jsx')
  for (const words of ['Save to library', 'Share with my team', 'Make a copy in my project']) assert.ok(row.includes(`>${words}<`), words)
  assert.match(row, /recipesApi\.copyTo\(\{ instanceId: instance\._id, projectId \}\)/)
  // (it tells the wizard the person's time zone first, then opens it)
  assert.match(row, /recipesApi\.install\.start\(\{ instanceId: d\._id \}\)\.then\(\(v\) => recipesApi\.install\.set\(\{ installId: v\.installId, patch: \{ tz: browserZone\(\) \} \}\)\)\.then\(\(v\) => navigate\(v\.path\)/)
  // the slots enterprise fills, and the MIT shells that render nothing elsewhere
  const index = ent('index.jsx')
  for (const slot of ['recipes.install', 'chat.recipeCard', 'slate.makeRecipe']) assert.match(index, new RegExp(`api\\.fill\\('${slot.replace('.', '\\.')}'`), slot)
  for (const gone of ['library.useRecipe', 'recipes.new']) assert.doesNotMatch(index, new RegExp(`'${gone.replace('.', '\\.')}'`), gone)
  assert.match(read('web/app/imports/ui/components/recipes/RecipeCardSlot.jsx'), /<EnterpriseSlot name="chat\.recipeCard"/)
  const page = read('web/app/imports/ui/pages/InstallRecipe.jsx')
  assert.match(page, /<EnterpriseSlot key=\{`\$\{signedIn \? 'in' : 'out'\}:\$\{recipeKey\}`\} name="recipes\.install"/)
  assert.match(page, /armed=\{signedIn && sawSignedOut\.current\}/, 'signing in on the page lets the preview run on its own')
  assert.match(page, /\{!filled && waiting && <CircularProgress/, 'waits for the enterprise module instead of saying recipes are not here')
  assert.match(handOff, /config: draft\.config/, 'what the draft already picked comes along')
  assert.match(read('web/app/imports/ui/pages/LibraryItem.jsx'), /onClick=\{\(\) => navigate\(recipeInstallPath\(item\.id\)\)\} data-library-use>Use this recipe</)
  assert.match(read('web/app/imports/ui/components/SlateMenu.jsx'), /<EnterpriseSlot name="slate\.makeRecipe"/)
  const routes = read('web/app/imports/ui/SBRoutes.jsx')
  assert.match(routes, /<Route path="\/recipes\/install\/:key" element=\{<InstallRecipe \/>\} \/>/)
  assert.match(routes, /<Route path="\/recipes\/new" element=\{<RecipeNewRedirect \/>\} \/>/, 'older links still land in the wizard')
  // the library's recipe face and its tab
  const { kindTabsFor, previewLabel, recipeFace, recipeTrigger } = await import('../web/app/imports/ui/components/library/gallery/galleryCopy.mjs')
  assert.deepEqual(kindTabsFor().map((t) => t.id), [null, 'component', 'slate', 'presentation', 'course'])
  assert.equal(kindTabsFor({ recipes: true }).at(-1).label, 'Recipes')
  assert.equal(recipeFace({ preview: { integrations: ['linear', 'slack'], lines: ['Mondays 9:00', 'Open issues in Linear in Web', 'A Triage board, in lanes by status on a new slate, "Bugs"', 'The link to #eng in Slack. It asks you first'] } }), 'Reads Linear · Keeps a Triage board, in lanes by status · Posts to Slack (asks first)')
  // the card's header says when the recipe repeats (beside the cycle icon), never "Built into Slatebox"
  assert.equal(recipeTrigger({ preview: { trigger: 'builtin', repeat: 'On every push' } }), 'On every push')
  assert.equal(recipeTrigger({ preview: { trigger: 'builtin' } }), 'Keeps itself up to date', 'a built-in seeded before the words: never invented')
  assert.equal(recipeTrigger({ preview: { trigger: 'schedule', lines: ['Mondays 9:00 (your time zone)', 'x'] } }), 'Mondays 9:00', 'a person\'s recipe saved before the words: its own when line')
  assert.equal(recipeTrigger({ preview: { trigger: 'vendor', lines: ['When an issue changes in Linear (a Linear team you pick)'] } }), 'When an issue changes in Linear')
  assert.equal(recipeTrigger({}), 'Keeps itself up to date')
  assert.equal(previewLabel({ kind: 'recipe', title: 'Living architecture', preview: { trigger: 'builtin', repeat: 'On every push', integrations: ['github'], lines: ['On every push', 'What you pick when you add it (github-architecture)', 'Its slates in your project'] } }), 'The recipe Living architecture: On every push. Reads GitHub · Keeps its slates in your project')
  const libraryCard = read('web/app/imports/ui/components/library/gallery/LibraryCard.jsx')
  assert.match(libraryCard, /\|\| AutorenewIcon/, 'the cycle icon stays')
  assert.match(libraryCard, /manual: TouchAppIcon/, 'a recipe run by hand never shows the repeat icon')
  assert.match(libraryCard, /data-recipe-repeat="">\{recipeTrigger\(item\)\}/)
  assert.doesNotMatch(read('web/app/imports/ui/components/library/gallery/galleryCopy.mjs'), /Built into Slatebox/)
  for (const f of ['ChatRecipeCard.jsx', 'MakeRecipeMenuItem.jsx', 'SaveToLibrary.jsx', 'ConnectedRecipes.jsx']) {
    const src = ent('recipes/' + f)
    assert.doesNotMatch(src, /\bAI\b/, f)
    assert.doesNotMatch(src, /colour|organis|behaviour|licence|favourite/i, f)
  }
  for (const f of ['web/app/imports/ui/pages/InstallRecipe.jsx', 'web/app/imports/ui/components/recipes/InstallAccount.jsx']) {
    assert.doesNotMatch(read(f), /\bAI\b/, f)
    assert.doesNotMatch(read(f), /colour|organis|behaviour|licence|favourite/i, f)
  }
})


test('a fresh draft shows the defaults: switches on by default are on, a group of switches is one switch each, and the defaults are what it saves', () => {
  const schema = {
    type: 'object', additionalProperties: false, required: ['repos'],
    properties: {
      repos: { type: 'array', items: { type: 'string' }, minItems: 1, 'x-slatebox-picker': 'repos' },
      views: { type: 'object', additionalProperties: false, title: 'Slates to keep', properties: { serviceMap: { type: 'boolean', default: true }, modules: { type: 'boolean', default: true }, api: { type: 'boolean', default: true } } },
      colorByOwner: { type: 'boolean', default: true, title: 'Color modules by owner (CODEOWNERS)' },
      labels: { type: 'boolean', default: true, title: 'Name modules with the agent' },
      checkRun: { type: 'boolean', default: false },
      keepInRepo: { type: 'boolean', default: false },
      groupingDepth: { type: 'integer', default: 2 },
    },
  }
  const fields = Object.fromEntries(configFields(schema).map((f) => [f.key, f]))
  assert.equal(fields.views.kind, 'switches')
  assert.deepEqual(fields.views.switches.map((x) => [x.key, x.label, x.default]), [['serviceMap', 'Service map', true], ['modules', 'Modules', true], ['api', 'API surface', true]])
  // a draft added from the library starts with nothing set: what the form shows is the default
  assert.equal(living.switchOn(undefined, fields.colorByOwner.default), true, 'Color modules by owner shows on')
  assert.equal(living.switchOn(undefined, fields.labels.default), true, 'Name modules with the agent shows on')
  assert.equal(living.switchOn(undefined, fields.checkRun.default), false)
  assert.equal(living.switchOn(false, true), false, 'what the person set wins')
  assert.deepEqual(living.withDefaults(schema, {}), { views: { serviceMap: true, modules: true, api: true }, colorByOwner: true, labels: true, checkRun: false, keepInRepo: false, groupingDepth: 2 })
  assert.deepEqual(living.withDefaults(schema, { repos: ['acme/api'], labels: false, views: { api: false } }), { repos: ['acme/api'], labels: false, views: { serviceMap: true, modules: true, api: false }, colorByOwner: true, checkRun: false, keepInRepo: false, groupingDepth: 2 })
  assert.equal(validateConfig(schema, living.withDefaults(schema, { repos: ['acme/api'] })).ok, true, 'the defaults are a config the recipe takes')
  // the wizard's options show their defaults the same way
  assert.match(ent('recipes/install/steps/Options.jsx'), /checked=\{switchOn\(value\[key\], props\[key\]\.default\)\}/)
  const form = ent('recipes/ConfigForm.jsx')
  assert.match(form, /checked=\{switchOn\(v, f\.default\)\}/)
  assert.match(form, /checked=\{switchOn\(group\[s\.key\], s\.default\)\}/)
})

test('no GitHub App on this server: an admin gets a straight link to set it up that comes back to the setup, everyone else a link to send their admin; no repo-picker hint that says otherwise', async () => {
  const { adminSetupLink } = await import('../enterprise/client/recipes/install/wizardModel.mjs')
  assert.equal(adminSetupLink('/recipes/install/github-architecture?i=x'), '/admin/ai?tab=integration-apps&return=%2Frecipes%2Finstall%2Fgithub-architecture%3Fi%3Dx')
  assert.equal(living.notSetUpWords('github', { admin: false }), 'GitHub is not set up on this server yet. Ask your admin to set up GitHub for Slatebox.')
  assert.match(living.notSetUpWords('github', { admin: true }), /^GitHub is not set up on this server yet\. Create the server's GitHub App in one click/)
  assert.equal(living.githubReady({ integration: 'github', connected: false }), false)
  assert.equal(living.githubReady({ integration: 'github', connected: false, connectUrl: 'https://github.com/apps/slatebox/installations/new' }), true)
  assert.equal(living.githubReady({ integration: 'slack' }), true)
  assert.equal(living.emptyPickerHint('repos', { githubReady: false }), '', 'no "add some to the Slatebox app" when there is no app')
  assert.equal(living.emptyPickerHint('repos', { githubReady: true }), 'No repos yet: add some to the Slatebox app on GitHub.')
  const connect = ent('recipes/install/steps/Connect.jsx')
  assert.match(connect, /const admin = useServerAdmin\(\)/)
  assert.match(connect, /const notSetUp = \(row\.vendor === 'github' && !row\.url\)/)
  assert.match(connect, /admin === true\s*\? <Button component=\{RouterLink\} to=\{adminLink\}/)
  assert.match(connect, /Ask an admin: copy the link/)
  assert.match(ent('recipes/install/steps/Choose.jsx'), /githubReady=\{Boolean\(github\?\.url\)\}/)
  // the admin page opens on that tab (?tab=integration-apps) and offers the way back to the setup
  const admin = read('web/app/imports/ui/pages/admin/ai/AIControl.jsx')
  assert.match(admin, /id: 'integration-apps'/)
  assert.match(admin, /const WIZARD_RETURN = /)
  assert.match(admin, />Back to your recipe setup</)
})

test('a built-in\'s schedule is its own to change: presets or five fields, in the person\'s time zone, at most every 15 minutes', () => {
  const triggers = [{ kind: 'vendor', event: 'github.push', debounceMs: 120000 }, { kind: 'schedule', cron: '0 3 * * *', tz: 'UTC' }, { kind: 'manual' }]
  assert.deepEqual(living.scheduleOf(triggers), { kind: 'schedule', cron: '0 3 * * *', tz: 'UTC' })
  assert.deepEqual(living.withSchedule(triggers, '0  6 * * 1-5', 'America/Puerto_Rico'), [triggers[0], { kind: 'schedule', cron: '0 6 * * 1-5', tz: 'America/Puerto_Rico' }, triggers[2]], 'in place, in the person\'s zone')
  assert.deepEqual(living.withSchedule(triggers, null), [triggers[0], triggers[2]], 'off: no schedule')
  assert.deepEqual(living.withSchedule([{ kind: 'manual' }], '*/15 * * * *', 'UTC'), [{ kind: 'manual' }, { kind: 'schedule', cron: '*/15 * * * *', tz: 'UTC' }])
  assert.equal(validateCron('*/5 * * * *').ok, false)
  assert.equal(living.offersSchedule(architecture), true)
  assert.equal(living.offersSchedule({ id: 'custom', triggers: [{ kind: 'schedule', cron: '0 9 * * 1' }] }), false, 'a recipe built from words says its schedule in its words')
  const details = ent('recipes/ProjectRecipes.jsx')
  assert.match(details, /const triggers = scheduleChanged \? withSchedule\(instance\.triggers, cron, browserZone\(\)\) : undefined/)
  assert.match(details, /recipesApi\.update\(\{ instanceId: instance\._id, config: sent, \.\.\.\(triggers && \{ triggers \}\) \}\)/)
  // in the wizard, one switch: its own triggers (a push and nightly) or Run now only, in the person's time zone
  assert.match(ent('recipes/install/InstallWizard.jsx'), /patch: \{ tz: browserZone\(\) \}/)
  assert.match(ent('recipes/install/steps/Options.jsx'), /set\(\{ options: value, updates \}\)/)
})

test('"Apply future updates automatically?" is asked once, right after a Keep, with Yes as the default answer', () => {
  const kept = [{ origin: 'recipe', items: [{ state: 'kept' }, { state: 'pending' }] }, { origin: 'invited', items: [{ state: 'kept' }] }]
  assert.equal(living.keptFromRecipes(kept), 1, 'only a recipe\'s suggestions count')
  assert.equal(living.keptFromRecipes([{ origin: 'recipe', items: [{ state: 'pending' }] }]), 0)
  const words = living.autoAskWords({ name: 'Living architecture · acme/api', agentName: 'GitHub architect' })
  assert.equal(words.title, 'Apply future updates automatically?')
  assert.match(words.body, /^GitHub architect keeps Living architecture · acme\/api up to date\. Yes: its next runs save their changes directly, and each run is one undo\./)
  const ask = ent('recipes/AutoApplyAsk.jsx')
  assert.match(ask, /<Button variant="contained" disableElevation autoFocus onClick=\{\(\) => answer\(true\)\}/, 'Yes is the default')
  assert.match(ask, /recipesApi\.update\(\{ instanceId: ask\.instanceId, applyMode: auto \? 'auto' : 'suggest' \}\)/)
  assert.match(ask, /recipesApi\.notesOn\(\{ shareId \}\)/)
  // closing it (Escape, a click outside) answers nothing: only Yes or Not now are saved
  assert.match(ask, /<Dialog open onClose=\{busy \? undefined : dismiss\}/)
  assert.doesNotMatch(ask, /onClose=\{[^}]*answer\(/)
  // asked on open too (a first build saved directly leaves nothing to keep)
  assert.doesNotMatch(ask, /if \(!shareId \|\| !canEdit \|\| !kept\)/)
  assert.match(ent('recipes/CanvasRecipes.jsx'), /<AutoApplyAsk slate=\{props\.slate\} canEdit=\{props\.canEdit\} \/>/)
  // a companion Living architecture keeps says so on its card, and waits for the first Keep instead of asking to be set up
  const card = ent('recipes/ProjectRecipes.jsx')
  assert.match(card, /instance\.state === 'draft' && canEdit && !instance\.companionOf && <Button/)
  // its Settings hide what Slatebox keeps for it (repository, folder, branch: its permission names them), and
  // the repo picker's hint knows whether the server has a GitHub App
  assert.match(card, /hidden=\{instance\.companionOf \? COMPANION_KEEPS : \[\]\}/)
  assert.match(card, /const COMPANION_KEEPS = \['repo', 'folder', 'branch'\]/)
  assert.match(card, /githubReady=\{githubReady\(manifest\)\}/)
  assert.match(ent('recipes/ConfigForm.jsx'), /configFields\(schema\)\.filter\(\(f\) => !hidden\.includes\(f\.key\)\)/)
  assert.match(card, /Starts once you keep Living architecture\\'s first diagrams\./)
})

test('Diagrams as code takes 1 to 40 slates in all (by hand and followed by role); the form and the server say the same', () => {
  const schema = { type: 'object', additionalProperties: false, required: ['repo'], 'x-slatebox-count': { fields: ['maps', 'followed'], min: 1, max: 40, message: 'Pick 1 to 40 slates to keep in the repository.' }, properties: { repo: { type: 'string' }, maps: { type: 'array' }, followed: { type: 'array', 'x-slatebox-picker': 'server' } } }
  assert.deepEqual(living.countProblem(schema, { repo: 'a/b' }), { message: 'Pick 1 to 40 slates to keep in the repository.', field: 'maps' })
  assert.equal(living.countProblem(schema, { repo: 'a/b', followed: [{}] }), null)
  assert.ok(living.countProblem(schema, { repo: 'a/b', maps: Array(30).fill({}), followed: Array(11).fill({}) }))
  assert.equal(validateConfig(schema, { repo: 'a/b' }).errors.maps, 'Pick 1 to 40 slates to keep in the repository.')
  assert.deepEqual(configFields(schema).map((f) => f.key), ['repo', 'maps'], 'the followed list is the server\'s')
})

test('a recipe built from words that opens a pull request: its permission row names exactly its repository, branch and file', () => {
  const instance = { _id: 'uc7Kq2', spec: { name: 'Platform overview', summary: 'x', write: [{ kind: 'github.pull_request', to: '{repo}', path: 'docs/architecture/overview.mmd', mode: 'approve' }], into: { name: 'Overview' }, make: { kind: 'graph', via: 'agent' }, when: { kind: 'manual' } } }
  const manifest = living.customManifestOf(instance)
  // its own branch, from its id: never shared with another recipe of the same name, the same after a rename
  assert.deepEqual(manifest.writes, [{ kind: 'github.pull_request', slot: 'repo', path: 'docs/architecture/overview.mmd', branch: 'slatebox/recipe-uc7Kq2' }])
  const [row] = permissionRows(manifest, { repo: ['acme/api'] }, [])
  assert.deepEqual(row.scope, { repos: ['acme/api'], branchPrefix: 'slatebox/recipe-uc7Kq2', paths: ['docs/architecture/overview.mmd'] })
  assert.equal(row.text, 'Open pull requests in acme/api from slatebox/recipe-uc7Kq2, changing only docs/architecture/overview.mmd')
})

// Dogfood 2026-11-30 (Living architecture set up on Slatebox's own repositories, on prod).

test('a draft\'s schedule is saved in the person\'s time zone, as the dialog says; Settings shows the zone it runs in', () => {
  const made = [{ kind: 'vendor', event: 'github.push' }, { kind: 'schedule', cron: '0 3 * * *', tz: 'UTC' }, { kind: 'manual' }]
  assert.deepEqual(living.draftTriggers(made, 'America/Puerto_Rico'), [{ kind: 'vendor', event: 'github.push' }, { kind: 'schedule', cron: '0 3 * * *', tz: 'America/Puerto_Rico' }, { kind: 'manual' }])
  assert.deepEqual(living.draftTriggers(null, 'America/Puerto_Rico'), [])
  assert.equal(living.scheduleZoneWords({ tz: 'America/Puerto_Rico' }, 'America/Puerto_Rico'), 'Times are in your time zone (America/Puerto_Rico).')
  assert.equal(living.scheduleZoneWords({ tz: 'UTC' }, 'America/Puerto_Rico'), 'Times are in UTC. Yours is America/Puerto_Rico.')
  const details = ent('recipes/ProjectRecipes.jsx')
  assert.match(details, /data-recipe-use-my-zone=""/)
  assert.match(details, /\(useMine && Boolean\(cron\)\)/, 'Use my time zone saves the same time in the person\'s zone')
  // Finish setting up opens the install wizard on the draft: it is told the person's zone too, so the schedule is not saved in UTC
  assert.match(details, /recipesApi\.install\.start\(\{ instanceId: d\._id \}\)\.then\(\(v\) => recipesApi\.install\.set\(\{ installId: v\.installId, patch: \{ tz: browserZone\(\) \} \}\)\)/)
})

test('a recipe just turned on says its first run is under way, never "No runs yet"', () => {
  const NOW_ = Date.parse('2026-11-30T18:00:00Z')
  assert.equal(living.runStatusLine({ state: 'active', lastRun: null }, NOW_), 'Its first run is starting…')
  assert.equal(living.runStatusLine({ state: 'active', running: true, lastRun: null }, NOW_), 'Its first run is under way…')
  assert.equal(living.runStatusLine({ state: 'active', running: true, lastRun: { at: '2026-11-30T17:58:00Z' } }, NOW_), 'Running now · last run 2 min ago')
  assert.equal(living.runStatusLine({ state: 'draft' }, NOW_), 'Not turned on yet')
  assert.equal(living.runStatusLine({ state: 'active', lastRun: { at: '2026-11-30T17:58:00Z', outcome: 'done', changed: 3 } }, NOW_), lastRunLine({ at: '2026-11-30T17:58:00Z', outcome: 'done', changed: 3 }, NOW_))
  assert.match(ent('recipes/ProjectRecipes.jsx'), /\{runStatusLine\(instance\)\}/)
  // the live list says whether a run holds the lock (running), never the lock itself
  const pub = read('enterprise/server/recipes/meteor.js')
  assert.match(pub, /running: Boolean\(lock\?\.runId\)/)
  assert.match(pub, /const \{ lock, \.\.\.rest \} = given/)
})

test('a recipe card\'s words stay inside the card', () => {
  // the card's layout lives in RecipeCardParts.jsx; scripts/recipe-card-overflow.test.mjs lays the tab out in a browser
  const parts = ent('recipes/RecipeCardParts.jsx')
  const article = parts.slice(parts.indexOf('const CARD_SX'), parts.indexOf('// Two lines'))
  assert.match(article, /gridTemplateColumns: 'minmax\(0, 1fr\)'/)
  assert.match(article, /minWidth: 0/)
  assert.match(article, /overflowWrap: 'anywhere'/)
  assert.match(parts, /<Typography component="dd" variant="caption" sx=\{\{ m: 0, minWidth: 0, overflowWrap: 'anywhere' \}\}>/)
  assert.match(parts, /minmax\(min\(300px, 100%\), 1fr\)/)
  assert.match(ent('recipes/ProjectRecipes.jsx'), /<RecipeCardFrame /)
})

// Sync to GitHub, on every recipe (enterprise/common/recipes/repo-sync.mjs; the components are drawn in
// scripts/recipe-repo-sync-ui.test.mjs): the rule that holds its step, the fix rows, the status lines and the words.
test('Sync to GitHub: its step waits only for a fine setting, the public-repository tick and the default-branch tick', async () => {
  const { manifestFor } = await import('../enterprise/common/recipes/catalog.mjs')
  const { defaultRepoSync } = await import('../enterprise/common/recipes/repo-sync.mjs')
  const m = manifestFor('linear-roadmap')
  const value = { ...defaultRepoSync(m, { name: 'Roadmap' }), on: true, repo: 'acme/web' }
  assert.equal(living.repoSyncBlocked({ value: { on: false }, manifest: m }), false, 'off never waits')
  assert.equal(living.repoSyncBlocked({ value, manifest: m, name: 'Roadmap' }), false)
  assert.equal(living.repoSyncBlocked({ value: { ...value, repo: null }, manifest: m }), true, 'a repository first')
  assert.equal(living.repoSyncBlocked({ value: { ...value, folder: '../etc/' }, manifest: m }), true, 'never a folder that climbs out')
  assert.equal(living.repoSyncBlocked({ value: { ...value, folder: '.github/' }, manifest: m }), true, 'never a hidden folder')
  const pub = { private: false, publicWarning: { privateSlates: 2 } }
  assert.equal(living.repoSyncBlocked({ value, manifest: m, check: pub }), true)
  assert.equal(living.repoSyncBlocked({ value, manifest: m, check: pub, confirmed: true }), false)
  assert.equal(living.repoSyncBlocked({ value, manifest: m, check: { private: false, publicWarning: null } }), false, 'a public repository with public slates only: nothing to confirm')
  assert.equal(living.repoSyncBlocked({ value: { ...value, mode: 'default_branch' }, manifest: m }), true)
  assert.equal(living.repoSyncBlocked({ value: { ...value, mode: 'default_branch' }, manifest: m, confirmedDefault: true }), false)
  assert.equal(living.repoSyncBlocked({ value: { ...value, mode: 'branch', branch: '' }, manifest: m }), true, 'a branch named first')
})

test('Sync to GitHub: fix rows, refusals, the last sync and shares-with, in words', () => {
  assert.deepEqual(living.repoCheckRows({ installed: false }).map((r) => r.code), ['github_not_installed'])
  assert.deepEqual(living.repoCheckRows({ installed: true, canWrite: false }).map((r) => [r.code, r.fix]), [['app_cannot_write', 'link']])
  assert.deepEqual(living.repoCheckRows({ installed: true, canWrite: true, branchProtected: true }).map((r) => [r.code, r.fix]), [['protected_branch', 'switchToPr']])
  assert.match(living.repoCheckRows({ installed: true, canWrite: true, folderTaken: { instanceId: 'x', name: 'Roadmap' } })[0].words, /^“Roadmap” already keeps that folder/)
  assert.deepEqual(living.repoCheckRows({ installed: true, canWrite: true }), [])
  // a refused call: the server's words, its fix, and the link it named
  const refused = { error: 'app_cannot_write', reason: 'Accept Slatebox’s updated permissions on GitHub.', details: { details: { fixUrl: 'https://github.com/settings/installations/9' } } }
  assert.deepEqual(living.repoSyncFix(refused), { code: 'app_cannot_write', words: 'Accept Slatebox’s updated permissions on GitHub.', fix: 'link', url: 'https://github.com/settings/installations/9' })
  assert.equal(living.repoSyncFix({ error: 'forbidden' }), null, 'not a sync refusal: no fix row')
  assert.match(recipeErrorWords({ error: 'folder_taken' }), /Pick another folder/)
  assert.equal(living.repoSyncLastLine(null), 'Not synced yet.')
  assert.equal(living.repoSyncLastLine({ at: NOW - 3 * 3600e3, pr: { number: 86, state: 'open' }, written: 1, held: [], waiting: ['a'] }, NOW), 'Last synced 3 h ago · pull request #86 · 1 file changed · 1 waiting for permission')
  assert.equal(living.repoSyncLastLine({ at: NOW - 60e3 * 5, commit: { sha: '1a2b3c4d5e' }, written: 0 }, NOW), 'Last synced 5 min ago · commit 1a2b3c4 · 0 files changed')
  assert.equal(living.sharesWithLine([{ name: 'Living architecture: infrastructure' }], { number: 86 }), 'Shares pull request #86 with Living architecture: infrastructure')
  assert.equal(living.sharesWithLine([]), '')
  assert.equal(living.repoSyncStateWords({ on: true, state: 'failing' }), 'Syncing failed')
  assert.equal(living.repoSyncStateWords({ on: false, state: 'ok' }), 'Not synced')
  assert.equal(living.publicConfirmWords('acme/api', 1), 'acme/api is public. Anyone on the internet will be able to read this slate, which only your team can see now.')
  assert.equal(living.publicConfirmWords('acme/api', 4), 'acme/api is public. Anyone on the internet will be able to read these 4 slates, including ones only your team can see now.')
  assert.equal(living.publicConfirmWords('acme/api', 4, 'github-infrastructure'), 'acme/api is public. Anyone on the internet will be able to read these 4 slates, including ones only your team can see now. With a cloud connected, the Runtime map and Drift are among them: what runs in your cloud.')
  assert.equal(living.publicConfirmWords('acme/api', 4, 'github-architecture'), living.publicConfirmWords('acme/api', 4), 'a recipe that reads no cloud says nothing of one')
  assert.equal(living.defaultBranchWarning('main'), 'Changes go straight to main with no review. Anyone watching main sees each update.')
  assert.deepEqual(living.repoSyncModeChoices('trunk').map((c) => c.label), ['Pull request', 'Commit to a branch', 'Commit to trunk'])
  assert.deepEqual(living.repoChoices([{ value: 'acme/web' }], { perRepo: true }).map((o) => o.label), ['Each repository it reads', 'acme/web'])
  assert.deepEqual(living.repoChoices([{ value: 'acme/web' }]).map((o) => o.value), ['acme/web'])
})

test('Sync to GitHub: the card line, the permission sentence, Turn on\'s words, and one-way files on a slate', async () => {
  const { syncingLine, turnOnWrites, stepHeading } = await import('../enterprise/client/recipes/install/wizardModel.mjs')
  const sync = { on: true, repo: 'acme/api', folder: 'docs/roadmap/', mode: 'pull_request', branch: 'slatebox/roadmap' }
  assert.equal(living.syncsToLine(sync), 'Syncs to acme/api docs/roadmap/, through a pull request you merge')
  assert.equal(living.syncsToLine({ ...sync, on: false }), '')
  assert.equal(living.syncsToLine({ ...sync, mode: 'branch', branch: 'docs-site' }), 'Syncs to acme/api docs/roadmap/, committed to docs-site')
  assert.equal(living.syncsToLine({ ...sync, repo: '@read', folder: 'docs/architecture/' }), 'Syncs to each repository it reads, in docs/architecture/, through a pull request you merge')
  assert.equal(living.repoSyncPermission(sync), 'Open one pull request in acme/api from slatebox/roadmap, changing only docs/roadmap/.')
  assert.equal(writePermissionText('github.commit', { repos: ['acme/api'], branch: 'docs-site', paths: ['docs/roadmap/**'] }), 'Commit to docs-site in acme/api, changing only docs/roadmap/**')
  assert.equal(writePermissionText('github.commit', { repos: ['acme/api'], branch: 'main', defaultBranch: true, paths: ['docs/roadmap/**'] }), 'Commit to main in acme/api (no review), changing only docs/roadmap/**')
  // Turn on says what it lets Slatebox write for any recipe with the sync on (it was Living architecture's keepInRepo only)
  assert.equal(turnOnWrites({ recipe: { install: { options: [] } }, repoSync: sync }), 'Turning it on lets Slatebox open one pull request in acme/api from slatebox/roadmap, changing only docs/roadmap/. You merge it. Take this back any time in its Settings.')
  assert.match(turnOnWrites({ recipe: { install: { options: [] } }, repoSync: { ...sync, mode: 'default_branch', branch: 'main' } }), /^Turning it on lets Slatebox commit to main in acme\/api \(no review\), changing only docs\/roadmap\/\. Take this back/)
  assert.equal(turnOnWrites({ recipe: { install: { options: [] } }, repoSync: { ...sync, on: false } }), null)
  assert.equal(turnOnWrites({ recipe: { install: { options: ['keepInRepo'] } }, options: { keepInRepo: true } }), null, 'the old option says nothing now: Sync to GitHub does')
  assert.match(syncingLine({ repoSync: sync }), /^Syncing to acme\/api docs\/roadmap\/, through a pull request you merge\./)
  assert.equal(syncingLine({ repoSync: null }), null)
  assert.equal(stepHeading('sync'), 'Sync to GitHub')
  // a board or document Slatebox keeps one way: its slate says the file and that edits are made here
  assert.equal(living.oneWayLine({ repo: 'acme/api', path: 'docs/roadmap/roadmap.md' }), 'Synced to acme/api docs/roadmap/roadmap.md, edit here')
  assert.equal(living.isOneWay({ kind: 'board' }), true)
  assert.equal(living.isOneWay({ kind: 'diagram' }), false)
  assert.equal(living.isOneWay({ repo: 'a/b', path: 'x.mmd' }), false, 'a hand-mapped diagram stays two-way')
  // the sync's permissions show under Changes outside Slatebox, not as the recipe's own rows
  const rows = living.repoSyncGrantRows([{ grantId: 'g', kind: 'github.pull_request', via: 'repoSync', describe: 'Open one pull request in acme/api' }, { grantId: 'h', kind: 'slack.post' }, { grantId: 'r', via: 'repoSync', kind: 'github.commit', revokedAt: new Date() }])
  assert.deepEqual(rows.map((r) => [r.grantId, r.text]), [['g', 'Open one pull request in acme/api']])
})

test('Sync to GitHub in the UI: every surface calls the actions by id, and the wizard step is wired', () => {
  const api = ent('recipes/recipesApi.js')
  for (const id of ['recipes.setRepoSync', 'recipes.checkRepoSync', 'recipes.repoSyncStatus']) assert.match(api, new RegExp(`call\\('${id.replace('.', '\\.')}'`), id)
  assert.match(ent('recipes/RepoSyncSettings.jsx'), /recipesApi\.checkRepoSync\(\{ repo, writeMode:/, 'the registry\'s own mode field is left alone')
  assert.match(ent('recipes/install/steps/Sync.jsx'), /set\(\{ repoSync: value, syncSeen: true/)
  assert.match(ent('recipes/SyncedWithRepo.jsx'), /isOneWay\(s\) \? oneWayLine\(s\) : syncedLine\(s\)/)
})
