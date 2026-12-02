// Slatebox Live's two parts in the AI catalogue (web/app/server/ai-control/catalogue.mjs): listening
// to calls (call.listen, speech to text) and building a slate from a call (call.build). Both are an
// administrator's choice only: a person's or team's own connection never serves them (the owner:
// no bring-your-own-key for this feature), listening never falls to a text or voice model, and while
// nothing is bound it uses the Deepgram key saved under Services, only when there is one.
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { LISTEN_SURFACES, SURFACES, USE_SURFACES, isListenSurface, surface, surfaceForRequest } from '../web/app/server/ai-control/catalogue.mjs'
import { BINDABLE_SURFACES, normalizeBindingChange } from '../web/app/server/ai-control/bindings.mjs'
import { DEEPGRAM_LISTEN_ROUTE, resolveModel } from '../web/app/server/ai-control/resolve.mjs'
import { buildSnapshot, capabilityGap } from '../web/app/server/ai-control/snapshot.mjs'
import { PROVIDER_PRESETS, providerFromPreset } from '../web/app/server/ai-control/provider-presets.mjs'
import { BUILTIN_PROVIDERS, LISTEN_PROTOCOLS, MODEL_PROTOCOLS, PROVIDER_CAPS, chatConnectionTypes, isListenProtocol } from '../web/app/server/ai-control/providers.mjs'
import { normalizeModel } from '../web/app/server/ai-control/models.mjs'
import { AI_FEATURES, USE_KEYS, resolveAIChoice } from '../web/app/server/methods/ai/connections.mjs'
import { createAISettings } from '../web/app/server/methods/ai/ai-settings-core.mjs'
import { loadMasterKey } from '../web/app/server/metering/vault.mjs'
import { LISTEN_PRICES, actionCeilingMicros, actionEstimateMicros, listenCostMicros, listenPrice } from '../web/app/server/metering/prices.mjs'
import { choiceGroups, defaultChoiceText, sourceText } from '../web/app/imports/ui/pages/admin/ai/bindings-view.mjs'
import { LISTEN_PROTOCOLS as PAGE_LISTEN_PROTOCOLS, capsText, listensFor, priceText } from '../web/app/imports/ui/pages/admin/ai/catalog-view.mjs'

const meta = providerFromPreset('meta')
const deepgram = providerFromPreset('deepgram-live')
const openaiListen = providerFromPreset('openai-transcribe')
const realtime = providerFromPreset('openai-realtime')
const model = (provider, id, capabilities, extra = {}) => ({ _id: `${provider}:${id}`, provider, model: id, capabilities, status: 'enabled', ...extra })
const MODELS = [
  model('meta', 'muse-ember-1.0', { tools: true }, { label: 'Muse Ember' }),
  model('meta', 'muse-spark-1.3', { tools: true }),
  model('deepgram-live', 'nova-3', { listen: true }, { prices: { perMinute: 0.0077, currency: 'USD' } }),
  model('openai-transcribe', 'gpt-4o-transcribe', { listen: true }),
  model('openai-realtime', 'gpt-realtime-2.1', { voice: true, tools: true }),
]
const snap = ({ bindings = [], keys = {} } = {}) => buildSnapshot({ providers: [meta, deepgram, openaiListen, realtime], models: MODELS, bindings, keys })
const bind = (surfaceId, use, modelId) => ({ _id: surfaceId, surface: surfaceId, use, ...(modelId && { model: modelId }) })

test('the two rows validate: listening needs listen only and follows nothing; building is a tools part that follows the conversation', () => {
  const listen = surface('call.listen')
  assert.deepEqual([...listen.needs], ['listen'])
  assert.equal(listen.follows, null)
  assert.equal(listen.useKey, false)
  assert.equal(listen.bindable, true)
  assert.deepEqual([...listen.requestFeatures], ['call-listen'])
  assert.deepEqual([...listen.meterFeatures], ['call-listen'])
  const build = surface('call.build')
  assert.deepEqual([...build.needs], ['tools'])
  assert.equal(build.follows, 'chat')
  assert.equal(build.useKey, false)
  assert.equal(build.bindable, true)
  assert.deepEqual([...build.requestFeatures], ['call-build', 'call-recap', 'call-steer'])
  assert.deepEqual([...build.meterFeatures], ['call-build'])
  assert.equal(actionEstimateMicros('call-build'), 2000)
  assert.equal(actionCeilingMicros('call-build'), 50000)
  // a minute of listening is held for 8,000 µ$ and may spend at most 20,000 µ$
  assert.equal(actionEstimateMicros('call-listen'), 8000)
  assert.equal(actionCeilingMicros('call-listen'), 20000)
  for (const feature of ['call-listen']) assert.equal(surfaceForRequest(feature), 'call.listen')
  for (const feature of ['call-build', 'call-recap', 'call-steer']) assert.equal(surfaceForRequest(feature), 'call.build')
  // Slatebox Live has exactly these two rows, and call.listen is its only listen part. Other listen parts
  // (walkthrough.listen, server/walkthroughs) are their own rows: each follows call.listen when unset.
  assert.deepEqual(SURFACES.filter((s) => s.id.startsWith('call.')).map((s) => s.id), ['call.listen', 'call.build'])
  assert.deepEqual(LISTEN_SURFACES.filter((id) => id.startsWith('call.')), ['call.listen'])
  for (const id of LISTEN_SURFACES.filter((id) => id !== 'call.listen')) assert.equal(surface(id).follows, 'call.listen', id)
  assert.ok(isListenSurface('call.listen') && !isListenSurface('call.build') && !isListenSurface('voice'))
  // an administrator binds both on the Bindings tab; neither is a choice people make
  assert.ok(BINDABLE_SURFACES.includes('call.listen') && BINDABLE_SURFACES.includes('call.build'))
  assert.ok(!USE_SURFACES.some((s) => s.id.startsWith('call.')))
  assert.ok(!USE_KEYS.some((key) => key.startsWith('call.')))
  assert.ok(!AI_FEATURES.some((f) => f.id.startsWith('call.')))
  // every listen part needs listen only and follows no text part
  for (const s of SURFACES.filter((row) => row.needs.includes('listen'))) {
    assert.deepEqual([...s.needs], ['listen'], s.id)
    assert.ok(s.follows === null || surface(s.follows).needs.includes('listen'), s.id)
  }
})

test('listening is its own capability and protocols: a listen model serves only listen parts, and a listen part only a listen model', () => {
  assert.ok(PROVIDER_CAPS.includes('listen'))
  assert.deepEqual([...LISTEN_PROTOCOLS], ['deepgram-listen', 'openai-transcription', 'whisper-http'])
  for (const p of LISTEN_PROTOCOLS) assert.ok(MODEL_PROTOCOLS.includes(p) && isListenProtocol(p))
  assert.equal(isListenProtocol('openai-chat'), false)
  const nova = MODELS[2]
  const muse = MODELS[0]
  const voice = MODELS[4]
  assert.equal(capabilityGap('call.listen', nova), null)
  assert.equal(capabilityGap('call.listen', muse), 'listen')
  assert.equal(capabilityGap('call.listen', voice), 'listen')
  assert.equal(capabilityGap('chat', nova), 'text')
  assert.equal(capabilityGap('call.build', nova), 'text')
  assert.equal(capabilityGap('voice', nova), 'voice')
  assert.equal(capabilityGap('call.build', muse), null)
  const s = snap()
  assert.deepEqual(normalizeBindingChange({ surface: 'call.listen', use: 'model', model: 'deepgram-live:nova-3' }, s), { surface: 'call.listen', use: 'model', model: 'deepgram-live:nova-3' })
  assert.throws(() => normalizeBindingChange({ surface: 'call.listen', use: 'model', model: 'meta:muse-ember-1.0' }, s), /cannot turn speech into text, which listening to calls: speech to text needs/)
  assert.throws(() => normalizeBindingChange({ surface: 'call.build', use: 'model', model: 'deepgram-live:nova-3' }, s), /cannot answer in text/)
  assert.throws(() => normalizeBindingChange({ surface: 'chat', use: 'model', model: 'openai-transcribe:gpt-4o-transcribe' }, s), /cannot answer in text/)
  // a model saved on a listening provider listens and does nothing else, priced per minute heard
  const providers = { 'deepgram-live': deepgram, meta }
  const saved = normalizeModel({ provider: 'deepgram-live', model: 'nova-3', capabilities: { tools: true }, prices: { perMinute: 0.0077 } }, { providers })
  assert.deepEqual(saved.capabilities, { listen: true })
  assert.deepEqual(saved.prices, { perMinute: 0.0077, currency: 'USD' })
  assert.throws(() => normalizeModel({ provider: 'deepgram-live', model: 'nova-3', prices: { inputPerM: 1, outputPerM: 2 } }, { providers }), /per minute heard/)
  assert.throws(() => normalizeModel({ provider: 'meta', model: 'muse-ember-1.0', capabilities: { listen: true } }, { providers }), /Only a listening provider/)
  assert.throws(() => normalizeModel({ provider: 'meta', model: 'muse-ember-1.0', prices: { perMinute: 0.01 } }, { providers }), /price per minute/)
  assert.throws(() => normalizeModel({ provider: 'deepgram-live', model: 'nova-3', prices: { perMinute: 5 } }, { providers }), /from 0 to 1/)
  // the presets: Deepgram streaming, OpenAI transcription and an operator's own Whisper server, each suggesting a model priced per minute
  assert.equal(PROVIDER_PRESETS['deepgram-live'].baseUrl, 'wss://api.deepgram.com/v1/listen')
  assert.deepEqual(PROVIDER_PRESETS['deepgram-live'].auth, { style: 'header', name: 'Authorization', prefix: 'Token ' })
  assert.deepEqual(PROVIDER_PRESETS['deepgram-live'].models.map((m) => m.model), ['nova-3'])
  assert.equal(PROVIDER_PRESETS['openai-transcribe'].baseUrl, 'wss://api.openai.com/v1/realtime?intent=transcription')
  assert.deepEqual(PROVIDER_PRESETS['openai-transcribe'].models.map((m) => m.model), ['gpt-4o-transcribe', 'gpt-4o-mini-transcribe'])
  assert.equal(PROVIDER_PRESETS['whisper-local'].baseUrlLocked, false)
  assert.equal(PROVIDER_PRESETS['whisper-local'].protocol, 'whisper-http')
  for (const id of ['deepgram-live', 'openai-transcribe']) {
    for (const m of PROVIDER_PRESETS[id].models) {
      assert.deepEqual({ ...m.capabilities }, { listen: true })
      assert.equal(m.prices.perMinute, LISTEN_PRICES.find((row) => row.model === m.model).perMinute, m.model)
    }
  }
  // what a stretch of listening costs: the row's own price, else the table's, else the dearest row
  assert.equal(listenCostMicros(10, listenPrice('nova-3')), 77_000)
  assert.equal(listenCostMicros(1, listenPrice('nova-3', { perMinute: 0.004 })), 4000)
  assert.equal(listenCostMicros(1, listenPrice('someone-elses-model')), 7700)
  assert.equal(listenCostMicros(-3, listenPrice('nova-3')), 0)
})

test('a person\'s or team\'s own connections never serve Live: a listening provider is never a connection type, and an own default or chat choice is passed over', async () => {
  const types = chatConnectionTypes({ 'deepgram-live': { ...deepgram, status: 'active' }, meta })
  for (const id of ['deepgram-live', 'openai-transcribe', 'whisper-local']) assert.equal(types[id], undefined, id)
  assert.ok(types.meta && types['openai-compatible'])
  const person = { connections: [{ name: 'mine', type: 'openai-compatible', baseUrl: 'https://mine.example.com/v1', model: 'mine-1' }], use: { default: 'me:mine', chat: 'me:mine' } }
  const team = { connections: [{ name: 'ours', type: 'openai-compatible', baseUrl: 'https://ours.example.com/v1', model: 'ours-1' }], use: { default: 'team:ours' } }
  for (const feature of ['call.build', 'call.listen']) {
    const choice = resolveAIChoice({ feature, person, team })
    assert.equal(choice.scope, 'builtin', feature)
    assert.equal(choice.connection, null, feature)
  }
  // the same person's own choice still serves the conversation
  assert.equal(resolveAIChoice({ feature: 'chat', person, team }).ref, 'me:mine')

  // through the request path: an own `use` row set for chat and the default, and still the server's model answers
  const keys = []
  const uses = new Map()
  const match = (owner) => (doc) => doc.ownerType === owner.type && doc.ownerId === owner.id
  const store = {
    async listConnections(owner) { return keys.filter(match(owner)).map((doc) => ({ ...doc })) },
    async saveConnection(owner, doc) { keys.push({ ...doc, ownerType: owner.type, ownerId: owner.id }) },
    async removeConnection() {},
    async getUse(owner) { return uses.get(`${owner.type}:${owner.id}`) || { use: {} } },
    async setUse(owner, value) { uses.set(`${owner.type}:${owner.id}`, value) },
  }
  const ai = createAISettings({
    store, master: loadMasterKey({ SLATEBOX_KEY_ENCRYPTION_KEY: randomBytes(32).toString('base64') }), settings: { public: { env: 'selfhost' } }, hosted: false,
    loadUser: async (id) => ({ _id: id }), isAdmin: async () => false, isTeamAdmin: async () => false, check: async () => ({ ok: true }),
  })
  await ai.update('ana', { level: 'me', connections: [{ name: 'mine', type: 'openai-compatible', baseUrl: 'https://mine.example.com/v1', model: 'mine-1', apiKey: 'own-key-value-123' }], use: { default: 'me:mine', chat: 'me:mine' } })
  const snapshot = snap({ bindings: [bind('chat', 'model', 'meta:muse-spark-1.3'), bind('call.listen', 'model', 'deepgram-live:nova-3')], keys: { meta: { id: 'k1', keyFingerprint: 'fp-meta' }, 'deepgram-live': { id: 'k2', keyFingerprint: 'fp-dg' } } })
  ai.setRouteSource(async ({ surface: s }) => resolveModel(snapshot, { surface: s }))
  ai.setKeySource({ keyFor: async (provider) => ({ apiKey: `server-key-for-${provider}` }), hasKey: async () => true })
  assert.equal((await ai.resolveFor({ userId: 'ana', feature: 'chat' })).ref, 'me:mine', 'their own choice serves the conversation')
  const build = await ai.resolveFor({ userId: 'ana', feature: 'call-build' })
  assert.equal(build.own, false)
  assert.equal(build.scope, 'server')
  assert.equal(build.connection.model, 'muse-spark-1.3', 'building follows the conversation\'s binding, never their own')
  assert.equal(build.connection.apiKey, 'server-key-for-meta')
  const listen = await ai.resolveFor({ userId: 'ana', feature: 'call-listen' })
  assert.equal(listen.own, false)
  assert.equal(listen.connection.model, 'nova-3')
  assert.equal(listen.connection.protocol, 'deepgram-listen')
  assert.deepEqual(listen.connection.auth, { style: 'header', name: 'Authorization', prefix: 'Token ' })
  assert.equal(listen.connection.apiKey, 'server-key-for-deepgram-live')
  assert.equal(listen.gap, undefined)
  // the person's own AI settings page never lists them
  const view = await ai.view('ana')
  assert.ok(!view.surfaces.some((s) => s.id.startsWith('call.')))
  assert.ok(!Object.keys(view.effective).some((id) => id.startsWith('call.')))
})

test('listening never falls to the default or a voice model; unset, it uses the Deepgram key under Services, and only with a key', async () => {
  const withDefault = snap({ bindings: [bind('default', 'model', 'meta:muse-spark-1.3'), bind('voice', 'model', 'openai-realtime:gpt-realtime-2.1')] })
  const none = resolveModel(withDefault, { surface: 'call.listen' })
  assert.equal(none.enabled, true)
  assert.equal(none.source, 'unset')
  assert.equal(none.route, null, 'no default, no built-in default, no voice model')
  assert.equal(resolveModel(withDefault, { surface: 'call-listen' }).route, null)
  // the Services key: Deepgram's live API, with the model saved beside the key (else the preset's first)
  const keyed = snap({ bindings: [bind('default', 'model', 'meta:muse-spark-1.3')], keys: { deepgram: { id: 'aux1', keyFingerprint: 'fp-aux' } } })
  const aux = resolveModel(keyed, { surface: 'call.listen' })
  assert.equal(aux.source, 'service')
  assert.equal(aux.route.provider, 'deepgram')
  assert.equal(aux.route.protocol, 'deepgram-listen')
  assert.equal(aux.route.baseUrl, 'wss://api.deepgram.com/v1/listen')
  assert.equal(aux.route.defaultModel, 'nova-3')
  assert.equal(aux.route.keyFingerprint, 'fp-aux')
  assert.equal(aux.route.aux, true)
  assert.equal(DEEPGRAM_LISTEN_ROUTE.model, null)
  // a binding wins over the Services key, and turning the part off wins over both
  const bound = snap({ bindings: [bind('call.listen', 'model', 'openai-transcribe:gpt-4o-transcribe')], keys: { deepgram: { id: 'aux1' } } })
  assert.equal(resolveModel(bound, { surface: 'call.listen' }).route.model, 'gpt-4o-transcribe')
  const off = snap({ bindings: [bind('call.listen', 'off')], keys: { deepgram: { id: 'aux1' } } })
  assert.equal(resolveModel(off, { surface: 'call.listen' }).enabled, false)
  // building a slate follows the conversation, then the default, like any text part
  assert.equal(resolveModel(withDefault, { surface: 'call.build' }).source, 'default')
  assert.equal(resolveModel(snap({ bindings: [bind('chat', 'model', 'meta:muse-ember-1.0')] }), { surface: 'call-recap' }).followed, 'chat')

  // opened for a session: the Services key and the model saved beside it, or the preset's first
  const ai = createAISettings({
    store: { listConnections: async () => [], getUse: async () => ({ use: {} }) },
    master: null, settings: { public: { env: 'selfhost' } }, hosted: false,
    loadUser: async (id) => ({ _id: id }), isAdmin: async () => false, isTeamAdmin: async () => false, check: async () => ({ ok: true }),
  })
  ai.setRouteSource(async ({ surface: s }) => resolveModel(keyed, { surface: s }))
  let saved = { apiKey: 'dg-services-key-1', model: 'nova-3-meeting' }
  ai.setKeySource({ keyFor: async (provider) => (provider === 'deepgram' ? saved : { error: 'no key' }), hasKey: async () => true })
  const opened = await ai.resolveFor({ userId: 'ana', feature: 'call-listen', forRequest: true })
  assert.equal(opened.ref, 'service:deepgram')
  assert.equal(opened.connection.apiKey, 'dg-services-key-1')
  assert.equal(opened.connection.model, 'nova-3-meeting')
  assert.equal(opened.connection.protocol, 'deepgram-listen')
  saved = { apiKey: 'dg-services-key-1', model: null }
  assert.equal((await ai.resolveFor({ userId: 'ana', feature: 'call-listen' })).connection.model, 'nova-3')
  // the key revoked between the snapshot and the session: no connection, and why
  saved = { error: 'Deepgram has no active key.' }
  const gone = await ai.resolveFor({ userId: 'ana', feature: 'call-listen' })
  assert.equal(gone.connection, null)
  assert.match(gone.error, /no active key/)
  // the Services row's key takes the listening model beside it
  assert.equal(BUILTIN_PROVIDERS.deepgram.modelLabel, 'Listening model (for example nova-3)')
  assert.equal(BUILTIN_PROVIDERS.deepgram.modelOptional, true, 'huddle transcription still needs no model')
})

test('AI control\'s Bindings tab: Listening to calls offers only listening models, Building a slate only text models, in words', () => {
  const providers = [
    { id: 'meta', label: 'Meta (Muse)', status: 'active' },
    { id: 'deepgram-live', label: 'Deepgram (listening to calls)', status: 'active' },
    { id: 'deepgram', label: 'Deepgram (call transcription)', aux: true, status: 'active' },
  ]
  const groups = (needs) => choiceGroups({ providers, models: MODELS.filter((m) => m.provider !== 'openai-transcribe' && m.provider !== 'openai-realtime'), needs })
  const listenItems = groups(['listen']).flatMap((g) => g.items)
  assert.deepEqual(listenItems.filter((i) => !i.disabled).map((i) => i.value), ['deepgram-live:nova-3'])
  assert.equal(listenItems.find((i) => i.value === 'meta:muse-ember-1.0').reason, 'cannot turn speech into text')
  const buildItems = groups(['tools']).flatMap((g) => g.items)
  assert.equal(buildItems.find((i) => i.value === 'deepgram-live:nova-3').reason, 'only turns speech into text')
  assert.equal(buildItems.find((i) => i.value === 'meta:muse-spark-1.3').disabled, false)
  // where it comes from, and what "Use the default" means for a listen part
  assert.equal(sourceText({ source: 'service' }), 'The Deepgram key under Services')
  assert.equal(sourceText({ source: 'unset' }), 'Nothing set')
  const row = (resolved) => ({ surface: 'call.listen', follows: null, needs: ['listen'], binding: { use: 'default' }, resolved })
  assert.equal(defaultChoiceText(row({ source: 'service', route: DEEPGRAM_LISTEN_ROUTE })), 'Use the default (the Deepgram key under Services)')
  assert.equal(defaultChoiceText(row({ source: 'unset', route: null })), 'Use the default (nothing: add a Deepgram key under Services, or choose a listening model)')
  // the Models tab: a listening provider's model is priced per minute heard and listens only
  assert.deepEqual([...PAGE_LISTEN_PROTOCOLS], [...LISTEN_PROTOCOLS], 'the page knows the same listening protocols as the server')
  assert.equal(listensFor([{ id: 'deepgram-live', protocol: 'deepgram-listen' }, { id: 'meta', protocol: 'openai-chat' }], 'deepgram-live'), true)
  assert.equal(listensFor([{ id: 'meta', protocol: 'openai-chat' }], 'meta'), false)
  assert.equal(priceText({ prices: { perMinute: 0.0077 } }), '$0.0077 per minute heard')
  assert.equal(capsText({ listen: true }), 'listens (speech to text)')
})
