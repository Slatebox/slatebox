// Slatebox opens offline in a normal browser tab, no install needed (docs/offline.md): the service worker
// (public/sw.js) run in a stand-in for the browser, the app manifest and icons, how the pages use them, and
// installing as an app: never offered by the app, one quiet Help menu item where the browser can.
import assert from 'node:assert/strict'
import test from 'node:test'
import vm from 'node:vm'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { holdInstallOffer, installMenuItem } from '../web/app/imports/api/common/install-app.mjs'

const app = path => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')
const ORIGIN = 'https://app.slatebox.test'
const SHELL_HTML = '<html><head><script>__meteor_runtime_config__ = {}</script></head><body><div id="react-target"></div></body></html>'

function cacheStorage() {
  const named = new Map()
  const keyOf = request => (typeof request === 'string' ? new URL(request, ORIGIN).href : request.url)
  const open = (name) => {
    if (!named.has(name)) {
      const entries = new Map()
      named.set(name, {
        entries,
        match: async request => entries.get(keyOf(request))?.clone(),
        put: async (request, response) => { entries.set(keyOf(request), response) },
        delete: async request => entries.delete(keyOf(request)),
        keys: async () => [...entries.keys()].map(url => new Request(url)),
      })
    }
    return named.get(name)
  }
  return { named, open: async name => open(name), keys: async () => [...named.keys()], delete: async name => named.delete(name) }
}

const basic = (body, init = {}) => {
  const response = new Response(body, { status: 200, ...init })
  Object.defineProperty(response, 'type', { value: 'basic' })
  const clone = response.clone.bind(response)
  response.clone = () => { const copy = clone(); Object.defineProperty(copy, 'type', { value: 'basic' }); return copy }
  return response
}

function worker({ network }) {
  const handlers = {}
  const caches = cacheStorage()
  const fetched = []
  const self = {
    location: new URL(ORIGIN + '/sw.js'),
    addEventListener: (type, handler) => { handlers[type] = handler },
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  }
  const context = vm.createContext({
    self, caches, URL, Request, Response, setTimeout, clearTimeout, Promise, console,
    fetch: async (input, init) => {
      const request = typeof input === 'string' ? new Request(new URL(input, ORIGIN), init) : input
      fetched.push(request.url)
      return network(request)
    },
  })
  vm.runInContext(app('public/sw.js'), context)
  const dispatch = async (type, init) => {
    const waits = []
    let responded = null
    const event = { ...init, waitUntil: p => waits.push(p), respondWith: p => { responded = p } }
    handlers[type](event)
    const response = responded ? await responded : null
    await Promise.all(waits)
    await new Promise(resolve => setTimeout(resolve, 0))
    await Promise.all(waits)
    return response
  }
  const request = (path, init = {}) => {
    const req = new Request(ORIGIN + path, { method: init.method || 'GET', body: init.body })
    if (init.navigate) Object.defineProperty(req, 'mode', { value: 'navigate' })
    return req
  }
  return { self, caches, fetched, dispatch, request, rules: self.__slateboxOffline }
}

const offline = async () => { throw new TypeError('Failed to fetch') }

test('what the worker answers: pages, the app\'s code and files; never the API, sign-in, the live connection or uploads', () => {
  const { rules, request } = worker({ network: offline })
  const strategy = (path, init) => rules.strategyFor(request(path, init), ORIGIN)
  assert.equal(strategy('/canvas/abc', { navigate: true }), 'page')
  assert.equal(strategy('/', { navigate: true }), 'page')
  assert.equal(strategy('/0123abcd.js?meteor_js_resource=true'), 'bundle')
  assert.equal(strategy('/0123abcd.css?meteor_css_resource=true'), 'bundle')
  assert.equal(strategy('/fonts/fonts.css'), 'static')
  assert.equal(strategy('/images/app/icon-192.png'), 'static')
  assert.equal(strategy('/manifest.webmanifest'), 'static')
  for (const path of ['/api/v1/slates', '/mcp', '/oauth/authorize', '/oauth/consent', '/sockjs/info', '/websocket', '/__meteor__/dynamic-import/fetch',
    '/sbimages/abc.png', '/scim/v2/Users', '/sso/start', '/livez', '/readyz', '/healthz', '/.well-known/oauth-authorization-server', '/sw.js', '/llms.txt']) {
    assert.equal(strategy(path, { navigate: true }), null, path)
    assert.equal(strategy(path), null, path)
  }
  assert.equal(strategy('/canvas/abc', { navigate: true, method: 'POST', body: 'x' }), null, 'only GET')
  assert.equal(rules.strategyFor(new Request('https://elsewhere.test/x.js?meteor_js_resource=true'), ORIGIN), null, 'never another site')
  assert.equal(strategy('/some/other/thing.json'), null, 'anything else goes to the network alone')
})

test('a page comes from the network when online and is kept; offline it opens from the kept copy', async () => {
  let online = true
  const sw = worker({ network: async () => (online ? basic(SHELL_HTML, { headers: { 'content-type': 'text/html; charset=utf-8' } }) : offline()) })
  const first = await sw.dispatch('fetch', { request: sw.request('/canvas/abc', { navigate: true }) })
  assert.equal(await first.text(), SHELL_HTML)
  online = false
  const again = await sw.dispatch('fetch', { request: sw.request('/canvas/other', { navigate: true }) })
  assert.ok(again, 'answered with no connection')
  assert.match(await again.text(), /__meteor_runtime_config__/)
})

test('with nothing kept yet and no connection, a page says how to open Slatebox offline', async () => {
  const sw = worker({ network: offline })
  const response = await sw.dispatch('fetch', { request: sw.request('/', { navigate: true }) })
  assert.equal(response.status, 503)
  assert.match(await response.text(), /You are offline/)
})

test('a page the server makes by itself (a setup or sign-in form) is never kept as the app', async () => {
  let online = true
  const sw = worker({ network: async () => (online ? basic('<html><body><form>setup</form></body></html>', { headers: { 'content-type': 'text/html' } }) : offline()) })
  await sw.dispatch('fetch', { request: sw.request('/somewhere', { navigate: true }) })
  online = false
  const response = await sw.dispatch('fetch', { request: sw.request('/', { navigate: true }) })
  assert.equal(response.status, 503)
})

test('the app\'s code is kept the first time and then read from the copy; the API is never answered here', async () => {
  const sw = worker({ network: async request => basic('code for ' + new URL(request.url).pathname, { headers: { 'content-type': 'text/javascript' } }) })
  const path = '/0123abcd.js?meteor_js_resource=true'
  assert.equal(await (await sw.dispatch('fetch', { request: sw.request(path) })).text(), 'code for /0123abcd.js')
  assert.equal(await (await sw.dispatch('fetch', { request: sw.request(path) })).text(), 'code for /0123abcd.js')
  assert.equal(sw.fetched.filter(url => url.endsWith(path)).length, 1, 'fetched once')
  assert.equal(await sw.dispatch('fetch', { request: sw.request('/api/v1/slates') }), null, 'not answered: the browser goes to the network')
  assert.equal(await sw.dispatch('fetch', { request: sw.request('/canvas/x', { navigate: true, method: 'POST', body: 'x' }) }), null)
})

test('the worker never answers a dynamic import (GET or POST): it goes to the network from the page, with the page\'s own build named', async () => {
  const sw = worker({ network: async () => basic('{}', { headers: { 'content-type': 'application/json' } }) })
  for (const method of ['POST', 'GET']) {
    const request = sw.request('/__meteor__/dynamic-import/fetch', { method, body: method === 'POST' ? '{"node_modules":{}}' : undefined })
    assert.equal(sw.rules.strategyFor(request, ORIGIN), null, method)
    assert.equal(await sw.dispatch('fetch', { request }), null, method + ': not answered here')
  }
  assert.equal(sw.fetched.length, 0, 'never fetched by the worker (its User-Agent can differ from the page\'s)')
})

test('a modern and a legacy build\'s files are kept apart: each by its own address', async () => {
  const sw = worker({ network: async request => basic('code for ' + new URL(request.url).pathname) })
  const modern = '/b8f6d143.js?meteor_js_resource=true'
  const legacy = '/a6e1bd9c.js?meteor_js_resource=true'
  assert.equal(await (await sw.dispatch('fetch', { request: sw.request(modern) })).text(), 'code for /b8f6d143.js')
  assert.equal(await (await sw.dispatch('fetch', { request: sw.request(legacy) })).text(), 'code for /a6e1bd9c.js')
  assert.equal(await (await sw.dispatch('fetch', { request: sw.request(modern) })).text(), 'code for /b8f6d143.js')
})

test('files the first page loaded before the worker ran are kept on request; signing out forgets every copy', async () => {
  const sw = worker({ network: async () => basic('x') })
  await sw.dispatch('message', { data: { type: 'slatebox:warm', urls: [ORIGIN + '/a1.js?meteor_js_resource=true', ORIGIN + '/fonts/fonts.css', ORIGIN + '/api/v1/me', 'https://cdn.example/x.js?meteor_js_resource=true'] } })
  const kept = [...sw.caches.named.get(sw.rules.ASSETS).entries.keys()].map(url => new URL(url).pathname)
  assert.deepEqual(kept.sort(), ['/a1.js', '/fonts/fonts.css'])
  await sw.dispatch('message', { data: { type: 'slatebox:forget' } })
  assert.deepEqual(await sw.caches.keys(), [])
})

const pngSize = (path) => {
  const bytes = readFileSync(new URL('../web/app/public' + path, import.meta.url))
  assert.equal(bytes.subarray(1, 4).toString(), 'PNG', path)
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)]
}

test('the app manifest installs Slatebox in its own window, with its icons, and every page names it', () => {
  const manifest = JSON.parse(app('public/manifest.webmanifest'))
  assert.equal(manifest.name, 'Slatebox')
  assert.equal(manifest.start_url, '/')
  assert.equal(manifest.scope, '/')
  assert.equal(manifest.display, 'standalone')
  const sizes = new Set()
  for (const icon of manifest.icons) {
    const [w, h] = pngSize(icon.src)
    assert.equal(`${w}x${h}`, icon.sizes, icon.src)
    sizes.add(icon.sizes)
  }
  assert.ok(sizes.has('192x192') && sizes.has('512x512'), 'the sizes browsers need to offer an install')
  assert.ok(manifest.icons.some(icon => icon.purpose === 'maskable'))
  assert.doesNotMatch(JSON.stringify(manifest), /\bAI\b|price|\$/)
  const head = app('client/main.html')
  assert.match(head, /<link rel="manifest" href="\/manifest\.webmanifest" \/>/)
  assert.match(head, /<meta name="theme-color" content="#[0-9a-f]{6}" \/>/)
})

test('the pages: the worker is registered at start; the connection notice never reloads the page; signing out forgets the device', () => {
  const main = app('client/main.jsx')
  assert.match(main, /registerOffline\(\)/)
  const device = app('imports/api/client/offlineDevice.js')
  assert.match(device, /register\('\/sw\.js', \{ scope: '\/' \}\)/)
  assert.match(device, /window\.top !== window\.self\) return/, 'never inside another site\'s page')
  assert.match(device, /public\?\.offline === false/, 'a server can turn it off, removing any worker')
  // off: no copy is made, the worker's copies go as well as the worker, and the slate copies of nobody here go at every start
  assert.match(device, /offlineSlates\(\{ [^\n]*enabled: offlineOn, left: leftHere \}\)/)
  const register = device.slice(device.indexOf('export function registerOffline'))
  for (const step of ['forgetWorkerCopies()', 'sweepCopies()', "getItem(FORGET_KEY) === '1'"]) {
    assert.ok(register.indexOf(step) > 0 && register.indexOf(step) < register.indexOf("'serviceWorker' in navigator"), `${step}, also in a browser with no worker`)
  }
  assert.match(device, /holdInstallOffer\(/)
  const status = app('imports/ui/components/ConnectionStatus.jsx')
  const watch = app('imports/api/client/connectionWatch.js')
  for (const source of [status, watch]) {
    assert.doesNotMatch(source, /location\.reload/, 'a reload would lose the edits that wait')
    assert.doesNotMatch(source, /will not be saved/)
  }
  // "Try now" and a page back in view or back online ask again at once (connectionWatch.js).
  assert.match(watch, /Meteor\.reconnect\(\)/)
  assert.match(status, /onClick=\{reconnectNow\}>Try now</)
  assert.match(watch, /window\.addEventListener\('online'/)
  assert.match(watch, /document\.addEventListener\('visibilitychange'/)
  const signOut = app('imports/api/client/signOut.js')
  assert.match(signOut, /await forgetDevice\(\)/)
  assert.match(signOut, /Accounts\.onLogin\(\(\) => sweepCopies\(\)\)/)
  // A session the server ended keeps the changes that wait for an account that still exists; only Sign out itself
  // forgets everything (a gone account's go too: account-gone.test.mjs).
  assert.match(signOut, /if \(next\.clear\) \{ clearSession\(storage\(\)\); endSession\(\); askIfGone\(id\) \}/)
  assert.equal(signOut.match(/forgetDevice\(\)/g).length, 1, 'forgetDevice is called by Sign out alone')
  const ended = device.slice(device.indexOf('export function endSession()'), device.indexOf('export async function forgetDevice'))
  assert.match(ended, /forgetNames\(\)/)
  assert.match(ended, /deviceSlates\.keepOnlyFor\(null\)/)
  assert.doesNotMatch(ended, /forgetAll/)
  // Deleting the account leaves nothing here that anyone could still save.
  assert.match(app('imports/ui/pages/Profile.jsx'), /forgetDeviceNext\(true\)\n\s+try \{\n\s+const removed = await Meteor\.callAsync\(CONSTANTS\.methods\.users\.delete\)/)
})

test('the canvas: kept slates open offline, edits are kept while offline, and saved first when it loads online again', () => {
  const canvas = app('imports/ui/pages/Canvas.jsx')
  // Online: what waited is sent before the slate is drawn, then the slate is read again.
  const prep = canvas.slice(canvas.indexOf('async function prep()'), canvas.indexOf('} // prep'))
  assert.ok(prep.indexOf('sendKept(id') > 0 && prep.indexOf('sendKept(id') < prep.indexOf('await loadSlate('))
  assert.match(prep, /if \(kept\.sent\) \{\n\s+getSlate = await startWait\('open', \(\) => Meteor\.callAsync\(CONSTANTS\.methods\.slates\.open/)
  assert.match(prep, /rememberLoaded\(\{ key: id, slateBase, accessLevel: accessLevel\.current, requiresTracking, asEmbed, isNew \}\)/)
  // Offline: from the kept copy, its next save measured from what the server last held.
  assert.match(canvas, /await loadSlate\(kept\.slateBase, false, false, true\)/)
  assert.match(canvas, /keepWhileOffline\(id, \(\) => \(checkCopy\.current \? null : slate\.current\)\)/)
  assert.match(canvas, /rememberSaved\(id, slate\.current\)/)
  const create = app('imports/api/client/createSlate.js')
  assert.match(create, /if \(!offline\) await ensureDeps\(\)/, 'offline the account never loads: no waiting for it')
  assert.match(app('imports/api/client/saveSlateLite.js'), /if \(!notTaken\) Object\.assign\(slate, \{ savedExport: exportedSlate, savedExportAt: madeAt \}\)/)
  assert.match(app('imports/ui/pages/MySlates.jsx'), /<DeviceSlates \/>/)
})

test('a slate opened from this device: once it is drawn, its save base is what was kept says of the page, before it follows the room', async () => {
  const canvas = app('imports/ui/pages/Canvas.jsx')
  const from = canvas.indexOf('async function prepKept() {')
  const prepKept = canvas.slice(from, canvas.indexOf('\n    }\n', from) + 6)
  const did = []
  const slate = { current: null }
  const kept = { access: 'edit', slateBase: { nodes: [] }, takes: ['save'], base: (drawn) => ({ kept: true, drawn }) }
  const has = {
    id: 'k', active: true, started: false, slate, accessLevel: {}, grantedReadOnly: {}, storedNotes: {}, openingNote: {}, askedAt: {},
    openKept: async () => kept, Meteor: { status: () => ({ connected: false }) }, accountHere() {}, setCanManageSlate() {}, setPlainCards() {}, cardsPredateLook() {},
    loadSlate: async (base) => { slate.current = { saveBase: 'as drawn' }; did.push(['drawn', base]) },
    followRoom: () => did.push(['room', slate.current.saveBase]),
    unsavedDrawn: (...args) => did.push(['settles', ...args]),
  }
  // (the page's own lines, run with stand-ins for what is around them)
  await new Function('has', `with (has) { return (${prepKept})() }`)(has) // eslint-disable-line no-new-func
  const base = { kept: true, drawn: 'as drawn' }
  assert.deepEqual(did, [['drawn', kept.slateBase], ['room', base], ['settles', 'k', { saveBase: base }, kept.slateBase, ['save']]])
})

// Every file of the app's client code (the canvas page, the pages, the shell).
function clientSources(dir = new URL('../web/app/imports/', import.meta.url).pathname, out = []) {
  for (const name of readdirSync(dir)) {
    const path = dir + name
    if (statSync(path).isDirectory()) clientSources(path + '/', out)
    else if (/\.(jsx?|mjs)$/.test(name)) out.push(path)
  }
  return out
}

test('installing is never offered by the app: no toast, banner or timer, on the canvas or any page', () => {
  const main = app('client/main.jsx')
  assert.doesNotMatch(main, /InstallAppPrompt/)
  const sources = [...clientSources(), new URL('../web/app/client/main.jsx', import.meta.url).pathname]
  for (const file of sources) {
    const text = readFileSync(file, 'utf8')
    assert.doesNotMatch(text, /Install Slatebox on this computer/, file)
    assert.doesNotMatch(text, /data-install-offer|install-offer-dismissed|showInstallOffer/, file)
    // The held offer is only ever shown from the Help menu's item, when the person picks it.
    if (/\binstallApp\(\)(?!\s*\{)/.test(text)) assert.match(file, /HelpMenuList\.jsx$/, `${file} must not show the install dialog`)
  }
  // The offline benefits do not wait on an install: the worker is registered for every tab.
  const device = app('imports/api/client/offlineDevice.js')
  const register = device.slice(device.indexOf('export function registerOffline'), device.indexOf('// The browser\'s own install offer'))
  assert.doesNotMatch(register, /runningAsApp|standalone|display-mode/)
  assert.doesNotMatch(app('public/sw.js'), /display-mode|standalone/)
})

test('the browser\'s install offer is held quietly; picking Install app shows it once, then the item goes', async () => {
  const target = new EventTarget()
  const offer = holdInstallOffer(target)
  const seen = []
  offer.onInstallOffer(event => seen.push(Boolean(event)))
  assert.deepEqual(seen, [false], 'nothing offered yet')
  assert.equal(await offer.installApp(), null, 'no dialog without the browser\'s offer')

  let prompted = 0
  const event = new Event('beforeinstallprompt', { cancelable: true })
  event.prompt = async () => { prompted += 1 }
  event.userChoice = Promise.resolve({ outcome: 'accepted' })
  target.dispatchEvent(event)
  assert.equal(event.defaultPrevented, true, 'the browser shows no install bar of its own (phones)')
  assert.equal(prompted, 0, 'nothing is shown until the person asks')
  assert.deepEqual(seen, [false, true])

  assert.equal(await offer.installApp(), 'accepted')
  assert.equal(prompted, 1)
  assert.deepEqual(seen, [false, true, false], 'used once: the item goes')
  assert.equal(await offer.installApp(), null)

  // Installed from the address bar instead: the item goes too.
  const again = new Event('beforeinstallprompt', { cancelable: true })
  target.dispatchEvent(again)
  assert.deepEqual(seen.at(-1), true)
  target.dispatchEvent(new Event('appinstalled'))
  assert.deepEqual(seen.at(-1), false)
})

test('Help lists Install app only where the browser can install, on a computer, not installed, not in a frame', () => {
  const ok = { offered: true, installed: false, framed: false, computer: true }
  assert.equal(installMenuItem(ok), true)
  for (const change of [{ offered: false }, { installed: true }, { framed: true }, { computer: false }]) {
    assert.equal(installMenuItem({ ...ok, ...change }), false, JSON.stringify(change))
  }
  assert.equal(installMenuItem(), false)
  const help = app('imports/ui/components/HelpMenuList.jsx')
  assert.match(help, /const canInstall = installMenuItem\(\{ offered, installed: runningAsApp\(\), framed: framed\(\), computer \}\)/)
  assert.match(help, /\{canInstall && <MenuItem onClick=\{install\} data-help="install-app">/)
  assert.match(help, /const install = \(\) => \{ done\(\); installApp\(\)/)
  assert.match(help, /useEffect\(\(\) => onInstallOffer\(/)
  // The account menu says nothing about installing.
  assert.doesNotMatch(app('imports/ui/components/AccountMenu.jsx'), /install/i)
})

// Owner report 2026-12-02: "You are offline" on a good network, on every deploy (the notice watched only
// Meteor.status().connected). The words come from connection-notice.mjs, by kind; scripts/connection-notice.test.mjs
// and connection-watch.test.mjs hold the rules.
test('the connection notice: "offline" only for the offline kind; saves counted; the canvas waits for its live document', () => {
  const status = app('imports/ui/components/ConnectionStatus.jsx')
  assert.doesNotMatch(status, /Meteor\.status\(\)\.connected/, 'not the bare connection flag')
  const code = status.split('\n').filter(line => !line.trim().startsWith('//')).join('\n')
  assert.doesNotMatch(code, /You are offline/, 'the words are connection-notice.mjs\'s, chosen by kind')
  assert.match(status, /if \(kind === 'offline' \|\| kind === 'unreachable'\) \{[\s\S]*?\{WORDS\[kind\]\}/)
  assert.doesNotMatch(status, /severity="warning"/, 'calm: nothing is wrong while a server comes back')
  const device = app('imports/ui/components/DeviceSlates.jsx')
  assert.match(device, /const offline = kind === 'offline' \|\| kind === 'unreachable'/)
  assert.doesNotMatch(device, /Meteor\.status\(\)/)
  assert.match(app('imports/api/client/saveSlateLite.js'), /const saveSlateLite = \(options\) => trackSave\(saveSlateLiteOnce\(options\), \(\) => saveSlateLite\(options\)\)/)
  assert.match(app('imports/ui/pages/Canvas.jsx'), /setWaitingCheck\(\(\) => \{[\s\S]*?isCollabConnected/)
  const watch = app('imports/api/client/connectionWatch.js')
  assert.match(watch, /if \(retry\) Object\.assign\(retry, RETRY\)/, 'Meteor\'s reconnect timing (RETRY)')
})
