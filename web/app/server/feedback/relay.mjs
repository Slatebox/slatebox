// A self-hosted server's one outgoing message: feedback a person chose to send to Slatebox
// ("Send to Slatebox" in the dialog, or an agent's feedback.send with to: 'slatebox' the person agreed
// to). Never anything else, never on its own, and never while the server's admin has turned it off
// (core.mjs checks that before it calls send).
//
// What goes, and nothing more (core.mjs relayPayload): the text, its kind, the contact address only
// when the person ticked "OK to contact me", the screenshot only when they attached it, the app's
// version and build, the browser's name and the page kind, and, while this install is registered
// (server/installs/registration-local.mjs), its install id with a proof signed by its removal token.
// Never a slate id, a user id, a host name, a team name or an address.
//
// Pure: the Meteor glue hands in fetch and the registration row.
import { createHmac } from 'node:crypto'
import { CENTRAL_ORIGIN, FEEDBACK_WORDS, INTAKE_PATH, proofMessage } from '../../imports/api/common/feedback.mjs'
import { FeedbackError, sha256 } from './core.mjs'

export const RELAY_TIMEOUT_MS = 15_000
export const RELAY_FIELDS = Object.freeze(['v', 'kind', 'text', 'contact', 'screenshot', 'app', 'browser', 'page', 'install'])

/** The install's part of the message, signed, while it is registered; else null. */
export function installProof(registration, text, ts) {
  if (registration?.state !== 'registered' || typeof registration.installId !== 'string' || typeof registration.removeToken !== 'string' || !registration.removeToken) return null
  const proof = createHmac('sha256', registration.removeToken).update(proofMessage(registration.installId, ts, sha256(text))).digest('base64url')
  return { id: registration.installId, ts, proof }
}

/**
 * @param {object} o
 * @param {typeof fetch} o.fetch
 * @param {() => Promise<object|null>} o.registration  the installRegistration row (registration-local.mjs)
 * @param {string} o.version   this server's release (release.json)
 * @param {string} [o.origin]  Slatebox Cloud
 */
export function createRelay({ fetch, registration, version, origin = CENTRAL_ORIGIN, timeoutMs = RELAY_TIMEOUT_MS, now = Date.now }) {
  const unreachable = () => new FeedbackError(503, 'unreachable', FEEDBACK_WORDS.unreachable)
  return {
    async send(payload) {
      const body = {}
      for (const key of RELAY_FIELDS) body[key] = payload[key] ?? null
      body.install = installProof(await registration().catch(() => null), body.text, now())
      let res
      try {
        res = await fetch(String(origin).replace(/\/$/, '') + INTAKE_PATH, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'user-agent': `Slatebox/${version || 'unknown'} (self-hosted)` },
          body: JSON.stringify(body),
          redirect: 'error',
          credentials: 'omit',
          signal: AbortSignal.timeout(timeoutMs),
        })
      } catch {
        throw unreachable()
      }
      let answer = null
      try {
        answer = await res.json()
      } catch {
        answer = null
      }
      if (res.status === 201 && answer?.ok && typeof answer.id === 'string') return { id: answer.id }
      if (res.status === 429) throw new FeedbackError(429, 'rate_limited', 'Slatebox has had a lot of feedback from this server today. Try again later, or send it to your admin.', { retryAfter: Number(answer?.retryAfter) || 3600 })
      if (res.status === 400 || res.status === 413) throw new FeedbackError(400, 'invalid', 'Slatebox could not take this feedback. Shorten it, or leave the picture out, and send it again.')
      throw unreachable()
    },
  }
}
