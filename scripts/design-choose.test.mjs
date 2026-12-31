// Three designs side by side, for a person to choose: as each lands, taken, finished, brought back, three more, left alone, and
// what is counted. The meter, the painter and the rows are the real ones; the model is a stand-in (design-steps-model.mjs).
import assert from 'node:assert/strict'
import test from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import 'slateboxjs/design'
import { createMemoryCollection } from './fakes/mongo-memory.mjs'
import { NOW, meterWorld } from './fixtures/meter-world.mjs'
import { chargeProviderCall, holdCharges, installMeter, runAIAction, settleCharges } from '../web/app/server/metering/context.mjs'
import { METER_RATE_LIMITS } from '../web/app/server/metering/limits.mjs'
import { dayKey } from '../web/app/server/metering/policy.mjs'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { kindIn } from '../web/app/server/design/given.mjs'
import { designConfig } from '../web/app/server/design/config.mjs'
import { createRunStore } from '../web/app/server/design/run-store.mjs'
import { createDesignRuns } from '../web/app/server/design/runs.mjs'
import { pictureOf, pixelsOf } from '../web/app/server/design/picture.mjs'
import { watchDesign } from '../web/app/imports/api/common/design/watch.mjs'
import { readPages } from '../web/app/imports/api/common/design/pages.mjs'
import { drawnThing, takeName } from '../web/app/imports/api/common/design/take-names.mjs'
import { REQUESTS, standIn } from './design-steps-model.mjs'

const PRICE = { inPerMillion: 0.07, outPerMillion: 0.35 }
const ROUTES = { idea: { own: false, price: PRICE }, draw: { own: false, price: PRICE, sees: true }, look: { own: false, price: PRICE, sees: true } }
const BOARD = { _id: 'b1', revision: 4, options: {}, nodes: [{ options: { id: 'mine', text: 'Mine', xPos: 10, yPos: 20, width: 100, height: 60 }, relationships: { associations: [] } }] }
const letters = 'abcdefghij'
let made = 0

async function world({ overrides, config = {}, pages = true, chooseMs } = {}) {
  installMeter(null)
  const w = await meterWorld({ person: { included: false }, address: '203.0.113.9' })
  const rows = createMemoryCollection('designRuns')
  const store = createRunStore(rows)
  // (a drawing of the model's takes its while, as a real one does: ours are there before it)
  let landed
  const first = new Promise((r) => { landed = r })
  const model = standIn('bakery', { ...overrides, draw: async (...call) => { await Promise.race([first, new Promise((r) => { setTimeout(r, 3000).unref() })]); return overrides?.draw?.(...call) } })
  let n = 0
  const runs = createDesignRuns({ store, metered: (opts, fn) => runAIAction({ feature: 'design', kind: 'ai', ...opts }, fn), holdCharges, settleCharges, pages: () => pages, chooseMs,
    ask: async (step, request, options) => {
      const answer = await model.ask(step, request, options)
      n += 1
      if (answer?.usage) await chargeProviderCall({ ref: `c${made}-${n}`, provider: 'x', model: 'm', usage: answer.usage, costMicros: Math.ceil(answer.usage.inputTokens * PRICE.inPerMillion + answer.usage.outputTokens * PRICE.outPerMillion) })
      return answer
    }, picture: pictureOf, pixels: pixelsOf, examples: async () => [], beatMs: 5, warn: () => {} })
  const start = async (more = {}) => {
    made += 1
    const id = `take${String(made).padStart(13, letters)}`, message = REQUESTS.bakery
    const { done } = await runs.start({ id, userId: 'u1', boardId: 'b1', shareId: 's1', message, design: designContext(kindIn(message), message, BOARD, new Date('2026-12-21')), config: designConfig({ design: { steps: config } }, null, () => {}), routes: ROUTES, choose: true, ...more })
    const states = []
    const watched = watchDesign({ everyMs: 4, chooseMs: 4, shareId: 's1', id, onState: (state) => { states.push(state); if (state.takes?.length) landed() }, call: async (method, ...args) => (method.endsWith('designProgress') ? runs.read({ id: args[1], userId: 'u1', seen: args[2] }) : runs.stop({ id, userId: 'u1' })) })
    return { id, done, watched, states }
  }
  return { w, rows, runs, model, start }
}
/** Waits for something of a run: as long as the run is at work, however slow the machine; red once it has ended without it. */
const until = async (test, run) => {
  let over = false
  const end = () => { over = true }
  run.then(end, end)
  while (!test()) { if (over) throw new Error('the run ended without it'); await new Promise((r) => { setTimeout(r, 5) }) }
}
const requests = (w) => w.stores.counters.get(`user:u1:${dayKey(NOW)}`)?.allowance_agent ?? 0

test('each design is shown as it lands, side by side; a stranger says what each drawing is, and nothing chooses before the person does', async () => {
  const { runs, model, start } = await world()
  const { id, done, watched, states } = await start()
  await until(() => states.at(-1)?.state === 'choose', watched.done)
  const now = states.at(-1)
  assert.equal(now.takes.length, 3)
  assert.deepEqual(now.takes.map(({ n }) => n), [1, 2, 3])
  assert.equal(new Set(now.takes.map(({ name }) => name)).size, 3)
  assert.equal(now.takes[0].name, 'Bread', 'one of our own drawings needs no call, so it is there first')
  const boxes = now.takes.map(({ canvas }) => canvas.design)
  assert.ok(boxes[1].x > boxes[0].x + boxes[0].width && boxes[2].x > boxes[1].x + boxes[1].width && boxes[0].y === boxes[1].y)
  assert.equal(new Set(now.takes.flatMap(({ canvas }) => canvas.nodes.map((node) => node.options.id))).size, now.takes.flatMap(({ canvas }) => canvas.nodes).length, 'no two share a note')
  assert.equal(model.count.seen, 2, 'the two that are drawn')
  assert.ok(model.count.judge >= 3 && model.count.judge <= 6, 'each that is offered was looked at beside the request')
  assert.ok(!model.count.pick)
  await runs.stop({ id, userId: 'u1' })
  await done; await watched.done
})

test('the one they take is finished, inside the same request, and kept as a page with its parts', async () => {
  const { w, runs, model, start } = await world()
  const { id, done, watched, states } = await start()
  await until(() => states.at(-1)?.state === 'choose', watched.done)
  assert.equal(await runs.pick({ id, userId: 'someone else', n: 2 }), null)
  assert.equal(await runs.pick({ id, userId: 'u1', n: 7 }), null)
  assert.equal(await runs.pick({ id, userId: 'u1', n: 2 }), 'finish')
  const end = await watched.done
  await done
  assert.equal(end.state, 'made')
  assert.ok(end.n > 3 && end.picked === 2, 'a better version of the one they took')
  assert.ok(model.count.draw > 2)
  assert.equal(requests(w), 1, 'three to choose and the finishing are one request')
  const kept = await runs.kept({ id, userId: 'u1', board: BOARD, shareId: 's1', n: end.n })
  const slate = applyPlanToJSON({ options: {}, nodes: structuredClone(BOARD.nodes) }, kept.writes[0].input.plan).slate
  const [page] = readPages(slate.nodes)
  assert.deepEqual([page.real, page.name, page.size.unit, page.size.w, page.size.h], [true, 'Post', 'px', 1080, 1350])
  assert.equal(page.parts.length, slate.nodes.length - 2, 'everything on it knows its page')
  assert.ok([page.options, ...page.parts].every((o) => !o.groupId), 'each part is pressed on its own, as on a ready-made page')
  assert.deepEqual(slate.nodes[0], BOARD.nodes[0], 'their own note has not moved')
})

test('the others can be brought back and kept too, each its own save; a second press saves nothing twice', async () => {
  const { runs, start } = await world()
  const { id, done, watched, states } = await start()
  await until(() => states.at(-1)?.state === 'choose', watched.done)
  const first = await runs.kept({ id, userId: 'u1', board: BOARD, shareId: 's1', n: 1 })
  const again = await runs.kept({ id, userId: 'u1', board: BOARD, shareId: 's1', n: 1 })
  assert.deepEqual([again.execId, again.writes], [first.execId, first.writes])
  await done; await watched.done
  assert.equal(await runs.pick({ id, userId: 'u1', n: 3 }), 'made', 'the run is over: it is theirs as it is drawn')
  const third = await runs.kept({ id, userId: 'u1', board: BOARD, shareId: 's1', n: 3 })
  assert.notEqual(third.execId, first.execId)
  assert.notDeepEqual(third.writes, first.writes)
})

test('nobody chooses: the run ends, they are still there to take, and it is counted once', async () => {
  const { w, runs, start } = await world({ chooseMs: 60 })
  const { id, done, watched } = await start()
  await done
  const end = await watched.done
  assert.deepEqual([end.state, end.takes.length], ['made', 3])
  assert.equal(await runs.pick({ id, userId: 'u1', n: 2 }), 'made')
  assert.equal(requests(w), 1)
})

test('none shown is none counted', async () => {
  const { w, start } = await world({ overrides: { idea: () => ({ message: { content: 'no' }, usage: { inputTokens: 3000, outputTokens: 500 } }) } })
  const { done, watched } = await start()
  await done; await watched.done
  assert.equal(requests(w), 0)
})

test('drawings that come to nothing leave three to choose from all the same: type and shapes of our own take their places', async () => {
  const { runs, model, start } = await world({ overrides: { draw: () => ({ message: { content: 'no drawing' }, usage: { inputTokens: 10, outputTokens: 5 } }) } })
  const { id, done, watched, states } = await start()
  await until(() => states.at(-1)?.state === 'choose', watched.done)
  const { takes } = states.at(-1)
  assert.equal(takes.length, 3)
  assert.equal(new Set(takes.map(({ name }) => name)).size, 3)
  // ours is whole as it is: taking it asks for no drawing
  const drew = model.count.draw
  await runs.pick({ id, userId: 'u1', n: 2 })
  await done
  assert.equal((await watched.done).state, 'made')
  assert.equal(model.count.draw, drew)
})

test('a run with nobody to ask chooses by itself, and looks before it does', async () => {
  const { model, start } = await world()
  const { done, watched } = await start({ choose: false })
  await done
  const end = await watched.done
  assert.equal(end.takes, undefined)
  assert.ok(model.count.seen && model.count.pick)
})

test('three more start from the same request, away from the ideas they had', async () => {
  const { runs, model, start } = await world()
  const { id, done, watched, states } = await start()
  await until(() => states.at(-1)?.state === 'choose', watched.done)
  const was = await runs.asked({ id, userId: 'u1' })
  assert.equal(was.message, REQUESTS.bakery)
  assert.equal(Object.keys(was.ideas).length, 3)
  assert.equal(await runs.asked({ id, userId: 'someone else' }), null)
  const next = await start({ design: { ...was.design, like: was.ideas[2] } })
  await done; await watched.done
  const asked = model.sent.filter(({ kind }) => kind === 'idea').at(-1).info.text
  assert.ok(asked.includes(`${was.ideas[2]} Keep what it is about`), 'and the one it is to be like')
  assert.ok(Object.values(was.ideas).every((idea) => asked.includes(idea)), 'the ideas they had are named')
  await runs.stop({ id: next.id, userId: 'u1' })
  await next.done
})

test('names a person can say', () => {
  assert.deepEqual(['A crescent croissant over dark roofs', 'Three loaves behind an oven window', 'A record, very large', 'The top of a pumpkin', 'Nine records', 'A sprig of apple blossom'].map(drawnThing), ['Croissant', 'Loaves', 'Record', 'Pumpkin', 'Records', 'Blossom'])
  assert.deepEqual(takeName({ move: 'type', page: '#c8372d' }), { name: 'Big letters', also: ['letters', 'big letter', 'red'] })
  assert.equal(takeName({ move: 'swap', says: 'A bird', page: '#1f3d2b' }, ['Bird']).name, 'Dark green bird')
})

test('more is counted with everything that asks the agent, and choosing has a limit of its own', () => {
  const rule = (method, per) => METER_RATE_LIMITS.find((each) => each.method === `canvasConversation.${method}` && each.per === per)?.count
  for (const per of ['user', 'address']) {
    assert.equal(rule('designMore', per), rule('preview', per))
    assert.equal(rule('designPick', per), rule('designStop', per))
    assert.equal(rule('teamLogo', per), rule('designStop', per))
  }
  assert.ok(rule('designMore', 'user') > 0 && rule('designPick', 'user') > 0)
})

test('an account that is deleted takes its designs with it, and one being made stops', async () => {
  const { rows, runs, start } = await world()
  const { id, done, watched, states } = await start()
  await until(() => states.at(-1)?.state === 'choose', watched.done)
  await rows.insertMany([{ _id: 'other', userId: 'u10', state: 'made' }, { _id: 'unmade:u1:2026-12-23', count: 1 }, { _id: 'unmade:u10:2026-12-23', count: 1 }])
  await createRunStore(rows).forget('u1')
  watched.leave()
  await done
  assert.deepEqual((await rows.find({}).toArray()).map(({ _id }) => _id).sort(), ['other', 'unmade:u10:2026-12-23'])
  assert.equal(await runs.read({ id, userId: 'u1', seen: 0 }), null)
})

test('the free changes to a presentation are counted for each person, and anew each day', async () => {
  let at = Date.UTC(2026, 11, 23, 23, 50)
  const store = createRunStore(createMemoryCollection(), { now: () => at }), counts = async () => [await store.unmade('u1'), await store.unmade('u10')]
  for (let i = 0; i < 5; i += 1) await store.addUnmade('u1')
  await store.addUnmade('u10')
  assert.deepEqual(await counts(), [5, 1])
  at += 20 * 60_000
  assert.deepEqual(await counts(), [0, 0], 'the next day')
  await store.addUnmade('u1')
  assert.deepEqual(await counts(), [1, 0])
})
