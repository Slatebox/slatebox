// Which upgrade requests go on to the live-update sockets (web/app/server/live-update-door.mjs).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { connect } from 'node:net'
import { test } from 'node:test'
import { answerUpgrades, notForASocket } from '../web/app/server/live-update-door.mjs'

const SOCKETS = ['/websocket', '/websocket/', '/websocket?a=1', '/sockjs/websocket', '/sockjs/123/ab_c0/websocket', '/sockjs/123/abc/websocket/']
const BELOW = ['/sockjs', '/sockjs/', '/sockjs/a', '/sockjs/a?/websocket', '/sockjs/1/abc/a', '/sockjs/a.b/c/websocket', '/sockjs/1/2/3/websocket', '/x/../websocket']
const OTHERS = ['/', '/voice', '/sockjsx', '/websockets', '/canvas/websocket', '//', '*']

test('the live-update sockets are passed on, other addresses below theirs are answered, and the rest is left alone', () => {
  for (const [prefix, answered] of [['', notForASocket()], ['/a.b', notForASocket('/a.b')]]) {
    for (const url of SOCKETS) {
      assert.equal(answered({ url: prefix + url, method: 'GET' }), false, url)
      assert.equal(answered({ url: prefix + url, method: 'POST' }), true, `POST ${url}`)
    }
    for (const url of BELOW) assert.equal(answered({ url: prefix + url, method: 'GET' }), true, url)
  }
  for (const url of OTHERS) assert.equal(notForASocket()({ url, method: 'GET' }), false, url)
  assert.equal(notForASocket('/a.b')({ url: '/axb/sockjs/a' }), false)
})

test('an answer is a 400 and ends its connection; the listeners there and those added later hear the rest', async (t) => {
  const heard = []
  const server = createServer()
  server.on('upgrade', (request, socket) => { heard.push(request.url); socket.end('HTTP/1.1 101 Fine\r\n\r\n') })
  answerUpgrades(server)
  server.on('upgrade', (request) => heard.push(`later ${request.url}`))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const ask = (path) => new Promise((resolve, reject) => {
    let answer = ''
    const socket = connect(server.address().port, '127.0.0.1', () => socket.write(`GET ${path} HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n`))
    socket.on('data', (data) => { answer += data }).on('error', reject).on('close', () => resolve(answer))
  })
  assert.match(await ask('/sockjs/a'), /^HTTP\/1\.1 400 Bad Request\r\n/)
  assert.match(await ask('/websocket'), /^HTTP\/1\.1 101 Fine/)
  assert.match(await ask('/voice'), /^HTTP\/1\.1 101 Fine/)
  assert.deepEqual(heard, ['later /sockjs/a', '/websocket', 'later /websocket', '/voice', 'later /voice'])
})

test('the server sets it as it starts', () => {
  const read = (path) => readFileSync(new URL(`../web/app/server/${path}`, import.meta.url), 'utf8')
  assert.match(read('main.js'), /^import '\.\/live-update-door-meteor'$/m)
  assert.match(read('live-update-door-meteor.js'), /^answerUpgrades\(WebApp\.httpServer, \{ pathPrefix: /m)
})
