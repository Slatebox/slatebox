// The install's signed requests to Slatebox Cloud Connect. Every request is outbound https from this
// server (it works behind NAT: Cloud never opens a connection here) and carries a fresh assertion
// (identity.mjs mint: 60 s, bound to the method, the URL and the exact body) as its bearer; Cloud
// keeps no secret of ours to check it with, only the public key. Errors are the move's CloudError
// (selfhost-options/cloud-client.mjs) with Cloud's code and words, and its reach() words when Cloud
// can't be reached. A refusal saying this server was removed (install_revoked) is told to onRevoked
// first, so the install wipes its keys whatever the caller does next. MIT, pure.
import { CONNECT_ERRORS } from '../../imports/api/common/connect-protocol.mjs'

/**
 * @param {object} deps
 * @param {ReturnType<import('../selfhost-options/cloud-client.mjs').createCloudClient>} deps.cloud
 * @param {() => Promise<{ installId: string, identity: ReturnType<import('./identity.mjs').openIdentity> } | null>} deps.current
 * @param {(error: Error) => Promise<void>} [deps.onRevoked]
 */
export function createConnectClient({ cloud, current, onRevoked = async () => {} }) {
  async function call(method, path, json) {
    const paired = await current()
    if (!paired) throw Object.assign(new Error('This server is not paired with Slatebox Cloud.'), { code: 'not_paired', status: 409 })
    const body = json === undefined ? '' : JSON.stringify(json)
    const htu = new URL(path, cloud.origin).href
    const bearer = paired.identity.mint({ installId: paired.installId, htm: method, htu, body, audience: cloud.origin })
    try {
      const { data } = await cloud.send(path, { method, bearer, ...(json !== undefined && { body, headers: { 'content-type': 'application/json' } }) })
      return data
    } catch (error) {
      if (error?.code === CONNECT_ERRORS.install_revoked) await onRevoked(error).catch(() => {})
      throw error
    }
  }
  /** The bearer for a request another client sends (the model relay's openai-chat adapter): no body hash. */
  async function bearerFor(method, path) {
    const paired = await current()
    if (!paired) return null
    return paired.identity.mint({ installId: paired.installId, htm: method, htu: new URL(path, cloud.origin).href, body: null, audience: cloud.origin })
  }
  return {
    origin: cloud.origin,
    call,
    bearerFor,
    get: (path) => call('GET', path),
    post: (path, json = {}) => call('POST', path, json),
    del: (path) => call('DELETE', path),
  }
}
