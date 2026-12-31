// What goes on after a token's call has answered, and what waited for its turn: an address it was given, a seat in a live
// room, a task for the Slatebox agent, a job in the queue. Each keeps to the token's team, asked again each time.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/own-team-later.test.mjs
import './enterprise-resolve.mjs'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'
import { ownTeamWorld } from './own-team-world.mjs'

process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
const { Meteor, db } = meteor
Meteor.settings.public.baseUrl = 'https://slatebox.example'
Meteor.settings.teams = { multi: true }
Meteor.settings.slateboxAPI = { publicKey: 'pk', secretKey: 'sk' }
Meteor.settings.public.wsUrl = 'wss://relay.example'
globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ ok: true }), text: async () => 'ok' })
const { deps } = await import('../web/app/server/actions/mount.js')
const { principalFromToken } = await import('../web/app/server/actions/principal.mjs')
const { API_TOKEN_SCOPES } = await import('../web/app/server/api-token-core.mjs')
const { createViewHandler } = await import('../web/app/server/mcp/slate-view.mjs')
const { mcpViewsOf } = await import('../web/app/server/mcp/view-reads.js')
const { relaySeats } = await import('../web/app/server/common/relay-seats-meteor.js')
const { createRunQueue } = await import('../web/app/server/agents/queue.mjs')
const { createAgentTasks } = await import('../web/app/server/agents/agentTasks.mjs')
const { teammatePrincipal } = await import('../web/app/server/agents/teammate.mjs')
const { auditContext, withAuditContext, ownAuditContext } = await import('../web/app/server/audit/recorder.mjs')
const { keptTeam } = await import('../web/app/server/teams/own-team.mjs')
const { giveTokensTheirTeam } = await import('../web/app/server/migrations/token-teams-001.mjs')
const { slate, token, world } = ownTeamWorld({ meteor, principalFromToken, scopes: API_TOKEN_SCOPES })

const openTeam = (orgId) => db.users.updateOne({ _id: 'dee' }, { $set: { orgId } })
const leaveA = () => db.users.updateOne({ _id: 'dee' }, { $set: { orgId: 'B', teams: [{ orgId: 'B', via: 'invite' }] } })

async function viewed(raw) {
  const said = {}
  const res = { setHeader() {}, status(code) { said.status = code; return res }, json(body) { said.body = body; return res }, end: () => res }
  await createViewHandler({ ...mcpViewsOf(deps), minIntervalMs: 0 })({ method: 'GET', headers: { authorization: `Bearer ${raw}` } }, res)
  return said.status
}

test('the address of a view: good while its token\'s person is in the token\'s team, whichever they have open', async () => {
  await world()
  const made = async (tokenId, shareId) => (await deps.slateViews.mint({ userId: 'dee', tokenId, slateId: `_${shareId}`, shareId })).token
  const inA = await made('tokA', 'inA'), inB = await made('tokA', 'inB'), bInB = await made('tokB', 'inB')
  assert.equal(await viewed(inA), 200)
  assert.equal(await viewed(inB), 404)
  assert.equal(await viewed(bInB), 200)
  await openTeam('B')
  assert.equal(await viewed(inA), 200, 'another team open')
  assert.equal(await viewed(inB), 404)
  await leaveA()
  assert.equal(await viewed(inA), 404, 'they left the team')
  assert.equal(await viewed(bInB), 200)
})

test('the address of a file it made: the same', async () => {
  await world()
  const made = async (tokenId, shareId) => (await deps.exportFiles.put({ userId: 'dee', tokenId, shareId, fileName: 'plan.svg', mimeType: 'image/svg+xml', bytes: Buffer.from('<svg/>') })).ticket
  const got = async (ticket) => Boolean(await deps.exportFiles.get(ticket, 'plan.svg'))
  const inA = await made('tokA', 'inA'), inB = await made('tokA', 'inB'), own = await made(null, 'inB')
  assert.deepEqual([await got(inA), await got(inB), await got(own)], [true, false, true])
  await openTeam('B')
  assert.deepEqual([await got(inA), await got(inB)], [true, false])
  await leaveA()
  assert.deepEqual([await got(inA), await got(own)], [false, true])
})

test('a seat in a live room: the same', async () => {
  const over = async (tokenId, shareId, then) => {
    await world()
    const before = relaySeats.size().over
    assert.equal((await deps.relayLive.live({ userId: 'dee', tokenId, shareId })).code, 'ok')
    await then?.()
    await relaySeats.look()
    return relaySeats.size().over > before
  }
  assert.equal(await over('tokA', 'inA'), false)
  assert.equal(await over('tokA', 'inA', () => openTeam('B')), false, 'another team open')
  assert.equal(await over('tokA', 'inB'), true)
  assert.equal(await over(null, 'inB'), false, 'the person\'s own')
  assert.equal(await over('tokA', 'inA', leaveA), true, 'they left the team')
})

test('a task a token gave is done in its team, before and after a yes; one a person gave is theirs', async () => {
  await world()
  const tasks = createAgentTasks({ collection: db.agentTasks, newId: () => `t${Math.random()}` })
  const board = slate('inA', 'dee', { orgId: 'A' })
  const give = (who) => withAuditContext({ principal: who }, () => tasks.create({ slate: board, by: { userId: 'dee', label: 'Dee' }, text: 'Tidy it', assignee: 'slatebox' }))
  const by = { A: await give(token()), none: await give(token('none')), page: await give({ kind: 'user', userId: 'dee' }) }
  assert.deepEqual(Object.values(by).map((task) => keptTeam(teammatePrincipal(task, 'run'))), ['A', null, undefined])
  assert.equal('forTeam' in by.page, false)
  const stored = await db.agentTasks.findOne({ _id: by.A._id })
  assert.equal(keptTeam(teammatePrincipal(stored, 'later')), 'A', 'read again after a restart')
  const inTask = (task, fn) => ownAuditContext({ principal: teammatePrincipal(task, 'run') }, fn)
  const reads = (task, shareId) => inTask(task, async () => (await deps.authorizeTokenForSlate({ _id: `agent:slatebox:${task._id}`, userId: 'dee' }, shareId)).authorized)
  assert.deepEqual([await reads(stored, 'inA'), await reads(stored, 'inB'), await reads(by.page, 'inB')], [true, false, true])
  // whoever gives it again gives it as they are
  const slatebox = { userId: 'dee', key: 'slatebox', label: 'Slatebox agent', builtin: true }
  await tasks.claim('_inA', by.A._id, slatebox)
  const again = await withAuditContext({ principal: { kind: 'user', userId: 'dee' } }, () => tasks.handoff('_inA', by.A._id, slatebox, { to: 'slatebox', text: 'Go on' }))
  assert.equal(keptTeam(teammatePrincipal(again, 'run')), undefined)
})

test('two people\'s jobs in one queue: each runs as whoever asked for it', async () => {
  const queue = createRunQueue({ perPerson: 1, instance: 1, queued: 5 })
  const seen = []
  await new Promise((done) => {
    for (const userId of ['dee', 'bo', 'cy']) withAuditContext({ principal: { kind: 'user', userId } }, () => {
      queue.enqueue({ key: userId, owner: userId, work: async () => { await new Promise((r) => { setTimeout(r, 1) }); seen.push([userId, auditContext()?.principal?.userId]); if (seen.length === 3) done() } })
    })
  })
  assert.deepEqual(seen, [['dee', 'dee'], ['bo', 'bo'], ['cy', 'cy']])
})

test('tokens made in no team get their person\'s team once', async () => {
  await world()
  const all = async () => Object.fromEntries((await db.slateApiTokens.find({}).toArray()).map((row) => [row._id, row.orgId]))
  const more = [['bo1', 'bo', null], ['alone1', 'alone', null], ['ended', 'bo', null, 5], ['two', 'two', null], ['phone', 'bo', null]]
  await db.slateApiTokens.insertMany(more.map(([_id, userId, orgId, revokedAt = null]) => ({ _id, tokenHash: _id, userId, orgId, revokedAt, ...(_id === 'phone' && { kind: 'oauth', resource: 'https://slatebox.example/api/v1/viewer' }) })))
  await db.users.insertMany([{ _id: 'alone' }, { _id: 'two', orgId: null, teams: [{ orgId: 'A' }, { orgId: 'B' }] }])
  const io = { users: db.users, apiTokens: db.slateApiTokens, markers: db.systemSettings, log: {} }
  assert.deepEqual(await giveTokensTheirTeam(io), { tokens: 2 })
  assert.deepEqual(await all(), { tokA: 'A', tokB: 'B', tokNone: 'A', bo1: 'B', alone1: null, ended: null, two: null, phone: null }, 'in several: the one open; the phone app keeps to none')
  await db.users.updateOne({ _id: 'alone' }, { $set: { orgId: 'B', teams: [{ orgId: 'B' }] } })
  assert.equal(await giveTokensTheirTeam(io), null, 'once: a team joined later is not given')
  assert.equal((await all()).alone1, null)
})
