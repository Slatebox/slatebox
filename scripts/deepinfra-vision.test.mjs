// A picture sent to a DeepInfra (OpenAI-compatible) model reaches it as a picture: OpenAI image_url
// content parts with a data URL, never the picture's base64 flattened into the words. A request
// with no picture is sent exactly as before, as plain text, so text-only models are not affected.
// Which model reads pictures is AI control's choice (a binding), never named in this code.
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { readFileSync } from 'node:fs'
import {
  deepInfraContentParts, flattenDeepInfraContent, normalizeDeepInfraMessages, toOpenAIImagePart,
} from '../web/app/server/methods/ai/deepinfra.mjs'
import { buildProviderBody } from '../web/app/server/methods/ai/provider.mjs'
import { connectionRequest } from '../web/app/server/methods/ai/connection-request.mjs'
import { CONNECTION_TYPES } from '../web/app/server/methods/ai/connections.mjs'

const PNG64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const anthropicImage = (data = PNG64, media = 'image/png') => ({ type: 'image', source: { type: 'base64', media_type: media, data } })
const draw = [{ name: 'draw_diagram', description: 'Draw it', parameters: { type: 'object', properties: { notes: { type: 'array' } } } }]

test('a request with no picture is plain text, exactly as before', () => {
  const prompts = [
    { role: 'system', content: 'embedded rule' },
    { role: 'user', content: [{ type: 'text', text: 'first' }, { type: 'text', text: 'second' }] },
    { role: 'assistant', content: 'ok' },
    { role: 'user', content: 'again' },
  ]
  const messages = normalizeDeepInfraMessages(prompts, 'top rule')
  assert.deepEqual(messages, [
    { role: 'user', content: 'top rule\n\nembedded rule\n\nfirst\nsecond' },
    { role: 'assistant', content: 'ok' },
    { role: 'user', content: 'again' },
  ])
  for (const message of messages) assert.equal(typeof message.content, 'string')
  assert.equal(deepInfraContentParts([{ type: 'text', text: 'no picture' }]), null)
  assert.equal(deepInfraContentParts('a string'), null)
  const body = buildProviderBody({ provider: 'deepinfra', model: 'any-text-model', prompts: [{ role: 'user', content: 'hello' }], system: 's' })
  assert.deepEqual(body.messages, [{ role: 'user', content: 's\n\nhello' }])
  assert.doesNotMatch(JSON.stringify(body), /image_url/)
})

test('a picture goes as an image_url part with a data URL, the words around it as text, in order', () => {
  const prompts = [{ role: 'user', content: [anthropicImage(), { type: 'text', text: 'Turn this picture into a diagram.' }, { type: 'text', text: 'Keep the colors.' }] }]
  const [message, ...rest] = normalizeDeepInfraMessages(prompts, 'You draw diagrams.')
  assert.equal(rest.length, 0)
  assert.equal(message.role, 'user')
  assert.deepEqual(message.content, [
    { type: 'text', text: 'You draw diagrams.' },
    { type: 'image_url', image_url: { url: `data:image/png;base64,${PNG64}` } },
    { type: 'text', text: 'Turn this picture into a diagram.\nKeep the colors.' },
  ])
  // the picture's bytes never sit inside a text part
  for (const part of message.content.filter((p) => p.type === 'text')) assert.doesNotMatch(part.text, new RegExp(PNG64.slice(0, 24)))
})

test('every picture shape becomes an OpenAI image_url part; anything else is not a picture', () => {
  assert.deepEqual(toOpenAIImagePart(anthropicImage('/9j/AAA', 'image/jpeg')), { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,/9j/AAA' } })
  assert.deepEqual(toOpenAIImagePart({ type: 'image_url', image_url: { url: 'data:image/webp;base64,UklG', detail: 'high' } }), { type: 'image_url', image_url: { url: 'data:image/webp;base64,UklG', detail: 'high' } })
  assert.deepEqual(toOpenAIImagePart({ type: 'image_url', image_url: 'https://example.com/a.png' }), { type: 'image_url', image_url: { url: 'https://example.com/a.png' } })
  assert.deepEqual(toOpenAIImagePart({ type: 'input_image', image_url: 'data:image/gif;base64,R0lG' }), { type: 'image_url', image_url: { url: 'data:image/gif;base64,R0lG' } })
  assert.deepEqual(toOpenAIImagePart({ type: 'image', source: { type: 'url', url: 'https://example.com/b.png' } }), { type: 'image_url', image_url: { url: 'https://example.com/b.png' } })
  for (const notPicture of [null, 'text', { type: 'text', text: 'x' }, { type: 'image', source: { type: 'base64', data: '' } }, { type: 'image_url', image_url: {} }, { type: 'document', source: { type: 'base64', data: 'JVBERi0' } }]) {
    assert.equal(toOpenAIImagePart(notPicture), null)
  }
  // an OpenAI image_url part already in the prompts passes through unchanged
  const [message] = normalizeDeepInfraMessages([{ role: 'user', content: [{ type: 'text', text: 'what is this' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } }] }])
  assert.deepEqual(message.content, [{ type: 'text', text: 'what is this' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } }])
})

test('several pictures stay separate parts; turns that follow merge as parts, never as text', () => {
  const prompts = [
    { role: 'user', content: [anthropicImage('AAAA'), anthropicImage('BBBB', 'image/jpeg'), { type: 'text', text: 'two pictures' }] },
    { role: 'user', content: 'and a follow-up' },
    { role: 'assistant', content: [anthropicImage('CCCC'), { type: 'text', text: 'the model never sends a picture' }] },
  ]
  const messages = normalizeDeepInfraMessages(prompts)
  assert.equal(messages.length, 2)
  assert.deepEqual(messages[0].content.map((p) => p.type), ['image_url', 'image_url', 'text', 'text'])
  assert.equal(messages[0].content[1].image_url.url, 'data:image/jpeg;base64,BBBB')
  assert.equal(messages[0].content[3].text, 'and a follow-up')
  // the assistant side keeps plain text (OpenAI takes image parts only from the person)
  assert.equal(typeof messages[1].content, 'string')
})

test('the DeepInfra body carries the picture as image parts next to its forced tool', () => {
  const body = buildProviderBody({
    provider: 'deepinfra', model: 'vision-model', system: 'You draw diagrams.',
    prompts: [{ role: 'user', content: [anthropicImage(), { type: 'text', text: 'Read it.' }] }],
    functions: draw, functionCall: { name: 'draw_diagram' },
  })
  assert.equal(body.model, 'vision-model')
  assert.deepEqual(body.tool_choice, { type: 'function', function: { name: 'draw_diagram' } })
  const parts = body.messages[0].content
  assert.ok(Array.isArray(parts))
  assert.equal(parts.find((p) => p.type === 'image_url').image_url.url, `data:image/png;base64,${PNG64}`)
  // flattening (for system text and tool results) is unchanged
  assert.equal(flattenDeepInfraContent([{ type: 'text', text: 'a' }, { type: 'tool_result', content: 'b' }]), 'a\nTool result: b')
})

test('no model is named in the DeepInfra adapter: which one reads pictures is a binding in AI control', () => {
  const code = readFileSync(new URL('../web/app/server/methods/ai/deepinfra.mjs', import.meta.url), 'utf8')
  assert.doesNotMatch(code, /DeepSeek|Qwen|gemini|claude|api\.deepinfra\.com/i)
})

// ---------- on the wire: a DeepInfra connection, through the AI SDK, as req.js sends it ----------

async function stubServer(t) {
  const seen = []
  const server = http.createServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    seen.push({ url: req.url, headers: req.headers, body: body ? JSON.parse(body) : null })
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'draw_diagram', arguments: '{"notes":[]}' } }] } }], usage: { prompt_tokens: 5, completion_tokens: 2, total_tokens: 7 } }))
  })
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
  t.after(() => server.close())
  return { base: `http://127.0.0.1:${server.address().port}/v1/openai`, seen }
}

test('a DeepInfra connection sends the picture as an image_url data URL, and a text request without one', async (t) => {
  const stub = await stubServer(t)
  const { sdkChatRequest } = await import('../web/app/server/methods/ai/sdk-chat.cjs')
  assert.equal(CONNECTION_TYPES.deepinfra.protocol, 'openai-chat')
  const request = connectionRequest({ name: 'deepinfra', type: 'deepinfra', baseUrl: stub.base, model: 'bound-vision-model', apiKey: 'di-test-key-0123', capabilities: { vision: true, tools: true } })
  assert.equal(request.provider, 'connection')
  assert.equal(request.toolChoice, 'named')
  const send = (content) => sdkChatRequest({ provider: request.provider, endpoint: request.endpoint, apiKey: request.apiKey, local: true,
    body: { model: request.model, max_tokens: 1024, tool_choice: { type: 'function', function: { name: 'draw_diagram' } }, messages: [{ role: 'system', content: 'You draw diagrams.' }, { role: 'user', content }] },
    functions: draw })

  await send([anthropicImage(), { type: 'text', text: 'Read this picture.' }])
  const pictured = stub.seen[0].body
  assert.equal(stub.seen[0].url, '/v1/openai/chat/completions')
  assert.equal(pictured.model, 'bound-vision-model')
  const user = pictured.messages.find((m) => m.role === 'user')
  assert.ok(Array.isArray(user.content))
  const image = user.content.find((p) => p.type === 'image_url')
  assert.equal(image.image_url.url, `data:image/png;base64,${PNG64}`)
  assert.equal(user.content.find((p) => p.type === 'text').text, 'Read this picture.')
  assert.deepEqual(pictured.tool_choice, { type: 'function', function: { name: 'draw_diagram' } })

  // an OpenAI-style image_url part (a data URL) is sent as the same picture
  await send([{ type: 'text', text: 'And this one.' }, { type: 'image_url', image_url: { url: `data:image/png;base64,${PNG64}` } }])
  const passed = stub.seen[1].body.messages.find((m) => m.role === 'user').content.find((p) => p.type === 'image_url')
  assert.equal(passed.image_url.url, `data:image/png;base64,${PNG64}`)

  await send('Just words, no picture.')
  const words = stub.seen[2].body
  assert.doesNotMatch(JSON.stringify(words.messages), /image_url/)
  assert.equal(words.messages.find((m) => m.role === 'user').content, 'Just words, no picture.')
})
