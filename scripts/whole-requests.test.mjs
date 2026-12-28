// A request that is whole or nothing (web/app/server/metering/context.mjs allOrNothing), with the real meter on an in-memory
// store: made, it is charged once; not made, it costs its person nothing, whoever pays, and the words say so. Then every place
// that asks a model on the meter, by file: a new one has to say here what happens when it makes nothing.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test, { afterEach } from 'node:test'
import { NOW, meterWorld } from './fixtures/meter-world.mjs'
import { DEFAULT_METERING, dayKey } from '../web/app/server/metering/policy.mjs'
import { createMemoryCollection } from './fakes/mongo-memory.mjs'
import { QUIET_MS, createHoldLeases, sweepDeadHolds } from '../web/app/server/metering/hold-leases.mjs'
import { AGENT_FIELD, DEFAULT_AGENT_ALLOWANCE, giveBackAgentHold } from '../web/app/server/metering/agent-allowance.mjs'
import { GIVE_BACKS_PER_DAY, GIVE_BACK_MICROS_PER_DAY, givenBackMost, lossWritten, takeLoss } from '../web/app/server/metering/nothing-made.mjs'
import {
  chargeMade, chargeProviderCall, chargedNothing, drewNothing, freeWords, giveBackRequest, installMeter, markNothingMade, partMade, runAIAction, showsAnswer, workShown,
} from '../web/app/server/metering/context.mjs'
import { PROPOSE_TOOL_NAME, createProfileImport } from '../web/app/server/profile/import-core.mjs'
import { createProfileSources } from '../web/app/server/profile/sources-core.mjs'
import { toolSwitchKey } from '../web/app/imports/api/common/profile-sources.mjs'

afterEach(() => installMeter(null))
let refs = 0
const spend = (costMicros) => chargeProviderCall({ ref: `w-${refs++}`, costMicros, usage: { totalTokens: 10 }, model: 'm' })
const START = 5_000_000
const onBalance = (more) => {
  const settings = structuredClone(DEFAULT_METERING)
  settings.free.aiMicrosPerMonth = 0
  settings.ownKeys = true
  return meterWorld({ settings, wallet: { balanceMicros: START, refundableMicros: START, firstTopUpAt: NOW - 90 * 86_400_000 }, ...more })
}
const paid = (w) => START - w.wallet().balanceMicros
const slateboxs = (w) => w.stores.counters.get(`global:${dayKey(NOW)}`)?.absorbedMicros || 0
const day = (w) => w.stores.counters.get(`user:u1:${dayKey(NOW)}`) || {}
const refusal = (words = 'The agent could not do it.') => Object.assign(new Error(words + ' [no]'), { error: 'no', reason: words })
const whole = (fn, opts) => runAIAction({ feature: 'workshop', ...opts, allOrNothing: true }, fn)
const failing = (costs, error = refusal()) => whole(async () => { for (const cost of costs) await spend(cost); throw error }).catch((wrong) => wrong)

test('a balance: made is charged once and in full, not made costs nothing and says so', async () => {
  const w = await onBalance()
  const failed = await failing([20_000, 30_000])
  assert.equal(paid(w), 0)
  assert.equal(w.wallet().heldMicros || 0, 0)
  assert.equal(slateboxs(w), 50_000, 'it is Slatebox\'s own cost, once')
  assert.equal(w.stores.counters.get(`global:${dayKey(NOW)}`).absorbedComing, 0, 'written down, it is no more on its way')
  assert.equal(failed.reason, 'The agent could not do it. Nothing was charged.')
  assert.equal(failed.message, 'The agent could not do it. Nothing was charged. [no]')
  assert.equal(await whole(async () => { await spend(20_000); await spend(10_000); return 'made' }), 'made')
  assert.ok(paid(w) >= 30_000)
  assert.equal(paid(w), [...w.events.values()].reduce((sum, event) => sum + event.chargeMicros, 0))
  assert.equal(slateboxs(w), 50_000)
})

test('the included amount: the day, the month and the draft come back', async () => {
  const w = await meterWorld()
  const failed = await failing([20_000])
  assert.deepEqual(w.spent(), { drafts: 0, todayMicros: 0, monthMicros: 0, heldDay: 0, heldMonth: 0 })
  assert.deepEqual([w.global().monthFreeMicros, w.global().todayFreeMicros, w.global().heldMicros], [0, 0, 0])
  assert.match(failed.reason, /didn't use any of your included agent use\.$/)
})

test('the free agent requests: the use comes back, and what it cost stays on the person\'s day', async () => {
  const w = await meterWorld({ person: { included: false }, settings: { ...structuredClone(DEFAULT_METERING), free: { ...DEFAULT_METERING.free, proRequiredFrom: 'now' }, agentAllowance: { ...DEFAULT_AGENT_ALLOWANCE } } })
  const failed = await failing([20_000])
  assert.equal(day(w)[AGENT_FIELD] || 0, 0)
  assert.equal(day(w).agentMicros, 20_000, 'which bounds asks that keep failing')
  assert.match(failed.reason, /didn't use any of today's free requests\.$/)
  await whole(async () => { await spend(20_000) })
  assert.equal(day(w)[AGENT_FIELD], 1)
})

test('nothing made without an error: an abort says it cost nothing, and so does a caller that says so itself', async () => {
  const w = await onBalance()
  const aborted = await whole(async () => { await spend(9_000); return { abort: true, abortMessage: 'No answer came' } })
  assert.deepEqual(aborted, { abort: true, abortMessage: 'No answer came. Nothing was charged.' })
  assert.equal(await whole(async () => { await spend(9_000); markNothingMade(); return null }), null)
  assert.equal(paid(w), 0)
})

test('the agent\'s own words in an error are an answer, and are charged', async () => {
  const w = await onBalance()
  const said = await failing([20_000], showsAnswer(refusal('There is no card called Plan.')))
  assert.equal(said.reason, 'There is no card called Plan.')
  assert.ok(paid(w) >= 20_000)
})

test('several things made one after another: each one that is there is charged, what failed after them is not', async () => {
  const w = await onBalance()
  const failed = await whole(async () => { await spend(20_000); await partMade(); await spend(30_000); throw refusal() }).catch((error) => error)
  const events = [...w.events.values()]
  assert.deepEqual(events.map(({ costMicros, route }) => [costMicros, route]), [[20_000, 'balance'], [30_000, 'absorbed']])
  assert.equal(paid(w), events[0].chargeMicros)
  assert.equal(failed.reason, 'The agent could not do it.', 'something was charged, so nothing is said of it')
})

test('a picture found in a request that made nothing waits with the rest of it', async () => {
  const w = await onBalance()
  await whole(async () => { await chargeMade({ ref: 'pic', kind: 'imageSearch', costMicros: 5_000, model: 'google-cse' }, async () => ['a picture']); throw refusal() }).catch(() => {})
  assert.equal(paid(w), 0)
  await whole(async () => { await chargeMade({ ref: 'pic-2', kind: 'imageSearch', costMicros: 5_000, model: 'google-cse' }, async () => ['a picture']) })
  assert.ok(paid(w) >= 5_000)
})

test('a picture nobody got is not charged, and its words say so', async () => {
  const w = await onBalance()
  const draw = (made) => runAIAction({ feature: 'image-generation', kind: 'imageGeneration' }, async () => {
    const rows = await chargeMade({ ref: `image-${refs++}`, kind: 'imageGeneration', costMicros: 20_000, model: 'stability' }, async () => made, { usable: (rows) => rows.some((one) => !one.error) })
    return [rows, freeWords()]
  })
  assert.deepEqual((await draw([{ error: true, message: 'Not that.' }]))[1], 'Nothing was charged.')
  assert.equal(paid(w), 0)
  assert.equal((await draw(['https://files/a.png']))[1], '')
  assert.ok(paid(w) >= 20_000)
})

test('refused before anything was sent, on an own key, or inside another request: no words about money', async () => {
  const w = await onBalance()
  assert.equal((await failing([])).reason, 'The agent could not do it.')
  // inside a running request it is part of that one, which is charged for itself
  const inside = await runAIAction({ feature: 'workshop' }, () => failing([20_000]))
  assert.equal(inside.reason, 'The agent could not do it.')
  assert.ok(paid(w) >= 20_000)
  const own = await onBalance({ keys: { ai: true } })
  const theirs = await failing([20_000])
  assert.equal(theirs.reason, 'The agent could not do it.')
  assert.equal(slateboxs(own), 0, 'their provider charged them: it is not Slatebox\'s to take over')
})

test('an error of ours is given no words it does not have; whoever catches it can ask', async () => {
  await onBalance()
  const broke = await failing([1_000], new TypeError('x is undefined'))
  assert.equal(broke.message, 'x is undefined')
  assert.equal(chargedNothing(broke), 'Nothing was charged.')
  assert.equal(chargedNothing(new Error('another')), '')
})

test('past the day\'s limit it is charged as any request, and says nothing else', async () => {
  const w = await onBalance()
  for (let i = 0; i < GIVE_BACKS_PER_DAY; i += 1) await failing([1_000])
  assert.equal(paid(w), 0)
  const over = await failing([1_000])
  assert.ok(paid(w) >= 1_000)
  assert.equal(over.reason, 'The agent could not do it.')
})

test('the limits hold for requests side by side, and one taken for a person alone goes back', async () => {
  const w = await onBalance()
  const args = { userId: 'u1', now: NOW, dailyMicros: 1_000_000 }
  const most = givenBackMost(args.dailyMicros)
  const took = await Promise.all(Array.from({ length: 8 }, () => takeLoss(w.io, { ...args, costMicros: Math.ceil(most / 3) })))
  assert.equal(took.filter(Boolean).length, 2)
  assert.deepEqual([day(w).givenBack, day(w).givenBackMicros], [2, 2 * Math.ceil(most / 3)])
  assert.equal(await takeLoss(w.io, { ...args, costMicros: GIVE_BACK_MICROS_PER_DAY + 1, dailyMicros: 100 * GIVE_BACK_MICROS_PER_DAY }), false)
  assert.equal(await takeLoss(w.io, { ...args, costMicros: 0 }), true)
})

test('what is taken over and not yet written down counts toward the absorbed ceiling: many at one moment can not pass it', async () => {
  const w = await onBalance()
  // $9 of the $10 of the day are used already: one more dollar fits, however many ask at once
  await w.io.inc(`global:${dayKey(NOW)}`, { absorbedMicros: 9_000_000 })
  const at = { now: NOW, dailyMicros: 10_000_000 }
  const took = await Promise.all(Array.from({ length: 12 }, (_, i) => takeLoss(w.io, { ...at, userId: `p${i}`, costMicros: 300_000 })))
  assert.equal(took.filter(Boolean).length, 3)
  const global = () => w.stores.counters.get(`global:${dayKey(NOW)}`)
  assert.deepEqual([global().absorbedComing, global().givenBackMicros], [900_000, 900_000])
  // written down, it is counted once: in the absorbed sum, no more as coming
  for (let i = 0; i < 3; i += 1) { await w.io.inc(`global:${dayKey(NOW)}`, { absorbedMicros: 300_000 }); await lossWritten(w.io, { costMicros: 300_000, now: NOW }) }
  assert.deepEqual([global().absorbedMicros, global().absorbedComing], [9_900_000, 0])
  assert.equal(await takeLoss(w.io, { ...at, userId: 'late', costMicros: 300_000 }), false)
  assert.equal(await takeLoss(w.io, { ...at, userId: 'late', costMicros: 100_000 }), true)
})

test('a request that ended well and could not be saved comes back, once; one still running never', async () => {
  const w = await onBalance()
  let request
  await whole(async (action) => { request = action; await spend(20_000); assert.equal(await giveBackRequest(action), '') })
  assert.ok(paid(w) >= 20_000)
  assert.equal(await giveBackRequest(request), 'Nothing was charged.')
  assert.equal(paid(w), 0)
  assert.equal(await giveBackRequest(request), '')
  assert.equal(slateboxs(w), 20_000)
})

test('a turn that drew nothing comes back before its words are said, and only once', async () => {
  const w = await onBalance()
  await runAIAction({ feature: 'generation' }, async () => {
    await spend(20_000)
    assert.equal(await drewNothing(), 'Nothing was charged.')
    assert.equal(paid(w), 0)
  })
  assert.equal(paid(w), 0)
  assert.equal(slateboxs(w), 20_000)
})

test('its server stops in the middle: nothing was charged, and the free request comes back; a drawing has its own until something of it is shown', async () => {
  const settings = { ...structuredClone(DEFAULT_METERING), free: { ...DEFAULT_METERING.free, proRequiredFrom: 'now' }, agentAllowance: { ...DEFAULT_AGENT_ALLOWANCE } }
  const w = await meterWorld({ person: { included: false }, settings })
  let at = NOW, ids = 0
  const holds = createMemoryCollection('leases', new Map())
  w.io.leases = createHoldLeases({ coll: () => holds, newId: () => `l${ids += 1}`, now: () => at })
  const stops = () => new Promise(() => {})
  const begun = (opts, work) => new Promise((resolve) => { runAIAction({ feature: 'workshop', ...opts }, async () => { await spend(20_000); await work?.(); resolve(); await stops() }) })
  await begun({ allOrNothing: true })
  await begun({ allOrNothing: true }, partMade)
  await begun({ feature: 'generation', untilShown: true })
  await begun({ feature: 'generation', untilShown: true }, workShown)
  assert.equal(day(w)[AGENT_FIELD], 4)
  at += QUIET_MS + 1
  await sweepDeadHolds(w.io.leases, (lease) => giveBackAgentHold(w.io, lease, NOW))
  assert.equal(day(w)[AGENT_FIELD], 2, 'the one that had made a part, and the drawing that had begun to show')
  assert.equal(day(w).agentHeldMicros, 0)
  const own = await onBalance()
  await begun({ allOrNothing: true })
  assert.equal(paid(own), 0)
})

test('an infographic made inside a request whose own calls still wait for their charge is not lent the money they need', async () => {
  // who pays, what they have left, and what they were charged in the end with what is still held
  const payers = {
    balance: [100_000, () => onBalance({ wallet: { balanceMicros: 100_000, refundableMicros: 100_000, firstTopUpAt: NOW - 90 * 86_400_000 } }), (w) => [100_000 - w.wallet().balanceMicros, w.wallet().heldMicros || 0]],
    included: [100_000, () => {
      const settings = structuredClone(DEFAULT_METERING)
      settings.free.aiMicrosPerMonth = 100_000
      return meterWorld({ settings })
    }, (w) => [w.spent().monthMicros, w.spent().heldMonth]],
  }
  for (const [who, [most, world, now]] of Object.entries(payers)) {
    const w = await world()
    let lent = 0
    await whole(async () => {
      await spend(30_000)
      let bill
      await runAIAction({ feature: 'infographic', kind: 'ai', estimateMicros: 20_000, ceilingMicros: 500_000, fitsHold: true, whenMade: { keepMs: 60_000 } }, async (action) => {
        bill = action.bill.id
        lent = action.ceilingMicros
        await spend(lent)
      })
      await w.bills.settle(bill, true)
    }, { estimateMicros: 25_000, ceilingMicros: 400_000 })
    const charged = [...w.events.values()].reduce((sum, event) => sum + event.chargeMicros, 0)
    assert.ok(lent > 20_000, `${who}: the infographic has the rest`)
    if (who === 'balance') assert.deepEqual(now(w), [charged, 0], 'both are paid for in full')
    assert.ok(now(w)[0] <= most, `${who}: ${now(w)[0]} of ${most}`)
    assert.equal(now(w)[1], 0, who)
  }
})

// (learning about a person: what the agent proposes, from an export they upload or from a connected tool)
const learning = (facts) => ({
  loadUser: async (id) => ({ _id: id }), surfaceOff: async () => null, modelMissing: async () => false, allowed: async () => {}, lock: async () => async () => {},
  profile: { getSettings: async () => ({ on: true, sources: { [toolSwitchKey({ ref: 'linear', name: 'Linear' })]: true } }), list: async () => ({ facts: [] }), forPrompt: async () => '' },
  run: (userId, fn) => whole(fn, { userId }),
  request: async () => { await spend(20_000); return { toolCall: { name: PROPOSE_TOOL_NAME, arguments: { facts: facts() } } } },
  parse: () => ({ kind: 'linkedin', label: 'LinkedIn', sample: 'Headline: Senior product manager' }),
  sources: async () => [{ ref: 'linear', name: 'Linear' }], lookAround: async () => ({ name: 'Linear', sample: [{ tool: 'list_projects', text: 'Project: Offline mode' }] }),
})

test('an export the agent found nothing in to learn from costs nothing, and says so', async () => {
  const w = await onBalance()
  const upload = await createProfileImport(learning(() => [])).read('u1', { data: new Uint8Array([1, 2, 3]) })
  assert.equal(upload.say, 'Slatebox found nothing in your LinkedIn export to learn from. Nothing was charged.')
  assert.equal(paid(w), 0)
})

test('a connected tool the agent found nothing in to learn from costs nothing, and says so; what it found is charged', async () => {
  const w = await onBalance()
  let facts = []
  const look = () => createProfileSources(learning(() => facts)).read('u1', { ref: 'linear' })
  assert.equal((await look()).say, 'Slatebox found nothing in Linear to learn from. Nothing was charged.')
  assert.equal(paid(w), 0)
  facts = [{ kind: 'project', text: 'Works on Offline mode' }]
  const found = await look()
  assert.equal(found.proposed.length, 1)
  assert.equal(found.say, undefined)
  assert.ok(paid(w) > 0, 'what it found is charged')
})

test('a reply that stands for nothing made says it cost nothing', async () => {
  await onBalance()
  assert.deepEqual(await whole(async () => { await spend(9_000); markNothingMade(); return { reply: 'Slatebox looks for pictures only when you ask.' } }), { reply: 'Slatebox looks for pictures only when you ask. Nothing was charged.' })
  assert.deepEqual(await whole(async () => { await spend(9_000); return { reply: 'Three notes name a date.' } }), { reply: 'Three notes name a date.' })
})

// ---- every place ----------------------------------------------------------------------------------------------------
// what: whole (allOrNothing), made (whenMade: charged once it is on a slate), held (holdCharges by hand), drawing (given back
// when it drew nothing: drewNothing), result (chargeMade: charged only for what it gave), ours (Slatebox pays, a plan's own
// feature), admin (an administrator's own check of a model).
const PLACES = {
  'enterprise/server/live/meteor.js': ['ours'],
  'enterprise/server/meteor.js': ['whole'],
  'enterprise/server/recipes/meteor.js': ['whole'],
  'enterprise/server/recipes/metering.mjs': ['whole'],
  'web/app/server/agents/meteor.js': ['whole'],
  'web/app/server/ai-control/index.mjs': ['admin'],
  'web/app/server/design/meteor.js': ['held', 'held'],
  'web/app/server/diagram-import/reader-meteor.js': ['whole'],
  'web/app/server/infographics/meteor.js': ['made', 'made'],
  'web/app/server/learn/meteor.js': ['whole'],
  'web/app/server/learn/public-caps-meteor.js': ['ours'],
  'web/app/server/library/meteor.js': ['whole'],
  'web/app/server/methods/canvas-conversation.js': ['whole', 'whole'],
  'web/app/server/methods/design-swap.js': ['held'],
  'web/app/server/methods/images.js': ['result', 'result'],
  'web/app/server/methods/interview.js': ['whole'],
  'web/app/server/methods/openai.js': ['drawing'],
  'web/app/server/methods/presentations.js': ['result', 'result', 'whole', 'whole', 'whole', 'whole', 'whole'],
  'web/app/server/methods/profile-import.js': ['whole'],
  'web/app/server/methods/profile-sources.js': ['whole'],
  'web/app/server/methods/stabilityai.js': ['result', 'result'],
  'web/app/server/methods/workshops.js': ['whole', 'whole', 'whole', 'whole', 'whole', 'whole', 'whole', 'whole'],
  'web/app/server/personal/meteor.js': ['whole'],
  'web/app/server/projects/meteor.js': ['whole'],
  'web/app/server/roster/meteor.js': ['whole'],
  'web/app/server/shapes/meteor.js': ['whole', 'whole'],
  'web/app/server/sound/meter.mjs': ['after'],
  'web/app/server/start/meteor.js': ['whole', 'whole', 'whole'],
  'web/app/server/walkthroughs/meteor.js': ['whole', 'whole'],
}
const root = new URL('../', import.meta.url)
const files = (dir) => readdirSync(new URL(dir, root), { recursive: true }).map((name) => `${dir}/${name}`).filter((name) => /\.m?js$/.test(name) && !/\.(test|spec)\./.test(name))
const code = (path) => readFileSync(new URL(path, root), 'utf8').split('\n').filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line)).join('\n')
// one call, from its name to the end of its options (the function it runs, or a variable that holds them)
const callsIn = (text) => [...text.matchAll(/\brunAIAction\(/g)].map(({ index }) => text.slice(index, index + 420).split(/(?:async )?\((?:\w*)\) =>|, (?:fn|make|turn|kept)\)|\n\n/)[0])
const KINDS = {
  // charged by hand once the piece is on the slate (scripts/sound-server.test.mjs)
  after: (call) => /presentation-music/.test(call),
  whole: (call) => /allOrNothing: true|CANVAS_ASK_METER|\(opts$/.test(call),
  made: (call) => /whenMade/.test(call), held: (call) => /feature: 'design'|SWAP_TAKES \* actionCeilingMicros/.test(call), drawing: (call) => /\(options/.test(call),
  result: (call) => /imageSearch|imageGeneration/.test(call), ours: (call) => /planPaid/.test(call), admin: (call) => /admin\.test/.test(call),
}

test('every place that asks a model on the meter says what happens when it makes nothing', () => {
  const found = {}
  for (const path of [...files('web/app/server'), ...files('enterprise/server')]) {
    if (path === 'web/app/server/metering/context.mjs') continue
    const calls = callsIn(code(path))
    if (calls.length) found[path] = calls
  }
  assert.deepEqual(Object.keys(found).sort(), Object.keys(PLACES).sort())
  for (const [path, kinds] of Object.entries(PLACES)) {
    assert.equal(found[path].length, kinds.length, `${path}: ${found[path].length} places`)
    kinds.forEach((kind, i) => assert.ok(KINDS[kind](found[path][i]), `${path}, place ${i + 1}, is ${kind}: ${found[path][i].slice(0, 200)}`))
  }
})

test('what is charged outside such a request is charged by the minute, for what was there: talking with the agent, and listening to a call', () => {
  const found = [...files('web/app/server'), ...files('enterprise/server')].filter((path) => path !== 'web/app/server/metering/context.mjs' && /\binstalledMeter\(/.test(code(path)))
  assert.deepEqual(found.sort(), ['enterprise/server/live/meteor.js', 'web/app/server/voice/meteor.js']) // scripts/voice-meter.test.mjs, scripts/live-session.integration.test.mjs
})
