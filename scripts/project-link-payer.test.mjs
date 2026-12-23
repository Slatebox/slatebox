// Voice and calls on a slate opened by its project's link cost what they cost on a single slate's link for the same thing:
// the same person's own allowance, the same refusal once it is used up, the same payer. Never the project's owner.
// The meter is the real one, as on Slatebox Cloud; the call provider and the voice model are this test's own.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/project-link-payer.test.mjs
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { after, beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

const rooms = createServer(async (req, res) => {
  let body = ''
  for await (const part of req) body += part
  const asked = body ? JSON.parse(body) : {}
  res.setHeader('content-type', 'application/json').end(JSON.stringify(
    req.url.endsWith('/meeting-tokens') ? { token: 'seat' } : { name: asked.name, privacy: 'private', url: `https://calls.example/${asked.name}`, total_count: 1 }))
})
await new Promise((done) => { rooms.listen(0, '127.0.0.1', done) })
after(() => { rooms.closeAllConnections(); rooms.close() })
meteor.Meteor.settings.daily = { apiKey: 'for-this-test-only', apiBase: `http://127.0.0.1:${rooms.address().port}/v1` }
meteor.Meteor.settings.metering = { enabled: true }
meteor.mock('server/cloud-lock-meteor', { cloudOn: () => true, paymentsOn: () => true, requireCloudLicense() {} })
meteor.mock('server/exec/meteor', { createMeteorExec: () => ({}), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })
await import('../web/app/server/methods/daily.js')
await import('../web/app/server/methods/slates.js')
await import('../web/app/server/voice/meteor.js')
const { aiSettings } = await import('../web/app/server/methods/ai/ai-settings.js')
const { meterOn } = await import('../web/app/server/metering/meteor.js')
const { installedMeter } = await import('../web/app/server/metering/context.mjs')
const { createVoiceMeter } = await import('../web/app/server/voice/meter.mjs')
const { voicePrice } = await import('../web/app/server/metering/prices.mjs')
const { projectsCore } = await import('../web/app/server/projects/meteor.js')
const { Meteor, db } = meteor
aiSettings.resolveFor = async () => ({ own: false, connection: { model: 'voice-model', baseUrl: 'http://127.0.0.1:9', apiKey: 'none' } })

const PRO = { status: 'active', currentPeriodEnd: Date.now() + 86_400_000 * 20 }
const owner = { kind: 'person', userId: 'owner', tokenId: null, scopes: [] }
const as = (userId) => ({ userId, connection: { id: `conn-${userId}`, clientAddress: '127.0.0.1' } })
const answer = async (userId, name, input) => { try { return { ok: await meteor.call(name, as(userId), input) } } catch (error) { return { error: error.error, reason: error.reason, details: error.details } } }

beforeEach(async () => {
  meteor.resetDb()
  await db.organizations.insertMany([{ _id: 'A', name: 'Team A' }, { _id: 'B', name: 'Team B' }])
  const member = (_id, orgId, more = {}) => ({ _id, orgId, isAnonymous: false, createdAt: new Date('2026-01-01'), teams: [{ orgId, via: 'invite' }], emails: [{ address: `${_id}@x.example`, verified: true }], profile: { firstName: _id }, ...more })
  await db.users.insertMany([member('owner', 'A', { isOrgOwner: true, pro: PRO }), member('eve', 'B'), { _id: 'gus', isAnonymous: true, profile: {} }])
  await db.permissions.insertOne({ _id: 'p1', userId: 'owner', orgId: 'A', claimId: 'admin' })
  await db.projects.insertOne({ _id: 'drive', rootId: 'drive', parentId: null, ownerId: 'owner', orgId: 'A', name: 'Launch' })
  const slate = (id, more, options) => ({ _id: id, shareId: `share-${id}`, userId: 'owner', orgId: 'A', sharingRevision: 1, nodes: [], ...more, options: { id, name: 'Plan', ...options } })
  await db.slates.insertMany([slate('inProject', { projectId: 'drive' }, { isPrivate: true }), slate('alone', {}, { isUnlisted: true })])
})

/** The same link on both: the project's, and the single slate's own. */
async function links(role, permission) {
  await projectsCore.share(owner, 'drive', { link: role })
  const { accessKey } = await db.projectAccess.findOne({ projectId: 'drive', kind: 'link' })
  await db.slateAccess.insertOne({ _id: 'link', slateId: 'alone', type: 'unlisted', userId: null, accessKey: 'share-alone', slateAccessPermissionId: permission })
  for (const who of ['eve', 'gus']) await meteor.call('slates.open', as(who), { shareId: 'share-inProject', projectKey: accessKey })
}
/** Asked on both slates: the answers, without what names the slate or the moment. */
async function both(userId, name, input, seen) {
  const out = []
  for (const id of ['alone', 'inProject']) out.push(await seen(await answer(userId, name, { shareId: `share-${id}`, ...input }), id))
  return out
}

for (const [role, permission] of [['commenter', 'COMMENT'], ['editor', 'EDIT']]) {
  test(`voice, ${role} link: a session is the person's own to have, and to pay`, async () => {
    assert.equal(meterOn(), true)
    await links(role, permission)
    const session = async (result, id) => {
      const ticket = await db.voiceTickets.findOne({ slateId: id })
      return { ...result, ok: Boolean(result.ok), ticket: ticket && { userId: ticket.userId, surface: ticket.surface } }
    }
    const [alone, inProject] = await both('eve', 'voice.open', { surface: 'voice.chat' }, session)
    assert.deepEqual(inProject, alone)
    // the project's owner has Pro and this person doesn't: the owner's doesn't count for them
    assert.deepEqual([alone.error, alone.ticket], ['pro-voice', null])
    await db.users.updateOne({ _id: 'eve' }, { $set: { pro: PRO } })
    const paid = await both('eve', 'voice.open', { surface: 'voice.chat' }, session)
    assert.deepEqual(paid.map(({ ok, ticket }) => [ok, ticket]), Array(2).fill([true, { userId: 'eve', surface: 'voice.chat' }]))
    // a minute of the session its ticket opens: on that person's account, nothing on the owner's
    const { ticket } = paid[1]
    const minute = createVoiceMeter({ meter: installedMeter(), metered: true, userId: ticket.userId, feature: 'voice-chat', sessionId: 'v1', model: 'voice-model', price: voicePrice('voice-model') })
    assert.deepEqual(await minute.start(), { ok: true })
    assert.ok((await minute.usage({ audioIn: 1000, audioOut: 1000 })).ok)
    const costs = (await db.meterEvents.find({}).toArray()).map(({ payerId, actorId, feature }) => [payerId, actorId, feature])
    assert.deepEqual(costs, [['eve', 'eve', 'voice-chat']])
    assert.equal(JSON.stringify(await db.meterTotals.find({}).toArray()).includes('owner'), false)
    assert.deepEqual(...await both('gus', 'voice.open', { surface: 'voice.chat' }, session), 'a guest')
  })

  test(`a call, ${role} link: whoever starts it pays, on the same route`, async () => {
    await links(role, permission)
    const call = async (result, id) => {
      const row = await db.huddleCalls.findOne({ shareId: `share-${id}` })
      await db.huddleCalls.deleteMany({})
      return { error: result.error ?? null, reason: result.reason ?? null, details: result.details ?? null, call: row && { starterId: row.starterId, payer: row.payer, route: row.route, provider: row.provider, metered: row.metered, mode: row.mode, participants: row.participants } }
    }
    const [alone, inProject] = await both('eve', 'daily.join', { mode: 'voice' }, call)
    assert.deepEqual(inProject, alone)
    assert.deepEqual([alone.call.payer, alone.call.route, alone.call.metered], [{ type: 'user', id: 'eve' }, 'free', true])
    assert.deepEqual(...await both('gus', 'daily.join', { mode: 'voice' }, call), 'a guest')
  })
}
