// Addresses as anyone may type them: thousands of slashes, or a path longer than any of ours, take no time worth
// measuring, and every ordinary address reads as it did (imports/api/common/trailing-slashes.mjs, server/launch/long-path.mjs).
import assert from 'node:assert/strict'
import http from 'node:http'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { withoutTrailingSlashes } from '../web/app/imports/api/common/trailing-slashes.mjs'
import * as enterpriseCopy from '../enterprise/common/trailing-slashes.mjs'
import { serverEntry } from '../enterprise/common/agent-policy.mjs'
import { canonicalAddress } from '../enterprise/common/gallery.mjs'
import { LONGEST_PATH, longPathHandler, pathTooLong } from '../web/app/server/launch/long-path.mjs'
import { marketingCanonical, marketingRedirect } from '../web/app/server/seo/marketing-redirects.mjs'
import { KNOWN_ROUTES, isKnownAppPath, normalPath } from '../web/app/server/seo/noindex-routes.mjs'
import { coursesAppHead, librarySlugOf } from '../web/app/server/library/item-meta.mjs'
import { bareCanvasRedirect, homeRedirectHandler } from '../web/app/server/first-load/new-shell.mjs'
import { authFormHandler } from '../web/app/server/first-load/auth-shell.mjs'
import { compareUrlsFor } from '../web/app/server/infographics/compare.mjs'

const app = new URL('../', import.meta.url)
const read = (path) => readFileSync(new URL(path, app), 'utf8')

test('the slashes at the end come off, and nothing else changes', () => {
  const parts = ['', '/', '//', 'a', 'a/', '/a', '/a//', 'a//b', '//a//b///', '/library/x/', 'https://slatebox.com///', '/é/', '/a/ ', '/\n/', '/a/?b/', '\\/']
  for (const a of parts) for (const b of parts) assert.equal(withoutTrailingSlashes(a + b), (a + b).replace(/\/+$/, ''), JSON.stringify(a + b))
})

test('the enterprise side holds the same function', () => {
  assert.equal(enterpriseCopy.withoutTrailingSlashes.toString(), withoutTrailingSlashes.toString())
})

test('a million slashes, at the end or before a letter, are read at once by every reader of an address', () => {
  const run = '/'.repeat(1_000_000)
  const req = (path) => ({ method: 'POST', path, url: path, originalUrl: path, headers: {} })
  const readers = {
    withoutTrailingSlashes, normalPath, isKnownAppPath, librarySlugOf, coursesAppHead,
    marketingRedirect: (path) => marketingRedirect(path, '', {}), marketingCanonical: (path) => marketingCanonical(path, {}),
    bareCanvasRedirect: (pathname) => bareCanvasRedirect({ pathname }),
    homeRedirectHandler: (path) => homeRedirectHandler()(req(path), {}, () => {}), authFormHandler: (path) => authFormHandler()(req(path), {}, () => {}),
    canonicalAddress: (path) => canonicalAddress(`https://mcp.example.com${path}`), serverEntry: (path) => serverEntry(`https://mcp.example.com${path}`),
    compareUrlsFor: (path) => compareUrlsFor('Slatebox or Miro', [path]),
  }
  for (const [name, reader] of Object.entries(readers)) {
    for (const path of [run, `${run}x`, `/x${run}x`, `/x${run}`]) {
      const from = performance.now()
      reader(path)
      const took = performance.now() - from
      assert.ok(took < 500, `${name}: ${Math.round(took)} ms`)
    }
  }
})

test('no reader of an address a person or another service sends goes back to the pattern that starts again at each slash', () => {
  for (const file of ['server/startup.js', 'server/seo/marketing-redirects.mjs', 'server/seo/noindex-routes.mjs', 'server/library/item-meta.mjs', 'server/first-load/new-shell.mjs',
    'server/repo-map/routes.mjs', 'server/oauth/core.mjs', 'server/infographics/compare.mjs', 'server/metering/own-endpoint.mjs', 'server/methods/ai/ai-settings-core.mjs',
    'server/methods/ai/connections.mjs', 'server/methods/ai/endpoint-policy.mjs', 'server/roster/oneroster-client.mjs',
    '../../enterprise/common/agent-policy.mjs', '../../enterprise/common/gallery.mjs', '../../enterprise/server/oauth.mjs']) {
    const source = read(`web/app/${file}`)
    assert.ok(!source.includes("replace(/\\/+$/"), file)
    assert.match(source, /withoutTrailingSlashes\(/, file)
  }
})

test('a path over 8,192 letters is a 414 before any other handler; what follows the "?" is not counted', async () => {
  const seen = []
  const server = http.createServer((req, res) => longPathHandler(req, res, () => { seen.push(req.url.length); res.end('page') }))
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  const ask = (path) => new Promise((done, fail) => http.get({ host: '127.0.0.1', port: server.address().port, path }, (res) => {
    let text = ''
    res.on('data', (chunk) => { text += chunk }).on('end', () => done({ status: res.statusCode, text, cache: res.headers['cache-control'] }))
  }).on('error', fail))
  try {
    const path = (length) => `/${'a'.repeat(length - 1)}`
    assert.deepEqual(await ask(path(LONGEST_PATH + 1)), { status: 414, text: 'This address is too long.', cache: 'no-store' })
    assert.equal((await ask('/'.repeat(12_000))).status, 414)
    assert.equal((await ask(`${path(LONGEST_PATH + 1)}?a=1`)).status, 414)
    assert.deepEqual(seen, [])
    assert.equal((await ask(path(LONGEST_PATH))).status, 200)
    assert.equal((await ask(`${path(LONGEST_PATH)}?${'q'.repeat(5000)}`)).status, 200)
    assert.equal((await ask(`/oauth/authorize?state=${'s'.repeat(14_000)}`)).status, 200)
  } finally {
    server.close()
  }
  assert.equal(pathTooLong(undefined), false)
  const launch = read('web/app/server/launch/meteor.js')
  assert.ok(launch.indexOf('rawHandlers.use(longPathHandler)') > 0 && launch.indexOf('rawHandlers.use(longPathHandler)') === launch.indexOf('rawHandlers.use('), 'the first of the guards')
})

test('no address of ours comes near the limit: the longest file served and the longest page', () => {
  const files = readdirSync(new URL('web/app/public', app), { recursive: true }).map((file) => encodeURI(`/${file}`).length)
  assert.ok(files.length > 100)
  // an id, a slug or a token in a page's address is at most 128 letters (library slugs 120, share ids and link ids less)
  const pages = KNOWN_ROUTES.map((route) => route.split('/').map((part) => (part.startsWith(':') ? 'x'.repeat(128) : part)).join('/').length)
  assert.ok(Math.max(...files, ...pages) < LONGEST_PATH / 8, String(Math.max(...files, ...pages)))
})
