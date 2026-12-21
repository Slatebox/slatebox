// The disposable person a live check makes (disposable-account.mjs): never on PROD, deleted whatever happened, and never a
// secret in what it throws. No network: a stand-in server answers the calls, or one on this machine that never answers.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { ddp, disposableAccount, disposableAllowed } from './disposable-account.mjs'

const TEST = 'https://test.slatebox.com'

/** A stand-in server: who exists, each call made, and answers a test overrides by method. */
function server(answers = {}) {
  const calls = []
  const guards = []
  let exists = false
  const watch = () => {
    assert.equal(exists, false, 'the guard starts before the sign-up')
    const one = { gone: false }
    guards.push(one)
    return { gone() { one.gone = true } }
  }
  const connect = async () => ({
    close() {},
    async call(method, ...params) {
      calls.push({ method, params })
      if (method === 'createUser') exists = true
      if (answers[method]) return answers[method](...params)
      if (method === 'login' && !exists) throw new Error('User not found')
      if (method === 'users.delete') { exists = false; return true }
      if (method === 'apiTokens.create') return { token: 'secret-token' }
      return {}
    },
  })
  return { connect, watch, guards, calls, exists: () => exists }
}

test('only the TEST site and an app on this machine, never PROD or a look-alike', () => {
  for (const origin of [TEST, 'http://localhost:3000', 'http://127.0.0.1:7070', 'http://[::1]:3000']) assert.equal(disposableAllowed(origin), true, origin)
  for (const origin of ['https://app.slatebox.com', 'https://slatebox.com', 'http://test.slatebox.com', 'https://test.slatebox.com.evil.test', 'https://test.slatebox.com@evil.test', 'https://x@test.slatebox.com', 'https://test.slatebox.com:8443', 'http://localhost.evil.test', '', 'nonsense'])
    assert.equal(disposableAllowed(origin), false, origin)
  assert.throws(() => disposableAccount('https://app.slatebox.com', 'mcp'), /no disposable account is made on https:\/\/app\.slatebox\.com/)
})

test('signs up a .invalid address, answers the token, and deletes the person once', async () => {
  const world = server()
  const person = disposableAccount(TEST, 'mcp', world)
  assert.match(person.email, /^mcp-[0-9a-f]{16}@qa\.slatebox\.invalid$/)
  assert.equal(await person.start(['slates:read']), 'secret-token')
  assert.equal((await person.remove()).deleted, true)
  assert.equal(world.exists(), false)
  assert.deepEqual(world.guards, [{ gone: true }])
  assert.equal(await person.remove(), null)
  assert.equal(world.calls.filter((call) => call.method === 'users.delete').length, 1)
  // the password travels as its digest only
  for (const { params } of world.calls.filter((call) => ['createUser', 'login'].includes(call.method))) assert.deepEqual(Object.keys(params[0].password), ['digest', 'algorithm'])
})

test('a sign-up whose answer was lost, or a token refused, still deletes the person', async () => {
  for (const method of ['createUser', 'apiTokens.create']) {
    const world = server({ [method]: () => { throw new Error('the DDP connection closed') } })
    const person = disposableAccount(TEST, 'mcp', world)
    await assert.rejects(person.start(['slates:read']), /connection closed/)
    assert.equal((await person.remove()).deleted, true, method)
    assert.equal(world.exists(), false, method)
  }
})

test('nobody was made: nothing to delete; a person left behind is an error that names them and no secret', async () => {
  assert.equal(await disposableAccount(TEST, 'mcp', server()).remove(), null)
  for (const answers of [{ 'users.delete': () => false }, { login: () => { throw new Error('nope') } }]) {
    const world = server(answers)
    const person = disposableAccount(TEST, 'mcp', world)
    await person.start(['slates:read'])
    await assert.rejects(person.remove(), (error) => {
      assert.ok(error.message.includes(person.email) && /left behind/.test(error.message), error.message)
      assert.doesNotMatch(error.message, /secret-token|digest/)
      return true
    })
    assert.deepEqual(world.guards, [{ gone: false }], 'the guard still tries')
  }
})

/** A server on this machine that accepts a WebSocket and never says anything, not even to a close. asked: who asked to close. */
async function silentServer(t) {
  const sockets = []
  const asked = []
  const http = createServer()
  http.on('upgrade', (request, socket) => {
    sockets.push(socket)
    socket.on('error', () => {})
    asked.push(new Promise((resolve) => { socket.on('data', (frame) => { if (frame[0] === 0x88) resolve('close') }) })) // 0x88: a close frame
    const accept = createHash('sha1').update(request.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`)
  })
  await new Promise((resolve) => { http.listen(0, '127.0.0.1', resolve) })
  t.after(() => { for (const socket of sockets) socket.destroy(); http.close() })
  return { port: http.address().port, sockets, asked }
}

/** The guard's own process, told of one person: how it ended, or 'still running' after ms. */
async function runGuard(t, person, ms) {
  const child = spawn(process.execPath, [fileURLToPath(new URL('./disposable-account.mjs', import.meta.url)), 'guard'], { stdio: ['pipe', 'ignore', 'ignore'], env: { PATH: process.env.PATH } })
  t.after(() => child.kill('SIGKILL'))
  child.stdin.end(`${JSON.stringify(person)}\n`)
  let timer
  const late = new Promise((resolve) => { timer = setTimeout(resolve, ms, 'still running') })
  const code = await Promise.race([new Promise((resolve) => { child.once('exit', resolve) }), late])
  clearTimeout(timer)
  return code
}

test('a server that accepts and never answers: the connection is closed, and the guard tries three times and ends', async (t) => {
  const silent = await silentServer(t)
  const origin = `http://127.0.0.1:${silent.port}`
  await assert.rejects(ddp(origin, { ms: 100 }), /connect: no answer in 100 ms/)
  let timer
  const late = new Promise((resolve) => { timer = setTimeout(resolve, 5000, 'left open') })
  assert.equal(await Promise.race([silent.asked[0], late]), 'close')
  clearTimeout(timer)
  assert.equal(await runGuard(t, { origin, email: 'mcp-0@qa.slatebox.invalid', password: 'none', ms: 100 }, 20000), 0)
  assert.equal(silent.sockets.length, 4)
})

test('the guard connects only where a disposable person may be made', async (t) => {
  const silent = await silentServer(t)
  assert.equal(await runGuard(t, { origin: `http://x@127.0.0.1:${silent.port}`, email: 'mcp-0@qa.slatebox.invalid', password: 'none', ms: 100 }, 20000), 0)
  assert.equal(silent.sockets.length, 0)
})
