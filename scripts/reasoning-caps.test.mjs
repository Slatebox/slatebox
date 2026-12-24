// reasoning-caps (2026-12-03): a binding's reasoning effort no longer drops a feature's answer cap. Measured on TEST
// (direct calls, effort low, cap 500): DeepInfra's google/gemini-3.5-flash answered 496 tokens (finish length) under
// max_tokens and under max_completion_tokens alike; Meta's muse-ember-1.0 answered 500 tokens, 498 of them thinking
// (finish length), under either key. So the cap bounds thinking and answer together: the feature's cap is sent with an
// effort too, the hold prices that same number, and aiAudit keeps the cap sent and the thinking tokens.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { localWorkshopRequest } from '../web/app/server/methods/ai/workshop-provider.mjs'
import { connectionRequest } from '../web/app/server/methods/ai/connection-request.mjs'
import { capSentOf, normalizeProviderUsage, buildProviderBody } from '../web/app/server/methods/ai/provider.mjs'
import { capsFor, runCalls, runEstimate } from '../web/app/server/infographics/cost.mjs'
import { CONFIG_DEFAULTS } from '../web/app/imports/api/common/infographics/contract.mjs'
import { withReasoning } from '../web/app/server/methods/ai/sdk-chat.cjs'

const deepinfra = connectionRequest({ type: 'deepinfra', baseUrl: 'https://api.deepinfra.com/v1/openai', model: 'google/gemini-3.5-flash', apiKey: 'k' })
const muse = connectionRequest({ type: 'openai-compatible', baseUrl: 'https://api.meta.ai/v1', model: 'muse-ember-1.0', apiKey: 'k', capabilities: { tools: true } })
const PAYLOAD = { prompts: [{ role: 'user', content: 'hi' }], system: 's', functions: [{ name: 'f', parameters: { type: 'object', properties: {} } }], functionCall: { name: 'f' } }
const wire = (connection, extra) => JSON.parse(localWorkshopRequest(connection, { ...PAYLOAD, ...extra }).body)

test('the wire: with an effort, the feature\'s cap is sent as max_completion_tokens (no max_tokens, no temperature); without one, as max_tokens', () => {
  for (const connection of [deepinfra, muse]) {
    const plain = wire(connection, { answerCap: 4000, temperature: 0.2 })
    assert.equal(plain.max_tokens, 4000)
    assert.equal(plain.max_completion_tokens, undefined)
    assert.equal(plain.reasoning_effort, undefined)
    assert.equal(plain.temperature, 0.2)
    const thinking = wire({ ...connection, reasoningEffort: 'low' }, { answerCap: 4000, temperature: 0.2 })
    assert.equal(thinking.reasoning_effort, 'low')
    assert.equal(thinking.max_completion_tokens, 4000, 'the feature\'s cap, not the connection\'s 16384')
    assert.equal(thinking.max_tokens, undefined)
    assert.equal(thinking.temperature, undefined)
    // no feature cap asked: the connection's own, effort or not
    assert.equal(wire({ ...connection, reasoningEffort: 'low' }, {}).max_completion_tokens, 16384)
    assert.equal(wire(connection, {}).max_tokens, 16384)
    // a cap never grows past the connection's or an administrator's
    assert.equal(wire({ ...connection, reasoningEffort: 'low', maxTokens: 3000 }, { answerCap: 4000 }).max_completion_tokens, 3000)
    assert.equal(wire({ ...connection, reasoningEffort: 'low' }, { answerCap: 4000, controlMaxTokens: 2500 }).max_completion_tokens, 2500)
  }
  // the AI SDK path keeps the same cap under the same key (sdk-chat.cjs withReasoning)
  const sdk = withReasoning({ model: 'm', messages: [], max_tokens: 99, temperature: 1 }, wire({ ...deepinfra, reasoningEffort: 'low' }, { answerCap: 4000 }))
  assert.deepEqual([sdk.max_tokens, sdk.temperature, sdk.max_completion_tokens, sdk.reasoning_effort], [undefined, undefined, 4000, 'low'])
})

test('the hold prices the cap that is sent, with an effort too', () => {
  const caps = capsFor(CONFIG_DEFAULTS, { plan: { reasoningEffort: 'low' }, critique: {} })
  assert.deepEqual(caps, { facts: CONFIG_DEFAULTS.factsMaxTokens, plan: CONFIG_DEFAULTS.planMaxTokens, critique: CONFIG_DEFAULTS.critiqueMaxTokens })
  const sent = (cap) => wire({ ...deepinfra, reasoningEffort: 'low' }, { answerCap: cap }).max_completion_tokens
  assert.equal(sent(CONFIG_DEFAULTS.factsMaxTokens), caps.facts)
  assert.equal(sent(CONFIG_DEFAULTS.planMaxTokens), caps.plan)
  for (const call of runCalls({ caps })) assert.ok(call.outputTokens <= Math.max(caps.facts, caps.plan), `${call.step} is held at the cap sent`)
  // an effort no longer lifts the hold to the connection's 16,384 per call
  const price = { inPerMillion: 1.5, outPerMillion: 9 }
  const plain = runEstimate({ sourceChars: 0, prices: { plan: price, critique: price } })
  const thinking = runEstimate({ sourceChars: 0, prices: { plan: price, critique: price }, caps: capsFor(CONFIG_DEFAULTS, { plan: { reasoningEffort: "low" } }) })
  assert.equal(thinking.mostMicros, plain.mostMicros)
})

test('aiAudit: the thinking tokens where the provider says, and the cap a call was sent with and its key', () => {
  const usage = normalizeProviderUsage('deepinfra', { usage: { prompt_tokens: 45, completion_tokens: 500, total_tokens: 545, completion_tokens_details: { reasoning_tokens: 498 } } })
  assert.deepEqual(usage, { inputTokens: 45, outputTokens: 500, totalTokens: 545, reasoningTokens: 498 })
  assert.equal('reasoningTokens' in normalizeProviderUsage('deepinfra', { usage: { prompt_tokens: 1, completion_tokens: 2 } }), false)
  assert.deepEqual(capSentOf(JSON.stringify({ max_completion_tokens: 6000, reasoning_effort: 'low' })), { key: 'max_completion_tokens', tokens: 6000 })
  assert.deepEqual(capSentOf(localWorkshopRequest(deepinfra, { ...PAYLOAD, answerCap: 4000 }).body), { key: 'max_tokens', tokens: 4000 })
  assert.deepEqual(capSentOf(JSON.stringify(buildProviderBody({ provider: 'anthropic', model: 'claude', prompts: [], maxTokens: 1200 }))), { key: 'max_tokens', tokens: 1200 })
  assert.equal(capSentOf('not json'), null)
  assert.equal(capSentOf(JSON.stringify({ model: 'm' })), null)
  // req.js: worked out from the body it sends, once, and on every audit row the call writes after it
  const req = readFileSync(new URL('../web/app/server/methods/ai/req.js', import.meta.url), 'utf8')
  assert.match(req, /const ai = localWorkshop \? localWorkshopRequest\(\{ \.\.\.localWorkshop, [^\n]*\}, payload\) : \{[\s\S]{0,120}\n    \}\n    const capSent = capSentOf\(ai\.body\)\n/)
  const after = req.slice(req.indexOf('const capSent = capSentOf(ai.body)'))
  const calls = after.match(/recordProviderTelemetry\(\{\s*aiOpts,[^\n]*/g) || []
  assert.ok(calls.length >= 8, `${calls.length} audit rows after the request is built`)
  for (const call of calls) assert.match(call, /aiOpts, capSent,/, call)
  assert.match(req, /\.\.\.\(capSent && \{ capSent \}\),/)
})
