// Every per-address limit counts the visitor: one reader of addresses (server/metering/client-address.mjs), used by
// every route, with the headers Slatebox Cloud and self-hosted servers really receive (2026-12-18). On Cloud a request
// reaches the app as "<what the caller wrote>, <visitor>, <tunnel pod>" from the ingress; routes that read the last
// entry on their own counted the tunnel's pod, so every visitor shared one count.
import assert from 'node:assert/strict'
import test from 'node:test'
import http from 'node:http'
import { EventEmitter, once } from 'node:events'
import { createRequire } from 'node:module'
import { globSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  addressBucket, bucketDdpLimits, connectionAddress, isProxyAddress, requestAddress, requestBucket, resolveClientAddress, setClusterTunnel, visitorBucket, widerBucket,
} from '../web/app/server/metering/client-address.mjs'
import { FEW, WIDER, createAddressLimit, createRequestLimit } from '../web/app/server/address-limit.mjs'
import { createRefusalLog, noteDdpRefusals } from '../web/app/server/limit-refusals.mjs'
import { mountHttp } from '../web/app/server/actions/http.mjs'
import { problem } from '../web/app/server/actions/errors.mjs'
import { mountMermaidFiles } from '../web/app/server/actions/mermaid-file.mjs'
import { RATE_LIMITS, createRateLimiter } from '../web/app/server/actions/rate-limit.mjs'
import { BUDGET_EVERYONE, createBudget, mountAttestationRoutes } from '../web/app/server/attestations/routes.mjs'
import { mountCredentialRoutes } from '../web/app/server/credentials/routes.mjs'
import { mountCourseRoutes } from '../web/app/server/learn/course-og.mjs'
import { courseMailRoutes } from '../web/app/server/learn/assignment-mail.mjs'
import { pingRoutes } from '../web/app/server/installs/pings-core.mjs'
import { registrationRoutes } from '../web/app/server/installs/registrations-core.mjs'
import { intakeRoutes } from '../web/app/server/feedback/intake.mjs'
import { LTI_LIMIT, createRoutes as ltiRoutes } from '../web/app/server/lti/routes.mjs'
import { SSO_LIMITS } from '../web/app/server/sso/policy.mjs'
import { LEAVE_SAVE_LIMIT } from '../web/app/server/leave-save-server.mjs'
import { createRoomsRouter } from '../web/app/server/rooms/http.mjs'
import { createVoiceRelay } from '../web/app/server/voice/relay.mjs'
import { OAUTH_LIMITS, mountDeviceFlow, mountOAuth } from '../web/app/server/oauth/routes.mjs'
import { DEVICE_START_LIMITS, createDeviceFlow, memoryWindowCounter } from '../web/app/server/oauth/device.mjs'
import { optOutRoutes } from '../enterprise/server/live/optout-route.mjs'
import { OPTOUT_LIMITS } from '../enterprise/live/optout.mjs'
import { kubernetesRoutes } from '../enterprise/server/infra/kubernetes/routes.mjs'
import { connectHubRoutes } from '../enterprise/server/connect-hub/routes.mjs'
import { teamAddressRoutes } from '../enterprise/team-addresses/routes.mjs'

const express = createRequire(new URL('../web/app/package.json', import.meta.url))('express')
const root = fileURLToPath(new URL('..', import.meta.url))
const read = (path) => readFileSync(root + path, 'utf8')

// This server as Slatebox Cloud runs it: one counted proxy (the ingress), the tunnel's pod stepped over.
process.env.HTTP_FORWARDED_COUNT = '1'
setClusterTunnel(() => true)
const INGRESS = '::ffff:10.42.0.9'
const PODS = ['10.42.0.71', '10.42.1.38']
const ANA = '203.0.113.10'
const BEN = '198.51.100.20'
const chain = (visitor, i = 0) => `${visitor}, ${PODS[i % PODS.length]}`

// ---------- one reader, everywhere ----------

// The words that read an address, in any file the server or a page runs. A new route uses requestBucket/requestAddress.
const READS = /x-forwarded-for|x-real-ip|\bcf-connecting-ip|true-client-ip|HTTP_FORWARDED_COUNT|\bremoteAddress\b|\breq\.ips?\b|trust proxy/i
const READER = 'web/app/server/metering/client-address.mjs'
const uncommented = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '')

test('no other code reads a caller\'s address from a request', () => {
  const files = globSync(['web/app/server/**/*.{js,jsx,mjs,ts,tsx}', 'web/app/imports/**/*.{js,jsx,mjs,ts,tsx}', 'web/app/client/**/*.{js,jsx,mjs}', 'enterprise/**/*.{js,jsx,mjs,ts}', 'packages/*/src/**/*.{js,mjs,ts}'], { cwd: root })
    .filter((file) => !/node_modules|\/generated\//.test(file))
  assert.ok(files.includes(READER) && files.length > 1000, `${files.length} files read`)
  const own = files.filter((file) => file !== READER && READS.test(uncommented(read(file))))
  assert.deepEqual(own, [], 'use requestBucket(req) or requestAddress(req) from server/metering/client-address.mjs')
})

test('the check sees each way of reading an address, and not a comment about one', () => {
  for (const line of ["req.headers['x-forwarded-for']", 'req.socket?.remoteAddress', "req.get('CF-Connecting-IP')", "req.headers['x-real-ip']", 'process.env.HTTP_FORWARDED_COUNT', 'return req.ip', "app.set('trust proxy', 1)"])
    assert.match(uncommented(line), READS, line)
  assert.doesNotMatch(uncommented('// the X-Forwarded-For header\nconst a = 1 // req.ip\n/* remoteAddress */'), READS)
})

// ---------- whose address it is ----------

const from = (forwardedFor, { peer = INGRESS, ...options } = {}) =>
  requestAddress({ headers: forwardedFor === undefined ? {} : { 'x-forwarded-for': forwardedFor }, socket: { remoteAddress: peer } }, options)

test('Slatebox Cloud: the visitor before the tunnel\'s pod, with the count set to the ingress alone or to both proxies', () => {
  for (const options of [{ forwardedCount: 1, tunnel: true }, { forwardedCount: 2, tunnel: true }, { forwardedCount: 2, tunnel: false }]) {
    for (const pod of PODS) assert.equal(from(`${ANA}, ${pod}`, options), ANA)
    // what the caller wrote is further left, whatever it looks like
    for (const forged of ['192.0.2.1', '192.0.2.1, 10.42.0.71', '10.42.0.71', '104.16.0.1, 10.0.0.1', 'not an address', ', ,'])
      assert.equal(from(`${forged}, ${ANA}, ${PODS[0]}`, options), ANA, `${forged} ${JSON.stringify(options)}`)
    // a visitor whose own address is Cloudflare's (a Worker, WARP) is counted by it, never by what it wrote before it
    for (const theirs of ['2a06:98c0:3600::103', '104.28.0.7', '162.158.1.2'])
      assert.equal(from(`192.0.2.1, ${theirs}, ${PODS[0]}`, options), theirs)
  }
  // the pod alone: nobody's address, and the allowances skip it
  assert.equal(from(PODS[0], { forwardedCount: 1, tunnel: true }), PODS[0])
  assert.equal(isProxyAddress(PODS[0]), true)
})

test('a self-hosted server: no proxy, one, or a slatebox.team tunnel and its own proxy', () => {
  // no proxy: the socket's address, whatever the header says
  for (const header of [undefined, '192.0.2.1', `192.0.2.1, ${ANA}`]) assert.equal(from(header, { peer: BEN, forwardedCount: '', tunnel: false }), BEN)
  assert.equal(from('192.0.2.1', { peer: BEN, forwardedCount: 0, tunnel: false }), BEN)
  // one proxy: what it added
  const one = { forwardedCount: 1, tunnel: false }
  assert.equal(from(`192.0.2.1, ${ANA}`, one), ANA)
  assert.equal(from(undefined, one), '10.42.0.9', 'a request that came past the proxy: its socket')
  // someone on the office network is that person, never what they wrote before it
  assert.equal(from('192.0.2.1, 192.168.1.20', one), '192.168.1.20')
  assert.equal(from('192.0.2.1, 10.42.0.71', one), '10.42.0.71')
  assert.equal(from(`192.0.2.1, 2a06:98c0:3600::103`, one), '2a06:98c0:3600::103')
  // a tunnel and the bundled proxy: two
  assert.equal(from(`192.0.2.1, ${ANA}, 172.18.0.4`, { forwardedCount: 2, tunnel: false }), ANA)
  // fewer hops than declared: the socket, never an entry the caller wrote
  assert.equal(from('192.0.2.1', { peer: BEN, forwardedCount: 2, tunnel: false }), BEN)
})

test('an update never counts a self-hosted server\'s visitors as one: its Meteor connections step over what is in front', () => {
  const at = (forwardedFor, forwardedCount, clientAddress = null) =>
    connectionAddress({ httpHeaders: { 'x-forwarded-for': forwardedFor }, clientAddress }, { forwardedCount, tunnel: false })
  // Cloudflare in front of the operator's own proxy, or a tunnel they run, with the count still 1
  for (const edge of ['162.158.1.2', '2400:cb00:12::a29e:1', '172.18.0.4', '127.0.0.1', '162.158.1.2, 10.0.0.3']) {
    assert.equal(at(`${ANA}, ${edge}`, 1), ANA, edge)
    assert.equal(at(`192.0.2.1, ${ANA}, ${edge}`, 1), ANA, `${edge}: a forged entry is not reached`)
  }
  assert.equal(at(`${ANA}, 162.158.1.2, 10.0.0.3`, 2), ANA)
  // a program at Cloudflare, through Cloudflare: one step, so what it wrote is not read
  assert.equal(at('192.0.2.1, 2a06:98c0:3600::103, 162.158.1.2', 1), '2a06:98c0:3600::103')
  // the one-container image with its tunnel: the count is exact
  assert.equal(at(`192.0.2.1, ${ANA}, 127.0.0.1`, 2), ANA)
  for (const exact of ['2a06:98c0:3600::103', '192.168.1.20']) assert.equal(at(`192.0.2.1, ${exact}, 127.0.0.1`, 2), exact)
  // one entry, no header, no proxies: as they are
  assert.equal(at('192.168.1.20', 1), '192.168.1.20')
  assert.equal(at(undefined, 1, BEN), BEN)
  assert.equal(at(`${ANA}, 10.0.0.3`, 0, BEN), BEN)
  // an HTTP request is read by position alone, as before: no header becomes trusted that was not
  assert.equal(from(`192.0.2.1, 162.158.1.2`, { forwardedCount: 1, tunnel: false }), '162.158.1.2')
  setClusterTunnel(() => false)
  try {
    // Cloudflare's address with no word of who came through it: everyone's there, as before, and never on Slatebox Cloud
    for (const edge of ['162.158.1.2', '2400:cb00:12::a29e:1']) {
      assert.equal(isProxyAddress(edge), true)
      assert.equal(addressBucket(edge), edge)
    }
    // an office's own IPv6 network is not one person
    assert.notEqual(addressBucket('fd00:1:2:3::5'), addressBucket('fd00:1:2:3::6'))
  } finally {
    setClusterTunnel(() => true)
  }
  assert.equal(isProxyAddress('162.158.1.2'), false)
})

test('no header a visitor can send by name is read, and an IPv6 network is one caller', () => {
  const req = { headers: { 'x-forwarded-for': chain(ANA), 'cf-connecting-ip': '192.0.2.1', 'x-real-ip': '192.0.2.1', 'true-client-ip': '192.0.2.1', forwarded: 'for=192.0.2.1' }, socket: { remoteAddress: INGRESS }, ip: '192.0.2.1' }
  assert.equal(requestAddress(req), ANA)
  assert.equal(requestBucket(req), ANA)
  const bucket = (visitor) => requestBucket({ headers: { 'x-forwarded-for': chain(visitor) }, socket: {} })
  assert.equal(bucket('2001:db8:1:2::1'), '2001:db8:1:2::/64')
  assert.equal(bucket('2001:db8:1:2:aaaa:bbbb:cccc:dddd'), bucket('2001:db8:1:2::1'))
  assert.notEqual(bucket('2001:db8:1:3::1'), bucket('2001:db8:1:2::1'))
  // a proxy that adds the port, and IPv4 written as IPv6, are the same caller
  assert.equal(bucket(`${ANA}:54321`), ANA)
  assert.equal(bucket(`::ffff:${ANA}`), ANA)
  assert.equal(bucket('[2001:db8:1:2::9]:443'), '2001:db8:1:2::/64')
  assert.equal(requestBucket({ headers: {}, socket: {} }), 'unknown')
})

test('a map\'s visitor: the tunnel\'s pod or nothing known is nobody, and with no proxy counted a private address is a person', () => {
  const visitor = (forwardedFor, peer) => visitorBucket(from(forwardedFor, { peer }))
  assert.equal(visitor(chain(ANA), INGRESS), ANA)
  assert.equal(visitor('2001:db8:1:2:3:4:5:6, ' + PODS[0], INGRESS), '2001:db8:1:2::/64')
  assert.equal(visitor(PODS[0], INGRESS), null)
  assert.equal(visitor(undefined, INGRESS), null)
  assert.equal(visitorBucket(null), null)
  process.env.HTTP_FORWARDED_COUNT = '0'
  try {
    assert.equal(visitor(undefined, '192.168.1.20'), '192.168.1.20')
    assert.equal(visitor(`${BEN}, 192.168.1.20`, '192.168.1.20'), '192.168.1.20', 'a header is not read when no proxy is counted')
  } finally { process.env.HTTP_FORWARDED_COUNT = '1' }
})

test('Meteor\'s own rules count an IPv6 network once, and keep the connection\'s address whole', async () => {
  const asked = []
  assert.equal(connectionAddress({ httpHeaders: { 'x-forwarded-for': `192.0.2.1, ${chain(ANA)}` }, clientAddress: PODS[0] }), ANA)
  assert.equal(connectionAddress({ httpHeaders: {}, clientAddress: BEN }), BEN)
  const limiter = { async findAllMatchingRulesAsync(input) { asked.push(input.clientAddress); return [this === limiter, input] } }
  bucketDdpLimits(limiter)
  const connection = { clientAddress: '2001:db8:1:2::77' }
  const input = { clientAddress: connection.clientAddress, name: 'users.createAnonymous' }
  const [bound, same] = await limiter.findAllMatchingRulesAsync(input)
  assert.equal(bound, true)
  assert.equal(same, input, 'ddp-server counts with the object it looked the rules up with')
  assert.equal(input.clientAddress, '2001:db8:1:2::/64')
  assert.equal(connection.clientAddress, '2001:db8:1:2::77')
  for (const address of [ANA, '127.0.0.1', '::1', undefined]) await limiter.findAllMatchingRulesAsync({ clientAddress: address })
  assert.deepEqual(asked, ['2001:db8:1:2::/64', ANA, '127.0.0.1', '::1', undefined])
})

// ---------- the limiter ----------

test('one address over its limit never uses up everyone\'s, and everyone together have a limit', () => {
  let at = 0
  const take = createAddressLimit({ perAddress: 3, everyone: 5, windowMs: 1000, now: () => at })
  for (let i = 0; i < 3; i += 1) assert.equal(take(ANA).ok, true)
  for (let i = 0; i < 50; i += 1) assert.deepEqual(take(ANA), { ok: false, by: 'address', retryAfter: 1 })
  assert.equal(take(BEN).ok, true)
  assert.equal(take(BEN).ok, true)
  assert.equal(take('192.0.2.9').by, 'everyone')
  at = 1000
  assert.equal(take(ANA).ok, true)
  // a flood of addresses drops the oldest, never everything
  const small = createAddressLimit({ perAddress: 1, maxKeys: 2 })
  assert.equal(small('a').ok, true); assert.equal(small('b').ok, true); assert.equal(small('c').ok, true)
  assert.equal(small('c').ok, false); assert.equal(small('b').ok, false)
})

test('a few callers at their limits do not close a route for the rest, and an IPv6 /48 is a few callers, not 65,536', () => {
  const limit = { perAddress: 40, busy: 100, everyone: 300, now: () => 0 }
  let take = createAddressLimit(limit)
  for (let who = 0; who < 20; who += 1) for (let i = 0; i < 40; i += 1) take(`192.0.2.${who}`)
  for (let i = 0; i < 40 / FEW; i += 1) assert.equal(take(BEN).ok, true)
  assert.equal(take(BEN).by, 'everyone')
  // and everyone's limit still holds
  for (let i = 0; i < 300; i += 1) take(`198.18.0.${i}`)
  assert.equal(take('203.0.113.200').by, 'everyone')
  take = createAddressLimit({ perAddress: 40, now: () => 0 })
  let allowed = 0
  for (let i = 0; i < 500; i += 1) if (take(`2001:db8:1:${i.toString(16)}::/64`).ok) allowed += 1
  assert.equal(allowed, 40 * WIDER)
  assert.equal(take('2001:db8:2:1::/64').ok, true)
  assert.equal(widerBucket('2001:db8:1:ff::/64'), '2001:db8:1::/48')
  for (const none of [ANA, 'unknown', null, '']) assert.equal(widerBucket(none), null)
  // one person, however many networks, never reaches the point where the rest are held back
  for (const { perAddress, busy, everyone } of [...Object.values(SSO_LIMITS), ...Object.values(OAUTH_LIMITS), LTI_LIMIT, LEAVE_SAVE_LIMIT])
    assert.ok(perAddress * WIDER < busy && busy < everyone, `${perAddress} ${busy} ${everyone}`)
})

test('refusals are counted in the log by route, with no address', () => {
  const lines = []
  const timers = []
  const refusals = createRefusalLog({ log: (line) => lines.push(line), timers: { setTimeout: (fn) => { timers.push(fn); return {} } } })
  for (const name of ['sso start (address)', 'sso start (address)', 'room code']) refusals.note(name)
  assert.equal(timers.length, 1, 'one timer, and none while nothing is refused')
  timers[0]()
  assert.deepEqual(lines, ['[limits] refused in the last 60 s: sso start (address) 2, room code 1'])
  refusals.flush()
  assert.equal(lines.length, 1)
  for (let i = 0; i < 500; i += 1) refusals.note(`n${i}`)
  refusals.flush()
  assert.equal(lines[1].split(', ').length, 201)
  // Meteor's own limiter: the method, never who called it
  const noted = []
  const limiter = { _checkRules: (_rules, input) => ({ allowed: input.name !== 'b' }) }
  noteDdpRefusals(limiter, (name) => noted.push(name))
  for (const name of ['a', 'b']) assert.equal(limiter._checkRules([], { type: 'method', name, clientAddress: ANA }).allowed, name === 'a')
  assert.deepEqual(noted, ['method b'])
})

// ---------- every route, with the headers Cloud really receives ----------

/**
 * ask(forwardedFor) → whether the route refused it for asking too often. limit: what one visitor may send. The visitor
 * is one however many of the tunnel's pods carried the requests and whatever they wrote before, and the next visitor
 * starts at none.
 */
async function countsTheVisitor(name, limit, ask) {
  for (let i = 0; i < limit; i += 1) assert.equal(await ask(chain(ANA, i)), false, `${name}: request ${i + 1} of ${limit}`)
  for (let i = 0; i < 2; i += 1) {
    assert.equal(await ask(chain(ANA, i)), true, `${name}: over the limit, on either pod`)
    assert.equal(await ask(`192.0.2.${i}, ${chain(ANA, i)}`), true, `${name}: a forged entry is not a new visitor`)
    assert.equal(await ask(chain(BEN, i)), false, `${name}: another visitor on the same pod is not refused`)
  }
}
// limit + 2 addresses each ask once; only the ones past everyone's limit are refused
async function capsEveryone(name, limit, ask) {
  const visitor = (i) => `198.18.${i >> 8}.${i & 255}`
  for (let i = 0; i < limit; i += 1) assert.equal(await ask(chain(visitor(i), i)), false, `${name}: visitor ${i + 1} of ${limit}`)
  assert.equal(await ask(chain(visitor(limit))), true, `${name}: everyone's limit`)
}

const fakeRes = () => {
  const res = { statusCode: 200, headers: {}, headersSent: false, writableEnded: false, body: '' }
  res.setHeader = (k, v) => { res.headers[k.toLowerCase()] = v; return res }
  res.getHeader = (k) => res.headers[k.toLowerCase()]
  res.status = (code) => { res.statusCode = code; return res }
  res.writeHead = (code, headers = {}) => { res.statusCode = code; for (const [k, v] of Object.entries(headers)) res.setHeader(k, v); return res }
  res.type = () => res
  res.end = (body = '') => { res.body = String(body); res.headersSent = true; res.writableEnded = true; return res }
  res.send = res.end
  res.json = (body) => res.end(JSON.stringify(body))
  return res
}
function fakeReq(forwardedFor, { method = 'GET', params = {}, headers = {}, url = '/', body, text } = {}) {
  const req = new EventEmitter()
  Object.assign(req, { method, params, url, originalUrl: url, query: {}, body, headers: { 'x-forwarded-for': forwardedFor, ...headers }, socket: { remoteAddress: INGRESS } })
  req.get = (name) => req.headers[name.toLowerCase()]
  req.destroy = () => {}
  setImmediate(() => { if (text) req.emit('data', Buffer.from(text)); req.emit('end') })
  return req
}
const asker = (handler, options) => async (forwardedFor) => {
  const res = fakeRes()
  await handler(fakeReq(forwardedFor, options), res)
  return res.statusCode === 429
}
const routeOf = (routes, method, path) => {
  const found = routes.find((r) => r.method === method && (path === undefined || r.path === path))
  assert.ok(found, `${method} ${path}`)
  return found.handler
}

async function listen(t, app) {
  const server = http.createServer(app).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve) }))
  return `http://127.0.0.1:${server.address().port}`
}
const fetcher = (base, path, init = {}) => async (forwardedFor) => {
  const res = await fetch(base + path, { redirect: 'manual', ...init, headers: { ...init.headers, 'x-forwarded-for': forwardedFor } })
  await res.arrayBuffer()
  return res.status === 429
}

// the fleet's counters, as Mongo keeps them
const counters = () => {
  const rows = new Map()
  return { rows, findOneAndUpdate: async ({ _id }) => { const count = (rows.get(_id) || 0) + 1; rows.set(_id, count); return { count } } }
}
const visitorRegistry = (limiter) => ({
  list: () => [{ id: 'slates.get', title: 'Get', summary: 'Get', scopes: [], principals: ['visitor'], bodyLimit: '1kb', mounts: { http: { method: 'GET', path: '/slates/{shareId}' } }, input: { type: 'object', properties: { shareId: { type: 'string' } }, required: ['shareId'], additionalProperties: false }, output: { type: 'object' }, errors: [] }],
  components: {},
  async run(principal) {
    const rate = await limiter.take(principal)
    if (!rate.allowed) throw problem(429, 'rate_limited', 'Too many requests.')
    return { status: 200, body: { mermaid: 'graph TD' }, meta: { rateLimit: rate } }
  },
})

test('public reads: /api/v1 and a slate\'s .mmd, by the visitor, with a limit for all visitors together', async (t) => {
  const now = () => 1_800_000_000_000
  const serve = async () => {
    const app = express()
    const registry = visitorRegistry(createRateLimiter({ collection: counters(), now }))
    mountHttp(app, registry, { express, authenticate: async () => null })
    mountMermaidFiles(app, registry)
    return listen(t, app)
  }
  await countsTheVisitor('/api/v1', RATE_LIMITS.perAddress, fetcher(await serve(), '/api/v1/slates/abc'))
  await countsTheVisitor('.mmd', RATE_LIMITS.perAddress, fetcher(await serve(), '/slates/abc.mmd'))
  assert.equal(RATE_LIMITS.perAddress, 60)
  const limiter = createRateLimiter({ collection: counters(), now })
  await capsEveryone('public reads', RATE_LIMITS.everyVisitorMost, async (xff) => !(await limiter.take({ kind: 'visitor', address: requestBucket({ headers: { 'x-forwarded-for': xff } }) })).allowed)
  // twenty busy callers use up the first part; someone reading a few slates still can
  const busy = createRateLimiter({ collection: counters(), now })
  const read = (address) => busy.take({ kind: 'visitor', address })
  for (let who = 0; who < 25; who += 1) for (let i = 0; i < 60; i += 1) await read(`192.0.2.${who}`)
  for (let i = 0; i < RATE_LIMITS.fewReads; i += 1) assert.equal((await read(BEN)).allowed, true)
  assert.equal((await read(BEN)).allowed, false)
  let wide = 0
  const net = createRateLimiter({ collection: counters(), now })
  for (let i = 0; i < 300; i += 1) if ((await net.take({ kind: 'visitor', address: `2001:db8:1:${i.toString(16)}::/64` })).allowed) wide += 1
  assert.equal(wide, RATE_LIMITS.perAddress * WIDER)
})

test('agent sign-in (OAuth): each endpoint by the caller, sized for a vendor that calls for all of its customers', async (t) => {
  const ok = () => (_req, res) => res.status(200).json({})
  const app = express()
  mountOAuth(app, {
    express, core: { provider: { clientsStore: {} }, urls: { issuer: 'https://app.example.test', resource: 'https://app.example.test/mcp', directoryResource: 'https://app.example.test/mcp/apps' }, hashSecret: (s) => s, clientDocument: () => null },
    handlers: { authorizationHandler: ok, tokenHandler: ok, clientRegistrationHandler: ok, revocationHandler: ok, metadataHandler: ok },
  })
  const base = await listen(t, app)
  const post = { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'a=b' }
  for (const name of ['authorize', 'token', 'revoke', 'register'])
    await countsTheVisitor(name, OAUTH_LIMITS[name].perAddress, fetcher(base, `/oauth/${name}`, name === 'authorize' ? {} : post))
  const over = await fetch(`${base}/oauth/token`, { ...post, headers: { ...post.headers, 'x-forwarded-for': chain(ANA) } })
  assert.equal(over.status, 429)
  assert.equal(over.headers.get('access-control-allow-origin'), '*')
  assert.ok(Number(over.headers.get('retry-after')) > 0)
  assert.equal((await over.json()).error, 'too_many_requests')
  // a browser's question before it posts is never counted or refused
  assert.equal((await fetch(`${base}/oauth/token`, { method: 'OPTIONS', headers: { 'x-forwarded-for': chain(ANA) } })).status, 200)
  for (const limit of Object.values(OAUTH_LIMITS)) assert.ok(limit.everyone >= 4 * limit.perAddress && Number.isFinite(limit.everyone))
  // the SDK's own limits stay off: they would count by its own reading of the address
  assert.match(read('web/app/server/oauth/routes.mjs'), /const limit = \{ rateLimit: false \}/)
})

test('signing in a command line: by the caller, a minute and a day, and everyone together', async (t) => {
  const start = async () => {
    const now = () => 1_800_000_000_000
    const table = () => { const docs = []; return { docs, insertAsync: async (d) => docs.push(d), findOneAsync: async () => null, removeAsync: async () => 0, updateAsync: async () => 0 } }
    const app = express()
    mountDeviceFlow(app, { express, device: createDeviceFlow({ grants: table(), apiTokens: table(), users: table(), origin: 'https://app.example.test', counter: memoryWindowCounter({ now }), enabled: () => true, now }) })
    return fetcher(await listen(t, app), '/oauth/device_authorization', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'client_id=slatebox-cli' })
  }
  await countsTheVisitor('device sign-in', DEVICE_START_LIMITS.perAddress[0][0], await start())
  await capsEveryone('device sign-in', DEVICE_START_LIMITS.most, await start())
})

test('company sign-in and an LMS launch: by the visitor, sized for a school behind one address', async () => {
  for (const [name, limit] of Object.entries(SSO_LIMITS)) {
    const over = () => { const limited = createRequestLimit(limit); return async (xff) => limited(fakeReq(xff)) }
    await countsTheVisitor(`sso ${name}`, limit.perAddress, over())
    await capsEveryone(`sso ${name}`, limit.everyone, over())
  }
  const service = { anyPlatform: async () => true, login: async () => ({ url: 'https://lms.example.test', cookie: 'c' }) }
  const login = () => asker(ltiRoutes({ service, secure: () => true, limited: createRequestLimit(LTI_LIMIT), log: () => {} })['/lti/login'])
  await countsTheVisitor('lti', LTI_LIMIT.perAddress, login())
  await capsEveryone('lti', LTI_LIMIT.everyone, login())
  // a class of 35 launches twice in a minute
  assert.ok(LTI_LIMIT.perAddress >= 35 * 2 * 2 && SSO_LIMITS.start.perAddress >= 35 * 2)
})

test('certificates, credentials and course pictures: by the visitor, and all of them together', async (t) => {
  const pages = (mount) => { const app = express(); mount(app); return listen(t, app) }
  const certificates = await pages((app) => mountAttestationRoutes(app, { attestations: {}, addressOf: requestBucket, certificates: { publicRecord: async () => null, forPicture: async () => null } }))
  await countsTheVisitor('/badges', 240, fetcher(certificates, '/badges/x.svg'))
  const credentials = await pages((app) => mountCredentialRoutes(app, { credentials: { ready: () => false, hostedPage: async () => ({ found: false }) }, origin: () => 'https://app.example.test', addressOf: requestBucket }))
  await countsTheVisitor('/credentials', 120, fetcher(credentials, '/credentials/x/check.json'))
  const courses = await pages((app) => mountCourseRoutes(app, { og: { picture: async () => null }, addressOf: requestBucket, allowed: createBudget() }))
  await countsTheVisitor('/library', 240 / 5, fetcher(courses, '/library/a-course/og.png'))
  const budget = createBudget({ now: () => 0 })
  await capsEveryone('public pages', BUDGET_EVERYONE, async (xff) => !budget(requestBucket(fakeReq(xff)), 1, 240))
})

test('install pings, install registrations, the course mail page: by the visitor, and all of them together', async () => {
  const gate = () => true
  const ping = () => asker(routeOf(pingRoutes({ gate, service: () => ({ record: async () => {} }) }), 'POST'), { method: 'POST', text: '{}' })
  await countsTheVisitor('install ping', 30, ping())
  await capsEveryone('install ping', 600, ping())
  const registrations = (method, path, options) => {
    const service = () => ({ register: async () => ({}), confirmTokenOk: async () => false, removalTokenOk: async () => false })
    return asker(routeOf(registrationRoutes({ gate, service }), method, path), { method, text: '{}', params: { id: 'x' }, ...options })
  }
  await countsTheVisitor('register an install', 10, registrations('POST', '/api/v1/install-registrations'))
  await capsEveryone('register an install', 360, registrations('POST', '/api/v1/install-registrations'))
  await countsTheVisitor('change an install', 60, registrations('DELETE', '/api/v1/install-registrations/:id'))
  const mail = () => asker(routeOf(courseMailRoutes({ mail: () => ({ page: async () => null }) }), 'GET'), { params: { token: 'x' } })
  await countsTheVisitor('course mail', 30, mail())
  await capsEveryone('course mail', 600, mail())
})

test('feedback from an install, and a page\'s last save: the visitor\'s own address reaches the limit', async () => {
  const seen = []
  const intake = routeOf(intakeRoutes({ gate: () => true, service: () => ({ intake: async (_body, { address }) => { seen.push(address); return { status: 200, body: {} } } }) }), 'POST')
  for (const i of [0, 1]) await intake(fakeReq(`192.0.2.${i}, ${chain(ANA, i)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, text: '{}' }), fakeRes())
  assert.deepEqual(seen, [ANA, ANA])
  const limited = () => { const take = createAddressLimit(LEAVE_SAVE_LIMIT); return async (xff) => !take(requestBucket(fakeReq(xff))).ok }
  await countsTheVisitor('leave save', LEAVE_SAVE_LIMIT.perAddress, limited())
})

test('a room\'s code: the phone\'s own network is the bucket', async (t) => {
  const asked = []
  const refuse = () => { throw Object.assign(new Error('no'), { status: 404, code: 'room_not_found' }) }
  const app = express()
  app.use('/j/api', createRoomsRouter({ on: () => true, store: { join: async ({ bucket }) => { asked.push(bucket); refuse() } }, feeds: {} }))
  const ask = fetcher(await listen(t, app), '/j/api/join', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"code":"ABC"}' })
  for (const xff of [chain(ANA, 0), chain(ANA, 1), `192.0.2.1, ${chain(ANA)}`, chain(BEN)]) await ask(xff)
  assert.equal(new Set(asked.slice(0, 3)).size, 1)
  assert.notEqual(asked[3], asked[0])
  assert.match(asked[0], /^203\.0\.113\./)
})

test('voice: sockets that never say hello are counted by the visitor', async (t) => {
  const { WebSocket } = createRequire(new URL('../web/app/package.json', import.meta.url))('ws')
  const server = http.createServer()
  const origin = 'http://app.example.test'
  const relay = createVoiceRelay({ server, origins: [origin], log: { info() {}, warn() {}, error() {} }, sessionDeps: {}, createSession: () => ({ done: new Promise(() => {}), id: 'x' }) })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const open = []
  t.after(() => { for (const ws of open) ws.terminate(); relay.sessions.clear(); server.closeAllConnections(); server.close() })
  const ask = async (xff) => {
    const ws = new WebSocket(`ws://127.0.0.1:${server.address().port}/voice/ws`, { origin, headers: { 'x-forwarded-for': xff } })
    open.push(ws)
    const status = await new Promise((resolve, reject) => {
      ws.on('open', () => resolve(101)); ws.on('unexpected-response', (_req, res) => resolve(res.statusCode)); ws.on('error', reject)
    })
    return status === 429
  }
  await countsTheVisitor('voice', 4, ask)
})

test('enterprise routes: the Live opt-out page, a cluster\'s snapshots, a paired server\'s signature, a team address check', async () => {
  // (an id that is no page's: one page's own limit is 60)
  const optout = () => asker(routeOf(optOutRoutes({ roster: () => null, now: () => 0 }), 'GET'), { params: { id: 'x' } })
  await countsTheVisitor('opt-out', OPTOUT_LIMITS.perAddress, optout())
  await capsEveryone('opt-out', OPTOUT_LIMITS.everyone, optout())

  const seen = []
  const options = { method: 'POST', text: '{}' }
  const keep = (xff) => fakeReq(xff, options)
  const snapshot = kubernetesRoutes({ running: () => ({ intake: { handle: async ({ ip }) => { seen.push(ip); return { status: 202, body: {} } } } }), origin: () => 'https://app.example.test' }).find((r) => r.method === 'POST').handler
  const hub = { verifier: { verify: async ({ address }) => { seen.push(address); throw new Error('no') } } }
  const signed = connectHubRoutes({ hub: () => hub, on: () => true, settings: () => ({}), origin: () => 'https://app.example.test', authenticateDevice: async () => null, teamFor: async () => null })
  const availability = teamAddressRoutes({ gate: () => true, service: () => ({ availability: async ({ ip }) => { seen.push(ip); return {} } }), authenticateUser: async () => null }).find((r) => /availability/.test(r.path)).handler
  const before = () => seen.length
  for (const [name, handler] of [['snapshot', snapshot], ['availability', availability]]) {
    const start = before()
    for (const xff of [chain(ANA, 0), chain(ANA, 1), `192.0.2.1, ${chain(ANA)}`, chain(BEN)]) await handler(keep(xff), fakeRes())
    assert.deepEqual(seen.slice(start), [ANA, ANA, ANA, BEN], name)
  }
  const start = before()
  for (const route of signed) await Promise.resolve(route.handler(keep(`192.0.2.1, ${chain(ANA, 1)}`), fakeRes())).catch(() => {})
  assert.ok(seen.length > start, 'a signed route asked the verifier')
  assert.deepEqual([...new Set(seen.slice(start))], [ANA], 'signed routes')
})

// ---------- the Meteor modules hand these in (not loadable here) ----------

test('each Meteor module gives its routes the one reader', () => {
  const wired = {
    'web/app/server/cloud-lock-meteor.js': /setClusterTunnel\(/,
    'web/app/server/metering/meteor.js': /bucketDdpLimits\(DDPRateLimiter\)\nMeteor\.onConnection\(connection => \{\n  const address = connectionAddress\(connection\)\n/,
    'web/app/server/attestations/meteor.js': /addressOf: requestBucket,/,
    'web/app/server/credentials/meteor.js': /addressOf: requestBucket \}/,
    'web/app/server/learn/meteor.js': /addressOf: requestBucket \}/,
    'web/app/server/learn/public-catalog-meteor.js': /addressOf: requestBucket, allowed: createBudget\(\)/,
    'web/app/server/installs/pings-meteor.js': /address: requestBucket,/,
    'web/app/server/installs/registrations-meteor.js': /address: requestBucket,/,
    'web/app/server/feedback/meteor.js': /address: requestAddress,/,
    'web/app/server/leave-save-meteor.js': /const take = createAddressLimit\(LEAVE_SAVE_LIMIT\)\nconst allow = \(address\) => take\(address\)\.ok\n[\s\S]*run, allow, address: requestBucket\(req\),/,
    'web/app/server/lti/meteor.js': /limited: createRequestLimit\(LTI_LIMIT\)/,
    'web/app/server/sso/index.js': /const tooManyStarts = createRequestLimit\(SSO_LIMITS\.start\)/,
    'web/app/server/scim/meteor.js': /address: requestAddress\(req\)/,
    'web/app/server/mcp/endpoint.mjs': /address: requestAddress\(req\)/,
    'web/app/server/repo-map/meteor.js': /const addressOf = \(req\) => visitorBucket\(requestAddress\(req\)\)\n[\s\S]*address: visitorBucket\(this\.connection\?\.clientAddress\)/,
    'web/app/server/roster/meteor.js': /const addressOf = \(invocation\) => addressBucket\(/,
    'web/app/server/self-host-setup/guard-meteor.js': /const addressOf = \(attempt\) => addressBucket\(/,
    'enterprise/server/connect-hub/index.mjs': /address: requestBucket,/,
  }
  for (const [file, line] of Object.entries(wired)) assert.match(uncommented(read(file)), line, file)
  assert.equal(addressBucket(ANA), ANA)
  assert.equal(resolveClientAddress({ forwardedFor: chain(ANA) }), ANA, 'the module setting and the environment are read on each call')
})
