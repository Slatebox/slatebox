// The Show HN welcome slate's first starter, "Draw the architecture of a URL shortener", must land for a fresh guest.
// On TEST (2026-12-07, Gemini 3.5 Flash) it failed 4 of 6 times: the look and the draft used up the request (the
// workshop meter key's 50,000 µ$ ceiling, and a fresh guest's 60,000 µ$ share of the day), so the repair of a refused
// draft was never sent; and the failed ask still used one of the guest's 10 free requests.
//   - an ask is metered as a look, a draft and one repair (server/metering/canvas-ask.mjs CANVAS_ASK_METER);
//   - an ask the agent could not turn into a change gives its use back (context.mjs markNothingMade), its cost still
//     counts on the person's day;
//   - a new note's size written in its style is the note's own size (model-plan-mend.mjs).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { meterWorld } from './fixtures/meter-world.mjs'
import { chargeProviderCall, installMeter, runAIAction } from '../web/app/server/metering/context.mjs'
import * as context from '../web/app/server/metering/context.mjs'
import { DEFAULT_METERING, dayKey } from '../web/app/server/metering/policy.mjs'
import { AGENT_FIELD, DEFAULT_AGENT_ALLOWANCE } from '../web/app/server/metering/agent-allowance.mjs'
import { mendModelPlan } from '../web/app/server/actions/model-plan-mend.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { validatePlan, normalizePlan } = await import(appRequire.resolve('slateboxjs/operations'))
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const canvasAsk = async () => (await import('../web/app/server/metering/canvas-ask.mjs')).CANVAS_ASK_METER
const ADDRESS = '203.0.113.9'
const NOW = Date.UTC(2026, 10, 19, 12)
const cloud = () => ({ ...structuredClone(DEFAULT_METERING), free: { ...DEFAULT_METERING.free, proRequiredFrom: 'now' }, ownKeys: true })
const guest = () => ({ anonymous: true, emailVerified: false, included: false, pro: false })
const counter = (w, key) => w.stores.counters.get(key) || {}
const dayRow = w => counter(w, `user:u1:${dayKey(NOW)}`)
let refs = 0
const call = costMicros => chargeProviderCall({ ref: 'hn-' + refs++, provider: 'p', model: 'm', usage: { inputTokens: 10, outputTokens: 10, totalTokens: 20 }, costMicros })
test.afterEach(() => installMeter(null))

// What the starter cost on Gemini 3.5 Flash (TEST aiAudit, 2026-12-07): look 22,100, draft 59,700; a repair is a draft.
const LOOK = 22_100, DRAFT = 59_700

test('a fresh guest\'s ask is not stopped after its look and draft, so the repair of a refused draft is sent', async () => {
  const meter = await canvasAsk()
  assert.equal(meter.feature, 'workshop', 'still metered as a board draft (the allowance, the burst and the admin page count it there)')
  const w = await meterWorld({ person: guest(), settings: cloud(), address: ADDRESS })
  const stops = await runAIAction(meter, async () => [await call(LOOK), await call(DRAFT)].map(r => r.stop))
  assert.deepEqual(stops, [false, false], 'neither the look nor the draft stops the request, so the repair is sent')
  assert.equal(dayRow(w).agentMicros, LOOK + DRAFT)
})

test('without it the repair is refused (the failure on TEST): the workshop key alone stops after the draft', async () => {
  await meterWorld({ person: guest(), settings: cloud(), address: ADDRESS })
  const stops = await runAIAction({ feature: 'workshop' }, async () => [await call(LOOK), await call(DRAFT)].map(r => r.stop))
  assert.deepEqual(stops, [false, true])
})

test('the person\'s day cap still bounds a day of asks: ten asks never spend more than it', async () => {
  const meter = await canvasAsk()
  const w = await meterWorld({ person: guest(), settings: cloud(), address: ADDRESS })
  for (let i = 0; i < 10; i++) {
    try {
      await runAIAction(meter, async () => { for (let k = 0; k < 6; k++) if ((await call(DRAFT)).stop) break })
    } catch { /* refused once the day is spent */ }
  }
  assert.ok(dayRow(w).agentMicros <= DEFAULT_AGENT_ALLOWANCE.personMicrosPerDay + DRAFT, `spent ${dayRow(w).agentMicros}`)
})

test('an ask the agent could not turn into a change gives its use back; what it cost still counts on the day', async () => {
  assert.equal(typeof context.markNothingMade, 'function')
  const meter = await canvasAsk()
  const w = await meterWorld({ person: guest(), settings: cloud(), address: ADDRESS })
  await assert.rejects(runAIAction(meter, async () => {
    await call(LOOK); await call(DRAFT)
    assert.equal(context.markNothingMade(), true)
    throw new Error('couldn\'t turn that into a change')
  }), /couldn't turn/)
  assert.equal(dayRow(w)[AGENT_FIELD], 0, 'the failed ask used none of the guest\'s 10')
  assert.equal(counter(w, `address:agent-guest:${ADDRESS}:${dayKey(NOW)}`)[AGENT_FIELD], 0, 'nor the address\'s')
  assert.equal(dayRow(w).agentMicros, LOOK + DRAFT, 'its cost still counts on the day')
  assert.equal(dayRow(w).agentHeldMicros, 0)
  // an ask that drew keeps its use; one that failed in any other way gave the person nothing either, and gives it back
  await runAIAction(meter, async () => { await call(LOOK) })
  await assert.rejects(runAIAction(meter, async () => { await call(LOOK); throw new Error('later failure') }), /later failure/)
  assert.equal(dayRow(w)[AGENT_FIELD], 1)
})

test('canvasConversation.preview meters an ask with CANVAS_ASK_METER and marks a ChatUnavailable as nothing made', () => {
  const source = read('web/app/server/methods/canvas-conversation.js')
  assert.match(source, /runAIAction\(CANVAS_ASK_METER, kept\)/)
  assert.doesNotMatch(source, /runAIAction\(\{ feature: 'workshop' \}, turn\)/)
  assert.match(source, /if \(useAI && \(error instanceof ChatUnavailable \|\| error\?\.error === 'stale'\)\) markNothingMade\(\)/)
})

test('a new note\'s size written in its style is the note\'s own size (refused as written, drawn once mended)', () => {
  const operations = [
    { kind: 'add_nodes', count: 1, ids: ['root'], shape: 'roundedrectangle', text: 'Dev team + agents', style: { width: 220, height: 80, backgroundColor: '#1B2757' } },
    { kind: 'add_nodes', count: 1, ids: ['a'], shape: 'rectangle', text: 'Retros', width: 160, style: { width: 999, height: 60 } },
  ]
  const errorsOf = ops => { const r = validatePlan(normalizePlan({ message: 'Mind map', operations: ops }).plan, { userMessage: 'Mind map' }); return r.ok ? [] : (r.errors ?? [String(r.error)]) }
  assert.ok(errorsOf(operations).length > 0, 'refused as written')
  const { plan, changes } = mendModelPlan({ message: 'Mind map', operations })
  assert.deepEqual(errorsOf(plan.operations), [])
  assert.deepEqual([plan.operations[0].width, plan.operations[0].height, plan.operations[0].style], [220, 80, { backgroundColor: '#1B2757' }])
  assert.deepEqual([plan.operations[1].width, plan.operations[1].height, plan.operations[1].style], [160, 60, {}], 'the note\'s own width wins')
  assert.equal(changes.length, 4)
})

test('a style inside update changes is those changes (the 11th refused draft replayed from TEST)', () => {
  const operations = [
    { kind: 'add_nodes', count: 1, ids: ['svc'], shape: 'rectangle', text: 'Shortener service' },
    { kind: 'update_nodes', target: { ids: ['svc'] }, changes: { style: { backgroundColor: '#5EE6B8', borderRadius: 12, foregroundColor: '#000000' }, foregroundColor: '#16204A' } },
  ]
  const errorsOf = ops => { const r = validatePlan(normalizePlan({ message: 'Draw', operations: ops }).plan, { userMessage: 'Draw' }); return r.ok ? [] : (r.errors ?? [String(r.error)]) }
  assert.ok(errorsOf(operations).length > 0, 'refused as written')
  const { plan } = mendModelPlan({ message: 'Draw', operations })
  assert.deepEqual(errorsOf(plan.operations), [])
  assert.deepEqual(plan.operations[1].changes, { backgroundColor: '#5EE6B8', foregroundColor: '#16204A' }, 'the change written outside the style wins; web-page looks are taken out')
})
