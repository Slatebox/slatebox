import { strict as assert } from 'node:assert'
import test from 'node:test'
import { EventEmitter } from 'node:events'
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { exitOnTerminate, isStopping, ROLLOUT } from '../web/app/server/shutdown.mjs'

// 2026-11-25 (v2.0.0 ship): the image runs `node main.js` as PID 1, which ignores an unhandled SIGTERM.
// The old pod served on for the 30 s grace period after the rollout, then SIGKILL dropped the
// post-deploy browser check's connection mid-spec (app-concept-map: the reopened canvas never drew).

const fakeProcess = () => Object.assign(new EventEmitter(), { exits: [], exit(code) { this.exits.push(code) } })

test('SIGTERM closes the listener and exits 0 once calls in flight have had their drain time', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const proc = fakeProcess()
  let closed = 0
  exitOnTerminate({ proc, server: { close() { closed++ } }, drainMs: 1000, log() {} })
  proc.emit('SIGTERM')
  assert.equal(closed, 1)
  assert.deepEqual(proc.exits, [])
  t.mock.timers.tick(999)
  assert.deepEqual(proc.exits, [])
  t.mock.timers.tick(1)
  assert.deepEqual(proc.exits, [0])
})

test('a second signal changes nothing; SIGINT stops the same way', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const proc = fakeProcess()
  let closed = 0
  exitOnTerminate({ proc, server: { close() { closed++; throw new Error('not running') } }, drainMs: 10, log() {} })
  proc.emit('SIGINT')
  proc.emit('SIGTERM')
  t.mock.timers.tick(10)
  assert.equal(closed, 1)
  assert.deepEqual(proc.exits, [0])
})

test('a real server process exits 0 on SIGTERM (handled, not killed by the signal)', async () => {
  const module = new URL('../web/app/server/shutdown.mjs', import.meta.url).href
  const child = spawn(process.execPath, ['--input-type=module', '-e', `
    import { createServer } from 'node:http'
    import { exitOnTerminate } from ${JSON.stringify(module)}
    const server = createServer((q, s) => s.end('ok')).listen(0, () => console.log('ready'))
    exitOnTerminate({ server, drainMs: 50, log() {} })
  `], { stdio: ['ignore', 'pipe', 'inherit'] })
  await new Promise(resolve => child.stdout.once('data', resolve))
  const started = Date.now()
  child.kill('SIGTERM')
  const [code, signal] = await new Promise(resolve => child.once('exit', (c, s) => resolve([c, s])))
  assert.equal(signal, null)
  assert.equal(code, 0)
  assert.ok(Date.now() - started < 3000)
})

// 2026-12-02 (owner: "You are offline" on every deploy): closing at once sent the browsers' first quick
// tries back to this server's closed port while the proxy still listed it; their next try came seconds later.
test('a rollout: serve on while out of the lists, then close the connections a few at a time, then exit', t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 })
  const proc = fakeProcess()
  const order = []
  const sessions = [1, 2, 3, 4].map(n => () => order.push(`conn${n}@${Date.now()}`))
  let closedAt = null
  exitOnTerminate({ proc, server: { close() { closedAt = Date.now(); order.push('listener') } }, holdMs: 5000, spreadMs: 2000, drainMs: 1000,
    connections: () => sessions, log() {} })
  proc.emit('SIGTERM')
  assert.equal(isStopping(), true, '/readyz answers 503 from the signal on')
  t.mock.timers.tick(4999)
  assert.deepEqual(order, [], 'still serving during the hold: the listener and every connection open')
  t.mock.timers.tick(1)
  assert.equal(closedAt, 5000)
  assert.deepEqual(order, ['listener', 'conn1@5000'], 'the listener first, then the first connection')
  for (let i = 0; i < 3; i++) t.mock.timers.tick(500)
  t.mock.timers.tick(499)
  assert.deepEqual(order, ['listener', 'conn1@5000', 'conn2@5500', 'conn3@6000', 'conn4@6500'], 'spread over 2 s, not all at once')
  t.mock.timers.tick(1000)
  assert.deepEqual(proc.exits, [], 'the last connection has its drain time too')
  t.mock.timers.tick(1)
  assert.deepEqual(proc.exits, [0], 'exit after the spread and the drain: 8 s, inside the 30 s grace period')
})

test('the production timing fits the grace period and the hooks\' 10 s', () => {
  assert.deepEqual({ ...ROLLOUT }, { holdMs: 5000, spreadMs: 2000, drainMs: 1000 })
  assert.ok(ROLLOUT.holdMs + ROLLOUT.spreadMs + ROLLOUT.drainMs <= 10_000)
})

test('a connection that throws as it closes does not stop the others or the exit', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const proc = fakeProcess()
  let closed = 0
  exitOnTerminate({ proc, server: null, holdMs: 0, spreadMs: 0, drainMs: 10, log() {},
    connections: () => [() => { throw new Error('gone') }, () => closed++] })
  proc.emit('SIGTERM')
  assert.equal(closed, 1)
  t.mock.timers.tick(10)
  assert.deepEqual(proc.exits, [0])
})

test('the Meteor server installs the handler on its own HTTP server, with the rollout timing and its open connections', () => {
  const main = readFileSync(fileURLToPath(new URL('../web/app/server/main.js', import.meta.url)), 'utf8')
  assert.match(main, /import \{ exitOnTerminate, ROLLOUT \} from '\.\/shutdown\.mjs'/)
  assert.match(main, /server: WebApp\.httpServer,/)
  assert.match(main, /\.\.\.\(Meteor\.isProduction \? ROLLOUT : \{ holdMs: 0, spreadMs: 0, drainMs: 0 \}\)/)
  assert.match(main, /connections: \(\) => \[\.\.\.\(Meteor\.server\?\.sessions\?\.values\?\.\(\) \?\? \[\]\)\]\.map\(session => \(\) => session\.socket\?\.close\?\.\(\)\)/)
  const startup = readFileSync(fileURLToPath(new URL('../web/app/server/startup.js', import.meta.url)), 'utf8')
  const readyz = startup.slice(startup.indexOf("app.get('/readyz'"), startup.indexOf("app.get('/readyz'") + 600)
  assert.match(readyz, /if \(isStopping\(\)\) \{\n\s+res\.status\(503\)\.json\(\{ ok: false, stopping: true, service: 'slatebox-app' \}\)\n\s+return\n\s+\}/, 'stopping: not ready')
})
