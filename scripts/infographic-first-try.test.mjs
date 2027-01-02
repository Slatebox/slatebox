// A first infographic starts (2026-12-21). On PROD a new guest's first one was refused: the meter had to set aside the
// most a run may cost, $1.19 at Cloud's models, and a person's free day is $0.60, though a run usually costs about
// $0.22. No amount changed: a run starts when its usual cost is left, sets aside what is left at most, and keeps every
// call inside it, so the shared caps stay hard limits. Before it stops for want of money it sets more aside, while the
// person's day and those caps still have it.
//
// The whole path runs here: the real server/infographics/meteor.js, req.js and meter (meter-core.mjs), at Cloud's
// prices, against a stub provider that reports its usage. Only Mongo, Meteor and the choice of model are stand-ins.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { register } from 'node:module'
import { meterWorld, NOW } from './fixtures/meter-world.mjs'
import * as context from '../web/app/server/metering/context.mjs'
import { AGENT_FEATURES, AGENT_FIELD, DEFAULT_AGENT_ALLOWANCE, holdAgentAllowance } from '../web/app/server/metering/agent-allowance.mjs'
import { bytesOf, capWithin, mostInputTokens, ownTokens, textTokens } from '../web/app/server/metering/call-budget.mjs'
import { guardsPass, releaseHold } from '../web/app/server/metering/holds.mjs'
import { recordUsage } from '../web/app/server/metering/record.mjs'
import { DEFAULT_METERING, dayKey, monthKey } from '../web/app/server/metering/policy.mjs'
import { actionEstimateMicros, aiPrice, setDbPriceSource } from '../web/app/server/metering/prices.mjs'
import { LEAST_OVERHEAD_CHARS, runEstimate, sourceCharsOf } from '../web/app/server/infographics/cost.mjs'
import { BUDGET_WORDS, droppedWords, imageTokensOf, moneyOf, nothingMadeWords, pngSize, runBudget } from '../web/app/server/infographics/budget.mjs'
import { plainAsks } from '../web/app/server/infographics/compare.mjs'
import { CANVAS_ASK_METER } from '../web/app/server/metering/canvas-ask.mjs'
import { factsRequest } from '../web/app/server/infographics/facts.mjs'
import { planRequest } from '../web/app/server/infographics/content.mjs'
import { CONFIG_DEFAULTS } from '../web/app/imports/api/common/infographics/contract.mjs'
import { flatForm } from '../web/app/server/methods/ai/answer-mode.mjs'
import { endpointRules } from '../web/app/server/methods/ai/endpoint-policy.mjs'
import { setProviderSource } from '../web/app/server/methods/ai/connections.mjs'

// Cloud's models for the two parts, as bound on PROD: the planner's price is the one infographic-plate.test.mjs holds
const PLANNER = { inPerMillion: 8, outPerMillion: 40 }
const DEARER = { inPerMillion: 15, outPerMillion: 75 }
const FLASH = 'google/gemini-3.5-flash'
setDbPriceSource((model) => ({ planner: PLANNER, dearer: DEARER })[model] || null)
const PRICES = { plan: PLANNER, critique: aiPrice(FLASH) }
const BRIEF = 'Infographic poster: how our bakery bakes a croissant in 3 days, with the steps, for the shop wall'
const estimateFor = (input = { brief: BRIEF }) => runEstimate({ sourceChars: sourceCharsOf(input), prices: PRICES, reasoningEffort: 'medium' })
const DAY = DEFAULT_AGENT_ALLOWANCE.personMicrosPerDay
const cents = (n) => n * 10_000

const cloud = (free = {}, allowance = {}) => ({
  ...structuredClone(DEFAULT_METERING), free: { ...DEFAULT_METERING.free, proRequiredFrom: 'now', ...free }, ownKeys: true,
  agentAllowance: { ...DEFAULT_AGENT_ALLOWANCE, ...allowance },
})
const ADDRESS = '203.0.113.9'
const GUEST = { anonymous: true, emailVerified: false, included: false }
const PEOPLE = {
  guest: { person: GUEST },
  'unconfirmed member': { person: { emailVerified: false, included: false } },
  'confirmed member': { person: { included: false } },
  Pro: { person: { pro: true, included: true } },
}

// ---------- the stand-ins ----------
const APP = new URL('../web/app/', import.meta.url)
register(new URL('./ai-request-golden-hooks.mjs', import.meta.url), { data: {
  appRoot: APP.pathname, targets: ['server/methods/ai/req.js', 'server/infographics/meteor.js'],
  stubbed: ['server/ai-control/index.mjs', 'server/actions/slate-export.mjs'],
} })

const FACTS = { facts: ['Day 1: mix the dough', 'Day 2: fold in the butter', 'Day 3: bake at dawn'].map((text, i) => ({ id: `f${i + 1}`, text, display: text, source: 's1' })), gaps: [] }
const PLAN = {
  title: 'A croissant takes 3 days', keyMessage: 'Slow dough makes the layers.',
  sections: [
    { id: 'hero', kind: 'hero', data: { concept: 'a croissant on a tray' } },
    { id: 'steps', kind: 'process', heading: 'Three days', data: { steps: [{ label: 'Mix', note: 'Flour, milk, yeast' }, { label: 'Fold', note: 'Butter in layers' }, { label: 'Bake', note: 'At dawn' }] } },
    { id: 'foot', kind: 'footer', data: { sources: true } },
  ],
}
const LOOK = { fixes: [] }
const NAMES = { record_facts: 'facts', plan_infographic: 'plan', critique_infographic: 'look' }

// The provider. usage: 'usual' answers as measured; 'most' reads as many tokens as any tokenizer can and thinks until
// its cap, every time: the dearest answer a call can give. 'bytes' reads a token for every byte, which none does. scripted: what a call answers instead, by its number.
// size: how long each step's answers are, in tokens (a list: one an ask of that step). An answer longer than its cap is
// cut there, as a real provider cuts it. usage 'none': it does not say what it used. over: it answers past its cap by so many times.
const USUAL = { facts: 900, plan: 2400, look: 150 }
const provider = { calls: [], usage: 'usual', scripted: {}, busy: new Set(), size: USUAL, over: 1 }
const server = createServer((request, response) => {
  let body = ''
  // a character of three bytes may arrive in two pieces
  request.setEncoding('utf8')
  request.on('data', (chunk) => { body += chunk })
  request.on('end', () => {
    const json = JSON.parse(body)
    const name = json.response_format?.json_schema?.name ?? json.tools?.[0]?.function?.name
    const step = NAMES[name] ?? name
    const cap = json.max_completion_tokens ?? json.max_tokens
    const [system, ...rest] = json.messages
    const texts = rest.flatMap((m) => (Array.isArray(m.content) ? m.content.filter((p) => p.type === 'text').map((p) => p.text) : [m.content]))
    const pictures = rest.flatMap((m) => (Array.isArray(m.content) ? m.content.filter((p) => p.type !== 'text') : [])).length
    const schema = JSON.stringify(json.response_format?.json_schema ?? json.tools)
    const own = ownTokens(typeof system.content === 'string' ? system.content : system.content.map((p) => p.text).join('')) + ownTokens(schema)
    const most = ['most', 'bytes'].includes(provider.usage)
    const sizes = [provider.size[step]].flat()
    const want = sizes[Math.min(provider.calls.filter((c) => c.step === step).length, sizes.length - 1)]
    const usage = { prompt_tokens: own + texts.reduce((n, t) => n + (provider.usage === 'bytes' ? bytesOf(t) : most ? textTokens(t) : Math.ceil(t.length / 4)), 0) + pictures * 1800, completion_tokens: (most ? cap : Math.min(cap, want)) * provider.over }
    usage.total_tokens = usage.prompt_tokens + usage.completion_tokens
    provider.calls.push({ forms: schema.includes('"anyOf"'), step, model: json.model, cap, usage, text: texts.join('\n') })
    if (provider.busy.has(json.model)) { response.writeHead(503, { 'content-type': 'application/json' }); response.end('{"error":{"message":"busy"}}'); return }
    const whole = provider.scripted[provider.calls.length] ?? JSON.stringify({ facts: FACTS, plan: PLAN, look: LOOK }[step])
    const answer = want > cap ? whole.slice(0, Math.floor(whole.length * cap / want)) : whole
    const message = json.response_format ? { role: 'assistant', content: answer } : { role: 'assistant', content: null, tool_calls: [{ id: 't1', type: 'function', function: { name, arguments: answer } }] }
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(JSON.stringify({ id: 'x', object: 'chat.completion', created: 1, model: json.model, choices: [{ index: 0, finish_reason: want > cap ? 'length' : 'stop', message }], ...(provider.usage !== 'none' && { usage }) }))
  })
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const baseUrl = `http://127.0.0.1:${server.address().port}/v1`
test.after(() => { server.close(); server.closeAllConnections() })
setProviderSource(() => ({ stub: { _id: 'stub', preset: 'other', label: 'stub', baseUrl, protocol: 'openai-chat', auth: { style: 'bearer' }, toolChoice: 'auto', extraHeaders: {}, status: 'active' } }))

const rules = endpointRules({ hosted: false, level: 'server' })
const routing = { fallback: false, own: false }
const route = (model) => ({
  ref: 'server:stub', scope: 'server', own: false, provider: 'stub', modelId: `stub:${model}`, rules, label: model, feature: 'infographic', surface: 'infographic',
  ...(routing.fallback && model === 'planner' && { fallbackModelId: 'stub:dearer' }),
  connection: { name: 'stub', type: 'stub', baseUrl, model, apiKey: 'sk-test-not-a-key', capabilities: { tools: true, vision: true, json: model !== FLASH }, ...(model !== FLASH && { reasoningEffort: 'medium' }) },
})
class MeteorError extends Error { constructor(error, reason, details) { super(reason); Object.assign(this, { error, reason, details }) } }
const Meteor = { isDevelopment: true, settings: { public: {}, ai: { providerInfraRetries: 0 } }, startup() {}, Error: MeteorError, users: { findOneAsync: async (id) => ({ _id: id }) }, userId: () => 'u1' }
class Collection { rawCollection() { return {} } }
let ids = 0
let picture = null
const stubs = {
  'meteor/meteor': { Meteor }, 'meteor/mongo': { Mongo: { Collection } }, 'meteor/random': { Random: { id: () => `r${ids += 1}` } },
  'server/metering/context': context,
  'server/metering/meteor': { bills: null, checkMadeWith() {} },
  'server/ai-control/index': { snapshotHolder: { current: () => null } },
  'server/actions/slate-export': { makeSlateFile: async () => ({ bytes: picture }) },
  'imports/api/common/models': { AIAudit: { insertAsync: async () => {} } },
  'imports/api/common/utils': { default: { isJSON: (item) => { try { const v = JSON.parse(typeof item === 'string' ? item : JSON.stringify(item)); return Boolean(v) && typeof v === 'object' } catch { return false } } } },
  'server/methods/ai/ai-settings': { resolveRequestConnection: async ({ feature, useFallback }) => (useFallback ? route('dearer') : route(/critique/.test(feature) ? FLASH : 'planner')) },
}
globalThis.__aiGoldenStub = (key) => stubs[key] || {}
const { createInfographicsService } = await import(new URL('server/infographics/meteor.js', APP).href)
const { planFor } = await import(new URL('server/actions/infographics/plan.mjs', APP).href)
const png = Buffer.alloc(32)
png.writeUInt32BE(0x49484452, 12)
png.writeUInt32BE(1080, 16)
png.writeUInt32BE(1350, 20)
picture = png

/** One infographic asked for as this person, through the action's own planFor, then put on their slate: that is what charges
 * them (when-made.mjs; scripts/meter-when-made.test.mjs has every other ending). → { plan?, error?, spent, calls, w } */
async function ask({ who = 'guest', input = { brief: BRIEF }, settings = cloud(), spentAlready = 0, freeUsed = false, usage = 'usual', scripted = {}, fallback = false, busy = [], outer = null, world = null, wallet = null, readUrl = null, size = {}, over = 1 } = {}) {
  const w = world || await meterWorld({ ...PEOPLE[who], ...(wallet && { wallet }), freeUsed, settings, address: ADDRESS })
  const dayRow = () => w.stores.counters.get(`user:u1:${dayKey(NOW)}`) || {}
  if (spentAlready) w.stores.counters.set(`user:u1:${dayKey(NOW)}`, { ...dayRow(), agentMicros: spentAlready })
  Object.assign(provider, { calls: [], usage, scripted, busy: new Set(busy), size: { ...USUAL, ...size }, over })
  routing.fallback = fallback
  const service = { ...createInfographicsService({ storePicture: null }), plans: null, ...(readUrl && { readUrl }) }
  // what the run held, read at each call
  const holds = []
  const watched = { ...service, ask: async (...args) => { holds.push(dayRow().agentHeldMicros || 0); return service.ask(...args) } }
  const run = () => planFor({ userId: 'u1' }, input, { deps: { infographics: watched } }, {})
  let out
  try { out = await (outer ? context.runAIAction(outer, run) : run()) } catch (error) { out = { error } }
  for (const bill of [...w.holds.values()]) if (bill.state === 'waiting') await w.bills.settle(bill._id, true)
  return { ...out, w, day: dayRow(), left: DAY - (dayRow().agentMicros || 0), holds, calls: [...provider.calls], spent: (dayRow().agentMicros || 0) - spentAlready }
}
const steps = (out) => out.calls.map((c) => c.step)
/** What a free person is told when a run stopped for want of money. */
const freeWords = (words) => nothingMadeWords(words, { route: 'allowance', outOfMoney: true })

// ---------- who was refused, and who is not now ----------

test('the numbers: a run usually costs about $0.22 and may cost $1.20, so holding its most refused everyone but an own key, a balance over $1.25 and staff', async () => {
  const e = estimateFor()
  // (with one form per section kind on the wire a request reads about 900 tokens more: $0.216 and $1.18 before; what must be left to start did not move)
  assert.ok(e.typicalMicros > cents(22) && e.typicalMicros < cents(22.5), `usual ${e.typicalMicros}`)
  assert.ok(e.mostMicros > cents(119) && e.mostMicros < cents(120), `most ${e.mostMicros}`)
  assert.ok(e.startMicros > e.typicalMicros && e.startMicros < cents(29), `start ${e.startMicros}: the longest answers on record fit, with a short fact sheet`)
  assert.ok(e.holdMicros >= e.startMicros && e.ceilingMicros >= e.holdMicros)
  assert.ok(e.holdMicros < DAY && e.ceilingMicros < DEFAULT_METERING.free.aiMicrosPerMonth)
  // what the meter was asked for before: the run's most
  const before = { feature: 'infographic', estimateMicros: e.mostMicros, ceilingMicros: e.mostMicros, allOrNothing: true }
  const now = { feature: 'infographic', fitsHold: true, estimateMicros: e.startMicros, ceilingMicros: e.ceilingMicros, freeHoldMicros: e.holdMicros, mostMicros: e.mostMicros, allOrNothing: true }
  const starts = async (opts, world) => { await meterWorld({ settings: cloud(), address: ADDRESS, ...world }); return context.runAIAction(opts, async (action) => action.route).catch((error) => error.error) }
  const seen = {}
  for (const [who, world] of Object.entries({
    ...PEOPLE,
    'Pro at $1 a day': { ...PEOPLE.Pro, settings: cloud({ perPersonMicrosPerDay: 1_000_000 }) },
    'balance of $1': { ...PEOPLE['confirmed member'], freeUsed: true, wallet: { balanceMicros: 1_000_000, refundableMicros: 0 } },
    staff: { person: { staff: true } },
    'own key': { ...PEOPLE.guest, person: { included: false }, keys: { ai: true } },
  })) seen[who] = [await starts(before, world), await starts(now, world)]
  assert.deepEqual(seen, {
    guest: ['guest', 'allowance'], 'unconfirmed member': ['pro', 'allowance'], 'confirmed member': ['pro', 'allowance'],
    // Pro too: $0.94 of agent use a month never holds $1.19, whatever the day's cap
    Pro: ['ai-month', 'free'], 'Pro at $1 a day': ['ai-month', 'free'],
    'balance of $1': ['pro', 'balance'], staff: ['staff', 'staff'], 'own key': ['byok', 'byok'],
  })
  // self-host has no meter: nothing is held and nothing bounds the run
  context.installMeter(null)
  assert.equal(await context.runAIAction(before, async (action) => action), null)
  assert.equal(moneyOf(null, e), null)
  assert.equal(moneyOf({ route: 'byok', ceilingMicros: 1 }, e), null)
})

test('every other request the free allowance pays for starts on a fresh day: only an infographic needed more than one', async () => {
  for (const feature of AGENT_FEATURES) for (const who of ['guest', 'unconfirmed member', 'confirmed member']) {
    await meterWorld({ ...PEOPLE[who], settings: cloud(), address: ADDRESS })
    assert.equal(await context.runAIAction({ feature }, async (action) => action.route), 'allowance', `${who}: ${feature}`)
    assert.ok((actionEstimateMicros(feature) ?? 5000) <= DAY / 4, feature)
  }
})

for (const who of Object.keys(PEOPLE)) {
  test(`${who}: the first infographic of the day is made, whole, for about $0.20 of agent use`, async () => {
    const out = await ask({ who })
    assert.equal(out.error, undefined, out.error?.message)
    assert.equal(out.plan.content.title, PLAN.title)
    assert.equal(out.variants.length, 3)
    assert.deepEqual(steps(out).filter((s) => s !== 'look'), ['facts', 'plan'])
    assert.equal(steps(out).filter((s) => s === 'look').length, 3, 'every look is checked')
    assert.deepEqual(out.calls.slice(0, 2).map((c) => c.cap), [CONFIG_DEFAULTS.factsMaxTokens, CONFIG_DEFAULTS.planMaxTokens], 'with a full day nothing is cut')
    assert.ok(!out.plan.leftOut)
    assert.ok(out.cost.micros > cents(12) && out.cost.micros < cents(22), `cost ${out.cost.micros}`)
    assert.equal(out.day.agentHeldMicros || 0, 0)
    assert.equal(out.day.heldMicros || 0, 0)
  })
}

test('from Ask Slatebox, inside the drawing request that is still open: made too, and the next message still fits beside it', async () => {
  const out = await ask({ outer: CANVAS_ASK_METER })
  assert.equal(out.error, undefined, out.error?.message)
  assert.equal(out.variants.length, 3)
  assert.ok(Math.max(...out.holds) <= DAY - CANVAS_ASK_METER.estimateMicros, `held ${Math.max(...out.holds)}`)
  assert.ok(steps(out).includes('look'))
})

test('a guest\'s whole day in Ask Slatebox: a second infographic usually fits too, then the plain words', async () => {
  const first = await ask({ outer: CANVAS_ASK_METER })
  const second = await ask({ outer: CANVAS_ASK_METER, world: first.w })
  const third = await ask({ outer: CANVAS_ASK_METER, world: first.w })
  assert.deepEqual([first.error, second.error], [undefined, undefined])
  assert.match(third.error.message, /^This needs more than is left of today's free agent use\./)
  assert.equal(third.calls.length, 0)
  assert.ok(third.day.agentMicros <= DAY)
})

// ---------- it never spends past what it set aside ----------

test('the dearest answers a provider can give, at every amount left: never a cent past the hold or the day, and always an infographic', async () => {
  for (const left of [600, 500, 400, 300, 290, 281, 260, 219]) for (const usage of ['usual', 'most', 'bytes']) for (const input of [{ brief: BRIEF }, { brief: BRIEF, text: 'Bake 3 trays. '.repeat(900) }, { brief: 'Póster: cómo hacemos el pan. '.repeat(3), text: 'クロワッサンは三日かかります。'.repeat(600) }]) {
    const out = await ask({ input, usage, spentAlready: DAY - left * 1000 })
    const label = `${left / 10} cents left, ${usage}, ${input.text ? 'long text' : 'a sentence'}: ${out.error?.message ?? ''} ${JSON.stringify(steps(out))} spent ${out.spent}`
    assert.ok(out.spent <= left * 1000, label)
    assert.ok(out.day.agentMicros <= DAY, label)
    assert.equal(out.day.agentHeldMicros || 0, 0, label)
    // a provider that reads more than any tokenizer can may leave too little for the plan: only the money is certain
    if (usage === 'bytes') continue
    // the plan was reached with its usual answer left for it, or nothing was sent at all
    if (out.error) assert.deepEqual([out.error.error, out.calls.length, out.day.allowance_agent || 0], ['guest', 0, 0], label)
    else assert.equal(out.variants.length, 3, label)
    if (!input.text && left * 1000 >= estimateFor(input).startMicros) assert.equal(out.error, undefined, label)
  }
})

test('on the last cents: fewer facts, no last look, and the person is told; long sources are read in part before the answer is starved', async () => {
  const { startMicros } = estimateFor()
  const last = await ask({ spentAlready: DAY - startMicros, usage: 'most' })
  assert.equal(last.error, undefined, last.error?.message)
  assert.equal(last.variants.length, 3)
  assert.deepEqual(steps(last), ['facts', 'plan'])
  assert.ok(last.calls[0].cap >= 2500 && last.calls[0].cap < 2700 && last.calls[1].cap >= 2800, JSON.stringify(last.calls.map((c) => c.cap)))
  assert.equal(last.plan.leftOut, `${BUDGET_WORDS.small} ${BUDGET_WORDS.look}`)
  assert.match(last.calls[1].text, /at most 5 sections, short notes, and no artwork/, 'a plan with little room is asked for short')
  const text = 'A croissant has 27 layers of butter and dough. '.repeat(250)
  const long = await ask({ input: { brief: BRIEF, text }, spentAlready: DAY - cents(32), usage: 'most' })
  assert.equal(long.error, undefined, long.error?.message)
  assert.ok(long.plan.leftOut.startsWith(BUDGET_WORDS.read), long.plan.leftOut)
  assert.ok(long.calls[0].text.includes(BRIEF) && long.calls[0].text.length < text.length, 'their own words whole, the text in part')
  assert.match(BUDGET_WORDS.read, /^The sources were long/)
  // a day that has the money reads all of it
  const whole = await ask({ input: { brief: BRIEF, text } })
  assert.ok(whole.calls[0].text.length > text.length)
  assert.ok(!whole.plan.leftOut)
})

test('a repair is asked for only when it fits: with money left it runs, on the last cents a usable plan stands and an unusable one ends plainly with the try given back', async () => {
  const cutOff = JSON.stringify(PLAN).slice(0, 200)
  const repaired = await ask({ scripted: { 2: cutOff } })
  assert.equal(repaired.error, undefined, repaired.error?.message)
  assert.deepEqual(steps(repaired).slice(0, 3), ['facts', 'plan', 'plan'])
  // cut off with nothing left for a repair
  const over = await ask({ spentAlready: DAY - cents(29), usage: 'most', scripted: { 2: cutOff } })
  assert.deepEqual([over.error?.status, over.error?.code, over.error?.message], [402, 'over_budget', freeWords(BUDGET_WORDS.over)])
  assert.deepEqual(steps(over), ['facts', 'plan'])
  assert.equal(over.day.allowance_agent, 0, 'the free request is given back')
  assert.equal(over.day.agentHeldMicros, 0)
  assert.ok(over.day.agentMicros <= DAY)
  // a fact sheet cut off twice stops before the plan is paid for
  const noFacts = await ask({ usage: 'most', scripted: { 1: '{"facts":[{"id"', 2: '{"facts":[{"id"' } })
  assert.equal(noFacts.error?.status, 402)
  assert.equal(noFacts.error?.message, freeWords(BUDGET_WORDS.noFacts), 'there was money left, so it is not said to have run out')
  assert.deepEqual(steps(noFacts), ['facts', 'facts'])
  assert.equal(noFacts.day.allowance_agent, 0)
})

test('a dearer fallback model answers within the same money: its cap is worked out at its own price, or it is not asked', async () => {
  let finished = 0
  for (const usage of ['usual', 'most']) for (const left of [600, 400, 300, 285]) {
    const out = await ask({ fallback: true, busy: ['planner'], usage, spentAlready: DAY - left * 1000 })
    const label = `${left / 10} cents left: ${out.error?.message ?? 'made'} ${JSON.stringify(out.calls.map((c) => [c.model, c.cap]))} spent ${out.spent} of ${Math.max(...out.holds)}`
    assert.ok(out.calls.some((c) => c.model === 'dearer'), label)
    assert.ok((out.day.agentMicros || 0) <= DAY, label)
    assert.equal(out.day.agentHeldMicros, 0, label)
    if (out.error) {
      // the dearer model could not be afforded: the person hears that, or that the first model did not answer
      assert.ok([BUDGET_WORDS.over, BUDGET_WORDS.run].map(freeWords).includes(out.error.message) || out.error.status === 503, label)
      assert.equal(out.day.allowance_agent, 0, label)
    }
    else finished += 1
  }
  assert.ok(finished >= 1, 'a full day still makes one on the dearer model')
})

test('Pro and a balance stay inside their hold too, and Pro keeps credits free for the next request while one runs', async () => {
  const pro = await ask({ who: 'Pro', usage: 'most', settings: cloud({ perPersonMicrosPerDay: 1_000_000 }) })
  assert.equal(pro.error, undefined, pro.error?.message)
  assert.ok(pro.cost.micros <= estimateFor().ceilingMicros)
  assert.ok(estimateFor().ceilingMicros + cents(3) <= DEFAULT_METERING.free.aiMicrosPerMonth)
  const balance = await ask({ who: 'confirmed member', usage: 'most', freeUsed: true, wallet: { balanceMicros: 300_000, refundableMicros: 0 } })
  assert.equal(balance.error, undefined, balance.error?.message)
  assert.ok(balance.w.wallet().balanceMicros >= 0 && balance.cost.micros * 1.05 <= 300_000, JSON.stringify(balance.w.wallet()))
  assert.equal(balance.w.wallet().heldMicros, 0)
})

// ---------- which of its two schemas a request goes out with ----------

test('a plan is asked for with a form for each section kind wherever a day has room for it, and with the short schema on the last cents: a run starts on what the short one needs', async () => {
  const formsOf = (out, step) => out.calls.filter((c) => c.step === step).map((c) => c.forms)
  for (const who of Object.keys(PEOPLE)) {
    const out = await ask({ who })
    assert.deepEqual([out.error, formsOf(out, 'facts'), formsOf(out, 'plan')], [undefined, [true], [true]], who)
  }
  const last = await ask({ spentAlready: DAY - estimateFor().startMicros })
  assert.deepEqual([last.error, formsOf(last, 'plan')], [undefined, [false]])
  // the short schema is what a run is started on, so it stays inside what the start is priced at
  const chars = (r) => r.system.length + JSON.stringify(r.prompts).length + JSON.stringify(r.functions).length
  const flat = { facts: flatForm(factsRequest({ brief: '', sources: [], maxFacts: 40 })), plan: flatForm(planRequest({ brief: '', facts: [] })) }
  for (const step of ['facts', 'plan']) assert.ok(chars(flat[step]) <= LEAST_OVERHEAD_CHARS[step], `${step} ${chars(flat[step])}`)
})

test('and wherever more can still be set aside for it: a long text that was pasted, and the second try of a plan', async () => {
  const formsOf = (out) => out.calls.filter((c) => c.step === 'plan').map((c) => c.forms)
  const broken = JSON.stringify({ ...PLAN, sections: [PLAN.sections[0], { id: 'p', kind: 'process', heading: 'P', data: {} }, PLAN.sections[2]] })
  for (const who of Object.keys(PEOPLE)) {
    const again = await ask({ who, scripted: { 2: broken } })
    assert.deepEqual([again.error, formsOf(again)], [undefined, [true, true]], `${who}: a second try`)
    const long = await ask({ who, input: { brief: BRIEF, text: 'Our bakery sells bread and rolls every day. '.repeat(110) } })
    assert.deepEqual([long.error, formsOf(long)], [undefined, [true]], `${who}: a long text`)
  }
})

test('the longer schema never costs a person the repair the short one leaves money for: Pro, whose whole day is set aside', async () => {
  const seen = new Set()
  for (let facts = 200; facts <= 1500; facts += 100) {
    const out = await ask({ who: 'Pro', size: { facts, plan: [7000, 2400] } })
    assert.equal(out.error, undefined, `${facts} tokens of facts: ${out.error?.message}`)
    assert.deepEqual(steps(out).slice(0, 3), ['facts', 'plan', 'plan'])
    seen.add(out.calls[1].forms)
  }
  assert.deepEqual([...seen], [true, false], 'the longer one first, the short one once a repair would no longer fit beside it')
})

// ---------- a run is never stopped while there is money for it ----------

// a plan as long as real ones, whose one bad fact id only the agent can mend
const DRAWN = { ...PLAN, sections: [{ id: 'hero', kind: 'hero', data: { concept: 'a croissant on a tray', pieces: Array.from({ length: 24 }, (_, i) => `${40 + i * 20} ${200 + i * 10} 80 80|<path d='M${i} 5V150L140 300M440 150L740 300' fill='none' stroke='#124131' stroke-width='14'/><circle cx='40' cy='40' r='${20 + i}' fill='#ff5533'/>`) } }, ...PLAN.sections.slice(1)] }
const BAD = JSON.stringify({ ...DRAWN, sections: [...DRAWN.sections, { id: 's', kind: 'stat', data: { items: [{ label: 'Layers', value: { fact: 'f9' } }] } }] })
const LONGEST = { facts: 2500, plan: 2775 }

for (const who of Object.keys(PEOPLE)) test(`${who}: on a fresh day a first plan that needs its repair gets it, cut off at its cap or with a wrong fact at the longest sizes on record`, async () => {
  const cut = await ask({ who, size: { facts: 1500, plan: [7000, 2400] } })
  assert.equal(cut.error, undefined, `${cut.error?.message} with ${cut.left} left`)
  assert.deepEqual(steps(cut).slice(0, 3), ['facts', 'plan', 'plan'])
  const bad = await ask({ who, size: LONGEST, scripted: { 2: BAD } })
  assert.equal(bad.error, undefined, `${bad.error?.message} with ${bad.left} left`)
  assert.deepEqual(steps(bad).slice(0, 3), ['facts', 'plan', 'plan'])
  for (const out of [cut, bad]) {
    assert.ok(!out.plan.leftOut, out.plan.leftOut)
    assert.ok(out.day.agentMicros === undefined || out.day.agentMicros <= DAY)
    assert.equal((out.day.agentHeldMicros || 0) + (out.day.heldMicros || 0), 0)
  }
})

// first tries that need more than two usual runs, on a day that has it
const HARD = {
  'plan cut off at its cap': { size: { facts: 1500, plan: [7000, 2400] } },
  'plan cut off, a long fact sheet': { size: { facts: 2500, plan: [7000, 2775] } },
  'a wrong fact, the longest sizes': { size: LONGEST, scripted: { 2: BAD } },
  'facts asked twice and a wrong fact, the longest sizes': { size: LONGEST, scripted: { 1: JSON.stringify({ ...FACTS, facts: [...FACTS.facts, { id: 'f8', text: 'Days in all', display: '9 days', value: 9, source: 'computed', method: 'sum', from: ['f1', 'f2'] }] }), 3: BAD } },
}
for (const who of ['guest', 'confirmed member', 'Pro']) test(`${who}: a first try that needs its repair is finished in Ask Slatebox exactly as it is outside it`, async () => {
  for (const [name, hard] of Object.entries(HARD)) {
    if (who === 'Pro' && name !== 'plan cut off at its cap') continue // $0.50 a day
    const alone = await ask({ who, ...hard })
    const inAsk = await ask({ who, ...hard, outer: CANVAS_ASK_METER })
    assert.equal(alone.error, undefined, `${name}: ${alone.error?.message}`)
    assert.equal(inAsk.error, undefined, `${name}, in Ask: ${inAsk.error?.message} with ${inAsk.left} left`)
    assert.deepEqual(inAsk.calls.map((c) => [c.step, c.cap]), alone.calls.map((c) => [c.step, c.cap]), name)
    assert.equal(inAsk.variants.length, 3)
    assert.equal((inAsk.day.agentHeldMicros || 0) + (inAsk.day.heldMicros || 0), 0, name)
    assert.ok((inAsk.day.agentMicros || 0) <= DAY, name)
  }
})

test('in Ask Slatebox an infographic starts on what it starts on outside it, a second one too, and one of three asked for at once is made', async () => {
  const { startMicros } = runEstimate({ sourceChars: sourceCharsOf({ brief: BRIEF }), brief: BRIEF, prices: PRICES, reasoningEffort: 'medium' })
  const least = await ask({ outer: CANVAS_ASK_METER, spentAlready: DAY - startMicros, size: { facts: 1500 } })
  assert.equal(least.error, undefined, least.error?.message)
  const under = await ask({ outer: CANVAS_ASK_METER, spentAlready: DAY - startMicros + 1 })
  assert.match(under.error.message, /^This needs more than is left of today's free agent use\./)
  assert.deepEqual([under.calls.length, under.day.allowance_agent, under.day.agentHeldMicros], [0, 0, 0])
  for (const size of [{ facts: 1500 }, { facts: 2000, plan: 2600 }]) {
    const first = await ask({ outer: CANVAS_ASK_METER, size })
    const second = await ask({ outer: CANVAS_ASK_METER, size, world: first.w })
    assert.deepEqual([first.error, second.error], [undefined, undefined], `${second.error?.message} with ${first.left} left`)
    assert.ok(second.day.agentMicros <= DAY)
  }
  const world = await meterWorld({ ...PEOPLE.guest, settings: cloud(), address: ADDRESS })
  const three = await Promise.all([1, 2, 3].map(() => ask({ world, outer: CANVAS_ASK_METER, size: { facts: 1500 } })))
  assert.ok(three.some((o) => !o.error), JSON.stringify(three.map((o) => o.error?.message)))
  for (const o of three) if (o.error) assert.match(o.error.message, /^Your last agent request is still running\./)
  assert.equal(world.stores.counters.get(`user:u1:${dayKey(NOW)}`).agentHeldMicros, 0)
})

test('the request around an infographic holds nothing while it runs, takes its share back after it, and sends nothing on money that is not there', async () => {
  const run = async (spends, { who = 'guest', wallet = null, settings = cloud() } = {}) => {
    const w = await meterWorld({ ...PEOPLE[who], settings, address: ADDRESS, ...(wallet && { wallet }) })
    const held = () => { const d = w.stores.counters.get(`user:u1:${dayKey(NOW)}`) || {}; return (d.agentHeldMicros || 0) + (d.heldMicros || 0) + (w.wallet()?.heldMicros || 0) }
    return context.runAIAction(CANVAS_ASK_METER, async (outer) => {
      const was = { ceiling: outer.ceilingMicros, held: held() }
      const inner = { feature: 'infographic', fitsHold: true, estimateMicros: cents(28), ceilingMicros: cents(40), freeHoldMicros: cents(40), mostMicros: cents(60) }
      const during = await context.runAIAction(inner, async (action) => {
        const now = { outer: outer.ceilingMicros - outer.spentMicros, held: held(), inner: action.hold.holdChargeMicros ?? action.hold.holdMicros }
        if (spends) await context.raiseAction(action, { wantMicros: spends - action.ceilingMicros, leastMicros: 1 })
        if (spends) await context.chargeProviderCall({ ref: 'inner', provider: 'x', model: 'm', usage: null, costMicros: spends })
        return now
      }).catch((error) => error)
      return { was, during, after: { ceiling: outer.ceilingMicros, spent: outer.spentMicros, held: held(), left: outer.hold.leftChargeMicros ?? outer.hold.leftMicros } }
    })
  }
  const others = { guest: {}, Pro: { who: 'Pro' }, 'a balance': { who: 'confirmed member', freeUsed: true, wallet: { balanceMicros: 600_000, refundableMicros: 0 } } }
  for (const [name, world] of Object.entries(others)) {
    const { was, during, after } = await run(0, world)
    assert.ok(was.held > 0, name)
    assert.deepEqual([during.outer, during.held], [0, during.inner], `${name}: ${JSON.stringify(during)}`)
    assert.deepEqual([after.ceiling, after.held], [was.ceiling, was.held], name)
  }
  // the price of a call with no usage is the action's own (perCallMicros or its estimate): the inner run spends $0.28
  const some = await run(cents(28))
  assert.deepEqual([some.after.ceiling, some.after.held, some.after.left], [some.was.ceiling, some.was.held, some.was.held])
  // refused inside: what it gave comes back
  const refused = await meterWorld({ ...PEOPLE.guest, settings: cloud(), address: ADDRESS })
  await context.runAIAction(CANVAS_ASK_METER, async (outer) => {
    const was = [outer.ceilingMicros, outer.hold.leftMicros]
    await assert.rejects(context.runAIAction({ feature: 'infographic', fitsHold: true, estimateMicros: cents(70), ceilingMicros: cents(70) }, async () => {}))
    assert.deepEqual([outer.ceilingMicros, outer.hold.leftMicros], was)
    // under a usual drawing left when the inner run ends: nothing is taken back, so the next call is not sent (req.js)
    await context.runAIAction({ feature: 'infographic', fitsHold: true, estimateMicros: cents(28), ceilingMicros: cents(40), freeHoldMicros: cents(40) }, async () => {
      const key = `user:u1:${dayKey(NOW)}`
      const row = refused.stores.counters.get(key)
      refused.stores.counters.set(key, { ...row, agentMicros: DAY - 20_000 })
    })
    assert.ok(outer.spentMicros >= outer.ceilingMicros, `${outer.ceilingMicros}`)
    assert.equal(outer.hold.leftMicros, 0)
  })
  assert.equal(refused.stores.counters.get(`user:u1:${dayKey(NOW)}`).agentHeldMicros, 0)
})

// ---------- what can go wrong around an infographic in Ask Slatebox ----------
const INNER = { feature: 'infographic', fitsHold: true, estimateMicros: cents(28), ceilingMicros: cents(40), freeHoldMicros: cents(40), allOrNothing: true }
const quietly = async (fn) => {
  const say = console.error
  const said = []
  console.error = (...words) => said.push(words.join(' '))
  try { return [await fn(), said.join('\n')] } finally { console.error = say }
}

test('a take-back that throws never fails the run that finished, and the request around it sends nothing more', async () => {
  const w = await meterWorld({ ...PEOPLE.guest, settings: cloud(), address: ADDRESS })
  const [out, said] = await quietly(() => context.runAIAction(CANVAS_ASK_METER, async (outer) => {
    const made = await context.runAIAction(INNER, async () => { w.io.get = async () => { throw new Error('connection reset') }; return 'made' })
    return [made, outer.ceilingMicros - outer.spentMicros]
  }))
  assert.deepEqual(out, ['made', 0])
  assert.match(said, /could not be taken back/)
})

test('a request around an infographic whose own hold was given back already has nothing to spend', async () => {
  const w = await meterWorld({ ...PEOPLE.guest, settings: cloud(), address: ADDRESS })
  await context.runAIAction(CANVAS_ASK_METER, async (outer) => {
    outer.hold.freed = true
    // what is still held on the rows is the sweep's to give back, not this request's
    w.stores.counters.get(`user:u1:${dayKey(NOW)}`).agentHeldMicros = 0
    await context.runAIAction(INNER, async () => assert.equal(outer.ceilingMicros, 0))
    assert.equal(outer.ceilingMicros, 0)
  })
})

test('the request around an infographic counts on nothing from the moment it lends, before the first write is answered', async () => {
  const w = await meterWorld({ ...PEOPLE.guest, settings: cloud(), address: ADDRESS })
  await context.runAIAction(CANVAS_ASK_METER, async (outer) => {
    const { add } = w.io
    const seen = []
    w.io.add = async (...args) => { seen.push(outer.ceilingMicros - outer.spentMicros); return add(...args) }
    const inner = context.runAIAction(INNER, async () => { w.io.add = add })
    seen.push(outer.ceilingMicros - outer.spentMicros)
    await inner
    assert.ok(seen.length > 2 && seen.every((left) => left === 0), JSON.stringify(seen))
  })
})

test('a call of the conversation while its infographic is still being made, or after it used what there was, is stopped in true words', async () => {
  const w = await meterWorld({ ...PEOPLE.guest, settings: cloud(), address: ADDRESS })
  const service = createInfographicsService({ storePicture: null })
  const say = () => service.ask({ userId: 'u1' }, { ...factsRequest({ brief: 'x', sources: [{ id: 's1', kind: 'person', text: 'x' }], maxFacts: 5 }), maxTokens: 300 }, 'plan')
  provider.calls = []
  await context.runAIAction(CANVAS_ASK_METER, async (outer) => {
    let done
    const late = context.runAIAction(INNER, () => new Promise((resolve) => { done = resolve }))
    while (!done) await new Promise((resolve) => setImmediate(resolve))
    assert.equal((await say()).abortMessage, context.LENT_MESSAGE)
    // a call that was out when it lent
    assert.equal((await context.chargeProviderCall({ ref: 'out', model: 'm', usage: null })).abortMessage, context.LENT_MESSAGE)
    const row = w.stores.counters.get(`user:u1:${dayKey(NOW)}`)
    row.agentMicros = DAY - 10_000
    done()
    await late
    assert.equal(outer.lentTo, 0)
    assert.equal((await say()).abortMessage, context.LENT_AWAY_MESSAGE)
  })
  assert.equal(provider.calls.length, 0)
  assert.doesNotMatch(context.LENT_MESSAGE + context.LENT_AWAY_MESSAGE, /too large|shorter brief/)
  // a request that lent nothing still says it grew too large
  assert.deepEqual([context.stopWords({}), context.stopWords({ agentShare: true })], [context.CEILING_MESSAGE, context.AGENT_SHARE_MESSAGE])
})

test('with one free request left, an infographic in Ask Slatebox says it takes two, and the one left is still theirs; outside it is made', async () => {
  const last = async (who, outer, { network = false, person = {} } = {}) => {
    const settings = cloud()
    const per = { guest: 'guestPerDay', 'unconfirmed member': 'unconfirmedPerDay', 'confirmed member': 'memberPerDay' }[who]
    const w = await meterWorld({ person: { ...PEOPLE[who].person, ...person }, settings, address: ADDRESS })
    if (network) {
      await context.runAIAction(CANVAS_ASK_METER, async () => {}).catch(() => {})
      const [key, row] = [...w.stores.counters].find(([k]) => k.startsWith('address:'))
      w.stores.counters.set(key, { ...row, allowance_agent: settings.agentAllowance[who === 'confirmed member' ? 'memberPerAddressPerDay' : 'guestPerAddressPerDay'] - 1 })
    } else w.stores.counters.set(`user:u1:${dayKey(NOW)}`, { allowance_agent: settings.agentAllowance[per] - 1 })
    return ask({ who, world: w, outer })
  }
  const TWO = 'An infographic in Ask Slatebox takes two free agent requests: one for the ask and one for the infographic.'
  const on = { guest: 'Save your work to get 3 more today, or come back tomorrow.', 'unconfirmed member': 'Confirm your email to get 2 more today.', 'confirmed member': 'They come back tomorrow, or keep going now with Slatebox Pro' }
  for (const [who, next] of Object.entries(on)) {
    assert.equal((await last(who, null)).error, undefined, who)
    const refused = await last(who, CANVAS_ASK_METER)
    assert.ok(refused.error.message.startsWith(`${TWO} You had one left. It was not used, and it still works for a drawing. ${next}`), refused.error.message)
    assert.doesNotMatch(refused.error.message, /You've used/)
    assert.equal(refused.calls.length, 0)
    assert.equal((await last(who, null, { network: true })).error, undefined, who)
    const shared = await last(who, CANVAS_ASK_METER, { network: true })
    assert.ok(shared.error.message.startsWith(`${TWO} This network has one left today. It was not used, and it still works for a drawing. More come back tomorrow.`), shared.error.message)
  }
  assert.ok((await last('confirmed member', CANVAS_ASK_METER, { person: { proPaused: true } })).error.message.startsWith(TWO))
  // none left at all is still said as it was
  const w = await meterWorld({ ...PEOPLE.guest, settings: cloud(), address: ADDRESS })
  w.stores.counters.set(`user:u1:${dayKey(NOW)}`, { allowance_agent: 10 })
  assert.match((await ask({ world: w, outer: CANVAS_ASK_METER })).error.message, /^You've used today's 10 free agent requests\./)
})

test('a run whose hold was given back while its server was frozen is stopped after its next call, whatever its ceiling was', async () => {
  await meterWorld({ ...PEOPLE.guest, settings: cloud(), address: ADDRESS })
  await context.runAIAction({ feature: 'infographic', fitsHold: true, estimateMicros: cents(28), ceilingMicros: cents(40), perCallMicros: 1000 }, async (action) => {
    assert.equal((await context.chargeProviderCall({ ref: 'before', model: 'm' })).stop, false)
    action.hold.freed = true
    assert.equal((await context.chargeProviderCall({ ref: 'after', model: 'm' })).stop, true)
  })
})

test('a dearer fallback model that needs more than is held gets it while the day has it', async () => {
  const out = await ask({ fallback: true, busy: ['planner'], size: { facts: 2500 } })
  assert.equal(out.error, undefined, `${out.error?.message} with ${out.left} left`)
  assert.deepEqual(out.calls.slice(0, 4).map((c) => [c.step, c.model]), [['facts', 'planner'], ['facts', 'dearer'], ['plan', 'planner'], ['plan', 'dearer']])
  assert.ok(out.day.agentMicros <= DAY)
})

test('a plan corrected without its drawing, for want of money, is made and the person is told', async () => {
  const pieces = Array.from({ length: 40 }, (_, i) => `${40 + i * 20} ${200 + i * 10} 80 80|<path d='M${i} 5V150L140 300M440 150L740 300C10 20 30 40 50 60S70 80 90 100' fill='none' stroke='#124131' stroke-width='14'/><circle cx='40' cy='40' r='${20 + i}' fill='#ff5533'/>`)
  const bad = JSON.stringify({ ...PLAN, sections: [{ id: 'hero', kind: 'hero', data: { concept: 'a croissant', pieces } }, ...PLAN.sections.slice(1), { id: 's', kind: 'stat', data: { items: [{ label: 'Layers', value: { fact: 'f9' } }] } }] })
  const run = (left) => ask({ size: { facts: 1500, plan: [2775, 2000] }, scripted: { 2: bad }, spentAlready: DAY - cents(left) })
  const tight = await run(40)
  assert.equal(tight.error, undefined, tight.error?.message)
  assert.match(tight.calls[2].text, /Your drawing is left out here to save room/)
  assert.ok(!tight.calls[2].text.includes("stroke-width='14'"))
  assert.equal(tight.plan.leftOut, BUDGET_WORDS.drawing)
  const whole = await run(60)
  assert.ok(whole.calls[2].text.includes("stroke-width='14'") && !whole.plan.leftOut, whole.plan.leftOut)
})

test('a plan that had no drawing is never told its drawing was left out, though the money for a correction comes free just then', async () => {
  const wrong = [{ id: 's', kind: 'stat', data: { items: [{ label: 'Layers', value: { fact: 'f9' } }] } }]
  const drawn = [{ id: 'hero', kind: 'hero', data: { concept: 'a croissant', pieces: ["40 200 80 80|<circle cx='40' cy='40' r='20' fill='#ff5533'/>"] } }, ...PLAN.sections.slice(1)]
  // another request of theirs holds the rest while the plan is asked for, and while more is asked for the correction as it
  // stands (first for the longer schema: two reads); a moment later it is done
  const run = async (sections) => {
    const w = await meterWorld({ ...PEOPLE.guest, settings: cloud(), address: ADDRESS })
    const { get } = w.io
    let busy = 0
    w.io.get = async (store, key) => {
      const row = await get(store, key)
      if (key !== `user:u1:${dayKey(NOW)}` || ![1, 2].includes(provider.calls.length) || (provider.calls.length === 2 && (busy += 1) > 2)) return row
      return { ...row, agentHeldMicros: DAY }
    }
    const out = await ask({ world: w, size: { facts: 1500, plan: [6000, 2000] }, scripted: { 2: JSON.stringify({ ...PLAN, sections: [...sections, ...wrong] }) } })
    assert.ok(busy, 'more was asked for')
    return out
  }
  assert.match((await run(drawn)).calls[2].text, /Your drawing is left out here to save room/)
  // (one wrong fact id beside good ones costs its own number only: a plan is asked for again where nothing else shows a number)
  const undrawn = await run([])
  assert.ok(!undrawn.calls.some((call) => /drawing is left out/.test(call.text)))
  assert.ok(undrawn.error.message.startsWith(BUDGET_WORDS.busy), undrawn.error.message)
})

test('a run that made nothing charges nobody and says so, with what to do next; an own key hears nothing about our charging', async () => {
  const balance = { who: 'confirmed member', freeUsed: true, wallet: { balanceMicros: 500_000, refundableMicros: 0 } }
  const paid = await ask({ ...balance, size: { facts: 1500, plan: [7000, 2400] } })
  assert.equal(paid.error?.code, 'over_budget')
  assert.deepEqual([paid.w.wallet().balanceMicros, paid.w.wallet().heldMicros], [500_000, 0])
  assert.equal(paid.error.message, `${BUDGET_WORDS.over} Nothing was charged. Ask for a shorter one, or top up.`)
  // for any other reason with nothing made too
  const broken = await ask({ ...balance, wallet: { balanceMicros: 3_000_000, refundableMicros: 0 }, scripted: { 2: '{"sections":[{"id"', 3: '{"sections":[{"id"' }, size: { plan: [7000, 7000] } })
  assert.equal(broken.error?.code, 'plan_incomplete')
  assert.equal(broken.w.wallet().balanceMicros, 3_000_000)
  assert.match(broken.error.message, / Nothing was charged\./)
  assert.match(broken.error.message, /try again/i)
  const pro = await ask({ who: 'Pro', settings: cloud({ perPersonMicrosPerDay: 400_000 }), size: { facts: 2500, plan: [7000, 2400] } })
  assert.equal(pro.error?.message, `${BUDGET_WORDS.over} This didn't use any of your included agent use. Ask for a shorter one, or top up.`)
  assert.equal(pro.w.spent().todayMicros + pro.w.spent().monthMicros + pro.w.spent().heldDay + pro.w.spent().heldMonth + pro.w.spent().drafts, 0)
  // refused before anything was sent: nothing says it was not charged
  const refused = await ask({ ...balance, wallet: { balanceMicros: 200_000, refundableMicros: 0 } })
  assert.equal(refused.calls.length, 0)
  assert.doesNotMatch(refused.error.message, /charged/)
  const free = await ask({ size: { facts: [5000, 1500], plan: [7000, 2400] } })
  assert.equal(free.error?.message, `${BUDGET_WORDS.over} This didn't use any of today's free requests. Ask for a shorter one, or try again tomorrow.`)
  // the free request came back; what the calls cost stays on their day, to the cent, and nothing is left set aside
  const paidFor = [...free.w.events.values()].reduce((sum, event) => sum + event.costMicros, 0)
  assert.ok(paidFor > 0)
  assert.deepEqual([free.day.agentMicros, free.day.agentHeldMicros, free.day[AGENT_FIELD]], [paidFor, 0, 0])
  // inside Ask Slatebox the ask counts for itself
  assert.equal(nothingMadeWords('Stopped.', { route: 'allowance', inside: true }), "Stopped. The infographic didn't use any of today's free requests. Try again in a minute.")
  // an own key, staff, no meter
  for (const route of ['byok', 'staff', undefined]) assert.equal(nothingMadeWords('Stopped. Try again.', { route }), 'Stopped. Try again.')
})

test('only what the person plainly asked for is told back to them as missing', async () => {
  const said = (words) => { const { comparison, counts } = plainAsks(words); return [comparison, counts.map((c) => `${c.n} ${c.noun}`).join()] }
  for (const [words, want] of Object.entries({
    'Infographic: the 5 steps of baking a croissant': [false, '5 steps'],
    'Top seven tips for remote meetings': [false, '7 tips'],
    '5 mistakes to avoid': [false, '5 mistakes'],
    'Compare Miro and Mural': [true, ''],
    'Comparison of sourdough and yeast': [true, ''],
    'a side-by-side comparison between tea and coffee': [true, ''],
    // the word names something else
    'Launch poster for our price comparison site': [false, ''],
    'explain how the comparison engine works in our app': [false, ''],
    'per the comparison above, make a poster of the winner': [false, ''],
    // a later number takes the place of an earlier one; a number that counts something else does not
    'The 7 stages of grief, but only show 3': [false, ''],
    'the 5 steps of baking (three is enough)': [false, ''],
    'the 5 steps of baking, over 3 days, in 2026': [false, '5 steps'],
    'a comparison of sourdough and yeast, in 3 stages': [true, '3 stages'],
    'the 4 phases, 2 years of planning': [false, '4 phases'],
    'Poster of our bakery, 10 years of bread': [false, ''],
    "don't compare us with anyone, just the 3 steps": [false, '3 steps'],
    'How we moved from Miro to Slatebox': [false, ''],
    'No comparison, please': [false, ''],
    'show it without the 3 stages': [false, ''],
    'how we cut 3 steps': [false, ''],
    'from 7 steps to 4 steps': [false, ''],
    '3 to 5 steps, or 3-5 tips, or up to 6 stages': [false, ''],
    '1.5 stages': [false, ''],
  })) assert.deepEqual(said(words), want, words)
  const tight = (brief) => ask({ input: { brief }, size: { facts: 1500 }, spentAlready: DAY - cents(30) })
  for (const brief of ['Poster of our bakery, 10 years of bread', "Infographic: don't compare us with anyone, just the 3 steps"]) {
    const out = await tight(brief)
    assert.equal(out.error, undefined, out.error?.message)
    assert.equal(out.plan.leftOut, BUDGET_WORDS.repair, brief)
  }
  assert.ok((await tight('Infographic: compare sourdough and yeast bread')).plan.leftOut.startsWith('You asked for a comparison, and this page does not show one as a table. '))
})

test('more is set aside under every cap at once, or not at all, and the words say who holds the rest', async () => {
  const day = `user:u1:${dayKey(NOW)}`
  const run = async (rows, wantMicros = cents(20), leastMicros = cents(10)) => {
    const w = await meterWorld({ ...PEOPLE.guest, settings: cloud(), address: ADDRESS })
    return context.runAIAction({ feature: 'infographic', fitsHold: true, estimateMicros: cents(28), ceilingMicros: cents(28), freeHoldMicros: cents(28), mostMicros: cents(60) }, async (action) => {
      const before = action.ceilingMicros
      const address = [...w.stores.counters.keys()].find((k) => k.startsWith('address:agent-guest:'))
      for (const [key, inc] of Object.entries(rows)) { const k = { day, address, cloud: GLOBAL_DAY }[key]; const row = w.stores.counters.get(k); w.stores.counters.set(k, Object.fromEntries(Object.entries({ ...row }).concat(Object.entries(inc).map(([f, v]) => [f, (row[f] || 0) + v])))) }
      const held = () => [day, address, GLOBAL_DAY].map((k) => w.stores.counters.get(k).agentHeldMicros)
      const was = held()
      const raised = await context.raiseAction(action, { wantMicros, leastMicros })
      assert.deepEqual(held().map((n, i) => n - was[i]), [raised.micros, raised.micros, raised.micros])
      assert.equal(action.ceilingMicros - before, raised.micros)
      return raised
    })
  }
  assert.deepEqual(await run({}), { micros: cents(20) })
  // a small request's worth stays free for the next message, unless the run needs that too
  assert.deepEqual(await run({ day: { agentMicros: cents(14) } }), { micros: cents(16) - 25_000 })
  assert.deepEqual(await run({ day: { agentMicros: cents(19) } }), { micros: cents(10) })
  assert.deepEqual(await run({ day: { agentMicros: cents(25) } }), { micros: 0, short: 'left' })
  assert.deepEqual(await run({ day: { agentHeldMicros: cents(25) } }), { micros: 0, short: 'busy' })
  assert.deepEqual(await run({ address: { agentHeldMicros: 1_700_000 } }), { micros: 0, short: 'crowded' })
  assert.deepEqual(await run({ address: { agentMicros: 1_700_000 } }), { micros: 0, short: 'left' })
  assert.deepEqual(await run({ cloud: { agentGuestHeldMicros: 6_700_000 } }), { micros: 0, short: 'crowded' })
  assert.deepEqual(await run({}, cents(40), cents(35)), { micros: 0, short: 'run' })
})

test('from where a run starts, the longest answers on record finish it, in every script: nobody is charged for nothing', async () => {
  for (const [brief, text] of [[BRIEF], ['クロワッサンは三日かかります。'.repeat(40)], [BRIEF, 'クロワッサンは三日かかります。'.repeat(600)]]) {
    const input = { brief, ...(text && { text }) }
    const { startMicros } = runEstimate({ sourceChars: sourceCharsOf(input), brief, prices: PRICES, reasoningEffort: 'medium' })
    for (const more of [0, 5000, 20_000, 60_000]) for (const size of [{}, { facts: 1100, plan: 2036 }, { facts: 2000, plan: 2600 }, LONGEST]) {
      const out = await ask({ input, size, spentAlready: DAY - startMicros - more })
      assert.equal(out.error, undefined, `${more} over the start, ${JSON.stringify(size)}: ${out.error?.message} after ${out.spent}`)
      assert.equal(out.variants.length, 3)
      assert.ok(out.day.agentMicros <= DAY)
    }
    const under = await ask({ input, size: LONGEST, spentAlready: DAY - startMicros + 1 })
    assert.deepEqual([under.calls.length, under.spent, under.day.allowance_agent || 0], [0, 0, 0], 'under it nothing is sent')
  }
})

test('a repair or a retry left out for want of money is said, with what the page does not have', async () => {
  const input = { brief: 'Infographic: the 5 steps of baking a croissant' }
  const five = await ask({ input, size: { facts: 1500 }, spentAlready: DAY - cents(30) })
  assert.equal(five.error, undefined, five.error?.message)
  assert.equal(steps(five).filter((s) => s === 'plan').length, 1)
  assert.ok(five.plan.leftOut.startsWith(`You asked for 5 steps, and this page shows 3. ${BUDGET_WORDS.repair}`), five.plan.leftOut)
  // with the money for it the repair is asked for, and nothing is said
  const repaired = await ask({ input, size: { facts: 1500 } })
  assert.equal(steps(repaired).filter((s) => s === 'plan').length, 2)
  assert.ok(!repaired.plan.leftOut)
  const bad = JSON.stringify({ ...FACTS, facts: [...FACTS.facts, { id: 'f8', text: 'Days in all', display: '9 days', value: 9, source: 'computed', method: 'sum', from: ['f1', 'f2'] }] })
  const sheet = await ask({ size: { facts: 1500 }, scripted: { 1: bad }, spentAlready: DAY - cents(29) })
  assert.equal(sheet.error, undefined, sheet.error?.message)
  assert.equal(steps(sheet).filter((s) => s === 'facts').length, 1)
  assert.ok(sheet.plan.leftOut.startsWith(droppedWords(1)), sheet.plan.leftOut)
})

test('three full pages are read whole on a fresh day, by a guest, in Ask Slatebox and by Pro; so is the longest brief the API takes, in Japanese', async () => {
  const page = 'The bakery opens at four in the morning, long before the first customers arrive. According to a survey of 1,240 households, 62% of people buy fresh bread at least once a week. '.repeat(80).slice(0, 12000)
  const input = { brief: BRIEF, urls: ['https://a.example/1', 'https://a.example/2', 'https://a.example/3'] }
  for (const extra of [{}, { outer: CANVAS_ASK_METER }, { who: 'Pro' }]) {
    const out = await ask({ input, readUrl: async () => ({ title: 'Page', text: page }), size: { facts: 1500 }, ...extra })
    assert.equal(out.error, undefined, out.error?.message)
    assert.ok(out.calls[0].text.length > 36_000 && !out.plan.leftOut, `${JSON.stringify(Object.keys(extra))}: ${out.calls[0].text.length} ${out.plan.leftOut}`)
  }
  // Pro's day is the smaller one here ($0.50): with pasted text on top, as much as the three pages and the text may be
  const all = await ask({ who: 'Pro', input: { ...input, text: page }, readUrl: async () => ({ title: 'Page', text: page }), size: { facts: 1500 } })
  assert.ok(all.calls[0].text.length > 47_000 && !all.plan.leftOut, `${all.calls[0].text.length} ${all.plan.leftOut}`)
  for (const who of ['guest', 'Pro']) for (const n of [3800, 4000]) {
    const brief = 'クロワッサンは三日かかります。'.repeat(300).slice(0, n)
    const out = await ask({ who, input: { brief }, size: LONGEST })
    assert.equal(out.error, undefined, `${who} ${n}: ${out.error?.message}`)
    assert.ok(out.calls[0].text.includes(brief) && out.calls[1].text.includes(brief), 'their words whole, both times')
  }
})

test('a provider that does not say what it used is charged what was allowed for; one that answers past its cap is allowed for from then on', async () => {
  const quiet = await ask({ usage: 'none' })
  assert.equal(quiet.error, undefined, quiet.error?.message)
  const allowed = quiet.calls.reduce((n, c) => n + c.cap * (c.model === FLASH ? PRICES.critique : PLANNER).outPerMillion, 0)
  assert.ok(quiet.spent >= allowed && quiet.spent <= DAY, `${quiet.spent} of ${allowed}`)
  assert.equal(quiet.day.agentHeldMicros, 0)
  const again = await ask({ usage: 'none', world: quiet.w })
  assert.equal(again.calls.length, 0, 'three in a row were free')
  const loud = await ask({ over: 2, usage: 'most' })
  assert.ok(loud.day.agentMicros <= DAY, `${loud.day.agentMicros}`)
})

// ---------- what is said when it does not start ----------

test('under a run\'s usual cost nothing is sent, no request is used, and the words say so: enough for smaller requests, or not', async () => {
  const part = await ask({ spentAlready: DAY - cents(15) })
  assert.deepEqual([part.error.error, part.calls.length, part.day.allowance_agent || 0], ['guest', 0, 0])
  assert.equal(part.error.message, "This needs more than is left of today's free agent use. Smaller requests still work, and all of it comes back tomorrow. Save your work to keep your slate.")
  const none = await ask({ spentAlready: DAY - 5000 })
  assert.match(none.error.message, /^Today's free agent use has reached its daily limit\. It comes back tomorrow\./)
  const member = await ask({ who: 'confirmed member', spentAlready: DAY - cents(15) })
  assert.match(member.error.message, /^This needs more than is left of today's free agent use\. .*Slatebox Pro/)
  for (const words of [...Object.values(BUDGET_WORDS), part.error.message, member.error.message]) assert.doesNotMatch(words, /\bAI\b|canva/i)
})

test('a cap shared with others that has too little left for an infographic and enough for a drawing says that, and a drawing still starts; held by others it says to try again', async () => {
  const SMALLER = 'Smaller requests still work, and all of it comes back tomorrow.'
  const CONFIRM = 'To make it today, save your work and confirm your email.'
  const at = async (row, fields, who = 'guest') => {
    const w = await meterWorld({ ...PEOPLE[who], settings: cloud(), address: ADDRESS })
    await context.runAIAction(CANVAS_ASK_METER, async () => {})
    const key = row === 'address' ? [...w.stores.counters.keys()].find((k) => k.startsWith('address:agent-guest:')) : `global:${dayKey(NOW)}`
    w.stores.counters.set(key, { ...w.stores.counters.get(key), ...fields })
    const out = await ask({ who, world: w })
    assert.equal(out.calls.length, 0)
    return { words: out.error.message, drawing: await context.runAIAction(CANVAS_ASK_METER, async (action) => action.route).catch((error) => error.message) }
  }
  const spent = (cap, left) => cap - cents(left)
  assert.deepEqual(await at('address', { agentMicros: spent(A.guestMicrosPerAddressPerDay, 21) }), { words: `This needs more free agent use than is left for this network today. ${SMALLER} ${CONFIRM}`, drawing: 'allowance' })
  assert.deepEqual(await at('cloud', { agentGuestMicros: spent(A.guestCloudMicrosPerDay, 21) }), { words: `This needs more free agent use than is left for new accounts today (UTC). ${SMALLER} ${CONFIRM}`, drawing: 'allowance' })
  const member = await at('cloud', { agentMicros: spent(A.cloudMicrosPerDay, 21) }, 'confirmed member')
  assert.ok(member.words.startsWith(`This needs more free agent use than is left on Slatebox today (UTC). ${SMALLER} `), member.words)
  assert.equal(member.drawing, 'allowance')
  // too little for a drawing as well: used up
  const none = await at('address', { agentMicros: spent(A.guestMicrosPerAddressPerDay, 5) })
  assert.match(none.words, /^Free agent requests from this network are used up for today\./)
  assert.match(none.drawing, /^Free agent requests from this network are used up for today\./)
  // only held by other people's running requests: nothing is used up, and saving their work would bring nothing
  assert.equal((await at('address', { agentHeldMicros: spent(A.guestMicrosPerAddressPerDay, 21) })).words, 'Many free agent requests are running just now. Try again in a minute.')
  assert.doesNotMatch(member.words, /\bAI\b/)
})

// ---------- the shared caps ----------

/** Many people at once over one in-memory store, each write one step, as Mongo's conditional update is. */
function crowd() {
  const rows = new Map()
  const tick = () => new Promise((resolve) => setImmediate(resolve))
  const add = (key, fields) => { const row = { ...(rows.get(key) || {}) }; for (const [k, v] of Object.entries(fields)) row[k] = (row[k] || 0) + v; rows.set(key, row) }
  const events = new Set()
  const io = {
    async get(_, key) { await tick(); return rows.get(key) ? { ...rows.get(key) } : null },
    async incIf(_, key, inc, guards) { await tick(); if (!guardsPass(rows.get(key) || {}, guards)) return false; add(key, inc); return true },
    async add(_, key, fields) { await tick(); add(key, fields) },
    async insertEvent(event) { if (events.has(event.ref)) return false; events.add(event.ref); return true },
    async inc(key, fields) { await tick(); add(key, fields) },
  }
  return { rows, io }
}
const e = estimateFor()
const A = DEFAULT_AGENT_ALLOWANCE
const GLOBAL_DAY = `global:${dayKey(NOW)}`
const holdFor = (io, n, { tier = 'guest', place = `10.0.${n}`, id = n } = {}) => holdAgentAllowance(io, {
  tier, perDay: 10, perAddress: 40, keys: { day: `user:${id}:${dayKey(NOW)}`, global: `global:${monthKey(NOW)}`, globalDay: GLOBAL_DAY, address: `address:agent-guest:${place}:${dayKey(NOW)}` },
  ceilingMicros: e.ceilingMicros, estimateMicros: e.startMicros, fits: true, aimMicros: e.holdMicros, globalCap: 1_100_000_000,
  personMicrosPerDay: A.personMicrosPerDay, cloudMicrosPerDay: A.cloudMicrosPerDay, guestCloudMicrosPerDay: A.guestCloudMicrosPerDay, guestMicrosPerAddressPerDay: A.guestMicrosPerAddressPerDay, now: NOW,
})
let refs = 0
const spend = (io, hold, costMicros, id) => recordUsage(io, { ref: `crowd-${refs += 1}`, payer: { type: 'user', id }, actorId: id, kind: 'ai', route: 'allowance', feature: 'infographic', model: 'planner', units: 1, costMicros, now: NOW, settings: cloud(), hold })
const total = (row = {}, a = 'agentMicros', b = 'agentHeldMicros') => (row[a] || 0) + (row[b] || 0)

test('many at once: a person, an address, all guests and Cloud\'s day are never passed, by holds or by spend, and the rest are told to try again, not that the day is over', async () => {
  const { rows, io } = crowd()
  const check = () => {
    assert.ok(total(rows.get(GLOBAL_DAY), 'agentGuestMicros', 'agentGuestHeldMicros') <= A.guestCloudMicrosPerDay)
    assert.ok(total(rows.get(GLOBAL_DAY)) <= A.cloudMicrosPerDay)
    for (const [key, row] of rows) {
      if (key.startsWith('user:')) assert.ok(total(row) <= A.personMicrosPerDay, key)
      if (key.startsWith('address:')) assert.ok(total(row) <= A.guestMicrosPerAddressPerDay, key)
    }
  }
  const guests = await Promise.all(Array.from({ length: 60 }, (_, n) => holdFor(io, n)))
  check()
  const running = guests.filter((g) => g.ok)
  assert.ok(running.length >= Math.floor(A.guestCloudMicrosPerDay / e.holdMicros), `${running.length} started`)
  assert.ok(running.every((g) => g.holdMicros >= e.startMicros))
  assert.deepEqual([...new Set(guests.filter((g) => !g.ok).map((g) => g.code))], ['crowded'])
  // each spends all it holds, at the same time
  await Promise.all(guests.map((g, n) => g.ok && spend(io, g, g.leftMicros, n)))
  check()
  await Promise.all(guests.map((g) => g.ok && releaseHold(io, g, { ok: true }, NOW)))
  check()
  assert.equal(rows.get(GLOBAL_DAY).agentHeldMicros, 0)
  assert.equal((await holdFor(io, 'late')).code, 'guest-cloud', 'spent up: now it is over for the day')
  // confirmed members keep the rest of Cloud's day, and 60 of them never pass it
  const members = await Promise.all(Array.from({ length: 60 }, (_, n) => holdFor(io, `m${n}`, { tier: 'member' })))
  assert.ok(members.filter((m) => m.ok).length >= 25)
  check()
  // the last start under a cap takes what the cap has left when that covers its usual cost
  const near = crowd()
  const key = `address:agent-guest:cafe:${dayKey(NOW)}`
  near.rows.set(key, { agentMicros: A.guestMicrosPerAddressPerDay - e.startMicros - 1000 })
  assert.equal((await holdFor(near.io, 1, { place: 'cafe' })).holdMicros, e.startMicros + 1000)
  near.rows.set(key, { agentMicros: A.guestMicrosPerAddressPerDay - e.startMicros + 1000 })
  // under it: enough for a drawing there, or for nothing much
  assert.equal((await holdFor(near.io, 2, { place: 'cafe' })).code, 'address-part')
  near.rows.set(key, { agentMicros: A.guestMicrosPerAddressPerDay - cents(6) })
  assert.equal((await holdFor(near.io, 3, { place: 'cafe' })).code, 'address')
  // one classroom, one address
  const room = crowd()
  const class_ = await Promise.all(Array.from({ length: 30 }, (_, n) => holdFor(room.io, n, { place: 'school' })))
  assert.ok(total(room.rows.get(`address:agent-guest:school:${dayKey(NOW)}`)) <= A.guestMicrosPerAddressPerDay)
  assert.ok(class_.filter((c) => c.ok).length >= 4)
  // one person in six tabs
  const tabs = crowd()
  const six = await Promise.all(Array.from({ length: 6 }, () => holdFor(tabs.io, 0, { id: 'one' })))
  assert.ok(total(tabs.rows.get(`user:one:${dayKey(NOW)}`)) <= A.personMicrosPerDay)
  assert.ok(six.some((s) => s.ok))
  assert.ok(six.filter((s) => !s.ok).every((s) => ['busy', 'crowded'].includes(s.code)), JSON.stringify(six.map((s) => s.code)))
})

test('a server that dies halfway leaves its hold in place: the caps count that money until its lease goes quiet (meter-hold-leases.test.mjs)', async () => {
  const { rows, io } = crowd()
  const died = await Promise.all(Array.from({ length: 40 }, (_, n) => holdFor(io, n)))
  // half of them had paid for one call when the server went away; nothing is released
  await Promise.all(died.map((g, n) => g.ok && n % 2 && spend(io, g, cents(10), n)))
  const guests = () => total(rows.get(GLOBAL_DAY), 'agentGuestMicros', 'agentGuestHeldMicros')
  assert.ok(guests() <= A.guestCloudMicrosPerDay)
  const after = await Promise.all(Array.from({ length: 40 }, (_, n) => holdFor(io, `after${n}`)))
  assert.ok(guests() <= A.guestCloudMicrosPerDay)
  assert.ok(after.every((a) => !a.ok))
  // a hold is given back once, however often its request ends
  const { rows: r2, io: io2 } = crowd()
  const one = await holdFor(io2, 1)
  await releaseHold(io2, one, { ok: true }, NOW)
  await releaseHold(io2, one, { ok: true }, NOW)
  assert.equal(r2.get(GLOBAL_DAY).agentHeldMicros, 0)
})

// ---------- the parts ----------

test('the input is never counted low: everyday English a little over half a token a character, anything else a token a byte; our own prompts at three characters a token', async () => {
  assert.equal(ownTokens('abcdef'), 2)
  assert.equal(ownTokens('é'), 2)
  assert.equal(bytesOf('クロ'), 6)
  const request = { system: 'abc', prompts: [{ content: [{ type: 'text', text: 'zq xj' }, { type: 'image' }] }, { content: 'hey' }], functions: [] }
  assert.equal(mostInputTokens(request, { imageTokens: 1800 }), 20 + 1 + 20 + 5 + 1800 + 20 + 2)
  // figures, marks, capitals, other scripts and letters that no vocabulary joins: a token a byte
  for (const text of ['2026-03-14 18:05', '{"a":1}', 'クロワッサン', 'ZQXJ', 'zqxjzvkq', '\n\n\t', '🥐', 'é']) assert.equal(textTokens(text), bytesOf(text), text)
  // two tokens for three joined letters at worst, one for an everyday word, never more than its bytes
  assert.deepEqual(['ing', ' the', ' croissant', 'the'].map(textTokens), [2, 1, 7, 2])
  assert.equal(textTokens('  the'), 2)
  for (const text of ['then9the', 'the世the', 'theX the', ' the_the']) assert.ok(textTokens(text) >= 4 && textTokens(text) <= bytesOf(text), text)
  const prose = 'The bakery opens at four in the morning, long before the first customers arrive. According to a survey of 1,240 households, 62% of people buy fresh bread at least once a week. The report found that prices rose because wheat became more expensive.'
  assert.ok(textTokens(prose) > prose.length / 4 && textTokens(prose) < prose.length * 0.6, `${textTokens(prose)} of ${prose.length}`)
  assert.deepEqual(pngSize(png), { width: 1080, height: 1350 })
  assert.equal(imageTokensOf({ width: 1080, height: 1350 }), 1944)
  assert.equal(imageTokensOf(pngSize(Buffer.alloc(4))), 1800)
  // a cap's cost, with its input, is inside the money it was worked out from
  for (const leftMicros of [1000, 50_000, 216_945]) for (const inputTokens of [0, 100, 5000]) {
    const cap = capWithin({ leftMicros, price: PLANNER, inputTokens, maxTokens: 6000 })
    if (cap !== null) assert.ok(inputTokens * 8 + cap * 40 <= leftMicros)
  }
  assert.equal(capWithin({ leftMicros: 1000, price: PLANNER, inputTokens: 0, maxTokens: 6000, leastTokens: 200 }), null)
  // a call bounded by its budget says so to req.js; without one the requests are as they always were
  const budget = runBudget({ left: () => 100_000, prices: PRICES, reasoningEffort: 'medium' })
  const fitted = await budget.fit(factsRequest({ brief: BRIEF, sources: [], maxFacts: 40 }), 'plan', { least: 1000 })
  assert.ok(fitted.maxTokens < 4000 && Number.isInteger(fitted.inputMost) && fitted.shapeRetries === 1)
  assert.equal(runBudget(null), null)
  assert.equal(planRequest({ brief: BRIEF, facts: [] }).inputMost, undefined)
})
