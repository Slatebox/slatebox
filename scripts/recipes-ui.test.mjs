// The recipes UI (design E): the project's Recipes tab, Add recipe (pick, connect, set up, preview,
// turn on), the run history, webhooks (secret shown once, test, delivery log), standing permissions
// (off by default, exact scope), the switches, and the "Maintained by" panel on a slate. The words
// and rules are pure (enterprise/client/recipes/recipesModel.mjs); the wiring is checked in source.
// Living architecture ready (2026-11-30): a fresh draft's switches show their defaults, the schedule
// is the recipe's own, a server without a GitHub App sends an admin to set it up and tells everyone
// else to ask, and "Apply future updates automatically?" is asked once after a Keep.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, readdirSync } from 'node:fs'
import {
  COMMON_EVENTS, CRON_PRESETS, RECIPES_OFF_COPY, addRecipeSteps, ago, canPause, canResume, configFields, connectKind, connectWords, cronWords, defaultConfig,
  defaultTriggers, deliveryRow, formatDuration, formatTokens, groupCatalog, hookEvents, hookUrlProblem, inboundCurlSample,
  instanceName, interceptPoints, lastRunLine, maintainedSummary, needsConnection, nextRunLine, optionalTriggers, outputsLine,
  permissionRows, previewSummary, recipeErrorWords, recipesAvailability, runRow, runsFor, selectedMaintained, stateChip, triggerWords,
  until, validateConfig, validateCron, writePermissionText,
} from '../enterprise/client/recipes/recipesModel.mjs'
import * as living from '../enterprise/client/recipes/recipesModel.mjs'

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

test('a new instance starts with the manifest’s default triggers and Run now; webhooks come later', () => {
  assert.deepEqual(defaultTriggers(architecture, 'Europe/Berlin'), [
    { kind: 'vendor', event: 'github.push', debounceMs: 120000 },
    { kind: 'schedule', cron: '0 3 * * *', tz: 'Europe/Berlin' },
    { kind: 'manual' },
  ])
  assert.deepEqual(defaultTriggers({ triggers: [{ kind: 'inbound' }] }), [{ kind: 'manual' }])
  assert.deepEqual(optionalTriggers(architecture).map((t) => t.label), ['On every push', 'Every day at 03:00'])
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

test('the add dialog skips Connect when the integration is connected', () => {
  // A new recipe starts from words (NEW_RECIPE_STEPS: describe, review); a draft in the project is finished in these steps.
  assert.deepEqual(addRecipeSteps(architecture).map((s) => s.id), ['configure', 'preview'])
  assert.deepEqual(addRecipeSteps({ ...architecture, connected: false }).map((s) => s.id), ['connect', 'configure', 'preview'])
  assert.deepEqual(addRecipeSteps({ integration: null }).map((s) => s.id), ['configure', 'preview'])
  assert.equal(needsConnection({ integration: 'slack' }), true)
  assert.equal(needsConnection({ integration: null }), false)
})

test('a recipe that needs sign-in: Sign in again until its integration is connected, then Resume (what its pause email says)', () => {
  const card = ent('recipes/ProjectRecipes.jsx')
  assert.match(card, /instance\.state === 'needs_sign_in' && mine && \(manifest\?\.connected\s*\? <Button size="small" disabled=\{busy\} data-recipe-resume-signed-in=\{instance\._id\} onClick=\{\(\) => act\(\(\) => recipesApi\.resume\(/)
  assert.match(card, /: <Button size="small" component=\{Link\} to="\/integrations">Sign in again<\/Button>\)\}/)
})

test('every recipe that needs an integration gets a one-click Connect (Slack and Google too)', () => {
  assert.equal(connectKind({ integration: 'linear' }), 'sign-in')
  assert.equal(connectKind({ integration: 'slack' }), 'sign-in')
  assert.equal(connectKind({ integration: 'google' }), 'google')
  assert.equal(connectKind({ integration: 'github' }), 'install')
  assert.equal(connectKind({ integration: null }), null)
  assert.equal(connectKind({ integration: 'other', connectUrl: 'https://example.com/connect' }), 'url')
  for (const integration of ['github', 'linear', 'slack', 'google']) {
    const words = connectWords({ integration, label: 'A recipe' })
    assert.ok(words.length > 20 && !/\bAI\b/.test(words), integration)
  }
  // Every integration a recipe on this server reads has a Connect path (none falls through to "not set up").
  const manifests = readdirSync(new URL('../enterprise/recipes/', import.meta.url)).filter((d) => !d.startsWith('_'))
    .map((d) => read(`enterprise/recipes/${d}/manifest.mjs`).match(/integration: '([a-z]+)'/)?.[1]).filter(Boolean)
  assert.ok(manifests.includes('slack') && manifests.includes('google'))
  for (const integration of manifests) assert.notEqual(connectKind({ integration }), null, integration)
  // The dialog wires each kind: Slatebox's sign-in for Linear and Slack, Google's own window for Google.
  const dialog = ent('recipes/AddRecipeDialog.jsx')
  assert.match(dialog, /const SIGN_INS = \{ linear: connectLinear, slack: connectSlack \}/)
  assert.match(dialog, /import \{ connectSlack \} from '\.\.\/slack'/)
  assert.match(dialog, /connectGoogle\(google\.clientId\)/)
  assert.match(dialog, /Meteor\.callAsync\('google\.status'/)
  assert.match(dialog, /preloadGoogle\(\)/, 'Google\'s script is loaded before the click, so its window opens inside it')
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
  assert.equal(row.undoable, true)
  assert.equal(row.log[0].when, '1 min ago')
  const skipped = runRow({ state: 'skipped', skippedReason: 'paused', trigger: { kind: 'schedule' } }, NOW)
  assert.equal(skipped.state, 'Skipped: paused')
  assert.equal(skipped.trigger, 'Schedule')
  assert.equal(skipped.undoable, false)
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

test('the slate panel: maintained notes per recipe, and the selected ones a recipe keeps', () => {
  const on = [
    { instanceId: 'i1', agentName: 'GitHub architect', ownerName: 'Ana Souza', noteIds: ['ga_1', 'ga_2', 'ga_3'] },
    { instanceId: 'i2', agentName: 'Decision log', ownerName: 'Bo', noteIds: [] },
  ]
  assert.deepEqual(maintainedSummary(on).map((s) => s.line), ['Maintained by GitHub architect · runs for Ana: 3 notes'])
  assert.deepEqual(selectedMaintained(on, ['ga_2', 'mine_1']), [{ instanceId: 'i1', agentName: 'GitHub architect', noteIds: ['ga_2'], line: 'Kept up to date by GitHub architect' }])
  assert.deepEqual(selectedMaintained(on, ['mine_1']), [])
  assert.deepEqual(maintainedSummary(null), [])
})

test('the first run’s preview in one line', () => {
  assert.equal(previewSummary({ slates: [{ counts: { notes: 30, connectors: 18 } }, { counts: { notes: 12, cards: 6 } }, { counts: {} }], tokens: { in: 9000, out: 3000 } }),
    'Makes 3 slates · 42 notes, 18 connectors, 6 cards · about 12k tokens a run')
  assert.equal(previewSummary({ slates: [] }), 'Makes 0 slates')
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

test('an instance’s default name says what it watches', () => {
  assert.equal(instanceName(architecture, { repos: ['acme/api'] }), 'Living architecture · acme/api')
  assert.equal(instanceName(architecture, { repos: ['a', 'b', 'c', 'd'] }), 'Living architecture · a, b +2')
  assert.equal(instanceName({ label: 'Sheet board' }, { files: [{ id: 'f', name: 'Org chart' }] }), 'Sheet board · Org chart')
  assert.equal(instanceName(architecture, {}), 'Living architecture')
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
    'notesOn', 'transfer', 'grant', 'revoke', 'hooks.list', 'hooks.add', 'hooks.remove', 'hooks.rotate', 'hooks.test', 'deliveries', 'admin.setEnabled']) {
    assert.match(api, new RegExp(`call\\('recipes\\.${id.replace('.', '\\.')}'`), id)
  }
  assert.match(api, /enterpriseSlots\.lockIfRefused\(error\)/)
})

test('add recipe: four steps, a preview that saves nothing, permissions off by default, Turn on activates', () => {
  const dialog = ent('recipes/AddRecipeDialog.jsx')
  assert.match(dialog, /recipesApi\.preview\(\{ instanceId: made\._id \}\)/)
  assert.match(dialog, /recipesApi\.activate\(\{ instanceId: instance\._id \}\)/)
  assert.match(dialog, /<SnapSlate slate=\{s\.slate\}/)
  assert.match(dialog, /<RecipePermissions /)
  assert.match(dialog, /Install Slatebox on GitHub/)
  assert.match(dialog, />Turn on</)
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
  assert.match(panel, /Make it mine/)
  assert.match(panel, /recipesApi\.makeMine\(\{ shareId, noteIds: entry\.noteIds \}\)/)
  assert.doesNotMatch(panel.replace(/\/\/.*$/gm, ""), /<svg|getBoundingClientRect|overlay/i, "no drawing of its own over the canvas")
})

test('recipe copy says agent not AI, US spelling, sentence case buttons', () => {
  for (const f of ['recipesModel.mjs', 'AddRecipeDialog.jsx', 'ConfigForm.jsx', 'ProjectRecipes.jsx', 'RecipeHooks.jsx', 'RecipeRuns.jsx',
    'RecipePermissions.jsx', 'RecipesAdmin.jsx', 'TeamRecipes.jsx', 'ProfileRecipes.jsx', 'MaintainedNotes.jsx']) {
    const src = ent('recipes/' + f)
    assert.doesNotMatch(src, /\bAI\b/, f)
    assert.doesNotMatch(src, /colour|organis|behaviour|licence|favourite/i, f)
    assert.doesNotMatch(src, />(Run Now|Add A Recipe|Turn On|Send Test|New Secret|Undo This Run|Make It Mine|Select Them)</, f)
  }
})

test('on a phone the Recipes tab is watched, not changed: no Add a recipe, Run now, Resume or options; Pause stays', () => {
  const src = ent('recipes/ProjectRecipes.jsx')
  assert.match(src, /import usePhoneView from '\/imports\/ui\/common\/usePhoneView'/)
  assert.match(src, /if \(state !== 'on' \|\| phone \|\| !atLeast\(role, 'editor'\)\) return null/)
  assert.match(src, /const canEdit = !phone && \(mine \|\| manager\)/)
  assert.match(src, /const editor = !phone && atLeast\(role, 'editor'\)/)
  assert.match(src, /canPause\(instance\.state\) && canStop && <Button/)
  assert.match(src, /canEdit=\{!phone && \(open\.instance\.ownerId/)
})

test('build your own recipe: describe first, its card, Try it, Turn on and Save to library; no catalog grid', async () => {
  const dialog = ent('recipes/AddRecipeDialog.jsx')
  assert.match(dialog, /recipesApi\.draft\(\{ words: asked, projectId \}\)/)
  assert.match(dialog, /RECIPE_CHIPS\.map/)
  assert.match(dialog, /to="\/library\?kind=recipe"/, 'Start from a recipe opens the library\'s recipes')
  assert.doesNotMatch(dialog, /groupCatalog|RecipeChoice/, 'the old catalog grid is gone')
  const card = ent('recipes/RecipeReviewCard.jsx')
  assert.match(card, /recipesApi\.preview\(\{ spec, config, projectId \}\)/, 'Try it previews the spec, nothing added')
  assert.match(card, /recipesApi\.create\(\{ projectId, recipeId: 'custom', spec, config \}\)/)
  assert.match(card, /recipesApi\.activate\(\{ instanceId: made\.recipe\.instanceId \}\)/)
  assert.match(card, /recipesApi\.draft\(\{ words: words\.trim\(\), spec/, 'Change it in words')
  assert.match(card, /Meteor\.callAsync\('library\.saveDraft', \{ kind: 'recipe'/)
  for (const words of ['>Try it<', 'Change it in words', 'Would post: ']) assert.ok(card.includes(words), words)
  const { AUDIENCE_CHOICES, NEW_RECIPE_STEPS, customManifestOf, updateLine } = await import('../enterprise/client/recipes/recipesModel.mjs')
  assert.deepEqual(AUDIENCE_CHOICES.map((c) => c.label), ['Just me', 'My team', 'Everyone (reviewed)'])
  assert.deepEqual(NEW_RECIPE_STEPS.map((s) => s.id), ['describe', 'review'])
  assert.equal(updateLine(3), 'Update available (version 3) · Review')
  const custom = customManifestOf({ spec: { name: 'Bugs', summary: 's', write: [{ kind: 'slack.post', to: '{channel}' }], make: { kind: 'board' }, into: { name: 'Bugs' } } })
  assert.deepEqual(custom.writes, [{ kind: 'slack.post', slot: 'channel' }])
  const { permissionRows } = await import('../enterprise/client/recipes/recipesModel.mjs')
  assert.deepEqual(permissionRows(custom, { channel: ['C0123ABCD45'] })[0].scope, { channels: ['C0123ABCD45'] }, 'its grant names the channel its slot picked')
  // the install sheet: a project, the person's own picks and connections, Try it then Turn on; its webhook shown once
  const sheet = ent('recipes/InstallRecipeSheet.jsx')
  assert.match(sheet, /Meteor\.callAsync\('library\.fork', \{ itemId: item\.id, projectId: target \}\)/)
  assert.match(sheet, /recipesApi\.hooks\.add\(\{ instanceId: added\.instanceId, direction: 'inbound' \}\)/)
  const { hookSnippets } = await import('../enterprise/client/recipes/InstallRecipeSheet.jsx').catch(() => ({ hookSnippets: null }))
  assert.ok(hookSnippets === null || hookSnippets('https://x', 's').length === 4)
  assert.match(sheet, /<WebhookShownOnce hook=\{hook\} \/>/)
  // the webhook, shown once, in one panel the sheet and a recipe built from words both use
  const once = ent('recipes/WebhookShownOnce.jsx')
  assert.match(once, /'curl'[\s\S]*'n8n'[\s\S]*'Zapier'[\s\S]*'Make'/)
  const reviewCard = ent('recipes/RecipeReviewCard.jsx')
  assert.match(reviewCard, /spec\.when\?\.kind === 'inbound'\) setHook\(await recipesApi\.hooks\.add\(\{ instanceId: made\.recipe\.instanceId, direction: 'inbound' \}\)\)/)
  assert.match(reviewCard, /<WebhookShownOnce hook=\{hook\} \/>/)
  // the row: Save to library, Share with my team, Make a copy in my project, Update available
  const row = ent('recipes/ProjectRecipes.jsx')
  for (const words of ['Save to library', 'Share with my team', 'Make a copy in my project']) assert.ok(row.includes(`>${words}<`), words)
  assert.match(row, /recipesApi\.copyTo\(\{ instanceId: instance\._id, projectId \}\)/)
  // the slots enterprise fills, and the MIT shells that render nothing elsewhere
  const index = ent('index.jsx')
  for (const slot of ['library.useRecipe', 'recipes.new', 'chat.recipeCard', 'slate.makeRecipe']) assert.match(index, new RegExp(`api\\.fill\\('${slot.replace('.', '\\.')}'`), slot)
  assert.match(read('web/app/imports/ui/components/recipes/RecipeCardSlot.jsx'), /<EnterpriseSlot name="chat\.recipeCard"/)
  assert.match(read('web/app/imports/ui/pages/LibraryItem.jsx'), /<EnterpriseSlot name="library\.useRecipe"/)
  assert.match(read('web/app/imports/ui/components/SlateMenu.jsx'), /<EnterpriseSlot name="slate\.makeRecipe"/)
  assert.match(read('web/app/imports/ui/SBRoutes.jsx'), /<Route path="\/recipes\/new" element=\{<NewRecipe \/>\} \/>/)
  // the library's recipe face and its tab
  const { kindTabsFor, recipeFace } = await import('../web/app/imports/ui/components/library/gallery/galleryCopy.mjs')
  assert.deepEqual(kindTabsFor().map((t) => t.id), [null, 'component', 'slate', 'presentation'])
  assert.equal(kindTabsFor({ recipes: true }).at(-1).label, 'Recipes')
  assert.equal(recipeFace({ preview: { integrations: ['linear', 'slack'], lines: ['Mondays 9:00', 'Open issues in Linear in Web', 'A Triage board, in lanes by status on a new slate, "Bugs"', 'The link to #eng in Slack. It asks you first'] } }), 'Reads Linear · Keeps a Triage board, in lanes by status · Posts to Slack (asks first)')
  for (const f of ['RecipeReviewCard.jsx', 'InstallRecipeSheet.jsx', 'NewRecipePanel.jsx', 'MakeRecipeMenuItem.jsx', 'ChatRecipeCard.jsx']) {
    const src = ent('recipes/' + f)
    assert.doesNotMatch(src, /\bAI\b/, f)
    assert.doesNotMatch(src, /colour|organis|behaviour|licence|favourite/i, f)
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
  const dialog = ent('recipes/AddRecipeDialog.jsx')
  assert.match(dialog, /setConfig\(withDefaults\(builtIn\?\.configSchema, draft\.config \|\| \{\}\)\)/)
  const form = ent('recipes/ConfigForm.jsx')
  assert.match(form, /checked=\{switchOn\(v, f\.default\)\}/)
  assert.match(form, /checked=\{switchOn\(group\[s\.key\], s\.default\)\}/)
})

test('no GitHub App on this server: an admin gets a straight link to set it up, everyone else is told to ask; no repo-picker hint that says otherwise', () => {
  assert.equal(living.GITHUB_APP_ADMIN_LINK, '/admin/ai?tab=integration-apps')
  assert.equal(living.notSetUpWords('github', { admin: false }), 'GitHub is not set up on this server yet. Ask your admin to set up GitHub for Slatebox.')
  assert.match(living.notSetUpWords('github', { admin: true }), /^GitHub is not set up on this server yet\. Create the server's GitHub App in one click/)
  assert.equal(living.githubReady({ integration: 'github', connected: false }), false)
  assert.equal(living.githubReady({ integration: 'github', connected: false, connectUrl: 'https://github.com/apps/slatebox/installations/new' }), true)
  assert.equal(living.githubReady({ integration: 'slack' }), true)
  assert.equal(living.emptyPickerHint('repos', { githubReady: false }), '', 'no "add some to the Slatebox app" when there is no app')
  assert.equal(living.emptyPickerHint('repos', { githubReady: true }), 'No repos yet: add some to the Slatebox app on GitHub.')
  const dialog = ent('recipes/AddRecipeDialog.jsx')
  assert.match(dialog, /const admin = useServerAdmin\(\)/)
  assert.match(dialog, /admin === true && manifest\.integration === 'github' && \(\s*<Button component=\{Link\} to=\{GITHUB_APP_ADMIN_LINK\}/)
  assert.match(dialog, /githubReady=\{githubReady\(current\)\}/)
  assert.doesNotMatch(dialog, /An admin adds it in the admin area, under Integration apps/)
  // the admin page opens on that tab (?tab=integration-apps)
  assert.match(read('web/app/imports/ui/pages/admin/ai/AIControl.jsx'), /id: 'integration-apps'/)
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
  assert.match(ent('recipes/AddRecipeDialog.jsx'), /onChange=\{\(cron\) => setTriggers\(\(had\) => withSchedule\(had, cron, tz\(\)\)\)\}/)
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
