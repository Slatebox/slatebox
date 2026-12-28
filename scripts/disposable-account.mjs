// A disposable person for a live check, made and deleted over DDP from Node: no browser and no key on the machine.
//
//   const person = disposableAccount(origin, 'mcp')
//   try { const token = await person.start(['slates:read']); … } finally { await person.remove() }
//
// The address is on qa.slatebox.invalid (the reserved .invalid domain, so no mail can reach anyone). The password and the
// API token stay in this process: they are never printed, written or put in an error. Only the TEST site or an app on
// this machine is ever signed up to; any other origin throws before a connection opens.
//
// remove() signs in again on a connection of its own, so an account is deleted even when the first connection was lost, or
// the sign-up's answer never came. It deletes through spec-cleanup.mjs removeAccount (users.delete, and the slates with
// the account), and throws unless the server said the account is gone.
//
// A killed run deletes its person too. The suite's time limit ends `node --test`, which kills this process before any
// signal handler is done (seen on TEST, 2026-12-21), so a small process of its own group (guard) holds the way in, given
// over a pipe and never in its arguments or environment. When the pipe closes and nobody said the person is gone, it
// deletes them.
import { spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { removeAccount } from './spec-cleanup.mjs'

const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]'])

/** Whether a disposable person may be made on this origin: the TEST site or an app on this machine, never PROD. */
export function disposableAllowed(origin) {
  let url
  try { url = new URL(origin) } catch { return false }
  if (url.username || url.password) return false
  return url.origin === 'https://test.slatebox.com' || (url.protocol === 'http:' && LOCAL.has(url.hostname))
}

const digest = (password) => ({ digest: createHash('sha256').update(password).digest('hex'), algorithm: 'sha-256' })

/** One DDP connection: call(method, ...args) as Meteor.callAsync answers, and close(). */
export async function ddp(origin, { ms = 20000 } = {}) {
  const socket = new WebSocket(`${origin.replace(/^http/, 'ws')}/websocket`)
  const waiting = new Map()
  let id = 0
  let ended = null
  const end = (why) => {
    ended ??= new Error(why)
    for (const { reject } of waiting.values()) reject(ended)
    waiting.clear()
  }
  const send = (message) => socket.send(JSON.stringify(message))
  const answer = (key, what) => new Promise((resolve, reject) => {
    if (ended) { reject(ended); return }
    const timer = setTimeout(() => { waiting.delete(key); reject(new Error(`${what}: no answer in ${ms} ms`)) }, ms)
    const settle = (fn) => (value) => { clearTimeout(timer); waiting.delete(key); fn(value) }
    waiting.set(key, { resolve: settle(resolve), reject: settle(reject) })
  })
  socket.addEventListener('open', () => send({ msg: 'connect', version: '1', support: ['1'] }))
  socket.addEventListener('close', () => end('the DDP connection closed'))
  socket.addEventListener('error', () => end(`no DDP connection to ${origin}`))
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data)
    if (message.msg === 'ping') send({ msg: 'pong', id: message.id })
    else if (message.msg === 'connected') waiting.get('connect')?.resolve()
    else if (message.msg === 'failed') end('the server refused the DDP version')
    else if (message.msg === 'result') {
      const { error } = message
      if (error) waiting.get(message.id)?.reject(Object.assign(new Error(error.reason || error.message || String(error.error)), { error: error.error, reason: error.reason }))
      else waiting.get(message.id)?.resolve(message.result)
    }
  })
  // a server that accepts and never answers must not keep the process open
  try { await answer('connect', 'connect') } catch (error) { socket.close(); throw error }
  return {
    call(method, ...params) {
      const key = String((id += 1))
      const result = answer(key, method)
      if (!ended) send({ msg: 'method', method, params, id: key })
      return result
    },
    close: () => socket.close(),
  }
}

/** Sign in on a new connection and delete the account; throws unless the server said it is gone. */
async function erase({ origin, email, password }, connect) {
  const connection = await connect(origin)
  try {
    try { await connection.call('login', { user: { email }, password: digest(password) }) } catch (error) {
      throw new Error(`could not sign in to delete ${email}, which may be left behind: ${error.message}`, { cause: error })
    }
    const done = await removeAccount((method, ...args) => connection.call(method, ...args))
    if (done.deleted !== true) throw new Error(`a disposable account was left behind (${email}): ${JSON.stringify(done)}`)
    return done
  } finally { connection.close() }
}

/** Start the guard of one person; its gone() ends it with nothing to do. */
function guard(person) {
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), 'guard'], { detached: true, stdio: ['pipe', 'ignore', 'ignore'], env: { PATH: process.env.PATH } })
  child.on('error', () => {})
  child.stdin.on('error', () => {})
  child.stdin.write(`${JSON.stringify(person)}\n`)
  child.unref()
  child.stdin.unref()
  return { gone: () => child.stdin.end('gone\n') }
}

/** The guard's own process: read to the end of the pipe, then delete the person unless told they are gone. */
async function guardMain() {
  let text = ''
  for await (const chunk of process.stdin) text += chunk
  const [line, said] = text.split('\n')
  if (!line || said === 'gone') return
  const person = JSON.parse(line)
  if (!disposableAllowed(person.origin)) return
  for (let left = 3; left > 0; left--) {
    try { await erase(person, (origin) => ddp(origin, { ms: person.ms })); return } catch { await new Promise((resolve) => { setTimeout(resolve, 2000) }) }
  }
}

/** A person not made yet: start(scopes) signs them up and returns an API token, remove() deletes them. */
export function disposableAccount(origin, name, { connect = ddp, watch = guard } = {}) {
  if (!disposableAllowed(origin)) throw new Error(`no disposable account is made on ${origin}: only on the TEST site or a local app`)
  const email = `${name}-${randomBytes(8).toString('hex')}@qa.slatebox.invalid`
  const password = randomBytes(24).toString('hex')
  let watching = null // set before the sign-up is sent: from there the account may exist, whatever the answer
  let connection = null
  const mint = async (scopes) => (await connection.call('apiTokens.create', { name: `${name} probe`, scopes }, { teamId: null })).token
  return {
    email,
    async start(scopes) {
      connection = await connect(origin)
      watching = watch({ origin, email, password })
      await connection.call('createUser', { email, password: digest(password), profile: { firstName: 'Probe', lastName: 'Agent' } })
      return mint(scopes)
    },
    /** One more token for the same person. */
    token: mint,
    /** A Meteor method called as the person themselves, signed in: what the app's own buttons call. */
    call: (method, ...params) => connection.call(method, ...params),
    async remove() {
      connection?.close()
      if (!watching) return null
      const done = await erase({ origin, email, password }, connect)
      watching.gone()
      watching = null
      return done
    },
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2] === 'guard') {
  try { await guardMain() } finally { process.exit() } // a connection still closing never keeps it running
}
