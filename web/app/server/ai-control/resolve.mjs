// The one resolver: which model answers a part of Slatebox, from a snapshot. Pure, so the request
// path, the admin pages and the tests all run the same code.
//
// Order, first match wins:
//   1. AI turned off for everyone (the global switch);
//   2. the part's own binding: a model, or turned off;
//   3. the binding of the part it follows, and so on up (workshop follows chat), but not default;
//   4. Generating images with nothing set: the built-in Stability image service (Ember cannot draw);
//   5. the default binding ("Everything not set");
//   6. the built-in default: Meta Muse Ember (provider-presets.mjs BUILTIN_DEFAULT).
// A voice part (catalogue needs voice) stops after 3: it never falls to the default or the built-in
// default, which answer in text. Unset all the way up, it has no server model (source 'unset',
// route null), and only a person's or team's own voice connection can serve it.
// A listen part (catalogue needs listen: Slatebox Live's call.listen) stops after 3 too. Unset, it
// uses the Deepgram key saved under Services (source 'service', DEEPGRAM_LISTEN_ROUTE: the key and
// the model beside it are opened per session, ai-settings-core.mjs serverRoute); with no such key it
// has no server model (source 'unset'). It never falls to a text or voice model, and people's and
// teams' own connections never serve it (catalogue useKey false).
// A person's or team's own AI (Cloud and self-hosted alike, ai-settings-core.mjs) comes before 2 to
// 6 for them, and never before 1 or a part an administrator turned off.
//
// The request path keeps its own sensible values (no administrator knobs): a 90 second time limit,
// 2 retries for a failing service, 3 tries for an answer of the right shape, the provider's tool
// choice, and the call site's temperature and answer size.
import { followChain, isListenSurface, isVoiceSurface, surface as surfaceById, surfaceForRequest } from './catalogue.mjs'
import { EMPTY_SNAPSHOT, modelId, parsePromptRef } from './snapshot.mjs'
import { BUILTIN_DEFAULT, PROVIDER_PRESETS, providerFromPreset } from './provider-presets.mjs'
import { isListenProtocol } from './providers.mjs'

export { BUILTIN_DEFAULT }

/** What every request keeps, with no administrator setting for it. */
export const CODE_LIMITS = Object.freeze({ timeoutMs: 90000, infraRetries: 2, shapeRetries: 3 })

/** The built-in image service generated pictures use while nothing is set for them. */
export const STABILITY_ROUTE = Object.freeze({ provider: 'stability', model: 'stable-diffusion-v1-6', label: 'Stability AI (built in)', aux: true })

// The listening preset the Services key speaks (Deepgram's live API), for the route below.
const DEEPGRAM_LIVE = PROVIDER_PRESETS['deepgram-live']

/**
 * Listening to calls with nothing set: the Deepgram key saved under AI control › Services (the one
 * huddle transcription uses). model is the one saved beside the key, else defaultModel (the preset's
 * first suggestion); both are filled in when the key is opened for a session.
 */
export const DEEPGRAM_LISTEN_ROUTE = Object.freeze({
  provider: 'deepgram', providerLabel: 'Deepgram (call transcription)', preset: DEEPGRAM_LIVE.id, model: null,
  defaultModel: DEEPGRAM_LIVE.models[0].model, modelId: null, label: 'Deepgram (the key under Services)',
  protocol: DEEPGRAM_LIVE.protocol, baseUrl: DEEPGRAM_LIVE.baseUrl, auth: DEEPGRAM_LIVE.auth, toolChoice: 'auto',
  capabilities: Object.freeze({ listen: true }), prices: DEEPGRAM_LIVE.models[0].prices, maxOutput: null, keyFingerprint: null, aux: true,
})

/** A surface id, or a request feature (lane-chat -> workshop), to its surface id; null for built-in-only paths. */
export function toSurface(name) {
  const at = surfaceById(name)
  if (at) return at.builtinOnly ? null : at.id
  return surfaceForRequest(name)
}

/** The provider the built-in default uses: a stored provider made from the Meta preset, else the preset itself. */
export function builtinProvider(snapshot) {
  const stored = Object.values(snapshot?.providers || {}).filter((p) => p.preset === BUILTIN_DEFAULT.preset && p.status !== 'archived')
  const chosen = stored.find((p) => p._id === BUILTIN_DEFAULT.preset) || stored[0]
  return chosen || providerFromPreset(BUILTIN_DEFAULT.preset)
}

// A model row as the request path reads it (never a key: keys are opened per request).
function routeOf(snapshot, model, provider) {
  const preset = PROVIDER_PRESETS[provider.preset]
  return {
    provider: provider._id, providerLabel: provider.label, preset: provider.preset ?? null,
    model: model.model, modelId: model._id ?? modelId(provider._id, model.model), label: model.label || model.model,
    protocol: provider.protocol, baseUrl: provider.baseUrl, toolChoice: provider.toolChoice || preset?.toolChoice || 'auto',
    capabilities: { ...(model.capabilities || {}) }, prices: model.prices ?? null, maxOutput: model.maxOutput ?? null,
    ...(model.reasoningEffort && { reasoningEffort: model.reasoningEffort }),
    keyFingerprint: snapshot?.keys?.[provider._id]?.keyFingerprint ?? null,
    ...(model.voices && { voices: [...model.voices] }), ...(model.transcriptionModel && { transcriptionModel: model.transcriptionModel }),
    // a listening provider's stream takes its key as the provider says (Deepgram: Authorization: Token …)
    ...(isListenProtocol(provider.protocol) && { auth: provider.auth ?? null }),
  }
}

// A binding's own reasoning effort over its model row's (bindings.mjs): the one part is asked at that effort,
// every other part on the same model keeps the row's.
// A binding's image quality (bindings.mjs) rides on its route the same way: the one part's pictures at that quality.
const withEffort = (route, doc) => (route.error ? route : {
  ...route,
  ...(doc?.reasoningEffort && { reasoningEffort: doc.reasoningEffort }),
  ...(doc?.imageQuality && { imageQuality: doc.imageQuality }),
})

function fromModelId(snapshot, id) {
  const model = snapshot.models[id]
  if (!model) return { error: `The model ${id} is no longer in Admin → AI control.` }
  const provider = snapshot.providers[model.provider]
  if (!provider || provider.status === 'archived') return { error: `The provider of ${model.label || model.model} is no longer in Admin → AI control.` }
  return routeOf(snapshot, model, provider)
}

function builtinRoute(snapshot) {
  const provider = builtinProvider(snapshot)
  const stored = snapshot.models[modelId(provider._id, BUILTIN_DEFAULT.model)]
  const suggestion = PROVIDER_PRESETS[BUILTIN_DEFAULT.preset].models.find((m) => m.model === BUILTIN_DEFAULT.model)
  const model = stored || { _id: modelId(provider._id, BUILTIN_DEFAULT.model), model: BUILTIN_DEFAULT.model, label: suggestion?.label, capabilities: suggestion?.capabilities, prices: suggestion?.prices }
  return routeOf(snapshot, model, provider)
}

/**
 * The route of one part of Slatebox.
 * → { surface, builtinOnly, enabled, disabledMessage, disabledBy, source, followed, route }
 *   (+ fallbackModelId, fallbackRoute when the binding names a usable fallback model)
 *   source: 'off-global' | 'off' | 'part' | 'followed' | 'stability' | 'default' | 'builtin' | 'unset' (a voice or listen part with nothing bound)
 *           | 'service' (a listen part on the Deepgram key under Services)
 *   route: { provider, providerLabel, preset, model, modelId, label, protocol, baseUrl, toolChoice,
 *            capabilities, prices, maxOutput, keyFingerprint, voice (a voice part's binding: its voice, or null),
 *            voices?, transcriptionModel? } | { error } | STABILITY_ROUTE | null
 */
export function resolveModel(snapshot, { surface } = {}) {
  const snap = snapshot || EMPTY_SNAPSHOT
  const id = toSurface(surface)
  const global = snap.state
  const off = global?.aiEnabled === false
  const offMessage = global?.aiDisabledMessage || 'AI is turned off on this server by its administrator.'
  if (id === null) {
    return { surface, builtinOnly: true, enabled: !off, disabledMessage: off ? offMessage : null, disabledBy: null, source: off ? 'off-global' : 'builtin', followed: null, route: null }
  }
  const base = { surface: id, builtinOnly: false, disabledBy: null, followed: null }
  if (off) return { ...base, enabled: false, disabledMessage: offMessage, source: 'off-global', route: null }
  for (const sid of followChain(id)) {
    if (sid === 'default') break
    const doc = snap.bindings[sid]
    if (!doc) continue
    const followed = sid === id ? null : sid
    if (doc.use === 'off') {
      return { ...base, enabled: false, disabledMessage: `${surfaceById(sid)?.title || sid} is turned off by your administrator.`, disabledBy: followed, source: 'off', followed, route: null }
    }
    const route = withEffort(fromModelId(snap, doc.model), doc)
    const voiced = isVoiceSurface(id) && !route.error ? { ...route, voice: doc.voice ?? null } : route
    // the binding's own fallback model (bindings.mjs), asked once when this route fails (req.js); a fallback that is
    // gone or unusable now is simply not offered
    // asked at the binding's fallbackReasoningEffort when it names one (the part's own effort never carries over)
    const second = doc.fallback ? fromModelId(snap, doc.fallback) : null
    const fallbackRoute = second && !second.error && doc.fallbackReasoningEffort ? { ...second, reasoningEffort: doc.fallbackReasoningEffort } : second
    const fallback = second && !second.error ? { fallbackModelId: doc.fallback, fallbackRoute } : {}
    return { ...base, enabled: true, disabledMessage: null, source: followed ? 'followed' : 'part', followed, route: voiced, ...fallback }
  }
  if (isVoiceSurface(id)) return { ...base, enabled: true, disabledMessage: null, source: 'unset', route: null }
  if (isListenSurface(id)) {
    const key = snap.keys?.[DEEPGRAM_LISTEN_ROUTE.provider]
    if (!key) return { ...base, enabled: true, disabledMessage: null, source: 'unset', route: null }
    return { ...base, enabled: true, disabledMessage: null, source: 'service', route: { ...DEEPGRAM_LISTEN_ROUTE, keyFingerprint: key.keyFingerprint ?? null } }
  }
  if (followChain(id).includes('images')) return { ...base, enabled: true, disabledMessage: null, source: 'stability', route: STABILITY_ROUTE }
  const fallback = snap.bindings.default
  if (fallback?.use === 'model') return { ...base, enabled: true, disabledMessage: null, source: 'default', route: withEffort(fromModelId(snap, fallback.model), fallback) }
  return { ...base, enabled: true, disabledMessage: null, source: 'builtin', route: builtinRoute(snap) }
}

/** A part's fallback route (its binding's, or the binding it follows): for the one retry after it fails. → route | null */
export function fallbackRouteOf(snapshot, surface) {
  return resolveModel(snapshot, { surface }).fallbackRoute ?? null
}

/** The default route ("Everything not set"), for the one retry after a failing service. */
export function defaultRoute(snapshot) {
  const snap = snapshot || EMPTY_SNAPSHOT
  const fallback = snap.bindings.default
  return fallback?.use === 'model' ? withEffort(fromModelId(snap, fallback.model), fallback) : builtinRoute(snap)
}

/**
 * The text a prompt is served with: its published version, or null (the caller uses the built-in
 * text). prompt: the registry row { id, surface, slot }.
 * → { id, version, body, variables, source: 'published' } | null
 */
export function promptFor(snapshot, prompt, codePrompts = {}) {
  if (!snapshot || !prompt) return null
  const found = resolvePromptRef(snapshot, prompt.id, codePrompts)
  return found && found.version > 0 ? found : null
}

export function resolvePromptRef(snapshot, ref, codePrompts) {
  const pin = parsePromptRef(ref)
  if (!pin) return null
  const head = snapshot.prompts?.[pin.id]
  const code = codePrompts?.[pin.id] ?? null
  const version = pin.version ?? head?.labels?.published ?? null
  const stored = version ? snapshot.promptVersions?.[`${pin.id}@${version}`] : null
  if (stored) return { id: pin.id, version, body: stored.body, variables: stored.variables ?? null, source: 'published' }
  if (code) return { id: pin.id, version: 0, body: code.body, variables: code.variables ?? null, source: 'code' }
  return null
}
