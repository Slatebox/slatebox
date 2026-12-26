// While a release rolls out, old and new servers stand behind one address, and a page of one build may ask a server of the
// other for its later files. The names are the same, the text is not: the page broke ("This page stopped working"), and the
// text was kept in the browser under the page's own versions, so it broke after every reload. The app's own client and
// server code of web/app/packages/dynamic-import play here, page against server; the browser's store and Meteor's Reload
// are stood in for. Two real builds behind one address were walked in a browser when this was written (docs/offline.md).
// Run: node --test scripts/whole-page-after-release.test.mjs
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { after, test } from 'node:test'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { createDynamicImportCache } from '../web/app/server/launch/dynamic-import-cache.mjs'

const pkg = resolve(dirname(fileURLToPath(import.meta.url)), '../web/app/packages/dynamic-import')
const node = createRequire(import.meta.url)
const manifestLib = node(join(pkg, 'versions-manifest.js'))
const folder = mkdtempSync(join(tmpdir(), 'two-builds-'))
after(() => rmSync(folder, { recursive: true, force: true }))

const CANVAS = '/imports/ui/pages/Canvas.jsx'
const UTILS = '/imports/api/common/utils.js'
const run = (name, context, require) => {
  const module = { exports: {}, constructor: context.Module ?? function Module() {}, prefetch: () => Promise.resolve() }
  vm.runInContext(`(function (require, exports, module) {${readFileSync(join(pkg, name), 'utf8')}\n})`, context)(require, module.exports, module)
  return module.exports
}

/** A server of the build `name`, with the package's own server.js. `before`: one from before pages named their build (2.76). */
function server(name, { before = false } = {}) {
  const programs = {}, info = {}
  for (const arch of ['web.browser', 'web.browser.legacy']) {
    const root = join(folder, name, arch, 'dynamic')
    const manifest = [CANVAS, UTILS].map((id) => {
      mkdirSync(dirname(join(root, id)), { recursive: true })
      writeFileSync(join(root, id), `function(){/* ${id} of ${name}, ${arch} */}`)
      return { type: 'dynamic js', path: `dynamic${id}`, hash: Buffer.from(`${name} ${arch} ${id}`).toString('hex').slice(0, 40).padEnd(40, '0') }
    })
    programs[arch] = { manifest }
    info[arch] = { dynamicRoot: root }
  }
  const handlers = {}
  let started = null
  const webapp = { WebApp: { clientPrograms: programs, addRuntimeConfigHook() {}, categorizeRequest: (request) => ({ arch: request.arch ?? 'web.browser' }) }, WebAppInternals: { meteorInternalHandlers: { use: (path, handler) => { handlers[path] = handler } } } }
  const context = vm.createContext({ Meteor: { startup: (fn) => { started = fn }, isDevelopment: false }, Package: { webapp }, dynamicImportInfo: info, Buffer, console, process })
  context.global = context
  const require = (id) => {
    if (id === './client.js') return { setSecretKey() {} }
    if (id === './security.js') return {}
    if (id === 'meteor/meteor') return context
    if (id === 'meteor/inter-process-messaging') return { onMessage() {} }
    if (id === './versions-manifest.js') return manifestLib
    return id.startsWith('./') ? run(id.slice(2), context, require) : node(id)
  }
  run('server.js', context, require)
  started()
  const post = (url, body, { arch } = {}) => new Promise((done) => {
    const request = Object.assign(new EventEmitter(), { method: 'POST', headers: {}, query: before ? {} : Object.fromEntries(new URL(url).searchParams), arch, resume() {} })
    let status = 0
    handlers['/__meteor__/dynamic-import/fetch'](request, { setHeader() {}, writeHead(code) { status = code }, end: (text) => done({ ok: status === 200, status, json: async () => JSON.parse(text) }) })
    request.emit('data', Buffer.from(body)); request.emit('end')
  })
  const builds = Object.entries(programs).map(([arch, { manifest }]) => ({ ...manifestLib.versionsOf(manifest), arch }))
  return { name, post, builds, key: builds[0].key }
}

/** The same server with the app's own cache of answers in front, as it runs in production (server/launch/meteor.js). */
function kept(one) {
  const cache = createDynamicImportCache({ brotli: null, minBytes: 1, archOf: () => 'web.browser', fetchUpstream: async ({ body, req }) => { const { status, json } = await one.post(`https://app.example${req.url}`, body); return { status, headers: {}, body: Buffer.from(JSON.stringify(await json())) } } })
  const post = (url, body) => new Promise((done) => {
    let status = 0
    const request = Object.assign(Readable.from([Buffer.from(body)]), { method: 'POST', headers: {}, url: `/__meteor__/dynamic-import/fetch${new URL(url).search}` })
    cache.handle(request, { setHeader() {}, writeHead(code) { status = code }, end: (text) => done({ ok: status === 200, status, json: async () => JSON.parse(text) }) }, () => assert.fail('passed on'))
  })
  return { ...one, post, counts: cache.stats }
}

/** The tab's sessionStorage: it works, is full, takes nothing without a word, or may not be used at all. */
const tabOf = (how = 'works', held = new Map()) => {
  if (how === 'blocked') return () => { throw new Error('SecurityError') }
  const tab = { getItem: (name) => held.get(name) ?? null, setItem(name, value) { if (how === 'full') throw new Error('QuotaExceededError'); if (how === 'works') held.set(name, value) } }
  return () => tab
}

/** A page of `own`'s build. `servers`: who answers its requests, in turn (the last one from then on). */
function page(own, servers, { store = new Map(), tab = tabOf(), key = own.key, production = true, legacy = false } = {}) {
  const asked = [], stored = [], reloads = [], waits = []
  const answers = (list) => (list.length > 1 ? list.shift() : list[0])
  const fetch = async (url, options) => {
    if (options?.method !== 'POST') return { ok: true, status: 200, json: async () => JSON.parse(own.builds.find((one) => one.key === key).json) }
    const from = answers(servers)
    asked.push(from.name)
    return from.post(url, options.body, { arch: legacy ? 'web.browser.legacy' : 'web.browser' })
  }
  const Reload = { _reload: () => { reloads.push('Meteor') } }
  function Module() {}
  const Meteor = { isClient: true, isProduction: production, settings: { public: {} }, absoluteUrl: (path) => `https://app.example${path}` }
  const context = vm.createContext({ Meteor, Module, Package: { reload: { Reload } }, __meteor_runtime_config__: { dynamicImportVersions: key }, fetch, AbortController, clearTimeout, console, setTimeout: (fn, ms) => { waits.push(ms); return setTimeout(fn, ms > 1000 && ms !== 15000 ? ms : 0) } })
  context.global = context
  Object.defineProperty(context, 'sessionStorage', { get: tab })
  Object.assign(context, { Event, dispatchEvent: ({ type }) => { reloads.push(type) } })
  const cache = { checkMany: async (versions) => Object.fromEntries(Object.entries(versions).map(([id, version]) => [id, store.get(version) ?? null])), setMany: (all) => { for (const [id, { version, source }] of Object.entries(all)) { stored.push(id); store.set(version, source) } } }
  const meteorInstall = {}
  const made = {}
  const require = (id) => {
    if (id === './cache.js') return cache
    if (id === 'meteor/modules') return { meteorInstall }
    made[id] ??= run(id.slice(2), context, require)
    return made[id]
  }
  run('client.js', context, require)
  // the text a page would run for `id`
  let sources = {}
  context.eval = (text) => { sources = text; return { apply() {} } }
  const ask = (id) => meteorInstall.fetch({ [id]: { options: { eval: context.eval } } })
  const get = async (id) => { const tree = await meteorInstall.fetch({ [id]: { options: { eval: context.eval } } }); id.split('/').filter(Boolean).reduce((at, part) => at[part], tree)(); return /of (\w+), (\S+) \*/.exec(sources).slice(1).join(' ') }
  return { get, ask, asked, stored, reloads, waits, store }
}
const refused = (answer) => answer.status === 409

test('a page and a server of one build: as ever, one request, and what came is kept', async () => {
  const now = server('new')
  const p = page(now, [now])
  assert.equal(await p.get(CANVAS), 'new web.browser')
  assert.deepEqual([p.asked, p.stored, p.reloads], [['new'], [CANVAS], []])
  const again = page(now, [server('old')], { store: p.store })
  assert.equal(await again.get(CANVAS), 'new web.browser', 'read from the browser')
  assert.deepEqual(again.asked, [])
})

for (const [what, old] of [['refuses it', server('old')], ['is of before pages named their build', server('old', { before: true })]]) {
  test(`a server of another build ${what}: asked again, the page's own build answers, and only its text is run and kept`, async () => {
    const now = server('new')
    const p = page(now, [old, old, now])
    assert.equal(await p.get(CANVAS), 'new web.browser')
    assert.deepEqual([p.asked, p.reloads], [['old', 'old', 'new'], []])
    assert.equal(await page(now, [old], { store: p.store }).get(CANVAS), 'new web.browser', 'after a reload too')
  })

  test(`no server of the page's build is left, and the other one ${what}: the page is loaded again, whole, once, and nothing is kept`, async () => {
    const now = server('new')
    const tab = tabOf()
    const p = page(now, [old], { tab })
    await assert.rejects(p.get(CANVAS))
    assert.equal(p.asked.length, 6)
    assert.deepEqual(p.reloads, ['sb:reload', 'Meteor'], "words typed before the app are kept, then Meteor's own reload: what waits to be saved goes first")
    assert.deepEqual([p.stored, p.store.size], [[], 0])
    assert.ok(p.waits.includes(15000), 'the page is not held for good when that reload does not come')
    // the page that came of it
    const next = page(now, [old], { tab })
    await assert.rejects(next.get(CANVAS))
    assert.deepEqual([next.reloads, next.stored], [[], []], 'told instead, never a loop')
    // the next release, on a tab that stays open
    const later = page(server('newer'), [now], { tab })
    await assert.rejects(later.get(CANVAS))
    assert.equal(later.reloads.length, 2)
  })
}

test('several parts refused at once: the page is loaded again once, and none of them says before that the page stopped', async () => {
  const p = page(server('new'), [server('old')])
  const ends = []
  await Promise.all([CANVAS, UTILS, '/imports/ui/components/Other.jsx'].map((id) => p.ask(id).catch(() => ends.push(p.waits.filter((ms) => ms === 15000).length))))
  assert.deepEqual([p.reloads, ends], [['sb:reload', 'Meteor'], [3, 3, 3]], 'each waited for the reload')
  await assert.rejects(p.get(CANVAS))
  assert.equal(p.waits.at(-1), 0, 'and where it never came, the person is told from then on')
})

test('pages of two builds in turn, each refused by the other\'s server: each build loads itself again once, not in a circle', async () => {
  const tab = tabOf()
  const reloads = []
  for (const [own, other] of [['new', 'old'], ['old', 'new'], ['new', 'old'], ['old', 'new'], ['new', 'old']]) {
    const p = page(server(own), [server(other)], { tab })
    await assert.rejects(p.get(CANVAS))
    reloads.push(p.reloads.length)
  }
  assert.deepEqual(reloads, [2, 2, 0, 0, 0], 'the words are kept and the page loads again: once for either build')
})

test('where the browser keeps nothing for the tab, the page never loads itself again: once could not be told from always', async () => {
  for (const how of ['blocked', 'full', 'takes nothing']) {
    const p = page(server('new'), [server('old')], { tab: tabOf(how) })
    await assert.rejects(p.get(CANVAS), refused)
    assert.deepEqual([p.asked.length, p.reloads], [6, []], how)
  }
})

test("the server's kept answers: one for a page of before is never given to a page that names its build, nor the other way round", async () => {
  const now = kept(server('new'))
  const body = JSON.stringify({ imports: { ui: { pages: { 'Canvas.jsx': 1 } } } })
  const url = 'https://app.example/__meteor__/dynamic-import/fetch'
  assert.equal((await (await now.post(url, body)).json())['/build'], undefined, 'an open page of before asks first')
  for (let i = 0; i < 2; i += 1) {
    const p = page(now, [now])
    assert.equal(await p.get(CANVAS), 'new web.browser')
    assert.deepEqual([p.asked, p.reloads], [['new'], []])
  }
  assert.equal((await now.post(`${url}?build=${'0'.repeat(32)}`, body)).status, 409, 'another build is refused, whatever is kept')
  assert.equal((await (await now.post(url, body)).json())['/build'], undefined)
  assert.ok(now.counts().hits >= 2, 'and each is kept for the next like it')
})

test('an old page keeps nothing of the new build, so the old build still opens when a release is taken back', async () => {
  const [old, now] = [server('old'), server('new')]
  const p = page(old, [now])
  await assert.rejects(p.get(CANVAS), refused)
  assert.equal(await page(old, [old], { store: p.store }).get(CANVAS), 'old web.browser')
})

test("the page's build decides the files, whatever browser the request looks like", async () => {
  const now = server('new')
  assert.equal(await page(now, [now], { legacy: true }).get(CANVAS), 'new web.browser')
  assert.equal(await page(now, [now], { key: now.builds[1].key }).get(CANVAS), 'new web.browser.legacy')
})

test('a page from before this one names no build and is answered as ever; one in development neither names nor checks it', async () => {
  const now = server('new')
  const body = JSON.stringify({ imports: { api: { common: { 'utils.js': 1 } } } })
  const plain = await (await now.post('https://app.example/x', body)).json()
  assert.deepEqual(Object.keys(plain), ['imports'])
  assert.equal((await now.post(`https://app.example/x?build=${'0'.repeat(32)}`, body)).status, 409)
  assert.equal((await now.post('https://app.example/x?build=', body)).status, 409)
  assert.equal(await page(now, [server('old')], { production: false }).get(CANVAS), 'old web.browser')
})

test('a module no server has is missing as before, not taken for another build', async () => {
  const now = server('new')
  const answer = await (await now.post(`https://app.example/x?build=${now.key}`, JSON.stringify({ imports: { 'gone.js': 1 } }))).json()
  assert.deepEqual(answer, { '/build': now.key })
})
