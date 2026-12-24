// A part's own fallback model (AI control, owner/coordinator 2026-12-03): a binding on a model may name a second model,
// asked once when its own fails (an error, or an answer the feature cannot use), after its own deadline only when the
// caller has time left, and started beside a slow presentation plan (hedged, first usable answer wins).
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { aiControlWorld, asPerson, bodyOf, registryFor } from './ai-control-kit.mjs'
import { resolveModel } from '../web/app/server/ai-control/resolve.mjs'
import { FALLBACK_MIN_MS, fallbackFits, ownFallback } from '../web/app/server/methods/ai/ai-fallback.mjs'
import { changesOf, fallbackGroups, fallbackText, fallbackValue } from '../web/app/imports/ui/pages/admin/ai/bindings-view.mjs'
import { PLAN_HEDGE_MS, PLAN_TIME_LIMIT_MS } from '../web/app/server/methods/presentationRequest.mjs'

const MUSE = 'meta:muse-ember-1.0'
const GEMINI = 'deepinfra:google/gemini-3.5-flash'
const QWEN = 'deepinfra:Qwen/Qwen3-235B-A22B-Instruct-2507'

async function world() {
  const w = await aiControlWorld()
  await w.catalog.addProvider({ actor: w.actor, input: { preset: 'meta' }, models: ['muse-ember-1.0', 'muse-spark-1.3'] })
  await w.catalog.addProvider({ actor: w.actor, input: { preset: 'deepinfra' }, models: ['google/gemini-3.5-flash', 'Qwen/Qwen3-235B-A22B-Instruct-2507'] })
  await w.keyStore.add({ actor: w.actor, provider: 'meta', apiKey: 'sk-test-meta-0000000000000000000001' })
  await w.keyStore.add({ actor: w.actor, provider: 'deepinfra', apiKey: 'test-deepinfra-00000000000000000002' })
  return w
}

test('a part on a model names a fallback model; it is listed, stored and changes like the rest', async () => {
  const w = await world()
  const out = await w.bindings.set({ actor: w.actor, changes: [{ surface: 'presentation', use: 'model', model: MUSE, fallback: GEMINI }] })
  assert.deepEqual(out.changed, ['presentation'])
  assert.equal(w.snapshot().bindings.presentation.fallback, GEMINI)
  const row = w.bindings.list().surfaces.find((s) => s.surface === 'presentation')
  assert.equal(row.binding.fallback, GEMINI)
  // the same choice again writes nothing; only the fallback changing is a change
  assert.deepEqual((await w.bindings.set({ actor: w.actor, changes: [{ surface: 'presentation', use: 'model', model: MUSE, fallback: GEMINI }] })).changed, [])
  assert.deepEqual((await w.bindings.set({ actor: w.actor, changes: [{ surface: 'presentation', use: 'model', model: MUSE }] })).changed, ['presentation'])
  assert.equal(w.snapshot().bindings.presentation.fallback, undefined, 'left out: no fallback')
  // a model used only as a fallback is in use (it cannot be removed under the part)
  await w.bindings.set({ actor: w.actor, changes: [{ surface: 'presentation', use: 'model', model: MUSE, fallback: GEMINI }] })
  assert.deepEqual(w.bindings.usersOf({ model: GEMINI }), ['presentation'])
})

test('a fallback is checked like the part\'s model, is another model, and only a part on a model (not the default, voice or listening) takes one', async () => {
  const w = await world()
  const set = (change) => w.bindings.set({ actor: w.actor, changes: [change] })
  await assert.rejects(set({ surface: 'presentation', use: 'model', model: MUSE, fallback: MUSE }), /another model/)
  await assert.rejects(set({ surface: 'presentation', use: 'model', model: MUSE, fallback: 'deepinfra:nope' }), /no model deepinfra:nope to fall back to/)
  await assert.rejects(set({ surface: 'presentation', use: 'default', fallback: GEMINI }), /Only a part that uses a model takes a fallback/)
  await assert.rejects(set({ surface: 'presentation', use: 'off', fallback: GEMINI }), /Only a part that uses a model takes a fallback/)
  await assert.rejects(set({ surface: 'default', use: 'model', model: MUSE, fallback: GEMINI }), /Everything not set takes no fallback model/)
  await w.catalog.saveModels({ actor: w.actor, models: [{ provider: 'deepinfra', model: 'Qwen/Qwen3-235B-A22B-Instruct-2507', capabilities: { tools: false } }] })
  await assert.rejects(set({ surface: 'chat', use: 'model', model: GEMINI, fallback: QWEN }), /cannot call tools, which conversation and edits needs, so it cannot be its fallback/)
  await w.catalog.saveModels({ actor: w.actor, models: [{ provider: 'meta', model: 'muse-spark-1.3', status: 'disabled' }] })
  await assert.rejects(set({ surface: 'presentation', use: 'model', model: GEMINI, fallback: 'meta:muse-spark-1.3' }), /turned off on the Models tab/)
  assert.equal(w.snapshot().bindings.presentation, undefined, 'nothing written')
  // the API takes it too, and the schema refuses it where it does not belong
  const registry = await registryFor(w)
  const done = bodyOf(await registry.run(asPerson(), 'ai.bindings.set', { changes: [{ surface: 'presentation', use: 'model', model: MUSE, fallback: GEMINI }] }))
  assert.deepEqual(done.changed, ['presentation'])
  assert.equal(registry.get('ai.bindings.set').input.properties.changes.items.properties.fallback.type, 'string')
})

test('resolveModel: the part\'s route and its fallback route; a part that follows it gets the same', async () => {
  const w = await world()
  await w.bindings.set({ actor: w.actor, changes: [{ surface: 'chat', use: 'model', model: MUSE, fallback: GEMINI }] })
  const chat = resolveModel(w.snapshot(), { surface: 'chat' })
  assert.equal(chat.route.modelId, MUSE)
  assert.equal(chat.fallbackModelId, GEMINI)
  assert.equal(chat.fallbackRoute.model, 'google/gemini-3.5-flash')
  const workshop = resolveModel(w.snapshot(), { surface: 'workshop' })
  assert.equal(workshop.source, 'followed')
  assert.equal(workshop.fallbackModelId, GEMINI, 'a part that follows chat follows its fallback too')
  assert.equal(resolveModel(w.snapshot(), { surface: 'shape' }).fallbackModelId, undefined, 'the default has none')
  // the request path: the part's server route says it has one, and asking for it gives the fallback's connection
  const part = await w.aiSettings.resolveFor({ userId: 'ana', feature: 'chat' })
  assert.equal(part.fallbackModelId, GEMINI)
  assert.equal(ownFallback(part), true)
  const second = await w.aiSettings.resolveFor({ userId: 'ana', feature: 'chat', useFallback: true })
  assert.equal(second.connection.model, 'google/gemini-3.5-flash')
  assert.equal(second.connection.apiKey, 'test-deepinfra-00000000000000000002')
  assert.equal(second.source, 'fallback')
})

test('fallbackFits: errors and unusable answers at once; our deadline only with the caller\'s time left; never after a cancel, a stop or a config problem', () => {
  const now = 1_000_000
  assert.equal(fallbackFits({ abort: true, failure: 'infra' }, {}, now), true, 'a service error')
  assert.equal(fallbackFits({ abort: true, failure: 'other' }, {}, now), true, 'another provider error')
  assert.equal(fallbackFits({ abort: true, shape: true, fallbackBlocked: true }, {}, now), true, 'an answer the feature could not use')
  assert.equal(fallbackFits({ abort: true, failure: 'infra', deadline: true }, {}, now), false, 'our deadline, no time stated: give up as before')
  assert.equal(fallbackFits({ abort: true, failure: 'infra', deadline: true }, { deadline: now + FALLBACK_MIN_MS }, now), true)
  assert.equal(fallbackFits({ abort: true, failure: 'infra', deadline: true }, { deadline: now + 3000 }, now), false, 'too little left')
  assert.equal(fallbackFits({ abort: true, failure: 'infra', deadline: true }, { deadline: now + 3000, fallbackMinMs: 2000 }, now), true)
  assert.equal(fallbackFits({ abort: true, failure: 'infra' }, { deadline: now + 1000 }, now), false, 'a caller about to give up is not sent elsewhere')
  for (const first of [{ abort: true, cancelled: true, failure: 'infra' }, { abort: true, disabled: true }, { abort: true, failure: 'stop' }, { abort: true, failure: 'config' }, { abort: true, failure: 'context' }, { abort: true, fallbackBlocked: true }, { ok: true }]) {
    assert.equal(fallbackFits(first, {}, now), false, JSON.stringify(first))
  }
  assert.equal(ownFallback({ scope: 'server', modelId: MUSE, fallbackModelId: GEMINI }), true)
  assert.equal(ownFallback({ scope: 'me', modelId: MUSE, fallbackModelId: GEMINI }), false, 'a person\'s own connection never')
  assert.equal(ownFallback({ scope: 'server', modelId: MUSE, fallbackModelId: MUSE }), false)
  // presentation plans: hedged at 12 s inside the 30 s limit (a racing fallback may run to 60 s: neon-fallback.test)
  assert.ok(PLAN_HEDGE_MS < PLAN_TIME_LIMIT_MS && PLAN_TIME_LIMIT_MS - PLAN_HEDGE_MS >= 10_000)
})

test('Admin › Bindings: the fallback dropdown leaves out the part\'s own model; Save sends it, keeps the saved voice and effort, and only when it changed', () => {
  const groups = [{ provider: 'meta', label: 'Meta', hasKey: true, items: [{ value: MUSE, label: 'Muse Ember' }] }, { provider: 'deepinfra', label: 'DeepInfra', hasKey: true, items: [{ value: GEMINI, label: 'Gemini 3.5 Flash' }] }]
  assert.deepEqual(fallbackGroups(groups, MUSE).map((g) => g.items.map((i) => i.value)), [[GEMINI]])
  assert.equal(fallbackValue({ use: 'model', model: MUSE, fallback: GEMINI }), GEMINI)
  assert.equal(fallbackValue({ use: 'off' }), '')
  const saved = { presentation: MUSE, chat: 'default' }
  const kept = { presentation: { use: 'model', model: MUSE, reasoningEffort: 'low' } }
  assert.deepEqual(changesOf(saved, { presentation: MUSE, chat: 'default' }, { presentation: '' }, { presentation: '' }, kept), [], 'nothing changed')
  assert.deepEqual(changesOf(saved, { presentation: MUSE, chat: 'default' }, { presentation: '' }, { presentation: GEMINI }, kept),
    [{ surface: 'presentation', use: 'model', model: MUSE, reasoningEffort: 'low', fallback: GEMINI }], 'only the fallback changed: the saved effort stays')
  assert.deepEqual(changesOf(saved, { presentation: GEMINI, chat: 'default' }, { presentation: GEMINI }, { presentation: GEMINI }, kept),
    [{ surface: 'presentation', use: 'model', model: GEMINI }], 'a fallback that is the new model itself is dropped')
  assert.deepEqual(changesOf(saved, { presentation: 'off', chat: 'default' }, { presentation: GEMINI }, { presentation: GEMINI }, kept), [{ surface: 'presentation', use: 'off' }])
  assert.equal(fallbackText({ use: 'model', model: MUSE, fallback: GEMINI }, [{ _id: GEMINI, label: 'Gemini 3.5 Flash' }]), 'If it fails, it asks Gemini 3.5 Flash')
  assert.equal(fallbackText({ use: 'default' }), '')
})

test('the real req(): error and unusable answer go to the fallback once; our deadline only with time left; hedged, the first usable answer wins and the other is cancelled', () => {
  const raw = execFileSync(process.execPath, ['--no-deprecation', new URL('./ai-req-fallback.mjs', import.meta.url).pathname], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
  const out = JSON.parse(raw.replace(/^[^{]*\n(?=\{)/s, ''))
  const { FALLBACK_KEY } = out.keys
  const rows = (name) => out[name].audits.map((a) => [a.connection, a.status, a.routeRole])
  // a service error: the fallback once, at once, with its own key; the answer says where it came from
  assert.deepEqual(out.error.asked, ['part', 'fallback'])
  assert.deepEqual(rows('error'), [['server:busy', 'provider_error', 'primary'], ['server:stub', 'success', 'fallback']])
  assert.equal(out.error.seen[1].authorization, `Bearer ${FALLBACK_KEY}`)
  assert.equal(out.error.result.abort, false)
  assert.equal(out.error.result.fallbackFrom.role, 'fallback')
  // an answer the feature turns down: the fallback, with the original prompts
  assert.deepEqual(rows('invalid'), [['server:bad', 'invalid_response', 'primary'], ['server:stub', 'success', 'fallback']])
  // the turned-down answer's row keeps which check failed and the start of the answer, masked (rejection.mjs)
  assert.deepEqual(out.invalid.audits[0].rejected, { check: 'Not usable.', sample: 'bad, write to [email]' })
  assert.equal(out.invalid.audits[1].rejected, undefined)
  assert.equal(out.invalid.result.abort, false)
  // our own deadline: without a stated deadline, given up as before; with time left, the fallback answers
  assert.deepEqual(out.deadlineNoBudget.asked, ['part'])
  assert.equal(out.deadlineNoBudget.result.abort, true)
  assert.match(out.deadlineNoBudget.result.abortMessage, /took too long/)
  assert.deepEqual(rows('deadlineWithBudget'), [['server:slow', 'timeout', 'primary'], ['server:stub', 'success', 'fallback']])
  assert.equal(out.deadlineWithBudget.result.abort, false)
  assert.deepEqual(out.deadlineTooLittleLeft.asked, ['part'], 'too little of the caller\'s time left: no fallback')
  // no usable fallback: the first failure stands, and the default is not asked instead
  assert.deepEqual(out.noFallbackUnavailable.asked, ['part', 'fallback'])
  assert.equal(out.noFallbackUnavailable.result.abort, true)
  // hedged: the part's model answering in time wins and the fallback is never asked
  assert.deepEqual(out.hedgePrimaryWins.asked, ['part'])
  assert.deepEqual(rows('hedgePrimaryWins'), [['server:stub', 'success', 'primary']])
  // hedged: the slow first call loses to the fallback started beside it, and is cancelled
  assert.equal(out.hedgeFallbackWins.result.abort, false)
  assert.equal(out.hedgeFallbackWins.result.fallbackFrom.role, 'hedge')
  assert.ok(out.hedgeFallbackWins.tookMs < 1500, `the fallback's answer was taken at once (${out.hedgeFallbackWins.tookMs} ms)`)
  assert.deepEqual(rows('hedgeFallbackWins').sort(), [['server:slow', 'cancelled', 'primary'], ['server:stub', 'success', 'hedge']].sort())
  // hedged, both failing: the first call's failure is the answer
  assert.equal(out.hedgeBothFail.result.abort, true)
  assert.deepEqual(out.hedgeBothFail.asked, ['part', 'fallback'])
  // hedged, the first call failing before the hedge: the fallback at once, as without a hedge
  assert.deepEqual(rows('hedgeFirstFailsEarly'), [['server:busy', 'provider_error', 'primary'], ['server:stub', 'success', 'fallback']])
  assert.ok(out.hedgeFirstFailsEarly.tookMs < 3000)
  // a presentation plan's race (fallbackDeadline): the part's model stops at its own deadline, the fallback runs to the
  // later one at its own effort and answers, and the caller heard it start; without the later deadline both stop
  assert.equal(out.racingExtended.result.abort, false, JSON.stringify(out.racingExtended.result))
  assert.equal(out.racingExtended.result.fallbackFrom.role, 'hedge')
  assert.equal(out.racingExtended.racingNotices, 1)
  assert.deepEqual(out.racingExtended.seen.map((s) => s.effort), ['low', 'medium'], 'the part at its default effort, the fallback at its own')
  assert.equal(out.racingNotExtended.result.abort, true)
  // today's absorbed ceiling (metering/absorbed.mjs). Under it, nothing changes: a failed attempt is retried, each
  // retry has its own audit row and is absorbed, and the default model is asked after the last
  assert.equal(out.underCapRetries.seen.length, 3)
  assert.deepEqual(out.underCapRetries.audits.map((a) => a.status), ['retried', 'retried', 'provider_error'])
  assert.equal(out.underCapRetries.absorbed, 3)
  assert.deepEqual(out.underCapRetries.asked, ['part', 'default'])
  // reached: one attempt only, whatever retries, fallback or hedge the request has
  assert.equal(out.cappedError.seen.length, 1)
  assert.deepEqual(out.cappedError.asked, ['part'])
  assert.deepEqual(rows('cappedError'), [['server:busy', 'provider_error', 'primary']])
  assert.equal(out.cappedError.result.abort, true)
  assert.deepEqual(out.cappedHedge.asked, ['part'], 'no hedge is started')
  assert.deepEqual(rows('cappedHedge'), [['server:slow', 'success', 'primary']])
  assert.equal(out.cappedHedge.result.abort, false, 'the slow first call still answers')
  assert.equal(out.cappedAnswers.result.abort, false, 'the feature keeps working')
  assert.deepEqual(rows('cappedAnswers'), [['server:stub', 'success', 'primary']])
  // reached during the request: the ceiling is read before each further attempt, with what is recorded so far (the
  // first failure is recorded as it is retried), so the attempt after the one that reached it is the last: no more
  // retries and no default model
  assert.equal(out.capMidRequest.seen.length, 2)
  assert.deepEqual(out.capMidRequest.asked, ['part'])
  assert.deepEqual(out.capMidRequest.audits.map((a) => a.status), ['retried', 'provider_error'])
})
