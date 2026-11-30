// The model relay as a provider on this install: Slatebox Cloud's agent models, paid by the paired
// Cloud team, reached with the openai-chat protocol the install already speaks. Its "key" is not a
// key: a fresh 60-second assertion signed by this server (identity.mjs) for each request, so nothing
// secret is stored for it. Offered only while this server is paired and the models service is on
// (pairing.serviceOn('models')); each binding to it keeps a fallback to one of the server's own
// providers, used when Cloud can't be reached or the team's allowance is used up. MIT, pure.
import { CONNECT_PATHS, CONNECT_SURFACES, RELAY_MODEL_PREFIX } from '../../imports/api/common/connect-protocol.mjs'

export const RELAY_PRESET_ID = 'slatebox-cloud'

/** The provider as AI control reads a preset: a locked address on Cloud, models named by agent feature. */
export function relayPreset(cloudOrigin) {
  return Object.freeze({
    id: RELAY_PRESET_ID,
    label: 'Slatebox Cloud (through your team)',
    protocol: 'openai-chat',
    auth: Object.freeze({ style: 'bearer' }),
    toolChoice: 'named',
    baseUrl: new URL(CONNECT_PATHS.relayBase, cloudOrigin).href,
    baseUrlLocked: true,
    models: Object.freeze(CONNECT_SURFACES.map((surface) => Object.freeze({ model: RELAY_MODEL_PREFIX + surface, label: `Slatebox Cloud: ${surface}`, capabilities: Object.freeze({ tools: true }), prices: null }))),
  })
}

/**
 * The key hook, called for every attempt, retries included (an assertion is used once: Cloud refuses
 * a repeated one): → { apiKey } (a fresh assertion for one relay request) or { error } with the words the
 * agent feature shows, and fallback: true so the binding's fallback provider answers instead.
 */
export function relayKeyHook({ pairing }) {
  return async function keyFor() {
    const running = pairing()
    if (!running || !(await running.serviceOn('models'))) return { error: 'Agent models from Slatebox Cloud are off on this server.', fallback: true }
    const bearer = await running.client.bearerFor('POST', CONNECT_PATHS.relayModels).catch(() => null)
    if (!bearer) return { error: 'This server is not paired with Slatebox Cloud.', fallback: true }
    return { apiKey: bearer }
  }
}

/** Which binding answers a surface: the relay, or the binding's own fallback when the relay can't. */
export function chooseRoute({ relayOn, binding }) {
  if (binding?.preset === RELAY_PRESET_ID && !relayOn) return binding.fallback ? { use: 'fallback', modelId: binding.fallback } : { use: 'off', message: 'This agent feature is not available right now.' }
  return { use: binding?.preset === RELAY_PRESET_ID ? 'relay' : 'own' }
}
