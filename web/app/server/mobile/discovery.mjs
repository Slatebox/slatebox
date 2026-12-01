// How the Slatebox phone app finds and recognizes this server. MIT, pure
// (scripts/mobile-discovery.test.mjs); discovery-meteor.js keeps the key and mounts the routes.
//
//   GET /.well-known/slatebox   { product, edition, version, origin, mobile, relay, install }, no
//       secret in it. install is this server's own Ed25519 public key and its fingerprint (SHA-256 of
//       the 32 raw bytes, base64url). With ?challenge=<16 to 128 url-safe characters> it also signs
//       `slatebox-install-v1\n<origin>\n<challenge>` with that key (challengeSignature), so a phone that
//       pinned the fingerprint at sign-in can tell this install from another server that later answers
//       at the same address (a team address released and claimed by someone else), and sends it no token.
//   GET /mobile                 the page a QR code points to: "Open in Slatebox" with this server's
//       address, and how to type it in. No secret, no sign-in. 404 while phones are off.
import { createHash, createPrivateKey, generateKeyPairSync, sign } from 'node:crypto'
import { open, seal } from '../metering/vault.mjs'

export const DISCOVERY_PATH = '/.well-known/slatebox'
export const MOBILE_PATH = '/mobile'
export const SIGNED_PREFIX = 'slatebox-install-v1'
export const CHALLENGE = /^[A-Za-z0-9_-]{16,128}$/
export const INSTALL_KEY_ID = 'installIdentity'
const OWNER = Object.freeze({ ownerType: 'server', ownerId: 'install-identity', provider: 'identity|sign' })
export const APP_SCHEME = 'com.slatebox.viewer'

const b64u = (buffer) => Buffer.from(buffer).toString('base64url')

/** A new install key, as stored (the private key sealed with the server's key encryption key). */
export function newInstallKey({ master, now = Date.now }) {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const x = publicKey.export({ format: 'jwk' }).x
  return { publicKey: x, sealed: seal({ master, owner: OWNER, plaintext: privateKey.export({ format: 'pem', type: 'pkcs8' }) }), createdAt: new Date(now()) }
}

export const fingerprintOf = (publicKey) => b64u(createHash('sha256').update(Buffer.from(publicKey, 'base64url')).digest())

/** The stored key, opened: { publicKey, fingerprint, sign(origin, challenge) }, or null when it does not open. */
export function openInstallKey({ master, stored }) {
  if (!master || !stored?.publicKey || !stored?.sealed) return null
  let pem
  try {
    pem = open({ master, owner: OWNER, cipher: stored.sealed })
  } catch {
    return null
  }
  const key = createPrivateKey(pem)
  return {
    publicKey: stored.publicKey,
    fingerprint: fingerprintOf(stored.publicKey),
    sign: (origin, challenge) => b64u(sign(null, Buffer.from(`${SIGNED_PREFIX}\n${origin}\n${challenge}`, 'utf8'), key)),
  }
}

/**
 * The discovery document. phones: phonesState (phones.mjs); key: openInstallKey's answer or null;
 * challenge: the query's, already checked against CHALLENGE, or null.
 */
export function discoveryDocument({ settings, phones, version = null, key = null, challenge = null }) {
  const origin = new URL(settings?.public?.baseUrl || 'http://localhost').origin
  const edition = settings?.public?.edition === 'self-host' || settings?.public?.env === 'selfhost' ? 'self-host' : 'cloud'
  const relay = typeof settings?.public?.wsUrl === 'string' && /^wss?:\/\//.test(settings.public.wsUrl) ? settings.public.wsUrl : null
  return {
    product: 'slatebox',
    edition,
    version: typeof version === 'string' && version ? version : null,
    origin,
    mobile: Boolean(phones?.on),
    relay,
    ...(key && { install: { keyId: 'ed25519', publicKey: key.publicKey, fingerprint: key.fingerprint } }),
    ...(key && challenge && { challengeSignature: key.sign(origin, challenge) }),
  }
}

const escape = (text) => String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const httpsLink = (value) => (typeof value === 'string' && /^https:\/\/[^\s"'<>]+$/.test(value) ? value : null)

/** The link that opens the phone app on this server (the app asks before it switches servers). */
export const openLink = (origin) => `${APP_SCHEME}://open?server=${encodeURIComponent(origin)}`

/** The /mobile page: plain HTML, no script, no secret. stores: settings.mobile.stores { ios, android } (https links), optional. */
export function mobilePage({ origin, stores = {} }) {
  const host = new URL(origin).host
  const ios = httpsLink(stores?.ios)
  const android = httpsLink(stores?.android)
  const get = ios || android
    ? `<p>Don't have the app yet? ${[ios && `<a href="${escape(ios)}">Get it for iPhone</a>`, android && `<a href="${escape(android)}">Get it for Android</a>`].filter(Boolean).join(' or ')}.</p>`
    : '<p>Don\'t have the app yet? Get Slatebox from the App Store or Google Play.</p>'
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Slatebox on your phone</title>
<style>
body{font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;margin:0;padding:32px 20px;background:#f6f7f9;color:#1d2430;line-height:1.5}
main{max-width:440px;margin:0 auto;background:#fff;border-radius:16px;padding:28px 24px;box-shadow:0 1px 3px rgba(0,0,0,.08)}
h1{font-size:1.5rem;margin:0 0 8px}
.open{display:block;text-align:center;background:#1d4ed8;color:#fff;text-decoration:none;font-weight:600;padding:14px 16px;border-radius:12px;margin:20px 0}
code{background:#eef1f5;padding:2px 6px;border-radius:6px;word-break:break-all}
small{color:#5b6472}
</style>
</head>
<body>
<main>
<h1>Slatebox on your phone</h1>
<p>Open <strong>${escape(host)}</strong> in the Slatebox app. You sign in with your own account on this server, and your slates stay on this server; the app keeps a small offline copy.</p>
<a class="open" href="${escape(openLink(origin))}">Open in Slatebox</a>
${get}
<p><small>Or in the app, choose <em>Your team's own server</em> and type <code>${escape(origin)}</code>.</small></p>
</main>
</body>
</html>
`
}

const noStore = (res) => res.setHeader('Cache-Control', 'no-store')

/**
 * Mounts both routes. state() → { settings, phones, version, key } (key may be null), read per request.
 */
export function mountMobileDiscovery(app, { state }) {
  app.use(DISCOVERY_PATH, async (req, res, next) => {
    if (req.path !== '/') return next()
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD')
      return res.status(405).json({ error: 'method_not_allowed', error_description: 'Use GET.' })
    }
    try {
      const raw = typeof req.query?.challenge === 'string' ? req.query.challenge : null
      if (raw !== null && !CHALLENGE.test(raw)) {
        noStore(res)
        return res.status(400).json({ error: 'invalid_request', error_description: 'challenge is 16 to 128 letters, digits, - or _.' })
      }
      const now = await state()
      const body = discoveryDocument({ ...now, challenge: raw })
      // A signed answer is for one phone and one challenge; the plain one may be cached briefly.
      if (raw) noStore(res)
      else res.setHeader('Cache-Control', 'public, max-age=60')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Access-Control-Allow-Origin', '*')
      return res.status(200).type('application/json').send(JSON.stringify(body))
    } catch (error) {
      return next(error)
    }
  })
  app.use(MOBILE_PATH, async (req, res, next) => {
    if (req.path !== '/' || (req.method !== 'GET' && req.method !== 'HEAD')) return next()
    try {
      const now = await state()
      noStore(res)
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
      res.setHeader('Referrer-Policy', 'no-referrer')
      if (!now.phones?.on) {
        return res.status(404).type('text/plain').send('The phone app is off on this server. Ask your admin to turn it on in Admin › Phones.')
      }
      const origin = new URL(now.settings?.public?.baseUrl || 'http://localhost').origin
      return res.status(200).type('text/html').send(mobilePage({ origin, stores: now.settings?.mobile?.stores }))
    } catch (error) {
      return next(error)
    }
  })
}
