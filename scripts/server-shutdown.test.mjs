import { strict as assert } from 'node:assert'
import test from 'node:test'
import { EventEmitter } from 'node:events'
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { exitOnTerminate, isStopping, ROLLOUT } from '../web/app/server/shutdown.mjs'
import { READINESS, createHeartbeat, createMongoWatch, mongoState, readinessAnswer } from '../web/app/server/readiness.mjs'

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
  // /readyz (and /healthz, the same answer) is mounted by readiness.mjs mountReadiness with this answer
  assert.ok(startup.includes('mountReadiness(app,'), 'mounted from startup')
  const readyz = startup.slice(startup.indexOf('mountReadiness(app,'), startup.indexOf('mountReadiness(app,') + 600)
  // readiness is the decision table below (readiness.mjs): stopping is not ready, the database never decides it
  assert.match(readyz, /readinessAnswer\(\{ stopping: isStopping\(\), now: Date\.now\(\), lastTickAt: heartbeat\.lastAt\(\), mongo: mongoWatch\.state\(\) \}\)/, 'stopping: not ready')
  const readiness = readFileSync(fileURLToPath(new URL('../web/app/server/readiness.mjs', import.meta.url)), 'utf8')
  assert.match(readiness.slice(readiness.indexOf('export function mountReadiness')), /res\.status\(status\)\.json\(body\)/)
  assert.doesNotMatch(readyz, /findOne/, 'no database read on the probe: a Mongo stall must not drain every pod at once')
  assert.match(startup, /ping: \(\) => Slates\.rawCollection\(\)\.findOne\(\{\}, \{ projection: \{ _id: 1 \} \}\)/, 'the database is watched on its own')
})

// Readiness decoupled from Mongo (posture 2026-12-11, speed P1-5): the decision table.
test('readiness decision table: stopping 503; Mongo slow or down 200 with its state; a starved event loop 503', () => {
  const now = 1_000_000
  const fresh = now - 500
  // stopping wins over everything
  assert.deepEqual(readinessAnswer({ stopping: true, now, lastTickAt: fresh, mongo: { lastOkAt: now, failingSince: null } }),
    { status: 503, body: { ok: false, stopping: true, service: 'slatebox-app' } })
  // healthy
  assert.deepEqual(readinessAnswer({ now, lastTickAt: fresh, mongo: { lastOkAt: now - 1000, failingSince: null } }),
    { status: 200, body: { ok: true, service: 'slatebox-app', mongo: 'up' } })
  // Mongo failing for 5 s (a hiccup): still ready
  assert.deepEqual(readinessAnswer({ now, lastTickAt: fresh, mongo: { lastOkAt: now - 6000, failingSince: now - 5000 } }),
    { status: 200, body: { ok: true, service: 'slatebox-app', mongo: 'slow' } })
  // Mongo down for 60 s: still ready (alerting, not readiness), the body says so
  assert.deepEqual(readinessAnswer({ now, lastTickAt: fresh, mongo: { lastOkAt: now - 61_000, failingSince: now - 60_000 } }),
    { status: 200, body: { ok: true, service: 'slatebox-app', mongo: 'down' } })
  // not pinged yet
  assert.equal(readinessAnswer({ now, lastTickAt: fresh, mongo: null }).body.mongo, 'unknown')
  // the heartbeat 9 s old: ready; 11 s old: the loop was starved, not ready
  assert.equal(readinessAnswer({ now, lastTickAt: now - READINESS.loopStallMs + 1000 }).status, 200)
  assert.deepEqual(readinessAnswer({ now, lastTickAt: now - READINESS.loopStallMs - 1000 }),
    { status: 503, body: { ok: false, stalled: true, service: 'slatebox-app' } })
  assert.equal(mongoState({ lastOkAt: null, failingSince: now - READINESS.mongoAlertMs }, now), 'down', 'down from alertMs on')
})

test('the heartbeat beats on its timer', () => {
  let clock = 0
  let tick = null
  const beat = createHeartbeat({ now: () => clock, setTimer: (fn) => { tick = fn; return 1 }, clearTimer: () => { tick = null } })
  beat.start()
  clock = 5000
  tick()
  assert.equal(beat.lastAt(), 5000)
  beat.stop()
  assert.equal(tick, null)
})

test('the Mongo watch: a hiccup is quiet, an outage past 20 s is alerted once, and its end is raised to the admins once', async () => {
  let clock = 0
  let up = true
  const lines = []
  const alerts = []
  const watch = createMongoWatch({ ping: async () => { if (!up) throw new Error('connection reset') }, now: () => clock,
    log: (line) => lines.push(line), alert: async (input) => alerts.push(input), wait: () => new Promise(() => {}) })
  assert.equal(await watch.check(), 'up')
  up = false
  clock = 5000
  assert.equal(await watch.check(), 'slow')
  clock = 15_000
  assert.equal(await watch.check(), 'slow')
  assert.deepEqual(lines, [], 'a short stall says nothing')
  up = true
  clock = 16_000
  assert.equal(await watch.check(), 'up')
  assert.deepEqual(alerts, [], 'a hiccup that ended raises nothing')
  up = false
  clock = 20_000
  await watch.check()
  clock = 41_000
  assert.equal(await watch.check(), 'down')
  clock = 46_000
  await watch.check()
  assert.equal(lines.length, 1, 'one alert line per outage')
  assert.match(lines[0], /^\[alert\] mongo unreachable for 21 s: connection reset$/)
  up = true
  clock = 50_000
  assert.equal(await watch.check(), 'up')
  assert.match(lines[1], /^\[alert\] mongo reachable again after 30 s$/)
  assert.equal(alerts.length, 1)
  assert.equal(alerts[0].key, 'mongo-unreachable', 'keyed: every pod reporting the same outage is one notification')
  assert.match(alerts[0].text, /^The database was unreachable for 30 seconds\./)
  assert.doesNotMatch(alerts[0].text, /\bAI\b/)
  assert.deepEqual(watch.state(), { lastOkAt: 50_000, failingSince: null })
})

test('the Mongo watch: a ping slower than its timeout counts as a failure', async () => {
  let clock = 0
  const watch = createMongoWatch({ ping: () => new Promise(() => {}), now: () => clock, wait: () => Promise.reject(new Error('timeout')) })
  assert.equal(await watch.check(), 'slow')
  clock = READINESS.mongoAlertMs
  assert.equal(await watch.check(), 'down')
})

// review 2026-12-11: /readyz no longer fails on the database, so the self-hosted checks that promised "the app with its
// database" (slatebox health: the installer's gate and the image's HEALTHCHECK; the Compose kit's healthcheck) read its
// mongo state themselves: 'up' or 'slow' passes, 'down' or 'unknown' fails.
test('self-hosted health still wants the database: /readyz ok with mongo down or unknown is not healthy', () => {
  const health = readFileSync(new URL('../self-host/rootfs/opt/slatebox/lib/health.mjs', import.meta.url), 'utf8')
  assert.match(health, /if \('mongo' in body && body\.mongo !== 'up' && body\.mongo !== 'slow'\) throw new Plain/)
  const compose = readFileSync(new URL('../self-host/compose.yaml', import.meta.url), 'utf8')
  const probe = compose.match(/fetch\('http:\/\/127\.0\.0\.1:3000\/readyz'\)\.then\(async r=>process\.exit\((.+?) \? 0 : 1\)\)/)
  assert.ok(probe, 'the Compose app healthcheck reads /readyz')
  const passes = new Function('r', 'body', `return (async () => ${probe[1].replace('await r.json()', 'body')})()`) // eslint-disable-line no-new-func
  const r = { ok: true }
  return Promise.all([
    passes(r, { ok: true, service: 'slatebox-app', mongo: 'up' }).then((v) => assert.equal(v, true)),
    passes(r, { ok: true, service: 'slatebox-app', mongo: 'slow' }).then((v) => assert.equal(v, true)),
    passes(r, { ok: true, service: 'slatebox-app', mongo: 'down' }).then((v) => assert.equal(v, false)),
    passes(r, { ok: true, service: 'slatebox-app', mongo: 'unknown' }).then((v) => assert.equal(v, false)),
    passes(r, { ok: false, stopping: true }).then((v) => assert.equal(v, false)),
  ])
})
