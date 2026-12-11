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
//       address, the App Store and Google Play badges for a phone without the app (coming soon until
//       settings.public.mobile has the store pages, with a link to use it in the browser meanwhile; ?to=
//       a path on this server says where), and how to type the address in. No secret, no sign-in.
//       404 while phones are off.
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

/**
 * The store pages for the app, https links only: settings.public.mobile.appStoreUrl / playStoreUrl (the
 * same settings the phone banner reads), else the older settings.mobile.stores { ios, android }. Unset
 * until each listing is live; the page then shows that store as coming soon.
 */
export function storeLinks(settings) {
  const pub = settings?.public?.mobile && typeof settings.public.mobile === 'object' ? settings.public.mobile : {}
  const older = settings?.mobile?.stores && typeof settings.mobile.stores === 'object' ? settings.mobile.stores : {}
  return { ios: httpsLink(pub.appStoreUrl) || httpsLink(older.ios), android: httpsLink(pub.playStoreUrl) || httpsLink(older.android) }
}

/** 'ios', 'android' or 'other' (a desktop, or a tablet that says it is one), from the User-Agent. */
export function platformOf(userAgent) {
  const ua = typeof userAgent === 'string' ? userAgent : ''
  if (/\b(iPhone|iPad|iPod)\b/.test(ua)) return 'ios'
  if (/\bAndroid\b/.test(ua)) return 'android'
  return 'other'
}

/**
 * Where "Use it in your browser for now" goes: the QR's ?to= when it is a path on this server, else '/'.
 * Never another site (no //host, no scheme, no backslash or control characters), and never /mobile itself.
 */
const unsafeChar = (c) => c.charCodeAt(0) <= 0x20 || c.charCodeAt(0) === 0x7f
export function browserTarget(origin, raw) {
  if (typeof raw !== 'string' || raw.length > 2048 || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\') || [...raw].some(unsafeChar)) return '/'
  let url
  try {
    url = new URL(raw, origin)
  } catch {
    return '/'
  }
  if (url.origin !== new URL(origin).origin) return '/'
  if (url.pathname === MOBILE_PATH || url.pathname.startsWith(`${MOBILE_PATH}/`)) return '/'
  const out = `${url.pathname}${url.search}${url.hash}`
  // Dot segments can fold a path into "//host" ("/..//evil.example" parses to pathname "//evil.example"),
  // which a browser reads as another site: never hand that back.
  return out.startsWith('//') ? '/' : out
}

// After "Open in Slatebox": when the page is still in front after data-wait ms (1.5 s), the app did not
// open (it is not installed), so the install part is shown and highlighted instead of nothing happening:
// the status line (an empty live region until then, so screen readers announce it) gets its data-text, and
// the focus moves to the visitor's store badge (the section's data-store), else the browser link.
// Leaving the page (the app opened) cancels it. Fixed text, allowed by its hash in the page's CSP.
export const MOBILE_SCRIPT = "(function(){var o=document.getElementById('open'),g=document.getElementById('get'),m=document.getElementById('missed');if(!o||!g)return;var t=null;function left(){if(t){clearTimeout(t);t=null}}document.addEventListener('visibilitychange',function(){if(document.hidden)left()});window.addEventListener('pagehide',left);o.addEventListener('click',function(){left();g.classList.remove('nudge');if(m)m.textContent='';t=setTimeout(function(){t=null;if(document.hidden)return;if(m)m.textContent=m.getAttribute('data-text')||'';g.classList.add('nudge');if(g.scrollIntoView)g.scrollIntoView({behavior:'smooth',block:'start'});var k=g.getAttribute('data-store'),f=(k&&g.querySelector('a.badge[data-store='+k+']'))||g.querySelector('.browser a');if(f)f.focus({preventScroll:true})},Number(o.getAttribute('data-wait'))||1500)})})()"
export const MOBILE_CSP = `default-src 'none'; style-src 'unsafe-inline'; script-src 'sha256-${createHash('sha256').update(MOBILE_SCRIPT, 'utf8').digest('base64')}'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`

const STORE = {
  ios: { name: 'App Store', get: 'Download on the' },
  android: { name: 'Google Play', get: 'Get it on' },
}
const badge = (kind, url) => (url
  ? `<a class="badge" data-store="${kind}" href="${escape(url)}"><small>${STORE[kind].get}</small><span>${STORE[kind].name}</span></a>`
  : `<span class="badge soon" data-store="${kind}" aria-disabled="true"><small>Coming soon to</small><span>${STORE[kind].name}</span></span>`)

/**
 * The /mobile page a QR code opens: "Open in Slatebox", and, for a phone without the app, where to get
 * it (the visitor's own store first; both on a desktop). A store whose listing is not set yet shows as
 * coming soon, with "Use it in your browser for now" to the QR's target (browserTarget). No secret.
 * stores: storeLinks(settings); platform: platformOf(User-Agent); to: browserTarget's answer.
 */
export function mobilePage({ origin, stores = {}, platform = 'other', to = '/' }) {
  const host = new URL(origin).host
  const ios = httpsLink(stores?.ios)
  const android = httpsLink(stores?.android)
  const order = platform === 'android' ? ['android', 'ios'] : ['ios', 'android']
  const links = { ios, android }
  // The store this visitor installs from (any live one on a desktop), and the words for where it is not yet.
  const candidates = platform === 'other' ? ['ios', 'android'] : [platform]
  const mineKind = candidates.find((kind) => links[kind]) || null
  const soonIn = { ios: 'the App Store', android: 'Google Play' }[platform] || 'the App Store and Google Play'
  const ask = mineKind
    ? 'Install Slatebox, then come back here and tap Open in Slatebox.'
    : `The Slatebox app is coming soon to ${soonIn}.`
  const missed = mineKind
    ? 'If Slatebox did not open, it is not on this device yet. Install it below, then tap Open in Slatebox again.'
    : `If Slatebox did not open, the app is not in ${soonIn} yet, so use Slatebox in your browser for now.`
  const browser = ios && android ? '' : `<p class="browser"><a href="${escape(to)}">Use it in your browser for now</a></p>`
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
h2{font-size:1.1rem;margin:0 0 4px}
.open{display:block;text-align:center;background:#1d4ed8;color:#fff;text-decoration:none;font-weight:600;padding:14px 16px;border-radius:12px;margin:20px 0}
.get{border:1px solid #e3e7ee;border-radius:14px;padding:16px;margin:0 0 20px;transition:border-color .2s,box-shadow .2s;scroll-margin-top:16px}
.get.nudge{border-color:#1d4ed8;box-shadow:0 0 0 3px rgba(29,78,216,.18)}
.get p{margin:0 0 12px}
.badges{display:flex;flex-wrap:wrap;gap:10px}
.badge{display:inline-flex;flex-direction:column;justify-content:center;min-width:150px;padding:7px 14px;border-radius:10px;background:#000;color:#fff;text-decoration:none;line-height:1.15}
.badge small{font-size:.7rem;color:inherit;opacity:.85}
.badge span{font-size:1.1rem;font-weight:600}
.badge.soon{background:#eef1f5;color:#4a5361;border:1px dashed #b8c0cc}
.badge.soon small{opacity:1}
.badge:focus-visible,.browser a:focus-visible,.open:focus-visible{outline:3px solid #93b4ff;outline-offset:2px}
.get .browser{margin:14px 0 0}
.browser a{color:#1d4ed8;font-size:.95rem}
.missed:empty{display:none}
.missed{background:#fff7e6;border:1px solid #f3d08a;border-radius:10px;padding:10px 12px;margin:0 0 12px}
code{background:#eef1f5;padding:2px 6px;border-radius:6px;word-break:break-all}
small{color:#5b6472}
</style>
</head>
<body>
<main>
<h1>Slatebox on your phone</h1>
<p>Open <strong>${escape(host)}</strong> in the Slatebox app. You sign in with your own account on this server, and your slates stay on this server; the app keeps a small offline copy.</p>
<a class="open" id="open" data-wait="1500" href="${escape(openLink(origin))}">Open in Slatebox</a>
<section class="get" id="get" data-store="${mineKind || ''}" aria-labelledby="get-title">
<p class="missed" id="missed" role="status" data-text="${escape(missed)}"></p>
<h2 id="get-title">Don't have the app yet?</h2>
<p>${ask}</p>
<div class="badges">${order.map((kind) => badge(kind, links[kind])).join('')}</div>
${browser}
</section>
<p><small>Or in the app, choose <em>Your team's own server</em> and type <code>${escape(origin)}</code>.</small></p>
</main>
<script>${MOBILE_SCRIPT}</script>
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
      res.setHeader('Content-Security-Policy', MOBILE_CSP)
      res.setHeader('Referrer-Policy', 'no-referrer')
      if (!now.phones?.on) {
        return res.status(404).type('text/plain').send('The phone app is off on this server. Ask your admin to turn it on in Admin › Phones.')
      }
      const origin = new URL(now.settings?.public?.baseUrl || 'http://localhost').origin
      const page = mobilePage({
        origin,
        stores: storeLinks(now.settings),
        platform: platformOf(req.headers['user-agent']),
        to: browserTarget(origin, req.query?.to),
      })
      return res.status(200).type('text/html').send(page)
    } catch (error) {
      return next(error)
    }
  })
}
