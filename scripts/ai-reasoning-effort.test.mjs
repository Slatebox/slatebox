// A reasoning model's effort, set on its model row in AI control (models.mjs reasoningEffort): kept only on an
// OpenAI-style chat model, carried by the route to the connection, and sent as reasoning_effort with the answer cap
// as max_completion_tokens and no temperature (reasoning models refuse max_tokens and a temperature of their own).
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { REASONING_EFFORTS, normalizeModel } from '../web/app/server/ai-control/models.mjs'
import { localWorkshopRequest } from '../web/app/server/methods/ai/workshop-provider.mjs'
import { connectionRequest } from '../web/app/server/methods/ai/connection-request.mjs'

const { withReasoning } = createRequire(import.meta.url)('../web/app/server/methods/ai/sdk-chat.cjs')
const providers = {
  openai: { _id: 'openai', protocol: 'openai-chat', status: 'active' },
  anthropic: { _id: 'anthropic', protocol: 'anthropic-messages', status: 'active' },
}

test('a model row takes a reasoning effort only on an OpenAI-style chat model', () => {
  assert.deepEqual(REASONING_EFFORTS, ['minimal', 'low', 'medium', 'high', 'xhigh', 'max'])
  const row = normalizeModel({ provider: 'openai', model: 'gpt-6.2-sol', label: 'GPT-6.2 Sol', capabilities: { tools: true }, reasoningEffort: 'medium' }, { providers })
  assert.equal(row.reasoningEffort, 'medium')
  assert.equal('reasoningEffort' in normalizeModel({ provider: 'openai', model: 'gpt-4o-mini' }, { providers }), false, 'left out: the provider default, and the row as before')
  assert.throws(() => normalizeModel({ provider: 'openai', model: 'gpt-6.2-sol', reasoningEffort: 'none' }, { providers }), /reasoningEffort is one of/)
  assert.throws(() => normalizeModel({ provider: 'anthropic', model: 'claude-sonnet-4-6', reasoningEffort: 'high' }, { providers }), /OpenAI-style/)
})

test('the request: reasoning_effort and max_completion_tokens, no max_tokens or temperature; without it, as before', () => {
  const wire = connectionRequest({ type: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-6.2-sol', apiKey: 'k', reasoningEffort: 'medium' })
  assert.equal(wire.reasoningEffort, 'medium')
  const body = JSON.parse(localWorkshopRequest(wire, { prompts: [{ role: 'user', content: 'hi' }], system: 's', temperature: 0.3 }).body)
  assert.equal(body.reasoning_effort, 'medium')
  assert.equal(body.max_completion_tokens, wire.maxTokens)
  assert.equal('max_tokens' in body, false)
  assert.equal('temperature' in body, false)
  const plain = JSON.parse(localWorkshopRequest(connectionRequest({ type: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', apiKey: 'k' }), { prompts: [], system: 's', temperature: 0.3 }).body)
  assert.equal(plain.temperature, 0.3)
  assert.ok(plain.max_tokens > 0)
  assert.equal('reasoning_effort' in plain, false)
  // the SDK path: what it sends is rewritten the same way
  assert.deepEqual(withReasoning({ model: 'gpt-6.2-sol', max_tokens: 16384, temperature: 0.2, messages: [], user: 'u' }, body),
    { model: 'gpt-6.2-sol', messages: [], user: 'u', reasoning_effort: 'medium', max_completion_tokens: wire.maxTokens })
  assert.deepEqual(withReasoning({ model: 'x', max_tokens: 5 }, plain), { model: 'x', max_tokens: 5 })
})

test('the infographic preset resolves to Astra at medium effort only after an explicit binding', async () => {
  const { aiControlWorld } = await import('./ai-control-kit.mjs')
  const { resolveModel } = await import('../web/app/server/ai-control/resolve.mjs')
  const w = await aiControlWorld()
  const { actor } = w
  const model = 'gpt-6.3-astra'
  const row = () => w.bindings.list().surfaces.find(r => r.surface === 'infographic')
  const generation = () => resolveModel(w.snapshot(), { surface: 'generation' }).route.model
  const before = generation()
  await w.catalog.addProvider({ actor, input: { preset: 'openai' }, models: [model] })
  assert.equal(row().preset, undefined)
  await w.keyStore.add({ actor, provider: 'openai', apiKey: 'sk-test-openai-00000000000000000001' })
  assert.equal(row().preset, undefined, 'unpriced')
  const input = { provider: 'openai', model, capabilities: { tools: true }, prices: { inputPerM: 1, outputPerM: 2 } }
  await w.catalog.saveModels({ actor, models: [{ ...input, maxOutput: 1000 }] })
  assert.equal(row().preset, undefined, 'too small for the planner')
  await w.catalog.saveModels({ actor, models: [input] })
  assert.equal(row().resolved.route.model, before)
  const { preset } = row()
  assert.deepEqual(preset, { surface: 'infographic', use: 'model', model: 'openai:' + model, reasoningEffort: 'medium' })
  await w.bindings.set({ actor, changes: [preset] })
  const { route } = row().resolved
  assert.equal(generation(), before)
  const wire = connectionRequest({ type: route.provider, baseUrl: route.baseUrl, model: route.model, apiKey: 'test', reasoningEffort: route.reasoningEffort })
  const { planRequest } = await import('../web/app/server/infographics/content.mjs')
  const plan = planRequest({ brief: 'A sprint', facts: [] })
  const body = JSON.parse(localWorkshopRequest(wire, { ...plan, temperature: 0.3, answerCap: plan.capAnswer && plan.maxTokens }).body)
  assert.equal(body.response_format.json_schema.name, 'plan_infographic')
  assert.ok(JSON.stringify(body.response_format).includes('"svg"'))
  assert.equal(body.model, model)
  assert.equal(body.reasoning_effort, 'medium')
  assert.equal(body.max_completion_tokens, 6000)
  assert.equal('temperature' in body, false)
  await w.bindings.set({ actor, changes: [{ surface: 'infographic', use: 'off' }] })
  assert.equal(row().preset, undefined)
})
