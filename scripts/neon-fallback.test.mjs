// Gemini 4 Neon as the presentation backup (owner, 2026-12-03). Measured on TEST: a Gemini 4 model asked at no effort
// spends its whole answer cap thinking and returns no plan; at low effort Neon plans 20 notes in 25-50 s, so the
// 20 s hedge inside a 30 s plan never let it finish. So:
//   (a) a binding's fallbackReasoningEffort: the fallback model alone is asked at that effort;
//   (b) presentation plans hedge at 12 s, and while a fallback races the plan may run to 60 s (30 s alone), and the
//       presenter says a second model is being tried once it is past the server's own 30 s;
//   (c) a provider's model list that says "models/<id>" names the model <id>;
//   (d) Gemini 4 Neon and Hydrogen are priced.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { aiControlWorld, asPerson, bodyOf, registryFor } from './ai-control-kit.mjs'
import { resolveModel } from '../web/app/server/ai-control/resolve.mjs'
import { forFallback, fallbackFits } from '../web/app/server/methods/ai/ai-fallback.mjs'
import { localWorkshopRequest } from '../web/app/server/methods/ai/workshop-provider.mjs'
import { checkConnection, listModels, listedModelId } from '../web/app/server/methods/ai/connection-check.mjs'
import { AI_PRICES, aiPrice } from '../web/app/server/metering/prices.mjs'
import { changesOf, fallbackEffortValue, fallbackText } from '../web/app/imports/ui/pages/admin/ai/bindings-view.mjs'
import {
  PLAN_HEDGE_MS, PLAN_RACING_LIMIT_MS, PLAN_TIME_LIMIT_MS, PLAN_TOO_SLOW, planWithAI,
} from '../web/app/server/methods/presentationRequest.mjs'

const MUSE = 'meta:muse-ember-1.0'
const GEMINI = 'deepinfra:google/gemini-3.5-flash'

async function world() {
  const w = await aiControlWorld()
  await w.catalog.addProvider({ actor: w.actor, input: { preset: 'meta' }, models: ['muse-ember-1.0'] })
  await w.catalog.addProvider({ actor: w.actor, input: { preset: 'deepinfra' }, models: ['google/gemini-3.5-flash'] })
  await w.keyStore.add({ actor: w.actor, provider: 'meta', apiKey: 'sk-test-meta-0000000000000000000001' })
  await w.keyStore.add({ actor: w.actor, provider: 'deepinfra', apiKey: 'test-deepinfra-00000000000000000002' })
  return w
}

test('(a) a binding names its fallback\'s own effort: stored, listed, changes like the rest, and checked', async () => {
  const w = await world()
  const set = (change) => w.bindings.set({ actor: w.actor, changes: [change] })
  assert.deepEqual((await set({ surface: 'presentation', use: 'model', model: MUSE, fallback: GEMINI, fallbackReasoningEffort: 'low' })).changed, ['presentation'])
  const stored = w.snapshot().bindings.presentation
  assert.equal(stored.fallbackReasoningEffort, 'low')
  assert.equal(stored.reasoningEffort, undefined, 'the part\'s own model keeps no effort')
  assert.equal(w.bindings.list().surfaces.find((s) => s.surface === 'presentation').binding.fallbackReasoningEffort, 'low')
  // the same again writes nothing; only the fallback's effort changing is a change
  assert.deepEqual((await set({ surface: 'presentation', use: 'model', model: MUSE, fallback: GEMINI, fallbackReasoningEffort: 'low' })).changed, [])
  assert.deepEqual((await set({ surface: 'presentation', use: 'model', model: MUSE, fallback: GEMINI, fallbackReasoningEffort: 'medium' })).changed, ['presentation'])
  assert.deepEqual((await set({ surface: 'presentation', use: 'model', model: MUSE, fallback: GEMINI })).changed, ['presentation'])
  assert.equal(w.snapshot().bindings.presentation.fallbackReasoningEffort, undefined, 'left out: the fallback model\'s own effort')
  // refused: no fallback, an effort this build does not know, a fallback that takes no effort
  await assert.rejects(set({ surface: 'presentation', use: 'model', model: MUSE, fallbackReasoningEffort: 'low' }), /Only a part with a fallback model takes a fallback reasoning effort/)
  await assert.rejects(set({ surface: 'presentation', use: 'model', model: MUSE, fallback: GEMINI, fallbackReasoningEffort: 'extreme' }), /fallbackReasoningEffort is one of/)
  // the API takes it, and its schema lists it
  const registry = await registryFor(w)
  assert.deepEqual(bodyOf(await registry.run(asPerson(), 'ai.bindings.set', { changes: [{ surface: 'presentation', use: 'model', model: MUSE, fallback: GEMINI, fallbackReasoningEffort: 'low' }] })).changed, ['presentation'])
  assert.deepEqual(registry.get('ai.bindings.set').input.properties.changes.items.properties.fallbackReasoningEffort.enum, ['minimal', 'low', 'medium', 'high', 'xhigh', 'max'])
})

test('(a) the fallback route carries its effort to the wire; the part\'s own route does not', async () => {
  const w = await world()
  await w.bindings.set({ actor: w.actor, changes: [{ surface: 'presentation', use: 'model', model: MUSE, fallback: GEMINI, fallbackReasoningEffort: 'low' }] })
  const resolved = resolveModel(w.snapshot(), { surface: 'presentation' })
  assert.equal(resolved.route.reasoningEffort, undefined)
  assert.equal(resolved.fallbackRoute.reasoningEffort, 'low')
  const part = await w.aiSettings.resolveFor({ userId: 'ana', feature: 'presentation' })
  const second = await w.aiSettings.resolveFor({ userId: 'ana', feature: 'presentation', useFallback: true })
  assert.equal(part.connection.reasoningEffort, undefined)
  assert.equal(second.connection.reasoningEffort, 'low')
  const payload = { prompts: [{ role: 'user', content: 'plan' }], system: 's', functions: [{ name: 'createPresentation', parameters: { type: 'object', properties: {} } }], functionCall: { name: 'createPresentation' }, answerCap: 4000 }
  const first = JSON.parse(localWorkshopRequest(part.connection, payload).body)
  const fallback = JSON.parse(localWorkshopRequest(second.connection, payload).body)
  assert.equal(first.reasoning_effort, undefined)
  assert.equal(first.max_tokens, 4000)
  assert.equal(fallback.reasoning_effort, 'low')
  assert.equal(fallback.max_completion_tokens, 4000, 'the plan\'s cap stays bounded with an effort (reasoning-caps)')
})

test('(b) presentation plans hedge at 12 s; 30 s alone, 60 s while a fallback races', () => {
  assert.equal(PLAN_HEDGE_MS, 12_000)
  assert.equal(PLAN_TIME_LIMIT_MS, 30_000, 'the part\'s own model alone keeps its 30 s')
  assert.equal(PLAN_RACING_LIMIT_MS, 60_000)
  // the request a fallback is asked with: the later deadline and a per-call time to match; none given, the caller's
  const now = 1_000_000
  const asked = { deadline: now + 30_000, timeoutMs: 30_000, fallbackDeadline: now + 60_000 }
  assert.deepEqual(forFallback(asked, now), { ...asked, deadline: now + 60_000, timeoutMs: 60_000 })
  assert.equal(forFallback({ deadline: now + 30_000 }, now).deadline, now + 30_000)
  assert.equal(forFallback({ deadline: now + 30_000, fallbackDeadline: now + 10_000 }, now).deadline, now + 30_000, 'never earlier')
  // a first call that failed at 29 s still leaves the fallback its race
  assert.equal(fallbackFits({ abort: true, failure: 'infra', deadline: true }, forFallback(asked, now + 29_000), now + 29_000), true)
  assert.equal(fallbackFits({ abort: true, failure: 'infra', deadline: true }, { deadline: now + 30_000 }, now + 29_000), false)
})

const layout = () => ({ nodes: ['a', 'b', 'c'].map((id, i) => ({ nodeId: id, description: `note ${id}`, metrics: { rotation: 0, bbox: { x: i * 400, y: 0, width: 200, height: 100 } }, childrenNodes: [] })) })
const answer = { json: { content: [{ type: 'tool_use', id: 't', input: { name: 'N', opening: 'All', closing: 'Done', segments: [{ nodeIds: ['a', 'b', 'c'], narrative: 'Goals', duration: 3000 }] } }] } }
const kept = () => ({ run: async (fn) => fn() })
const later = (ms, value) => new Promise((resolve) => setTimeout(() => resolve(value), ms))

test('(b) planWithAI: a plan past the time limit is kept only while a fallback races, up to the racing limit', async () => {
  // alone: past its limit, too slow (as before)
  const alone = await planWithAI({ ...kept(), layout: layout(), timeLimitMs: 60, racingLimitMs: 300, request: () => later(150, answer) })
  assert.equal(alone.automatic, true)
  assert.equal(alone.reason, PLAN_TOO_SLOW)
  // a fallback racing (onRacing): the same answer at 150 ms is kept; the request was told both deadlines
  let told = null
  const racing = await planWithAI({ ...kept(), layout: layout(), timeLimitMs: 60, racingLimitMs: 300,
    request: (options) => { told = options; setTimeout(options.onRacing, 20); return later(150, answer) } })
  assert.equal(racing.automatic, false)
  assert.ok(told.racingDeadline - told.deadline >= 240 - 5, JSON.stringify(told))
  // racing still has its limit
  const tooSlow = await planWithAI({ ...kept(), layout: layout(), timeLimitMs: 60, racingLimitMs: 120,
    request: (options) => { setTimeout(options.onRacing, 20); return later(400, answer) } })
  assert.equal(tooSlow.reason, PLAN_TOO_SLOW)
  // the server request wires both: the fallback gets the racing deadline, and starting it moves the limit
  const server = readFileSync(new URL('../web/app/server/methods/presentations.js', import.meta.url), 'utf8')
  assert.match(server, /fallbackDeadline: racingDeadline/)
  assert.match(server, /onFallback: onRacing/)
})

test('(b) the presenter waits past the racing limit and says a second model is tried only once past the server\'s 30 s', () => {
  const presenter = readFileSync(new URL('../web/app/imports/ui/components/PresentSlate.jsx', import.meta.url), 'utf8')
  const constant = (name) => Number(presenter.match(new RegExp(`const ${name} = ([\\d_]+)`))[1].replace(/_/g, ''))
  const waits = constant('PLAN_TIMEOUT_MS')
  assert.ok(waits > PLAN_RACING_LIMIT_MS && waits <= PLAN_RACING_LIMIT_MS + 3_000, String(waits))
  const second = constant('PLAN_SECOND_MODEL_AFTER_MS')
  assert.ok(second > PLAN_TIME_LIMIT_MS && second < PLAN_RACING_LIMIT_MS, String(second))
  assert.match(presenter, /const PLANNING_SECOND = 'Still planning, trying a second model…'/)
  assert.match(presenter, /setTimeout\(\(\) => setPlanningSecond\(true\), PLAN_SECOND_MODEL_AFTER_MS\)/)
  assert.match(presenter, /planningSecond \? PLANNING_SECOND : PLANNING/)
})

test('(c) a model list that says "models/<id>" names the model <id>', async () => {
  assert.equal(listedModelId('models/gemini-4-neon'), 'gemini-4-neon')
  assert.equal(listedModelId('google/gemini-3.5-flash'), 'google/gemini-3.5-flash')
  assert.equal(listedModelId(null), null)
  const connection = { type: 'openai-compatible', protocol: 'openai-chat', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-4-neon', apiKey: 'k' }
  const respond = (url) => {
    const body = url.endsWith('/models')
      ? { data: [{ id: 'models/gemini-4-neon', owned_by: 'google' }, { id: 'models/gemini-4-carbon' }] }
      : { choices: [{ message: { role: 'assistant', content: null, tool_calls: [{ id: 't', type: 'function', function: { name: 'check', arguments: '{}' } }] } }] }
    return { status: 200, ok: true, json: async () => body }
  }
  const out = await checkConnection(connection, { fetch: async (url) => respond(url) })
  assert.equal(out.modelListed, true, out.message)
  assert.ok(out.models.includes('gemini-4-neon'))
  assert.doesNotMatch(out.message, /not in the endpoint's model list/)
  const listed = await listModels(connection, { fetch: async (url) => respond(url) })
  assert.deepEqual(listed.models.map((m) => m.id), ['gemini-4-neon', 'gemini-4-carbon'])
})

test('(d) Gemini 4 Neon and Hydrogen are priced; Carbon is not a table row (it would reprice every unknown model)', () => {
  assert.deepEqual([aiPrice('gemini-4-neon').inPerMillion, aiPrice('gemini-4-neon').outPerMillion], [3, 15])
  assert.deepEqual([aiPrice('gemini-4-hydrogen').inPerMillion, aiPrice('gemini-4-hydrogen').outPerMillion], [1.5, 7.5])
  assert.equal(AI_PRICES.find((row) => row.model === 'gemini-4-carbon'), undefined)
  const weight = (row) => row.inPerMillion + row.outPerMillion
  const dearest = AI_PRICES.reduce((a, b) => (weight(b) > weight(a) ? b : a))
  assert.equal(weight(dearest), 18, 'the dearest text row stays $3 / $15')
  assert.equal(aiPrice('a-model-nobody-priced'), dearest)
})

test('(a) Admin › Bindings: the fallback\'s effort is shown, sent with its fallback only, and only when it changed', () => {
  const binding = { use: 'model', model: MUSE, fallback: GEMINI, fallbackReasoningEffort: 'low' }
  assert.equal(fallbackEffortValue(binding), 'low')
  assert.equal(fallbackEffortValue({ use: 'model', model: MUSE, fallbackReasoningEffort: 'low' }), '', 'no fallback, no effort')
  assert.equal(fallbackText(binding, [{ _id: GEMINI, label: 'Gemini 3.5 Flash' }]), 'If it fails, it asks Gemini 3.5 Flash (low effort)')
  const saved = { presentation: MUSE }
  const kept = { presentation: { use: 'model', model: MUSE, fallback: GEMINI } }
  assert.deepEqual(changesOf(saved, { presentation: MUSE }, { presentation: GEMINI }, { presentation: GEMINI }, kept, { presentation: '' }, { presentation: '' }), [], 'nothing changed')
  assert.deepEqual(changesOf(saved, { presentation: MUSE }, { presentation: GEMINI }, { presentation: GEMINI }, kept, { presentation: '' }, { presentation: 'low' }),
    [{ surface: 'presentation', use: 'model', model: MUSE, fallback: GEMINI, fallbackReasoningEffort: 'low' }])
  assert.deepEqual(changesOf(saved, { presentation: MUSE }, { presentation: GEMINI }, { presentation: '' }, kept, { presentation: 'low' }, { presentation: 'low' }),
    [{ surface: 'presentation', use: 'model', model: MUSE }], 'no fallback: its effort is not sent')
})
