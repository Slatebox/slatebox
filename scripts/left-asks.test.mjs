// Stop before anything came: nothing was made, nothing is counted, whatever was asked for (server/metering/left-asks.mjs). The real meter,
// the real holder of previews and the real door the page says it through; what was given counts, also when it is stopped afterwards.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { afterEach, test } from 'node:test'
import { meterWorld, NOW } from './fixtures/meter-world.mjs'
import { heldPreviews } from './fakes/held-previews.mjs'
import { AGENT_FIELD } from '../web/app/server/metering/agent-allowance.mjs'
import { createShapeService } from '../web/app/server/shapes/shape-service.mjs'
import { createMemoryCollection } from './fakes/mongo-memory.mjs'
import { METER_RATE_LIMITS } from '../web/app/server/metering/limits.mjs'
import { chargeProviderCall, installMeter, onceGiven, runAIAction, showsAnswer, shownOrFree, unlessLeft } from '../web/app/server/metering/context.mjs'
import { LEFT_MS, createLeftAsks } from '../web/app/server/metering/left-asks.mjs'
import { DEFAULT_METERING, dayKey } from '../web/app/server/metering/policy.mjs'
import { leaveSaveBody } from '../web/app/imports/api/common/leave-save.mjs'
import { handleLeaveSave } from '../web/app/server/leave-save-server.mjs'

const START = 5_000_000, KEY = 'waits', ME = 'u1'
const WHO = {
  'on a balance': { wallet: { balanceMicros: START, refundableMicros: START, firstTopUpAt: NOW - 90 * 86_400_000 }, settings: { ...structuredClone(DEFAULT_METERING), free: { ...DEFAULT_METERING.free, aiMicrosPerMonth: 0 } } },
  'on Pro': { person: { included: true, pro: true, emailVerified: true } },
  'on a free request': { person: { included: false, emailVerified: true }, settings: { ...structuredClone(DEFAULT_METERING), free: { ...DEFAULT_METERING.free, proRequiredFrom: 'now' } } },
}
const FOX = readFileSync(new URL('./fixtures/drawings/fox.svg', import.meta.url), 'utf8')
const name = (n) => `ask${String(n).padStart(14, '0')}`
let n = 0
/** A page and a server. agent(at): what happens while the agent works. */
function world() {
  const rows = new Map(), back = []
  const asks = createLeftAsks({
    unlessLeft, stopped: () => Object.assign(new Error('Stopped. Nothing was added.'), { error: 'stopped' }),
    rows: { put: async (id, at) => { rows.set(id, at) }, has: async (id) => rows.has(id) },
  })
  const { held } = heldPreviews({ orFree: shownOrFree, stoppable: asks.stoppable })
  const connection = { id: 'c' }
  const calls = { agent: 0 }
  const agent = async (during) => { calls.agent += 1; await chargeProviderCall({ ref: `left-${n += 1}`, provider: 'p', model: 'm', usage: { inputTokens: 1, outputTokens: 1 }, costMicros: 20_000 }); await during?.() }
  const work = (during, answer = {}) => runAIAction({ feature: 'workshop', allOrNothing: true }, async () => { await agent(during); return answer })
  const method = (make) => held.sealing(KEY, async function preview(_shareId, _message, _history, _selection, view) {
    const answer = await make.call(this, view)
    if (answer.reply) return answer
    held.hold(connection, KEY, { id: answer.id, uid: ME, boardId: 'b', writes: [], planIds: answer.planIds ?? [], before: view.revise ? connection[KEY] : undefined })
    return answer
  }, { giveBack: async (uid, planIds) => { back.push([uid, ...planIds]) } })
  const ask = (make, view) => method(make).call({ userId: ME, connection }, 's', 'Draw three boxes', [], null, view)
  return { asks, rows, back, connection, calls, work, ask, held, stop: (id) => asks.leave(ME, id) }
}
const used = (w) => { const day = w.stores.counters.get(`user:u1:${dayKey(NOW)}`) ?? {}; return [START - (w.wallet()?.balanceMicros ?? START), w.wallet()?.heldMicros || 0, day.freeMicros || 0, day[AGENT_FIELD] || 0] }
const isStopped = (error) => { assert.equal(error.error, 'stopped'); assert.deepEqual(Object.keys(error).filter((key) => ['id', 'reply', 'writes', 'seal'].includes(key)), []); return true }
afterEach(() => installMeter(null))

for (const [who, meter] of Object.entries(WHO)) {
  test(`${who}: stopped while the agent works is not counted, however often, and nothing of the answer is sent`, async () => {
    const w = await meterWorld({ address: '203.0.113.9', ...meter }), { ask, work, stop, connection } = world()
    for (let i = 0; i < 6; i += 1) {
      const id = name(n += 1)
      await assert.rejects(ask(() => work(() => stop(id), { id: 'p1', words: 'the whole answer' }), { ask: id }), isStopped)
      assert.deepEqual(used(w), [0, 0, 0, 0], `stop ${i + 1}`)
      assert.equal(connection[KEY], null, 'nothing waits for a Keep')
    }
    const day = w.stores.counters.get(`user:u1:${dayKey(NOW)}`)
    assert.equal(day.givenBackMicros ?? day.agentMicros, 120_000, 'what the six cost is ours, and stands on their day, under the ceilings of that day')
  })
  // Restated: a Stop heard after the charge and before the answer was sent found it given; now nothing of it is sent, kept or charged.
  test(`${who}: what is given counts, and a Stop that comes after it changes nothing; one heard just before it is sent gives the charge back`, async () => {
    const w = await meterWorld({ address: '203.0.113.9', ...meter }), { ask, work, stop } = world()
    const late = name(n += 1), id = name(n += 1)
    await assert.rejects(ask(async () => { const made = await work(null, { id: 'p1' }); await stop(late); return made }, { ask: late }), isStopped)
    assert.deepEqual(used(w), [0, 0, 0, 0])
    const answer = await ask(() => work(null, { id: 'p2' }), { ask: id })
    assert.equal(answer.id, 'p2')
    const once = used(w)
    assert.ok(once.some((value) => value > 0))
    await stop(id)
    assert.deepEqual(used(w), once)
  })
}

test('the way round: the same ask sent again under its name after a Stop gets nothing either, and the agent is not asked', async () => {
  const w = await meterWorld({ address: '203.0.113.9', ...WHO['on a balance'] }), { ask, work, stop, calls } = world()
  const lands = name(n += 1)
  await assert.rejects(ask(() => work(() => stop(lands), { id: 'p' }), { lands }), isStopped)
  await assert.rejects(ask(() => work(null, { id: 'p' }), { lands }), isStopped)
  assert.equal(calls.agent, 1)
  assert.deepEqual(used(w), [0, 0, 0, 0])
})

test('an answer in words, and one the agent gave as an error, are not sent either once it was stopped; unstopped they count', async () => {
  const w = await meterWorld({ address: '203.0.113.9', ...WHO['on a balance'] }), { ask, work, stop } = world()
  const [a, b, c] = [name(n += 1), name(n += 1), name(n += 1)], says = () => { throw showsAnswer(Object.assign(new Error('There is no card called Paris.'), { error: 'agent' })) }
  await assert.rejects(ask(() => work(() => stop(a), { reply: 'Paris' }), { ask: a }), isStopped)
  await assert.rejects(ask(() => work(async () => { await stop(b); says() }), { ask: b }), isStopped)
  assert.deepEqual(used(w), [0, 0, 0, 0])
  await assert.rejects(ask(() => work(says), { ask: c }), { error: 'agent' })
  assert.ok(used(w)[0] > 0)
})

test('two requests inside one ask, stopped in the second: both come back', async () => {
  const w = await meterWorld({ address: '203.0.113.9', ...WHO['on a balance'] }), { ask, work, stop } = world()
  const id = name(n += 1)
  await assert.rejects(ask(async () => { await work(); return work(() => stop(id), { id: 'p' }) }, { ask: id }), isStopped)
  assert.deepEqual(used(w), [0, 0, 0, 0])
})

test('a stopped change: the preview they had is there again, and only what was set aside for the change goes back', async () => {
  await meterWorld({ address: '203.0.113.9', ...WHO['on a balance'] })
  const { ask, work, stop, back, connection, held } = world(), id = name(n += 1)
  await ask(() => work(null, { id: 'first', planIds: ['one'] }), { ask: name(n += 1) })
  await assert.rejects(ask(() => work(() => stop(id), { id: 'second', planIds: ['one', 'two'] }), { ask: id, revise: 'first' }), isStopped)
  assert.equal(held.find(connection, KEY, 'first')?.id, 'first')
  assert.deepEqual(back, [[ME, 'two']])
})

test('another take of a drawing, stopped: free, and the one they saw is there as it was; given, it counts', async () => {
  const w = await meterWorld({ address: '203.0.113.9', ...WHO['on a balance'] }), { ask, work, stop, connection, held } = world(), id = name(n += 1), asShown = new WeakMap()
  await ask(() => work(null, { id: 'drawing' }), { ask: name(n += 1) })
  const once = used(w)[0], first = connection[KEY]
  const redraw = (during) => held.sealing(KEY, async () => {
    const p = held.find(connection, KEY, 'drawing'), was = { ...p }
    await work(during)
    asShown.set(held.hold(connection, KEY, Object.assign(p, { writes: ['another'] })), was)
    return { id: 'drawing' }
  }, { asShown: (p) => asShown.get(p) })
  await assert.rejects(redraw(() => stop(id)).call({ userId: ME, connection }, 's', 'drawing', null, null, { ask: id }), isStopped)
  assert.deepEqual([connection[KEY], connection[KEY].writes, used(w)[0]], [first, [], once])
  await redraw().call({ userId: ME, connection }, 's', 'drawing', null, null, { ask: name(n += 1) })
  assert.deepEqual(connection[KEY].writes, ['another'])
  assert.ok(used(w)[0] > once)
})

test('a design begun for an ask that was stopped before its page knew of it is stopped too', async () => {
  await meterWorld({ address: '203.0.113.9', ...WHO['on a balance'] })
  const { held, asks } = world(), id = name(n += 1), stopped = []
  const preview = held.sealing(KEY, async () => { await asks.leave(ME, id); return { id: 'run-1', run: true } }, { stopRun: async (one) => { stopped.push(one) } })
  await assert.rejects(preview.call({ userId: ME, connection: {} }, 's', 'A flyer', [], null, { ask: id }), isStopped)
  assert.deepEqual(stopped, [{ id: 'run-1', userId: ME }])
})

for (const [who, meter] of Object.entries(WHO)) test(`${who}: a design begun by an ask that was answered counts, and a Stop under that ask's name changes nothing while it is finished`, async () => {
  const w = await meterWorld({ address: '203.0.113.9', ...meter }), { held, asks, work } = world(), id = name(n += 1)
  let finish, done
  const going = new Promise((resolve) => { finish = resolve })
  const preview = held.sealing(KEY, async () => { done = work(() => going, { id: 'page' }); return { id: 'run-1', run: true } })
  assert.equal((await preview.call({ userId: ME, connection: {} }, 's', 'A flyer', [], null, { ask: id })).run, true)
  await asks.leave(ME, id)
  finish()
  assert.equal((await done).id, 'page')
  assert.ok(used(w).some((value, i) => i !== 1 && value > 0), 'it is theirs, so it counts')
})

test('a picture of an ask that was stopped or failed is not kept for the same words: asked again, it is drawn and charged; a given one is kept as ever', async () => {
  const w = await meterWorld({ address: '203.0.113.9', ...WHO['on a balance'] }), { ask, asks } = world()
  let stopped = null, drawn = 0
  const generations = createMemoryCollection('shapeGenerations')
  const service = createShapeService({
    shapes: createMemoryCollection('shapes'), generations, newId: () => `id${n += 1}`, model: 'm', onceGiven,
    run: (fn) => runAIAction({ feature: 'shape', allOrNothing: true }, fn),
    request: async () => {
      drawn += 1
      await chargeProviderCall({ ref: `drawn-${drawn}`, provider: 'p', model: 'm', usage: { inputTokens: 1, outputTokens: 1 }, costMicros: 20_000 })
      if (stopped) await asks.leave(ME, stopped)
      return { message: { content: FOX } }
    },
  })
  const me = { userId: ME, teamId: null }, draw = () => service.draw(me, { describe: 'a fox in the snow' })
  // (alone, and as a part of an ask that goes on and is stopped after the picture was there)
  for (const inside of [false, true]) {
    const id = name(n += 1)
    stopped = inside ? null : id
    await assert.rejects(ask(async () => { const { candidates } = inside ? await runAIAction({ feature: 'workshop', allOrNothing: true }, async () => { const made = await draw(); await service.drawing(me, made.candidates[0].candidateId); await asks.leave(ME, id); return made }) : await draw(); return { id: 'p', candidates } }, { ask: id }), isStopped)
    assert.deepEqual(used(w), [0, 0, 0, 0])
  }
  // (the slate changed meanwhile: nothing was shown, and nothing is counted)
  stopped = null
  await assert.rejects(ask(async () => { await draw(); throw Object.assign(new Error('This slate changed.'), { error: 'stale' }) }, { ask: name(n += 1) }), { error: 'stale' })
  assert.deepEqual(used(w), [0, 0, 0, 0])
  const before = drawn, given = await ask(async () => ({ id: 'p', made: await draw() }), { ask: name(n += 1) })
  assert.deepEqual([given.made.cached, drawn], [false, before + 1], 'the agent draws it again')
  const paid = used(w)[0]
  assert.ok(paid > 0)
  assert.deepEqual([(await draw()).cached, drawn, used(w)[0]], [true, before + 1, paid], 'what was paid for once is there for the same words')
})

test('how often a Stop may be said over the connection is limited, by person and by address', () => {
  assert.deepEqual(METER_RATE_LIMITS.filter(({ method }) => method === 'asks.leave').map(({ per, count }) => [per, count]), [['user', 30], ['address', 1200]])
})

test('nobody stops what is not theirs; a name that is none, and no meter, are as ever; it is known for an hour', async () => {
  const w = await meterWorld({ address: '203.0.113.9', ...WHO['on a balance'] }), { ask, asks, work, rows } = world(), id = name(n += 1)
  assert.equal((await ask(() => work(() => asks.leave('u2', id), { id: 'p' }), { ask: id })).id, 'p')
  assert.ok(used(w)[0] > 0)
  assert.equal(await asks.leave(ME, 'no name'), false)
  assert.equal(await asks.leave(null, id), false)
  assert.deepEqual([...rows.keys()], [`u2:${id}`])
  assert.ok(Math.abs([...rows.values()][0].getTime() - Date.now() - LEFT_MS) < 5000)
  assert.equal((await ask(() => work(null, { id: 'q' }), {})).id, 'q')
  installMeter(null)
  // (restated: without a meter too, what was stopped is not shown)
  const other = name(n += 1)
  await asks.leave(ME, id)
  await assert.rejects(ask(async () => ({ id: 'r' }), { ask: id }), isStopped)
  assert.equal((await ask(async () => ({ id: 'r' }), { ask: other })).id, 'r')
})

test('the page says it over HTTP, as itself: a Stop is heard while its connection waits for the ask', async () => {
  const ran = [], id = name(n += 1), body = JSON.parse(leaveSaveBody({ method: 'asks.leave', input: { ask: id } }))
  const deps = { userIdOfToken: async (token) => (token === 'a token of twenty letters' ? ME : null), run: async (...args) => { ran.push(args.slice(0, 3)) } }
  assert.equal((await handleLeaveSave({ body, headerToken: 'a token of twenty letters' }, deps)).status, 200)
  assert.equal((await handleLeaveSave({ body }, deps)).status, 401)
  assert.deepEqual(ran, [['asks.leave', ME, { ask: id }]])
})

test('both chats name what they ask for and say which was stopped', () => {
  const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
  for (const path of ['imports/ui/components/NativeCanvasConversation.jsx', 'imports/ui/components/workshop/WorkshopConversation.jsx']) {
    const page = read(path), asks = page.match(/Meteor\.callAsync\((?:via ?\+ ?'\.preview'|(?:map \? )?'workshops\.(?:map|lane)Chat')/g)
    assert.ok(asks.length)
    assert.equal((page.match(/askNamed\(shareId, ?\(?(?:name|ask)\)? ?=> ?Meteor\.callAsync\((?:via ?\+ ?'\.preview'|(?:map \? )?'workshops\.(?:map|lane)Chat')/g) ?? []).length, asks.length, path)
    assert.match(page, /function cancel\([^]{0,160}leaveAsks\(shareId\)/)
  }
  assert.match(read('server/exec/held-meteor.js'), /createHeld\(\{[^}]*stoppable/)
  assert.match(read('server/methods/workshops.js'), /stoppable\(\{ userId: Meteor\.userId\(\), ask: input\?\.ask, freed: /)
})
