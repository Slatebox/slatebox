// Opting out of Slatebox Live (enterprise/live/optout.mjs, enterprise/server/live/session.mjs and
// optout-route.mjs): a spoken "Slatebox opt out", a typed opt-out and the no-account page each drop
// that speaker's segments from that moment only (what they said before stays); "Slatebox stop" ends
// the session; the page shows only speaker labels (no slate content), escapes them and is rate
// limited; the activity log keeps a count, never a name.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/live-optout.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { createOptOuts, createRateLimit, isPublicSessionId, optOutPage, phraseIn, pickedSpeaker, publicSessionId } from '../enterprise/live/optout.mjs'
import { createWindow, windowTiming } from '../enterprise/live/window.mjs'
import { createCallSession } from '../enterprise/server/live/session.mjs'
import { createListenTickets, memoryTicketStore } from '../enterprise/server/live/tickets.mjs'
import { createListenMeter } from '../enterprise/server/live/listen-meter.mjs'
import { createLiveUsageIo, createRoster, createSessionRecord } from '../enterprise/server/live/store.mjs'
import { allowanceFor } from '../enterprise/server/live/allowance.mjs'
import { OPTOUT_ROUTE, PAGE_HEADERS, createLiveOptOut, optOutRoutes } from '../enterprise/server/live/optout-route.mjs'
import { liveEntries } from '../enterprise/server/live/audit.mjs'
import { liveConfig } from '../enterprise/live/config.mjs'
import { OPTOUT_WORDS, UPDATE_WORDS } from '../enterprise/common/live/words.mjs'
import { listenPrice } from '../web/app/server/metering/prices.mjs'
import { createMemoryCollection } from './fakes/mongo-memory.mjs'

const flush = async (n = 8) => { for (let i = 0; i < n; i++) await new Promise((resolve) => setImmediate(resolve)) }

test('the phrases, as speech to text writes them', () => {
  for (const text of ['Slatebox opt out', 'slatebox, opt out please', 'Slate box opt-out.', 'OK so — Slatebox: opt out', 'slate-box optout']) assert.equal(phraseIn(text), 'optout', text)
  for (const text of ['Slatebox stop', 'Slatebox, stop.', 'slate box please stop', 'Hey, Slatebox stop!']) assert.equal(phraseIn(text), 'stop', text)
  for (const text of ['stop the slate', 'we should opt out of the beta', 'Slatebox is great', 'the slateboxes stop here', 'Slatebox stopwatch', 'mySlatebox stop']) assert.equal(phraseIn(text), null, text)
  assert.equal(phraseIn('Slatebox stop, no wait, Slatebox opt out'), 'stop', 'the first one said')
})

test('from that moment: an opt-out drops later segments only, in the session and in the open window', () => {
  const out = createOptOuts()
  assert.equal(out.add('Ben', 30_000), true)
  assert.equal(out.add('Ben', 50_000), false, 'once')
  assert.equal(out.drops('Ben', 29_999), false, 'what Ben said before stays')
  assert.equal(out.drops('Ben', 30_000), true)
  assert.equal(out.drops('Ana', 40_000), false)
  const window = createWindow(windowTiming())
  window.add({ final: true, text: 'Before', speakerLabel: 'Ben', t0: 25_000, t1: 27_000 }, 1)
  window.add({ final: true, text: 'Also Ana', speakerLabel: 'Ana', t0: 28_000, t1: 29_000 }, 2)
  window.add({ final: true, text: 'After', speakerLabel: 'Ben', t0: 31_000, t1: 32_000 }, 3)
  window.drop('Ben', 30_000)
  assert.deepEqual(window.close(4).lines.map((l) => l.text), ['Before', 'Also Ana'])
})

// ---------- a session on a fake socket and a fake provider, with a hand-driven clock ----------
function fakeClient() {
  const client = new EventEmitter()
  client.readyState = 1
  client.bufferedAmount = 0
  client.got = []
  client.send = (data) => { if (typeof data === 'string') client.got.push(JSON.parse(data)) }
  client.close = (code, reason) => { client.readyState = 3; client.closed = { code, reason } }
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

async function session({ slateName = 'Secret roadmap' } = {}) {
  const c = clock()
  const config = liveConfig({})
  const tickets = createListenTickets({ store: memoryTicketStore() })
  const io = createLiveUsageIo(createMemoryCollection('liveUsage'))
  const roster = createRoster(createMemoryCollection('liveRoster'), { now: c.now })
  const got = { segments: [], optouts: [], ended: [], instructions: [] }
  const audits = []
  const streams = []
  let seq = 0
  const client = fakeClient()
  const s = createCallSession({
    client, config: () => config, cloud: false, now: c.now, setTimer: c.setTimer, clearTimer: c.clearTimer, setTick: c.setTick, clearTick: c.clearTick,
    log: { info() {}, warn() {}, error() {} }, newId: () => `s${++seq}`, roster, newPublicId: () => 'abcdefghjk',
    redeem: (ticket) => tickets.redeem(ticket),
    prepare: async (binding) => ({
      protocol: 'fake', connection: {}, model: 'nova-3', provider: 'deepgram', price: listenPrice('nova-3'), plan: 'self-host', orgId: 'team1',
      allowance: allowanceFor({ access: { on: true, plan: 'self-host', pool: null }, userId: binding.userId, config }), slate: { id: binding.slateId, shareId: 'share-1', name: slateName }, starterName: 'Ana Lopez',
    }),
    meterFor: ({ binding, prepared, sessionId }) => createListenMeter({ meter: null, cloud: false, io, allowance: prepared.allowance, config: () => config, userId: binding.userId, sessionId, model: prepared.model, price: prepared.price, now: c.now }),
    openStream: (opts) => {
      const stream = { inRate: 16000, write: () => true, close() { stream.closed = true }, emit: (event) => opts.onEvent(event) }
      streams.push(stream)
      return stream
    },
    pipelineFor: () => ({
      segment: (seg) => got.segments.push(seg), gap() {}, optout: (label, at) => got.optouts.push([label, at]),
      instruct: async (text) => { got.instructions.push(text); return { ok: true } }, undo: async () => ({ ok: true }), undoAll: async () => ({ ok: true }),
      end: async ({ reason }) => got.ended.push(reason), windows: () => 0,
    }),
    audit: { sessionStarted: async () => {}, sessionEnded: async () => {}, optOut: async (entry) => audits.push(liveEntries.optOut(entry)) },
    record: createSessionRecord(createMemoryCollection('liveSessions'), { now: c.now }),
  })
  const { ticket } = await tickets.mint({ userId: 'ana', surface: 'call.listen', slateId: 'slate-1' })
  client.say({ type: 'hello', ticket, v: 1, source: 'device' })
  await flush()
  streams[0].emit({ type: 'ready' })
  await flush()
  const ready = client.got.find((m) => m.type === 'ready')
  assert.ok(ready, 'the session is live')
  // what the provider heard: seconds from the start, as Deepgram's adapter gives it
  const say = async (speakerLabel, text, t0) => { streams[0].emit({ type: 'segment', final: true, speakerLabel, text, t0, t1: t0 + 1500 }); await flush() }
  return { c, client, s, got, audits, roster, ready, say, streams }
}
const heard = (got) => got.segments.map((seg) => `${seg.speakerLabel}: ${seg.text}`)
const statusSpeakers = (client) => client.got.filter((m) => m.type === 'status').at(-1).speakers

test('spoken "Slatebox opt out" drops that speaker from then on; the phrase itself is never folded; the log keeps a count', async () => {
  const x = await session()
  await x.say('Ben', 'The budget is tight this quarter.', 1_000)
  await x.say('Ana', 'Let us look at vendors.', 3_000)
  await x.say('Ben', 'Slatebox opt out.', 5_000)
  await x.say('Ben', 'My salary is too low.', 7_000)
  await x.say('Ana', 'We pick Acme.', 9_000)
  assert.deepEqual(heard(x.got), ['Ben: The budget is tight this quarter.', 'Ana: Let us look at vendors.', 'Ana: We pick Acme.'])
  assert.deepEqual(x.got.optouts, [['Ben', 5_000]], 'the open window drops Ben from the moment he said it')
  assert.deepEqual(statusSpeakers(x.client), [{ label: 'Ben', out: true }, { label: 'Ana', out: false }])
  assert.equal(x.audits.length, 1)
  assert.equal(x.audits[0].action, 'live.optout')
  assert.deepEqual(x.audits[0].details, { source: 'device', count: 1 })
  assert.doesNotMatch(JSON.stringify(x.audits[0]), /Ben/, 'never who')
  // the page shows Ben as no longer heard
  assert.deepEqual((await x.roster.page('abcdefghjk')).out, ['Ben'])
  x.s.end()
})

test('a typed opt-out drops later segments only; what was already said, even arriving late, stays', async () => {
  const x = await session()
  await x.say('Speaker 2', 'Ship the beta Friday.', 1_000)
  x.c.advance(10_000)
  x.client.say({ type: 'optout', speaker: 'Speaker 2' })
  await flush()
  // a sentence Speaker 2 began before they opted out arrives just after: it was said before
  await x.say('Speaker 2', 'And the icons too.', 9_500)
  await x.say('Speaker 2', 'Off the record now.', 10_500)
  await x.say('Speaker 1', 'Noted.', 11_000)
  assert.deepEqual(heard(x.got), ['Speaker 2: Ship the beta Friday.', 'Speaker 2: And the icons too.', 'Speaker 1: Noted.'])
  assert.deepEqual(x.got.optouts, [['Speaker 2', 10_000]])
  // the phrase typed as an instruction opts out the person who typed it (the one who started the
  // agent), by the name the call labels them with: this provider labels "Speaker N", so the agent
  // cannot tell which one is Ana and says so, marking no one out
  x.client.say({ type: 'instruct', text: 'Slatebox opt out' })
  await flush()
  assert.deepEqual(x.got.optouts, [['Speaker 2', 10_000]], 'no label this call never gave is marked out')
  assert.equal(x.client.got.filter((m) => m.type === 'notice').at(-1)?.reason, 'optout-unheard')
  assert.equal(x.audits.length, 1, 'no opt-out is logged that did not happen')
  assert.ok(!statusSpeakers(x.client).some((sp) => sp.label === 'Ana Lopez'))
  // once the call has labeled her by name (a huddle or Zoom names people), the same words work
  await x.say('Ana Lopez', 'I will take the notes.', 12_000)
  x.c.advance(3_000)
  x.client.say({ type: 'instruct', text: 'Slatebox opt out' })
  await flush()
  assert.deepEqual(x.got.optouts.at(-1)[0], 'Ana Lopez')
  assert.deepEqual(x.got.instructions, [], 'the phrase is never sent to the model')
  assert.equal(x.audits.at(-1).details.count, 2)
  x.s.end()
})

test('a spoken opt-out on a provider that gives no speaker labels is said to be impossible, never done', async () => {
  const x = await session()
  await x.say(null, 'Ship it Friday.', 1_000)
  await x.say(null, 'Slatebox opt out.', 2_000)
  await x.say(null, 'Still heard.', 3_000)
  assert.deepEqual(x.got.optouts, [])
  assert.equal(x.client.got.filter((m) => m.type === 'notice').at(-1)?.reason, 'optout-unknown')
  assert.deepEqual(x.got.segments.map((seg) => seg.text), ['Ship it Friday.', 'Still heard.'], 'the phrase itself is never folded')
  assert.equal(x.audits.length, 0)
  x.s.end()
})

test('"Slatebox stop", spoken or typed, ends the session', async () => {
  const spoken = await session()
  await spoken.say('Ana', 'Slatebox, stop.', 2_000)
  await flush()
  assert.equal(spoken.client.got.find((m) => m.type === 'closing')?.reason, 'ended')
  assert.deepEqual(spoken.got.segments, [], 'the phrase is not folded')
  assert.deepEqual(spoken.got.ended, ['ended'], 'the pipeline ends as for Stop (the recap follows)')
  const typed = await session()
  typed.client.say({ type: 'instruct', text: 'slatebox stop' })
  await flush()
  assert.equal(typed.client.got.find((m) => m.type === 'closing')?.reason, 'ended')
  assert.deepEqual(typed.got.instructions, [])
})

// ---------- the no-account page ----------
function fakeReq({ id, ip = '203.0.113.9', body = null, type = 'application/x-www-form-urlencoded' }) {
  const req = new EventEmitter()
  req.params = { id }
  req.socket = { remoteAddress: ip }
  req.headers = { 'content-type': type }
  if (body !== null) setImmediate(() => { req.emit('data', Buffer.from(body)); req.emit('end') })
  return req
}
function fakeRes() {
  const res = { statusCode: 200, headers: {}, body: '' }
  res.setHeader = (name, value) => { res.headers[name.toLowerCase()] = value }
  res.end = (body = '') => { res.body = String(body) }
  return res
}

test('the opt-out page: only the speaker labels, escaped, no slate content; a pick reaches the session within seconds', async () => {
  const x = await session({ slateName: 'Secret roadmap' })
  assert.equal(x.ready.optout, '/live/optout/abcdefghjk', 'ready names the page')
  await x.say('Priya', 'The secret plan is a March launch.', 1_000)
  await x.say('<b>Sam</b>', 'Sounds right.', 2_000)
  let now = Date.parse('2026-11-29T15:00:00Z')
  const routes = optOutRoutes({ roster: () => x.roster, now: () => now })
  assert.deepEqual(routes.map((r) => [r.method, r.path]), [['GET', OPTOUT_ROUTE], ['POST', OPTOUT_ROUTE]])
  const [get, post] = routes.map((r) => r.handler)
  const page = fakeRes()
  await get(fakeReq({ id: 'abcdefghjk' }), page)
  assert.equal(page.statusCode, 200)
  for (const [name, value] of Object.entries(PAGE_HEADERS)) assert.equal(page.headers[name.toLowerCase()], value)
  assert.match(page.body, /<button type="submit" name="speaker" value="Priya">Priya<\/button>/)
  assert.match(page.body, /&lt;b&gt;Sam&lt;\/b&gt;/, 'a label is text, never markup')
  assert.doesNotMatch(page.body, /<b>Sam/)
  assert.doesNotMatch(page.body, /Secret roadmap|secret plan|March|share-1|slate-1|Ana Lopez/i, 'nothing of the slate, the call or who started it')
  assert.doesNotMatch(page.body, /<script/i)
  // an id that is not a page's, or malformed: the same "ended" answer
  for (const id of ['zzzzzzzzzz', 'abc', '../../x']) {
    const res = fakeRes()
    await get(fakeReq({ id, ip: '203.0.113.10' }), res)
    assert.equal(res.statusCode, 404, id)
    assert.match(res.body, new RegExp(OPTOUT_WORDS.gone.slice(0, 30)))
  }
  // Priya picks her name
  const picked = fakeRes()
  await post(fakeReq({ id: 'abcdefghjk', body: 'speaker=Priya' }), picked)
  assert.equal(picked.statusCode, 200)
  assert.match(picked.body, /Done\. The agent no longer hears Priya\./)
  // a label the session never heard is refused
  const stranger = fakeRes()
  await post(fakeReq({ id: 'abcdefghjk', body: 'speaker=Mallory', ip: '203.0.113.11' }), stranger)
  assert.equal(stranger.statusCode, 400)
  // the session reads the page within seconds, and drops Priya from that moment
  x.c.advance(3_000)
  await x.c.tick(5_000)
  assert.equal(x.got.optouts.length, 1)
  assert.equal(x.got.optouts[0][0], 'Priya')
  await x.say('Priya', 'Off the record.', 5_000)
  await x.say('<b>Sam</b>', 'Agreed.', 6_000)
  assert.deepEqual(heard(x.got), ['Priya: The secret plan is a March launch.', '<b>Sam</b>: Sounds right.', '<b>Sam</b>: Agreed.'])
  // rate limited: by address, then by page
  let limited = null
  for (let i = 0; i < 25 && !limited; i += 1) {
    const res = fakeRes()
    await get(fakeReq({ id: 'abcdefghjk', ip: '198.51.100.7' }), res)
    if (res.statusCode === 429) limited = res
  }
  assert.ok(limited, 'one address is limited')
  assert.equal(limited.headers['retry-after'], '60')
  assert.match(limited.body, /Too many requests/)
  now += 61_000
  const fresh = fakeRes()
  await get(fakeReq({ id: 'abcdefghjk', ip: '198.51.100.7' }), fresh)
  assert.equal(fresh.statusCode, 200, 'a minute later it is open again')
  // the session ends: the page says so, and nobody can be opted out any more
  x.s.end()
  await flush()
  const ended = fakeRes()
  await get(fakeReq({ id: 'abcdefghjk', ip: '198.51.100.8' }), ended)
  assert.equal(ended.statusCode, 404)
})

test('the page\'s parts: ids, the body it reads, the limiter, the words', () => {
  const id = publicSessionId(new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 255]))
  assert.equal(id.length, 10)
  assert.ok(isPublicSessionId(id))
  assert.ok(!isPublicSessionId('ABCDEFGHJK') && !isPublicSessionId('abcdefghi0'), 'no capitals, no 0 or 1 or i or l or o')
  assert.equal(pickedSpeaker('speaker=Speaker%202'), 'Speaker 2')
  assert.equal(pickedSpeaker('{"speaker":"Sam\\nLee"}', 'application/json'), 'Sam Lee')
  assert.equal(pickedSpeaker('nothing=here'), null)
  let at = 0
  const limit = createRateLimit({ limit: 2, windowMs: 1000, now: () => at, keys: 2 })
  assert.deepEqual([limit.take('a'), limit.take('a'), limit.take('a')], [true, true, false])
  at = 1000
  assert.equal(limit.take('a'), true)
  limit.take('b')
  limit.take('c')
  assert.equal(limit.take('a'), true, 'the oldest key was forgotten')
  const html = optOutPage({ state: 'pick', labels: [], words: OPTOUT_WORDS })
  assert.match(html, new RegExp(OPTOUT_WORDS.nobody.slice(0, 40)))
  assert.doesNotMatch(Object.values(OPTOUT_WORDS).filter((w) => typeof w === 'string').join(' '), /\bAI\b|\b(Pro|Business|price|pay)\b/, 'agent, not AI; no plan or price on a page anyone opens')
})

test('live.optOut: the person who started the session stops the agent hearing a speaker it heard', async () => {
  const x = await session()
  await x.say('Ben', 'Hello there team.', 1_000)
  const sessions = { get: async (id) => (id === 's1' ? { _id: 's1', userId: 'ana' } : null) }
  const optOut = createLiveOptOut({ sessions, roster: x.roster })
  assert.deepEqual(await optOut({ sessionId: 's1', userId: 'ben', speaker: 'Ben' }), { ok: false, code: 'not_found', message: UPDATE_WORDS.notYours })
  assert.equal((await optOut({ sessionId: 's1', userId: 'ana', speaker: 'Nobody' })).code, 'unknown_speaker')
  assert.deepEqual(await optOut({ sessionId: 's1', userId: 'ana', speaker: 'Ben' }), { ok: true, message: OPTOUT_WORDS.done('Ben') })
  await x.c.tick(5_000)
  await x.say('Ben', 'Private words.', 9_000)
  assert.deepEqual(heard(x.got), ['Ben: Hello there team.'])
  x.s.end()
})
