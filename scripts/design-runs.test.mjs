// A design run from start to Keep (web/app/server/design/runs.mjs, run-store.mjs): who pays and when, what a page is told,
// Stop, a server that stops, a second Keep. The meter is the real one (meter-core.mjs, context.mjs) over an in-memory
// store, the rows are scripts/fakes/mongo-memory.mjs, the painter is the server's, the model is a stand-in.
import assert from 'node:assert/strict'
import test from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { createMemoryCollection } from './fakes/mongo-memory.mjs'
import { NOW, meterWorld } from './fixtures/meter-world.mjs'
import { chargeProviderCall, holdCharges, installMeter, runAIAction, settleCharges } from '../web/app/server/metering/context.mjs'
import { METER_RATE_LIMITS } from '../web/app/server/metering/limits.mjs'
import { aiPrice } from '../web/app/server/metering/prices.mjs'
import { dayKey } from '../web/app/server/metering/policy.mjs'
import { designContext, pagesContext } from '../web/app/server/exec/design-draft.mjs'
import { kindIn } from '../web/app/server/design/given.mjs'
import { tooDear } from '../web/app/server/design/budget.mjs'
import { designConfig } from '../web/app/server/design/config.mjs'
import { createRunStore, LEFT_MS, QUIET_MS } from '../web/app/server/design/run-store.mjs'
import { createDesignRuns, placeOn, writesFor } from '../web/app/server/design/runs.mjs'
import nameFirstPage from '../web/app/server/design/page-name.mjs'
import { pictureOf, pixelsOf } from '../web/app/server/design/picture.mjs'
import { watchDesign } from '../web/app/imports/api/common/design/watch.mjs'
import { designEndWords, designStepWords, designWordNotes, keptReply, notOnIt } from '../web/app/imports/api/common/chat-words.mjs'
import { previewArtwork, previewCaption, previewHeading } from '../web/app/imports/api/common/conversation-preview.mjs'
import { REQUESTS, answers, standIn } from './design-steps-model.mjs'

const PRICE = { inPerMillion: 0.07, outPerMillion: 0.35 }
const ROUTES = { idea: { own: false, price: PRICE }, draw: { own: false, price: PRICE, sees: true }, look: { own: false, price: PRICE, sees: true } }
const BOARD = { _id: 'b1', revision: 4, nodes: [{ options: { id: 'mine', text: 'Mine', xPos: 10, yPos: 20, width: 100, height: 60 }, relationships: { associations: [] } }] }
const names = 'abcdefghij'
let made = 0

// Charges every call to the running request as req.js does, at Ember 1.1's price.
function charging(model) {
  let n = 0
  return async (step, request, options) => {
    const answer = await model.ask(step, request, options)
    n += 1
    if (answer?.usage) await chargeProviderCall({ ref: `call${made}-${n}`, provider: 'x', model: 'm', usage: answer.usage, costMicros: Math.ceil(answer.usage.inputTokens * PRICE.inPerMillion + answer.usage.outputTokens * PRICE.outPerMillion) })
    return answer
  }
}

async function world({ which = 'bakery', overrides, meter = {}, config = {}, now, routes = ROUTES, rows = createMemoryCollection('designRuns'), beatMs = 5 } = {}) {
  installMeter(null)
  // (what the error carries to the page goes along, as meteor.js refusalError sends it)
  const makeError = (code, reason, { paused } = {}) => Object.assign(new Error(reason), { error: code, reason, ...(paused && { details: { paused } }) })
  const w = meter ? await meterWorld({ makeError, ...meter }) : null
  const store = createRunStore(rows, { ...(now && { now }) })
  const model = standIn(which, overrides)
  const runs = createDesignRuns({ store, metered: (opts, fn) => runAIAction({ feature: 'design', kind: 'ai', designs: true, ...opts }, fn), holdCharges, settleCharges, ask: charging(model), picture: pictureOf, pixels: pixelsOf, examples: async () => [], beatMs, warn() {} })
  // page: their page asks after the run until it ends, as watch.mjs does; false: it was closed
  const start = async ({ page = true, ...more } = {}) => {
    made += 1
    const id = `run${String(made).padStart(14, names)}`
    const message = REQUESTS[which]
    const { done } = await runs.start({ id, userId: 'u1', boardId: 'b1', shareId: 's1', message, design: designContext(kindIn(message), message, BOARD, new Date('2026-12-21')), config: designConfig({ design: { steps: config } }, null, () => {}), routes, ...more })
    let seen = 0
    const asking = page && setInterval(() => { runs.read({ id, userId: 'u1', seen }).then((now) => { seen = now?.n ?? seen }, () => {}) }, 3)
    if (asking) done.then(() => {}, () => {}).finally(() => clearInterval(asking))
    return { id, done }
  }
  return { w, store, rows, runs, model, start }
}
const free = { person: { included: false }, address: '203.0.113.9' }
const agentDay = (w) => w.stores.counters.get(`user:u1:${dayKey(NOW)}`) ?? {}
const kinds = (w) => [...w.events.values()].reduce((all, event) => ({ ...all, [event.route]: (all[event.route] ?? 0) + 1 }), {})

test('a design names the original empty slate once and never writes over a concurrent rename or a later save', async () => {
  const board = { _id: 'b1', userId: 'u1', options: { name: 'Untitled slate' }, nodes: [], nativeConversationRevision: 4 }
  const note = (id, text, fontSize, y) => ({ kind: 'add_nodes', ids: [id], text, style: { fontSize }, x: 0, y, width: 250, height: 75 })
  const parts = [note('frame', '', 1, 0), note('title', 'Garden club', 48, 15), note('when', 'Friday at noon', 16, 90)]
  const saved = { ...board, lastNativeCanvasProposal: { id: 'chosen', uid: 'u1' }, nativeConversationRevision: 5 }
  for (const pages of [true, false]) {
    const writes = writesFor({ message: 'A flyer', label: 'flyer' }, parts, board, 'share1', { pages })
    const args = { board, userId: 'u1', id: 'chosen', writes }
    const slates = createMemoryCollection()
    await slates.insertOne(structuredClone(saved))
    assert.equal(await nameFirstPage(slates, args), 'Garden club')
    assert.equal((await slates.findOne({ _id: board._id })).options.name, 'Garden club')
    assert.equal(await nameFirstPage(slates, args), null, 'another delivery cannot name it again')
    for (const later of [
      { options: { name: 'The title our team picked' } },
      { nativeConversationRevision: 6 },
      { lastNativeCanvasProposal: { id: 'another', uid: 'u1' } },
      { userId: 'u2' },
    ]) {
      const after = { ...saved, ...later }
      const next = createMemoryCollection()
      await next.insertOne(structuredClone(after))
      assert.equal(await nameFirstPage(next, args), null)
      assert.deepEqual(await next.findOne({ _id: board._id }), after)
    }
    const mustNotWrite = { updateOne: () => assert.fail('unexpected title change') }
    for (const before of [{ userId: 'else' }, { nodes: [{}] }, { options: { name: 'Already named' } }]) {
      assert.equal(await nameFirstPage(mustNotWrite, { ...args, board: { ...board, ...before } }), null)
    }
  }
})

test('a design is one free request, charged once there is something to show, and its hold goes back', async () => {
  const { w, runs, start } = await world({ meter: free })
  const { id, done } = await start()
  assert.equal((await runs.read({ id, userId: 'u1' })).state, 'running')
  await done
  const end = await runs.read({ id, userId: 'u1' })
  assert.deepEqual([end.state, end.n >= 1, end.label], ['made', true, 'post'])
  const day = agentDay(w)
  assert.equal(day.allowance_agent, 1)
  assert.ok(day.agentMicros > 0 && day.agentMicros <= 40_000)
  assert.equal(day.agentHeldMicros || 0, 0)
  assert.deepEqual(Object.keys(kinds(w)), ['allowance'])
  assert.equal([...w.events.values()].reduce((sum, event) => sum + event.costMicros, 0), day.agentMicros, 'every call is counted once')
})

test('a run that never had a design costs the person nothing: not a cent, not a request; Slatebox\'s cost is on its own line', async () => {
  for (const overrides of [{ idea: () => ({ message: { content: 'no' }, usage: { inputTokens: 3000, outputTokens: 500 } }) }, { idea: () => ({ toolCall: { name: 'design_ideas', arguments: { question: 'What day is it?', words: [], ideas: [] } }, usage: { inputTokens: 3000, outputTokens: 60 } }) }]) {
    for (const meter of [free, { person: { included: true } }, { person: { included: false }, wallet: { paidMicros: 5_000_000 } }]) {
      const { w, runs, start } = await world({ meter, overrides })
      const before = JSON.stringify(w.wallet() ?? null)
      const { id, done } = await start()
      await done
      assert.match((await runs.read({ id, userId: 'u1' })).state, /none|question/)
      assert.deepEqual(Object.keys(kinds(w)), ['absorbed'])
      const day = agentDay(w)
      assert.deepEqual([day.allowance_agent || 0, day.agentMicros || 0, day.agentHeldMicros || 0, day.freeMicros || 0, day.heldMicros || 0], [0, 0, 0, 0, 0])
      if (meter.wallet) assert.equal(w.wallet().paidMicros, JSON.parse(before).paidMicros)
    }
  }
})

const BALANCE = { balanceMicros: 50_000_000, refundableMicros: 50_000_000, firstTopUpAt: NOW - 90 * 86_400_000 }
const failing = { idea: () => ({ message: { content: 'no' }, usage: { inputTokens: 3000, outputTokens: 500 } }) }
const lostToday = (w, micros) => w.stores.counters.set(`user:u1:unmade:${dayKey(NOW)}`, { designsMicros: micros })
const failedToday = (w) => w.stores.counters.get(`user:u1:unmade:${dayKey(NOW)}`)?.designsFailed || 0
const says = (words) => (error) => { assert.deepEqual([error.error, error.reason, error.details?.paused], ['nothing-made-limit', words, 'designs']); return true }
const paused = says("Many designs were started today and not used, so new ones go on tomorrow. You weren't charged for them. You can still ask for a board, a drawing or a presentation.")
const didNotWork = says("Designs didn't work out several times today, so new ones go on tomorrow. You weren't charged for them. You can still ask for a board, a drawing or a presentation.")

test('a design that came to nothing is never charged: not the sixth of a day, and not the sixtieth', async () => {
  for (const [who, meter] of Object.entries({ 'on Pro': { person: { included: true, pro: true } }, 'on a balance': { person: { included: false }, wallet: BALANCE } })) {
    const { w, start } = await world({ meter, overrides: failing })
    for (let i = 1; i <= 60; i += 1) {
      await (await start()).done
      if (i === 6 || i === 60) assert.deepEqual([Object.keys(kinds(w)), agentDay(w).allowance_agent || 0, w.wallet()?.balanceMicros], [['absorbed'], 0, meter.wallet?.balanceMicros], `${who}: ${i}`)
    }
  }
  // nor when everybody's failures of the day are many
  const full = await world({ meter: { person: { included: true } }, overrides: failing })
  full.w.stores.counters.set(`global:${dayKey(NOW)}`, { absorbedMicros: 50_000_000, givenBackMicros: 50_000_000 })
  await (await full.start()).done
  assert.deepEqual(Object.keys(kinds(full.w)), ['absorbed'])
})

test('five designs of their own that failed in a day: the sixth does not start for who pays nothing, says so, and nobody is asked', async () => {
  for (const meter of [free, { person: { included: false, anonymous: true, emailVerified: false }, address: '203.0.113.9' }, { person: { included: true } }]) {
    const { w, rows, model, start } = await world({ meter, overrides: failing })
    for (let i = 1; i <= 5; i += 1) { await (await start()).done; assert.equal(failedToday(w), i) }
    const sent = model.sent.length, kept = await rows.countDocuments({})
    await assert.rejects(start(), didNotWork)
    assert.deepEqual([model.sent.length, await rows.countDocuments({}), Object.keys(kinds(w)), agentDay(w).allowance_agent || 0], [sent, kept, ['absorbed'], 0])
  }
  // who pays goes on, and a server says its own number
  for (const meter of [{ person: { included: true, pro: true } }, { person: { included: false }, wallet: BALANCE }]) {
    const { w, model, start } = await world({ meter, overrides: failing })
    w.stores.counters.set(`user:u1:unmade:${dayKey(NOW)}`, { designsFailed: 50 })
    await (await start()).done
    assert.deepEqual([model.sent.length > 0, Object.keys(kinds(w))], [true, ['absorbed']])
  }
})

test('only what failed on our side counts: not one they stopped or left, not a question, not one that arrived, not one no agent answered', async () => {
  const came = await world({ meter: free })
  await (await came.start()).done
  assert.equal(failedToday(came.w), 0, 'arrived')
  const asked = await world({ meter: free, overrides: { idea: () => ({ toolCall: { name: 'design_ideas', arguments: { question: 'Which day is it?', words: [], ideas: [] } }, usage: { inputTokens: 3000, outputTokens: 500 } }) } }), one = await asked.start()
  await one.done
  assert.equal((await asked.runs.read({ id: one.id, userId: 'u1' })).state, 'question')
  assert.equal(failedToday(asked.w), 0, 'a question')
  const away = await world({ meter: free, overrides: { idea: () => null } })
  await (await away.start()).done
  assert.equal(failedToday(away.w), 0, 'no answer')
  // stopped between two looks of its server, and then an answer nobody could use
  let begun, go
  const waits = new Promise((resolve) => { begun = resolve }), late = new Promise((resolve) => { go = resolve })
  const stopped = await world({ meter: free, beatMs: 60_000, overrides: { idea: async () => { begun(); await late; return failing.idea() } } }), two = await stopped.start()
  await waits
  await stopped.runs.stop({ id: two.id, userId: 'u1' })
  go()
  await two.done
  assert.equal(failedToday(stopped.w), 0, 'stopped')
})

test('past one dollar of designs that came to nothing in a day, who pays nothing hears that new ones go on tomorrow, before anything is asked', async () => {
  for (const meter of [free, { person: { included: false, anonymous: true, emailVerified: false }, address: '203.0.113.9' }, { person: { included: true } }]) {
    const { w, rows, model, start } = await world({ meter, overrides: failing })
    await (await start()).done
    const cost = w.stores.counters.get(`user:u1:unmade:${dayKey(NOW)}`).designsMicros
    assert.equal(cost, [...w.events.values()].reduce((sum, event) => sum + event.costMicros, 0), 'what it cost is what counts')
    lostToday(w, 999_999)
    await (await start()).done
    const sent = model.sent.length, kept = await rows.countDocuments({})
    assert.equal(w.stores.counters.get(`user:u1:unmade:${dayKey(NOW)}`).designsMicros, 999_999 + cost)
    await assert.rejects(start(), paused)
    assert.deepEqual([model.sent.length, await rows.countDocuments({}), Object.keys(kinds(w))], [sent, kept, ['absorbed']])
  }
})

test('nobody who pays is held by it: a plan goes on, and a balance pays for the design it gets', async () => {
  const plan = await world({ meter: { person: { included: true, pro: true } } })
  lostToday(plan.w, 90_000_000)
  await (await plan.start()).done
  assert.deepEqual(Object.keys(kinds(plan.w)), ['free'])
  for (const person of [{ included: false }, { included: true }]) {
    const { w, start } = await world({ meter: { person, address: '203.0.113.9', wallet: BALANCE } })
    lostToday(w, 90_000_000)
    await (await start()).done
    assert.equal(kinds(w).absorbed, undefined, 'it has its design')
    if (!person.included) assert.deepEqual([Object.keys(kinds(w)), w.wallet().balanceMicros < BALANCE.balanceMicros], [['balance'], true])
  }
})

test('guests of one network address share five dollars of them a day; nobody with an account or on another network is held by it', async () => {
  const guest = { included: false, anonymous: true, emailVerified: false }, address = '203.0.113.9', key = `address:unmade:${address}:${dayKey(NOW)}`
  const near = async (person, micros, more = {}) => { const one = await world({ meter: { person, address, ...more }, overrides: failing }); one.w.stores.counters.set(key, { designsMicros: micros }); return one }
  const one = await near(guest, 4_999_999)
  await (await one.start()).done
  const cost = one.w.stores.counters.get(`user:u1:unmade:${dayKey(NOW)}`).designsMicros
  assert.ok(cost > 0)
  assert.equal(one.w.stores.counters.get(key).designsMicros, 4_999_999 + cost, 'theirs counts for the place too')
  const sent = one.model.sent.length
  await assert.rejects(one.start(), (error) => { assert.deepEqual([error.error, error.reason], ['nothing-made-limit', 'Many designs were started by guests on your network today and not used, so new ones for guests go on tomorrow. Nobody was charged for them. Sign in and you can go on now.']); return true })
  assert.equal(one.model.sent.length, sent)
  // their own dollar is said as their own
  lostToday(one.w, 1_000_000)
  await assert.rejects(one.start(), paused)
  // signed in, confirmed or not, on the same network: they go on, and add nothing to it
  for (const person of [{ included: false, emailVerified: true }, { included: false, emailVerified: false }, { included: true }, { included: true, pro: true }]) {
    const { w, model, start } = await near(person, 90_000_000)
    await (await start()).done
    assert.ok(model.sent.length > 0, JSON.stringify(person))
    assert.equal(w.stores.counters.get(key).designsMicros, 90_000_000)
  }
  const far = await near(guest, 90_000_000, { address: '198.51.100.7' })
  await (await far.start()).done
  assert.ok(far.model.sent.length > 0, 'another network')
  // (a guest has no balance to go on with: policy.mjs route; one who has an account does)
  const rich = await near({ included: false, emailVerified: true }, 90_000_000, { wallet: BALANCE })
  lostToday(rich.w, 90_000_000)
  await (await rich.start()).done
  assert.ok(rich.model.sent.length > 0, 'a balance goes on')
})

test('only what a model was asked for counts, only designs that came to nothing, and a count nobody can read stops nobody', async () => {
  const { w, start } = await world({ meter: free })
  await (await start()).done
  assert.equal(w.stores.counters.get(`user:u1:unmade:${dayKey(NOW)}`)?.designsMicros, undefined, 'a design they got')
  const none = await world({ meter: free, overrides: { idea: () => null } })
  await (await none.start()).done
  assert.equal(none.w.stores.counters.get(`user:u1:unmade:${dayKey(NOW)}`)?.designsMicros ?? 0, [...none.w.events.values()].reduce((sum, event) => sum + event.costMicros, 0))
  const away = await world({ meter: free, overrides: failing }), read = away.w.io.get.bind(away.w.io)
  lostToday(away.w, 90_000_000)
  away.w.io.get = async (store, key) => { if (String(key).includes(':unmade:')) throw new Error('the books are away'); return read(store, key) }
  await (await away.start()).done
  assert.deepEqual(Object.keys(kinds(away.w)), ['absorbed'])
})

test('the meter says no before anything is sent, and nothing is left behind', async () => {
  const { rows, model, start } = await world({ meter: { person: { included: false, emailVerified: true, freeStopped: true } } })
  await assert.rejects(start(), (error) => typeof error.error === 'string')
  assert.equal(model.sent.length, 0)
  assert.equal(await rows.countDocuments({}), 0)
  const wait = await world({ meter: free })
  await assert.rejects(wait.start({ slot: async () => { throw Object.assign(new Error('wait'), { error: 'busy' }) } }), { error: 'busy' })
  assert.equal(wait.model.sent.length, 0)
  assert.equal(agentDay(wait.w).allowance_agent || 0, 0, 'a request that had to wait is not used up')
})

test('Stop: no more is sent, the best so far stays, and a run nobody asks after stops by itself', async () => {
  let shown
  const first = new Promise((resolve) => { shown = resolve })
  const slow = (info) => new Promise((resolve) => { shown(); setTimeout(() => resolve(undefined), 40) })
  const { runs, model, start } = await world({ meter: free, overrides: { draw: slow } })
  const { id, done } = await start()
  await first
  assert.equal(await runs.stop({ id, userId: 'someone else' }), false)
  assert.equal(await runs.stop({ id, userId: 'u1' }), true)
  await done
  const end = await runs.read({ id, userId: 'u1' })
  assert.deepEqual([end.state, end.reason, end.n], ['made', 'stopped', 1])
  assert.ok(model.count.draw <= 2 && !model.count.pick)

  let at = NOW
  const left = await world({ meter: null, now: () => at, overrides: { draw: () => { at += LEFT_MS + 1000; return new Promise((r) => { setTimeout(() => r(undefined), 40) }) } } })
  const run = await left.start({ page: false })
  await run.done
  assert.equal(left.model.count.finish, undefined)
  assert.ok(!left.model.count.pick, 'the page was closed: nothing more is spent')
})

/** The clock runs on until the test ends or it is stopped: one that fails half way leaves no clock behind that keeps this file open. */
const secondsPass = (t, at) => { const clock = setInterval(() => { at.now += 5000 }, 5), stop = () => clearInterval(clock); t.after(stop); return stop }
/** Reads the run until there is a version. A run that ends without one fails here instead of being asked for good. */
const untilOne = async (read) => { for (;;) { const now = await read(); if (now.n) return now; assert.equal(now.state, 'running', 'the run ended with nothing to show'); await new Promise((r) => { setTimeout(r, 5) }) } }
const nothingPaid = (w) => { assert.equal(failedToday(w), 0, 'it did not fail'); const day = agentDay(w); assert.deepEqual([day.allowance_agent || 0, day.agentMicros || 0, day.agentHeldMicros || 0], [0, 0, 0]); assert.deepEqual(Object.keys(kinds(w)), ['absorbed']) }

test('a design their page never had costs them nothing: the page was closed, or Stop came first', async (t) => {
  // closed right after asking: a design is made, and nobody ever asks for it
  const at = { now: NOW }
  const closed = await world({ meter: free, now: () => at.now })
  const { id, done } = await closed.start({ page: false })
  const stop = secondsPass(t, at)
  await done
  stop()
  nothingPaid(closed.w)
  assert.ok(closed.w.stores.counters.get(`user:u1:unmade:${dayKey(NOW)}`).designsMicros > 0, 'it counts toward what such designs may cost in a day')
  assert.equal((await closed.store.read(id, 'u1')).sent, undefined)

  // Stop with nothing on the screen, and a design ready before the run's server next looks
  const slow = await world({ meter: free, beatMs: 60_000, overrides: { idea: () => new Promise((resolve) => { setTimeout(() => resolve(undefined), 60) }) } })
  const run = await slow.start({ page: false })
  assert.equal((await slow.runs.read({ id: run.id, userId: 'u1' })).n, 0)
  await slow.runs.stop({ id: run.id, userId: 'u1' })
  await run.done
  const end = await slow.runs.read({ id: run.id, userId: 'u1' })
  assert.deepEqual([end.state, end.reason, end.n, end.canvas], ['none', 'stopped', 0, undefined], 'nothing is added after Stop')
  nothingPaid(slow.w)
})

test('a call still on its way when a run ends with nothing is our own cost too; after a design is shown it is theirs', async () => {
  const call = (ref) => ({ ref, provider: 'x', model: 'm', usage: { inputTokens: 1000, outputTokens: 100 }, costMicros: 105 })
  for (const shown of [false, true]) {
    const { w } = await world({ meter: free })
    await runAIAction({ feature: 'design', kind: 'ai', userId: 'u1', estimateMicros: 1000, ceilingMicros: 50_000 }, async () => {
      assert.equal(holdCharges(), true)
      await chargeProviderCall(call('before'))
      await Promise.all([settleCharges(shown), chargeProviderCall(call('meanwhile'))])
      await chargeProviderCall(call('after'))
      await chargeProviderCall(call('after')) // told twice: counted once
      if (!shown) throw new Error('nothing made')
    }).catch((error) => assert.equal(error.message, 'nothing made'))
    if (!shown) nothingPaid(w)
    assert.deepEqual(kinds(w), { [shown ? 'allowance' : 'absorbed']: 3 })
    assert.equal(agentDay(w).agentHeldMicros || 0, 0)
    if (shown) assert.equal(agentDay(w).agentMicros, 3 * 105)
  }
})

test('a server that ends before a design is shown has charged nobody for the calls made so far', async () => {
  const { w } = await world({ meter: free })
  const call = (ref) => ({ ref, provider: 'x', model: 'm', usage: { inputTokens: 1000, outputTokens: 100 }, costMicros: 105 })
  let there
  const made = new Promise((resolve) => { there = resolve })
  // never goes on from here, as when its server is gone
  runAIAction({ feature: 'design', kind: 'ai', userId: 'u1', estimateMicros: 1000, ceilingMicros: 50_000 }, async () => {
    holdCharges()
    for (const ref of ['one', 'two']) await chargeProviderCall(call(ref))
    there()
    await new Promise(() => {})
  })
  await made
  assert.deepEqual([w.events.size, agentDay(w).agentMicros || 0], [0, 0])
})

test('a design that is done before the page asks again is charged when the page has it, once', async () => {
  const { w, runs, start } = await world({ meter: free, beatMs: 20 })
  const { id, done } = await start({ page: false })
  await untilOne(() => runs.read({ id, userId: 'u1', seen: 99 }))
  assert.equal(agentDay(w).agentMicros || 0, 0, 'made, and not yet theirs')
  assert.ok((await runs.read({ id, userId: 'u1' })).canvas)
  await done
  assert.equal(agentDay(w).allowance_agent, 1)
  assert.equal([...w.events.values()].reduce((sum, event) => sum + event.costMicros, 0), agentDay(w).agentMicros)
  assert.deepEqual(Object.keys(kinds(w)), ['allowance'])
})

test('a row that can no longer be read never holds a run open for good, and charges nobody', { timeout: 20_000 }, async (t) => {
  const { w, store, start } = await world({ meter: free })
  const { now } = Date
  let ahead = 0
  t.mock.method(Date, 'now', () => now() + ahead)
  const { show } = store
  store.show = async (...args) => { const on = await show(...args); store.beat = async () => { ahead += LEFT_MS; throw new Error('no database') }; return on }
  const { done } = await start({ page: false })
  await done
  nothingPaid(w)
})

test('Keep saves the version on the screen while a newer one is on its way', async (t) => {
  // the next version waits until the page has the first one: on a busy machine the page's first answer was the last version, and
  // this waited for good for a newer one
  let had
  const seen = new Promise((resolve) => { had = resolve })
  const { runs, store, start } = await world({ meter: null, overrides: { draw: () => seen, pick: () => seen } })
  const { id, done } = await start({ page: false })
  let screen = null
  let coming = null
  const watch = watchDesign({ everyMs: 2, shareId: 's1', id, onState: (state) => { screen = state }, call: async (name, _share, _id, seen) => {
    if (name.endsWith('designStop')) return runs.stop({ id, userId: 'u1' })
    const answer = await runs.read({ id, userId: 'u1', seen })
    if (seen && answer.n > seen) { coming = answer.n; await new Promise(() => {}) }
    return answer
  } })
  t.after(() => { had(); watch.leave() })
  let over = false
  watch.done.then(() => { over = true })
  await watch.first
  had()
  while (!coming) { assert.ok(!over, 'the run ended and no newer version came'); await new Promise((r) => { setTimeout(r, 3) }) }
  watch.leave()
  const kept = await runs.kept({ id, userId: 'u1', board: BOARD, shareId: 's1', n: screen.n })
  const { versions } = await store.read(id, 'u1')
  assert.ok(coming > screen.n)
  assert.notDeepEqual(versions[screen.n].notes, versions[coming].notes)
  const colors = (notes) => notes.map((note) => note.style.backgroundColor)
  assert.deepEqual(colors(kept.writes[0].input.plan.operations), colors(versions[screen.n].notes))
  await done
})

test('a price the ceiling does not cover is known before anything starts; Ember 1.1 has its own in the list', () => {
  const config = designConfig({}, null)
  const at = (model) => { const { inPerMillion, outPerMillion } = aiPrice(model); return { idea: { inPerMillion, outPerMillion }, draw: { inPerMillion, outPerMillion } } }
  assert.deepEqual(at('muse-ember-1.1').idea, PRICE)
  assert.equal(tooDear(config, at('muse-ember-1.1')), null)
  assert.equal(tooDear(config, at('muse-ember-1.0')), null)
  for (const model of ['claude-sonnet-4-6', 'google/gemini-3.5-flash', 'a model nobody priced']) assert.match(tooDear(config, at(model)), /the ceiling is \$0\.040: enter each model's price/)
  assert.equal(tooDear({ ...config, ceilingMicros: 300_000 }, at('claude-sonnet-4-6')), null)
  assert.equal(tooDear(config, { idea: null, draw: null }), null, 'an own key and a server without a meter have no price to pass')
})

test('a new design stops the one before it', async () => {
  const { runs, start } = await world({ meter: null, overrides: { draw: () => new Promise((r) => { setTimeout(() => r(undefined), 30) }) } })
  const one = await start()
  const two = await start()
  await Promise.all([one.done, two.done])
  assert.equal((await runs.read({ id: one.id, userId: 'u1' })).reason, 'stopped')
  assert.notEqual((await runs.read({ id: two.id, userId: 'u1' })).reason, 'stopped')
})

test('a server that stops in the middle: what it had is offered, by any other server', async () => {
  let at = NOW
  const rows = createMemoryCollection('designRuns')
  const { store } = await world({ meter: null, now: () => at, rows })
  await store.open({ id: 'r1', userId: 'u1', boardId: 'b1', shareId: 's1', message: 'x', label: 'post', page: { x: 0, y: 0, id: 'design-page' } })
  await store.show('r1', { n: 1, stage: 'first', notes: [{ kind: 'add_nodes', count: 1, ids: ['page'], shape: 'rectangle', text: '', x: 0, y: 0, width: 100, height: 100, style: {} }], words: [] })
  const other = await world({ meter: null, now: () => at, rows })
  assert.equal((await other.runs.read({ id: 'r1', userId: 'u1' })).state, 'running')
  at += QUIET_MS + 1
  const now = await other.runs.read({ id: 'r1', userId: 'u1' })
  assert.deepEqual([now.state, now.n, now.canvas.nodes.length], ['made', 1, 1])
  assert.equal(await other.runs.read({ id: 'r1', userId: 'u2' }), null, 'nobody else\'s')
})

test('Keep saves what is on the screen, once, beside what the slate holds by then; a run is over once kept', async () => {
  const { runs, store, start } = await world({ meter: null })
  const { id, done } = await start()
  await done
  const seen = await runs.read({ id, userId: 'u1' })
  // a later version lands that the page has not drawn
  await store.show(id, { n: seen.n + 1, stage: 'better', notes: [], words: [] })
  const kept = await runs.kept({ id, userId: 'u1', board: BOARD, shareId: 's1', n: seen.n })
  const [write] = kept.writes
  assert.equal(kept.writes.length, 1)
  assert.equal(write.input.expectedRevision, 4)
  const { slate } = applyPlanToJSON({ options: {}, nodes: structuredClone(BOARD.nodes) }, write.input.plan)
  assert.equal(slate.nodes.length - 1, seen.canvas.nodes.length)
  assert.deepEqual(slate.nodes.slice(1).map((node) => node.options), seen.canvas.nodes.map((node) => node.options), 'the same notes, in the same places, as the preview drew')
  assert.ok(slate.nodes[1].options.xPos >= 110)
  // pressed twice, and once more after the save, when the slate holds the design itself
  const twice = await runs.kept({ id, userId: 'u1', board: { ...BOARD, revision: 5, nodes: slate.nodes }, shareId: 's1', n: seen.n })
  assert.deepEqual([twice.writes, twice.execId], [kept.writes, kept.execId])
  await runs.saved({ id, userId: 'u1' })
  const on = { ...BOARD, revision: 5, nodes: slate.nodes }
  assert.equal((await runs.kept({ id, userId: 'u1', board: on, shareId: 's1', n: seen.n })).kept, true)
  // taken off the slate again (an Undo): Keep is a new save of the same design
  const anew = await runs.kept({ id, userId: 'u1', board: { ...BOARD, revision: 6 }, shareId: 's1', n: seen.n })
  assert.deepEqual([anew.kept, anew.execId === kept.execId, anew.writes[0].input.expectedRevision, anew.writes[0].input.plan.operations.length], [false, false, 6, write.input.plan.operations.length])
  // the slate as it was before a save that has landed since is read again, never saved to twice
  await runs.saved({ id, userId: 'u1' })
  const page = anew.writes[0].input.plan.operations[0]
  const landed = applyPlanToJSON({ options: {}, nodes: structuredClone(BOARD.nodes) }, anew.writes[0].input.plan).slate
  assert.ok(landed.nodes.some((node) => node.options.id === page.ids[0]))
  assert.equal((await runs.kept({ id, userId: 'u1', board: BOARD, shareId: 's1', n: seen.n, fresh: async () => ({ ...BOARD, revision: 7, nodes: landed.nodes }) })).execId, anew.execId)
  assert.equal(await runs.kept({ id, userId: 'u2', board: BOARD, shareId: 's1', n: seen.n }), null)
  assert.equal(await runs.kept({ id, userId: 'u1', board: { ...BOARD, _id: 'b2' }, shareId: 's2', n: seen.n }), null)
  for (const n of [undefined, null, 0, -1, 99, '1', { $ne: 1 }]) assert.equal(await runs.kept({ id, userId: 'u1', board: BOARD, shareId: 's1', n }), null, 'a version nobody made')
})

test('Keep in the middle of a run stops it, and a save that was refused can be made again', async () => {
  const { runs, start, model } = await world({ meter: null, overrides: { pick: () => new Promise((r) => { setTimeout(() => r(undefined), 25) }) } })
  const { id, done } = await start()
  const now = await untilOne(() => runs.read({ id, userId: 'u1' }))
  const one = await runs.kept({ id, userId: 'u1', board: BOARD, shareId: 's1', n: now.n })
  await runs.unkeep({ id, userId: 'u1' })
  const again = await runs.kept({ id, userId: 'u1', board: { ...BOARD, revision: 9 }, shareId: 's1', n: now.n })
  assert.deepEqual([one.writes[0].input.expectedRevision, again.writes[0].input.expectedRevision], [4, 9])
  await done
  assert.ok(!model.count.repairs)
})

test('two designs on one slate never share an id or a place', () => {
  assert.deepEqual(placeOn({ nodes: [] }), { x: 0, y: 0, id: 'design-page' })
  const first = { options: { id: 'design-page', xPos: 0, yPos: 0, width: 1080, height: 1350 } }
  assert.deepEqual(placeOn({ nodes: [first, { options: { id: 'design-page-w1', xPos: 5, yPos: 5, width: 10, height: 10 } }] }), { x: 1160, y: 0, id: 'design-page-of2' })
})

// ---- the page's side -----------------------------------------------------------------------------------------------------------

test('the page follows a run: the first whole design, better ones, the end; a lost answer is asked for again', async () => {
  const told = [{ state: 'running', step: 'idea', n: 0 }, new Error('offline'), { state: 'running', step: 'draw', n: 1, canvas: 'one', labels: ['A'], ours: null }, { state: 'running', step: 'look', n: 1 }, { state: 'made', step: 'done', n: 3, canvas: 'three', labels: ['A'], ours: 'B' }]
  const asked = []
  const states = []
  const run = watchDesign({ call: async (...args) => { asked.push(args); const next = told.shift(); if (next instanceof Error) throw next; return next }, shareId: 's1', id: 'r1', everyMs: 0, onState: (state) => states.push(state) })
  assert.equal((await run.first).canvas, 'one')
  const end = await run.done
  assert.deepEqual([end.canvas, end.ours, end.running], ['three', 'B', false])
  assert.deepEqual(asked.map((args) => args[3]), [0, 0, 0, 1, 1])
  assert.equal(states[2].canvas, 'one', 'an answer with no picture leaves the last one')
  const gone = watchDesign({ call: async (name) => { if (name.endsWith('Progress')) throw Object.assign(new Error('x'), { error: 'unavailable' }) }, shareId: 's1', id: 'r1', everyMs: 0 })
  assert.deepEqual([(await gone.done).state, (await gone.first).reason], ['none', 'lost'])
})

test('too many asking from one address: the page waits as it is told and goes on, however often', async () => {
  const waits = []
  let asked = 0
  const run = watchDesign({ shareId: 's1', id: 'r1', everyMs: 1000, wait: async (ms) => { waits.push(ms) }, call: async () => {
    asked += 1
    if (asked === 1) return { state: 'running', step: 'draw', n: 1, canvas: 'one', labels: [] }
    if (asked < 30) throw Object.assign(new Error('slow down'), { error: 'too-many-requests', details: { timeToReset: asked === 2 ? 4000 : 55_000 } })
    return { state: 'made', step: 'done', n: 2, canvas: 'two', labels: [], left: ['Union Hall'] }
  } })
  const end = await run.done
  assert.deepEqual([end.state, end.canvas, end.left], ['made', 'two', ['Union Hall']])
  assert.deepEqual([waits[0], waits[1]], [1000, 2000], 'once a second until there is one to look at, then every two')
  assert.ok(waits[2] >= 4000 && waits[2] <= 5000)
  assert.ok(waits.slice(3, 30).every((ms) => ms === 10_000), 'never so long that the server thinks the page was closed')
  const rule = (per) => METER_RATE_LIMITS.find((each) => each.method === 'canvasConversation.designProgress' && each.per === per).count
  assert.ok(rule('user') >= 60 && rule('address') >= 40 * 60, 'a class of forty behind one address, each asking every second')
})

test('leaving stops the run, once, and nothing more is told', async () => {
  const calls = []
  const run = watchDesign({ call: async (name) => { calls.push(name); return { state: 'running', step: 'idea', n: 0 } }, shareId: 's1', id: 'r1', everyMs: 1, onState: () => {} })
  await new Promise((r) => { setTimeout(r, 15) })
  run.leave(); run.leave()
  await run.done
  assert.equal(calls.filter((name) => name.endsWith('designStop')).length, 1)
})

test('what was put right in their words is told with the version it is on, and nothing is there when nothing was', async () => {
  const { store, runs } = await world({ meter: null })
  const version = { stage: 'first', notes: [{ kind: 'add_nodes', count: 1, ids: ['design-page'], shape: 'rectangle', x: 0, y: 0, width: 400, height: 500, style: { backgroundColor: '#c8372d' } }], words: ["My mom's birthday"], idea: 'type', left: [] }
  for (const [id, say] of [['say1', "I wrote mom's and January."], ['say2', '']]) {
    await store.open({ id, userId: 'u1', boardId: 'b1', shareId: 's1', message: 'x', label: 'card', page: { x: 0, y: 0, id: 'design-page' }, beside: true })
    await store.show(id, { n: 1, ...version, say })
    assert.equal((await runs.read({ id, userId: 'u1' })).say, say || undefined)
  }
  await store.open({ id: 'say3', userId: 'u1', boardId: 'b1', shareId: 's1', message: 'x', label: 'card', page: { x: 0, y: 0, id: 'design-page' }, beside: true })
  await store.show('say3', { n: 1, ...version, take: { name: 'Words' }, say: 'I wrote Friday.' })
  assert.deepEqual((await runs.read({ id: 'say3', userId: 'u1' })).takes.map((one) => one.say), ['I wrote Friday.'])
})

test('a board asked for with the design is named as still to make, on every version', async () => {
  const w = await world({ meter: null }), asked = `${REQUESTS.bakery}. And a board with the jobs until then`
  const { id, done } = await w.start({ message: asked, design: pagesContext(kindIn(REQUESTS.bakery), asked, BOARD, new Date('2026-12-21')) })
  await done
  const now = await w.runs.read({ id, userId: 'u1' })
  assert.doesNotMatch(JSON.stringify(now.canvas), /jobs|a board/i)
  assert.match(now.say, /Not made yet: a board with the jobs until then\. Ask for it after this\.$/)
})

test('what the conversation says is plain, and a design is previewed as it will be', () => {
  assert.equal(designStepWords('idea'), 'Finding an idea…')
  assert.deepEqual(designWordNotes({ ours: 'See you there.', left: ['Dana Reyes', 'No dogs allowed'] }), ['I wrote one line for you: “See you there.”', 'Not on it, from what you gave: Dana Reyes; No dogs allowed. Add it after you keep this, or ask again.'])
  // in the language they asked in
  assert.deepEqual(designWordNotes({ left: ['16h a 20h'], lang: 'es' }), ['No está en la página, de lo que me diste: 16h a 20h. Añádelo después de conservarla o pídelo otra vez.'])
  assert.deepEqual(['en', 'pt', 'fr', 'de', 'xx'].map((lang) => notOnIt(['a', 'b'], lang)), ['Not on it: a; b.', 'Não está na página: a; b.', 'Ne figure pas sur la page : a; b.', 'Nicht auf der Seite: a; b.', 'Not on it: a; b.'])
  assert.deepEqual([designWordNotes({}), designWordNotes({ ours: null, left: [] })], [[], []])
  assert.deepEqual(designWordNotes({ left: ['16h a 20h'], lang: 'es' }, { landed: true }), ['No está en la página: 16h a 20h.'], 'no Keep is ahead of it')
  assert.deepEqual(designWordNotes({ say: "I wrote mom's and January." }), ["I wrote mom's and January."])
  assert.match(designStepWords('look', { shown: true }), /You can keep this one now/)
  assert.equal(designEndWords({ state: 'question', question: 'What day?' }), 'What day?')
  assert.match(designEndWords({ state: 'none', label: 'flyer' }), /couldn't finish the flyer/)
  assert.equal(keptReply({ format: 'design', title: 'flyer', labels: ['a'] }), 'Added the flyer. Every word and shape on it can be changed.')
  // Restated (chat that flows, 2026-12-26): the card says in plain words what was made.
  assert.equal(previewHeading({ format: 'design', provider: 'ai', title: 'flyer' }), 'A flyer')
  const node = { options: { id: 'design-page', text: '', xPos: 100, yPos: 50, width: 400, height: 500, backgroundColor: '#c8372d', borderWidth: 0 }, relationships: { associations: [] } }
  const art = previewArtwork({ nodes: [node], links: [], design: { x: 100, y: 50, width: 400, height: 500 } })
  const page = art.notes.find((note) => note.options.id === 'preview-design-page')
  assert.deepEqual([page.options.opacity, page.options.borderStyle, page.options.backgroundColor], [undefined, undefined, '#c8372d'])
  assert.deepEqual(art.bounds, { x: 90, y: 40, width: 420, height: 520 })
  assert.ok(previewCaption(art.bounds).options.yPos < 40)
  assert.equal(previewArtwork({ nodes: [node], links: [] }).notes[0].options.borderStyle, 'dashed', 'any other drawing keeps its look')
  assert.ok(answers.WORDS.bakery.length)
})
