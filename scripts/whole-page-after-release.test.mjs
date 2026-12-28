// While a release rolls out, old and new servers stand behind one address, and a page of one build may ask a server of the
// other for its later files. The names are the same, the text is not: the page broke ("This page stopped working"), and the
// text was kept in the browser under the page's own versions, so it broke after every reload. The app's own client and
// server code of web/app/packages/dynamic-import play here, page against server; the browser's store and Meteor's Reload
// are stood in for. Two real builds behind one address were walked in a browser when this was written (docs/offline.md).
// Run: node --test scripts/whole-page-after-release.test.mjs
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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
  const starts = []
  const webapp = { WebApp: { clientPrograms: programs, addRuntimeConfigHook() {}, categorizeRequest: (request) => ({ arch: request.arch ?? 'web.browser' }) }, WebAppInternals: { meteorInternalHandlers: { use: (path, handler) => { handlers[path] = handler } } } }
  const context = vm.createContext({ Meteor: { startup: (fn) => { starts.push(fn) }, isServer: true, isClient: false, isProduction: true, isDevelopment: false, settings: {} }, Package: { webapp, reload: {} }, dynamicImportInfo: info, Buffer, console, process })
  context.global = context
  const require = (id) => {
    // (client.js is the real one: the package's server loads it too, where Package.reload is there and holds nothing)
    if (id === './security.js') return {}
    if (id === 'meteor/meteor') return context
    if (id === 'meteor/inter-process-messaging') return { onMessage() {} }
    if (id === 'meteor/modules') return { meteorInstall: {} }
    if (id === './versions-manifest.js') return manifestLib
    return id.startsWith('./') ? run(id.slice(2), context, require) : node(id)
  }
  run('server.js', context, require)
  for (const begin of starts) begin()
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
  const tab = { getItem: (name) => held.get(name) ?? null, setItem(name, value) { if (how === 'full') throw new Error('QuotaExceededError'); if (how === 'works') held.set(name, String(value)) } }
  return () => tab
}

const clockOf = (now = 1_800_000_000_000) => {
  const waiting = []
  return { now, later(ms, fn) { waiting.push([this.now + ms, fn]) }, pass(ms) { this.now += ms; for (const one of waiting.splice(0)) { if (one[0] <= this.now) one[1](); else waiting.push(one) } } }
}
/** A page of `own`'s build. `servers`: who answers its requests, in turn (the last one from then on). */
// `clock.now`: the time of day; `clock.pass(ms)` lets it go on, for this page's long waits too.
function page(own, servers, { store = new Map(), tab = tabOf(), key = own.key, production = true, legacy = false, clock = clockOf(), busy = false } = {}) {
  const asked = [], stored = [], reloads = [], waits = []
  const answers = (list) => (list.length > 1 ? list.shift() : list[0])
  const fetch = async (url, options) => {
    if (options?.method !== 'POST') return { ok: true, status: 200, json: async () => JSON.parse(own.builds.find((one) => one.key === key).json) }
    const from = answers(servers)
    asked.push(from.name)
    return from.post(url, options.body, { arch: legacy ? 'web.browser.legacy' : 'web.browser' })
  }
  // Meteor's reload: whoever has something to finish first may hold it, and asks again (reload 1.3.3; `busy`: a save on its way)
  const holds = [() => [!p.busy]]
  let asks = false
  const again = () => { if (holds.map((one) => one(again, {})).every(([ready]) => ready)) reloads.push('Meteor') }
  const Reload = { _onMigrate: (hold) => { holds.push(hold) }, _reload: () => { if (!asks) { asks = true; again() } } }
  function Module() {}
  const Meteor = { isClient: true, isProduction: production, settings: { public: {} }, absoluteUrl: (path) => `https://app.example${path}`, startup: (begin) => { starts.push(begin) } }
  const starts = []
  const context = vm.createContext({ Date: { now: () => clock.now }, Meteor, Module, Package: { reload: { Reload } }, __meteor_runtime_config__: { dynamicImportVersions: key }, fetch, AbortController, clearTimeout, console, setTimeout: (fn, ms) => { waits.push(ms); if (ms > 20000) { clock.later(ms, fn); return 0 } return setTimeout(fn, ms > 1000 && ms !== 15000 ? ms : 0) } })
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
  starts.forEach((begin) => begin())
  // (what Meteor does when its live connection reaches a server of another build)
  const p = { gate: (may) => { context.sbMayReload = may }, get, ask, asked, stored, reloads, waits, store, busy, again, otherServer: Reload._reload, signsInElsewhere: () => holds.map((one) => one(() => {}, { immediateMigration: true })).every(([ready]) => ready) }
  return p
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
    const later = page(server('newer'), [now], { tab, clock: clockOf(1_800_003_600_000) })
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

test('pages of two builds in turn, each refused by the other\'s server: the tab loads itself again once, not in a circle', async () => {
  const tab = tabOf()
  const reloads = []
  for (const [own, other] of [['new', 'old'], ['old', 'new'], ['new', 'old'], ['old', 'new'], ['new', 'old']]) {
    const p = page(server(own), [server(other)], { tab })
    await assert.rejects(p.get(CANVAS))
    reloads.push(p.reloads.length)
  }
  assert.deepEqual(reloads, [2, 0, 0, 0, 0], 'the words are kept and the page loads again: once in all')
})

// Without a sticky cookie every request goes to the next server, the page's live connection too: Meteor loads the page again as soon as
// that reaches a server of another build. Two builds in turn did so 414 times in 45 s.
test("Meteor's own reload after a release: once in ten minutes for a tab, then the page stays as it is until the ten minutes are over", () => {
  const [tab, clock] = [tabOf(), clockOf()]
  const loads = []
  for (const own of ['old', 'new', 'old', 'new']) {
    const p = page(server(own), [server(own)], { tab, clock })
    p.otherServer()
    loads.push(p.reloads.length)
  }
  assert.deepEqual(loads, [2, 0, 0, 0], 'the first with the words typed before the app, then none')
  const held = page(server('new'), [server('new')], { tab, clock })
  held.otherServer()
  clock.pass(599_000)
  assert.deepEqual(held.reloads, [])
  clock.pass(2000)
  assert.deepEqual(held.reloads, ['sb:reload', 'Meteor'], 'nobody stays on an old page for good')
  const next = page(server('newer'), [server('newer')], { tab, clock })
  clock.pass(3_600_000)
  next.otherServer()
  assert.deepEqual(next.reloads, ['sb:reload', 'Meteor'], 'a page that was open for a while goes at once, as ever')
})

test("Meteor's own reload where the browser keeps nothing for the tab: a page just opened waits, one open for ten minutes goes at once", () => {
  for (const how of ['blocked', 'full', 'takes nothing']) {
    const [tab, clock] = [tabOf(how), clockOf()]
    const p = page(server('old'), [server('old')], { tab, clock })
    p.otherServer()
    assert.deepEqual(p.reloads, [], how)
    clock.pass(600_001)
    assert.deepEqual(p.reloads, ['sb:reload', 'Meteor'], how)
    const open = page(server('new'), [server('new')], { tab, clock })
    clock.pass(600_001)
    open.otherServer()
    assert.deepEqual(open.reloads, ['sb:reload', 'Meteor'], how)
  }
})

test('a reload that waits for a save goes when the save is through, however long that took, and is still the only one', () => {
  const [tab, clock] = [tabOf(), clockOf()]
  const p = page(server('old'), [server('old')], { tab, clock, busy: true })
  p.otherServer()
  clock.pass(700_000)
  p.busy = false
  p.again()
  assert.equal(p.reloads.at(-1), 'Meteor')
  const next = page(server('new'), [server('new')], { tab, clock })
  next.otherServer()
  assert.deepEqual(next.reloads, [])
})

test('a page in use says no and asks again itself; its yes is still once in ten minutes, and the person\'s own Reload is not', () => {
  const [tab, clock] = [tabOf(), clockOf()]
  const p = page(server('old'), [server('old')], { tab, clock })
  let may = 0
  let retry = null
  p.gate((again) => { retry = again; return may })
  p.otherServer()
  clock.pass(700_000)
  assert.deepEqual([p.reloads, tab().getItem('sb.whole')], [[], null], 'nothing kept, nothing counted, however long it takes')
  may = 1
  retry()
  assert.deepEqual(p.reloads, ['sb:reload', 'Meteor'])
  // the page that came of it hears of the other build at once
  const next = page(server('new'), [server('new')], { tab, clock })
  next.gate(() => may)
  next.otherServer()
  assert.deepEqual(next.reloads, [], 'not a circle')
  may = 2
  next.again()
  assert.deepEqual(next.reloads, ['sb:reload', 'Meteor'], 'a person who presses Reload is never told no')
})

test('in development every change of the code still loads the page again', () => {
  const tab = tabOf()
  for (let i = 0; i < 3; i += 1) { const p = page(server('new'), [server('new')], { tab, production: false }); p.otherServer(); assert.equal(p.reloads.at(-1), 'Meteor') }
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

test('a sign-in that leaves for another site is not held, and does not count as the reload of a release', async () => {
  const p = page(server('old'), [server('old')])
  assert.equal(p.signsInElsewhere(), true)
  assert.deepEqual(p.reloads, [])
  p.otherServer()
  assert.deepEqual(p.reloads, ['sb:reload', 'Meteor'], 'the release a moment later is not made to wait')
})

// (a line in client.js that only a page can run stopped the server as it started: the server loads that file too. The files
// each side gets are the ones package.js names)
test('every file of the package loads and starts up as the server and as the browser load it', () => {
  const files = readdirSync(pkg).filter((name) => name.endsWith('.js') && name !== 'package.js')
  const sides = { server: new Set(), client: new Set() }
  const add = (names, where = ['client', 'server']) => { for (const side of [where].flat()) for (const name of [names].flat()) sides[side].add(name) }
  const api = { use() {}, export() {}, versionsFrom() {}, mainModule: add, addFiles: add }
  vm.runInNewContext(readFileSync(join(pkg, 'package.js'), 'utf8'), { Package: { describe() {}, onUse: (fn) => fn(api), onTest() {} }, Npm: { depends() {} } })
  assert.deepEqual([...new Set([...sides.server, ...sides.client])].sort(), files.sort(), 'package.js names every file')
  for (const [side, names] of Object.entries(sides)) {
    for (const production of [true, false]) {
      const starts = [], holds = []
      const isServer = side === 'server'
      // (Meteor's reload package is on both sides; only the browser's exports Reload)
      const Package = { reload: isServer ? {} : { Reload: { _onMigrate: (hold) => { holds.push(hold) } } }, webapp: { WebApp: { clientPrograms: {}, addRuntimeConfigHook() {} }, WebAppInternals: { meteorInternalHandlers: { use() {} } } } }
      const Meteor = { isServer, isClient: !isServer, isProduction: production, isDevelopment: !production, settings: { public: {} }, absoluteUrl: String, startup: (fn) => { starts.push(fn) } }
      const context = vm.createContext({ Meteor, Package, console, __meteor_runtime_config__: {}, dynamicImportInfo: {}, setTimeout, clearTimeout, ...(isServer ? { Buffer, process } : { fetch() {}, sessionStorage: tabOf()(), dispatchEvent() {}, Event }) })
      context.global = context
      const made = {}
      const require = (id) => {
        if (id.startsWith('./')) return made[id] ??= run(id.slice(2), context, require)
        if (id.startsWith('meteor/')) return { Meteor, meteorInstall: {}, onMessage() {} }
        assert.ok(isServer, `the browser has no ${id}`)
        return node(id)
      }
      for (const name of names) assert.doesNotThrow(() => { made[`./${name}`] ?? require(`./${name}`) }, `${name}, ${side}`)
      assert.ok(starts.length, `${side} starts something`)
      for (const begin of starts) assert.doesNotThrow(begin, `start, ${side}, production ${production}`)
      assert.equal(holds.length, !isServer && production ? 1 : 0, "only a page in production holds Meteor's reload")
    }
  }
})
