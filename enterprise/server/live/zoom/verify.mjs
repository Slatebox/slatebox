// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Everything Zoom calls is checked before it is read. Zoom signs each webhook with the app's secret
// token (Admin › AI control › Integration apps › Zoom › Webhook secret token, stored sealed as
// oauthApps.zoom.webhookSecret, or settings.connectors.oauthApps.zoom.webhookSecret, never shown back):
//   x-zm-signature          v0=HMAC-SHA256(secret, "v0:" + x-zm-request-timestamp + ":" + raw body), hex
//   x-zm-request-timestamp  seconds; one more than five minutes from now is refused (no replay)
// The signature is over the exact bytes Zoom sent (express.json skips /integrations/zoom/:
// web/app/server/raw-body-paths.mjs), never JSON parsed and written again. Zoom checks the address
// once with endpoint.url_validation: the answer is { plainToken, encryptedToken } where
// encryptedToken is HMAC-SHA256(secret, plainToken), hex. Pure.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

export const ZOOM_VERIFY_LIMITS = Object.freeze({ skewSeconds: 300, maxBytes: 256 * 1024, plainToken: 256 })

const same = (a, b) => {
  const x = Buffer.from(String(a))
  const y = Buffer.from(String(b))
  return x.length === y.length && timingSafeEqual(x, y)
}

/** Zoom's signature for a body at a timestamp (what a test, or Zoom, sends). */
export const zoomSignatureOf = (secret, timestamp, raw) =>
  'v0=' + createHmac('sha256', secret).update(`v0:${timestamp}:`).update(Buffer.isBuffer(raw) ? raw : Buffer.from(String(raw))).digest('hex')

/** Whether this request is Zoom's: the right signature over this exact body, made in the last five minutes. */
export function verifyZoomRequest({ secret, timestamp, signature, raw, now = Date.now() }) {
  if (typeof secret !== 'string' || !secret) return false
  if (typeof timestamp !== 'string' || !/^\d{1,13}$/.test(timestamp)) return false
  // Zoom sends seconds; a value in milliseconds is read as such
  const seconds = timestamp.length > 11 ? Math.floor(Number(timestamp) / 1000) : Number(timestamp)
  if (Math.abs(Math.floor(now / 1000) - seconds) > ZOOM_VERIFY_LIMITS.skewSeconds) return false
  if (typeof signature !== 'string' || !/^v0=[0-9a-f]{64}$/.test(signature)) return false
  return same(zoomSignatureOf(secret, timestamp, raw), signature)
}

/** endpoint.url_validation's answer. → { plainToken, encryptedToken } | null (no token, or not one Zoom would send) */
export function urlValidationAnswer(secret, plainToken) {
  if (typeof secret !== 'string' || !secret) return null
  if (typeof plainToken !== 'string' || !plainToken || plainToken.length > ZOOM_VERIFY_LIMITS.plainToken || !/^[\x21-\x7e]+$/.test(plainToken)) return null
  return { plainToken, encryptedToken: createHmac('sha256', secret).update(plainToken).digest('hex') }
}

const header = (req, name) => (typeof req.get === 'function' ? req.get(name) : req.headers?.[name.toLowerCase()]) || null

/** The signature headers of a request. */
export const zoomHeaders = (req) => ({ timestamp: header(req, 'x-zm-request-timestamp'), signature: header(req, 'x-zm-signature') })

/**
 * An event's id for handling it once: Zoom sends no id, so the event, its time and the fields that
 * name what it is about, hashed (a retry of the same event has the same id).
 */
export function zoomEventId(body) {
  const p = body?.payload || {}
  const o = p.object || {}
  const parts = [body?.event, body?.event_ts, p.meeting_uuid ?? o.uuid, p.rtms_stream_id, p.user_id, p.account_id, p.deauthorization_time]
  return createHash('sha256').update(parts.map((x) => (x === undefined || x === null ? '' : String(x))).join('\n')).digest('hex')
}
