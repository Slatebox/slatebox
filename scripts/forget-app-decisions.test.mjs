// A new place that keeps something because of a connected app cannot be added without deciding what happens to it when
// the app is disconnected (web/app/server/connections/forget.mjs, scripts/fixtures/connection-records.mjs).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { appSources, collectionsNamed } from './fakes/collections-named.mjs'
import { FORGOTTEN, HOLDS_NONE, STAYS } from './fixtures/connection-records.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const sources = appSources()
const named = collectionsNamed(sources)
const undecided = (names) => names.filter((name) => !FORGOTTEN.includes(name) && !(name in STAYS) && !HOLDS_NONE.includes(name))

test('every collection has a decision: forgotten, stays (and why), or holds no connection', () => {
  assert.ok(named.size > 250, `${named.size} collections found`)
  assert.deepEqual(undecided([...named.keys()]).map((name) => `${name} (${named.get(name)[0]})`), [], 'decide it in scripts/fixtures/connection-records.mjs')
  const listed = [...FORGOTTEN, ...Object.keys(STAYS), ...HOLDS_NONE]
  assert.deepEqual(listed.filter((name, i) => listed.indexOf(name) !== i), [], 'one decision each')
  assert.deepEqual(listed.filter((name) => !named.has(name)), [], 'a collection that is gone leaves the list')
  for (const [name, why] of Object.entries(STAYS)) assert.ok(why.length > 20, `${name} says why`)
})

test('a new collection is seen however it is made', () => {
  for (const code of ["export const Things = new Mongo.Collection('appThings')", "db.collection('appThings').insertOne({ tokenId })", "export const THING_COLLECTIONS = Object.freeze({ one: 'appThings' })", "const THING_COLLECTION = 'appThings'"]) {
    assert.deepEqual(undecided([...collectionsNamed(new Map([['web/app/server/new.js', code]])).keys()]), ['appThings'], code)
  }
})

test('what is listed as forgotten has a step that does it', () => {
  const steps = read('web/app/server/connections/forget.mjs') + read('enterprise/server/forget-app.mjs')
  const code = steps.split('\n').filter((line) => !/^\s*(\/\/|\*)/.test(line)).join('\n')
  for (const name of FORGOTTEN) assert.ok(code.includes(`'${name}'`), name)
  assert.match(read('enterprise/server/index.js'), /addForgetStep\(forgetAppInEnterprise\)/)
})

// Code that hands on the id of the connection it runs for. A file that starts to is looked at once: what it stores, and
// that forget.mjs knows it. → what it does with the id
const USES = {
  'enterprise/server/agent-policy/service.mjs': 'asks whether there is one',
  'enterprise/server/google/google.mjs': 'asks whether there is one',
  'enterprise/server/learn/evidence.mjs': 'learnEvidenceReports',
  'enterprise/server/live/slates.mjs': 'reads its own receipt',
  'enterprise/server/live/zoom/import.mjs': 'auditEvents',
  'enterprise/server/outside.mjs': 'asks whether there is one',
  'enterprise/server/recipes/meteor.js': 'reads its own receipt',
  'enterprise/server/recipes/repo-sync.mjs': 'recipeInstances',
  'enterprise/server/recipes/runner.mjs': 'reads slateEvents',
  'enterprise/server/service.mjs': 'placeHandoffs, auditEvents',
  'web/app/server/actions/agent-tasks.mjs': 'agentTasks',
  'web/app/server/actions/ai-schemas.mjs': 'aiControlAudit, aiPrompts',
  'web/app/server/actions/api-tokens-list.mjs': 'reads slateApiTokens',
  'web/app/server/actions/api-tokens-revoke.mjs': 'slateApiTokens',
  'web/app/server/actions/brand.mjs': 'asks whether the page itself calls',
  'web/app/server/actions/comments.mjs': 'agentTasks',
  'web/app/server/actions/component-add-op.mjs': 'slateOperationRuns',
  'web/app/server/actions/designs.mjs': 'asks whether there is one',
  'web/app/server/actions/ideas.mjs': 'agentTasks',
  'web/app/server/actions/learn-certificate-move.mjs': 'asks whether there is one',
  'web/app/server/actions/media.mjs': 'counts per person, in memory',
  'web/app/server/actions/pending-cards.mjs': 'pendingChatCards',
  'web/app/server/actions/presentations.mjs': 'slateOperationRuns',
  'web/app/server/actions/principal.mjs': 'the token as older code takes it',
  'web/app/server/actions/rate-limit.mjs': 'apiRateWindows',
  'web/app/server/actions/registry.mjs': 'apiIdempotencyRecords',
  'web/app/server/actions/slate-export.mjs': 'exportFiles',
  'web/app/server/actions/slate-import-core.mjs': 'slateOperationRuns',
  'web/app/server/actions/slate-live.mjs': 'relaySeats',
  'web/app/server/actions/slate-mermaid-export.mjs': 'a key in memory only',
  'web/app/server/actions/slate-operations.mjs': 'slateOperationRuns',
  'web/app/server/actions/slate-security.mjs': 'slateOperationRuns',
  'web/app/server/actions/slate-undo.mjs': 'slateOperationRuns',
  'web/app/server/actions/slate-view.mjs': 'mcpSlateViews',
  'web/app/server/actions/solids/shared.mjs': 'one caller at a time in the 3D worker, in memory',
  'web/app/server/actions/votes.mjs': 'agentTasks',
  'web/app/server/agent-policy/hooks.mjs': 'asks whether there is one',
  'web/app/server/agent-reach/usage-meteor.js': 'reads the app\'s name for agentClientDays',
  'web/app/server/agents/meteor.js': 'reads the app\'s name for agentFirstActions',
  'web/app/server/agents/teammate.mjs': 'execRuns of our own agent, under its task',
  'web/app/server/api-token-core.mjs': 'asks whether there is one, to read its team',
  'web/app/server/audit/recorder.mjs': 'auditEvents',
  'web/app/server/audit/service.mjs': 'asks whether there is one',
  'web/app/server/canva/send.mjs': 'exportFiles',
  'web/app/server/classroom/service.mjs': 'asks whether there is one',
  'web/app/server/connections/connection-id.mjs': 'what stamps it',
  'web/app/server/create-slate-api.mjs': 'slateOperationRuns, slateEvents',
  'web/app/server/exec/conversation.mjs': 'execRuns',
  'web/app/server/exec/gate.mjs': 'execConfirmations, execLocks',
  'web/app/server/exec/service.mjs': 'execRuns',
  'web/app/server/instance/account-summary.mjs': 'tells the app its own id',
  'web/app/server/learn/public-builder.mjs': 'courseDrafts, courseResources',
  'web/app/server/learn/slate-io.mjs': 'slateEvents',
  'web/app/server/mcp/endpoint.mjs': 'asks whether there is one',
  'web/app/server/mcp/meteor.js': 'slateApiTokens',
  'web/app/server/mcp/slate-sight.mjs': 'who was told how to draw, in memory for a while',
  'web/app/server/methods/canvas-conversation.js': 'execRuns',
  'web/app/server/presence/agentPresence.mjs': 'agentPresence',
  'web/app/server/projects/organize.mjs': 'projectReorgs',
  'web/app/server/scim/admin.mjs': 'a directory sync token, no app: tells the admin which one',
  'web/app/server/sharing/email-invites.mjs': 'slateEmailInvites',
  'web/app/server/slate-invite-api.mjs': 'slateOperationRuns',
  'web/app/server/slate-versions/core.mjs': 'slateOperationRuns',
  'web/app/server/teams/named-team.mjs': 'asks whether there is one',
  'web/app/server/teams/own-team.mjs': 'reads its own row, for the team it was made in',
  'web/app/server/teams/working-on-meteor.js': 'asks whether the page itself calls, or a token made in a team',
  'web/app/server/workshop-operation-api.mjs': 'slateOperationRuns, slateEvents',
}
const HANDS_ON = /\b(principal\??\.tokenId|madeThrough\(|connectionOf\(principal)|\btokenId: token\._id/

test('code that starts to hand on the connection it runs for says what it does with it', () => {
  const uses = [...sources].filter(([path, text]) => /^(web\/app|enterprise)\/server\//.test(path) && text.split('\n').some((line) => !/^\s*(\/\/|\*)/.test(line) && HANDS_ON.test(line))).map(([path]) => path).sort()
  assert.deepEqual(uses.filter((path) => !USES[path]), [], 'look at what it stores, then add it here')
  assert.deepEqual(Object.keys(USES).filter((path) => !uses.includes(path)), [], 'one that stopped leaves the list')
  const kept = new Set([...FORGOTTEN, ...Object.keys(STAYS)])
  for (const [path, words] of Object.entries(USES)) for (const [name] of words.matchAll(/\b[a-z]+[A-Z]\w+/g)) assert.ok(kept.has(name), `${path}: ${name}`)
})
