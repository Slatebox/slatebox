// Every entry the code writes to the activity log (server/audit) is one the log keeps. The first test reads all of them from
// the source, so a new one with a name or a detail the log does not know fails here, not on a server; the others run the
// ones that were refused, through the recorder and the log's own rule (buildEntry). The course slates' entry is checked in
// scripts/learn-course-slate-play.test.mjs, the class cards' in scripts/roster-cards-before.test.mjs.
// Run with --import ./scripts/enterprise-resolve.mjs.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { placeActions } from '../enterprise/server/actions.mjs'
import { trainingEvidenceActions } from '../enterprise/server/learn/evidence-actions.mjs'
import { auditEntry } from '../enterprise/server/recipes/index.mjs'
import { reviewFeature as courseFeature } from '../web/app/server/actions/courses-publish.mjs'
import { reviewFeature } from '../web/app/server/actions/library-review.mjs'
import { createRegistry } from '../web/app/server/actions/registry.mjs'
import { ACTION_AUDIT } from '../web/app/server/audit/action-specs.mjs'
import { ACTOR_KINDS, AUDIT_ACTIONS, DETAIL_KEYS, TARGET_TYPES, VIAS, buildEntry, describeEntry } from '../web/app/server/audit/events.mjs'
import { audit, withAuditContext } from '../web/app/server/audit/recorder.mjs'
import { createJoinRequests } from '../web/app/server/join-requests/core.mjs'
import { FEATURE_ACTIONS } from '../web/app/imports/api/common/learn/public-course-model.mjs'
import { checkEntries } from './fixtures/log-entries.mjs'
import { repoSyncWorld } from './fixtures/recipes/repo-sync-world.mjs'
import { memoryCollection } from './fixtures/roster/memory-store.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
// What the same words (audit, record) write elsewhere. A new one that is not here goes red, so nothing is missed by forgetting it.
const OTHER_LOGS = [
  /^(ai|oauthClients|oauthIntegrations|connectors)\./, // the agents' settings and the apps' keys: their own log (ai.audit.list, server/ai-control)
  /^(canva|cloud|evidence|linear|microsoft|miro|vanta)\./, // the connectors' lines in the server's output (enterprise/server/meteor.js)
  /^(publication|tokensIn|tokensOut)$/, // counters (server/metrics, recipes/metering.mjs)
  /^(changed the update settings|cancelled the update request)$/, // the updates page's lines (server/updates)
]
// a service of its own with a table of its own, and courses, whose "records" are lessons
const NOT_OURS = ['/enterprise/team-addresses/', '/learn/library-courses/']
const RULE = { actions: AUDIT_ACTIONS, detailKeys: DETAIL_KEYS, targetTypes: TARGET_TYPES, actorKinds: ACTOR_KINDS, vias: VIAS, others: OTHER_LOGS, skip: NOT_OURS }

/** Runs fn with a log that keeps what the real one would. → { kept, refused: the lines the server's own log got } */
async function withLog(t, fn) {
  const kept = []
  const refused = []
  t.mock.method(console, 'error', (...line) => refused.push(line.join(' ')))
  audit.configure(async ({ address, ...entry }) => { kept.push(buildEntry({ scope: 't1', at: new Date(0), ...entry, actor: entry.actor || { kind: 'system' } })) })
  try {
    await fn()
  } finally {
    audit.configure(null)
    t.mock.restoreAll()
  }
  return { kept, refused, said: kept.map(describeEntry) }
}
const person = (scopes) => ({ kind: 'person', userId: 'ana', tokenId: null, tokenName: null, scopes })
/** The action as it is, its work left out: what the registry records of it. */
const registryOf = (definition, output) => createRegistry({
  actions: [{ ...definition, load: undefined, precheck: undefined, handler: async () => output }], scopes: [definition.scope], auditSpecs: ACTION_AUDIT, audit,
})

test('every place that writes to the activity log writes an entry the log keeps', () => {
  const { entries, problems, unread, handedOn } = checkEntries({ root: ROOT, dirs: ['web/app/server', 'web/app/imports', 'enterprise'], ...RULE })
  assert.deepEqual(problems, [], 'use a name of AUDIT_ACTIONS and details of DETAIL_KEYS (server/audit/events.mjs)')
  assert.deepEqual(unread, [], 'write the entry so that its name and details can be read from the source')
  // where the log is given an entry whose name comes from another file: there it is read. A new such place: see that its callers are.
  assert.deepEqual([...new Set(handedOn.map((line) => line.split(':')[0]))].sort(), [
    'enterprise/server/connect-hub/meteor.js', 'web/app/server/actions/registry.mjs', 'web/app/server/cloud-connect/meteor.js', 'web/app/server/scim/meteor.js', 'web/app/server/social-signin/connect.js',
  ])
  assert.ok(entries > 280, `${entries} entries were read`)
  assert.deepEqual(Object.keys(AUDIT_ACTIONS).filter((id) => OTHER_LOGS.some((one) => one.test(id))), [], 'no name of ours counts as another log\'s')
})

test('the reading itself: each way an entry can be wrong is found, a right one is not', () => {
  const { problems, unread, entries } = checkEntries({ root: ROOT, dirs: ['scripts/fixtures/log-entries-sample'], ...RULE })
  const short = (list) => list.map((line) => line.replace(/^.*:(\d+) /, '$1 '))
  assert.deepEqual(short(problems), [
    '6 slate.renamed: the log knows no detail "body"',
    '7 the log knows no "slate.painted"',
    '8 slate.renamed: no target is a "drawing"',
    '9 slate.renamed: an entry holds no "note"',
    '12 slate.deleted, slate.created: the log knows no detail "why"',
    '16 slate.edited: the log knows no detail "later"',
    '18 slate.copied: the log knows no detail "source_id"',
    '19 the log knows no "slate.framed"',
    '20 slate.purged: the log knows no detail "by"',
    '20 slate.restored: the log knows no detail "by"',
    '27 the log knows no "retro.painted"',
    '28 the log knows no "retro.closed"',
    '29 the log knows no "retro.sent"',
    '31 the log knows no "ai.keys.shown"',
    '36 the log knows no "retro.wrapped"',
    '38 the log knows no "retro.later"',
    '39 the log knows no "recipe.permision_granted"',
    '40 the log knows no "recipe.repo_sync_gone"',
    '40 an entry: the log knows no detail "on"',
    '41 the log knows no "slate.purgedd"',
    '44 slate.copied: the log knows no detail "why"',
    '45 slate.edited: the detail "count" is a list or an object',
    '45 slate.edited: the detail "from" is a list or an object',
    '46 slate.edited: nothing comes through "web"',
    '46 slate.edited: no actor is a "user"',
  ])
  assert.deepEqual(short(unread), ['23 slate.edited: its details, a name made while it runs (line 22)', '25 slate.purged: named where no entry was read'])
  assert.equal(entries, 23)
})

test('a request to join a team, approved or denied, is in the log', async (t) => {
  const requests = memoryCollection()
  const users = memoryCollection([{ _id: 'dev', orgId: null, emails: [{ address: 'dev@example.test' }] }, { _id: 'eva', orgId: null, emails: [{ address: 'eva@example.test' }] }])
  const organizations = memoryCollection([{ _id: 't1', name: 'Acme' }])
  let ids = 0
  const core = createJoinRequests({
    requests, users, organizations, newId: () => `r${(ids += 1)}`,
    io: {
      isManager: async (userId) => userId === 'ana', managersOf: async () => ['ana'], requiresSso: async () => false, notify: async () => {}, audit: (entry) => audit.record(entry),
      admit: async (one, orgId) => (await users.updateOne({ _id: one._id }, { $set: { orgId } })).modifiedCount === 1,
    },
  })
  const { kept, refused } = await withLog(t, async () => {
    assert.equal((await core.decide('ana', (await core.request('dev', 't1')).requestId, 'approve')).status, 'approved')
    assert.equal((await core.decide('ana', (await core.request('eva', 't1')).requestId, 'deny')).status, 'denied')
  })
  assert.deepEqual(refused, [])
  assert.deepEqual(kept.map((e) => [e.action, e.actor.userId, e.target.id]), [
    ['member.joinRequested', 'dev', 't1'], ['member.joinApproved', 'ana', 'dev'], ['member.joinRequested', 'eva', 't1'], ['member.joinDenied', 'ana', 'eva'],
  ])
})

for (const definition of [courseFeature, reviewFeature]) {
  test(`${definition.id}: what an administrator does with a published item is in the log, in its own words`, async (t) => {
    const registry = registryOf(definition, { itemId: 'item1', slug: 'solar-system', status: 'published', course: {} })
    const { refused, said } = await withLog(t, async () => {
      for (const action of FEATURE_ACTIONS) await registry.run(person([definition.scope]), definition.id, { itemId: 'item1', action })
    })
    assert.deepEqual(refused, [])
    assert.deepEqual(said, [
      'let search engines and agents list solar-system', 'made solar-system a staff pick', 'stopped search engines and agents from listing solar-system',
      'hid solar-system from the library', 'put solar-system back in the library', 'listed solar-system in the library', 'kept solar-system for people with its link',
    ])
  })
}

test('a recurring evidence send, set and stopped, is in the log', async (t) => {
  const definition = trainingEvidenceActions(() => ({})).find((one) => one.id === 'learn.evidence.schedule')
  const registry = registryOf(definition, { orgId: 't1', schedules: [] })
  const { kept, refused, said } = await withLog(t, async () => {
    await registry.run(person([definition.scope]), definition.id, { orgId: 't1', kind: 'training' })
    await registry.run(person([definition.scope]), definition.id, { orgId: 't1', remove: 's1' })
  })
  assert.deepEqual(refused, [])
  assert.deepEqual(said, ['set up a recurring evidence send', 'stopped a recurring evidence send'])
  assert.deepEqual(kept.map((e) => [e.action, e.details]), [
    ['integration.changed', { actionId: 'learn.evidence.schedule', kind: 'training', mode: 'evidence_set' }], ['integration.changed', { actionId: 'learn.evidence.schedule', mode: 'evidence_stopped' }],
  ])
})

test('Save to by name: a save is in the log, a look at what it would do leaves nothing, an agent\'s look too', async (t) => {
  const definition = placeActions(() => ({})).find((one) => one.id === 'places.saveTo')
  const registry = registryOf(definition, {})
  const agent = { kind: 'agent', userId: 'ana', tokenId: 'tok1', tokenName: 'CI bot', scopes: [definition.scope] }
  const { kept, refused } = await withLog(t, async () => {
    for (const who of [person([definition.scope]), agent]) {
      await registry.run(who, definition.id, { shareId: 'abc', to: 'Canva', check: true })
      await registry.run(who, definition.id, { shareId: 'abc', to: 'Canva' })
    }
  })
  assert.deepEqual(refused, [])
  assert.deepEqual(kept.map((e) => [e.action, e.actor.kind, e.slateId, e.details]), ['person', 'agent'].map((kind) => ['integration.proposed', kind, 'abc', { actionId: 'places.saveTo', source: 'Canva' }]))
})

test('a recipe\'s Sync to GitHub, turned on, confirmed and off, is in the log, with the agent that did it', async (t) => {
  const { w, made } = repoSyncWorld({ repoCheck: async () => ({ installed: true, installationId: '42', canRead: true, canWrite: true, private: false, defaultBranch: 'main', branchExists: false, branchProtected: false, security: {} }) })
  const a = await made('ana', { name: 'Map' })
  const claude = { kind: 'agent', userId: 'ana', tokenId: 't_ana', tokenName: 'Claude', scopes: ['recipes:read', 'recipes:write', 'recipes:grant'] }
  w.audits.splice(0)
  await w.service.setRepoSync(w.person('ana'), a, { repoSync: { on: true, repo: 'acme/web', folder: 'docs/a/' }, confirmPublic: true })
  await w.service.setRepoSync(claude, a, { repoSync: { on: false } })
  const { kept, refused, said } = await withLog(t, () => withAuditContext({ principal: claude, recorded: [], pending: [] }, async () => {
    for (const one of w.audits) if (one.action.startsWith('recipe.repo_sync')) await audit.record(auditEntry(one))
  }))
  assert.deepEqual(refused, [])
  assert.deepEqual(said, ['set Sync to GitHub for Map: pull requests in acme/web', 'agreed that Sync to GitHub for Map writes to a public repository: acme/web', 'turned off Sync to GitHub for Map'])
  assert.ok(kept.every((e) => e.actor.tokenId === 't_ana' && e.target.id === a), 'the entry names the agent and the recipe')
})

test('a school\'s request turned down with its domain blocked reads so', () => {
  const entry = { action: 'education.review.denied', details: { domain: 'mail.example', mode: 'blocked' } }
  assert.equal(describeEntry(buildEntry({ scope: 'server', at: new Date(0), via: 'app', actor: { kind: 'staff', userId: 'ana' }, ...entry })), 'turned down a request for free access for teachers and staff, and blocked mail.example')
})

test('an entry the log refuses never stops the action, and says so in one line: the entry and the field, never what it held', async (t) => {
  const { kept, refused } = await withLog(t, async () => {
    assert.equal(await audit.record({ action: 'slate.renamed', details: { from: 'Plan', body: 'Private words' }, target: { type: 'slate', id: 's1', name: 'Ana\'s plan' } }), null)
    assert.equal(await audit.record({ action: 'slate.painted' }), null)
    assert.equal(await audit.record({ action: 'slate.created', target: { type: 'slate', id: 'not an id, Ana' } }), null)
  })
  assert.deepEqual(kept, [])
  assert.deepEqual(refused, ['[audit] entry refused: slate.renamed, field details.body', '[audit] entry refused: slate.painted, field action', '[audit] entry refused: slate.created, field target.id'])
})
