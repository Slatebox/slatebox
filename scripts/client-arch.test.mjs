// A page and the code it imports later come from the same build (imports/api/common/client-arch.mjs):
// the page names its build on its dynamic-import requests and the server answers from that build,
// whatever the User-Agent (the service worker's can differ from the page's: Android in-app browsers).
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { ARCH_HEADER, DYNAMIC_IMPORT_PATH, MODULE_CACHE_DB, MODULE_CACHE_PURGED_KEY, archOf, pinRequestArch, pinnedArch, purgeModuleCacheOnce, withArchHeader } from '../web/app/imports/api/common/client-arch.mjs'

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
  for (const headers of [{ 'user-agent': FB_IAB }, { [ARCH_HEADER]: 'web.cordova' }, { [ARCH_HEADER]: 'nonsense' }]) {
    const req = { headers }
    assert.equal(pinRequestArch(req, { clientPrograms: PROGRAMS, identifyBrowser }), false)
    assert.equal(categorized(req), 'by-user-agent')
    assert.equal('arch' in req, false)
  }
})

test('the page adds its build to its own dynamic imports only, and leaves every other request alone', async () => {
  const seen = []
  const network = async (input, init) => { seen.push({ input, init }); return 'ok' }
  const fetch = withArchHeader(network, 'web.browser', ORIGIN)
  assert.equal(fetch.slateboxArch, 'web.browser')

  // How Meteor's dynamic-import client calls it: a string URL (relative, or absolute on this site) and a POST.
  for (const url of [DYNAMIC_IMPORT_PATH, ORIGIN + DYNAMIC_IMPORT_PATH, ORIGIN + '/prefix' + DYNAMIC_IMPORT_PATH]) {
    seen.length = 0
    assert.equal(await fetch(url, { method: 'POST', body: '{"a":1}' }), 'ok')
    assert.equal(seen[0].input, url)
    assert.equal(seen[0].init.method, 'POST')
    assert.equal(seen[0].init.body, '{"a":1}')
    assert.equal(new Headers(seen[0].init.headers).get(ARCH_HEADER), 'web.browser', url)
  }
  // Headers the caller set are kept.
  seen.length = 0
  await fetch(DYNAMIC_IMPORT_PATH, { method: 'POST', headers: { 'content-type': 'application/json' } })
  assert.equal(new Headers(seen[0].init.headers).get('content-type'), 'application/json')

  // Everything else: passed through exactly as given.
  const init = { method: 'GET' }
  for (const url of ['/api/v1/me', ORIGIN + '/canvas/x', 'https://elsewhere.test' + DYNAMIC_IMPORT_PATH, '/__meteor__/dynamic-import/fetchx']) {
    seen.length = 0
    await fetch(url, init)
    assert.equal(seen[0].input, url)
    assert.equal(seen[0].init, init, url)
  }
  const request = new Request(ORIGIN + '/api/v1/me')
  seen.length = 0
  await fetch(request)
  assert.equal(seen[0].input, request)
  assert.equal(seen[0].init, undefined)
})

test('wired: the page pins its build before anything else loads, and the server reads it before Meteor\'s handler', () => {
  const main = app('client/main.jsx')
  const firstImport = main.match(/^import .*$/m)[0]
  assert.equal(firstImport, "import './arch-pin'")
  const pin = app('client/arch-pin.js')
  assert.match(pin, /window\.fetch = withArchHeader\(window\.fetch\.bind\(window\), archOf\(Meteor\.isModern\), window\.location\.origin\)/)
  assert.match(pin, /!window\.fetch\.slateboxArch/, 'wrapped once')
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
