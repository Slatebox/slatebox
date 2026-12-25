// The server's fetch for an address a caller gave it (web/app/server/common/safe-fetch.mjs), against
// real TLS servers on 127.0.0.1: what a link to a picture or document (slates.importDiagram's url),
// a linked picture in an imported diagram, or an image search may reach, and what it may not.
//
// The test servers listen on loopback, which the fetcher refuses. So the name "public.test" is mapped
// to 127.0.0.1 by a lookup the test gives (standing in for a public answer), and every other name goes
// through the fetcher's own checked lookup over a stub resolver. The certificate is made here with
// openssl, for public.test and evil.test, and trusted through the ca option (never turned off).
import test from 'node:test'
import assert from 'node:assert/strict'
import https from 'node:https'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FetchRefused, checkUrl, publicLookup, safeFetch } from '../web/app/server/common/safe-fetch.mjs'

let tls = null
try {
  const dir = mkdtempSync(join(tmpdir(), 'safe-fetch-'))
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=public.test',
    '-addext', 'subjectAltName=DNS:public.test,DNS:evil.test', '-keyout', join(dir, 'k.pem'), '-out', join(dir, 'c.pem')], { stdio: 'ignore' })
  tls = { key: readFileSync(join(dir, 'k.pem')), cert: readFileSync(join(dir, 'c.pem')) }
  rmSync(dir, { recursive: true, force: true })
} catch { tls = null }
const skip = tls ? false : 'openssl is not available to make a test certificate'

// A TLS server on 127.0.0.1 with named routes; hits counts every request it was sent.
async function server(routes) {
  const hits = []
  const srv = https.createServer({ key: tls.key, cert: tls.cert, ALPNProtocols: ['http/1.1'] }, (req, res) => {
    hits.push(req.url)
    const route = routes[req.url]
    if (!route) { res.writeHead(404); return res.end() }
    route(req, res)
  })
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve))
  const port = srv.address().port
  return { port, hits, close: () => new Promise((resolve) => { srv.closeAllConnections?.(); srv.close(resolve) }) }
}

// public.test answers 127.0.0.1 unchecked (the stand-in for a public host); any other name is resolved
// by `resolver` through the fetcher's own checked lookup.
const lookupWith = (resolver = (host, opts, cb) => cb(new Error('no such host'))) => {
  const checked = publicLookup(resolver)
  return (host, opts, cb) => {
    if (host === 'public.test') return opts?.all ? cb(null, [{ address: '127.0.0.1', family: 4 }]) : cb(null, '127.0.0.1', 4)
    return checked(host, opts, cb)
  }
}
const resolvesTo = (address) => (host, opts, cb) => cb(null, [{ address, family: 4 }])

test('a public host is fetched over TLS, its certificate checked for its own name', { skip }, async () => {
  const s = await server({ '/a.png': (req, res) => { res.writeHead(200, { 'content-type': 'image/png' }); res.end(Buffer.from('png')) } })
  try {
    const out = await safeFetch(`https://public.test:${s.port}/a.png`, { lookup: lookupWith(), ca: tls.cert, timeoutMs: 3000 })
    assert.equal(out.bytes.toString(), 'png')
    assert.equal(out.contentType, 'image/png')
    // Without the test's certificate authority the certificate is refused: verification is never off.
    await assert.rejects(safeFetch(`https://public.test:${s.port}/a.png`, { lookup: lookupWith(), timeoutMs: 3000 }))
  } finally { await s.close() }
})

test('the TLS hello offers ALPN http/1.1, as browsers do (some bot checks answer a hello without it with a 202)', { skip }, async () => {
  const s = await server({ '/a': (req, res) => { res.writeHead(200, { 'content-type': 'text/plain' }); res.end(String(req.socket.alpnProtocol)) } })
  try {
    const out = await safeFetch(`https://public.test:${s.port}/a`, { lookup: lookupWith(), ca: tls.cert, timeoutMs: 3000 })
    assert.equal(out.bytes.toString(), 'http/1.1')
  } finally { await s.close() }
})

test('loopback is refused before anything connects: by address, and by a name that resolves to it', { skip }, async () => {
  const s = await server({ '/secret': (req, res) => res.end('secret') })
  try {
    await assert.rejects(safeFetch(`https://127.0.0.1:${s.port}/secret`, { ca: tls.cert, timeoutMs: 3000 }), FetchRefused)
    await assert.rejects(safeFetch(`https://[::ffff:127.0.0.1]:${s.port}/secret`, { ca: tls.cert, timeoutMs: 3000 }), FetchRefused)
    await assert.rejects(safeFetch(`https://localhost:${s.port}/secret`, { ca: tls.cert, timeoutMs: 3000 }), FetchRefused)
    await assert.rejects(safeFetch(`https://evil.test:${s.port}/secret`, { lookup: lookupWith(resolvesTo('127.0.0.1')), ca: tls.cert, timeoutMs: 3000 }), FetchRefused)
    assert.deepEqual(s.hits, [], 'the loopback server was never reached')
  } finally { await s.close() }
})

test('every redirect is checked again: to a private address, to a name that resolves to one, to another scheme; and only a few', { skip }, async () => {
  let port = 0
  const s = await server({
    '/to-loopback': (req, res) => { res.writeHead(302, { location: `https://127.0.0.1:${port}/secret` }); res.end() },
    '/to-metadata': (req, res) => { res.writeHead(301, { location: 'https://169.254.169.254/latest/meta-data/' }); res.end() },
    '/to-ula': (req, res) => { res.writeHead(307, { location: 'https://[fd00::1]/x' }); res.end() },
    '/to-mapped': (req, res) => { res.writeHead(302, { location: 'https://[::ffff:10.0.0.1]/x' }); res.end() },
    '/to-cgnat': (req, res) => { res.writeHead(302, { location: 'https://100.64.0.1/x' }); res.end() },
    '/to-rebound': (req, res) => { res.writeHead(302, { location: `https://evil.test:${port}/secret` }); res.end() },
    '/to-http': (req, res) => { res.writeHead(302, { location: `http://public.test:${port}/ok` }); res.end() },
    '/to-file': (req, res) => { res.writeHead(302, { location: 'file:///etc/passwd' }); res.end() },
    '/loop': (req, res) => { res.writeHead(302, { location: '/loop' }); res.end() },
    '/hop': (req, res) => { res.writeHead(302, { location: '/ok' }); res.end() },
    '/ok': (req, res) => { res.writeHead(200, { 'content-type': 'image/png' }); res.end('ok') },
    '/secret': (req, res) => res.end('secret'),
  })
  port = s.port
  const opts = { lookup: lookupWith(resolvesTo('10.0.0.7')), ca: tls.cert, timeoutMs: 3000 }
  try {
    for (const path of ['/to-loopback', '/to-metadata', '/to-ula', '/to-mapped', '/to-cgnat', '/to-rebound', '/to-http', '/to-file']) {
      await assert.rejects(safeFetch(`https://public.test:${port}${path}`, opts), FetchRefused, path)
    }
    await assert.rejects(safeFetch(`https://public.test:${port}/loop`, opts), /redirected too many times/)
    const hopped = await safeFetch(`https://public.test:${port}/hop`, opts)
    assert.equal(hopped.bytes.toString(), 'ok')
    assert.equal(hopped.url, `https://public.test:${port}/ok`, 'the answer names the address that gave it, after redirects')
    assert.equal(hopped.status, 200)
    assert.ok(!s.hits.includes('/secret'), 'no redirect reached the private target')
  } finally { await s.close() }
})

test('a header a service asks for goes with the request, and never in place of the authorization', { skip }, async () => {
  const s = await server({ '/h': (req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify([req.headers['aic-user-agent'], req.headers.authorization])) } })
  try {
    const out = await safeFetch(`https://public.test:${s.port}/h`, { lookup: lookupWith(), ca: tls.cert, timeoutMs: 3000, headers: { 'AIC-User-Agent': 'Slatebox (https://slatebox.com)', authorization: 'no' }, bearer: 'token' })
    const [name, authorization] = JSON.parse(out.bytes)
    assert.equal(name, 'Slatebox (https://slatebox.com)')
    assert.match(authorization, /^Bearer token$/)
  } finally { await s.close() }
})

test('DNS rebinding: the name is resolved once, every answer checked, and the connection goes to the checked address', { skip }, async () => {
  const s = await server({ '/a': (req, res) => { res.writeHead(200, { 'content-type': 'image/png' }); res.end(String(req.headers.host)) } })
  try {
    // A resolver that answers loopback (standing in for a public address) once, then a private one:
    // a fetcher that resolved again to connect would land on the second answer.
    let calls = 0
    const flipping = (host, opts, cb) => { calls++; const address = calls === 1 ? '127.0.0.1' : '10.0.0.9'; return opts?.all ? cb(null, [{ address, family: 4 }]) : cb(null, address, 4) }
    const out = await safeFetch(`https://public.test:${s.port}/a`, { lookup: flipping, ca: tls.cert, timeoutMs: 3000 })
    assert.equal(calls, 1, 'one resolution per connection, and that answer is the one connected to')
    assert.equal(out.bytes.toString(), `public.test:${s.port}`, 'the Host header keeps the name')
    // Through the checked lookup, a name that answers a private address among public ones is refused.
    const mixed = (host, opts, cb) => cb(null, [{ address: '93.184.216.34', family: 4 }, { address: '127.0.0.1', family: 4 }])
    await assert.rejects(safeFetch(`https://evil.test:${s.port}/a`, { lookup: publicLookup(mixed), ca: tls.cert, timeoutMs: 3000 }), FetchRefused)
    assert.equal(s.hits.length, 1)
  } finally { await s.close() }
})

test('only https: other schemes and addresses with credentials are refused, in plain words', () => {
  for (const url of ['http://example.com/a.png', 'file:///etc/passwd', 'ftp://example.com/a.png', 'data:image/png;base64,AAAA', 'gopher://example.com/',
    'javascript:alert(1)', 'ws://example.com/', 'blob:https://example.com/x']) {
    assert.throws(() => checkUrl(url), { message: 'Only https addresses can be fetched.' }, url)
  }
  assert.throws(() => checkUrl('https://user:pw@example.com/a.png'), { message: 'Addresses with credentials cannot be fetched.' }) // trufflehog:ignore (fake URL fixture)
  assert.throws(() => checkUrl('https://[fe80::1]/a.png'), { message: 'That address is not public.' })
})

test('the body is capped: a declared length over the cap, and bytes past it as they arrive', { skip }, async () => {
  const s = await server({
    '/declared': (req, res) => { res.writeHead(200, { 'content-type': 'image/png', 'content-length': 5000 }); res.end(Buffer.alloc(5000)) },
    '/streamed': (req, res) => { res.writeHead(200, { 'content-type': 'image/png' }); for (let i = 0; i < 20; i++) res.write(Buffer.alloc(1000)); res.end() },
    '/small': (req, res) => { res.writeHead(200, { 'content-type': 'image/png' }); res.end(Buffer.alloc(900)) },
  })
  const opts = { lookup: lookupWith(), ca: tls.cert, timeoutMs: 3000, maxBytes: 1024 }
  try {
    await assert.rejects(safeFetch(`https://public.test:${s.port}/declared`, opts), { message: 'The file is too large.' })
    await assert.rejects(safeFetch(`https://public.test:${s.port}/streamed`, opts), { message: 'The file is too large.' })
    assert.equal((await safeFetch(`https://public.test:${s.port}/small`, opts)).bytes.length, 900)
  } finally { await s.close() }
})

test('a request is ended by whoever asked, before it starts and while it is answered', { skip }, async () => {
  let closed = null
  const s = await server({ '/slow': (req, res) => { closed = new Promise((resolve) => { res.on('close', resolve) }); res.writeHead(200, { 'content-type': 'image/png' }); res.write('p') } })
  const go = (signal) => safeFetch(`https://public.test:${s.port}/slow`, { lookup: lookupWith(), ca: tls.cert, timeoutMs: 5000, signal })
  try {
    await assert.rejects(go(AbortSignal.abort()), /ended/)
    assert.equal(s.hits.length, 0)
    const stop = new AbortController()
    const asked = go(stop.signal)
    while (!closed) await new Promise((resolve) => { setTimeout(resolve, 10) })
    const began = Date.now()
    stop.abort()
    await assert.rejects(asked, /ended/)
    await closed
    assert.ok(Date.now() - began < 2000, 'the connection is closed at once')
  } finally { await s.close() }
})

test('the whole request is capped in time: a server that trickles bytes is cut off at the deadline', { skip }, async () => {
  const timers = new Set()
  const s = await server({
    '/silent': () => {},
    '/trickle': (req, res) => {
      res.writeHead(200, { 'content-type': 'image/png' })
      const t = setInterval(() => res.write('x'), 100)
      timers.add(t)
      res.on('close', () => clearInterval(t))
    },
  })
  const opts = { lookup: lookupWith(), ca: tls.cert, timeoutMs: 800 }
  try {
    for (const path of ['/silent', '/trickle']) {
      const started = Date.now()
      await assert.rejects(safeFetch(`https://public.test:${s.port}${path}`, opts), { message: 'The address took too long to answer.' }, path)
      assert.ok(Date.now() - started < 2500, `${path} cut off near the deadline (${Date.now() - started} ms)`)
    }
  } finally { for (const t of timers) clearInterval(t); await s.close() }
})
