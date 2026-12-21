// What the app tells the collaboration relay about the room tokens it issued (the relay's side:
// Slatebox/y-websocket src/auth/accessControl.js). One POST to the relay's own address, signed:
//
//   controlKey = HKDF-SHA256(ikm = the org's secretKey, salt 'slatebox-relay', info 'access-control-v1', 32 bytes)
//   message    = base64url(JSON {v: 1, p: 'access', pk, iat, exp, n, e?, ends?, renews?}) + '.' + base64url(HMAC-SHA256(controlKey, payload))
//
// e: the environment this server runs in (relay-token.mjs environmentOf); the message is about its tokens only.
// The key comes from the key pair the relay already holds, under its own purpose: a room token is
// never a control message, nor the other way round.
//   ends:   [{ n, room, role: 'none' | 'read', until }]   the token with nonce n gives this from now on
//   renews: [{ n, room, to, role, s, exp }]               the connection of token n carries on with token `to`
// A relay that does not know these messages answers as it does any request, without `control: 1`.
import { createHmac, hkdfSync, randomBytes } from 'node:crypto'
import { environmentOf } from './relay-token.mjs'

export const CONTROL_TTL_SECONDS = 30
const TIMEOUT_MS = 3000
// what a relay that knows no messages answers to any request
const OLD_RELAY = 'SB Websocket Server'

const controlKey = (secretKey) =>
  Buffer.from(hkdfSync('sha256', Buffer.from(secretKey, 'utf8'), Buffer.from('slatebox-relay', 'utf8'), Buffer.from('access-control-v1', 'utf8'), 32))

export function signControlMessage({ publicKey, secretKey, now = Date.now(), ends = [], renews = [], env = null }) {
  const iat = Math.floor(now / 1000)
  const payload = Buffer.from(JSON.stringify({
    v: 1, p: 'access', pk: publicKey, iat, exp: iat + CONTROL_TTL_SECONDS, n: randomBytes(12).toString('base64url'),
    ...(env && { e: env }), ...(ends.length && { ends }), ...(renews.length && { renews }),
  })).toString('base64url')
  return `${payload}.${createHmac('sha256', controlKey(secretKey)).update(payload).digest('base64url')}`
}

/**
 * Where the relay takes messages: an address inside the network (SLATEBOX_RELAY_CONTROL_URL, which compose.yaml sets, or
 * settings.relay.controlUrl), else the browsers' own.
 */
export function controlUrl(settings, env = process.env) {
  const given = env.SLATEBOX_RELAY_CONTROL_URL || settings?.relay?.controlUrl || settings?.public?.wsUrl
  if (typeof given !== 'string' || !given) return null
  try {
    const url = new URL(given)
    if (url.protocol === 'ws:') url.protocol = 'http:'
    else if (url.protocol === 'wss:') url.protocol = 'https:'
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href.replace(/\/+$/, '') : null
  } catch {
    return null
  }
}

// compose.yaml's name for the relay, in the network it shares with the app
const COMPOSE_RELAY = 'http://collab:3000'

/**
 * The addresses to try, in order. The one that is set stands alone. A self-hosted install where none is set (its
 * compose.yaml is from before the setting) has the browsers' address, which often means nothing inside the app's
 * container, and then the relay's own name in the Compose network.
 */
export function controlUrls(settings, env = process.env) {
  const first = controlUrl(settings, env)
  const given = env.SLATEBOX_RELAY_CONTROL_URL || settings?.relay?.controlUrl
  return [...new Set([first, !given && settings?.public?.env === 'selfhost' ? COMPOSE_RELAY : null].filter(Boolean))]
}

/**
 * post({ room, ends, renews }) -> 'ok', 'old' (a relay that does not take these messages), 'unknown' (not a relay) or 'failed'.
 * settings(): the server's settings. A room's messages go to the room's own path, as its sockets do.
 */
export function createRelayControl({ settings, fetchFn = fetch, now = Date.now, timeoutMs = TIMEOUT_MS, env = process.env }) {
  // the address that took a message last: tried first
  let good = null
  return async function post(message = {}) {
    const current = settings() || {}
    const { publicKey, secretKey } = current.slateboxAPI ?? {}
    if (!publicKey || !secretKey) return 'unknown'
    const urls = controlUrls(current, env)
    const answers = []
    for (const base of urls.includes(good) ? [good, ...urls.filter((url) => url !== good)] : urls) {
      const answer = await postTo(base, current, message) // eslint-disable-line no-await-in-loop
      if (answer === 'ok') { good = base; return answer }
      answers.push(answer)
    }
    return ['old', 'failed'].find((answer) => answers.includes(answer)) ?? 'unknown'
  }
  async function postTo(base, current, { room = null, ends = [], renews = [] }) {
    const { publicKey, secretKey } = current.slateboxAPI
    try {
      const answer = await fetchFn(`${base}/${room ? encodeURIComponent(room) : ''}`, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: signControlMessage({ publicKey, secretKey, now: now(), ends, renews, env: environmentOf(current) }),
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      })
      const said = await answer.text()
      if (answer.status >= 500) return 'failed'
      let body = null
      try { body = JSON.parse(said) } catch { return said.startsWith(OLD_RELAY) ? 'old' : 'unknown' }
      if (body?.control === 1 && body.ok === true) return 'ok'
      // it knows these messages and did not take this one (its clock, its key)
      return body?.ok === false ? 'failed' : 'unknown'
    } catch {
      return 'failed'
    }
  }
}
