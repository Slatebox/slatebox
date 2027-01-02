// G1 on TEST (2026-12-03) failed before scoring: plans died with 503 "This request grew too large" (a free-allowance
// request's share held one or two plan calls, the surface's flat 8,000 µ$ estimate), the Miro brief came back
// plan_unusable after three calls (more than 8 sections, an id with characters ids may not hold, missing titles), and
// the picker was mounted nowhere. These tests hold the fixes, with stubbed providers and the real meter:
//   A. a run is priced whole before its first call (cost.mjs); the meter holds that and lets the run reach it, so a run
//      the person cannot cover is refused up front and one that starts finishes;
//   B. the plan is asked for as structured output with a strict schema, and what code can fix safely is fixed before
//      it is checked, with one repair call at most;
//   C. the conversation's preview offers the plan's three looks (Compare looks) and Use this one places one.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CONFIG_DEFAULTS, SECTION_KINDS } from '../web/app/imports/api/common/infographics/contract.mjs'
import { CONTENT_SCHEMA } from '../web/app/imports/api/common/infographics/schema.mjs'
import { infographicsConfig } from '../web/app/server/infographics/config.mjs'
import { capsFor, costWords, dollars, MARGIN_PERCENT, OVERHEAD_CHARS, runCalls, runEstimate, sourceCharsOf } from '../web/app/server/infographics/cost.mjs'
import { factsRequest, FACT_LIMITS } from '../web/app/server/infographics/facts.mjs'
import { contentProblems, normalizeContent, planRequest, planSchema, SECTION_ID_PATTERN, titleFromTopic } from '../web/app/server/infographics/content.mjs'
import { critiqueRequest } from '../web/app/server/infographics/check.mjs'
import { toolArgs } from '../web/app/server/infographics/answer.mjs'
import { planInfographic, settlePlan } from '../web/app/server/infographics/pipeline.mjs'
import { actionCeilingMicros, actionEstimateMicros, aiPrice } from '../web/app/server/metering/prices.mjs'
import { AGENT_SHARE_MESSAGE, chargeProviderCall, currentAIAction, installMeter, runAIAction } from '../web/app/server/metering/context.mjs'
import { DEFAULT_AGENT_ALLOWANCE } from '../web/app/server/metering/agent-allowance.mjs'
import { DEFAULT_METERING } from '../web/app/server/metering/policy.mjs'
import { localWorkshopRequest } from '../web/app/server/methods/ai/workshop-provider.mjs'
import { connectionRequest } from '../web/app/server/methods/ai/connection-request.mjs'
import { validate } from '../web/app/server/actions/schema.mjs'
import { infographicPicker } from '../web/app/server/exec/conversation.mjs'
import { drawLooks, useLookInput, usedLookWords, withApproved } from '../web/app/imports/ui/components/infographics/picker-model.mjs'
import { meterWorld } from './fixtures/meter-world.mjs'
import { call, fakeCompiler, scriptedModel } from './infographic-fakes.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
// Cloud's binding for both parts on TEST (AI control): DeepInfra's Gemini Flash, priced from the table
const GEMINI = aiPrice('google/gemini-3.5-flash')
const PRICES = { plan: GEMINI, critique: GEMINI }
const SURVEY = 'Remote Work Pulse 2026: 62% work remotely at least three days a week. '.repeat(18)
const G1 = {
  'remote-work-2026': { brief: 'An infographic on remote work in 2026 from this survey.', text: SURVEY },
  'bill-becomes-law': { brief: 'How a bill becomes law in the United States: from introduction in Congress through committee, floor votes, conference, the President signing or vetoing, and a veto override. One clear explainer infographic.' },
  'miro-vs-slatebox': { brief: 'Miro vs Slatebox for running team workshops with sign-ups: compare price, self-hosting, real-time collaboration, agents that build boards, workshop sign-up sheets, presentations from the canvas. End with a call to sign up for a Slatebox workshop.' },
}
const FACTS = [
  { id: 'f1', text: 'Hybrid share', value: 52, unit: '%', display: '52%', source: { kind: 'url', ref: 'https://example.com/survey', title: 'Example survey' }, status: 'sourced' },
  { id: 'f2', text: 'Remote share', value: 27, unit: '%', display: '27%', source: { kind: 'url', ref: 'https://example.com/survey', title: 'Example survey' }, status: 'sourced' },
]
const requestChars = (r) => (r.system || '').length + JSON.stringify(r.prompts).length + JSON.stringify(r.functions || []).length

test.afterEach(() => installMeter(null))

// ---------- A. the cost of a run, before its first call ----------

test('A: every call a run may make is priced, at its cap, and the budgets cover what the request builders really send', () => {
  const config = infographicsConfig({})
  assert.deepEqual([config.factsMaxTokens, config.planMaxTokens, config.critiqueMaxTokens], [4000, 6000, 600], 'the plan\'s cap is 6,000 since G2 (plans ran past 3,000)')
  // the builders send the caps from the configuration (not 8,000 each, as G1 did)
  assert.equal(factsRequest({ brief: '', sources: [], maxFacts: 40, maxTokens: config.factsMaxTokens }).maxTokens, 4000)
  assert.equal(planRequest({ brief: '', facts: [], config }).maxTokens, 6000)
  assert.equal(critiqueRequest({ png: Buffer.alloc(1), sectionIds: ['a'], maxTokens: config.critiqueMaxTokens }).maxTokens, 600)
  // an operator's caps reach them, within bounds
  assert.equal(infographicsConfig({ infographics: { planMaxTokens: 2000 } }).planMaxTokens, 2000)
  assert.equal(infographicsConfig({ infographics: { planMaxTokens: 50 } }).planMaxTokens, 6000)
  // what each request carries besides its data stays inside the budget cost.mjs prices
  const ids = Array.from({ length: 12 }, (_, i) => `section-${i}`)
  // the fact sheet with the most sources it may read (their text is priced apart): its schema has a form for a fact from
  // a source only when there is one, so a request with none is not the largest
  const sources = Array.from({ length: FACT_LIMITS.sources }, (_, i) => ({ id: `s${i + 1}`, kind: 'document', title: 'A page of ordinary length for a title', text: '' }))
  const factsChars = requestChars(factsRequest({ brief: '', sources, maxFacts: 40 }))
  assert.ok(factsChars <= OVERHEAD_CHARS.facts, `the fact sheet carries ${factsChars}, priced at ${OVERHEAD_CHARS.facts}`)
  // (whether it lacks what only the person knows is asked in it too, in few words: own-facts.mjs)
  assert.match(JSON.stringify(factsRequest({ brief: '', sources, maxFacts: 40 }).functions), /"ownFacts"/)
  assert.ok(requestChars(planRequest({ brief: '', facts: [], config })) <= OVERHEAD_CHARS.plan)
  assert.ok(requestChars(critiqueRequest({ png: Buffer.alloc(0), sectionIds: ids })) <= OVERHEAD_CHARS.critique)
  // the calls: the fact sheet and one retry, the content and one repair, a look at each of three variants
  const calls = runCalls({ sourceChars: 500, config })
  assert.deepEqual(calls.map((c) => c.step), ['facts', 'facts retry', 'plan', 'plan repair', 'look 1', 'look 2', 'look 3'])
  assert.deepEqual(calls.map((c) => c.outputTokens), [4000, 4000, 6000, 6000, 600, 600, 600])
  assert.equal(runCalls({ config: { ...config, critiqueRounds: 0 } }).length, 4, 'no looks when the check does not look')
})

test('A: the measured run (G1 briefs at Cloud\'s model): about $0.04, at most about $0.30 held (G2: the plan\'s 6,000 cap; no unanswered call on top, it is absorbed); the ceiling covers the most a run reads', () => {
  const runs = Object.values(G1).map((input) => runEstimate({ sourceChars: sourceCharsOf(input), prices: PRICES }))
  for (const run of runs) {
    assert.ok(run.typicalMicros >= 35_000 && run.typicalMicros <= 50_000, `typical ${run.typicalMicros}`)
    // $0.35-$0.38 before failed attempts were absorbed; the hold no longer adds one dearest call (about $0.075)
    assert.ok(run.mostMicros >= 270_000 && run.mostMicros <= 310_000, `most ${run.mostMicros}`)
    assert.ok(run.perCallMicros < run.mostMicros / 3)
  }
  // the surface's estimate is the typical run, measured; the ceiling covers the most a run may cost when it reads
  // everything it may (facts.mjs's caps) at the default caps
  const typical = Math.max(...runs.map((r) => r.typicalMicros))
  assert.ok(Math.abs(actionEstimateMicros('infographic') - typical) <= 5_000, `estimate ${actionEstimateMicros('infographic')} vs measured ${typical}`)
  const fullest = runEstimate({ sourceChars: Number.MAX_SAFE_INTEGER, prices: PRICES })
  assert.ok(fullest.mostMicros <= actionCeilingMicros('infographic'), `${fullest.mostMicros} > ceiling`)
  // G1 before: 8,000 tokens a call at the old caps came to about $0.26 a run; the new caps bound the worst at $0.42
  const before = 3 * (2000 * GEMINI.inPerMillion + 8000 * GEMINI.outPerMillion) + 3 * (2600 * GEMINI.inPerMillion + 300 * GEMINI.outPerMillion)
  assert.ok(before > 5 * typical, `before ${Math.round(before)} vs after ${typical}`)
  // the most is every call at its cap, with headroom
  const calls = runCalls({ sourceChars: 0 })
  const worst = calls.reduce((n, c) => n + Math.ceil(c.inputTokens * GEMINI.inPerMillion + c.outputTokens * GEMINI.outPerMillion), 0)
  const priced = runEstimate({ sourceChars: 0, prices: PRICES })
  // and nothing on top for an unanswered attempt: it is absorbed, never held or charged (req.js absorbFailedAttempt)
  assert.equal(priced.mostMicros, Math.ceil(worst * (100 + MARGIN_PERCENT) / 100))
})

test('A: the run is priced at the models bound in AI control; a reasoning model is held to the feature\'s cap too; sources are counted before anything is read', () => {
  const sonnet = aiPrice('claude-sonnet-4-6')
  assert.ok(runEstimate({ sourceChars: 0, prices: { plan: sonnet, critique: GEMINI } }).mostMicros > runEstimate({ sourceChars: 0, prices: PRICES }).mostMicros)
  assert.throws(() => runEstimate({ sourceChars: 0, prices: {} }), /prices\.plan/)
  assert.deepEqual(capsFor(CONFIG_DEFAULTS, {}), { facts: 4000, plan: 6000, critique: 600 })
  assert.deepEqual(capsFor(CONFIG_DEFAULTS, { plan: { maxTokens: 2000 }, critique: { maxTokens: 400 } }), { facts: 2000, plan: 2000, critique: 400 })
  // reasoning-caps (2026-12-03): the cap bounds thinking and answer together, so an effort keeps the feature's cap and the hold prices it
  assert.deepEqual(capsFor(CONFIG_DEFAULTS, { plan: { reasoningEffort: 'low' } }), { facts: 4000, plan: 6000, critique: 600 })
  assert.equal(sourceCharsOf({ brief: 'abc' }), 3)
  assert.equal(sourceCharsOf({ brief: 'abc', urls: ['https://a', 'https://b'] }), 3 + 2 * FACT_LIMITS.sourceChars)
  assert.equal(sourceCharsOf({ text: 'x'.repeat(90_000), urls: ['a', 'b', 'c'] }, 99_999), FACT_LIMITS.totalChars)
  assert.equal(dollars(43_120), '$0.05')
  assert.equal(dollars(9_000), 'under $0.01')
  assert.match(costWords({ typicalMicros: 43_000, mostMicros: 231_000 }), /^Making an infographic takes about \$0\.05 of agent use\. Slatebox Pro covers it, or add your own AI key in AI settings\.$/)
  assert.match(costWords({ typicalMicros: 43_000, startMicros: 61_000, mostMicros: 231_000 }), /^Making an infographic takes about \$0\.05 of agent use, and starts when \$0\.07 is left\. /)
  // the next step follows the pay action the meter worked out: Pro only where Pro is offered, never to someone who has it
  const est = { typicalMicros: 43_000, mostMicros: 231_000 }
  assert.match(costWords(est, { action: 'pro' }), / Slatebox Pro covers it, or add your own AI key in AI settings\.$/)
  assert.match(costWords(est, { action: 'topup', wallet: 'me', also: 'pro' }), / Slatebox Pro covers it, or add your own AI key in AI settings\.$/)
  assert.match(costWords(est, { action: 'topup', wallet: 'me' }), / A top-up covers it, or add your own AI key in AI settings\.$/)
  assert.match(costWords(est, { action: 'own-key' }), / Add your own AI key in AI settings to make one\.$/)
  for (const action of ['manage', 'sign-in', 'verify', 'card', 'help', 'none']) {
    assert.match(costWords(est, { action }), /takes about \$0\.05 of agent use\.$/, action)
    assert.doesNotMatch(costWords(est, { action }), /Slatebox Pro/, action)
  }
})

// the real meter (meter-core.mjs) on Cloud, an unconfirmed member on the free agent allowance
const cloud = () => ({ ...structuredClone(DEFAULT_METERING), free: { ...DEFAULT_METERING.free, proRequiredFrom: 'now' }, ownKeys: true })
const unconfirmed = { included: false, pro: false, proPastDue: false, emailVerified: false }
let refs = 0
const charge = (costMicros) => chargeProviderCall({ ref: `g1-${refs++}`, provider: 'p', model: 'm', usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 }, costMicros })

test('A: G1 reproduced: with the flat estimate the free share stopped a run after its first plan call, money spent', async () => {
  await meterWorld({ person: unconfirmed, settings: cloud(), address: '203.0.113.9' })
  const stops = await runAIAction({ feature: 'infographic', estimateMicros: 8000 }, async (action) => {
    assert.equal(action.route, 'allowance')
    const out = []
    for (const cost of [72_000, 72_000]) out.push(await charge(cost))
    return out
  })
  assert.deepEqual(stops.map((s) => s.stop), [true, true])
  assert.equal(stops[0].abortMessage, AGENT_SHARE_MESSAGE)
})

test('A: priced whole, a run on the free allowance holds its most and finishes every call at its cap, never stopped half-done', async () => {
  const w = await meterWorld({ person: unconfirmed, settings: cloud(), address: '203.0.113.9' })
  const estimate = runEstimate({ sourceChars: sourceCharsOf(G1['miro-vs-slatebox']), prices: PRICES })
  const calls = runCalls({ sourceChars: sourceCharsOf(G1['miro-vs-slatebox']) })
  const stops = await runAIAction({ feature: 'infographic', estimateMicros: estimate.mostMicros, ceilingMicros: estimate.mostMicros, perCallMicros: estimate.perCallMicros }, async (action) => {
    assert.equal(action.route, 'allowance')
    assert.ok(action.ceilingMicros >= estimate.mostMicros, 'the ceiling covers the whole run')
    assert.equal(action.perCallMicros, estimate.perCallMicros)
    const out = []
    for (const c of calls) out.push((await charge(Math.ceil(c.inputTokens * GEMINI.inPerMillion + c.outputTokens * GEMINI.outPerMillion))).stop)
    // an attempt that got no answer is absorbed at one call's estimate: it never stops the run or spends its hold
    const spent = action.spentMicros
    out.push((await chargeProviderCall({ ref: `g1-${refs++}`, provider: 'p', model: 'm', usage: null, absorbed: true })).stop)
    assert.equal(action.spentMicros, spent)
    return out
  })
  assert.deepEqual(stops, Array(calls.length + 1).fill(false))
  // the hold is let go once it ends: the person's day keeps only what was spent
  const day = [...w.stores.counters.entries()].find(([k]) => k.startsWith('user:u1:'))?.[1] || {}
  assert.equal(day.agentHeldMicros || 0, 0)
  assert.ok(day.agentMicros > 0 && day.agentMicros <= estimate.mostMicros, JSON.stringify({ day, most: estimate.mostMicros }))
})

test('A: a run the allowance cannot cover is refused before any call, and the words come from the meter (the service adds the cost)', async () => {
  await meterWorld({ person: unconfirmed, settings: { ...cloud(), agentAllowance: { ...DEFAULT_AGENT_ALLOWANCE, personMicrosPerDay: 150_000 } }, address: '203.0.113.9' })
  const estimate = runEstimate({ sourceChars: 300, prices: PRICES })
  let ran = false
  await assert.rejects(runAIAction({ feature: 'infographic', estimateMicros: estimate.mostMicros, ceilingMicros: estimate.mostMicros }, async () => { ran = true }), (e) => typeof e.error === 'string' && typeof e.reason === 'string')
  assert.equal(ran, false, 'nothing was sent')
  // meteor.js: the refusal keeps the meter's code and words and adds what it costs and how to get it (G2: only a refusal
  // that carries the meter's pay sheet, never another error)
  const meteor = read('web/app/server/infographics/meteor.js')
  assert.match(meteor, /\[error\.reason \|\| 'The agent could not do this just now\.', error\.details\?\.pay \? costWords\(estimate, error\.details\.pay\) : ''\]/)
  assert.match(meteor, /throw meterRefusal\(error, estimate\)/)
})

test('A: inside a conversation turn, a priced run the turn cannot cover is a request of its own; one that fits joins the turn', async () => {
  await meterWorld({ person: unconfirmed, settings: cloud(), address: '203.0.113.9' })
  const estimate = runEstimate({ sourceChars: 300, prices: PRICES })
  const seen = await runAIAction({ feature: 'workshop' }, async (outer) => {
    const inner = await runAIAction({ feature: 'infographic', estimateMicros: estimate.mostMicros, ceilingMicros: estimate.mostMicros }, async (action) => {
      const stops = []
      for (const c of runCalls({ sourceChars: 300 })) stops.push((await charge(Math.ceil(c.inputTokens * GEMINI.inPerMillion + c.outputTokens * GEMINI.outPerMillion))).stop)
      return { same: action === outer, stops }
    })
    const small = await runAIAction({ feature: 'infographic', ceilingMicros: 1000 }, async (action) => action === outer)
    return { inner, small, outerAfter: currentAIAction() === outer }
  })
  assert.equal(seen.inner.same, false, 'its own action, with its own hold')
  assert.deepEqual([...new Set(seen.inner.stops)], [false])
  assert.equal(seen.small, true)
  assert.equal(seen.outerAfter, true)
})

test('A: the plan action prices the run from its sources before it is metered, and hands the price to the meter', async () => {
  const plan = read('web/app/server/actions/infographics/plan.mjs')
  assert.match(plan, /const estimate = service\.runEstimate \? await service\.runEstimate\(principal, \{ sourceChars: sourceCharsOf\(sources, notesChars\), brief: sources\.brief \?\? '', config: configOf\(service\) \}\) : null/)
  assert.match(plan, /\), estimate, planKey\)\)/)
  const meteor = read('web/app/server/infographics/meteor.js')
  assert.match(meteor, /fitsHold: true, estimateMicros: estimate\.startMicros, ceilingMicros: estimate\.ceilingMicros, freeHoldMicros: estimate\.holdMicros, perCallMicros: estimate\.perCallMicros, mostMicros: estimate\.mostMicros \}/)
  assert.doesNotMatch(read('web/app/server/infographics/cost.mjs'), /gemini|deepinfra|claude|gpt/i, 'no model named: the prices come from AI control')
})

// ---------- B. strict plans ----------

const MIRO = {
  // G1's Miro answer: a looping plan (ids growing, titles and heroes without their words, more than 8 sections)
  keyMessage: 'Slatebox runs workshops for free.',
  sections: [
    { id: 'title_section', kind: 'title', data: {} },
    { id: 'intro_title_section', kind: 'title', data: {} },
    { id: 'intro_spacer_section_hero_part', kind: 'hero', data: {} },
    { id: 'sub title section: hero part 2!', kind: 'title', data: {} },
    { id: 'price', kind: 'comparison', heading: 'Price', data: { columns: [{ label: 'Miro' }, { label: 'Slatebox', highlight: true }], rows: [{ label: 'Free plan', cells: [{ mark: 'partial' }, { mark: 'yes' }] }] } },
    { id: 'hosting', kind: 'comparison', heading: 'Self-hosting', data: { columns: [{ label: 'Miro' }, { label: 'Slatebox' }], rows: [{ label: 'Self-host', cells: [{ mark: 'no' }, { mark: 'yes' }] }] } },
    { id: 'how', kind: 'process', heading: 'Run a workshop', data: { steps: [{ label: 'Sign up' }, { label: 'Invite' }, { label: 'Run it' }] } },
    { id: 'share', kind: 'stat', heading: 'Hybrid', data: { items: [{ label: 'Hybrid', value: { fact: 'f1' } }] } },
    { id: 'remote', kind: 'ring', heading: 'Remote', data: { items: [{ label: 'Remote', value: { fact: 'f2' } }] } },
    { id: 'agents', kind: 'process', heading: 'Agents build boards', data: { steps: [{ label: 'Ask' }, { label: 'Keep' }] } },
    { id: 'present', kind: 'process', heading: 'Present', data: { steps: [{ label: 'Draw' }, { label: 'Present' }] } },
    { id: 'extra', kind: 'callout', emphasis: 'minor', data: { text: 'Free and open source' } },
    { id: 'aside', kind: 'callout', data: { text: 'Sign up for a workshop', target: 'sub title section: hero part 2!' } },
    { id: 'spacer_hero_real_2_true_hero', kind: 'hero', data: {} },
    { id: 'foot', kind: 'footer', data: { sources: true } },
  ],
}

test('B: the plan is asked for with a strict schema: named data keys, id pattern, lengths; no array counts on the wire (G2: Gemini refuses them)', () => {
  const request = planRequest({ brief: 'Miro vs Slatebox', facts: FACTS, config: infographicsConfig({}) })
  assert.equal(request.responseFormat.type, 'json_schema')
  assert.equal(request.responseFormat.json_schema.name, 'plan_infographic')
  const schema = request.responseFormat.json_schema.schema
  assert.deepEqual(schema, request.functions[0].parameters, 'the tool call (where structured output is not taken) has the same schema')
  assert.equal(schema.additionalProperties, false)
  const section = schema.properties.sections
  assert.doesNotMatch(JSON.stringify(schema), /"(minItems|maxItems)"/, 'no array counts: the prompt asks for them and the checks hold them')
  assert.equal(schema.$defs.id.pattern, SECTION_ID_PATTERN)
  // one form per section kind (2026-12-21, infographic-wire-schema.test.mjs): each names every key its data may hold
  assert.equal(section.items.anyOf.length, SECTION_KINDS.length)
  for (const form of section.items.anyOf) {
    // what the forms share is said once, in $defs
    assert.equal(form.properties.id.$ref, '#/$defs/id')
    assert.equal(form.properties.data.additionalProperties, false, 'data names every key it may hold')
  }
  assert.equal(schema.properties.title.maxLength, 90)
  assert.doesNotMatch(JSON.stringify(schema), /"oneOf"/, 'no oneOf: Meta refuses it')
  assert.doesNotMatch(JSON.stringify(request.flatSchema), /"(oneOf|anyOf|minItems|maxItems)"/, 'a route that takes no choice of forms has a schema without one')
  // the counts are still held in code: more than 8 sections besides the title and the footer is a problem
  const many = { title: 'T', keyMessage: 'K', sections: Array.from({ length: CONFIG_DEFAULTS.maxSections + 3 }, (_, i) => ({ id: `s${i}`, kind: 'callout', data: { text: 'x' } })) }
  assert.ok(contentProblems(many).some((p) => /at most 8 sections/.test(p)))
  assert.equal(normalizeContent(many).content.sections.length, CONFIG_DEFAULTS.maxSections + 2)
  // every id the pattern allows is one schema.mjs takes
  assert.ok(new RegExp(SECTION_ID_PATTERN).test('sub-title_2') && !new RegExp(SECTION_ID_PATTERN).test('Sub title'))
})

test('B: on the wire (an OpenAI-style connection): response_format json_schema, no tools, the plan\'s cap; a reasoning model is sent the plan\'s cap too', () => {
  const request = planRequest({ brief: 'Miro vs Slatebox', facts: FACTS, config: infographicsConfig({}) })
  const connection = connectionRequest({ type: 'deepinfra', baseUrl: 'https://api.deepinfra.com/v1/openai', model: 'google/gemini-3.5-flash', apiKey: 'k' })
  assert.equal(request.capAnswer, true, 'the plan\'s cap holds on a connection too')
  // as req.js builds the payload for a chosen connection
  const payload = { prompts: request.prompts, system: request.system, functions: request.functions, functionCall: request.function_call, answerCap: request.maxTokens, responseFormat: request.responseFormat }
  const body = JSON.parse(localWorkshopRequest(connection, payload).body)
  assert.equal(body.response_format.type, 'json_schema')
  assert.equal(body.tools, undefined)
  assert.equal(body.tool_choice, undefined)
  assert.equal(body.max_tokens, 6000, 'the feature\'s cap, within the connection\'s 16384 (G1: it never reached the wire)')
  const tools = JSON.parse(localWorkshopRequest(connection, { ...payload, responseFormat: undefined }).body)
  assert.equal(tools.tools[0].function.name, 'plan_infographic')
  assert.equal(tools.max_tokens, 6000)
  const thinking = JSON.parse(localWorkshopRequest({ ...connection, reasoningEffort: 'low' }, payload).body)
  assert.equal(thinking.max_completion_tokens, 6000, 'reasoning-caps: the feature\'s cap with an effort too (it was the connection\'s 16384)')
  assert.equal(thinking.max_tokens, undefined)
  // the answer arrives as the JSON itself: read as the plan
  const plan = toolArgs({ message: { content: JSON.stringify({ title: 'T', keyMessage: 'K', sections: [] }) } }, 'sections')
  assert.equal(plan.title, 'T')
  // req.js puts it on the wire only for a chosen OpenAI-style connection, and falls back to the tool call once
  const req = read('web/app/server/methods/ai/req.js')
  assert.match(req, /let structured = Boolean\(viaConnection && !anthropicConnection && !operatorWorkshop && answersAsJson\(chosenConnection, aiOpts\)\)/)
  assert.match(req, /\.\.\.answerShape\(aiOpts, structured\)/)
  assert.match(req, /structured = false\n\s+return invoke\(\)/)
  assert.match(req, /\.\.\.\(aiOpts\.capAnswer && Number\.isFinite\(maxTokensHere\) && \{ answerCap: maxTokensHere \}\)/)
  assert.match(req, /let maxTokensHere = aiOpts\.maxTokens\n/, 'the request\'s own cap, unless the money left allows less')
  // a request that does not ask keeps the connection's cap, as before
  assert.equal(JSON.parse(localWorkshopRequest(connection, { ...payload, answerCap: undefined }).body).max_tokens, 16384)
  for (const r of [factsRequest({ brief: '', sources: [], maxFacts: 4 }), critiqueRequest({ png: Buffer.alloc(1), sectionIds: ['a'] })]) assert.equal(r.capAnswer, true)
})

test('B: G1\'s Miro plan is fixed in code: ids made legal, one title and one hero with their words, a title from the topic, at most 8 sections', () => {
  const { content, fixed } = normalizeContent(MIRO, { topic: 'Miro vs Slatebox for running team workshops with sign-ups: compare price.', maxSections: 8 })
  assert.equal(content.title, 'Miro vs Slatebox for running team workshops with sign-ups')
  assert.ok(content.sections.length <= 10)
  assert.deepEqual(content.sections.filter((s) => s.kind === 'title').length, 1)
  assert.deepEqual(content.sections.filter((s) => s.kind === 'hero').length, 1)
  assert.equal(content.sections.find((s) => s.kind === 'title').data.title, content.title)
  assert.ok(content.sections.find((s) => s.kind === 'hero').data.concept)
  assert.equal(content.sections.at(-1).kind, 'footer', 'the footer stays')
  assert.ok(!content.sections.some((s) => s.id === 'extra'), 'a minor section goes first')
  for (const s of content.sections) assert.match(s.id, /^[A-Za-z0-9_-]{1,64}$/)
  assert.ok(fixed.some((f) => /title from the topic/.test(f)))
  assert.ok(fixed.some((f) => /left out .* to keep 8 sections/.test(f)))
  // and it passes the checks without asking the agent again
  const settled = settlePlan(MIRO, FACTS, { topic: 'Miro vs Slatebox', maxSections: 8 })
  assert.deepEqual(settled.problems, [])
  assert.equal(validate(CONTENT_SCHEMA, settled.content), null)
  // a renamed section's callout target follows it
  const renamed = normalizeContent({ title: 'T', sections: [{ id: 'a b', kind: 'stat', data: {} }, { id: 'c', kind: 'callout', data: { text: 'x', target: 'a b' } }] })
  assert.equal(renamed.content.sections[0].id, 'a-b')
  assert.equal(renamed.content.sections[1].data.target, 'a-b')
  // ids made unique
  assert.deepEqual(normalizeContent({ title: 'T', sections: [{ id: 'x', kind: 'stat', data: {} }, { id: 'x', kind: 'bar', data: {} }] }).content.sections.map((s) => s.id), ['x', 'x-2'])
  // a callout aimed at a repeated id keeps pointing at the first section that has it
  const twice = normalizeContent({ title: 'T', sections: [{ id: 'x', kind: 'stat', data: {} }, { id: 'x', kind: 'bar', data: {} }, { id: 'c', kind: 'callout', data: { text: 'y', target: 'x' } }] })
  assert.equal(twice.content.sections[2].data.target, 'x')
  // words are never rewritten: a title the agent gave stays as it is
  assert.equal(normalizeContent({ title: '  Kept  ', sections: [] }).content.title, 'Kept')
  assert.equal(titleFromTopic('A'.repeat(50) + ' ' + 'B'.repeat(60)).length <= 90, true)
})

test('B: a plan that draws nothing (G1\'s loop: only title and hero sections) is never passed by the fixes: it goes back to the agent', () => {
  const loop = { sections: [
    { id: 'title_section', kind: 'title', data: {} }, { id: 'intro title', kind: 'title', data: {} }, { id: 'hero_a', kind: 'hero', data: {} },
    { id: 'hero_b', kind: 'hero', data: {} }, { id: 'footer', kind: 'footer', data: { sources: true } },
  ] }
  const settled = settlePlan(loop, FACTS, { topic: 'Miro vs Slatebox', maxSections: 8 })
  assert.ok(settled.problems.some((p) => /no section that shows the facts/.test(p)), JSON.stringify(settled.problems))
  // a plan with a data section is not held to it
  assert.ok(!settlePlan(MIRO, FACTS, { topic: 'Miro vs Slatebox', maxSections: 8 }).problems.some((p) => /no section that shows/.test(p)))
})

test('B: a plan code can fix needs no second call; one it cannot gets one repair call at most, then a page of its facts, or plan_unusable where there are none', async () => {
  const sheet = call('record_facts', { facts: [{ id: 'f1', text: 'Hybrid share', value: 52, unit: '%', display: '52%', source: 's1', quote: '52% hybrid' }] })
  const fixable = scriptedModel([sheet, call('plan_infographic', { ...MIRO, sections: MIRO.sections.filter((s) => !['share', 'remote'].includes(s.id)) }), ...Array(3).fill(call('critique_infographic', { fixes: [] }))])
  const deps = { ...fakeCompiler(), plans: null }
  const out = await planInfographic({ principal: { userId: 'ana' }, deps: { ...deps, ask: fixable.ask }, config: infographicsConfig({}) }, { brief: 'Miro vs Slatebox. 52% hybrid.' })
  assert.equal(fixable.asked.filter((a) => a.which === 'plan').length, 2, 'the fact sheet and the plan: no repair call')
  assert.equal(out.content.title, 'Miro vs Slatebox')
  assert.ok(out.content.sections.length <= 10)
  // a plan whose only number is from a fact the sheet does not hold has nothing left to show: one repair, then refused
  const broken = { title: 'T', keyMessage: 'K', sections: [{ id: 'hero', kind: 'hero', data: { concept: 'x' } }, { id: 's', kind: 'stat', data: { items: [{ label: 'X', value: { fact: 'f9' } }] } }] }
  const bare = call('record_facts', { facts: [] }), unfixable = scriptedModel([bare, call('plan_infographic', broken), call('plan_infographic', broken)])
  await assert.rejects(planInfographic({ principal: { userId: 'ana' }, deps: { ...deps, ask: unfixable.ask }, config: infographicsConfig({}) }, { brief: 'Miro vs Slatebox. 52% hybrid.' }),
    (e) => e.status === 422 && e.code === 'plan_unusable' && !/f9/.test(JSON.stringify([e.message, e.details])), 'what the agent wrote is not in the refusal')
  assert.equal(unfixable.asked.filter((a) => a.which === 'plan').length, 3, 'the fact sheet, the plan and one repair')
  assert.match(JSON.stringify(unfixable.asked[2].request.prompts.at(-1)), /no section that shows the facts/, 'the repair names what is wrong')
  assert.ok(settlePlan(broken, FACTS, { maxSections: 8 }).problems.length > 0)
  // where the sheet has facts the page is made of them, after the same one repair
  const facts = scriptedModel([sheet, call('plan_infographic', broken), call('plan_infographic', broken), ...Array(3).fill(call('critique_infographic', { fixes: [] }))])
  const drawn = await planInfographic({ principal: { userId: 'ana' }, deps: { ...deps, ask: facts.ask }, config: infographicsConfig({}) }, { brief: 'Miro vs Slatebox. 52% hybrid.' })
  assert.equal(facts.asked.filter((a) => a.which === 'plan').length, 3)
  assert.deepEqual(drawn.content.sections.find((s) => s.kind === 'stat').data.items.map(({ label, value }) => [label, value.fact]), [['Hybrid share', 'f1']])
})

// ---------- C. Compare looks ----------

const LOOKS = [{ variantId: 'v1', styleId: 'editorial', layout: 'stack', fixes: [{ sectionId: 'hero', action: 'growHero' }] }, { variantId: 'v2', styleId: 'bold-navy', layout: 'bands', fixes: [] }, { variantId: 'v3', styleId: 'friendly', layout: 'grid', fixes: [] }]
const CONTENT = { v: 1, title: 'Remote work', keyMessage: 'K', facts: [...FACTS, { id: 'f3', text: 'Days', display: '3 days', source: { kind: 'none' }, status: 'unsourced' }], sections: [] }
const createWrite = (looks = LOOKS, shareId = 'board') => ({
  method: 'infographics.create', input: { shareId, brief: 'Remote work' },
  body: { planId: 'plan1', looks, variant: { variantId: 'v1', styleId: 'editorial', layout: 'stack', frame: 'portrait' }, operations: [{ kind: 'add_nodes', ids: ['n1'] }, { kind: 'update_slate', changes: { infographic: { v: 1, content: CONTENT, frame: { preset: 'portrait' } } } }] },
})

test('C: the conversation preview offers the plan\'s looks (content and looks, never every look\'s operations)', () => {
  const picker = infographicPicker([createWrite()], 'board')
  assert.deepEqual(Object.keys(picker).sort(), ['content', 'frame', 'looks', 'picked', 'planId', 'shareId'])
  assert.equal(picker.planId, 'plan1')
  assert.equal(picker.frame, 'portrait')
  assert.equal(picker.content, CONTENT)
  assert.equal(picker.looks.length, 3)
  assert.equal(infographicPicker([createWrite()], 'other'), null, 'another slate\'s')
  assert.equal(infographicPicker([createWrite(LOOKS.slice(0, 1))], 'board'), null, 'one look: nothing to compare')
  assert.equal(infographicPicker([{ method: 'slates.applyOperations', input: { shareId: 'board' }, body: {} }], 'board'), null)
  const conversation = read('web/app/server/exec/conversation.mjs')
  assert.match(conversation, /\.\.\.\(picker && \{ picker \}\)/)
})

test('C: Compare looks draws each look from the plan\'s content; Use this one places the one picked as a suggestion', () => {
  const picker = infographicPicker([createWrite()], 'board')
  const seen = []
  const compile = (content, options) => { seen.push(options); if (options.styleId === 'friendly') throw new Error('no room'); return { operations: [{ kind: 'add_nodes', style: options.styleId }] } }
  const drawn = drawLooks(compile, picker)
  assert.deepEqual(drawn.map((v) => [v.variantId, v.operations.length, v.problems.length]), [['v1', 1, 0], ['v2', 1, 0], ['v3', 0, 1]], 'a look that cannot be drawn never stops the others')
  assert.deepEqual(seen[0], { styleId: 'editorial', layout: 'stack', frame: 'portrait', origin: { x: 0, y: 0 }, seed: 1, fixes: [{ sectionId: 'hero', action: 'growHero' }] })
  seen.length = 0
  drawLooks(compile, picker, 'wide')
  assert.deepEqual(seen.map((o) => [o.frame, o.fixes.length]), [['wide', 0], ['wide', 0], ['wide', 0]], 'fixes were found on the plan\'s page only')
  assert.deepEqual(useLookInput(picker, 1, { frame: 'wide', approve: ['f3', 'f3'] }), { planId: 'plan1', variant: 'v2', shareId: 'board', frame: 'wide', approve: ['f3'], mode: 'propose' })
  assert.deepEqual(useLookInput(picker, 0), { planId: 'plan1', variant: 'v1', shareId: 'board', mode: 'propose' })
  assert.equal(useLookInput(picker, 5), null)
  assert.equal(withApproved(CONTENT, ['f3']).facts[2].approved, true)
  assert.equal(withApproved(CONTENT, ['f1']).facts[0].approved, undefined, 'only an unsourced number takes a yes')
  assert.equal(usedLookWords(1), 'Placed look B on the slate as a suggestion. Keep or discard it here or on the slate.')
})

test('C: the picker is mounted: the conversation\'s preview shows Compare looks only where infographics are on; each look says Use this one', () => {
  const page = read('web/app/imports/ui/components/NativeCanvasConversation.jsx')
  assert.match(page, /const InfographicLooks=lazy\(\(\)=>import\('\.\/infographics\/InfographicLooks\.jsx'\)\)/)
  assert.match(page, /\{draft\.picker && infographicsHere\(\) && !stale && <Suspense/)
  const looks = read('web/app/imports/ui/components/infographics/InfographicLooks.jsx')
  assert.match(looks, /<VariantPicker/)
  assert.match(looks, /Meteor\.callAsync\('infographics\.create', input\)/)
  assert.match(looks, />Compare looks</)
  const picker = read('web/app/imports/ui/components/infographics/VariantPicker.jsx')
  assert.match(picker, /Use this one/)
  assert.match(picker, /\{shown\.length > 0 && onMoreLike && \(/, 'no "More like" row without somewhere to send it')
})
