// search_icons (a core MCP tool), shapes.searchIcons and the shape pane, over the wire: the icon
// search and its real HTTP side (server/shapes/noun-project-http.mjs, the code meteor.js runs)
// against a stand-in Noun Project API on 127.0.0.1. Checks that each search is one signed request
// (OAuth 1.0a HMAC-SHA1 with the operator's key), that the words and the page reach the API, that
// each icon keeps The Noun Project's credit, that a server without a key says so plainly and calls
// nobody, and that a repeat comes from the cache. scripts/shape-icons.test.mjs covers the outline
// work with mocked answers; this file covers the wire.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHmac } from 'node:crypto'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { createIconSearch } from '../web/app/server/shapes/icon-search.mjs'
import { createNounProjectHttp, NOUN_API_ORIGIN } from '../web/app/server/shapes/noun-project-http.mjs'

const OAuth = createRequire(new URL('../web/app/package.json', import.meta.url))('oauth')
const KEY = 'test-key'
const SECRET = 'test-secret'
const ada = { userId: 'ada', teamId: 'team1' }

const SQUARE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M10 10h80v80H10z"/></svg>'
const DIAMOND = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M50 0L100 50L50 100L0 50z"/></svg>'

// RFC 3986 encoding, as OAuth 1.0a signs.
const enc = value => encodeURIComponent(value).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase())

// The signature a request with this Authorization header should carry (consumer secret, no token).
function expectedSignature(method, url, header) {
  const oauth = Object.fromEntries([...header.matchAll(/(\w+)="([^"]*)"/g)].map(([, k, v]) => [k, decodeURIComponent(v)]))
  const params = [...url.searchParams].concat(Object.entries(oauth).filter(([k]) => k !== 'oauth_signature'))
  const normal = params.map(([k, v]) => [enc(k), enc(v)]).sort(([a, x], [b, y]) => (a === b ? (x < y ? -1 : 1) : a < b ? -1 : 1))
  const base = [method, enc(url.origin + url.pathname), enc(normal.map(([k, v]) => `${k}=${v}`).join('&'))].join('&')
  return { oauth, signature: createHmac('sha1', `${enc(SECRET)}&`).update(base).digest('base64') }
}

// A stand-in Noun Project: /v2/icon answers `answer(url)`; /svg/<id>.svg serves icon files.
async function nounProject(answer) {
  const calls = []
  const server = createServer((req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`)
    calls.push({ method: req.method, url, authorization: req.headers.authorization || '' })
    if (url.pathname.startsWith('/svg/')) {
      const svg = { '/svg/7.svg': DIAMOND }[url.pathname]
      res.writeHead(svg ? 200 : 404, { 'content-type': 'image/svg+xml' }).end(svg || '')
      return
    }
    const out = answer(url, req)
    if (out === 'hang') return
    res.writeHead(out.status || 200, { 'content-type': 'application/json' }).end(typeof out.body === 'string' ? out.body : JSON.stringify(out.body))
  })
  await new Promise(ok => server.listen(0, '127.0.0.1', ok))
  const origin = `http://127.0.0.1:${server.address().port}`
  return {
    origin,
    calls,
    apiCalls: () => calls.filter(c => c.url.pathname === '/v2/icon'),
    close: () => new Promise(ok => { server.closeAllConnections(); server.close(ok) }),
  }
}

const icon = (id, term, extra = {}) => ({
  id,
  term,
  attribution: `${term} by Ann Example from Noun Project`,
  creator: { name: 'Ann Example', username: 'ann' },
  license_description: 'creative-commons-attribution',
  permalink: `/icon/${term}-${id}/`,
  ...extra,
})

const searchAgainst = (origin, over = {}) =>
  createIconSearch(createNounProjectHttp({ key: KEY, secret: SECRET, apiOrigin: origin, OAuth, timeoutMs: 2000, ...over }))

test('one signed request: the words and the page reach the API, HMAC-SHA1 with the operator key', async t => {
  const api = await nounProject(() => ({ body: { icons: [icon(1, 'rocket', { svg: SQUARE })] } }))
  t.after(api.close)
  const result = await searchAgainst(api.origin).search(ada, { q: 'rocket ship', limit: 4, page: 2 })
  assert.equal(result.icons.length, 1)
  const [call] = api.apiCalls()
  assert.equal(api.apiCalls().length, 1)
  assert.equal(call.method, 'GET')
  assert.equal(call.url.searchParams.get('query'), 'rocket ship')
  assert.equal(call.url.searchParams.get('page'), '2')
  assert.equal(call.url.searchParams.get('limit'), '6', 'a few more than asked for: some icons cannot be one outline')
  assert.equal(call.url.searchParams.get('include_svg'), '1')
  assert.match(call.authorization, /^OAuth /)
  const { oauth, signature } = expectedSignature('GET', call.url, call.authorization)
  assert.equal(oauth.oauth_consumer_key, KEY)
  assert.equal(oauth.oauth_signature_method, 'HMAC-SHA1')
  assert.equal(oauth.oauth_version, '1.0')
  assert.equal(oauth.oauth_signature, signature, 'the request is signed with the secret')
  assert.ok(!call.authorization.includes(SECRET), 'the secret itself never travels')
})

test('paging: a full page says there is more, up to page 5; a short page says there is not', async t => {
  const api = await nounProject(url => {
    const n = Number(url.searchParams.get('limit'))
    const page = Number(url.searchParams.get('page'))
    const count = page === 3 ? 1 : n
    return { body: { icons: Array.from({ length: count }, (_, i) => icon(page * 100 + i, 'box', { svg: SQUARE })) } }
  })
  t.after(api.close)
  const search = searchAgainst(api.origin)
  const first = await search.search(ada, { q: 'box', limit: 2, page: 1 })
  assert.equal(first.icons.length, 2)
  assert.equal(first.hasMore, true)
  const short = await search.search(ada, { q: 'box', limit: 2, page: 3 })
  assert.equal(short.hasMore, false)
  const last = await search.search(ada, { q: 'box', limit: 2, page: 9 })
  assert.equal(api.apiCalls().at(-1).url.searchParams.get('page'), '5', 'pages stop at 5')
  assert.equal(last.hasMore, false)
})

test("each icon keeps The Noun Project's credit and license; an icon file is fetched when the answer has no SVG", async t => {
  const api = await nounProject(url => ({
    body: {
      icons: [
        icon(1, 'rocket', { svg: SQUARE }),
        icon(7, 'kite', { attribution: undefined, icon_url: `${url.origin}/svg/7.svg` }),
        icon(8, 'gone', { icon_url: `${url.origin}/svg/8.svg` }),
        icon(9, 'elsewhere', { icon_url: 'https://example.com/9.svg' }),
      ],
    },
  }))
  t.after(api.close)
  const { icons, credit } = await searchAgainst(api.origin).search(ada, { q: 'flying', limit: 12 })
  assert.deepEqual(icons.map(i => i.iconId), ['1', '7'], 'a missing file and a file from another host are left out')
  assert.deepEqual(icons[0].credit, { text: 'rocket by Ann Example from Noun Project', url: 'https://thenounproject.com/icon/rocket-1/' })
  assert.equal(icons[0].license, 'creative-commons-attribution')
  assert.deepEqual(icons[1].credit, { text: 'kite by Ann Example from Noun Project', url: 'https://thenounproject.com/icon/kite-7/' })
  assert.deepEqual(credit, { text: 'Icons from Noun Project', url: 'https://thenounproject.com' })
  assert.ok(api.calls.some(c => c.url.pathname === '/svg/7.svg'))
  assert.ok(!api.calls.some(c => c.url.pathname === '/svg/9.svg'))
})

test('no key on this server: a clear icons_not_set_up (503), and nobody is called', async t => {
  const api = await nounProject(() => ({ body: { icons: [] } }))
  t.after(api.close)
  for (const over of [{ key: '' }, { secret: undefined }]) {
    const http = createNounProjectHttp({ key: KEY, secret: SECRET, apiOrigin: api.origin, OAuth, ...over })
    assert.equal(http.configured, false)
    await assert.rejects(createIconSearch(http).search(ada, { q: 'rocket' }), error => {
      assert.equal(error.code, 'icons_not_set_up')
      assert.equal(error.status, 503)
      assert.match(error.message, /not set up on this server/)
      return true
    })
    await assert.rejects(http.requestJson(`${api.origin}/v2/icon?query=x`), { status: 503 })
  }
  assert.equal(api.calls.length, 0)
  assert.equal(createNounProjectHttp({ key: KEY, secret: SECRET, OAuth }).apiOrigin, NOUN_API_ORIGIN)
})

test('a repeat of the same words comes from the cache: no second request', async t => {
  const api = await nounProject(() => ({ body: { icons: [icon(1, 'rocket', { svg: SQUARE })] } }))
  t.after(api.close)
  const search = searchAgainst(api.origin)
  const first = await search.search(ada, { q: 'Rocket', limit: 3 })
  const again = await search.search({ userId: 'bo' }, { q: 'rocket', limit: 3 })
  assert.equal(first.cached, false)
  assert.equal(again.cached, true)
  assert.deepEqual(again.icons, first.icons)
  assert.equal(api.apiCalls().length, 1)
  await search.search(ada, { q: 'rocket', limit: 3, page: 2 })
  assert.equal(api.apiCalls().length, 2, 'another page is another request')
})

test('the API refusing, busy, unreadable or silent each say so; nothing is cached', async t => {
  let reply = { status: 401, body: { error: 'bad signature' } }
  const api = await nounProject(() => reply)
  t.after(api.close)
  const search = searchAgainst(api.origin, { timeoutMs: 300 })
  const codeOf = q => search.search(ada, { q }).then(() => 'ok', error => `${error.code} ${error.status}`)
  assert.equal(await codeOf('a'), 'icons_unavailable 502')
  reply = { status: 429, body: {} }
  assert.equal(await codeOf('a'), 'icons_busy 429')
  reply = { status: 200, body: 'not json' }
  assert.equal(await codeOf('a'), 'icons_unavailable 502')
  reply = 'hang'
  assert.equal(await codeOf('a'), 'icons_unavailable 502')
  reply = { status: 404, body: {} }
  assert.deepEqual((await search.search(ada, { q: 'a' })).icons, [], 'no icons for these words')
  reply = { body: { icons: [icon(1, 'a', { svg: SQUARE })] } }
  assert.equal((await search.search(ada, { q: 'b' })).icons.length, 1)
  assert.equal(api.apiCalls().length, 6, 'each failure was asked again, not kept')
})
