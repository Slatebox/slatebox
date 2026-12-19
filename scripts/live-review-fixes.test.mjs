// Slatebox Live: the review's findings, each held by a test (2026-11-29).
//   undo, undo everything, catch up and instructions from an action join the session's queue (and its
//   lease across servers), so undo never takes back a window that is still saving
//   an opt-out read after a window closed still drops that speaker from the window before the fold
//   a session carried on from another server is not refused by the new-session gates
//   a minute that cannot be counted ends the session; a move gives back what is left of its minute
//   the old server's last minutes and cost land on the row after a move
//   after a provider reconnect, call times start at the new stream's ready
//   a resumed session drops who opted out before from its first word
//   a stop asked through another server ends the session
//   the import gives its minutes back when nothing came of it, and forgets a retention-0 call
//   the Zoom panel binds only the meeting Zoom's context names
//   a call no server carried on gets its recap, and a retention-0 call is forgotten
//   the opt-out page's limit counts the real address, never a forged X-Forwarded-For
//   the gate, the Zoom bar and the ended bar: the actions that match the words
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/live-review-fixes.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { liveRig } from './fakes/live-rig.mjs'
import { createMemoryCollection } from './fakes/mongo-memory.mjs'
import { createLiveStore, createLiveUsageIo, createRoster, createSessionRecord } from '../enterprise/server/live/store.mjs'
import { createListenMeter } from '../enterprise/server/live/listen-meter.mjs'
import { admitSession, allowanceFor, usageKeys } from '../enterprise/server/live/allowance.mjs'
import { createLiveOpen } from '../enterprise/server/live/open.mjs'
import { createCallSession } from '../enterprise/server/live/session.mjs'
import { createListenTickets, memoryTicketStore } from '../enterprise/server/live/tickets.mjs'
import { createZoomImport } from '../enterprise/server/live/zoom/import.mjs'
import { createZoomPanel } from '../enterprise/server/live/zoom/panel.mjs'
import { createZoomLinks, createZoomStreams } from '../enterprise/server/live/zoom/streams.mjs'
import { sealAppContext } from '../enterprise/server/live/zoom/app-context.mjs'
import { finalizeStranded, forgetCall } from '../enterprise/server/live/retention.mjs'
import { requestAddress } from '../web/app/server/metering/client-address.mjs'
import { liveGate, AI_CONTROL_PATH, PRO_SHEET_PATH } from '../enterprise/client/live/gate-model.mjs'
import { zoomBar } from '../enterprise/client/live/zoom-panel-model.mjs'
import { RECAPPED_REASONS, afterUndoAll, barState, initialLiveState } from '../enterprise/client/live/live-ui-model.mjs'
import { RECAP_REASONS } from '../enterprise/live/recap.mjs'
import { liveConfig } from '../enterprise/live/config.mjs'
import { UPDATE_WORDS, ZOOM_WORDS } from '../enterprise/common/live/words.mjs'
import { listenPrice } from '../web/app/server/metering/prices.mjs'

const flush = async (n = 8) => { for (let i = 0; i < n; i++) await new Promise((resolve) => setImmediate(resolve)) }

// ---------- the queue and the lease ----------

test('an undo from an action while a window is saving waits for it, and takes back that window', async () => {
  const r = await liveRig()
  await r.playTo(5 * 15_000 - 1)
  const before = (await r.store.receipts.list(r.sessionId)).length
  // window 6's note save lands, then holds before its receipt is written
  let release
  const held = new Promise((resolve) => { release = resolve })
  const apply = r.app.slates.apply
  let holding = false
  r.app.slates.apply = async (...args) => {
    const out = await apply(...args)
    if (!holding) { holding = true; await held }
    return out
  }
  const playing = r.playTo(6 * 15_000 - 1)
  for (let i = 0; i < 200 && !holding; i++) await flush(1)
  assert.equal(holding, true, 'window 6 is between its save and its receipt')
  const undoing = r.pipeline.undo({ sessionId: r.sessionId, userId: 'ana' })
  await flush()
  release()
  await playing
  const out = await undoing
  const receipts = await r.store.receipts.list(r.sessionId)
  assert.equal(receipts.length, before + 1)
  assert.equal(out.ok, true)
  assert.equal(out.receiptId, receipts.at(-1)._id, 'the window that was saving is the one taken back')
  // each receipt marked undone is the one whose run was taken back
  for (const receipt of receipts) {
    const undone = receipt.operationRunIds.map((id) => r.app.runs.find((run) => run._id === id)?.undoneBy ?? null)
    assert.ok(undone.every((u) => Boolean(u) === Boolean(receipt.undoneAt)), receipt._id)
  }
})

test('an action for a session another server runs waits for its lease; a lease never freed is free again later', async () => {
  const sessions = createSessionRecord(createMemoryCollection('liveSessions'))
  await sessions.start({ _id: 's1', run: 'r1', userId: 'ana', slateId: 'slate', lastTickAt: new Date() })
  assert.equal(await sessions.lease('s1', 'a', 60_000), true)
  assert.equal(await sessions.lease('s1', 'b', 60_000), false, 'one holder at a time')
  assert.equal(await sessions.lease('s1', 'a', 60_000), true, 'its holder keeps it')
  await sessions.release('s1', 'a')
  assert.equal(await sessions.lease('s1', 'b', 60_000), true)
  let at = Date.now()
  const late = createSessionRecord(createMemoryCollection('liveSessions'), { now: () => at })
  await late.start({ _id: 's2', run: 'r1', userId: 'ana', slateId: 'slate', lastTickAt: new Date() })
  assert.equal(await late.lease('s2', 'gone-server', 1_000), true)
  at += 1_500
  assert.equal(await late.lease('s2', 'next', 1_000), true, 'a server that stopped mid-save frees it')
  assert.equal(await late.lease('no-row', 'x', 1_000), true, 'no row: nothing to share')
})

test('an undo that finds another run taken back never marks its receipt undone', async () => {
  const errors = []
  const r = await liveRig({ log: { warn() {}, error: (m) => errors.push(m) } })
  await r.playTo(5 * 15_000 - 1)
  const newest = (await r.store.receipts.list(r.sessionId)).at(-1)
  const undo = r.app.slates.undo
  r.app.slates.undo = async (...args) => ({ ...(await undo(...args)), undone: 'someone-elses-run' })
  const out = await r.pipeline.undo({ sessionId: r.sessionId, userId: 'ana' })
  assert.deepEqual([out.ok, out.code, out.message], [false, 'mismatch', UPDATE_WORDS.undoMismatch])
  assert.equal((await r.store.receipts.list(r.sessionId)).find((x) => x._id === newest._id).undoneAt, null)
  assert.equal(errors.length, 1)
})

// ---------- opt-outs and windows ----------

test('an opt-out read after its window closed still keeps that speaker out of the fold', async () => {
  const outs = new Map()
  let refreshed = 0
  const r = await liveRig({
    sinkOptions: {
      isOut: (label, t0) => outs.has(label) && t0 >= outs.get(label),
      // the session reads the opt-out page just before the window is folded
      refreshOuts: async () => { refreshed += 1; outs.set('Cy', 0) },
    },
  })
  await r.playTo(6 * 15_000 - 1)
  assert.ok(refreshed > 0)
  const folded = JSON.stringify(r.model.calls)
  assert.doesNotMatch(folded, /fix the Okta callback/, 'Cy\'s words never reach the model')
  assert.doesNotMatch(folded, /QA found a crash/)
  assert.match(folded, /Only Okta so far/, 'the others are folded as ever')
  assert.ok(!(await r.rows()).some((row) => row.key.includes('fix-okta')))
})

// ---------- the session: moves, minutes, reconnects, stops ----------

function fakeClient() {
  const client = new EventEmitter()
  client.readyState = 1
  client.bufferedAmount = 0
  client.got = []
  client.send = (data) => { if (typeof data === 'string') client.got.push(JSON.parse(data)) }
  client.close = () => { client.readyState = 3 }
  client.ping = () => {}
  client.say = (msg) => client.emit('message', Buffer.from(JSON.stringify(msg)), false)
  return client
}
function clock(start = Date.parse('2026-11-29T15:00:00Z')) {
  let at = start
  const timers = []
  return {
    now: () => at,
    advance: (ms) => { at += ms },
    setTimer: (fn, ms) => { const h = { fn, ms }; timers.push(h); return h },
    clearTimer: (h) => { const i = timers.indexOf(h); if (i >= 0) timers.splice(i, 1) },
    setTick: (fn, ms) => { const h = { fn, ms, tick: true }; timers.push(h); return h },
    clearTick: (h) => { const i = timers.indexOf(h); if (i >= 0) timers.splice(i, 1) },
    tick: async (ms) => { for (const h of timers.filter((x) => x.tick && x.ms === ms)) h.fn(); await flush() },
  }
}

async function session({ meterFor = null, resume = null, roster = null, record = null } = {}) {
  const c = clock()
  const config = liveConfig({})
  const tickets = createListenTickets({ store: memoryTicketStore() })
  const io = createLiveUsageIo(createMemoryCollection('liveUsage'))
  const got = { segments: [], pipelineArgs: null }
  const streams = []
  const client = fakeClient()
  const s = createCallSession({
    client, config: () => config, cloud: false, now: c.now, setTimer: c.setTimer, clearTimer: c.clearTimer, setTick: c.setTick, clearTick: c.clearTick,
    log: { info() {}, warn() {}, error() {} }, newId: (() => { let n = 0; return () => `s${++n}` })(), roster, newPublicId: () => 'abcdefghjk', record,
    redeem: (ticket) => tickets.redeem(ticket),
    prepare: async (binding) => ({
      protocol: 'fake', connection: {}, model: 'nova-3', provider: 'deepgram', price: listenPrice('nova-3'), plan: 'self-host', orgId: 'team1',
      allowance: allowanceFor({ access: { on: true, plan: 'self-host', pool: null }, userId: binding.userId, config }), slate: { id: binding.slateId, shareId: 'share-1' }, starterName: 'Ana Lopez',
    }),
    meterFor: meterFor || (({ binding, prepared, sessionId }) => createListenMeter({ meter: null, cloud: false, io, allowance: prepared.allowance, config: () => config, userId: binding.userId, sessionId, model: prepared.model, price: prepared.price, now: c.now })),
    openStream: (opts) => {
      const stream = { inRate: 16000, write: () => true, close() {}, state: () => 'ready', emit: (event) => opts.onEvent(event) }
      streams.push(stream)
      return stream
    },
    pipelineFor: (args) => {
      got.pipelineArgs = args
      return { segment: (seg) => got.segments.push(seg), gap() {}, optout() {}, instruct: async () => ({ ok: true }), undo: async () => ({ ok: true }), end: async () => {}, windows: () => 0 }
    },
  })
  const { ticket } = await tickets.mint({ userId: 'ana', surface: 'call.listen', slateId: 'slate-1', ...(resume && { resume }) })
  client.say({ type: 'hello', ticket, v: 1, source: 'device' })
  await flush()
  streams[0].emit({ type: 'ready' })
  await flush()
  return { c, client, s, got, streams }
}

test('a minute that cannot be counted ends the session (twice in a row), never listening on unmetered', async () => {
  let fail = false
  const x = await session({
    meterFor: () => ({ start: async () => ({ ok: true, leftMinutes: 10 }), tick: async () => { if (fail) throw new Error('mongo down'); return { ok: true, leftMinutes: 9 } }, rest: async () => ({ ok: true }), heard() {}, end: async () => ({ ok: true }), minutes: () => 1, costMicros: () => 0, leftMinutes: () => 9 }),
  })
  fail = true
  await x.c.tick(60_000)
  assert.equal(x.s.state(), 'live', 'one failure is a blip')
  await x.c.tick(60_000)
  assert.equal(x.s.state(), 'closed')
  assert.equal(x.client.got.find((m) => m.type === 'closing')?.reason, 'unavailable')
})

test('the pipeline is told who opted out, and asks again before each window', async () => {
  const x = await session()
  assert.equal(typeof x.got.pipelineArgs.isOut, 'function')
  assert.equal(typeof x.got.pipelineArgs.refreshOuts, 'function')
  x.client.say({ type: 'optout', speaker: 'Speaker 2' })
  await flush()
  assert.equal(x.got.pipelineArgs.isOut('Speaker 2', Number.MAX_SAFE_INTEGER), true)
  assert.equal(x.got.pipelineArgs.isOut('Speaker 1', Number.MAX_SAFE_INTEGER), false)
  x.s.end()
})

test('after a provider reconnect, call times start at the new stream\'s ready; renumbered speakers are said', async () => {
  const x = await session()
  x.streams[0].emit({ type: 'segment', final: true, speakerLabel: 'Speaker 2', text: 'Hello there.', t0: 0, t1: 500 })
  x.client.say({ type: 'optout', speaker: 'Speaker 2' })
  await flush()
  x.c.advance(30_000)
  x.streams[0].emit({ type: 'closed', unexpected: true })
  await flush()
  assert.equal(x.client.got.filter((m) => m.type === 'notice').at(-1).reason, 'renumbered')
  x.c.advance(10_000) // the new stream takes 10 s to come up
  x.streams[1].emit({ type: 'ready' })
  await flush()
  x.streams[1].emit({ type: 'segment', final: true, speakerLabel: 'Speaker 1', text: 'Back again now.', t0: 0, t1: 500 })
  await flush()
  assert.equal(x.got.segments.at(-1).t0, 40_000, 'said 40 s into the call, not 30 s')
  x.s.end()
})

test('a resumed session drops who opted out before from its first word, before the page is read again', async () => {
  const c = clock()
  const roster = createRoster(createMemoryCollection('liveRoster'), { now: c.now })
  const page = await roster.open('s1', () => 'abcdefghjk')
  await roster.speakers(page, ['Speaker 2'])
  await roster.optOut(page, 'Speaker 2')
  const x = await session({ roster, resume: { sessionId: 's1', elapsedMs: 60_000 } })
  x.streams[0].emit({ type: 'segment', final: true, speakerLabel: 'Speaker 2', text: 'My private words.', t0: 100, t1: 600 })
  x.streams[0].emit({ type: 'segment', final: true, speakerLabel: 'Speaker 1', text: 'Shared words.', t0: 200, t1: 700 })
  await flush()
  assert.deepEqual(x.got.segments.map((seg) => seg.text), ['Shared words.'])
  x.s.end()
})

test('a stop asked through another server ends the session within its next read', async () => {
  const c = clock()
  const record = createSessionRecord(createMemoryCollection('liveSessions'), { now: c.now })
  const x = await session({ record })
  await flush()
  await record.askStop(x.s.id)
  await x.c.tick(5_000)
  await flush()
  assert.equal(x.client.got.find((m) => m.type === 'closing')?.reason, 'ended')
})

// ---------- gates and minutes ----------

test('a session carried on from another server is not refused by the new-session gates', async () => {
  const config = liveConfig({ live: { hold: 'new-sessions' } })
  const io = createLiveUsageIo(createMemoryCollection('liveUsage'))
  assert.equal((await admitSession(io, { allowance: null, config, cloud: true })).code, 'held')
  assert.equal((await admitSession(io, { allowance: null, config, cloud: true, running: true })).ok, true)
  assert.equal((await admitSession(io, { allowance: null, config: liveConfig({ live: { hold: 'all' } }), cloud: true, running: true })).code, 'held', 'the all hold stops running calls too')
  // the day's budget reached: new sessions wait, a running one goes on
  const spent = liveConfig({ live: { dailyBudgetMicros: 1 } })
  await io.add(usageKeys.global(Date.now()), { micros: 5 })
  assert.equal((await admitSession(io, { allowance: null, config: spent, cloud: true })).code, 'budget')
  assert.equal((await admitSession(io, { allowance: null, config: spent, cloud: true, running: true })).ok, true)
  // and so does prepare at the next server
  const open = createLiveOpen({
    config: () => config, cloud: false, io, person: async () => ({ user: { _id: 'ana', emails: [{ verified: true }] }, org: null }),
    findSlate: async () => ({ _id: 'slate-1' }), canEdit: async () => true, tickets: {},
    resolveListen: async () => ({ connection: { protocol: 'deepgram-listen', apiKey: 'k', model: 'nova-3', baseUrl: 'https://api.deepgram.com' } }),
  })
  assert.equal((await open.prepare({ surface: 'call.listen', userId: 'ana', slateId: 'slate-1' })).error, 'budget')
  assert.ok((await open.prepare({ surface: 'call.listen', userId: 'ana', slateId: 'slate-1', resume: { sessionId: 's1', elapsedMs: 5_000 } })).protocol)
})

test('a move gives back what is left of the minute it was in; the next server takes its own', async () => {
  let at = Date.parse('2026-11-29T15:00:00Z')
  const io = createLiveUsageIo(createMemoryCollection('liveUsage'))
  const config = liveConfig({})
  const allowance = { metered: true, plan: 'pro', key: usageKeys.user('ana', at), cap: 600, personKey: null }
  const meter = createListenMeter({ meter: null, cloud: true, io, allowance, config: () => config, userId: 'ana', sessionId: 's1', model: 'nova-3', price: listenPrice('nova-3'), now: () => at })
  await meter.start()
  at += 15_000 // 15 s into its first minute, the server stops
  await meter.end({ heard: true, reason: 'moving' })
  assert.equal((await io.get(allowance.key)).milli, 250, 'a quarter of a minute used')
  const next = createListenMeter({ meter: null, cloud: true, io, allowance, config: () => config, userId: 'ana', sessionId: 's1', model: 'nova-3', price: listenPrice('nova-3'), now: () => at })
  await next.start()
  assert.equal((await io.get(allowance.key)).milli, 1250)
})

test('the old server\'s last minutes and cost land on the row after the next server took it', async () => {
  const sessions = createMemoryCollection('liveSessions')
  const record = createSessionRecord(sessions)
  await record.start({ _id: 's1', run: 'old', userId: 'ana', slateId: 'x', lastTickAt: new Date() })
  await record.tick('s1', 'old', { lastTickAt: new Date() }, { minutes: 3, costMicros: 300 })
  await record.start({ _id: 's1', run: 'new', userId: 'ana', slateId: 'x', lastTickAt: new Date(), resumed: true })
  await record.end('s1', 'old', { state: 'moving', reason: 'moving', endedAt: new Date() }, { minutes: 1, costMicros: 100 })
  const row = await sessions.findOne({ _id: 's1' })
  assert.deepEqual([row.minutes, row.costMicros], [4, 400], 'counted')
  assert.equal(row.state, 'open', 'the old server never closes the new one\'s row')
  assert.equal(row.run, 'new')
})

// ---------- the after-call import ----------

function importRig({ ok = true, days = 0, throws = false } = {}) {
  const usage = createMemoryCollection('liveUsage')
  const io = createLiveUsageIo(usage)
  const at = Date.parse('2026-11-29T15:00:00Z')
  const allowance = { metered: true, plan: 'pro', key: usageKeys.user('ana', at), cap: 600, personKey: null }
  const forgotten = []
  const importer = createZoomImport({
    config: () => liveConfig({}), cloud: true, io, now: () => at,
    vet: async () => ({ slate: { _id: 'slate-1', shareId: 'share-1' }, plan: 'pro', allowance, user: { _id: 'ana' }, org: null }),
    readOwnTools: async () => ({ result: { meeting: { topic: 'Standup', minutes: 40 }, lines: [{ speaker: 'Ana', text: 'Ship Friday.', t0: 0, t1: 1000 }] } }),
    pipeline: { importCall: async () => { if (throws) throw new Error('model down'); return ok ? { ok: true, windows: 1, updates: 2, recap: true } : { ok: false, windows: 1, updates: 0, code: 'nothing_found' } } },
    sessions: { start: async () => {}, end: async () => {} },
    links: { link: async () => {} },
    retentionFor: async () => days,
    forget: async (id) => forgotten.push(id),
    newId: (() => { let n = 0; return () => `imp${++n}` })(),
  })
  return { importer, io, allowance, forgotten }
}

test('the import gives its minutes back when nothing came of it, and forgets a call kept with no transcript', async () => {
  const good = importRig({ ok: true })
  const out = await good.importer.importMeeting({ kind: 'person', userId: 'ana' }, { shareId: 'share-1' })
  assert.equal(out.ok, true)
  assert.equal((await good.io.get(good.allowance.key)).milli, 10_000, 'a quarter of 40 minutes')
  assert.deepEqual(good.forgotten, [out.sessionId], 'retention 0: its ledger goes as the import ends')
  assert.match(out.message, /Undo everything from this call/)
  const empty = importRig({ ok: false })
  await empty.importer.importMeeting({ kind: 'person', userId: 'ana' }, { shareId: 'share-1' })
  assert.equal((await empty.io.get(empty.allowance.key)).milli, 0, 'nothing saved: the minutes come back')
  const failed = importRig({ throws: true, days: 7 })
  await assert.rejects(failed.importer.importMeeting({ kind: 'person', userId: 'ana' }, { shareId: 'share-1' }), /model down/)
  assert.equal((await failed.io.get(failed.allowance.key)).milli, 0)
  assert.deepEqual(failed.forgotten, [], 'a call kept 7 days keeps its records')
})

test('importReady: a plan without the import is said up front, with its upgrade gate', async () => {
  const importer = createZoomImport({
    config: () => liveConfig({}), hasRef: async () => true,
    statusOf: async () => ({ available: false, code: 'needs-plan', message: 'Upgrade', plan: null, gate: { manager: false, onTeam: false, proOnSale: true } }),
  })
  const ready = await importer.importReady({ userId: 'ana' })
  assert.deepEqual([ready.on, ready.connected, ready.available, ready.code], [true, true, false, 'needs-plan'])
  const gate = liveGate({ status: ready, cloud: true, ...ready.gate })
  assert.deepEqual(gate.action, { kind: 'link', to: PRO_SHEET_PATH, label: 'Get Slatebox Pro' })
  // no speech-to-text provider does not stop an import
  const noStt = createZoomImport({ config: () => liveConfig({}), hasRef: async () => true, statusOf: async () => ({ available: false, code: 'no-provider' }) })
  assert.equal((await noStt.importReady({ userId: 'ana' })).available, true)
})

// ---------- the Zoom panel ----------

test('the Zoom panel binds only the meeting Zoom\'s sealed context names, and remembers who opened it', async () => {
  const app = { clientId: 'cid', clientSecret: 'secret' }
  const streams = createZoomStreams(createMemoryCollection('liveZoomStreams'))
  const panel = createZoomPanel({
    config: () => liveConfig({ live: { zoom: { rtms: true, panel: true } } }), app: async () => app,
    vet: async () => ({ slate: { _id: 'slate-1', shareId: 'share-1' }, plan: 'business', starterName: 'Ana' }),
    streams, links: createZoomLinks(createMemoryCollection('liveZoomLinks')),
  })
  const seal = (claims) => sealAppContext({ uid: 'zoomAna', ts: Date.now(), ...claims }, app.clientSecret)
  const ana = { kind: 'person', userId: 'ana' }
  const refused = (e) => e.code === 'not-this-meeting'
  await assert.rejects(panel.prepare(ana, { shareId: 'share-1', meetingUuid: 'someone-elses', appContext: seal({ typ: 'panel' }) }), refused, 'outside a meeting: no mid binds nothing')
  await assert.rejects(panel.prepare(ana, { shareId: 'share-1', meetingUuid: 'someone-elses', appContext: seal({ typ: 'meeting', mid: 'mine' }) }), refused)
  await assert.rejects(panel.prepare(ana, { shareId: 'share-1', meetingUuid: 'mine', appContext: seal({ typ: 'webinar-ish', mid: 'mine' }) }), refused)
  const ok = await panel.prepare(ana, { shareId: 'share-1', meetingUuid: 'mine', appContext: seal({ typ: 'meeting', mid: 'mine' }) })
  assert.equal(ok.state, 'pending')
  const row = await streams.get('mine')
  assert.deepEqual([row.zoomUserId, row.plan], ['zoomAna', 'business'])
  assert.equal(await streams.claim('mine', 'st1', 'zoomMallory'), null, 'another Zoom user\'s stream takes nothing')
  assert.equal((await streams.claim('mine', 'st1', 'zoomAna')).state, 'running')
  // the panel's minutes say the team's pool for Business
  const state = await panel.state(ana, { meetingUuid: 'mine' })
  assert.equal(state.plan, 'business')
  const bar = zoomBar({ ...state, state: 'listening', minutesLeft: 120 }, { cloud: true })
  assert.equal(bar.bar.minutes, '120 listening minutes left for your team this month.')
})

// ---------- calls no server carried on ----------

test('a call no server carried on gets its recap, once, and a call kept with no transcript is forgotten', async () => {
  const now = Date.parse('2026-11-29T15:00:00Z')
  const store = createLiveStore((name) => createMemoryCollection(name), { now: () => now })
  const old = new Date(now - 10 * 60_000)
  await store.sessions.insertOne({ _id: 'moved', state: 'moving', source: 'device', userId: 'ana', slateId: 'x', lastTickAt: old })
  await store.sessions.insertOne({ _id: 'fresh', state: 'moving', source: 'device', userId: 'ana', slateId: 'x', lastTickAt: new Date(now - 30_000) })
  await store.sessions.insertOne({ _id: 'paused-zoom', state: 'moving', source: 'zoom.rtms', userId: 'ana', slateId: 'x', lastTickAt: old })
  await store.ledger.insertOne({ _id: 'moved:a', sessionId: 'moved', key: 'a', text: 'a paraphrase' })
  await store.rosterRows.insertOne({ _id: 'page1', sessionId: 'moved', labels: [], out: [], open: true })
  const finalized = []
  const run = () => finalizeStranded({ store, finalize: async (id) => finalized.push(id), retentionOf: async () => 0, now, log: { warn() {} } })
  assert.equal(await run(), 1)
  assert.deepEqual(finalized, ['moved'], 'a Zoom pause has 35 minutes to resume; a fresh move is not stranded yet')
  assert.equal((await store.sessions.findOne({ _id: 'moved' })).state, 'ended')
  assert.equal(await store.ledger.countDocuments({ sessionId: 'moved' }), 0, 'retention 0: forgotten')
  assert.equal((await store.rosterRows.findOne({ _id: 'page1' })).open, false)
  assert.equal(await run(), 0, 'once')
  assert.equal(typeof forgetCall, 'function')
})

// ---------- the opt-out page's address ----------

test('the opt-out page counts the real address: a forged X-Forwarded-For is never trusted', () => {
  const req = (xff) => ({ socket: { remoteAddress: '10.0.0.5' }, headers: { 'x-forwarded-for': xff } })
  assert.equal(requestAddress(req('1.2.3.4'), { forwardedCount: 0 }), '10.0.0.5', 'no proxies: the peer')
  assert.equal(requestAddress({ ip: '9.9.9.9', ...req('1.2.3.4') }, { forwardedCount: 0 }), '10.0.0.5')
  // one proxy in front: the hop it wrote (the rightmost), never what the caller put before it
  assert.equal(requestAddress(req('6.6.6.6, 203.0.113.9'), { forwardedCount: 1 }), '203.0.113.9')
  assert.equal(requestAddress(req(undefined), { forwardedCount: 1 }), '10.0.0.5')
})

// ---------- the actions match the words ----------

test('a team member is offered their own Pro beside asking an admin; a self-host admin gets AI control', () => {
  const needsPlan = { available: false, code: 'needs-plan', plan: null }
  const member = liveGate({ status: { ...needsPlan, lapsed: true }, cloud: true, onTeam: true, proOnSale: true })
  assert.equal(member.action.kind, 'ask')
  assert.deepEqual(member.more, { kind: 'link', to: PRO_SHEET_PATH, label: 'Get Slatebox Pro' })
  assert.match(member.text, /Slatebox Pro for yourself/)
  assert.equal(liveGate({ status: needsPlan, cloud: true, onTeam: true, proOnSale: false }).more, undefined, 'no button that leads nowhere')
  assert.equal(liveGate({ status: needsPlan, cloud: true, manager: true, onTeam: true, proOnSale: true }).more, undefined)
  const admin = liveGate({ status: { available: false, code: 'no-provider' }, cloud: false, serverAdmin: true })
  assert.deepEqual(admin.action, { kind: 'link', to: AI_CONTROL_PATH, label: 'Open AI control' })
  assert.equal(liveGate({ status: { available: false, code: 'no-provider' }, cloud: false }).action, null)
})

test('after the call, Undo everything stays on the bar and on the Zoom panel', () => {
  assert.deepEqual([...RECAPPED_REASONS], [...RECAP_REASONS])
  const ended = { ...initialLiveState, phase: 'ended', sessionId: 's1', saves: 3, closing: { reason: 'ended', message: 'The agent stopped listening.' } }
  const bar = barState(ended)
  assert.equal(bar.controls.undoAll, true)
  const after = afterUndoAll(ended, { ok: true, count: 4, message: 'The agent took back all 4 of its updates from this call.' })
  assert.equal(barState(after).controls.undoAll, false)
  assert.equal(barState(after).note, 'The agent took back all 4 of its updates from this call.')
  assert.equal(barState({ ...ended, saves: 0, closing: { reason: 'error', message: 'x' } }).controls.undoAll, false, 'nothing saved: no button')
  const zoomEnded = zoomBar({ state: 'ended', sessionId: 's1', undoable: 2 }, { cloud: true })
  assert.deepEqual([zoomEnded.kind, zoomEnded.undoAll, zoomEnded.text], ['ended', true, ZOOM_WORDS.stopped])
  assert.equal(zoomBar({ state: 'ended', sessionId: 's1', undoable: 0 }).undoAll, false)
})

test('the Listening badge publication takes a row away when its session ends, without reading the gone session', async () => {
  const { readFileSync } = await import('node:fs')
  const source = readFileSync(new URL('../enterprise/server/live/meteor.js', import.meta.url), 'utf8')
  const show = source.slice(source.indexOf('const show = async (id, doc) =>'), source.indexOf('const fields = { userId: 1, slateId: 1'))
  assert.match(show, /const row = doc \? listeningRow\(doc,/, 'removed (doc null) never reads doc.userId')
  assert.match(source, /removed: \(id\) => \{ docs\.delete\(id\); show\(id, null\) \}/)
})
