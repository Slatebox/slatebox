'use strict'

const crypto = require('node:crypto')

// Slatebox signs every delivery: Slatebox-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256(secret, t + "." + body)>
// (docs/webhooks.md), with a second v1 for a day after the secret is rotated.
const SIGNATURE = 'slatebox-signature'

function headerOf(headers, name) {
  for (const [key, value] of Object.entries(headers || {})) {
    // Zapier passes a hook's headers with an "Http-" prefix.
    if (key.toLowerCase().replace(/^http-/, '') === name) return Array.isArray(value) ? value[0] : value
  }
  return null
}

/** Whether a raw body carries a valid Slatebox signature made with secret. */
function signedBy(secret, header, body) {
  if (typeof header !== 'string' || typeof body !== 'string') return false
  const parts = header.split(',').map((part) => part.trim())
  const t = parts.find((part) => part.startsWith('t='))?.slice(2)
  if (!t || !/^\d+$/.test(t)) return false
  const expected = crypto.createHmac('sha256', secret).update(`${t}.${body}`).digest()
  return parts
    .filter((part) => part.startsWith('v1='))
    .some((part) => {
      const given = Buffer.from(part.slice(3), 'hex')
      return given.length === expected.length && crypto.timingSafeEqual(given, expected)
    })
}

module.exports = { SIGNATURE, headerOf, signedBy }
