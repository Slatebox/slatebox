// An idle connection outlasts the proxy in front (server/keep-alive.mjs): a server that hangs up first
// answers the proxy's next request with a 502 now and then, and a page asking for its code stayed blank.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import { test } from 'node:test'
import { KEEP_ALIVE_MS, outlastTheProxy } from '../web/app/server/keep-alive.mjs'

// What Meteor's webapp does to every request (webapp_server.js, _timeoutAdjustmentRequestCallback).
function likeMeteor(short) {
  const server = http.createServer((req, res) => { req.resume(); req.on('end', () => res.end('ok')) })
  server.setTimeout(short)
  server.prependListener('request', (req, res) => {
    req.setTimeout(120_000)
    const before = res.listeners('finish')
    res.removeAllListeners('finish')
    res.on('finish', () => res.setTimeout(short))
    before.forEach(listener => res.on('finish', listener))
  })
  return server
}

const POST = 'POST /__meteor__/dynamic-import/fetch HTTP/1.1\r\nHost: a\r\nContent-Length: 2\r\n\r\n{}'

// One connection, as a proxy keeps it: a POST, an idle wait, a POST. How many were answered?
async function twoPosts(server, idleMs) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const socket = net.connect(server.address().port, '127.0.0.1')
  let heard = ''
  socket.on('data', part => { heard += part })
  socket.on('error', () => {})
  await once(socket, 'connect')
  socket.write(POST)
  await new Promise(done => setTimeout(done, idleMs))
  if (!socket.destroyed) socket.write(POST)
  await new Promise(done => setTimeout(done, 200))
  socket.destroy()
  server.closeAllConnections()
  server.close()
  return heard.split('HTTP/1.1 200').length - 1
}

test('a request after an idle spell is answered on the same connection; without the setting it is not', async () => {
  const before = likeMeteor(200)
  before.keepAliveTimeout = 200
  const after = likeMeteor(200)
  outlastTheProxy(after)
  // Node waits up to a second past keepAliveTimeout before it hangs up
  const [without, with_] = await Promise.all([twoPosts(before, 2_000), twoPosts(after, 2_000)])
  assert.equal(without, 1)
  assert.equal(with_, 2)
})

test('longer than the proxies in common use keep an idle connection, headers included', () => {
  assert.ok(KEEP_ALIVE_MS > 120_000)
  const server = http.createServer()
  outlastTheProxy(server)
  assert.equal(server.keepAliveTimeout, KEEP_ALIVE_MS)
  assert.ok(server.headersTimeout > KEEP_ALIVE_MS)
  outlastTheProxy(null)
})

test('the app sets it on its own server at start', () => {
  const main = readFileSync(new URL('../web/app/server/main.js', import.meta.url), 'utf8')
  assert.match(main, /^outlastTheProxy\(WebApp\.httpServer\)$/m)
})
