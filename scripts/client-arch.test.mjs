// A page and the code it imports later come from the same build (imports/api/common/client-arch.mjs):
// the page names its build on its dynamic-import requests and the server answers from that build,
// whatever the User-Agent (the service worker's can differ from the page's: Android in-app browsers).
import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import vm from 'node:vm'
import { ARCH_COOKIE, ARCH_HEADER, DYNAMIC_IMPORT_PATH, MODULE_CACHE_DB, MODULE_CACHE_PURGED_KEY, archCookie, archOf, cookieArch, installArchHook, pinRequestArch, pinnedArch, purgeModuleCacheOnce } from '../web/app/imports/api/common/client-arch.mjs'

const app = path => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')
const ORIGIN = 'https://app.slatebox.test'
const PROGRAMS = { 'web.browser': {}, 'web.browser.legacy': {}, 'web.cordova': {} }
const identifyBrowser = ua => ({ name: ua ? 'stand-in' : 'unknown', major: 1, minor: 0, patch: 0 })
// Facebook's Android in-app browser: Meteor's list calls this page legacy; the worker's WebView default is modern.
const FB_IAB = 'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/142.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/490.0.0.40.109;]'

/** WebApp.categorizeRequest's own first step (webapp 2.2.0): a request already categorized is returned as is. */
const categorized = req => (req.browser && req.arch && typeof req.modern === 'boolean' ? req.arch : 'by-user-agent')

test('the build a page runs, from Meteor.isModern', () => {
  assert.equal(archOf(true), 'web.browser')
  assert.equal(archOf(false), 'web.browser.legacy')
})

test('only a browser build this server has can be named', () => {
  assert.equal(pinnedArch('web.browser', PROGRAMS), 'web.browser')
  assert.equal(pinnedArch('web.browser.legacy', PROGRAMS), 'web.browser.legacy')
  for (const value of ['web.cordova', 'server', 'os', '../web.browser', '', undefined, null, ['web.browser'], 'WEB.BROWSER']) {
    assert.equal(pinnedArch(value, PROGRAMS), null, String(value))
  }
  assert.equal(pinnedArch('web.browser.legacy', { 'web.browser': {} }), null, 'a build left out of this server (--exclude-archs)')
})

test('a dynamic-import request is answered from the build its page named, whatever its User-Agent says', () => {
  for (const arch of ['web.browser', 'web.browser.legacy']) {
    const req = { headers: { [ARCH_HEADER]: arch, 'user-agent': FB_IAB } }
    assert.equal(pinRequestArch(req, { clientPrograms: PROGRAMS, identifyBrowser }), true)
    assert.equal(categorized(req), arch)
    assert.equal(req.modern, arch === 'web.browser')
  }
})

test('with no build named (an older page, another client), the User-Agent decides as before', () => {
  for (const headers of [{ 'user-agent': FB_IAB }, { [ARCH_HEADER]: 'web.cordova' }, { [ARCH_HEADER]: 'nonsense' }, { cookie: `${ARCH_COOKIE}=web.cordova` }, { cookie: 'other=web.browser' }]) {
    const req = { headers }
    assert.equal(pinRequestArch(req, { clientPrograms: PROGRAMS, identifyBrowser }), false)
    assert.equal(categorized(req), 'by-user-agent')
    assert.equal('arch' in req, false)
  }
})

test('the cookie names the build when the header is missing; the header wins when both are there', () => {
  const pin = headers => { const req = { headers: { 'user-agent': FB_IAB, ...headers } }; pinRequestArch(req, { clientPrograms: PROGRAMS, identifyBrowser }); return categorized(req) }
  assert.equal(pin({ cookie: `a=1; ${ARCH_COOKIE}=web.browser; b=2` }), 'web.browser')
  assert.equal(pin({ cookie: `${ARCH_COOKIE}=web.browser.legacy` }), 'web.browser.legacy')
  assert.equal(pin({ cookie: `${ARCH_COOKIE}=web.browser.legacy`, [ARCH_HEADER]: 'web.browser' }), 'web.browser')
  assert.equal(cookieArch(undefined), null)
  assert.equal(cookieArch('sb_arch_other=web.browser'), null)
})

test('the cookie a page sets goes to the dynamic-import path only', () => {
  assert.equal(archCookie('web.browser', { secure: true }), 'sb_arch=web.browser; Path=/__meteor__/dynamic-import; SameSite=Lax; Secure')
  assert.equal(archCookie('web.browser.legacy', { prefix: '/app' }), 'sb_arch=web.browser.legacy; Path=/app/__meteor__/dynamic-import; SameSite=Lax')
  assert.ok(DYNAMIC_IMPORT_PATH.startsWith('/__meteor__/dynamic-import/'))
})

// meteor/fetch 0.2.0 (web.browser modern.js), the module Meteor's dynamic-import calls. Its fetch is bound
// at package load, before any app code runs: the first fix replaced window.fetch, which it never sees.
const METEOR_FETCH_COPY = `var rawFetch = global.fetch.bind(global);
function fetch(url, options) {
  var ae = Package['accounts-express'];
  if (ae && ae.handleFetch) {
    return ae.handleFetch(url, options, rawFetch);
  }
  return rawFetch(url, options);
}
exports.fetch = fetch;`
const installedMeteorFetch = join(homedir(), '.meteor/packages/fetch/0.2.0/web.browser/modern.js')
const meteorFetchSource = existsSync(installedMeteorFetch) ? readFileSync(installedMeteorFetch, 'utf8') : METEOR_FETCH_COPY

/** Loads meteor/fetch as Meteor does (before the app), over a network that records what it is sent. */
function meteorFetchPackage() {
  const seen = []
  const global = { fetch: async (url, options) => { seen.push({ url, options }); return 'ok' } }
  const Package = {}
  const exports = {}
  vm.runInNewContext(meteorFetchSource, { global, Package, exports, Headers, Request, Response })
  return { seen, Package, fetch: exports.fetch, global }
}

test('meteor/fetch, loaded before the app (as Meteor does), sends the page\'s build on its dynamic imports', async () => {
  for (const arch of ['web.browser', 'web.browser.legacy']) {
    const meteor = meteorFetchPackage()
    // What the first fix did, which meteor/fetch never sees:
    meteor.global.fetch = () => { throw new Error('the replaced window.fetch is never called by meteor/fetch') }
    installArchHook(meteor.Package, arch, ORIGIN)
    // How dynamic-import calls it: a string URL (relative, or absolute on this site) and a POST.
    for (const url of [DYNAMIC_IMPORT_PATH, ORIGIN + DYNAMIC_IMPORT_PATH, ORIGIN + '/prefix' + DYNAMIC_IMPORT_PATH]) {
      meteor.seen.length = 0
      assert.equal(await meteor.fetch(url, { method: 'POST', body: '{"a":1}' }), 'ok')
      assert.equal(meteor.seen[0].url, url)
      assert.equal(meteor.seen[0].options.method, 'POST')
      assert.equal(meteor.seen[0].options.body, '{"a":1}')
      assert.equal(new Headers(meteor.seen[0].options.headers).get(ARCH_HEADER), arch, url)
    }
  }
})

test('every other request through meteor/fetch is left alone; a hook already there keeps working', async () => {
  const meteor = meteorFetchPackage()
  installArchHook(meteor.Package, 'web.browser', ORIGIN)
  const again = installArchHook(meteor.Package, 'web.browser', ORIGIN)
  assert.equal(meteor.Package['accounts-express'].handleFetch, again, 'installed once')
  const options = { method: 'GET' }
  for (const url of ['/api/v1/me', ORIGIN + '/canvas/x', 'https://elsewhere.test' + DYNAMIC_IMPORT_PATH, '/__meteor__/dynamic-import/fetchx']) {
    meteor.seen.length = 0
    await meteor.fetch(url, options)
    assert.equal(meteor.seen[0].url, url)
    assert.equal(meteor.seen[0].options, options, url)
  }
  // Headers the caller set are kept.
  meteor.seen.length = 0
  await meteor.fetch(DYNAMIC_IMPORT_PATH, { method: 'POST', headers: { 'content-type': 'application/json' } })
  assert.equal(new Headers(meteor.seen[0].options.headers).get('content-type'), 'application/json')

  // An app with accounts-express: its hook still runs, and gets the header too.
  const withAccounts = meteorFetchPackage()
  const calls = []
  withAccounts.Package['accounts-express'] = { other: 1, handleFetch(url, options, rawFetch) { calls.push(this.other); return rawFetch(url, options) } }
  installArchHook(withAccounts.Package, 'web.browser.legacy', ORIGIN)
  await withAccounts.fetch(DYNAMIC_IMPORT_PATH, { method: 'POST' })
  assert.deepEqual(calls, [1])
  assert.equal(new Headers(withAccounts.seen[0].options.headers).get(ARCH_HEADER), 'web.browser.legacy')
})

test('wired: the page pins its build before anything else loads, and the server reads it before Meteor\'s handler', () => {
  const main = app('client/main.jsx')
  const firstImport = main.match(/^import .*$/m)[0]
  assert.equal(firstImport, "import './arch-pin'")
  const pin = app('client/arch-pin.js')
  assert.match(pin, /installArchHook\(Package, arch, window\.location\.origin\)/)
  assert.doesNotMatch(pin, /window\.fetch =/, 'meteor/fetch never reads window.fetch after it loads')
  assert.match(pin, /document\.cookie = archCookie\(arch, \{ prefix, secure: window\.location\.protocol === 'https:' \}\)/)
  assert.match(pin, /visibilitychange/)
  assert.match(pin, /purgeModuleCacheOnce\(\{ indexedDB: window\.indexedDB, storage, online: window\.navigator\?\.onLine !== false \}\)/)
  const server = app('server/dynamic-import-arch.js')
  // Raw handlers run before WebAppInternals.meteorInternalHandlers, where dynamic-import listens.
  assert.match(server, /WebApp\.rawHandlers\.use\(DYNAMIC_IMPORT_PATH,/)
  assert.match(server, /clientPrograms: WebApp\.clientPrograms, identifyBrowser: WebAppInternals\.identifyBrowser/)
  assert.match(app('server/main.js'), /^import '\.\/dynamic-import-arch'$/m)
})

/** A stand-in IndexedDB: `kept` is the cache's store (null: no cache yet), `fail` makes the open fail. */
function fakeIDB({ kept = new Map([['v1', 'legacy source']]), fail = false } = {}) {
  const log = []
  const db = {
    objectStoreNames: { contains: name => kept !== null && name === 'sourcesByVersion' },
    close: () => log.push('close'),
    transaction(names, mode) {
      log.push(`txn ${names.join()} ${mode}`)
      const txn = { objectStore: () => ({ clear: () => { kept.clear(); log.push('clear'); setTimeout(() => txn.oncomplete?.(), 0) } }) }
      return txn
    },
  }
  return {
    log,
    get kept() { return kept },
    deleteDatabase() { throw new Error('never deleted: a delete waits on every other open tab') },
    open(name, version) {
      log.push(`open ${name} ${version}`)
      const request = {}
      setTimeout(() => {
        if (fail) return request.onerror?.()
        if (kept === null) {
          request.onupgradeneeded?.({ target: { transaction: { abort: () => log.push('abort') } } })
          return request.onerror?.()
        }
        return request.onsuccess?.({ target: { result: db } })
      }, 0)
      return request
    },
  }
}
const memoryStorage = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m } }

test('modules a page kept from the wrong build are emptied once per browser, online only, never by deleting the cache', async () => {
  const idb = fakeIDB()
  const storage = memoryStorage()
  assert.equal(await purgeModuleCacheOnce({ indexedDB: idb, storage, online: false }), false, 'offline the cache is what opens lazy pages')
  assert.deepEqual(idb.log, [])
  assert.equal(await purgeModuleCacheOnce({ indexedDB: idb, storage, online: true }), true)
  assert.deepEqual(idb.log, [`open ${MODULE_CACHE_DB} 2`, 'txn sourcesByVersion readwrite', 'clear', 'close'])
  assert.equal(idb.kept.size, 0)
  assert.equal(MODULE_CACHE_DB, 'MeteorDynamicImportCache', "Meteor's dynamic-import cache (dynamic-import/cache.js)")
  assert.equal(storage.getItem(MODULE_CACHE_PURGED_KEY), '1')
  assert.equal(await purgeModuleCacheOnce({ indexedDB: idb, storage, online: true }), false, 'once')
  assert.equal(idb.log.length, 4)

  // No cache yet: none is made (Meteor makes its own), and it counts as done.
  const none = fakeIDB({ kept: null })
  const fresh = memoryStorage()
  assert.equal(await purgeModuleCacheOnce({ indexedDB: none, storage: fresh, online: true }), true)
  assert.deepEqual(none.log, [`open ${MODULE_CACHE_DB} 2`, 'abort'])
  assert.equal(fresh.getItem(MODULE_CACHE_PURGED_KEY), '1')

  // A failed open (another version of the cache): tried again on the next load.
  const failing = fakeIDB({ fail: true })
  const again = memoryStorage()
  assert.equal(await purgeModuleCacheOnce({ indexedDB: failing, storage: again, online: true }), false)
  assert.equal(again.getItem(MODULE_CACHE_PURGED_KEY), null)
  assert.equal(await purgeModuleCacheOnce({ indexedDB: undefined, storage: again, online: true }), false)
  assert.equal(await purgeModuleCacheOnce({ indexedDB: idb, storage: null, online: true }), false)
})
