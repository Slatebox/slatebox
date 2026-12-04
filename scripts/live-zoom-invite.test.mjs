// "Invite Slatebox to a Zoom meeting" (Slatebox Live, enterprise/): live.status says for each person
// whether it is ready, waiting on Zoom's review (Cloud) or off (a self-hosted server without Zoom);
// zoom.pilot turns the in-meeting pieces on for some accounts first (the owner proves the path in their
// own Zoom account while Zoom reviews the app), through status, live.zoom.prepare and the webhook
// receiver alike; zoom.installUrl is only ever a zoom.us address; signing in inside Zoom by a code
// from the person's own browser (zoom/sign-in.mjs) pairs only the Zoom user who typed it with the
// account that made it, once, and a paired Zoom user is signed in by Zoom's app context alone; the
// dialog and the + menu never show a control that does nothing. Run with --import ./scripts/enterprise-resolve.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { liveConfig, zoomFor, zoomStreamsAllowed, confirmedEmails } from '../enterprise/live/config.mjs'
import { createLiveStatus } from '../enterprise/server/live/status.mjs'
import { createLiveUsageIo } from '../enterprise/server/live/store.mjs'
import { createLiveAdmin } from '../enterprise/server/live/admin.mjs'
import { createZoomPanel } from '../enterprise/server/live/zoom/panel.mjs'
import { createZoomReceiver } from '../enterprise/server/live/zoom/receiver.mjs'
import { createZoomLinks, createZoomStreams, STREAM_TTL } from '../enterprise/server/live/zoom/streams.mjs'
import { createZoomCodes, createZoomSignIn, normalCode, SIGN_IN_LIMITS } from '../enterprise/server/live/zoom/sign-in.mjs'
import { sealAppContext } from '../enterprise/server/live/zoom/app-context.mjs'
import { RTMS } from '../enterprise/server/live/zoom/rtms.mjs'
import { liveActions } from '../enterprise/server/live/actions.mjs'
import { liveEntries } from '../enterprise/server/live/audit.mjs'
import { LiveError } from '../enterprise/server/live/open.mjs'
import { dialogState, inviteState } from '../enterprise/client/live/live-ui-model.mjs'
import { panelView, zoomSignIn } from '../enterprise/client/live/zoom-panel-model.mjs'
import { askToListen, canAskToListen, onListenAsk } from '../enterprise/client/live/live-context.js'
import { UI_WORDS, ZOOM_WORDS } from '../enterprise/common/live/words.mjs'
import { createMemoryCollection } from './fakes/mongo-memory.mjs'

const NOW = Date.parse('2026-11-30T15:00:00Z')
const SECRET = 'zoom-client-secret'
const APP = { clientId: 'cid', clientSecret: SECRET, webhookSecret: 'whs' }
const MEETING = 'meet/uuid=='
const owner = { _id: 'owner1', emails: [{ address: 'Owner@Example.com', verified: true }], pro: { status: 'active', currentPeriodEnd: NOW + 10 * 86400_000 } }
const other = { _id: 'other1', emails: [{ address: 'someone@example.com', verified: true }], pro: { status: 'active', currentPeriodEnd: NOW + 10 * 86400_000 } }
const person = (userId) => ({ kind: 'person', userId })
const context = (claims, at = NOW) => sealAppContext({ typ: 'meeting', uid: 'zoomOwner', mid: MEETING, ts: at, exp: at + 5 * 60_000, ...claims }, SECRET)
const refusal = async (promise, code) => {
  await assert.rejects(promise, (error) => {
    assert.ok(error instanceof LiveError, String(error))
    assert.equal(error.code, code)
    return true
  })
}

// ---------- the settings ----------

test('zoom.pilot: email addresses (lowercase) and account ids; anything else is left out and said; the stored list replaces the file\'s', () => {
  const cfg = liveConfig({ live: { zoom: { pilot: ['Owner@Example.com', 'owner1', 'not an address', 42] } } })
  assert.deepEqual([...cfg.zoomPilot.list], ['owner@example.com', 'owner1'])
  assert.equal(cfg.problems.filter((p) => /zoom\.pilot/.test(p)).length, 2)
  // the Zoom flags themselves are unchanged in shape and stay off for everyone
  assert.deepEqual({ ...cfg.zoom }, { rtms: false, panel: false, import: true })
  const stored = liveConfig({ live: { zoom: { pilot: ['a@b.co'] } } }, { zoom: { pilot: ['c@d.co'] } })
  assert.deepEqual([...stored.zoomPilot.list], ['c@d.co'])
  assert.equal(liveConfig({}, { zoom: { pilot: Array.from({ length: 51 }, (_, i) => `p${i}@x.co`) } }).zoomPilot.list.length, 0, 'over 50: none')
})

test('zoomFor: on for everyone, or for a pilot account by id or confirmed address; an administrator\'s off wins', () => {
  const pilot = liveConfig({ live: { zoom: { pilot: ['owner@example.com'] } } })
  assert.deepEqual(zoomFor(pilot, { userId: 'owner1', emails: confirmedEmails(owner) }), { rtms: true, panel: true, import: true, pilot: true })
  assert.deepEqual(zoomFor(pilot, { userId: 'other1', emails: confirmedEmails(other) }), { rtms: false, panel: false, import: true, pilot: false })
  // an address that is not confirmed never matches
  assert.deepEqual(confirmedEmails({ emails: [{ address: 'owner@example.com', verified: false }] }), [])
  assert.equal(zoomFor(pilot, { userId: 'x', emails: confirmedEmails({ emails: [{ address: 'owner@example.com' }] }) }).panel, false)
  assert.equal(zoomFor(liveConfig({ live: { zoom: { pilot: ['owner1'] } } }), { userId: 'owner1' }).panel, true, 'by account id')
  // the administrator turned rtms off: the pilot is off too
  const offHere = liveConfig({ live: { zoom: { pilot: ['owner1'] } } }, { zoom: { rtms: false } })
  assert.deepEqual(zoomFor(offHere, { userId: 'owner1' }), { rtms: false, panel: true, import: true, pilot: false })
  assert.equal(zoomStreamsAllowed(offHere), false)
  assert.equal(zoomStreamsAllowed(pilot), true)
  assert.equal(zoomStreamsAllowed(liveConfig({})), false)
  // on for everyone: nobody is "pilot"
  const everyone = liveConfig({ live: { zoom: { rtms: true, panel: true, pilot: ['owner1'] } } })
  assert.deepEqual(zoomFor(everyone, { userId: 'owner1' }), { rtms: true, panel: true, import: true, pilot: false })
})

test('zoom.installUrl is an https address on zoom.us or none; a stored null clears it', () => {
  assert.equal(liveConfig({ live: { zoom: { installUrl: 'https://marketplace.zoom.us/apps/abc' } } }).zoomInstallUrl, 'https://marketplace.zoom.us/apps/abc')
  for (const bad of ['http://marketplace.zoom.us/apps/abc', 'https://zoom.us.evil.example/x', 'javascript:alert(1)', 'https://evilzoom.us/']) {
    const cfg = liveConfig({ live: { zoom: { installUrl: bad } } })
    assert.equal(cfg.zoomInstallUrl, null, bad)
    assert.ok(cfg.problems.some((p) => /installUrl/.test(p)), bad)
  }
  const file = { live: { zoom: { installUrl: 'https://marketplace.zoom.us/apps/abc' } } }
  assert.equal(liveConfig(file, { zoom: { installUrl: null } }).zoomInstallUrl, null)
  assert.equal(liveConfig(file, { zoom: { installUrl: 'https://bad.example' } }).zoomInstallUrl, 'https://marketplace.zoom.us/apps/abc', 'a wrong stored one keeps the file\'s')
})

// ---------- live.status ----------

function statusOf({ cloud = true, settings = {}, stored = null, users = { owner1: owner, other1: other } } = {}) {
  const config = liveConfig(settings, stored)
  return createLiveStatus({
    config: () => config, cloud, io: createLiveUsageIo(createMemoryCollection('liveUsage')), now: () => NOW,
    person: async (id) => ({ user: users[id] || null, org: null, members: 1 }),
  })
}

test('live.status says invite ready for a pilot account, waiting for everyone else on Cloud, off on a self-hosted server without Zoom', async () => {
  const settings = { live: { zoom: { pilot: ['owner@example.com'], installUrl: 'https://marketplace.zoom.us/apps/abc' } } }
  const mine = await statusOf({ settings }).status(person('owner1'))
  assert.equal(mine.available, true)
  assert.deepEqual(mine.zoom, { rtms: true, panel: true, import: true, invite: 'ready', installUrl: 'https://marketplace.zoom.us/apps/abc' })
  const theirs = await statusOf({ settings }).status(person('other1'))
  assert.equal(theirs.zoom.invite, 'waiting')
  assert.equal(theirs.zoom.panel, false)
  assert.equal((await statusOf({ cloud: false }).status(person('owner1'))).zoom.invite, 'off')
  // a free account is refused, and still told where Zoom stands for them
  // (with the free try off, growth tick 31: a free account with its try open is not refused)
  const free = await statusOf({ settings: { live: { ...settings.live, allowances: { tryMinutes: 0 } } }, users: { owner1: { ...owner, pro: null } } }).status(person('owner1'))
  assert.equal(free.code, 'needs-plan')
  assert.equal(free.zoom.invite, 'ready')
  // on for everyone
  assert.equal((await statusOf({ settings: { live: { zoom: { rtms: true, panel: true } } } }).status(person('other1'))).zoom.invite, 'ready')
})

// ---------- live.zoom.prepare and the receiver ----------

function panelRig({ settings = { live: { zoom: { pilot: ['owner1'] } } } } = {}) {
  const config = liveConfig(settings)
  const streams = createZoomStreams(createMemoryCollection('liveZoomStreams'), { now: () => NOW })
  const links = createZoomLinks(createMemoryCollection('liveZoomLinks'), { now: () => NOW })
  const panel = createZoomPanel({
    config: () => config,
    zoomOn: async (p) => zoomFor(config, { userId: p.userId }),
    app: async () => APP,
    vet: async () => ({ slate: { _id: 'slate1', shareId: 'share1' }, plan: 'pro', starterName: 'Owner' }),
    streams, links, now: () => NOW,
  })
  return { config, streams, links, panel }
}

test('live.zoom.prepare: a pilot account arms the meeting (the row says pilot); anyone else is refused while it is off for everyone', async () => {
  const r = panelRig()
  const out = await r.panel.prepare(person('owner1'), { shareId: 'share1', meetingUuid: MEETING, appContext: context() })
  assert.equal(out.state, 'pending')
  assert.equal((await r.streams.get(MEETING)).pilot, true)
  await refusal(r.panel.prepare(person('other1'), { shareId: 'share1', meetingUuid: 'other-meeting', appContext: context({ mid: 'other-meeting', uid: 'zoomOther' }) }), 'zoom-off')
  // on for everyone: the row is not a pilot row
  const all = panelRig({ settings: { live: { zoom: { rtms: true, panel: true } } } })
  await all.panel.prepare(person('other1'), { shareId: 'share1', meetingUuid: MEETING, appContext: context() })
  assert.equal((await all.streams.get(MEETING)).pilot, false)
})

function memoryZoom() {
  const connect = (url) => {
    const ws = new EventEmitter()
    ws.readyState = 1
    ws.url = url
    ws.send = (text) => {
      const msg = JSON.parse(text)
      if (msg.msg_type === RTMS.signalingHandshake) setImmediate(() => ws.emit('message', JSON.stringify({ msg_type: 2, status_code: 0, media_server: { server_urls: { audio: 'wss://media.zoom.us/a' } } })))
      if (msg.msg_type === RTMS.mediaHandshake) setImmediate(() => ws.emit('message', JSON.stringify({ msg_type: 4, status_code: 0 })))
    }
    ws.close = () => { if (ws.readyState === 1) { ws.readyState = 3; setImmediate(() => ws.emit('close')) } }
    setImmediate(() => ws.emit('open'))
    return ws
  }
  return { connect }
}

function receiverRig(config) {
  const streams = createZoomStreams(createMemoryCollection('liveZoomStreams'))
  const links = createZoomLinks(createMemoryCollection('liveZoomLinks'))
  const sessions = []
  const receiver = createZoomReceiver({
    streams, links, config: () => config, app: async () => APP, connect: memoryZoom().connect,
    startSession: ({ binding }) => {
      let done
      const s = { id: `sess${sessions.length + 1}`, binding, done: new Promise((r) => { done = r }), end: async () => done({ reason: 'ended' }), close: async (reason) => done({ reason }), markGap: async () => {}, moving: async () => done({ reason: 'moving' }) }
      sessions.push(s)
      return s
    },
    disconnect: async () => ({ disconnected: 0 }), forgetZoomCalls: async () => 0,
    timing: { pollMs: 20, settleMs: 50, forgetAgainMs: 30 },
    clock: { now: Date.now, setTimeout, clearInterval, setInterval: (fn, ms) => { const t = setInterval(fn, ms); t.unref?.(); return t } },
    log: { info() {}, warn() {}, error() {} },
  })
  return { streams, receiver, sessions }
}
const startedPayload = { meeting_uuid: MEETING, operator_id: 'zoomOwner', rtms_stream_id: 'st1', server_urls: 'wss://sig.zoom.us/s' }
const armRow = (streams, extra = {}) => streams.arm({ meetingUuid: MEETING, userId: 'owner1', slateId: 'slate1', shareId: 'share1', toldAt: Date.now(), zoomUserId: 'zoomOwner', plan: 'pro', ...extra })

test('the receiver takes a pilot row\'s stream while it is off for everyone, and no other row\'s', async () => {
  const pilot = liveConfig({ live: { zoom: { pilot: ['owner1'] } } })
  const a = receiverRig(pilot)
  await armRow(a.streams, { pilot: true })
  assert.deepEqual(await a.receiver.started(startedPayload), { outcome: 'started' })
  assert.equal(a.sessions.length, 1)
  assert.equal(a.sessions[0].binding.userId, 'owner1')
  await a.receiver.terminate?.()

  const b = receiverRig(pilot)
  await armRow(b.streams)
  assert.deepEqual(await b.receiver.started(startedPayload), { outcome: 'ignored', reason: 'off' })
  assert.equal(b.sessions.length, 0)
  assert.equal((await b.streams.get(MEETING)).state, 'ended')

  // no pilot and off for everyone: nothing is even claimed
  const c = receiverRig(liveConfig({}))
  await armRow(c.streams, { pilot: true })
  assert.deepEqual(await c.receiver.started(startedPayload), { outcome: 'ignored', reason: 'off' })
  assert.equal((await c.streams.get(MEETING)).state, 'pending')
})

// ---------- signing in inside Zoom ----------

function signInRig({ ssoOnly = false, panelOn = true, users = { owner1: owner, other1: other }, teamSso = async () => false } = {}) {
  let now = NOW
  const links = createZoomLinks(createMemoryCollection('liveZoomLinks'), { now: () => now })
  const codes = createZoomCodes(createMemoryCollection('liveZoomCodes'), { now: () => now })
  let n = 0
  const service = createZoomSignIn({
    app: async () => APP,
    zoomOn: async () => ({ panel: panelOn, rtms: panelOn }),
    links, codes,
    user: async (id) => users[id] || null,
    ssoOnly: () => ssoOnly,
    teamSso,
    now: () => now,
    // a fixed, different code each time
    random: (max) => (n++ * 7) % max,
  })
  // what the panel does with a code: Continue (confirm), then, once the sign-in was allowed
  // (Accounts.onLogin in meteor.js), the pairing is kept
  const pair = async (input) => {
    const out = await service.signIn({ ...input, confirm: true })
    await service.paired(out)
    return out
  }
  return { service, links, codes, pair, tick: (ms) => { now += ms }, at: () => now }
}

test('a code from the person\'s own browser signs them in inside Zoom once, and pairs that Zoom user with that account', async () => {
  const r = signInRig()
  const { code, expiresAt } = await r.service.signInCode(person('owner1'))
  assert.match(code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/)
  assert.equal(Date.parse(expiresAt), NOW + SIGN_IN_LIMITS.codeMs)
  assert.equal(normalCode(code.toLowerCase()), code.replace('-', ''))
  // not paired yet: no sign-in by Zoom's app context alone
  await refusal(r.service.signIn({ appContext: context() }), 'not-paired')
  assert.deepEqual(await r.pair({ appContext: context(), code: code.toLowerCase() }), { userId: 'owner1', pair: { zoomUserId: 'zoomOwner', accountId: null } })
  // used once
  await refusal(r.service.signIn({ appContext: context(), code, confirm: true }), 'bad-code')
  // paired: Zoom's app context alone signs the same Zoom user in again, for 90 days
  assert.deepEqual(await r.service.signIn({ appContext: context({}, r.at()) }), { userId: 'owner1', pair: null })
  r.tick(STREAM_TTL.signInDays * 86400_000 + 1)
  await refusal(r.service.signIn({ appContext: context({}, r.at()) }), 'not-paired')
})

test('a code pairs only the Zoom user who typed it with the account that made it; a Zoom user with two paired accounts signs in normally', async () => {
  const r = signInRig()
  const theirs = await r.service.signInCode(person('other1'))
  // the owner types the code someone else showed them: the owner's Zoom user is signed in as that
  // someone (their own choice to share it), never the other way round
  assert.equal((await r.pair({ appContext: context(), code: theirs.code })).userId, 'other1')
  assert.deepEqual(await r.links.signInUsers('zoomOwner'), ['other1'])
  assert.deepEqual(await r.links.signInUsers('zoomOther'), [])
  const mine = await r.service.signInCode(person('owner1'))
  await r.pair({ appContext: context(), code: mine.code })
  await refusal(r.service.signIn({ appContext: context() }), 'not-paired')
  // a new code replaces the account's last one
  const first = await r.service.signInCode(person('owner1'))
  await r.service.signInCode(person('owner1'))
  await refusal(r.service.signIn({ appContext: context(), code: first.code, confirm: true }), 'bad-code')
  // a link from the Zoom card or the panel itself never signs in
  await r.links.link('zoomThird', 'owner1', null)
  await refusal(r.service.signIn({ appContext: context({ uid: 'zoomThird' }) }), 'not-paired')
})

test('signing in inside Zoom refuses: an app context that does not open or ran out, wrong codes past ten, an expired code, single sign-on only, a disabled account, Zoom off for them', async () => {
  const r = signInRig()
  await refusal(r.service.signIn({ appContext: sealAppContext({ uid: 'zoomOwner', exp: NOW + 60_000 }, 'another-secret') }), 'not-in-zoom')
  await refusal(r.service.signIn({ appContext: context({ exp: NOW - 1 }) }), 'not-in-zoom')
  const { code } = await r.service.signInCode(person('owner1'))
  // wrong codes count whether only asked about (no confirm) or used
  for (let i = 0; i < SIGN_IN_LIMITS.failures; i += 1) await refusal(r.service.signIn({ appContext: context(), code: 'AAAA-AAAA', confirm: i % 2 === 0 }), 'bad-code')
  // locked out, even with the right code, until it passes
  await refusal(r.service.signIn({ appContext: context(), code }), 'too-many')
  await refusal(r.service.signIn({ appContext: context(), code, confirm: true }), 'too-many')
  r.tick(SIGN_IN_LIMITS.codeMs + 1)
  await refusal(r.service.signIn({ appContext: context({}, r.at()), code, confirm: true }), 'bad-code', 'the code ran out too')
  assert.equal(normalCode('AAAA-AAA0'), null, 'not in the alphabet')

  await refusal(signInRig({ ssoOnly: true }).service.signInCode(person('owner1')), 'sso-only')
  await refusal(signInRig({ ssoOnly: true }).service.signIn({ appContext: context() }), 'sso-only')
  await refusal(signInRig({ panelOn: false }).service.signInCode(person('owner1')), 'zoom-off')
  await refusal(signInRig().service.signInCode({ kind: 'guest', userId: 'g' }), 'needs-account')
  await refusal(signInRig({ users: {} }).service.signInCode(person('owner1')), 'needs-account')
  await refusal(signInRig({ users: { owner1: { ...owner, isDisabled: true } } }).service.signInCode(person('owner1')), 'needs-account')
  // the account was disabled after the code was made
  const late = { owner1: { ...owner } }
  const r2 = signInRig({ users: late })
  const c2 = await r2.service.signInCode(person('owner1'))
  late.owner1.isDisabled = true
  await refusal(r2.service.signIn({ appContext: context(), code: c2.code, confirm: true }), 'needs-account')
})

test('single sign-on taking the account\'s sessions away after it paired ends the pairing; a password reset forgets it', async () => {
  const users = { owner1: { ...owner } }
  const r = signInRig({ users })
  const { code } = await r.service.signInCode(person('owner1'))
  await r.pair({ appContext: context(), code })
  r.tick(1000)
  users.owner1.services = { sso: { revokedAt: new Date(r.at()) } }
  await refusal(r.service.signIn({ appContext: context({}, r.at()) }), 'not-paired')
  // paired again after that: fine
  r.tick(1000)
  const again = await r.service.signInCode(person('owner1'))
  await r.pair({ appContext: context({}, r.at()), code: again.code })
  assert.equal((await r.service.signIn({ appContext: context({}, r.at()) })).userId, 'owner1')
  await r.links.forgetSignIn('owner1')
  await refusal(r.service.signIn({ appContext: context({}, r.at()) }), 'not-paired')
  assert.deepEqual(await r.links.usersOf('zoomOwner'), ['owner1'], 'the Zoom link itself stays (deauthorization finds the person by it)')
})

test('the code is kept only as a hash', async () => {
  const collection = createMemoryCollection('liveZoomCodes')
  const codes = createZoomCodes(collection, { now: () => NOW })
  await codes.put('ABCDEFGH', 'owner1')
  const rows = await collection.find({}).toArray()
  assert.equal(rows.length, 1)
  assert.doesNotMatch(JSON.stringify(rows), /ABCDEFGH/)
  assert.match(rows[0]._id, /^[0-9a-f]{64}$/)
})

test('live.zoom.signInCode is a person\'s write through DDP, never an /api/v1 route; pairing is in the activity log as live.zoom.paired', async () => {
  const actions = liveActions(() => ({ zoom: { signInCode: async () => ({ code: 'ABCD-EFGH', expiresAt: new Date(NOW).toISOString() }) } }))
  const action = actions.find((a) => a.id === 'live.zoom.signInCode')
  assert.ok(action)
  assert.deepEqual(action.principals, ['person'])
  assert.ok(!action.mounts.http)
  assert.equal(action.kind, 'write')
  const status = actions.find((a) => a.id === 'live.status')
  assert.deepEqual(status.output.properties.zoom.properties.invite.enum, ['ready', 'waiting', 'off'])
  const { AUDIT_ACTIONS } = await import('../web/app/server/audit/events.mjs')
  assert.equal(liveEntries.zoomPaired({ orgId: null }).action, 'live.zoom.paired')
  assert.equal(AUDIT_ACTIONS['live.zoom.paired'].group, 'live')
})

// ---------- Admin › Listening to calls ----------

test('Admin stores who has Zoom first and the Add Slatebox to Zoom address, through the same checks', async () => {
  let doc = null
  const admin = createLiveAdmin({
    cloud: true,
    stored: { get: async () => doc, set: async (next) => { doc = next } },
    refresh: async () => liveConfig({}, doc),
    isServerAdmin: async () => true,
  })
  const out = await admin.set(person('admin'), { zoom: { pilot: ['Owner@Example.com'], installUrl: 'https://marketplace.zoom.us/apps/abc' } })
  assert.deepEqual(out.zoom.pilot, ['owner@example.com'])
  assert.equal(out.zoom.installUrl, 'https://marketplace.zoom.us/apps/abc')
  assert.equal(out.zoom.rtms.status, 'waiting', 'the switches for everyone are unchanged')
  await refusal(admin.set(person('admin'), { zoom: { pilot: ['not an address'] } }), 'invalid')
  await refusal(admin.set(person('admin'), { zoom: { installUrl: 'https://example.com' } }), 'invalid')
  await refusal(admin.set(person('admin'), { zoom: { somethingElse: true } }), 'invalid')
  assert.equal((await admin.set(person('admin'), { zoom: { installUrl: null } })).zoom.installUrl, null)
})

// ---------- the browser ----------

test('Listen to a call › Zoom: ready shows the steps (and Add Slatebox to Zoom only to zoom.us); waiting is one sentence and the way that works today', () => {
  const ready = inviteState({ zoom: { invite: 'ready', installUrl: 'https://marketplace.zoom.us/apps/abc' } })
  assert.deepEqual(ready, { kind: 'ready', title: ZOOM_WORDS.inviteTitle, text: ZOOM_WORDS.inviteReady, installUrl: 'https://marketplace.zoom.us/apps/abc' })
  assert.equal(inviteState({ zoom: { invite: 'ready', installUrl: 'https://evil.example/zoom.us' } }).installUrl, null)
  const waiting = inviteState({ zoom: { invite: 'waiting' }, cloud: true })
  assert.equal(waiting.kind, 'waiting')
  assert.equal(waiting.text, UI_WORDS.zoomWaiting)
  assert.deepEqual(waiting.fallback, { source: 'tab', label: ZOOM_WORDS.inviteFallback, hint: ZOOM_WORDS.inviteFallbackHint })
  assert.match(waiting.fallback.hint, /Zoom, Google Meet and Microsoft Teams/)
  assert.equal(inviteState({ zoom: { invite: 'off' }, tabSupported: false }).fallback.source, 'mic', 'no tab sharing here: the microphone')
  assert.equal(inviteState({ zoom: { invite: 'off' } }).text, UI_WORDS.zoomOffHere)
  // an older server's answer (no invite field): both pieces on is ready
  assert.equal(inviteState({ zoom: { rtms: true, panel: true } }).kind, 'ready')
  assert.equal(inviteState({ zoom: { panel: true } }).kind, 'waiting')
  // the dialog carries it, and the owner's fixed sentence stays the zoomLine
  const view = dialogState({ source: 'zoom', zoom: { invite: 'waiting' }, cloud: true })
  assert.equal(view.invite.kind, 'waiting')
  assert.equal(view.zoomLine.text, UI_WORDS.zoomWaiting)
  assert.equal(ZOOM_WORDS.inviteTitle, 'Invite Slatebox to a Zoom meeting')
})

test('the + menu entry shows only while the canvas can open Listen to a call, and opens it on Zoom', () => {
  assert.equal(canAskToListen(), false)
  assert.equal(askToListen({ source: 'zoom' }), false)
  const asked = []
  let ready = true
  const off = onListenAsk({ ready: () => ready, ask: (o) => asked.push(o) })
  assert.equal(canAskToListen(), true)
  assert.equal(askToListen({ source: 'zoom' }), true)
  assert.deepEqual(asked, [{ source: 'zoom' }])
  ready = false
  assert.equal(canAskToListen(), false)
  assert.equal(askToListen({ source: 'zoom' }), false)
  off()
  assert.equal(canAskToListen(), false)
})

test('the panel inside Zoom: signing in by Zoom first, then the code way where Google will not run', async () => {
  assert.deepEqual(panelView({ signedIn: false, silent: 'trying', zoom: { inZoom: true } }), { kind: 'loading' })
  assert.deepEqual(panelView({ signedIn: false, silent: 'failed', zoom: { inZoom: true } }), { kind: 'sign-in', text: ZOOM_WORDS.signIn, code: true })
  assert.equal(panelView({ signedIn: false, zoom: { inZoom: false } }).code, false, 'outside Zoom: the normal sign-in only')
  assert.equal(panelView({ signedIn: true, flags: { rtms: true, panel: true }, zoom: { inZoom: false } }).code, true, 'in a browser: get a code')
  const calls = []
  const sdk = { getAppContext: async () => ({ context: 'sealed' }) }
  assert.deepEqual(await zoomSignIn({ sdk, login: async (o) => { calls.push(o) }, code: ' abcd-efgh ' }), { ok: true })
  assert.deepEqual(calls, [{ zoomPanel: { appContext: 'sealed', code: 'abcd-efgh' } }])
  assert.deepEqual(await zoomSignIn({ sdk, login: async (o) => { calls.push(o) } }), { ok: true })
  assert.deepEqual(calls[1], { zoomPanel: { appContext: 'sealed' } })
  const refused = await zoomSignIn({ sdk, login: async () => { throw Object.assign(new Error('x'), { error: 'bad-code', reason: ZOOM_WORDS.signInBadCode }) }, code: 'x' })
  assert.deepEqual(refused, { ok: false, code: 'bad-code', message: ZOOM_WORDS.signInBadCode })
  assert.equal((await zoomSignIn({ sdk: { getAppContext: async () => { throw new Error('no') } }, login: async () => {} })).code, 'not-in-zoom')
})
