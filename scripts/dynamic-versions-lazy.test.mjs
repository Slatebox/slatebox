// The app's copy of Meteor's dynamic-import (web/app/packages/dynamic-import, package.js says why): the versions of the
// dynamic modules leave the eager bundle and arrive with the first import, from the server, under a key the page's
// runtime config names. These tests hold that it still caches what upstream caches, under the same kind of version (the
// hash of the module's bytes), and that a page from an earlier deploy stores nothing under a version it does not have.
// Run: node --test scripts/dynamic-versions-lazy.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const app = join(root, 'web/app')
const pkg = join(app, 'packages/dynamic-import')
const fork = JSON.parse(readFileSync(join(pkg, 'FORK.json'), 'utf8'))
const sha256 = text => createHash('sha256').update(text).digest('hex')
const manifestLib = createRequire(import.meta.url)(join(pkg, 'versions-manifest.js'))

// WebApp.encodeRuntimeConfig / decodeRuntimeConfig (webapp 2.4.1).
const encode = config => JSON.stringify(encodeURIComponent(JSON.stringify(config)))
const decode = text => JSON.parse(decodeURIComponent(JSON.parse(text)))

const manifestA = [
  { path: 'app/app.js', type: 'js', hash: 'e'.repeat(40) },
  { path: 'dynamic/imports/ui/pages/Canvas.jsx', type: 'dynamic js', hash: 'a'.repeat(40) },
  { path: 'dynamic/node_modules/slateboxjs/dist/slateboxjs.mjs', type: 'dynamic js', hash: 'b'.repeat(40) },
  { path: 'dynamic/node_modules/meteor/some_pkg/x.js', type: 'dynamic js', hash: 'c'.repeat(40) },
]
// The next deploy: the canvas page changed, the engine did not.
const manifestB = manifestA.map(item => item.path.endsWith('Canvas.jsx') ? { ...item, hash: 'd'.repeat(40) } : item)

// --- the copy stays a copy -------------------------------------------------------------------------------------------

test('the copy is of the dynamic-import that Meteor release pins (redo it from upstream when either moves)', () => {
  assert.equal(readFileSync(join(app, '.meteor/release'), 'utf8').trim(), fork.meteorRelease)
  const pinned = readFileSync(join(app, '.meteor/versions'), 'utf8').match(/^dynamic-import@(\S+)$/m)
  assert.ok(pinned, '.meteor/versions pins dynamic-import')
  assert.equal(pinned[1], fork.version)
  assert.match(readFileSync(join(pkg, 'package.js'), 'utf8'), new RegExp(`version: "${fork.version.replace(/\./g, '\\.')}"`))
})

test("upstream's other files are copied byte for byte", () => {
  for (const [name, hash] of Object.entries(fork.unchanged)) assert.equal(sha256(readFileSync(join(pkg, name))), hash, name)
})

test("the recorded upstream hashes match Meteor's installed package (when this machine has it)", (t) => {
  const upstream = join(homedir(), '.meteor/packages/dynamic-import', fork.version, 'web.browser')
  if (!existsSync(upstream)) { t.skip(`no ${upstream}`); return }
  for (const [name, hash] of Object.entries({ ...fork.unchanged, ...fork.changedFrom })) {
    assert.equal(sha256(readFileSync(join(upstream, name))), hash, `upstream ${name}`)
  }
})

test('no file carries the build tool\'s versions placeholder, so the tree is never written into the eager bundle', () => {
  for (const name of readdirSync(pkg).filter(n => n.endsWith('.js'))) {
    const text = readFileSync(join(pkg, name), 'utf8')
    assert.ok(!text.includes('__DYNAMIC_VERSIONS__'), `${name} names __DYNAMIC_VERSIONS__`)
  }
  // The bundler replaces the placeholder in the linked packages/dynamic-import.js (tools/isobuild/bundler.js).
  assert.match(readFileSync(join(pkg, 'package.js'), 'utf8'), /name: "dynamic-import"/)
})

// --- the server's tree ------------------------------------------------------------------------------------------------

test("the server's tree is upstream's shape: dynamic modules only, by path under dynamic/, with each served file's hash", () => {
  assert.deepEqual(manifestLib.versionsTree(manifestA), {
    imports: { ui: { pages: { 'Canvas.jsx': 'a'.repeat(40) } } },
    node_modules: { slateboxjs: { dist: { 'slateboxjs.mjs': 'b'.repeat(40) } }, meteor: { some_pkg: { 'x.js': 'c'.repeat(40) } } },
  })
  const a = manifestLib.versionsOf(manifestA)
  const b = manifestLib.versionsOf(manifestB)
  assert.match(a.key, manifestLib.KEY_PATTERN)
  assert.notEqual(a.key, b.key, 'a changed module changes the key')
  assert.equal(manifestLib.versionsOf(manifestA).key, a.key, 'the same build, the same key')
})

test("the page's runtime config names its build's key, once", () => {
  const { key } = manifestLib.versionsOf(manifestA)
  const before = encode({ ROOT_URL: 'http://localhost:3000/', PUBLIC_SETTINGS: { x: 1 } })
  const after = manifestLib.withVersionsKey(before, key, decode, encode)
  assert.deepEqual(decode(after), { ROOT_URL: 'http://localhost:3000/', PUBLIC_SETTINGS: { x: 1 }, dynamicImportVersions: key })
  assert.equal(manifestLib.withVersionsKey(after, key, decode, encode), null, 'already there: no change')
  assert.equal(manifestLib.withVersionsKey(before, 'not-a-key', decode, encode), null)
})

test('GET answers the running build\'s tree for its key, cached for a year; any other key 404, never cached', () => {
  const builds = [manifestLib.versionsOf(manifestB)]
  const ok = manifestLib.answer('GET', `/${builds[0].key}.json`, builds)
  assert.equal(ok.status, 200)
  assert.equal(ok.body, builds[0].json)
  assert.match(ok.headers['Cache-Control'], /max-age=31536000, immutable/)
  assert.equal(ok.headers['Access-Control-Allow-Origin'], '*')
  const stale = manifestLib.answer('GET', `/${manifestLib.versionsOf(manifestA).key}.json`, builds)
  assert.equal(stale.status, 404)
  assert.equal(stale.headers['Cache-Control'], 'no-store')
  assert.equal(manifestLib.answer('GET', '/../../etc/passwd', builds).status, 404)
  assert.equal(manifestLib.answer('POST', `/${builds[0].key}.json`, builds).status, 405)
  assert.equal(manifestLib.acceptsBrotli('gzip, deflate, br, zstd'), true)
  assert.equal(manifestLib.acceptsBrotli('gzip, br;q=0'), false)
  assert.equal(manifestLib.acceptsBrotli(undefined), false)
})

// --- the page -------------------------------------------------------------------------------------------------------

// Runs the package's client modules in a sandbox: Meteor as the page sees it, the server answering GET versions from
// the running build, and an IndexedDB stand-in that records what is read and stored.
function page({ key, running = manifestB, isProduction = true, isCordova = false, failFirst = false, hold = false, silent = 0, storeSilent = false, timers = setTimeout } = {}) {
  const calls = { versions: [], posts: [], checked: [], stored: [] }
  const builds = [manifestLib.versionsOf(running)]
  const sources = Object.fromEntries(running.filter(i => i.type === 'dynamic js').map(i => [`/${i.path.slice('dynamic/'.length)}`, `function(){/*${i.hash}*/}`]))
  let failures = failFirst ? 1 : 0
  let release = null
  const fetch = (url, options) => {
    if (options && options.method === 'POST') {
      calls.posts.push(url)
      // silent: the first requests are never answered (dropped only when the page drops them).
      if (silent > 0) { silent -= 1; return new Promise((resolve, reject) => { options.signal?.addEventListener('abort', () => reject(new Error('aborted'))) }) }
      const asked = JSON.parse(options.body)
      const out = {}
      const walk = (node, path) => { for (const [k, v] of Object.entries(node)) { const p = `${path}/${k}`; if (v === 1) { let t = out; const parts = p.split('/').filter(Boolean); parts.forEach((part, i) => { t = t[part] = i === parts.length - 1 ? sources[p] : (t[part] || {}) }) } else walk(v, p) } }
      walk(asked, '')
      // (as server.js: a page's own build is named in the answer, another build's page is refused)
      const { build, refused } = manifestLib.askedOf(new URL(url).searchParams.get('build') ?? undefined, builds)
      if (refused) return Promise.resolve({ ok: false, status: 409, json: () => Promise.resolve('another build') })
      if (build) out['/build'] = build.key
      return Promise.resolve({ ok: true, json: () => Promise.resolve(out) })
    }
    calls.versions.push(url)
    if (failures > 0) { failures -= 1; return Promise.reject(new Error('offline')) }
    const res = manifestLib.answer('GET', url.slice(url.indexOf(manifestLib.VERSIONS_PATH) + manifestLib.VERSIONS_PATH.length - 1), builds)
    const answer = { ok: res.status === 200, status: res.status, json: () => Promise.resolve(JSON.parse(res.body)) }
    // hold: the request stalls until the test lets it answer.
    if (hold) return new Promise(resolve => { release = () => resolve(answer) })
    return Promise.resolve(answer)
  }
  const Meteor = { isClient: true, isServer: false, isProduction, isCordova, settings: { public: {} }, startup: begin => begin(), absoluteUrl: p => `http://localhost:3000/${String(p).replace(/^\//, '')}` }
  const runtime = key === undefined ? {} : { dynamicImportVersions: key }
  const cache = {
    checkMany: (versions) => { calls.checked.push({ ...versions }); return storeSilent ? new Promise(() => {}) : Promise.resolve(Object.fromEntries(Object.keys(versions).map(id => [id, null]))) },
    setMany: (byId) => { calls.stored.push(Object.fromEntries(Object.entries(byId).map(([id, v]) => [id, v.version]))) },
  }
  function Module() {}
  const meteorInstall = {}
  const modules = {}
  const context = vm.createContext({ Meteor, Package: {}, __meteor_runtime_config__: runtime, fetch, Promise, Object, JSON, setTimeout: timers, clearTimeout, AbortController, console })
  context.global = context
  const load = (name, extra = {}) => {
    if (modules[name]) return modules[name].exports
    const module = { exports: {}, constructor: Module, prefetch: () => Promise.resolve() }
    modules[name] = module
    const require = (id) => {
      if (id === './cache.js') return cache
      if (id === 'meteor/modules') return { meteorInstall }
      if (id === './request-batches.js') return { makeRequestBodies: tree => [JSON.stringify(tree)] }
      return load(id.replace(/^\.\//, ''))
    }
    const source = readFileSync(join(pkg, name), 'utf8')
    vm.runInContext(`(function (require, exports, module) {${source}\n})`, context)(require, module.exports, module, extra)
    return module.exports
  }
  load('client.js')
  return { calls, meteorInstall, versions: () => load('dynamic-versions.js'), release: () => release && release() }
}

const idsOf = (...paths) => Object.fromEntries(paths.map(p => [p, { options: {} }]))
const flush = () => new Promise(r => setTimeout(r, 0))

test('the first import fetches its build\'s versions once, then looks modules up in the cache by them and stores what it fetched', async () => {
  const running = manifestB
  const { key } = manifestLib.versionsOf(running)
  const p = page({ key, running })
  assert.equal(p.versions().get('/imports/ui/pages/Canvas.jsx'), null, 'nothing before the first import')
  await Promise.all([
    p.meteorInstall.fetch(idsOf('/imports/ui/pages/Canvas.jsx')),
    p.meteorInstall.fetch(idsOf('/node_modules/slateboxjs/dist/slateboxjs.mjs')),
  ])
  assert.deepEqual(p.calls.versions, [`http://localhost:3000/__meteor__/dynamic-import/versions/${key}.json`], 'one request for both imports')
  assert.deepEqual(p.calls.checked, [
    { '/imports/ui/pages/Canvas.jsx': 'd'.repeat(40) },
    { '/node_modules/slateboxjs/dist/slateboxjs.mjs': 'b'.repeat(40) },
  ], 'each module is looked up under its current version')
  assert.deepEqual(p.calls.stored, [{ '/imports/ui/pages/Canvas.jsx': 'd'.repeat(40) }, { '/node_modules/slateboxjs/dist/slateboxjs.mjs': 'b'.repeat(40) }])
  // Meteor package ids with a colon read the tree's underscore, as upstream's get() does.
  assert.equal(p.versions().get('/node_modules/meteor/some:pkg/x.js'), 'c'.repeat(40))
  await p.meteorInstall.fetch(idsOf('/imports/ui/pages/Canvas.jsx'))
  assert.equal(p.calls.versions.length, 1, 'later imports reuse the tree')
})

test('a request never answered, or a browser store that never answers, does not hold a page\'s code forever', { timeout: 10000 }, async () => {
  // every limit passes at once here; each is checked to be the one meant
  const limits = []
  const timers = (fn, ms) => { limits.push(ms); return setTimeout(fn, 5) }
  const running = manifestB
  const { key } = manifestLib.versionsOf(running)
  const id = '/imports/ui/pages/Canvas.jsx'
  const request = page({ key, running, silent: 1, timers })
  const tree = await request.meteorInstall.fetch(idsOf(id))
  assert.equal(typeof tree.imports.ui.pages['Canvas.jsx'], 'function')
  assert.equal(request.calls.posts.length, 2, 'asked once more')
  assert.ok(limits.includes(20000))
  const store = page({ key, running, storeSilent: true, timers })
  assert.equal(typeof (await store.meteorInstall.fetch(idsOf(id))).imports.ui.pages['Canvas.jsx'], 'function', 'fetched, as on a miss')
  assert.ok(limits.includes(3000))
  // answered in time: one request, and it is never dropped
  const usual = page({ key, running })
  await usual.meteorInstall.fetch(idsOf(id))
  assert.equal(usual.calls.posts.length, 1)
})

test('after a deploy, a page of the earlier build gets no tree and no module of the later one, and stores nothing', async () => {
  const oldKey = manifestLib.versionsOf(manifestA).key
  const p = page({ key: oldKey, running: manifestB, timers: (fn, ms) => setTimeout(fn, ms > 1000 ? ms : 0) })
  // (it is loaded again as a whole: whole-page-after-release.test.mjs; here the page has no Reload)
  await assert.rejects(p.meteorInstall.fetch(idsOf('/imports/ui/pages/Canvas.jsx')), (answer) => answer.status === 409)
  assert.equal(p.calls.versions.length, 1)
  assert.deepEqual(p.calls.checked, [{}], 'no cache lookup under a version the server no longer has')
  assert.deepEqual(p.calls.stored, [], 'nothing stored: the new source is never kept under the old version')
  assert.equal(p.calls.posts.length, 6, 'another server may still have its build')
})

test('a failed versions request loads the module uncached and is asked again by the next import', async () => {
  const { key } = manifestLib.versionsOf(manifestB)
  const p = page({ key, running: manifestB, failFirst: true })
  await p.meteorInstall.fetch(idsOf('/imports/ui/pages/Canvas.jsx'))
  assert.deepEqual(p.calls.checked, [{}])
  assert.equal(p.calls.posts.length, 1)
  await flush()
  await p.meteorInstall.fetch(idsOf('/imports/ui/pages/Canvas.jsx'))
  assert.equal(p.calls.versions.length, 2)
  assert.deepEqual(p.calls.checked[1], { '/imports/ui/pages/Canvas.jsx': 'd'.repeat(40) })
})

test('where the cache is off (development, Cordova) or the page names no key, nothing is asked for', async () => {
  const { key } = manifestLib.versionsOf(manifestB)
  for (const options of [{ key, isProduction: false }, { key, isCordova: true }, {}, { key: 'x' }]) {
    const p = page(options)
    await p.meteorInstall.fetch(idsOf('/imports/ui/pages/Canvas.jsx'))
    assert.deepEqual(p.calls.versions, [], JSON.stringify(options))
    assert.equal(p.calls.posts.length, 1)
  }
})

test('the page asks for its build\'s versions as it starts, so the request is not in front of its first import', async () => {
  const { key } = manifestLib.versionsOf(manifestB)
  const p = page({ key, running: manifestB })
  assert.deepEqual(p.calls.versions, [`http://localhost:3000/__meteor__/dynamic-import/versions/${key}.json`], 'asked at page start')
  await p.meteorInstall.fetch(idsOf('/imports/ui/pages/Canvas.jsx'))
  assert.equal(p.calls.versions.length, 1, 'the first import reuses that request')
  assert.deepEqual(p.calls.checked, [{ '/imports/ui/pages/Canvas.jsx': 'd'.repeat(40) }])
})

test('a stalled versions request never holds an import: it goes on without the cache, and a late tree is still used', { timeout: 5000 }, async () => {
  const { key } = manifestLib.versionsOf(manifestB)
  const p = page({ key, running: manifestB, hold: true })
  p.versions().WAIT_MS = 20
  const tree = await p.meteorInstall.fetch(idsOf('/imports/ui/pages/Canvas.jsx'))
  assert.equal(typeof tree.imports.ui.pages['Canvas.jsx'], 'function', 'the module loaded, from the server')
  assert.deepEqual(p.calls.checked, [{}], 'no cache lookup without the versions')
  assert.equal(p.calls.posts.length, 1)
  p.release()
  await flush()
  await p.meteorInstall.fetch(idsOf('/node_modules/slateboxjs/dist/slateboxjs.mjs'))
  assert.equal(p.calls.versions.length, 1, 'the stalled request was not asked again')
  assert.deepEqual(p.calls.checked[1], { '/node_modules/slateboxjs/dist/slateboxjs.mjs': 'b'.repeat(40) }, 'the late tree keys the next import')
})
