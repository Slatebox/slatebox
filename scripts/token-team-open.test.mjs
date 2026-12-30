// A token whose person has another of their teams open waits for its own: it is told which team to open, and does nothing
// until then. The real registry, tokens and team rules, on an in-memory database.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/token-team-open.test.mjs
import './enterprise-resolve.mjs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

const { Meteor, db } = meteor
Meteor.settings.public.baseUrl = 'https://slatebox.example'
Meteor.settings.teams = { multi: true }
const { buildClientManifest } = await import('../web/app/server/actions/client-render.mjs')
meteor.mock('server/exec/meteor', { createMeteorExec: ({ registry }) => ({ manifest: buildClientManifest(registry) }), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: () => null })
meteor.mock('server/common/rawMongoSearch', { default: async (collection, query) => collection.rawCollection().find(query).toArray() })
const { deps, registry } = await import('../web/app/server/actions/mount.js')
await import('../web/app/server/oauth/meteor.js')
const { createRegistry } = await import('../web/app/server/actions/registry.mjs')
const { principalFromToken } = await import('../web/app/server/actions/principal.mjs')
const { API_TOKEN_SCOPES } = await import('../web/app/server/api-token-core.mjs')
const { default: tokens } = await import('../web/app/server/api-token-auth.mjs')

const RAW = `sbx_${'a'.repeat(48)}`
// bo is in A and B; the token was made in A
async function world({ open = 'B', teams = ['A', 'B'], off = [], more = {} } = {}) {
  meteor.resetDb()
  await db.organizations.insertMany(['A', 'B', 'C'].map((_id) => ({ _id, name: `Team ${_id}` })))
  await db.users.insertOne({ _id: 'bo', orgId: open, teams: teams.map((orgId) => ({ orgId, via: 'invite', ...(off.includes(orgId) && { disabled: true }) })), isAnonymous: false, emails: [{ address: 'bo@x.example', verified: true }], profile: {} })
  await db.slates.insertOne({ _id: 'sheet', shareId: 'sharesheet', userId: 'bo', orgId: 'A', revision: 1, sharingRevision: 1, options: { name: 'Plan', isPublic: true }, nodes: [] })
  await db.slateApiTokens.insertOne({ _id: 'tok', tokenHash: createHash('sha256').update(RAW).digest('hex'), userId: 'bo', name: 'Outside', scopes: [...API_TOKEN_SCOPES], orgId: 'A', revokedAt: null, createdAt: 1, lastUsedAt: null, ...more })
}
const ask = (options) => tokens.authenticateApiRequest({ headers: { authorization: `Bearer ${RAW}` } }, options)
const everything = () => JSON.stringify(meteor.collections().map((one) => [...one.docs.values()]))
const said = (promise) => promise.then(() => 'went through', (error) => `${error.status} ${error.code}: ${error.message}`)
const WAITS = '409 team_switched: This token works in Team A. Open Team A in Slatebox, then ask again.'

test('every action a token can ask for is refused in the same words, and nothing is written', async () => {
  await world()
  const before = everything()
  const principal = principalFromToken(await ask({ waiting: true }))
  // the same actions without the hourly limit, and a book of answers nobody may write in
  const kept = []
  const all = createRegistry({ scopes: API_TOKEN_SCOPES, actions: registry.list(), deps, idempotency: { reserve: async (row) => { kept.push(row); return { state: 'reserved' } }, complete: async () => {}, release: async () => {} }, limiter: null })
  let asked = 0
  for (const action of registry.list().filter((one) => one.principals.includes('agent') && registry.turnedOn(one.id))) {
    const answer = await said(all.run(principal, action.id, { shareId: 'sharesheet' }, { idempotencyKey: `key-${action.id}`, confirm: true }))
    // (a permission or a person this token does not have is said first, as ever)
    if (/^403 (insufficient_scope|person_required|token_not_for_this)|^404 |^503 /.test(answer)) continue
    assert.equal(answer, WAITS, action.id)
    asked += 1
  }
  assert.ok(asked > 100, `${asked} asked`)
  assert.deepEqual(kept, [], 'the refusal is not kept as the answer')
  assert.equal(everything(), before, 'no row, no log line, no key, and the token is not marked as used')
})

test('its own team open again: it works, with the same token', async () => {
  await world({ open: 'A' })
  const principal = principalFromToken(await ask({ waiting: true }))
  assert.equal(principal.waits, undefined)
  assert.equal((await registry.run(principal, 'slates.get', { shareId: 'sharesheet' })).status, 200)
  assert.ok((await db.slateApiTokens.findOne({ _id: 'tok' })).lastUsedAt)
})

test('no team open is waiting too', async () => {
  await world({ open: null })
  assert.equal(await said(registry.run(principalFromToken(await ask({ waiting: true })), 'slates.get', { shareId: 'sharesheet' })), WAITS)
})

test('who left its team, or is turned off there, is nobody, and hears no team\'s name', async () => {
  for (const who of [{ teams: ['B'] }, { off: ['A'] }, { more: { revokedAt: 1 } }]) {
    await world(who)
    assert.equal(await ask({ waiting: true }), null)
  }
})

test('a door that does not ask lets nobody in', async () => {
  await world()
  assert.equal(await ask({}), null)
  assert.equal(await ask(), null)
  // the doors that do ask are those whose calls all go through the registry
  const at = new URL('../', import.meta.url)
  const doors = []
  for (const root of ['web/app/server', 'enterprise'])
    for (const file of readdirSync(new URL(root, at), { recursive: true }).filter((one) => /\.m?js$/.test(one) && !one.includes('node_modules'))) {
      const calls = readFileSync(new URL(`${root}/${file}`, at), 'utf8').match(/authenticateApiRequest\(req,[^\n]*/g) || []
      for (const call of calls) if (call.includes('waiting')) doors.push(`${root}/${file}`)
    }
  assert.deepEqual(doors.filter((file) => !file.endsWith('api-token-core.mjs')).sort(), ['web/app/server/actions/mount.js', 'web/app/server/mcp/meteor.js', 'web/app/server/mcp/meteor.js', 'web/app/server/mcp/meteor.js'])
  assert.match(readFileSync(new URL('web/app/server/actions/mount.js', at), 'utf8'), /if \(principal\?\.waits && principal\.firstParty\) return null/, 'the phone app signs in again')
})

test('a client that keeps asking is slowed, whichever way it asks', async () => {
  await world()
  const principal = principalFromToken(await ask({ waiting: true }))
  let left = 3
  const slow = createRegistry({ scopes: API_TOKEN_SCOPES, actions: registry.list(), deps, idempotency: null, limiter: { take: async () => ({ allowed: left-- > 0, resetSeconds: 60 }) } })
  const answers = []
  for (const way of [() => slow.run(principal, 'slates.get', { shareId: 'sharesheet' }), () => slow.reaches(principal, 'slates.applyOperations', { shareId: 'sharesheet' }), () => slow.mayStart(principal, 'slates.applyOperations', { shareId: 'sharesheet' }), () => slow.run(principal, 'slates.get', { shareId: 'sharesheet' }), () => slow.reaches(principal, 'slates.applyOperations', {}), () => slow.mayStart(principal, 'slates.applyOperations', {})]) answers.push((await said(way())).slice(0, 3))
  assert.deepEqual(answers, ['409', '409', '409', '429', '429', '429'])
})

test('a connected app reads "connection", and never that another team is open', async () => {
  await world()
  const app = { ...principalFromToken(await ask({ waiting: true })), oauth: true }
  assert.equal(await said(registry.run(app, 'slates.get', { shareId: 'sharesheet' })), WAITS.replace('token', 'connection'))
  assert.doesNotMatch(WAITS, /Team B|another/)
})
