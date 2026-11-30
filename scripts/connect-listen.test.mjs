// Slatebox Cloud Connect's listen relay core (docs/cloud-connect.md §7): speech to text for a paired
// server's Live, paid by the Cloud team a minute at a time (held before it starts, charged on the
// tick), closing { reason: 'cap' } when a minute can't be held, 2 streams per server and 4 per team,
// only the events the install already reads, and audio passed to the provider stream and nowhere else.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createListenRelay, MINUTE_MS } from '../enterprise/server/connect-hub/relay/listen.mjs'
import { createConnectMeter, memoryMeterIo } from '../enterprise/server/connect-hub/meter.mjs'

function fakeTimers() {
  const timers = new Map()
  let n = 0
  return {
    setInterval: (fn, ms) => (timers.set(++n, { fn, ms }), n),
    clearInterval: (id) => timers.delete(id),
    async tick() {
      for (const { fn } of [...timers.values()]) fn()
      await new Promise((resolve) => setTimeout(resolve, 5))
    },
    count: () => timers.size,
  }
}

function setup({ balance = 0, pool = null, openStt = null, stillActive } = {}) {
  const io = memoryMeterIo()
  io.wallets.set('org:teamA', { _id: 'org:teamA', balanceMicros: balance, heldMicros: 0 })
  const meter = createConnectMeter({ io, poolFor: async () => pool, policy: async () => ({ cloudMicrosPerDay: Infinity, marginPercent: 0 }) })
  const stt = { frames: [], finished: 0, emit: null }
  const timers = fakeTimers()
  const relay = createListenRelay({
    meter,
    minuteMicros: () => 4300,
    timers,
    ...(stillActive && { stillActive }),
    openStt: openStt || ((onEvent) => {
      stt.emit = onEvent
      return { audio: (frame) => stt.frames.push(frame), finish: () => { stt.finished += 1 }, close: () => {} }
    }),
  })
  return { io, relay, stt, timers, meter }
}
const held = (io) => ({
  wallet: io.wallets.get('org:teamA')?.heldMicros || 0,
  counters: [...io.counters.values()].reduce((sum, c) => sum + (c.heldMicros || 0) + (c.heldVoiceMinutes || 0) + (c.heldAiMicros || 0), 0),
})
const install = (id = 'ci_one', orgId = 'teamA') => ({ _id: id, orgId, limits: {} })

test('a stream holds its first minute before it opens, and is refused when it can\'t', async () => {
  const none = setup()
  await assert.rejects(none.relay.start({ install: install(), send: () => {}, close: () => {} }), { code: 'plan_required' })
  assert.equal(none.relay.openCount({}), 0)
  const { io, relay } = setup({ balance: 100_000 })
  await relay.start({ install: install(), send: () => {}, close: () => {} })
  assert.equal(io.wallets.get('org:teamA').heldMicros, 4300)
})

test('each minute is charged on the tick; the next is held; a minute that can\'t be held closes with cap', async () => {
  const { io, relay, stt, timers } = setup({ balance: 3 * 4300 })
  const sent = []
  let closed = 0
  const stream = await relay.start({ install: install(), subject: 'subjectA0000001', send: (e) => sent.push(e), close: () => { closed += 1 } })
  stream.audio(Buffer.alloc(3200))
  assert.equal(stt.frames.length, 1)
  stt.emit({ type: 'segment', text: 'hello' })
  stt.emit({ type: 'transcript-raw', secret: 1 })
  assert.deepEqual(sent.map((e) => e.type), ['segment'], 'only the events the install reads')
  await timers.tick()
  assert.equal(stream.minutes(), 1)
  await timers.tick()
  assert.equal(stream.minutes(), 2)
  await timers.tick() // the third minute is charged; a fourth can't be held
  assert.equal(sent.at(-1).type, 'closing')
  assert.equal(sent.at(-1).reason, 'cap')
  assert.equal(closed, 1)
  assert.equal(stt.finished, 1)
  assert.equal((await stream.done).minutes, 3)
  const wallet = io.wallets.get('org:teamA')
  assert.equal(wallet.balanceMicros, 0)
  assert.equal(wallet.heldMicros, 0)
  assert.equal(timers.count(), 0)
  assert.equal(io.events.filter((e) => e.kind === 'listen' && e.route === 'connect').length, 3)
  assert.ok(!JSON.stringify(io.events).includes('hello'), 'no transcript is kept')
  // a stream ended by the install: the minute under way is charged once
})

test('2 streams per server, 4 per team; a closed stream frees its place', async () => {
  const { relay } = setup({ balance: 10_000_000 })
  const open = (id) => relay.start({ install: install(id), send: () => {}, close: () => {} })
  const a1 = await open('ci_a')
  await open('ci_a')
  await assert.rejects(open('ci_a'), { code: 'connect_cap' })
  await open('ci_b')
  await open('ci_b')
  await assert.rejects(open('ci_c'), { code: 'connect_cap' }, 'the team\'s four')
  await a1.end()
  await open('ci_c')
  assert.equal(MINUTE_MS, 60_000)
})

test('a stream ended while its next minute is being held gives that hold back; minutes count only what was recorded', async () => {
  const { io, relay, timers, meter } = setup({ balance: 100_000 })
  const stream = await relay.start({ install: install(), send: () => {}, close: () => {} })
  // the next hold waits until we let it go
  const realHold = meter.hold
  let letGo
  meter.hold = (args) => new Promise((resolve) => {
    letGo = () => resolve(realHold(args))
  })
  // the tick: charges minute 1, then waits on the hold for minute 2
  await timers.tick()
  const ending = stream.end()
  await new Promise((resolve) => setTimeout(resolve, 5))
  letGo()
  const done = await stream.done
  await ending
  meter.hold = realHold
  assert.equal(done.minutes, 1, 'one minute was recorded')
  assert.equal(io.events.length, 1)
  assert.deepEqual(held(io), { wallet: 0, counters: 0 }, 'nothing left held')
})

test('a speech provider that fails to open gives back the hold and the stream\'s place', async () => {
  const { io, relay } = setup({ balance: 100_000, openStt: () => { throw new Error('deepgram down') } })
  for (let i = 0; i < 3; i += 1) await assert.rejects(relay.start({ install: install(), send: () => {}, close: () => {} }), { code: 'upstream' })
  assert.equal(relay.openCount({}), 0, 'no place is kept')
  assert.deepEqual(held(io), { wallet: 0, counters: 0 })
})

test('streams started together can\'t pass the caps', async () => {
  const { relay } = setup({ balance: 10_000_000 })
  const results = await Promise.allSettled([1, 2, 3, 4].map(() => relay.start({ install: install('ci_a'), send: () => {}, close: () => {} })))
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 2)
})

test('listening minutes come from the team\'s voice minutes, not its agent allowance', async () => {
  const { io, relay, timers } = setup({ balance: 0, pool: { aiMicrosPerMonth: 1_000_000, voiceMinutesPerMonth: 2 } })
  const stream = await relay.start({ install: install(), send: () => {}, close: () => {} })
  await timers.tick()
  await stream.end()
  const month = [...io.counters.values()].find((c) => c._id.startsWith('org:teamA:'))
  assert.equal(month.voiceMinutes, 2)
  assert.equal(month.heldVoiceMinutes, 0)
  assert.equal(month.aiMicros || 0, 0, 'the agent allowance is untouched')
  // the voice minutes used up, and no balance: refused
  await assert.rejects(relay.start({ install: install(), send: () => {}, close: () => {} }), { code: 'plan_required' })
})

test('removing or pausing a server closes its streams, here at once and elsewhere on the next tick', async () => {
  let active = true
  const { relay, timers } = setup({ balance: 10_000_000, stillActive: async () => active })
  const sent = []
  const a = await relay.start({ install: install('ci_a'), send: (e) => sent.push(['a', e]), close: () => {} })
  await relay.start({ install: install('ci_b'), send: () => {}, close: () => {} })
  assert.equal(await relay.closeInstall('ci_a', 'removed'), 1)
  assert.deepEqual(sent.at(-1), ['a', { type: 'closing', reason: 'removed' }])
  assert.equal((await a.done).minutes, 1)
  active = false
  await timers.tick()
  assert.equal(relay.openCount({}), 0, 'ci_b learned on its tick')
})
