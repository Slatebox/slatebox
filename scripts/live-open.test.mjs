// live.open (enterprise/server/live/open.mjs, actions.mjs): the ticket for Slatebox Live's listen
// socket, and what the socket checks again at hello and each minute. Guests, tokens, people who
// may only read the slate and people with no rights on it are refused; an exhausted allowance says
// so in Cloud's words; a self-hosted server never names a plan. Run with --import ./scripts/enterprise-resolve.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createLiveOpen, createOpenLimiter, LiveError, nameOf, REASON_OF } from '../enterprise/server/live/open.mjs'
import { liveActions } from '../enterprise/server/live/actions.mjs'
import { createListenTickets, memoryTicketStore } from '../enterprise/server/live/tickets.mjs'
import { createLiveUsageIo } from '../enterprise/server/live/store.mjs'
import { takeMinute, usageKeys } from '../enterprise/server/live/allowance.mjs'
import { liveConfig } from '../enterprise/live/config.mjs'
import { CLOSING_REASONS } from '../enterprise/common/live/protocol.mjs'
import { createRegistry } from '../web/app/server/actions/registry.mjs'
import { createLiveSwitches } from '../enterprise/server/live/team-settings.mjs'
import { createLiveStatus } from '../enterprise/server/live/status.mjs'
// the scopes live.zoom.pairings and live.zoom.unpair need (an agent may list and remove Zoom sign-ins)
const LIVE_SCOPES = ['profile:read', 'profile:write', 'live:read', 'live:write']
import { createMemoryCollection } from './fakes/mongo-memory.mjs'

const NOW = Date.parse('2026-11-29T12:00:00Z')
// Tell the room was clicked a minute before Start
const TOLD = new Date(NOW - 60_000).toISOString()
const DAY = 86400_000
const cloudSettings = { public: { edition: 'cloud' } }
const confirmed = (id, extra = {}) => ({ _id: id, emails: [{ address: `${id}@example.com`, verified: true }], profile: { name: 'Ana Lopez' }, ...extra })
const pro = { status: 'active', currentPeriodEnd: NOW + 10 * DAY }
const person = (userId, kind = 'person') => ({ kind, userId, tokenId: null, tokenName: null, scopes: [] })

const USERS = {
  ana: confirmed('ana', { pro }),
  free: confirmed('free'),
  guest: { _id: 'guest', isAnonymous: true },
  biz: confirmed('biz', { orgId: 'team1' }),
}
const TEAMS = { team1: { _id: 'team1', business: { status: 'active', until: NOW + 20 * DAY, members: 2 } } }
// who may edit what: ana edits slate-1, reads slate-2 (a viewer), and has no rights on slate-3
const SLATES = {
  'slate-1': { _id: 'slate-1', shareId: 'share-1', orgId: 'team1' },
  'slate-2': { _id: 'slate-2', shareId: 'share-2', orgId: 'team1' },
  'slate-3': { _id: 'slate-3', shareId: 'share-3', orgId: 'team9' },
}
const EDITORS = { 'slate-1': ['ana', 'free', 'biz', 'guest'], 'slate-2': ['biz'], 'slate-3': [] }

// the free try off unless a test turns it on (growth tick 31: its own tests are in live-try.test.mjs)
function setup({ cloud = true, config = liveConfig({ live: { allowances: { tryMinutes: 0 } } }), resolve, openSessions = async () => 0, limiter, signedIn, switches } = {}) {
  const io = createLiveUsageIo(createMemoryCollection('liveUsage'))
  const tickets = createListenTickets({ store: memoryTicketStore(), now: () => NOW })
  const resolved = []
  const live = createLiveOpen({
    config: () => config,
    cloud,
    settings: cloud ? cloudSettings : {},
    io,
    person: async (userId) => {
      const user = USERS[userId] || null
      return { user, org: user?.orgId ? TEAMS[user.orgId] : null, members: 2 }
    },
    findSlate: async ({ slateId, shareId }) => (slateId ? SLATES[slateId] : Object.values(SLATES).find((s) => s.shareId === shareId)) || null,
    canEdit: async (userId, slate) => (EDITORS[slate._id] || []).includes(userId),
    resolveListen: async (args) => {
      resolved.push(args)
      if (resolve) return resolve(args)
      return { ref: 'service:deepgram', provider: 'deepgram', rules: { level: 'server' }, connection: { protocol: 'deepgram-listen', baseUrl: 'wss://api.deepgram.com/v1/listen', apiKey: 'dg-key', model: 'nova-3', auth: { style: 'header', name: 'Authorization', prefix: 'Token ' }, prices: null } }
    },
    tickets,
    openSessions,
    ...(limiter && { limiter }),
    ...(signedIn && { signedIn }),
    ...(switches && { switches }),
    now: () => NOW,
  })
  return { live, io, tickets, resolved }
}
const refusal = async (promise) => {
  try {
    await promise
  } catch (error) {
    assert.ok(error instanceof LiveError, error?.message)
    return error
  }
  assert.fail('not refused')
}

test('a person who may edit the slate gets a single-use ticket for /live/ws, bound to them, call.listen and the slate', async () => {
  const { live, tickets, resolved } = setup()
  const out = await live.open(person('ana'), { shareId: 'share-1', source: 'device', toldAt: TOLD })
  assert.equal(out.path, '/live/ws')
  assert.equal(out.v, 1)
  assert.equal(out.source, 'device')
  assert.equal(out.slateId, 'slate-1')
  assert.match(out.ticket, /^[A-Za-z0-9_-]{43}$/)
  assert.deepEqual(resolved, [{ userId: 'ana', forRequest: false }], 'no key is opened for a ticket')
  assert.deepEqual(await tickets.redeem(out.ticket), { userId: 'ana', surface: 'call.listen', slateId: 'slate-1', resume: null, toldAt: NOW - 60_000 }, 'the ticket carries when the room was told')
  assert.equal(out.toldAt, NOW - 60_000)
  assert.equal(await tickets.redeem(out.ticket), null, 'good once')
  assert.equal((await live.open(person('ana'), { slateId: 'slate-1', source: 'daily', toldAt: TOLD })).source, 'daily')
})

test('guests and tokens are refused: by the registry, and by the service itself', async () => {
  const { live } = setup()
  const registry = createRegistry({ actions: liveActions(() => ({ open: live.open })), scopes: ['slates:read', 'slates:write', ...LIVE_SCOPES], logFailure: () => {} })
  await assert.rejects(registry.run(person('guest', 'guest'), 'live.open', { shareId: 'share-1', source: 'device', toldAt: TOLD }), { status: 403, code: 'registration_required' })
  await assert.rejects(registry.run({ kind: 'agent', userId: 'ana', tokenId: 't1', tokenName: 'A token', scopes: ['slates:read', 'slates:write'] }, 'live.open', { shareId: 'share-1', source: 'device', toldAt: TOLD }), { status: 403, code: 'session_required' })
  const ok = await registry.run(person('ana'), 'live.open', { shareId: 'share-1', source: 'device', toldAt: TOLD })
  assert.equal(ok.body.path, '/live/ws')
  assert.equal(typeof ok.body.expiresAt, 'string')
  // the guest's anonymous account, reaching the service another way: needs an account
  const guest = await refusal(live.open(person('guest'), { shareId: 'share-1', source: 'device', toldAt: TOLD }))
  assert.equal(guest.code, 'needs-account')
  assert.match(guest.message, /Sign up or sign in/)
  assert.equal((await refusal(live.open(person('guest', 'guest'), { shareId: 'share-1', source: 'device', toldAt: TOLD }))).code, 'needs-account')
  // a refusal through the registry keeps its code and words
  const viaRegistry = await registry.run(person('free'), 'live.open', { shareId: 'share-1', source: 'device', toldAt: TOLD }).catch((error) => error)
  assert.equal(viaRegistry.status, 403)
  assert.equal(viaRegistry.code, 'needs-plan')
  assert.match(viaRegistry.message, /Pro and Business/)
})

test('read-only on the slate, or no rights on it at all, is refused: the agent saves as the person', async () => {
  const { live, tickets } = setup()
  const readOnly = await refusal(live.open(person('ana'), { slateId: 'slate-2', source: 'device', toldAt: TOLD }))
  assert.equal(readOnly.code, 'no-edit')
  assert.match(readOnly.message, /need to be able to edit this slate/)
  const none = await refusal(live.open(person('ana'), { slateId: 'slate-3', source: 'device', toldAt: TOLD }))
  assert.equal(none.code, 'no-edit')
  const missing = await refusal(live.open(person('ana'), { shareId: 'nope', source: 'device', toldAt: TOLD }))
  assert.equal(missing.code, 'no-edit')
  assert.equal(await tickets.redeem('x'.repeat(43)), null)
})

test('the month\'s minutes used up: refused in Cloud\'s words, Pro\'s own and a Business team\'s pooled', async () => {
  const { live, io } = setup()
  await takeMinute(io, { key: usageKeys.user('ana', NOW), cap: 600, minutes: 600, now: NOW })
  const used = await refusal(live.open(person('ana'), { shareId: 'share-1', source: 'device', toldAt: TOLD }))
  assert.equal(used.code, 'allowance-used')
  assert.equal(used.message, 'This month\'s listening minutes are used up. They come back on the 1st.')
  // a Business team: 1,200 minutes a seat, 2 seats
  await takeMinute(io, { key: usageKeys.org('team1', NOW), cap: 2400, minutes: 2400, now: NOW })
  const pooled = await refusal(live.open(person('biz'), { shareId: 'share-1', source: 'device', toldAt: TOLD }))
  assert.equal(pooled.code, 'allowance-used')
  assert.match(pooled.message, /team's listening minutes/)
  // an allowance turned off (0 minutes for Pro)
  const off = setup({ config: liveConfig({ live: { allowances: { proMinutesPerMonth: 0 } } }) })
  assert.equal((await refusal(off.live.open(person('ana'), { shareId: 'share-1', source: 'device', toldAt: TOLD }))).code, 'allowance-off')
  // a free account: the upgrade words
  const free = await refusal(live.open(person('free'), { shareId: 'share-1', source: 'device', toldAt: TOLD }))
  assert.equal(free.code, 'needs-plan')
  assert.match(free.message, /Upgrade/)
})

test('the hold, the day\'s budget, the off switch and a missing provider each say why', async () => {
  const held = setup({ config: liveConfig({ live: { hold: 'new-sessions' } }) })
  assert.equal((await refusal(held.live.open(person('ana'), { shareId: 'share-1', source: 'device', toldAt: TOLD }))).code, 'held')
  const budget = setup({ config: liveConfig({ live: { dailyBudgetMicros: 0 } }) })
  assert.equal((await refusal(budget.live.open(person('ana'), { shareId: 'share-1', source: 'device', toldAt: TOLD }))).code, 'budget')
  const off = setup({ config: liveConfig({ live: { enabled: false } }) })
  assert.equal((await refusal(off.live.open(person('ana'), { shareId: 'share-1', source: 'device', toldAt: TOLD }))).code, 'turned-off')
  const none = setup({ resolve: () => ({ ref: 'builtin', connection: null, error: 'No listening model' }) })
  const err = await refusal(none.live.open(person('ana'), { shareId: 'share-1', source: 'device', toldAt: TOLD }))
  assert.equal(err.code, 'no-provider')
  assert.equal(err.status, 503)
  const disabled = setup({ resolve: () => ({ disabled: true, message: 'Turned off by your administrator.' }) })
  const said = await refusal(disabled.live.open(person('ana'), { shareId: 'share-1', source: 'device', toldAt: TOLD }))
  assert.equal(said.code, 'turned-off')
  assert.equal(said.message, 'Turned off by your administrator.')
})

test('one session per person (another tab), a limit on asking, and only well-formed input', async () => {
  const busy = setup({ openSessions: async () => 1 })
  const another = await refusal(busy.live.open(person('ana'), { shareId: 'share-1', source: 'device', toldAt: TOLD }))
  assert.equal(another.code, 'busy')
  assert.match(another.message, /another tab or window/)
  const limited = setup({ limiter: createOpenLimiter({ count: 2, perMs: 60_000, now: () => NOW }) })
  await limited.live.open(person('ana'), { shareId: 'share-1', source: 'device', toldAt: TOLD })
  await limited.live.open(person('ana'), { shareId: 'share-1', source: 'device', toldAt: TOLD })
  assert.equal((await refusal(limited.live.open(person('ana'), { shareId: 'share-1', source: 'device', toldAt: TOLD }))).status, 429)
  const { live } = setup()
  for (const input of [{ source: 'device' }, { slateId: 'slate-1', shareId: 'share-1', source: 'device' }, { slateId: 'slate 1', source: 'device' }, { slateId: 'slate-1', source: 'zoom.rtms' }]) {
    assert.equal((await refusal(live.open(person('ana'), input))).code, 'invalid', JSON.stringify(input))
  }
})

test('a self-hosted server: every signed-in account with edit rights, no plan named anywhere', async () => {
  const { live } = setup({ cloud: false })
  assert.equal((await live.open(person('free'), { shareId: 'share-1', source: 'device', toldAt: TOLD })).path, '/live/ws')
  const readOnly = await refusal(live.open(person('ana'), { slateId: 'slate-2', source: 'device', toldAt: TOLD }))
  assert.equal(readOnly.code, 'no-edit')
  const none = setup({ cloud: false, resolve: () => ({ connection: null, error: 'x' }) })
  const err = await refusal(none.live.open(person('free'), { shareId: 'share-1', source: 'device', toldAt: TOLD }))
  assert.match(err.message, /A server administrator chooses one/)
  assert.doesNotMatch(err.message, /Pro|Business|price|\$/)
})

test('at hello: everything again, with the key opened now; each refusal ends the session with its reason', async () => {
  const { live, resolved } = setup()
  const prepared = await live.prepare({ userId: 'ana', surface: 'call.listen', slateId: 'slate-1', resume: null })
  assert.deepEqual(resolved.at(-1), { userId: 'ana', forRequest: true })
  assert.equal(prepared.protocol, 'deepgram-listen')
  assert.deepEqual(prepared.connection, { baseUrl: 'wss://api.deepgram.com/v1/listen', apiKey: 'dg-key', model: 'nova-3', auth: { style: 'header', name: 'Authorization', prefix: 'Token ' } })
  assert.equal(prepared.plan, 'pro')
  assert.equal(prepared.allowance.key, usageKeys.user('ana', NOW))
  assert.equal(prepared.price.perMinute, 0.0077)
  assert.deepEqual(prepared.slate, { id: 'slate-1', shareId: 'share-1' })
  assert.equal(prepared.starterName, 'Ana Lopez')
  assert.equal(prepared.provider, 'deepgram')
  assert.deepEqual(await live.prepare({ userId: 'free', surface: 'call.listen', slateId: 'slate-1' }), { error: 'plan', code: 'needs-plan', plan: null })
  assert.equal((await live.prepare({ userId: 'ana', surface: 'call.listen', slateId: 'slate-2' })).error, 'blocked')
  assert.equal((await live.prepare({ userId: 'ana', surface: 'voice.chat', slateId: 'slate-1' })).error, 'denied')
  for (const reason of Object.values(REASON_OF)) assert.ok(CLOSING_REASONS.includes(reason), reason)
  // each minute: signed out, a lapsed plan, edit rights gone
  assert.equal(await live.allowed({ userId: 'ana', slateId: 'slate-1' }), null)
  assert.equal((await live.allowed({ userId: 'ana', slateId: 'slate-3' })).reason, 'blocked')
  assert.equal((await live.allowed({ userId: 'free', slateId: 'slate-1' })).reason, 'plan')
  const out = setup({ signedIn: async () => false })
  const signedOut = await out.live.allowed({ userId: 'ana', slateId: 'slate-1' })
  assert.equal(signedOut.reason, 'denied')
  assert.match(signedOut.message, /signed out/)
  assert.equal(nameOf({ profile: { firstName: 'Bo', lastName: 'Chen' } }), 'Bo Chen')
  assert.equal(nameOf({}), null)
})

test('live.open is a person\'s write on DDP only, whose activity log entry is the session\'s own at hello', () => {
  const action = liveActions(() => ({})).find((a) => a.id === 'live.open')
  assert.equal(action.kind, 'write')
  assert.deepEqual(action.principals, ['person'])
  assert.ok(!action.mounts.http)
  assert.equal(action.changesNoSlate, true)
  assert.match(action.audit.inside, /live\.session\.started at hello/)
})

test('Tell the room comes first: no ticket without toldAt, and only a recent one (after the plan is checked)', async () => {
  const { live } = setup()
  const untold = await refusal(live.open(person('ana'), { shareId: 'share-1', source: 'device' }))
  assert.equal(untold.code, 'not-told')
  assert.equal(untold.status, 400)
  assert.match(untold.message, /Tell the room first/)
  assert.equal((await refusal(live.open(person('ana'), { shareId: 'share-1', source: 'device', toldAt: new Date(NOW - 3 * 3600_000).toISOString() }))).code, 'not-told', 'hours ago')
  assert.equal((await refusal(live.open(person('ana'), { shareId: 'share-1', source: 'device', toldAt: new Date(NOW + 3600_000).toISOString() }))).code, 'not-told', 'ahead of the clock')
  assert.equal((await refusal(live.open(person('ana'), { shareId: 'share-1', source: 'device', toldAt: 'yesterday-ish' }))).code, 'invalid')
  // a free Cloud account hears about the plan, not about telling the room
  assert.equal((await refusal(live.open(person('free'), { shareId: 'share-1', source: 'device' }))).code, 'needs-plan')
  // a meeting link is an http(s) address
  assert.equal((await refusal(live.open(person('ana'), { shareId: 'share-1', source: 'device', toldAt: TOLD, meetingLink: 'javascript:alert(1)' }))).code, 'invalid')
  assert.equal((await live.open(person('ana'), { shareId: 'share-1', source: 'device', toldAt: TOLD, meetingLink: 'https://meet.google.com/abc-defg-hij' })).path, '/live/ws')
})

test('a student account and somebody in a class: neither starts listening, comes in with a ticket, nor goes on, whatever plan, team or teacher is behind them', async () => {
  const words = 'Outside apps are off on class slates.'
  let inClass = true
  const switches = createLiveSwitches({ teamOf: async () => null, isTeamAdmin: async () => true, config: () => liveConfig({}), appsRefusal: async ({ userId, where }) => (inClass && userId !== 'biz' && where.slateId === 'slate-1' ? words : null) }).switches
  const { live, tickets } = setup({ switches })
  const ask = (userId) => live.open(person(userId), { shareId: 'share-1', source: 'device', toldAt: TOLD })
  const bound = (userId) => ({ userId, surface: 'call.listen', slateId: 'slate-1', toldAt: NOW })
  // somebody in the class, with Pro of their own, on the class's slate (ana); their teacher as before (biz, a paid team)
  const refused = await refusal(ask('ana'))
  assert.deepEqual([refused.code, refused.message], ['turned-off', words])
  assert.deepEqual(await live.prepare(bound('ana')), { error: 'blocked', code: 'turned-off', message: words, plan: 'pro' })
  assert.deepEqual(await live.allowed(bound('ana')), { reason: 'blocked', code: 'turned-off', message: words })
  assert.equal((await refusal(live.vet(person('ana'), { shareId: 'share-1' }))).message, words, 'by Zoom')
  // a past meeting only comes in
  assert.equal((await live.vet(person('ana'), { shareId: 'share-1', listen: false })).slate._id, 'slate-1')
  assert.ok((await ask('biz')).ticket)
  assert.equal(await live.allowed(bound('biz')), null)
  inClass = false
  assert.ok((await ask('ana')).ticket, 'no class\'s slate')
  // the button is not there (listenButtonState hides turned-off), and an agent that asks is told why
  const status = createLiveStatus({ config: () => liveConfig({}), cloud: true, settings: cloudSettings, io: createLiveUsageIo(createMemoryCollection('u')), person: async (id) => ({ user: USERS[id], org: null, members: 1 }), findSlate: async () => SLATES['slate-1'], switches, now: () => NOW })
  inClass = true
  const shown = await status.status(person('ana'), { shareId: 'share-1' })
  assert.deepEqual([shown.available, shown.code, shown.message], [false, 'turned-off', words])
  // a student account: with Pro, in a team that pays, or its teacher's own; and one whose account became a student's meanwhile
  inClass = false
  const late = await ask('ana')
  for (const as of [{ pro }, { orgId: 'team1' }, { education: { status: 'verified', until: NOW + DAY } }]) {
    USERS.sam = confirmed('sam', { ...as, classroom: { student: true, ageBand: '13-17' } })
    EDITORS['slate-1'].push('sam')
    assert.equal((await refusal(ask('sam'))).code, 'student')
    assert.equal((await live.prepare(bound('sam'))).code, 'student')
    assert.deepEqual(await live.allowed(bound('sam')), { reason: 'plan', code: 'student' })
    assert.equal((await refusal(live.vet(person('sam'), { shareId: 'share-1' }))).code, 'student')
    assert.equal((await refusal(live.vet(person('sam'), { shareId: 'share-1', listen: false }))).code, 'student')
  }
  USERS.ana.classroom = { student: true }
  assert.equal((await live.prepare(await tickets.redeem(late.ticket))).code, 'student')
  delete USERS.ana.classroom
  delete USERS.sam
})
