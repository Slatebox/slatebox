import { createHmac, timingSafeEqual } from 'node:crypto'

// Mailgun event webhooks only. The short-lived token is consumed once across all replicas.
// Never trust the event payload as a source of message content or as an instruction to send.
export function mailgunEvent(payload, signingKey, now = Date.now()) {
  const { token, timestamp, signature } = payload?.signature || {}
  if (!signingKey || typeof token !== 'string' || !/^[\w-]{16,120}$/.test(token) ||
      typeof timestamp !== 'string' || !/^\d{10}$/.test(timestamp) || Math.abs(now - Number(timestamp) * 1000) > 15 * 60000 ||
      typeof signature !== 'string' || !/^[\da-f]{64}$/i.test(signature)) return null
  const expected = createHmac('sha256', signingKey).update(timestamp + token).digest()
  if (!timingSafeEqual(expected, Buffer.from(signature, 'hex'))) return null
  const event = payload['event-data']
  const message = event?.message?.headers?.['message-id']
  const recipient = event?.recipient
  const status = event?.event === 'delivered' ? 'delivered' : event?.event === 'complained' ? 'complained' :
    event?.event === 'failed' ? (event.severity === 'permanent' ? 'bounced' : 'deferred') : null
  if (!status || typeof message !== 'string' || message.length > 255 || typeof recipient !== 'string' ||
    recipient.length > 320 || typeof event.timestamp !== 'number' || !Number.isFinite(event.timestamp) ||
    event.timestamp * 1000 > now + 60000 || event.timestamp < 1) return null
  return { token, message: message.replace(/[<>]/g, ''), recipient: recipient.toLowerCase(), status, at: Math.round(event.timestamp * 1000) }
}
