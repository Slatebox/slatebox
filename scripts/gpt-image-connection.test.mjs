// OpenAI's GPT Image models on the images API (2026-12-03): a real call to gpt-image-2.6-flare refused
// response_format ("Unknown parameter") and sizes under 1024, and answered with token usage. The body for these
// models, their sizes and quality, a hero's default quality (low), a picture priced from its tokens, and a second
// OpenAI provider entry with its own key that one part (images.accent) can be bound to. Stubbed endpoints only.
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { readFileSync } from 'node:fs'
import { IMAGE_QUALITIES, generateImages, gptImageSize, imageRequestBody, imageUsage, isGptImage } from '../web/app/server/methods/ai/image-connection.mjs'
import { IMAGE_QUALITIES as CONTROL_QUALITIES } from '../web/app/server/ai-control/models.mjs'
import { HERO_QUALITY } from '../web/app/server/infographics/hero.mjs'
import { aiCostMicros, setDbPriceSource } from '../web/app/server/metering/prices.mjs'
import { buildSnapshot } from '../web/app/server/ai-control/snapshot.mjs'
import { normalizeBindingChange } from '../web/app/server/ai-control/bindings.mjs'
import { resolveModel } from '../web/app/server/ai-control/resolve.mjs'
import { normalizeProvider } from '../web/app/server/ai-control/providers.mjs'
import { providerFromPreset } from '../web/app/server/ai-control/provider-presets.mjs'
import { routeText } from '../web/app/imports/ui/pages/admin/ai/bindings-view.mjs'

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('fake-png')])
const source = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')

async function stub(t, answer) {
  const seen = []
  const server = http.createServer((req, res) => {
    let raw = ''
    req.on('data', (c) => { raw += c })
    req.on('end', () => {
      const body = raw ? JSON.parse(raw) : null
      seen.push({ url: req.url, body })
      const out = answer(body)
      res.writeHead(out.status, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(out.json))
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  return { base: `http://127.0.0.1:${server.address().port}/v1`, seen }
}

test('a GPT Image model is asked with no response_format, a size it takes and the quality; its token usage comes back', async (t) => {
  const usage = { input_tokens: 60, input_tokens_details: { text_tokens: 60, image_tokens: 0 }, output_tokens: 824, total_tokens: 884 }
  const s = await stub(t, () => ({ status: 200, json: { created: 1, data: [{ b64_json: PNG.toString('base64') }], usage } }))
  const images = await generateImages({ name: 'openai-infographics', type: 'openai-infographics', baseUrl: s.base, model: 'gpt-image-2.6-flare', apiKey: 'k', capabilities: { images: true } },
    { prompt: 'a calm hero', width: 512, height: 512, quality: 'low' }, { fetch })
  assert.ok(images[0].equals(PNG))
  assert.equal(images.length, 1, 'the usage rides on the array, never as an element')
  const body = s.seen[0].body
  assert.equal(s.seen[0].url, '/v1/images/generations')
  assert.equal('response_format' in body, false, 'GPT Image models refuse response_format')
  assert.equal(body.size, '1024x1024', '512 is below their minimum: 1024')
  assert.equal(body.quality, 'low')
  assert.equal(body.model, 'gpt-image-2.6-flare')
  assert.deepEqual(images.usage, { inputTokens: 60, outputTokens: 824, totalTokens: 884, imageInputTokens: 0 })
})

test('GPT Image sizes: small sizes go up to 1024; a wide hero is 1536x1024, a tall one 1024x1536; quality only when known', () => {
  assert.equal(gptImageSize(256, 256), '1024x1024')
  assert.equal(gptImageSize(950, 600), '1536x1024')
  assert.equal(gptImageSize(600, 950), '1024x1536')
  assert.equal(gptImageSize(1000, 900), '1024x1024', 'near square stays square')
  assert.equal(gptImageSize(0, 0), '1024x1024')
  const conn = { model: 'gpt-image-2' }
  assert.equal(imageRequestBody(conn, { prompt: 'p', width: 300, height: 200 }).size, '1536x1024')
  assert.equal('quality' in imageRequestBody(conn, { prompt: 'p' }), false, 'no quality: the provider default')
  assert.equal('quality' in imageRequestBody(conn, { prompt: 'p', quality: 'ultra' }), false, 'an unknown quality is not sent')
  for (const q of IMAGE_QUALITIES) assert.equal(imageRequestBody(conn, { prompt: 'p', quality: q }).quality, q)
  assert.ok(isGptImage({ model: 'gpt-image-2.6-flare' }) && isGptImage({ model: 'openai/gpt-image-1' }) && isGptImage({ model: 'GPT-IMAGE-2' }))
  assert.equal(isGptImage({ model: 'dall-e-3' }), false)
  assert.equal(isGptImage({ model: 'black-forest-labs/FLUX-1-schnell' }), false)
  assert.deepEqual([...CONTROL_QUALITIES], [...IMAGE_QUALITIES], 'AI control and the request agree on the qualities')
})

test('every other image endpoint keeps its body: response_format b64_json, a square of 256/512/1024, no quality', async (t) => {
  const s = await stub(t, () => ({ status: 200, json: { data: [{ b64_json: PNG.toString('base64') }] } }))
  const images = await generateImages({ name: 'art', type: 'deepinfra', baseUrl: s.base, model: 'black-forest-labs/FLUX-1-schnell', apiKey: 'k', capabilities: { images: true } },
    { prompt: 'p', width: 512, height: 512, quality: 'low' }, { fetch })
  assert.ok(images[0].equals(PNG))
  assert.deepEqual(s.seen[0].body, { model: 'black-forest-labs/FLUX-1-schnell', prompt: 'p', n: 1, size: '512x512', response_format: 'b64_json' })
  assert.equal(images.usage, null, 'no usage reported: the surface estimate prices it')
  assert.equal(imageUsage({ usage: { prompt_tokens: 0, completion_tokens: 0 } }), null)
})

test('an infographic hero is made at low quality unless its binding names one, and is priced from its tokens', () => {
  assert.equal(HERO_QUALITY, 'low')
  const meteor = source('server/infographics/meteor.js')
  assert.match(meteor, /quality: chosen\.connection\.imageQuality \|\| HERO_QUALITY/)
  assert.match(meteor, /usage, connection: chosen\.ref \?\? null/, 'a picture with usage is charged from its tokens on its server route')
  assert.match(source('server/methods/stabilityai.js'), /quality: chosen\.connection\.imageQuality \|\| null/, 'generated pictures take their binding\'s quality')
  assert.match(source('server/methods/ai/ai-settings-core.mjs'), /route\.imageQuality && \{ imageQuality: route\.imageQuality \}/)
})

test('a GPT Image picture is priced from its tokens at the model row\'s prices ($5/M in, $30/M out): 60 in + 824 out = $0.025020', (t) => {
  setDbPriceSource((model, where) => (model === 'gpt-image-2.6-flare' && where?.provider === 'openai-infographics' ? { inPerMillion: 5, outPerMillion: 30, id: 'openai-infographics:gpt-image-2.6-flare' } : null))
  t.after(() => setDbPriceSource(null))
  const priced = aiCostMicros({ model: 'gpt-image-2.6-flare', usage: { inputTokens: 60, outputTokens: 824 }, connection: 'server:openai-infographics', provider: 'openai-infographics' })
  assert.equal(priced.costMicros, 25020)
  assert.equal(priced.source, 'db')
})

test('a second OpenAI provider entry with its own key: images.accent binds to it at low quality; the first OpenAI entry is untouched', () => {
  const openai = providerFromPreset('openai')
  const infographics = normalizeProvider({ _id: 'openai-infographics', preset: 'openai', label: 'OpenAI (infographics)' })
  assert.equal(infographics.protocol, openai.protocol)
  assert.equal(infographics.baseUrl, 'https://api.openai.com/v1')
  const imageModel = { _id: 'openai-infographics:gpt-image-2.6-flare', provider: 'openai-infographics', model: 'gpt-image-2.6-flare', label: 'GPT Image 2.6 Flare', capabilities: { images: true }, prices: { inputPerM: 5, outputPerM: 30, imageEach: null, currency: 'USD' }, status: 'enabled' }
  const chat = { _id: 'openai:gpt-5.2', provider: 'openai', model: 'gpt-5.2', capabilities: { tools: true }, status: 'enabled' }
  const snap = buildSnapshot({
    providers: [openai, infographics],
    models: [imageModel, chat],
    keys: { openai: { id: 'k1', keyFingerprint: 'sha256:first' }, 'openai-infographics': { id: 'k2', keyFingerprint: 'sha256:second' } },
  })
  const doc = normalizeBindingChange({ surface: 'images.accent', use: 'model', model: 'openai-infographics:gpt-image-2.6-flare', imageQuality: 'low' }, snap)
  assert.deepEqual(doc, { surface: 'images.accent', use: 'model', model: 'openai-infographics:gpt-image-2.6-flare', imageQuality: 'low' })
  const bound = buildSnapshot({ providers: [openai, infographics], models: [imageModel, chat], keys: { openai: { id: 'k1', keyFingerprint: 'sha256:first' }, 'openai-infographics': { id: 'k2', keyFingerprint: 'sha256:second' } }, bindings: [{ _id: 'images.accent', ...doc }, { _id: 'default', surface: 'default', use: 'model', model: 'openai:gpt-5.2' }] })
  const accent = resolveModel(bound, { surface: 'images.accent' })
  assert.equal(accent.route.provider, 'openai-infographics')
  assert.equal(accent.route.model, 'gpt-image-2.6-flare')
  assert.equal(accent.route.imageQuality, 'low')
  assert.equal(accent.route.keyFingerprint, 'sha256:second', 'its own key')
  const chatRoute = resolveModel(bound, { surface: 'chat' }).route
  assert.equal(chatRoute.provider, 'openai')
  assert.equal(chatRoute.keyFingerprint, 'sha256:first', 'the first entry keeps its key')
  assert.equal(chatRoute.imageQuality, undefined)
  assert.match(routeText(accent.route), /OpenAI \(infographics\) · GPT Image 2\.6 Flare \(low quality\)/)
  assert.throws(() => normalizeBindingChange({ surface: 'images.accent', use: 'model', model: imageModel._id, imageQuality: 'ultra' }, snap), /imageQuality is one of low, medium, high, auto/)
  assert.throws(() => normalizeBindingChange({ surface: 'chat', use: 'model', model: chat._id, imageQuality: 'low' }, snap), /does not make images/)
  assert.throws(() => normalizeBindingChange({ surface: 'images.accent', use: 'default', imageQuality: 'low' }, snap), /Only a part that uses a model takes an image quality/)
  assert.equal(buildSnapshot({ providers: [openai, infographics], models: [imageModel], bindings: [{ _id: 'images.accent', surface: 'images.accent', use: 'model', model: imageModel._id, imageQuality: 'ultra' }] }).bindings['images.accent'], undefined, 'a stored quality this build does not know is skipped')
})
