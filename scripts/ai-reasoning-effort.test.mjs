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
