// Launch-traffic guards (web/app/server/launch, server/migrations/launch-indexes-001.mjs):
// the dynamic-import answers kept in memory, the public files' cache headers, the busy page, the
// guest limit per address and the first-visit indexes.
// Run: node --test scripts/launch-hardening.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import http from 'node:http'
import { brotliDecompressSync, gunzipSync } from 'node:zlib'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createDynamicImportCache, cacheKey, acceptsBrotli, acceptsGzip, DYNAMIC_IMPORT_PATH } from '../web/app/server/launch/dynamic-import-cache.mjs'
import { publicFileCacheControl, staticCacheHandler, FONT_CACHE, ASSET_CACHE } from '../web/app/server/launch/static-cache.mjs'
import { mountCourseRoutes, pictureKeeper } from '../web/app/server/learn/course-og.mjs'
import { busyHandler, busyPage, createBusyGate, isPageLoad } from '../web/app/server/launch/busy.mjs'
import { ensureLaunchIndexes, LAUNCH_INDEXES } from '../web/app/server/migrations/launch-indexes-001.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

// A real HTTP server with the cache in front of a stand-in for Meteor's handler, as on a pod.
async function serve({ answer = (body) => JSON.stringify({ modules: body.toString(), pad: 'x'.repeat(40000) }), status = 200, ...options } = {}) {
  let upstreamCalls = 0
  let server
  const fetchUpstream = ({ body, req, bypassHeader, bypassValue }) => new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port: server.address().port, method: 'POST', path: req.url, headers: { 'content-length': body.length, [bypassHeader]: bypassValue, 'accept-encoding': 'identity' } }, (res) => {
      const chunks = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }))
    })
    r.on('error', reject)
    r.end(body)
  })
  const cache = createDynamicImportCache({ fetchUpstream, archOf: (req) => req.headers['x-arch'] || 'web.browser', ...options })
  server = http.createServer((req, res) => cache.handle(req, res, () => {
    // Meteor's dynamic-import handler, as the loopback reaches it
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      upstreamCalls += 1
      const out = answer(Buffer.concat(chunks))
      res.writeHead(status, { 'Content-Type': 'application/json' })
      res.end(out)
    })
  }))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const post = (body, headers = {}, path = DYNAMIC_IMPORT_PATH) => new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port: server.address().port, method: 'POST', path, headers: { 'content-type': 'text/plain', 'accept-encoding': 'gzip', ...headers } }, (res) => {
      const chunks = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => {
        const raw = Buffer.concat(chunks)
        resolve({ status: res.statusCode, headers: res.headers, body: res.headers['content-encoding'] === 'gzip' ? gunzipSync(raw).toString() : res.headers['content-encoding'] === 'br' ? brotliDecompressSync(raw).toString() : raw.toString(), wire: raw.length })
      })
    })
    r.on('error', reject)
    r.end(body)
  })
  return { post, cache, calls: () => upstreamCalls, close: () => new Promise((resolve) => server.close(resolve)) }
}

test('the same first-visit request is answered once by Meteor, then from memory, gzipped', async () => {
  const s = await serve()
  try {
    const first = await s.post('{"enterprise":{"client":{"index.jsx":1}}}')
    const second = await s.post('{"enterprise":{"client":{"index.jsx":1}}}')
    assert.equal(first.status, 200)
    assert.equal(second.status, 200)
    assert.equal(second.body, first.body)
    assert.equal(second.headers['content-encoding'], 'gzip')
    assert.equal(second.headers['access-control-allow-origin'], '*')
    assert.equal(second.headers['content-type'], 'application/json')
    assert.equal(s.calls(), 1)
    assert.deepEqual({ hits: s.cache.stats().hits, misses: s.cache.stats().misses, entries: s.cache.stats().entries }, { hits: 1, misses: 1, entries: 1 })
  } finally { await s.close() }
})

// First load, 2026-12-06: a browser that takes brotli gets the kept answer at quality 11 once it is made (in the
// background, after the first answer went out gzipped); others keep gzip.
test('a kept answer gets a brotli copy for browsers that take it; gzip-only and br;q=0 clients keep gzip', async () => {
  const s = await serve({ answer: (body) => JSON.stringify({ modules: body.toString(), code: Array.from({ length: 3000 }, (_, i) => `function m${i % 97}(a){return a+${i % 13}}`).join(';') }) })
  try {
    const first = await s.post('{"enterprise":1}', { 'accept-encoding': 'gzip, deflate, br' })
    assert.equal(first.headers['content-encoding'], 'gzip', 'the first answer does not wait for brotli')
    await s.cache.brotliSettled()
    const br = await s.post('{"enterprise":1}', { 'accept-encoding': 'gzip, deflate, br' })
    assert.equal(br.headers['content-encoding'], 'br')
    assert.equal(br.body, first.body)
    assert.ok(br.wire < first.wire, `brotli ${br.wire} < gzip ${first.wire}`)
    assert.equal((await s.post('{"enterprise":1}', { 'accept-encoding': 'gzip' })).headers['content-encoding'], 'gzip')
    assert.equal((await s.post('{"enterprise":1}', { 'accept-encoding': 'gzip, br;q=0' })).headers['content-encoding'], 'gzip')
    assert.equal(s.cache.stats().brotli, 1)
    assert.equal(s.calls(), 1)
    assert.equal(acceptsBrotli('gzip, br'), true)
    assert.equal(acceptsBrotli('br;q=0'), false)
  } finally { await s.close() }
})

test('brotli off (brotli: null) and a brotli failure keep gzip answers working', async () => {
  const off = await serve({ brotli: null })
  try {
    await off.post('{"a":1}', { 'accept-encoding': 'br, gzip' })
    await off.cache.brotliSettled()
    assert.equal((await off.post('{"a":1}', { 'accept-encoding': 'br, gzip' })).headers['content-encoding'], 'gzip')
  } finally { await off.close() }
  const failing = await serve({ brotli: async () => { throw new Error('boom') }, log: { warn: () => {} } })
  try {
    await failing.post('{"a":1}', { 'accept-encoding': 'br, gzip' })
    await failing.cache.brotliSettled()
    const again = await failing.post('{"a":1}', { 'accept-encoding': 'br, gzip' })
    assert.equal(again.status, 200)
    assert.equal(again.headers['content-encoding'], 'gzip')
  } finally { await failing.close() }
})

test('a client that takes no gzip gets the plain answer', async () => {
  const s = await serve()
  try {
    await s.post('{"a":1}')
    const plain = await s.post('{"a":1}', { 'accept-encoding': 'identity' })
    assert.equal(plain.headers['content-encoding'], undefined)
    assert.match(plain.body, /"modules":"\{\\"a\\":1\}"/)
  } finally { await s.close() }
})

test('different bodies, builds and keys are different answers', async () => {
  const s = await serve()
  try {
    await s.post('{"a":1}')
    await s.post('{"b":1}')
    await s.post('{"a":1}', { 'x-arch': 'web.browser.legacy' })
    await s.post('{"a":1}', {}, `${DYNAMIC_IMPORT_PATH}?key=server-key`)
    assert.equal(s.calls(), 4)
    assert.notEqual(cacheKey({ arch: 'web.browser', body: Buffer.from('x') }), cacheKey({ arch: 'web.browser.legacy', body: Buffer.from('x') }))
  } finally { await s.close() }
})

test('visitors arriving together while Meteor answers wait for one answer', async () => {
  const s = await serve()
  try {
    const all = await Promise.all(Array.from({ length: 8 }, () => s.post('{"same":1}')))
    assert.ok(all.every((r) => r.status === 200 && r.body === all[0].body))
    assert.equal(s.calls(), 1)
  } finally { await s.close() }
})

test('errors and small answers are passed on and never kept', async () => {
  const bad = await serve({ status: 400, answer: () => JSON.stringify('bad request') })
  try {
    const r1 = await bad.post('nope')
    const r2 = await bad.post('nope')
    assert.equal(r1.status, 400)
    assert.equal(r2.body, '"bad request"')
    assert.equal(bad.calls(), 2)
    assert.equal(bad.cache.stats().entries, 0)
  } finally { await bad.close() }
  const small = await serve({ answer: () => '{}' })
  try {
    await small.post('{"a":1}')
    await small.post('{"a":1}')
    assert.equal(small.calls(), 2)
  } finally { await small.close() }
})

test('memory stays under maxBytes: the least recently used answer goes first', async () => {
  const s = await serve({ maxBytes: 100000 })
  try {
    await s.post('{"a":1}')
    await s.post('{"b":1}')
    await s.post('{"c":1}')
    const { bytes, entries, dropped } = s.cache.stats()
    assert.ok(bytes <= 100000, `kept ${bytes} bytes`)
    assert.ok(entries >= 1 && dropped >= 1)
  } finally { await s.close() }
})

test('a request over Meteor\'s 1 MiB limit is refused as Meteor refuses it; other requests pass by', async () => {
  const s = await serve()
  try {
    const big = await s.post(Buffer.alloc(1024 * 1024 + 10, 97), { 'transfer-encoding': 'chunked' })
    assert.equal(big.status, 413)
    assert.equal(big.body, '"request too large"')
  } finally { await s.close() }
  let passed = 0
  const cache = createDynamicImportCache({ fetchUpstream: async () => { throw new Error('not called') }, archOf: () => 'web.browser' })
  await cache.handle({ method: 'GET', url: DYNAMIC_IMPORT_PATH, headers: {} }, {}, () => { passed += 1 })
  await cache.handle({ method: 'POST', url: '/api/v1/slates', headers: {} }, {}, () => { passed += 1 })
  assert.equal(passed, 2)
})

test('gzip acceptance reads q-values', () => {
  assert.equal(acceptsGzip('gzip, br'), true)
  assert.equal(acceptsGzip('br;q=1, gzip;q=0'), false)
  assert.equal(acceptsGzip('*'), true)
  assert.equal(acceptsGzip(undefined), false)
})

test('public files get a CDN life; the worker, the page and hashed bundles keep Meteor\'s', () => {
  assert.equal(publicFileCacheControl('/fonts/manrope/manrope-latin-wght-normal.woff2'), FONT_CACHE)
  assert.equal(publicFileCacheControl('/brand/ArchivoNarrow-Bold.ttf'), FONT_CACHE)
  assert.equal(publicFileCacheControl('/fonts/fonts.css'), ASSET_CACHE)
  assert.equal(publicFileCacheControl('/brand/slatebox.svg'), ASSET_CACHE)
  assert.equal(publicFileCacheControl('/images/sb_yellow_boxes.svg'), ASSET_CACHE)
  assert.equal(publicFileCacheControl('/library/budget.svg'), ASSET_CACHE)
  for (const path of ['/sw.js', '/manifest.webmanifest', '/', '/new', '/canvas/abc', '/images/', '/voice/worklet.js', '/3aed3a.css']) assert.equal(publicFileCacheControl(path), null, path)
})

test('the header is set only on a file answer, never on the page a missing file falls through to', () => {
  const run = (url, status, type) => {
    const headers = { 'cache-control': 'public, max-age=0' }
    if (type) headers['content-type'] = type
    const res = { getHeader: (n) => headers[n.toLowerCase()], setHeader: (n, v) => { headers[n.toLowerCase()] = v }, writeHead() {} }
    staticCacheHandler({ method: 'GET', url, headers: {} }, res, () => {})
    res.writeHead(status)
    return headers['cache-control']
  }
  assert.equal(run('/fonts/fonts.css', 200, 'text/css; charset=UTF-8'), ASSET_CACHE)
  assert.equal(run('/fonts/missing.css', 200, 'text/html; charset=utf-8'), 'public, max-age=0')
  assert.equal(run('/fonts/fonts.css', 404, 'text/plain'), 'public, max-age=0')
  assert.equal(run('/fonts/inter/inter.woff2', 304, null), FONT_CACHE)
})

test('an item\'s share picture in the library is no public file: it keeps the time its own route gives it', async () => {
  const app = createRequire(new URL('../web/app/package.json', import.meta.url))('express')()
  app.use(staticCacheHandler)
  mountCourseRoutes(app, { og: { picture: async (slug) => (slug === 'a-board' ? { png: Buffer.from('png'), etag: '"1"' } : null) } })
  const server = app.listen(0, '127.0.0.1')
  await new Promise((ready) => server.once('listening', ready))
  const ask = (path, headers = {}) => fetch(`http://127.0.0.1:${server.address().port}${path}`, { headers }).then(({ status, headers: h }) => [status, h.get('cache-control')])
  try {
    assert.deepEqual(await ask('/library/a-board/og.png?v=2'), [200, 'public, max-age=300'])
    assert.deepEqual(await ask('/Library/a-board/OG.PNG'), [200, 'public, max-age=300'], 'the route takes capitals too')
    assert.deepEqual(await ask('/library/a-board/OG.PNG'), [200, 'public, max-age=300'])
    assert.deepEqual(await ask('/library/a-board/og.png', { 'if-none-match': '"1"' }), [304, 'public, max-age=300'])
  } finally { server.close() }
  assert.equal(publicFileCacheControl('/library/budget-still.svg'), ASSET_CACHE)
})

test('a share picture that is asked for often is drawn once, however many others are drawn meanwhile', async () => {
  const drawn = [], kept = pictureKeeper({ keep: 3 }), ask = (key) => kept(key, async () => { drawn.push(key); return { png: key } })
  for (const other of ['a', 'b', 'c', 'd', 'e']) { await ask('often'); await ask(other) }
  assert.deepEqual(drawn, ['often', 'a', 'b', 'c', 'd', 'e'])
  await ask('a')
  assert.equal(drawn.length, 7, 'the one nobody asked for made room')
})

test('the busy page: only page loads, after two slow windows, until the loop is calm', () => {
  const gate = createBusyGate({ lagMs: 1000 })
  assert.equal(gate.sample(1500), false)
  assert.equal(gate.sample(1500), true)
  assert.equal(gate.sample(700), true) // still over half
  assert.equal(gate.sample(300), false)
  assert.equal(gate.sample(1500), false)
  const off = createBusyGate({ lagMs: 0 })
  off.sample(99999); off.sample(99999)
  assert.equal(off.busy(), false)

  const page = { method: 'GET', url: '/new', headers: { accept: 'text/html,application/xhtml+xml' } }
  assert.equal(isPageLoad(page), true)
  assert.equal(isPageLoad({ ...page, url: '/canvas/abc?x=1' }), true)
  for (const url of ['/sockjs/info', '/websocket', '/api/v1/slates', '/mcp', '/livez', '/readyz', '/oauth/token', '/__meteor__/dynamic-import/fetch', '/fonts/fonts.css', '/x.js?meteor_js_resource=true', '/.well-known/oauth-authorization-server']) {
    assert.equal(isPageLoad({ ...page, url }), false, url)
  }
  assert.equal(isPageLoad({ ...page, method: 'POST' }), false)
  assert.equal(isPageLoad({ ...page, headers: { accept: 'application/json' } }), false)

  const busy = createBusyGate({ lagMs: 10 }); busy.sample(50); busy.sample(50)
  const sent = {}
  let next = 0
  const handler = busyHandler(busy, { retrySeconds: 10 })
  handler(page, { writeHead: (s, h) => Object.assign(sent, { status: s, headers: h }), end: (b) => { sent.body = b } }, () => { next += 1 })
  assert.equal(sent.status, 503)
  assert.equal(sent.headers['Cache-Control'], 'no-store')
  assert.equal(sent.headers['Retry-After'], '10')
  assert.match(sent.body, /Lots of people are opening Slatebox right now/)
  handler({ ...page, url: '/websocket' }, {}, () => { next += 1 })
  assert.equal(next, 1)
})

test('the busy page loads nothing from elsewhere, tries again by itself and says so plainly', () => {
  const html = busyPage({ retrySeconds: 10 })
  assert.doesNotMatch(html, /\bsrc=|<link|https?:\/\//)
  assert.match(html, /location\.reload\(\)/)
  assert.match(html, /<a href="">Try now<\/a>/)
  assert.doesNotMatch(html, /\bAI\b|colour|behaviour/)
})

test('guests are limited per address as well as per connection', () => {
  const source = read('web/app/server/methods/users.js')
  assert.match(source, /\[CONSTANTS\.methods\.users\.createAnonymous, 10, 60000\]/)
  assert.match(source, /DDPRateLimiter\.addRule\(\{ type: 'method', name: CONSTANTS\.methods\.users\.createAnonymous, clientAddress: \(\) => true \}, 60, 60000\)/)
})

test('the server loads the guards after the dynamic-import build pin, and runs the index migration', () => {
  const main = read('web/app/server/main.js')
  assert.ok(main.indexOf("import './dynamic-import-arch'") < main.indexOf("import './launch/meteor'"))
  // the launch indexes are made with every declared index (server/indexes/all.mjs), on one server per build
  assert.match(read('web/app/server/startup.js'), /\n  ensureDeclaredIndexes\(\)\n/)
  assert.match(read('web/app/server/indexes/all.mjs'), /import launch from '\.\/launch\.mjs'/)
})

function fakeDb(existing = {}) {
  const made = []
  const collection = (name) => ({
    indexes: async () => {
      if (existing[name] === 'missing') { const e = new Error('ns does not exist'); e.codeName = 'NamespaceNotFound'; e.code = 26; throw e }
      return [{ key: { _id: 1 }, name: '_id_' }, ...(existing[name] || [])]
    },
    createIndex: async (key, options) => { made.push({ name, key, options }); return options.name },
  })
  return { collection, made }
}

test('launch-indexes-001 makes the missing first-visit indexes, by name', async () => {
  const db = fakeDb()
  const report = await ensureLaunchIndexes({ collection: db.collection, log: { info() {}, warn() {} } })
  assert.deepEqual(report.made, LAUNCH_INDEXES.map((i) => i.name))
  assert.deepEqual(db.made.find((m) => m.name === 'slates'), { name: 'slates', key: { shareId: 1 }, options: { name: 'launch_shareId' } })
  assert.equal(report.failed.length, 0)
})

test('an index whose keys exist under another name or options is left alone (Cloud\'s shareId)', async () => {
  const db = fakeDb({ slates: [{ key: { shareId: 1 }, name: 'shareId_1', unique: false }], comments: 'missing' })
  const report = await ensureLaunchIndexes({ collection: db.collection, log: { info() {}, warn() {} } })
  assert.ok(report.kept.includes('launch_shareId'))
  assert.ok(!db.made.some((m) => m.name === 'slates'))
  assert.ok(report.made.includes('launch_slate_comments'))
  // run again with what was made: nothing more
  const again = fakeDb({ ...Object.fromEntries(LAUNCH_INDEXES.map((i) => [i.collection, LAUNCH_INDEXES.filter((j) => j.collection === i.collection).map((j) => ({ key: j.key, name: j.name }))])) })
  const second = await ensureLaunchIndexes({ collection: again.collection, log: { info() {}, warn() {} } })
  assert.equal(second.made.length, 0)
  assert.equal(again.made.length, 0)
})

test('a key order difference is a different index; a failure is reported, the rest still made', async () => {
  const db = fakeDb({ messages: [{ key: { type: 1, userId: 1, timestamp: -1 }, name: 'other_order' }] })
  const failing = (name) => ({ ...db.collection(name), createIndex: async (key, options) => { if (name === 'slateAccess') throw new Error('boom'); return db.collection(name).createIndex(key, options) } })
  const report = await ensureLaunchIndexes({ collection: failing, log: { info() {}, warn() {} } })
  assert.ok(report.made.includes('launch_own_messages'))
  assert.deepEqual(report.failed.map((f) => f.name), ['launch_access_user', 'launch_access_owner'])
  assert.ok(report.made.includes('launch_guest_receipt'))
})

// speed P2-4 (2026-12-13): /healthz fell through to the app's page (text/html, 200 whatever the state). It answers the
// same JSON as /readyz, from the server, before anything that would serve the page.
test('/healthz is JSON with /readyz\'s answer, never text/html', async () => {
  const { default: express } = await import('express')
  const { mountReadiness, readinessAnswer } = await import('../web/app/server/readiness.mjs')
  const app = express()
  let stopping = false
  mountReadiness(app, () => readinessAnswer({ stopping, now: 10_000, lastTickAt: 9_900, mongo: { lastOkAt: 9_000, failingSince: null } }))
  // what serves the app's page comes after, as Meteor's does
  app.use((_req, res) => res.type('html').send('<!doctype html><title>Slatebox</title>'))
  const server = http.createServer(app)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  try {
    const answers = {}
    for (const path of ['/healthz', '/readyz']) {
      const res = await fetch(base + path)
      assert.match(res.headers.get('content-type'), /^application\/json/, path)
      assert.doesNotMatch(res.headers.get('content-type'), /text\/html/, path)
      assert.equal(res.headers.get('cache-control'), 'no-store', path)
      answers[path] = [res.status, await res.json()]
    }
    assert.deepEqual(answers['/healthz'], answers['/readyz'])
    assert.equal(answers['/healthz'][0], 200)
    assert.equal(answers['/healthz'][1].ok, true)
    stopping = true
    const stopped = await fetch(base + '/healthz')
    assert.equal(stopped.status, 503)
    assert.deepEqual(await stopped.json(), { ok: false, stopping: true, service: 'slatebox-app' })
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
  const startup = readFileSync(new URL('../web/app/server/startup.js', import.meta.url), 'utf8')
  assert.match(startup, /mountReadiness\(app, \(\) => readinessAnswer\(/)
})
