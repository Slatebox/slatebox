// Slatebox Live's free try (growth tick 31, 2026-12-04): on Slatebox Cloud a free, email-confirmed account gets one
// try of listening to a call (liveConfig allowances.tryMinutes, 10 by default, once per account, never given back),
// so people see the agent build a slate from a real call before Pro. A guest is offered the try that signing up
// opens; once the try is used, the paid plans' notice with its one action (the honest upgrade moment). A self-hosted
// server is unchanged (no plans, no minutes). Each start is counted by the growth funnel's live-start, tagged with
// where Start was pressed and the plan. Run with --import ./scripts/enterprise-resolve.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { liveAccess, LIVE_PLANS } from '../enterprise/server/live/entitlement.mjs'
import { allowanceFor, admitSession, nextMinute, takeMinute, usageKeys } from '../enterprise/server/live/allowance.mjs'
import { createLiveStatus } from '../enterprise/server/live/status.mjs'
import { createLiveOpen, LiveError } from '../enterprise/server/live/open.mjs'
import { liveActions } from '../enterprise/server/live/actions.mjs'
import { createLiveAdmin } from '../enterprise/server/live/admin.mjs'
import { createListenTickets, memoryTicketStore } from '../enterprise/server/live/tickets.mjs'
import { createLiveUsageIo } from '../enterprise/server/live/store.mjs'
import { LIVE_DEFAULTS, liveConfig } from '../enterprise/live/config.mjs'
import { closingMessage, liveMessage, LIVE_WORDS } from '../enterprise/common/live/words.mjs'
import { PRO_SHEET_PATH, SIGN_UP_PATH, liveGate, liveOffer, livePromptShown, minutesLine, triedOut } from '../enterprise/client/live/gate-model.mjs'
import { listenButtonState } from '../enterprise/client/live/live-ui-model.mjs'
import { BUSINESS_SECTION_PATH } from '../web/app/imports/ui/components/teams/security/business-gate-model.mjs'
import { LIVE_START_ENTRIES, LIVE_STEPS, SIDE_STEPS, liveStartKind, readLiveStartKind } from '../web/app/imports/api/common/growth.mjs'
import { createMemoryCollection } from './fakes/mongo-memory.mjs'

const NOW = Date.parse('2026-12-04T05:00:00Z')
const DAY = 86400_000
const TOLD = new Date(NOW - 60_000).toISOString()
const cloud = { public: { edition: 'cloud' } }
const selfHost = { public: { edition: 'self-host' } }
const confirmed = (id, extra = {}) => ({ _id: id, emails: [{ address: `${id}@example.com`, verified: true }], profile: { name: 'Ana Lopez' }, ...extra })
const pro = { status: 'active', currentPeriodEnd: NOW + 10 * DAY }
const person = (userId, kind = 'person') => ({ kind, userId, tokenId: null, tokenName: null, scopes: [] })
// the try as an administrator turns it on (the code default is 0: off until the owner decides)
const TRY = 10
const ON = Object.freeze({ allowances: Object.freeze({ tryMinutes: TRY }) })
const C = LIVE_WORDS.cloud

test('the try is config-driven: OFF (0) by default, an administrator turns it on, out of range is the default', () => {
  assert.equal(LIVE_DEFAULTS.allowances.tryMinutes, 0, 'off by default: a wiped setting never turns on a free try')
  assert.equal(liveConfig({}).allowances.tryMinutes, 0)
  assert.equal(liveConfig({}, ON).allowances.tryMinutes, TRY)
  assert.equal(liveConfig({ live: { allowances: { tryMinutes: 0 } } }).allowances.tryMinutes, 0)
  assert.equal(liveConfig({}, { allowances: { tryMinutes: 5 } }).allowances.tryMinutes, 5, 'the administrator\'s stored value wins')
  const odd = liveConfig({ live: { allowances: { tryMinutes: 1000 } } })
  assert.equal(odd.allowances.tryMinutes, 0)
  assert.ok(odd.problems.some((line) => /tryMinutes/.test(line)))
  assert.ok(LIVE_PLANS.includes('try'))
})

test('liveAccess: a free, confirmed Cloud account gets the try; everyone else is as before', () => {
  const at = { now: NOW, tryMinutes: TRY }
  assert.deepEqual(liveAccess({ settings: cloud, user: confirmed('free'), ...at }), { on: true, plan: 'try', pool: null })
  // a team without Business is still a free account
  assert.equal(liveAccess({ settings: cloud, user: confirmed('free', { orgId: 't1' }), org: { _id: 't1' }, ...at }).plan, 'try')
  // the try off: the paid plans' notice, as before
  assert.deepEqual(liveAccess({ settings: cloud, user: confirmed('free'), now: NOW }), { on: false, code: 'needs-plan' })
  assert.deepEqual(liveAccess({ settings: cloud, user: confirmed('free'), now: NOW, tryMinutes: 0 }), { on: false, code: 'needs-plan' })
  // paid plans win over the try
  assert.equal(liveAccess({ settings: cloud, user: confirmed('p', { pro }), ...at }).plan, 'pro')
  assert.equal(liveAccess({ settings: cloud, user: confirmed('t', { education: { status: 'verified', expiresAt: NOW + 300 * DAY } }), ...at }).plan, 'education')
  // a lapse is told how to get listening back, never handed a try
  assert.deepEqual(liveAccess({ settings: cloud, user: confirmed('b', { orgId: 't1' }), org: { _id: 't1', business: { status: 'canceled' } }, ...at }), { on: false, code: 'needs-plan', lapsed: true })
  assert.deepEqual(liveAccess({ settings: cloud, user: confirmed('e', { education: { status: 'verified', expiresAt: NOW - 30 * DAY } }), ...at }), { on: false, code: 'needs-plan', educationLapsed: true })
  // guests, unconfirmed addresses and students: refused, whatever the try
  assert.deepEqual(liveAccess({ settings: cloud, user: { _id: 'g', isAnonymous: true }, ...at }), { on: false, code: 'needs-account' })
  assert.deepEqual(liveAccess({ settings: cloud, user: { _id: 'u', emails: [{ address: 'u@example.com', verified: false }] }, ...at }), { on: false, code: 'needs-confirmed-email' })
  assert.deepEqual(liveAccess({ settings: cloud, user: confirmed('s', { classroom: { student: true } }), ...at }), { on: false, code: 'student' })
  // a self-hosted server: unchanged
  assert.deepEqual(liveAccess({ settings: selfHost, user: confirmed('free'), ...at }), { on: true, plan: 'self-host', pool: null })
})

test('the try\'s counter: the person\'s own, with no month in it (it never comes back), and it stops at the cap', async () => {
  const config = liveConfig({}, ON)
  const allowance = allowanceFor({ access: { on: true, plan: 'try' }, userId: 'free', config, now: NOW })
  assert.deepEqual(allowance, { metered: true, plan: 'try', key: 'live:try:free', cap: TRY, personKey: null })
  assert.equal(allowanceFor({ access: { on: true, plan: 'try' }, userId: 'free', config, now: NOW + 40 * DAY }).key, allowance.key, 'next month is the same try')
  assert.equal(usageKeys.try('free'), 'live:try:free')
  const io = createLiveUsageIo(createMemoryCollection('liveUsage'))
  assert.deepEqual(await admitSession(io, { allowance, config, cloud: true, now: NOW }), { ok: true })
  for (let i = 0; i < TRY; i++) assert.equal((await nextMinute(io, { allowance, config, now: NOW })).ok, true)
  assert.deepEqual(await nextMinute(io, { allowance, config, now: NOW }), { ok: false, close: 'allowance' })
  assert.deepEqual(await admitSession(io, { allowance, config, cloud: true, now: NOW + 40 * DAY }), { ok: false, code: 'allowance-used' })
  // the session's closing sentence when the try runs out mid-call
  assert.equal(closingMessage('plan', { cloud: true, code: 'allowance-used', plan: 'try' }), C.tryUsed)
})

function statusWorld({ users, cloudServer = true, stored = ON }) {
  const io = createLiveUsageIo(createMemoryCollection('liveUsage'))
  const config = liveConfig({}, stored)
  const asked = []
  const status = createLiveStatus({
    config: () => config, cloud: cloudServer, settings: cloudServer ? cloud : selfHost, io, now: () => NOW,
    person: async (id) => ({ user: users[id] || null, org: null, members: 1 }),
    gateOf: async ({ user }) => { asked.push(user._id); return { manager: false, onTeam: false, proOnSale: true } },
  })
  return { io, status, asked }
}

test('live.status: the try with its minutes left, then the honest upgrade notice once used; a guest is told what signing up opens', async () => {
  const users = { free: confirmed('free'), guest: { _id: 'guest', isAnonymous: true }, unconfirmed: { _id: 'unconfirmed', emails: [{ address: 'u@example.com', verified: false }] } }
  const { io, status, asked } = statusWorld({ users })
  const open = await status.status(person('free'), { shareId: 'share-1' })
  assert.equal(open.available, true)
  assert.equal(open.plan, 'try')
  assert.equal(open.minutesLeft, TRY)
  assert.equal(open.minutesPerMonth, null, 'not a month\'s amount')
  assert.equal(open.tryMinutes, TRY)
  assert.deepEqual(asked, [], 'no upgrade notice while the try is open')
  assert.deepEqual(await status.usage(person('free')), { month: '2026-12', plan: 'try', metered: true, minutesUsed: 0, minutesLeft: TRY, yourMinutes: 0, minutesPerMonth: null, tryMinutes: TRY })

  await takeMinute(io, { key: usageKeys.try('free'), cap: TRY, minutes: 4, now: NOW })
  assert.equal((await status.status(person('free'))).minutesLeft, TRY - 4)

  await takeMinute(io, { key: usageKeys.try('free'), cap: TRY, minutes: TRY - 4, now: NOW })
  const used = await status.status(person('free'))
  assert.equal(used.available, false)
  assert.equal(used.code, 'allowance-used')
  assert.equal(used.plan, 'try')
  assert.equal(used.message, C.tryUsed)
  assert.match(used.message, /Slatebox Pro and Business/)
  assert.doesNotMatch(used.message, /\$\d|come back on the 1st/)
  // proMinutes (growth tick 45): the listening Pro includes a month, for the notice's price line; the sentence itself names no price
  assert.deepEqual(used.gate, { manager: false, onTeam: false, proOnSale: true, proMinutes: 300 }, 'the upgrade notice\'s one action')
  assert.deepEqual(asked, ['free'])

  const guest = await status.status(person('guest', 'guest'))
  assert.equal(guest.code, 'needs-account')
  assert.equal(guest.tryMinutes, TRY)
  assert.equal(guest.message, C.tryOffer(TRY))
  assert.match(guest.message, /^Sign up to try it: your first 10 listening minutes are free, with no card\./)
  const unconfirmed = await status.status(person('unconfirmed'))
  assert.equal(unconfirmed.code, 'needs-confirmed-email')
  assert.equal(unconfirmed.message, C.tryConfirm(TRY))

  // the try off: as before (needs-plan with the gate; a guest has no offer)
  const off = statusWorld({ users, stored: { allowances: { tryMinutes: 0 } } })
  const free = await off.status.status(person('free'))
  assert.equal(free.code, 'needs-plan')
  assert.match(free.message, /part of Slatebox Pro and Business/)
  const offGuest = await off.status.status(person('guest', 'guest'))
  assert.equal(offGuest.tryMinutes, undefined)
  assert.equal(offGuest.message, C.needsAccount)

  // a self-hosted server: never a try, a plan or a minute
  const here = statusWorld({ users, cloudServer: false })
  assert.equal((await here.status.status(person('free'))).plan, 'self-host')
  const hereGuest = await here.status.status(person('guest', 'guest'))
  assert.equal(hereGuest.tryMinutes, undefined)
  assert.doesNotMatch(hereGuest.message, /free|Pro|Business/)
})

test('live.status\'s and live.usage\'s schemas name the try; live.open takes where Start was pressed', () => {
  const actions = Object.fromEntries(liveActions(() => ({})).map((a) => [a.id, a]))
  assert.ok(actions['live.status'].output.properties.plan.enum.includes('try'))
  assert.ok(actions['live.status'].output.properties.tryMinutes)
  assert.ok(actions['live.usage'].output.properties.tryMinutes)
  assert.deepEqual(actions['live.open'].input.properties.entry.enum, [...LIVE_START_ENTRIES])
  assert.deepEqual(actions['live.open'].input.required, ['source', 'toldAt'], 'entry is optional')
})

function openWorld({ config = liveConfig({}, ON), cloudServer = true } = {}) {
  const io = createLiveUsageIo(createMemoryCollection('liveUsage'))
  const tickets = createListenTickets({ store: memoryTicketStore(), now: () => NOW })
  const opened = []
  const users = { free: confirmed('free'), ana: confirmed('ana', { pro }) }
  const live = createLiveOpen({
    config: () => config, cloud: cloudServer, settings: cloudServer ? cloud : selfHost, io,
    person: async (id) => ({ user: users[id] || null, org: null, members: 1 }),
    findSlate: async () => ({ _id: 'slate-1', shareId: 'share-1', orgId: null }),
    canEdit: async () => true,
    resolveListen: async () => ({ ref: 'service:deepgram', provider: 'deepgram', rules: { level: 'server' }, connection: { protocol: 'deepgram-listen', baseUrl: 'wss://api.deepgram.com/v1/listen', apiKey: 'dg-key', model: 'nova-3', auth: { style: 'header', name: 'Authorization', prefix: 'Token ' }, prices: null } }),
    tickets,
    onOpened: (event) => opened.push(event),
    now: () => NOW,
  })
  return { live, io, opened, tickets }
}

test('live.open: a free account starts its try, counted with where Start was pressed; once used it is refused in the try\'s words', async () => {
  const { live, io, opened } = openWorld()
  const out = await live.open(person('free'), { shareId: 'share-1', source: 'device', toldAt: TOLD, entry: 'dock' })
  assert.match(out.ticket, /^[A-Za-z0-9_-]{43}$/)
  assert.deepEqual(opened, [{ userId: 'free', entry: 'dock', plan: 'try' }])
  await live.open(person('ana'), { shareId: 'share-1', source: 'daily', toldAt: TOLD, entry: 'huddle' })
  await live.open(person('ana'), { shareId: 'share-1', source: 'device', toldAt: TOLD })
  assert.deepEqual(opened.slice(1), [{ userId: 'ana', entry: 'huddle', plan: 'pro' }, { userId: 'ana', entry: null, plan: 'pro' }])
  // at hello and each minute: the try is the plan; the meter takes its minutes from the try's own counter
  const ready = await live.prepare({ surface: 'call.listen', userId: 'free', slateId: 'slate-1' })
  assert.equal(ready.plan, 'try')
  assert.deepEqual(ready.allowance, { metered: true, plan: 'try', key: 'live:try:free', cap: TRY, personKey: null })
  assert.equal(await live.allowed({ userId: 'free', slateId: 'slate-1' }), null)
  // used up
  await takeMinute(io, { key: usageKeys.try('free'), cap: TRY, minutes: TRY, now: NOW })
  const refused = await live.open(person('free'), { shareId: 'share-1', source: 'device', toldAt: TOLD, entry: 'dock' }).catch((error) => error)
  assert.ok(refused instanceof LiveError)
  assert.equal(refused.code, 'allowance-used')
  assert.equal(refused.message, C.tryUsed)
  assert.equal(opened.length, 3, 'a refused start is not counted')
  // the funnel's count never stops listening
  const loud = createLiveOpen({ ...openWorldDeps(), onOpened: () => { throw new Error('funnel down') } })
  assert.ok((await loud.open(person('free'), { shareId: 'share-1', source: 'device', toldAt: TOLD })).ticket)
})

function openWorldDeps() {
  return {
    config: () => liveConfig({}, ON), cloud: true, settings: cloud, io: createLiveUsageIo(createMemoryCollection('liveUsage')),
    person: async () => ({ user: confirmed('free'), org: null, members: 1 }),
    findSlate: async () => ({ _id: 'slate-1', shareId: 'share-1', orgId: null }), canEdit: async () => true,
    resolveListen: async () => ({ connection: { protocol: 'deepgram-listen', baseUrl: 'wss://x.test', apiKey: 'k', model: 'nova-3' } }),
    tickets: createListenTickets({ store: memoryTicketStore(), now: () => NOW }), now: () => NOW,
  }
}

test('the notice: a used try gets the paid plans\' one action and counts as the business-live prompt; the minutes line says it is a try', () => {
  const used = { available: false, code: 'allowance-used', plan: 'try', message: C.tryUsed }
  assert.equal(triedOut(used), true)
  assert.equal(triedOut({ ...used, plan: 'pro' }), false)
  const gate = liveGate({ status: used, cloud: true, proOnSale: true })
  assert.equal(gate.text, C.tryUsed)
  assert.deepEqual(gate.action, { kind: 'link', to: PRO_SHEET_PATH, label: 'Get Slatebox Pro' })
  assert.equal(gate.upgrade, true)
  assert.equal(liveOffer(gate.action), 'pro')
  assert.equal(livePromptShown(gate), true)
  // a team admin where Business is sold here; a member told to ask (not counted: no offer to click)
  assert.equal(liveGate({ status: used, cloud: true, manager: true, onTeam: true, billingHere: true }).action.to, BUSINESS_SECTION_PATH)
  const member = liveGate({ status: used, cloud: true, onTeam: true, proOnSale: false })
  assert.equal(member.action.kind, 'ask')
  assert.equal(livePromptShown(member), false)
  // Pro's own month used up: unchanged, the sentence and no action
  const proUsed = liveGate({ status: { ...used, plan: 'pro', message: undefined }, cloud: true, proOnSale: true })
  assert.equal(proUsed.action, null)
  assert.equal(livePromptShown(proUsed), false)

  assert.equal(minutesLine({ available: true, plan: 'try', minutesLeft: 7 }, { cloud: true }), 'Free try: 7 listening minutes left.')
  assert.equal(minutesLine({ available: true, plan: 'try', minutesLeft: 1 }, { cloud: true }), 'Free try: 1 listening minute left.')

  // a guest: the offer and Sign up (the canvas opens the registration dialog in place)
  const guest = liveGate({ status: { available: false, code: 'needs-account', tryMinutes: TRY }, cloud: true })
  assert.equal(guest.text, C.tryOffer(TRY))
  assert.deepEqual(guest.action, { kind: 'link', to: SIGN_UP_PATH, label: 'Sign up' })
  assert.equal(livePromptShown(guest), false, 'Sign up is not a paid offer')
})

test('Listen to a call: a guest sees it only where signing up opens a try; a used try shows the gate, never the dialog', () => {
  const guestTry = listenButtonState({ status: { available: false, code: 'needs-account', tryMinutes: TRY }, cloud: true, canEdit: true })
  assert.equal(guestTry.kind, 'gate')
  assert.equal(guestTry.gate.text, C.tryOffer(TRY))
  assert.deepEqual(listenButtonState({ status: { available: false, code: 'needs-account' }, cloud: true, canEdit: true }), { kind: 'hidden' }, 'no try: hidden, as before')
  assert.deepEqual(listenButtonState({ status: { available: false, code: 'needs-account', tryMinutes: TRY }, cloud: false, canEdit: true }), { kind: 'hidden' }, 'never on a self-hosted server')
  assert.deepEqual(listenButtonState({ status: { available: false, code: 'needs-account', tryMinutes: TRY }, cloud: true, canEdit: false }), { kind: 'hidden' }, 'never for a viewer')
  assert.deepEqual(listenButtonState({ status: { available: true, plan: 'try', minutesLeft: TRY, tryMinutes: TRY }, cloud: true, canEdit: true }), { kind: 'button', minutes: 'Free try: 10 listening minutes left.' })
  const used = listenButtonState({ status: { available: false, code: 'allowance-used', plan: 'try', gate: { manager: false, onTeam: false, proOnSale: true } }, cloud: true, canEdit: true })
  assert.equal(used.kind, 'gate')
  assert.equal(used.gate.action.to, PRO_SHEET_PATH)
})

test('the canvas: guests ask for the status on Cloud, Sign up opens the registration dialog in place, and Start says where it was pressed', () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
  const button = read('enterprise/client/live/ListenButton.jsx')
  assert.match(button, /useLiveStatus\(shareId, Boolean\(canEdit && user && \(!guest \|\| cloud\)\)\)/)
  assert.match(button, /registrationOpen: true/)
  assert.match(button, /let entry = 'dock'\n\s+if \(huddle\) entry = 'huddle'\n\s+else if \(LIVE_START_ENTRIES\.includes\(dialog\?\.entry\)\) entry = dialog\.entry\n\s+else if \(dialog\?\.source === 'zoom'\) entry = 'zoom-invite'/)
  assert.match(button, /session\.start\(\{ \.\.\.options, entry \}\)/)
  assert.match(read('enterprise/client/live/useCallListening.js'), /\.\.\.\(typeof entry === 'string' && entry && \{ entry \}\)/)
  assert.match(read('enterprise/client/live/GateAction.jsx'), /onSignUp && action\.kind === 'link' && action\.to === SIGN_UP_PATH/)
  // the funnel's count is wired on Cloud only
  assert.match(read('enterprise/server/live/meteor.js'), /onOpened: \(\{ userId, entry, plan \}\) => \{ if \(cloud\) growthStep\(userId, 'live-start', liveStartKind\(entry, plan\)\) \}/)
})

test('the growth funnel\'s live-start: a side step, its kind from known names only', () => {
  assert.deepEqual(LIVE_STEPS, ['live-start'])
  assert.ok(SIDE_STEPS.includes('live-start'))
  assert.equal(liveStartKind('dock', 'try'), 'dock.try')
  assert.equal(liveStartKind('zoom-invite', 'pro'), 'zoom-invite.pro')
  assert.equal(liveStartKind('somewhere', 'business'), 'other.business')
  assert.equal(liveStartKind(null, 'education'), 'other.education')
  assert.equal(liveStartKind('dock', 'gold'), null)
  assert.equal(readLiveStartKind('huddle.try'), 'huddle.try')
  assert.equal(readLiveStartKind('other.self-host'), 'other.self-host')
  for (const bad of ['dock', 'dock.try.x', 'evil.try', 'dock.gold', null, 42]) assert.equal(readLiveStartKind(bad), null, String(bad))
})

test('Admin › Listening to calls shows and takes the try on Cloud; a self-hosted server takes no allowance', async () => {
  const make = (cloudServer) => {
    let doc = null
    const admin = createLiveAdmin({
      settings: {}, cloud: cloudServer,
      stored: { get: async () => doc, set: async (next) => { doc = next } },
      refresh: async () => liveConfig({}, doc),
      isServerAdmin: async (userId) => userId === 'root',
      listen: async () => ({ ready: true, label: 'Deepgram' }),
      now: () => NOW,
    })
    return { admin, doc: () => doc }
  }
  const root = person('root')
  const onCloud = make(true)
  assert.equal((await onCloud.admin.get(root)).allowances.tryMinutes, 0, 'off until an administrator turns it on')
  assert.equal((await onCloud.admin.set(root, { allowances: { tryMinutes: TRY } })).allowances.tryMinutes, TRY)
  const changed = await onCloud.admin.set(root, { allowances: { tryMinutes: 0 } })
  assert.equal(changed.allowances.tryMinutes, 0)
  assert.equal(liveConfig({}, onCloud.doc()).allowances.tryMinutes, 0, 'every server reads it from the stored settings')
  await assert.rejects(onCloud.admin.set(root, { allowances: { tryMinutes: 500 } }), /tryMinutes/)
  const here = make(false)
  assert.equal((await here.admin.get(root)).allowances, undefined)
  await assert.rejects(here.admin.set(root, { allowances: { tryMinutes: 5 } }), /no listening minutes/)
})

test('the words: US spelling, agent not AI, no price, no placeholder tokens; the try is never called a plan of its own', () => {
  for (const text of [C.tryOffer(10), C.tryOffer(1), C.tryConfirm(10), C.tryLeft(3), C.tryUsed, C.adminTry, liveMessage('allowance-used', { cloud: true, plan: 'try' })]) {
    assert.doesNotMatch(text, /\$\d|\bprices?\b|\bAI\b|\b[A-Z]{3,}\b|colour|behaviour/, text)
  }
  assert.equal(C.tryOffer(1), 'Sign up to try it: your first 1 listening minute is free, with no card. After that, listening comes with Slatebox Pro and Business.')
  // a self-hosted server's words never offer a try
  assert.equal(liveMessage('needs-account', { cloud: false, tryMinutes: 10 }), LIVE_WORDS.selfHost.needsAccount)
  assert.equal(liveMessage('allowance-used', { cloud: false, plan: 'try' }), LIVE_WORDS.selfHost.held)
})
