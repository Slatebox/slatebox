// First load, 2026-12-06: the build writes brotli quality-11 copies of the hashed bundles and the server answers a
// browser that takes brotli with them (Meteor's own on-the-fly compression is quality 4: the main bundle came to
// 1.81 MB on TEST vs 1.41 MB at quality 11). The dynamic-import answers kept in memory get a brotli copy too.
// The course and learn code leaves the first load: the course bar, a check's strip, courses left part way and a
// followed deck (with the course player behind it) load when first shown.
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { PassThrough, Readable } from 'node:stream'
import { test } from 'node:test'
import { brotliDecompressSync } from 'node:zlib'
import { acceptsBrotli, precompressedHandler } from '../web/app/imports/api/common/precompressed-static.mjs'
import { filesToCompress, precompressPrograms } from '../web/app/scripts/precompress-static.mjs'
import { tempDir } from '../packages/slatebox/test/temp-dir.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const HASH = 'a'.repeat(40)

test('brotli is taken when the browser says br, never with q=0', () => {
  assert.equal(acceptsBrotli('gzip, deflate, br, zstd'), true)
  assert.equal(acceptsBrotli('br'), true)
  assert.equal(acceptsBrotli('BR;q=0.5'), true)
  assert.equal(acceptsBrotli('gzip, br;q=0'), false)
  assert.equal(acceptsBrotli('gzip'), false)
  assert.equal(acceptsBrotli(undefined), false)
})

test('the build compresses only the hashed JS and CSS of each browser build, and the copy is the same bytes', async () => {
  const programs = tempDir('precompress-')
  const big = 'function f(){return "slatebox"}\n'.repeat(4000)
  for (const arch of ['web.browser', 'web.browser.legacy']) {
    mkdirSync(join(programs, arch, 'dynamic'), { recursive: true })
    writeFileSync(join(programs, arch, `${HASH}.js`), big)
    writeFileSync(join(programs, arch, `${'b'.repeat(40)}.css`), '.x{color:red}\n'.repeat(500))
    writeFileSync(join(programs, arch, 'dynamic', 'x.js'), big)
    writeFileSync(join(programs, arch, 'program.json'), JSON.stringify({ manifest: [
      { where: 'client', type: 'js', cacheable: true, path: `${HASH}.js`, url: `/${HASH}.js?meteor_js_resource=true` },
      { where: 'client', type: 'css', cacheable: true, path: `${'b'.repeat(40)}.css`, url: `/${'b'.repeat(40)}.css?meteor_css_resource=true` },
      { where: 'client', type: 'dynamic js', cacheable: false, path: 'dynamic/x.js', url: '/dynamic/x.js?hash=1' },
      { where: 'internal', type: 'js', cacheable: true, path: 'x.js' },
    ] }))
  }
  mkdirSync(join(programs, 'server'))
  const written = await precompressPrograms(programs)
  assert.equal(written.length, 4)
  const br = readFileSync(join(programs, 'web.browser', `${HASH}.js.br`))
  assert.equal(brotliDecompressSync(br).toString(), big)
  assert.ok(br.length < big.length / 20)
  assert.equal(existsSync(join(programs, 'web.browser', 'dynamic', 'x.js.br')), false)
  assert.equal(filesToCompress({ manifest: [{ where: 'client', type: 'js', cacheable: true, path: 'p.js', url: '/packages/p.js' }] }).length, 0)
})

function fakeRes() {
  const res = new PassThrough()
  const headers = {}
  const chunks = []
  res.on('data', (c) => chunks.push(c))
  Object.assign(res, {
    statusCode: 200,
    headersSent: false,
    setHeader: (k, v) => { headers[k.toLowerCase()] = v },
    removeHeader: (k) => { delete headers[k.toLowerCase()] },
    headers,
    body: () => Buffer.concat(chunks),
  })
  const end = res.end.bind(res)
  res.end = (...args) => { res.headersSent = true; return end(...args) }
  return res
}

function handler({ info = { absolutePath: `/b/${HASH}.js`, cacheable: true, hash: HASH, type: 'js' }, size = 3, content = 'brr' } = {}) {
  const calls = { stat: 0 }
  const serve = precompressedHandler({
    lookup: (req, pathname) => (pathname === `/${HASH}.js` ? info : null),
    statBr: () => { calls.stat += 1; return size },
    open: () => Readable.from([Buffer.from(content)]),
  })
  return { serve, calls }
}

const run = (serve, req) => new Promise((resolve) => {
  const res = fakeRes()
  let nexted = false
  res.on('finish', () => resolve({ res, nexted }))
  serve({ method: 'GET', url: `/${HASH}.js?meteor_js_resource=true`, ...req, headers: { 'accept-encoding': 'gzip, br', ...(req?.headers || {}) } }, res, () => { nexted = true; resolve({ res, nexted }) })
})

test('a browser that takes brotli gets the quality-11 file, cacheable for a year, with its own ETag', async () => {
  const { serve, calls } = handler()
  const { res, nexted } = await run(serve)
  assert.equal(nexted, false)
  assert.equal(res.statusCode, 200)
  assert.equal(res.headers['content-encoding'], 'br')
  assert.equal(res.headers['content-type'], 'application/javascript; charset=UTF-8')
  assert.equal(res.headers['content-length'], '3')
  assert.equal(res.headers['vary'], 'Accept-Encoding')
  assert.equal(res.headers['cache-control'], 'public, max-age=31536000')
  assert.equal(res.headers['etag'], `"${HASH}-br"`)
  assert.equal(res.body().toString(), 'brr')
  await run(serve)
  assert.equal(calls.stat, 1, 'the file size is looked up once')
  const again = await run(serve, { headers: { 'if-none-match': `"${HASH}-br"` } })
  assert.equal(again.res.statusCode, 304)
})

test('everything else falls through to Meteor as before', async () => {
  const { serve } = handler()
  assert.equal((await run(serve, { headers: { 'accept-encoding': 'gzip' } })).nexted, true)
  assert.equal((await run(serve, { method: 'POST' })).nexted, true)
  assert.equal((await run(serve, { url: '/packages/x.js' })).nexted, true)
  assert.equal((await run(serve, { url: `/${'c'.repeat(40)}.js` })).nexted, true, 'not in the manifest')
  assert.equal((await run(handler({ size: null }).serve)).nexted, true, 'no .br beside it (a development build)')
  assert.equal((await run(handler({ info: { absolutePath: '/b/x.js', cacheable: false, type: 'js' } }).serve)).nexted, true)
  assert.equal((await run(handler({ info: { absolutePath: '/b/x.css', cacheable: true, type: 'css' } }).serve)).nexted, true, 'a .js URL is never answered with CSS')
})

test('3D\'s worker and mesh kernel are public files named by their content: a brotli copy each, their own types, no other public file', async () => {
  const worker = '/solid/worker.0123456789.js', wasm = '/solid/manifold.0123456789.wasm'
  const asset = (url) => ({ where: 'client', type: 'asset', cacheable: false, path: `app${url}`, url })
  assert.deepEqual(filesToCompress({ manifest: [worker, wasm, '/solid/LICENSE.txt', '/solid/worker.js', '/other/worker.0123456789.js'].map(asset) }).map((item) => (item.path ?? item).replace(/^app/, '')), [worker, wasm])
  for (const [url, type] of [[worker, 'application/javascript; charset=UTF-8'], [wasm, 'application/wasm']]) {
    const serve = precompressedHandler({ lookup: () => ({ absolutePath: `/b${url}`, cacheable: false, hash: HASH, type: 'asset' }), statBr: () => 3, open: () => Readable.from([Buffer.from('brr')]) })
    const { res, nexted } = await run(serve, { url })
    assert.deepEqual([nexted, res.statusCode, res.headers['content-encoding'], res.headers['content-type']], [false, 200, 'br', type])
    assert.equal((await run(serve, { url, headers: { 'accept-encoding': 'gzip' } })).nexted, true)
    assert.equal((await run(serve, { url: url.replace('0123456789', 'latest') })).nexted, true)
  }
})

test('the build runs the step and the server installs the handler, after the launch guards', () => {
  for (const dockerfile of ['web/Dockerfile', 'self-host/Dockerfile']) {
    const text = read(dockerfile)
    const build = text.indexOf('build-meteor-bundle.sh')
    const step = text.search(/^(RUN|.* &&) node \$APP_SOURCE_FOLDER\/scripts\/precompress-static\.mjs \$APP_BUNDLE_FOLDER\/bundle\/programs/m)
    assert.ok(build > 0 && step > build, dockerfile)
  }
  const main = read('web/app/server/main.js')
  assert.ok(main.indexOf("import './precompressed-static'") > main.indexOf("import './launch/meteor'"))
  assert.match(read('web/app/server/precompressed-static.js'), /WebApp\.rawHandlers\.use\(precompressedHandler\(/)
})
