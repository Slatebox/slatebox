// Slatebox Live's plan gating (enterprise/server/live/entitlement.mjs) and live.status / live.usage
// (status.mjs, actions.mjs): on Slatebox Cloud listening comes with Slatebox Pro and Business, a
// Business team pools its seats' minutes, and a person with both draws on Pro first; a self-hosted
// server has it for every signed-in account. Run with --import ./scripts/enterprise-resolve.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { liveAccess, emailConfirmed } from '../enterprise/server/live/entitlement.mjs'
import { createLiveStatus } from '../enterprise/server/live/status.mjs'
import { liveActions } from '../enterprise/server/live/actions.mjs'
import { createLiveUsageIo } from '../enterprise/server/live/store.mjs'
import { takeMinute, usageKeys } from '../enterprise/server/live/allowance.mjs'
import { liveConfig } from '../enterprise/live/config.mjs'
import { createMemoryCollection } from './fakes/mongo-memory.mjs'

const NOW = Date.parse('2026-11-29T12:00:00Z')
const DAY = 86400_000
const cloud = { public: { edition: 'cloud' } }
const selfHost = { public: { edition: 'self-host' } }
const confirmed = (extra = {}) => ({ _id: 'ana', emails: [{ address: 'ana@example.com', verified: true }], ...extra })
const pro = { status: 'active', currentPeriodEnd: NOW + 10 * DAY }
const team = (business, id = 'team1') => ({ _id: id, ...(business && { business }) })

test('a self-hosted server: every signed-in account may listen, confirmed or not; guests may not', () => {
  assert.deepEqual(liveAccess({ settings: selfHost, user: confirmed(), now: NOW }), { on: true, plan: 'self-host', pool: null })
  assert.deepEqual(liveAccess({ settings: {}, user: { _id: 'bo', emails: [{ address: 'bo@example.com', verified: false }] }, now: NOW }), { on: true, plan: 'self-host', pool: null }, 'a server with no mail never asks')
  assert.deepEqual(liveAccess({ settings: selfHost, user: { _id: 'g', isAnonymous: true }, now: NOW }), { on: false, code: 'needs-account' })
  assert.deepEqual(liveAccess({ settings: selfHost, user: null, now: NOW }), { on: false, code: 'needs-account' })
  assert.deepEqual(liveAccess({ settings: selfHost, user: confirmed({ isDisabled: true }), now: NOW }), { on: false, code: 'needs-account' })
})

test('Slatebox Cloud, free: off with needs-plan', () => {
  assert.deepEqual(liveAccess({ settings: cloud, user: confirmed(), now: NOW }), { on: false, code: 'needs-plan' })
  assert.deepEqual(liveAccess({ settings: cloud, user: confirmed({ orgId: 'team1' }), org: team(null), now: NOW }), { on: false, code: 'needs-plan' })
  // Pro that ended (past its period and the grace), or on a dispute hold, is free again
  assert.equal(liveAccess({ settings: cloud, user: confirmed({ pro: { status: 'active', currentPeriodEnd: NOW - 5 * DAY } }), now: NOW }).code, 'needs-plan')
  assert.equal(liveAccess({ settings: cloud, user: confirmed({ pro: { ...pro, hold: true } }), now: NOW }).code, 'needs-plan')
  assert.equal(liveAccess({ settings: cloud, user: confirmed({ pro: { status: 'canceled', currentPeriodEnd: NOW + DAY } }), now: NOW }).code, 'needs-plan')
})

test('Slatebox Cloud, Pro: on, its own minutes', () => {
  assert.deepEqual(liveAccess({ settings: cloud, user: confirmed({ pro }), now: NOW }), { on: true, plan: 'pro', pool: null })
  assert.deepEqual(liveAccess({ settings: cloud, user: confirmed({ pro: { status: 'trialing', currentPeriodEnd: NOW + DAY } }), now: NOW }).plan, 'pro')
})

test('Slatebox Cloud, Business: on, pooled over the seats paid for, else the joined members', () => {
  const user = confirmed({ orgId: 'team1' })
  assert.deepEqual(liveAccess({ settings: cloud, user, org: team({ status: 'active', members: 7 }), members: 3, now: NOW }), { on: true, plan: 'business', pool: { id: 'team1', members: 7 } })
  assert.deepEqual(liveAccess({ settings: cloud, user, org: team({ status: 'active' }), members: 3, now: NOW }), { on: true, plan: 'business', pool: { id: 'team1', members: 3 } }, 'a staff-written contract: the joined members')
  assert.deepEqual(liveAccess({ settings: cloud, user, org: team({ status: 'active', until: NOW + DAY }), now: NOW }).pool, { id: 'team1', members: 1 })
  // another team's membership is not this person's
  assert.equal(liveAccess({ settings: cloud, user, org: team({ status: 'active' }, 'team2'), now: NOW }).code, 'needs-plan')
})

test('Slatebox Cloud, a lapsed Business is off, and says it lapsed', () => {
  const user = confirmed({ orgId: 'team1' })
  assert.deepEqual(liveAccess({ settings: cloud, user, org: team({ status: 'active', until: NOW - 1 }), now: NOW }), { on: false, code: 'needs-plan', lapsed: true })
  assert.deepEqual(liveAccess({ settings: cloud, user, org: team({ status: 'canceled' }), now: NOW }), { on: false, code: 'needs-plan', lapsed: true })
})

test('Slatebox Cloud, Pro and Business together: Pro first, as the meter draws', () => {
  const access = liveAccess({ settings: cloud, user: confirmed({ orgId: 'team1', pro }), org: team({ status: 'active', members: 5 }), now: NOW })
  assert.deepEqual(access, { on: true, plan: 'pro', pool: null })
})

test('Slatebox Cloud refuses guests and unconfirmed addresses, whatever they hold', () => {
  assert.deepEqual(liveAccess({ settings: cloud, user: { _id: 'g', isAnonymous: true, pro }, now: NOW }), { on: false, code: 'needs-account' })
  const unconfirmed = { _id: 'bo', orgId: 'team1', emails: [{ address: 'bo@example.com', verified: false }], pro }
  assert.deepEqual(liveAccess({ settings: cloud, user: unconfirmed, org: team({ status: 'active' }), now: NOW }), { on: false, code: 'needs-confirmed-email' })
  assert.deepEqual(liveAccess({ settings: cloud, user: { _id: 'cy' }, now: NOW }), { on: false, code: 'needs-confirmed-email' })
  assert.equal(emailConfirmed(confirmed()), true)
  assert.equal(emailConfirmed({ emails: [{ address: 'x', verified: 'yes' }] }), false)
  // cloud passed explicitly wins over the settings' edition
  assert.equal(liveAccess({ settings: selfHost, cloud: true, user: confirmed(), now: NOW }).code, 'needs-plan')
})

// live.status for the four plan states, over the real usage io on an in-memory collection
function world({ users, orgs = {}, members = {}, cloudServer = true, stored = null, listenReady = true, canEdit = true }) {
  const io = createLiveUsageIo(createMemoryCollection('liveUsage'))
  const config = liveConfig({}, stored)
  const status = createLiveStatus({
    config: () => config,
    cloud: cloudServer,
    io,
    now: () => NOW,
    person: async (id) => {
      const user = users[id] || null
      return { user, org: user?.orgId ? orgs[user.orgId] || null : null, members: members[user?.orgId] || 1 }
    },
    listenReady: async () => listenReady,
    canEdit: async () => canEdit,
  })
  return { io, status, config }
}
const person = (userId) => ({ kind: 'person', userId })

test('live.status: self-host, free, Pro and Business', async () => {
  const users = {
    host: confirmed({ _id: 'host' }),
    free: confirmed({ _id: 'free' }),
    pro: confirmed({ _id: 'pro', pro }),
    biz: confirmed({ _id: 'biz', orgId: 'team1' }),
  }
  const orgs = { team1: team({ status: 'active', members: 4 }) }
  // invite: whether Slatebox can be invited into a Zoom meeting: on Cloud waiting on Zoom's review of
  // the app; on a self-hosted server off until its administrator sets Zoom up
  const zoom = { rtms: false, panel: false, import: true, invite: 'waiting', installUrl: null }

  const selfHosted = world({ users, cloudServer: false })
  assert.deepEqual(await selfHosted.status.status(person('host')), { available: true, zoom: { ...zoom, invite: 'off' }, plan: 'self-host', minutesLeft: null, minutesPerMonth: null })

  // the free try off (growth tick 31): a free account is told about the paid plans (the try's own tests are below)
  const { status, io, config } = world({ users, orgs, stored: { allowances: { tryMinutes: 0 } } })
  const free = await status.status(person('free'))
  assert.equal(free.available, false)
  assert.equal(free.code, 'needs-plan')
  assert.match(free.message, /part of Slatebox Pro and Business/)
  assert.deepEqual(free.zoom, zoom)

  const proStatus = await status.status(person('pro'))
  assert.deepEqual(proStatus, { available: true, zoom, plan: 'pro', minutesLeft: config.allowances.proMinutesPerMonth, minutesPerMonth: config.allowances.proMinutesPerMonth })

  const seats = 4 * config.allowances.businessMinutesPerSeatPerMonth
  await takeMinute(io, { key: usageKeys.org('team1', NOW), cap: seats, personKey: usageKeys.user('biz', NOW), minutes: 30, now: NOW })
  const biz = await status.status(person('biz'), { shareId: 'slate1' })
  assert.deepEqual(biz, { available: true, zoom, plan: 'business', minutesLeft: seats - 30, minutesPerMonth: seats, pool: { members: 4, minutesUsed: 30, yourMinutes: 30 } })

  const usage = await status.usage(person('biz'))
  assert.deepEqual(usage, { month: '2026-11', plan: 'business', metered: true, minutesPerMonth: seats, minutesUsed: 30, minutesLeft: seats - 30, yourMinutes: 30, members: 4 })
  assert.deepEqual(await status.usage(person('free')), { month: '2026-11', plan: null, metered: false, code: 'needs-plan' })
  assert.deepEqual(await selfHosted.status.usage(person('host')), { month: '2026-11', plan: 'self-host', metered: false })

  const guest = await status.status({ kind: 'guest', userId: 'nobody' })
  assert.equal(guest.code, 'needs-account')
})

test('live.status: why not, in order (turned off, edit access, hold, budget, minutes, provider)', async () => {
  const users = { pro: confirmed({ _id: 'pro', pro }) }
  assert.equal((await world({ users, stored: null, canEdit: false }).status.status(person('pro'), { shareId: 's' })).code, 'no-edit')
  assert.equal((await world({ users, canEdit: false }).status.status(person('pro'))).available, true, 'no slate named, no edit check')
  assert.equal((await world({ users, stored: { hold: 'new-sessions' } }).status.status(person('pro'))).code, 'held')
  assert.equal((await world({ users, stored: { allowances: { proMinutesPerMonth: 0 } } }).status.status(person('pro'))).code, 'allowance-off')
  assert.equal((await world({ users, listenReady: false }).status.status(person('pro'))).code, 'no-provider')
  const spent = world({ users })
  await spent.io.add(usageKeys.global(NOW), { micros: spent.config.dailyBudgetMicros }, NOW)
  const budget = await spent.status.status(person('pro'))
  assert.equal(budget.code, 'budget')
  assert.match(budget.message, /paused for today/)
  assert.equal(budget.plan, 'pro', 'what the person has is still said')
  const used = world({ users })
  await takeMinute(used.io, { key: usageKeys.user('pro', NOW), cap: used.config.allowances.proMinutesPerMonth, minutes: used.config.allowances.proMinutesPerMonth, now: NOW })
  const out = await used.status.status(person('pro'))
  assert.equal(out.code, 'allowance-used')
  assert.equal(out.minutesLeft, 0)
  const off = createLiveStatus({ config: () => liveConfig({ live: { enabled: false } }), cloud: true, io: used.io, person: async () => ({ user: users.pro }) })
  assert.equal((await off.status(person('pro'))).code, 'turned-off')
})

// Restated (agent parity, 2026-11-30): a person's agent reaches what they see of listening (live:read) and the after-call
// Zoom import (live:write) through /api/v1 too (scripts/live-agent-parity.test.mjs); every other action stays a person's, DDP only.
// Restated (conversational parity U4, 2026-12-04): live.startLink, the link that opens Listen to a call for the person
// to start (scripts/live-start-link.test.mjs), is an agent's read too.
const AGENT_LIVE = ['live.status', 'live.startLink', 'live.usage', 'live.zoom.importReady', 'live.zoom.meetings', 'live.zoom.import', 'live.transcript.get', 'live.sessions.list',
  // after the call (gap build W2.2): the slate's action items, sending them to a tracker, and its meeting history (scripts/live-tracked.test.mjs)
  'live.actions.list', 'live.actions.update', 'live.actions.push', 'live.history']
test('live.status and live.usage are registry reads, for people and guests (and their agents), with no activity log entry', async () => {
  const actions = liveActions(() => ({ status: async () => ({ available: false }), usage: async () => ({ month: 'm' }) }))
  // the writes: live.open (the listen socket's ticket, scripts/live-open.test.mjs), live.undo and
  // live.catchUp (the agent's updates, scripts/live-pipeline.test.mjs); the privacy and switches
  // actions (scripts/live-team-settings.test.mjs, live-admin.test.mjs, live-retention.test.mjs); Zoom's
  // side panel and after-call import (scripts/live-zoom-panel-model.test.mjs, live-zoom-import.test.mjs)
  assert.deepEqual(actions.map((a) => a.id), [
    'live.status', 'live.startLink', 'live.usage', 'live.open', 'live.undo', 'live.undoAll', 'live.instruct', 'live.optOut', 'live.catchUp',
    'live.zoom.prepare', 'live.zoom.state', 'live.zoom.stop', 'live.zoom.slates', 'live.zoom.importReady', 'live.zoom.meetings', 'live.zoom.import', 'live.zoom.signInCode', 'live.zoom.forget', 'live.zoom.pairings', 'live.zoom.unpair',
    'live.me.get', 'live.me.set', 'live.team.get', 'live.team.set', 'live.admin.get', 'live.admin.set', 'live.transcript.get', 'live.transcript.delete', 'live.sessions.list',
    'live.actions.list', 'live.actions.update', 'live.actions.push', 'live.history',
  ])
  // every one of them is for a person through DDP; the ones an agent reaches have an /api/v1 route too:
  // the Live reads and Zoom import (live:read / live:write), and listing and removing one's own Zoom
  // sign-ins (parity: an agent may end a pairing, never make one)
  const agentsToo = { 'live.zoom.pairings': ['GET', '/live/zoom/pairings', 'profile:read'], 'live.zoom.unpair': ['POST', '/live/zoom/pairings/remove', 'profile:write'] }
  for (const action of actions.slice(8)) {
    assert.ok(action.mounts.ddp, action.id)
    if (agentsToo[action.id]) {
      assert.deepEqual(action.principals, ['person', 'agent'], action.id)
      assert.deepEqual([action.mounts.http.method, action.mounts.http.path, action.scope], agentsToo[action.id], action.id)
    } else if (AGENT_LIVE.includes(action.id)) {
      assert.deepEqual(action.principals, ['person', 'agent'], action.id)
      assert.ok(action.mounts.http && /^live:(read|write)$/.test(action.scope), action.id)
    } else {
      assert.deepEqual(action.principals, ['person'], action.id)
      assert.ok(!action.mounts.http, action.id)
    }
  }
  assert.deepEqual(await actions[0].handler(person('ana'), { shareId: 's' }, {}), { status: 200, body: { available: false } })
  for (const id of ['live.status', 'live.usage']) {
    const action = actions.find((a) => a.id === id)
    assert.ok(action, id)
    assert.equal(action.kind, 'read')
    assert.deepEqual(action.principals, ['person', 'guest', 'agent'])
    assert.equal(action.scope, 'live:read', 'a token reads it with live:read')
    assert.equal(action.audit, null, 'a read keeps no activity log entry (the registry refuses one)')
  }
})

test('live.status on Cloud tells the upgrade notice which one action to offer a free account; a self-hosted server never does', async () => {
  const io = createLiveUsageIo(createMemoryCollection('liveUsage'))
  const free = confirmed()
  const asked = []
  const make = (cloudServer) => createLiveStatus({
    // the free try off (growth tick 31): the paid plans' notice straight away
    config: () => liveConfig({}, { allowances: { tryMinutes: 0 } }), cloud: cloudServer, settings: cloudServer ? cloud : selfHost, io, now: () => NOW,
    person: async () => ({ user: free, org: null, members: 1 }),
    gateOf: async ({ user }) => { asked.push(user._id); return { manager: false, onTeam: false, proOnSale: true } },
  })
  const said = await make(true).status({ kind: 'person', userId: 'ana' })
  assert.equal(said.code, 'needs-plan')
  // proMinutes (growth tick 45): the listening Pro includes a month, for the notice's price line (liveConfig's default)
  assert.deepEqual(said.gate, { manager: false, onTeam: false, proOnSale: true, proMinutes: 300 })
  assert.deepEqual(asked, ['ana'])
  const here = await make(false).status({ kind: 'person', userId: 'ana' })
  assert.equal(here.gate, undefined)
  assert.deepEqual(asked, ['ana'], 'never asked off Cloud')
})

test('education: a verified teacher or staff member listens on Cloud on their own month; paid Pro wins; a lapse asks to renew', () => {
  const teacher = confirmed({ education: { status: 'verified', expiresAt: NOW + 300 * DAY } })
  assert.deepEqual(liveAccess({ settings: cloud, user: teacher, now: NOW }), { on: true, plan: 'education', pool: null })
  assert.equal(liveAccess({ settings: cloud, user: { ...teacher, pro }, now: NOW }).plan, 'pro')
  assert.equal(liveAccess({ settings: cloud, user: { ...teacher, emails: [{ address: 'ana@example.com', verified: false }] }, now: NOW }).code, 'needs-confirmed-email')
  assert.deepEqual(liveAccess({ settings: cloud, user: confirmed({ education: { status: 'verified', expiresAt: NOW - 30 * DAY } }), now: NOW }), { on: false, code: 'needs-plan', educationLapsed: true })
  assert.deepEqual(liveAccess({ settings: cloud, user: confirmed({ education: { status: 'pending' } }), now: NOW }), { on: false, code: 'needs-plan' })
  assert.equal(liveAccess({ settings: selfHost, user: teacher, now: NOW }).plan, 'self-host')
})

test('a student account (Slatebox Classes) never has Slatebox Live, on any server, and is offered nothing', () => {
  const student = { _id: 's', emails: [{ address: 's@example.com', verified: true }], classroom: { student: true, ageBand: '13-17' }, pro: { status: 'active', currentPeriodEnd: NOW + 86_400_000 } }
  assert.deepEqual(liveAccess({ settings: selfHost, user: student, now: NOW }), { on: false, code: 'student' })
  assert.deepEqual(liveAccess({ settings: cloud, user: student, now: NOW }), { on: false, code: 'student' })
})
