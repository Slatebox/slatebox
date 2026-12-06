/* Slatebox's service worker (docs/offline.md).
 *
 * With no connection, the app still opens: the page itself comes from the last copy this browser
 * fetched, and the app's code, styles, fonts and pictures from the copies kept here. The slates
 * recently opened on this device, and the edits made to them while offline, are kept by the page
 * (imports/api/client/offlineDevice.js), not here: this worker never stores a slate or anything a
 * person wrote, and never answers a request to the server's API, live connection or sign-in.
 *
 * Online, a page always comes from the server (the latest release); the app's code files carry
 * their version in their names, so a kept copy is never out of date.
 */
/* eslint-env serviceworker */
/* eslint-disable no-restricted-globals */
const VERSION = 'v1'
const SHELL = `slatebox-shell-${VERSION}`
const ASSETS = `slatebox-assets-${VERSION}`
const ASSET_LIMIT = 120
const SHELL_KEY = '/__slatebox_app_shell__'
// A page that takes longer than this to answer is opened from the kept copy, when there is one.
const PAGE_TIMEOUT_MS = 8000

// Never answered here: the API, MCP, sign-in (SSO, and Google / GitHub / Microsoft's /_oauth/ returns), the live connection, uploads and pictures
// people added, exports, webhooks and health checks.
const NEVER = [
  /^\/api(\/|$)/, /^\/mcp(\/|$)/, /^\/oauth(\/|$)/, /^\/\.well-known\//, /^\/sockjs(\/|$)/, /^\/websocket(\/|$)/,
  /^\/__meteor__\//, /^\/sbimages\//, /^\/scim(\/|$)/, /^\/sso(\/|$)/, /^\/saml(\/|$)/, /^\/livez$/, /^\/readyz$/,
  /^\/export(s)?(\/|$)/, /^\/webhooks?(\/|$)/, /^\/hooks(\/|$)/, /^\/llms/, /^\/openapi/, /^\/cdn-cgi\//, /^\/sw\.js$/,
  /^\/_oauth\//, /^\/attestations?(\/|$)/, /^\/installs?(\/|$)/, /^\/setup(\/|$)/, /^\/upload/, /^\/files?(\/|$)/,
]
// build-chunks: the app code Rspack splits off for later import() (file names carry a content hash).
const STATIC = /^\/(fonts|brand|images|packages|integration-logos|build-chunks)\//

/** How a request is answered here: 'page', 'bundle', 'static', or null (the network alone). */
function strategyFor(request, origin) {
  if (request.method !== 'GET') return null
  let url
  try { url = new URL(request.url) } catch { return null }
  if (url.origin !== origin) return null
  if (NEVER.some(pattern => pattern.test(url.pathname))) return null
  if (request.mode === 'navigate') return 'page'
  if (url.searchParams.has('meteor_js_resource') || url.searchParams.has('meteor_css_resource')) return 'bundle'
  if (STATIC.test(url.pathname) || url.pathname === '/manifest.webmanifest') return 'static'
  return null
}

/** The app's own page (not a page the server makes by itself, such as a setup or sign-in form). */
const isAppShell = (text) => typeof text === 'string' && text.includes('__meteor_runtime_config__') &&
  text.includes('id="react-target"')

const keepable = (response) => Boolean(response && response.ok && response.type === 'basic' && response.status === 200)

async function trim(cache, limit) {
  const keys = await cache.keys()
  for (const key of keys.slice(0, Math.max(0, keys.length - limit))) await cache.delete(key)
}

async function keepShell(response) {
  if (!keepable(response)) return
  if (!(response.headers.get('content-type') || '').includes('text/html')) return
  const text = await response.clone().text()
  if (!isAppShell(text)) return
  const cache = await caches.open(SHELL)
  await cache.put(SHELL_KEY, response)
}

const OFFLINE_PAGE = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
  '<title>Slatebox is offline</title><body style="font-family:system-ui,sans-serif;background:#f8f7ef;color:#193c2f;' +
  'display:grid;place-items:center;min-height:100vh;margin:0"><main style="max-width:28rem;padding:24px;text-align:center">' +
  '<h1 style="font-size:1.4rem">You are offline</h1><p>Slatebox opens here without a connection once it has been opened ' +
  'online on this device. Connect and try again.</p></main></body>'

async function page(event) {
  const cache = await caches.open(SHELL)
  const kept = await cache.match(SHELL_KEY)
  const network = fetch(event.request)
  event.waitUntil(network.then(response => keepShell(response.clone())).catch(() => {}))
  if (!kept) {
    try { return await network } catch { return new Response(OFFLINE_PAGE, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }) }
  }
  let timer
  const late = new Promise(resolve => { timer = setTimeout(() => resolve(null), PAGE_TIMEOUT_MS) })
  try {
    const response = await Promise.race([network, late])
    return response || kept
  } catch {
    return kept
  } finally {
    clearTimeout(timer)
  }
}

async function bundle(event) {
  const cache = await caches.open(ASSETS)
  const kept = await cache.match(event.request)
  if (kept) return kept
  const response = await fetch(event.request)
  if (keepable(response)) event.waitUntil(cache.put(event.request, response.clone()).then(() => trim(cache, ASSET_LIMIT)))
  return response
}

async function staticFile(event) {
  const cache = await caches.open(ASSETS)
  const kept = await cache.match(event.request)
  const network = fetch(event.request).then(async (response) => {
    if (keepable(response)) { await cache.put(event.request, response.clone()); await trim(cache, ASSET_LIMIT) }
    return response
  })
  if (kept) {
    event.waitUntil(network.catch(() => {}))
    return kept
  }
  return network
}

// The page that registered this worker sends the files it loaded before the worker was running, so
// the first visit is enough to open offline afterwards.
async function warm(urls) {
  const cache = await caches.open(ASSETS)
  for (const href of urls.slice(0, ASSET_LIMIT)) {
    const request = new Request(href, { credentials: 'same-origin' })
    if (!['bundle', 'static'].includes(strategyFor(request, self.location.origin))) continue
    if (await cache.match(request)) continue
    try {
      const response = await fetch(request)
      if (keepable(response)) await cache.put(request, response)
    } catch { /* Kept the next time the page loads it. */ }
  }
  await trim(cache, ASSET_LIMIT)
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    try { await keepShell(await fetch('/', { credentials: 'same-origin', cache: 'reload' })) } catch { /* Kept on the next page load. */ }
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('slatebox-') && name !== SHELL && name !== ASSETS) await caches.delete(name)
    }
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  const strategy = strategyFor(event.request, self.location.origin)
  if (strategy === 'page') event.respondWith(page(event))
  else if (strategy === 'bundle') event.respondWith(bundle(event))
  else if (strategy === 'static') event.respondWith(staticFile(event))
})

self.addEventListener('message', (event) => {
  const data = event.data || {}
  if (data.type === 'slatebox:warm' && Array.isArray(data.urls)) event.waitUntil(warm(data.urls.filter(url => typeof url === 'string')))
  // Signing out forgets the kept page and files too.
  if (data.type === 'slatebox:forget') event.waitUntil(caches.keys().then(names => Promise.all(names.filter(name => name.startsWith('slatebox-')).map(name => caches.delete(name)))))
})

self.__slateboxOffline = { strategyFor, isAppShell, SHELL, ASSETS, SHELL_KEY }
