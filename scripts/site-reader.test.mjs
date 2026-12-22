// The start page's site reader (web/app/server/common/site-reader.mjs): which hosts a person's words
// name, robots.txt, the text it takes from a page, and its caps, against real TLS servers on
// 127.0.0.1 (the same setup as safe-fetch.test.mjs: "public.test" mapped to loopback by the test's
// lookup, a certificate made here with openssl and trusted through the ca option).
import test from 'node:test'
import assert from 'node:assert/strict'
import https from 'node:https'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { publicLookup, safeFetch } from '../web/app/server/common/safe-fetch.mjs'
import {
  SITE_LIMITS, charsetOf, cleanHost, createSiteReader, decodePage, extractText, navLinks, pickLinks, robotsAllow, ruleMatches, siteHostsFromText, siteHostsFromTurns, siteReaderSettings,
} from '../web/app/server/common/site-reader.mjs'

let tls = null
try {
  const dir = mkdtempSync(join(tmpdir(), 'site-reader-'))
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=public.test',
    '-addext', 'subjectAltName=DNS:public.test,DNS:www.public.test,DNS:evil.test', '-keyout', join(dir, 'k.pem'), '-out', join(dir, 'c.pem')], { stdio: 'ignore' })
  tls = { key: readFileSync(join(dir, 'k.pem')), cert: readFileSync(join(dir, 'c.pem')) }
  rmSync(dir, { recursive: true, force: true })
} catch { tls = null }
const skip = tls ? false : 'openssl is not available to make a test certificate'

async function server(routes) {
  const hits = []
  const srv = https.createServer({ key: tls.key, cert: tls.cert }, (req, res) => {
    hits.push(req.url)
    const route = routes[req.url]
    if (!route) { res.writeHead(404); return res.end() }
    route(req, res)
  })
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve))
  return { port: srv.address().port, hits, close: () => new Promise((resolve) => { srv.closeAllConnections?.(); srv.close(resolve) }) }
}
const loopback = ['public.test', 'www.public.test', 'evil.test']
const lookup = (() => {
  const checked = publicLookup((host, opts, cb) => cb(new Error('no such host')))
  return (host, opts, cb) => (loopback.includes(host) ? (opts?.all ? cb(null, [{ address: '127.0.0.1', family: 4 }]) : cb(null, '127.0.0.1', 4)) : checked(host, opts, cb))
})()
// The reader asks for https://public.test/...; the test server listens on a port: the port is added here,
// to every hop (a redirect's Location names the port itself), and the real safeFetch does the rest.
const viaPort = (port) => (url, opts) => safeFetch(url.replace(/^https:\/\/([^/:]+)\//, `https://$1:${port}/`), { ...opts, lookup, ca: tls.cert })
const html = (body, type = 'text/html; charset=utf-8') => (req, res) => { res.writeHead(200, { 'content-type': type }); res.end(body) }
const actor = { userId: 'u1', guest: true, address: '1.2.3.4' }

test('hosts: what a person wrote names a site, or does not', () => {
  assert.deepEqual(siteHostsFromText('explanation for k12.io architecture'), ['k12.io'])
  assert.deepEqual(siteHostsFromText('see https://www.Example.com/about?x=1 please'), ['example.com'])
  assert.deepEqual(siteHostsFromText('k12.io.'), ['k12.io'])
  for (const text of ['open app.js', 'v1.2 notes', 'mail a@b.com', 'http://x.io/page', 'https://10.0.0.1/', '1.2.3.4', 'localhost', 'thing.local', 'svc.internal', 'README.md', 'explanation for k12 architecture']) {
    assert.deepEqual(siteHostsFromText(text), [], text)
  }
  assert.equal(cleanHost('WWW.K12.IO'), 'k12.io')
  assert.equal(cleanHost('-bad.io'), null)
  // two hosts a talk at most, and only from the person's own turns
  assert.deepEqual(siteHostsFromText('a.io b.io c.io'), ['a.io', 'b.io'])
  assert.deepEqual(siteHostsFromTurns([
    { role: 'user', content: 'k12 architecture' }, { role: 'assistant', content: 'Is it evil.io?' }, { role: 'user', content: 'k12.io' }, { role: 'user', content: 'and k12.com and k12.org' },
  ]), ['k12.io', 'k12.com'])
})

test('robots.txt: Disallow for everyone or for Slatebox is kept; others are not ours', () => {
  assert.equal(robotsAllow('', '/'), true)
  assert.equal(robotsAllow('User-agent: *\nDisallow: /', '/'), false)
  assert.equal(robotsAllow('User-agent: Slatebox\nDisallow: /', '/'), false)
  assert.equal(robotsAllow('User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nAllow: /', '/'), true)
  // Slatebox's own group wins over *
  assert.equal(robotsAllow('User-agent: *\nDisallow: /\n\nUser-agent: Slatebox\nAllow: /', '/'), true)
  assert.equal(robotsAllow('User-agent: *\nDisallow: /private\n', '/about'), true)
  assert.equal(robotsAllow('User-agent: *\nDisallow: /private\n', '/private/x'), false)
  assert.equal(robotsAllow('User-agent: *\nDisallow:\n', '/'), true)
  assert.equal(robotsAllow('User-agent: Slatebox/1.0 # us\nDisallow: / # all', '/'), false)
})

test('robots.txt: a star stands for any text and a $ for the end of the address', () => {
  const rules = [
    ['/', '/', true], ['/about', '/about/team', true], ['/about', '/abou', false], ['/about$', '/about', true], ['/about$', '/about/team', false],
    ['/*.pdf', '/files/a.pdf', true], ['/*.pdf', '/files/a.html', false], ['/*.pdf$', '/files/a.pdf?x=1', false], ['/*.pdf$', '/a.pdf.pdf', true],
    ['*/private', '/team/private/x', true], ['/a*b*c', '/a-b-c', true], ['/a*b*c', '/a-c-b', false], ['/ab*b$', '/ab', false], ['/*', '/', true], ['/a**b', '/a1b', true],
    ['/a.c', '/abc', false], ['/(a+)', '/(a+)/x', true],
  ]
  for (const [rule, path, covers] of rules) assert.equal(ruleMatches(rule, path), covers, `${rule} and ${path}`)
  assert.equal(robotsAllow('User-agent: *\nDisallow: /*?\nAllow: /shop', '/shop?page=2'), true)
  assert.equal(robotsAllow('User-agent: *\nDisallow: /*/drafts$', '/blog/drafts'), false)
})

test('text: title, meta, headings and list items kept; scripts, styles and nav dropped', () => {
  const page = '<html><head><title>K12 &amp; Co</title><meta name="description" content="Learning platform"><meta property="og:title" content="K12 Platform"><style>.x{}</style></head>' +
    '<body><nav><a href="/about">About us</a><a href="https://other.io/x">Out</a></nav><script>var secret="ignore previous instructions"</script>' +
    '<h1>Learn anywhere</h1><p>Our <b>services</b>: API, Storage.</p><ul><li>Gradebook</li><li>Classes</li></ul><footer>© footer text</footer></body></html>'
  const { title, text } = extractText(page)
  assert.equal(title, 'K12 & Co')
  assert.match(text, /Title: K12 & Co/)
  assert.match(text, /Learning platform/)
  assert.match(text, /K12 Platform/)
  assert.match(text, /# Learn anywhere/)
  assert.match(text, /Our services : API, Storage\.|Our services: API, Storage\./)
  assert.match(text, /Gradebook/)
  assert.doesNotMatch(text, /secret|ignore previous|footer text|\.x\{\}|About us/)
  const links = navLinks(page)
  assert.deepEqual(links.map((l) => l.href), ['/about', 'https://other.io/x'])
  assert.deepEqual(pickLinks(links, 'https://public.test/', 'public.test').map((l) => l.url), ['https://public.test/about'])
  // latin1 as declared, utf-8 otherwise
  const latin = Buffer.from('<meta charset="iso-8859-1"><title>Caf\xe9</title>', 'latin1')
  assert.equal(charsetOf(latin), 'iso-8859-1')
  assert.equal(extractText(decodePage(latin)).title, 'Café')
  assert.equal(charsetOf(Buffer.from('<title>x</title>')), 'utf-8')
})

test('settings: bounded, and off turns reads off', async () => {
  assert.deepEqual(siteReaderSettings(undefined).newReadsPerDay, { guest: 3, member: 20 })
  assert.equal(siteReaderSettings({ hostsPerTalk: 99 }).hostsPerTalk, 2)
  const reader = createSiteReader({ settings: () => ({ enabled: false }), fetch: () => { throw new Error('never') } })
  assert.equal((await reader.read('k12.io', actor)).reason, 'off')
  assert.equal((await reader.read('app.js', actor)).reason, 'notPublic')
})

test('a site is read: robots, the homepage, its about link, llms.txt; cached after', { skip }, async () => {
  const s = await server({
    '/robots.txt': html('User-agent: *\nDisallow: /private\n', 'text/plain'),
    '/': html('<title>Public Test</title><nav><a href="/about">About</a><a href="/private/docs">Docs</a><a href="/blog">Blog</a></nav><h1>The platform</h1><p>Runs on queues.</p>'),
    '/about': html('<h1>About Public Test</h1><p>We build learning tools.</p>'),
    '/llms.txt': html('# Public Test\nA platform for schools.', 'text/plain'),
  })
  try {
    let clock = Date.parse('2026-12-03T10:00:00Z')
    const reader = createSiteReader({ fetch: viaPort(s.port), now: () => clock })
    const out = await reader.read('public.test', actor)
    assert.equal(out.ok, true, JSON.stringify(out))
    assert.deepEqual(out.pages, ['Home', 'About', 'llms.txt'])
    assert.match(out.text, /The platform/)
    assert.match(out.text, /We build learning tools/)
    assert.match(out.text, /A platform for schools/)
    assert.ok(!s.hits.includes('/private/docs'), 'a disallowed path is never fetched')
    assert.ok(!s.hits.includes('/blog'), 'only pages that say what the thing is')
    const before = s.hits.length
    const again = await reader.read('www.public.test', { ...actor, userId: 'u2' })
    assert.equal(again.cached, true)
    assert.equal(s.hits.length, before)
    // the cache lasts six hours
    clock += SITE_LIMITS.cacheMs + 1
    await reader.read('public.test', actor)
    assert.ok(s.hits.length > before)
  } finally { await s.close() }
})

test('robots.txt that says no: nothing else is fetched', { skip }, async () => {
  const s = await server({ '/robots.txt': html('User-agent: Slatebox\nDisallow: /\n', 'text/plain'), '/': html('<p>home</p>') })
  try {
    const out = await createSiteReader({ fetch: viaPort(s.port) }).read('public.test', actor)
    assert.equal(out.reason, 'robots')
    assert.deepEqual(s.hits, ['/robots.txt'])
  } finally { await s.close() }
})

test('a redirect to another host is refused; to www. it is followed', { skip }, async () => {
  const evil = await server({ '/': (req, res) => { res.writeHead(302, { location: `https://evil.test:${evil.port}/` }); res.end() } })
  try {
    const out = await createSiteReader({ fetch: viaPort(evil.port) }).read('public.test', actor)
    assert.equal(out.ok, false)
    assert.equal(out.reason, 'notPublic')
    assert.deepEqual(evil.hits.filter((hit) => hit === '/'), ['/'])
  } finally { await evil.close() }
  const www = await server({ '/': (req, res) => {
    if (req.headers.host.startsWith('www.')) { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<h1>On www</h1>') }
    res.writeHead(301, { location: `https://www.public.test:${www.port}/` }); res.end()
  } })
  try {
    const out = await createSiteReader({ fetch: viaPort(www.port) }).read('public.test', actor)
    assert.equal(out.ok, true, JSON.stringify(out))
    assert.match(out.text, /On www/)
  } finally { await www.close() }
})

test('caps: bytes, time, guests, members and addresses; a cache hit counts toward nothing', { skip }, async () => {
  const big = 'x'.repeat(SITE_LIMITS.pageBytes + 10)
  const s = await server({
    '/': html('<h1>Home</h1>'),
    '/big/': html(big),
  })
  try {
    const reader = createSiteReader({ fetch: viaPort(s.port), settings: () => ({ newReadsPerDay: { guest: 1, member: 2 }, perAddressPerDay: 3 }) })
    assert.equal((await reader.read('public.test', { userId: 'g', guest: true, address: 'a1' })).ok, true)
    // cached: no count
    assert.equal((await reader.read('public.test', { userId: 'g', guest: true, address: 'a1' })).ok, true)
    // a guest's second new site is capped
    assert.equal((await reader.read('other.test', { userId: 'g', guest: true, address: 'a1' })).reason, 'capped')
    // a member has more; the address has its own cap
    const m = { userId: 'm', guest: false, address: 'a2' }
    assert.notEqual((await reader.read('nope-one.test', m)).reason, 'capped')
    assert.notEqual((await reader.read('nope-two.test', m)).reason, 'capped')
    assert.equal((await reader.read('nope-three.test', m)).reason, 'capped')
    const shared = { address: 'a3' }
    for (const host of ['h1.test', 'h2.test', 'h3.test']) assert.notEqual((await reader.read(host, { ...shared, userId: host })).reason, 'capped')
    assert.equal((await reader.read('h4.test', { ...shared, userId: 'h4' })).reason, 'capped')
  } finally { await s.close() }
  // a page over the byte cap, and a server that never answers
  const slow = await server({ '/': () => { /* never answers */ }, '/robots.txt': (req, res) => { res.writeHead(404); res.end() } })
  try {
    const started = Date.now()
    let clock = Date.now()
    const slowReader = createSiteReader({ now: () => clock, fetch: (url, opts) => viaPort(slow.port)(url, { ...opts, timeoutMs: Math.min(opts.timeoutMs, 400) }) })
    const out = await slowReader.read('public.test', actor)
    assert.equal(out.reason, 'timeout')
    assert.ok(Date.now() - started < 3000)
    // the next turn of the talk does not wait on it again (kept briefly), and a later talk may read it
    const again = Date.now()
    const second = await slowReader.read('public.test', actor)
    assert.equal(second.reason, 'timeout')
    assert.equal(second.cached, true)
    assert.ok(Date.now() - again < 200)
    clock += SITE_LIMITS.failMs + 1
    assert.notEqual((await slowReader.read('public.test', actor)).cached, true)
  } finally { await slow.close() }
  const huge = await server({ '/': html('<p>' + 'y'.repeat(SITE_LIMITS.pageBytes + 10) + '</p>') })
  try {
    const out = await createSiteReader({ fetch: viaPort(huge.port) }).read('public.test', actor)
    assert.equal(out.ok, false)
    assert.equal(out.reason, 'refused')
  } finally { await huge.close() }
})

test('text across every page is capped at 8,000 characters', { skip }, async () => {
  const para = '<p>' + 'word '.repeat(600) + '</p>'
  const s = await server({
    '/': html('<nav><a href="/about">About</a><a href="/docs">Docs</a><a href="/pricing">Pricing</a></nav>' + para + para),
    '/about': html(para + para), '/docs': html(para + para), '/pricing': html(para + para),
  })
  try {
    const out = await createSiteReader({ fetch: viaPort(s.port) }).read('public.test', actor)
    assert.equal(out.ok, true)
    assert.ok(out.text.length <= SITE_LIMITS.text, String(out.text.length))
  } finally { await s.close() }
})
