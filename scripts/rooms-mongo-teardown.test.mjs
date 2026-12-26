// The throwaway mongod's teardown (scripts/rooms-mongo.mjs stopMongod). test:rooms once hung: the old close()
// sent SIGTERM and removed the dbpath at once, rmSync threw ENOTEMPTY while mongod was still writing its
// shutdown files, node:test skipped the after hooks behind it (server, feeds) and the file never ended.
// A stand-in "mongod" (a node child that keeps writing into its dbpath for a while after SIGTERM) shows the
// directory is removed only after the process has exited, that a process ignoring SIGTERM is killed, that
// removal is retried a bounded number of times, and that teardown never throws.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { stopMongod } from './rooms-mongo.mjs'

// Writes a file into its dbpath (node -e: argv[1]) every 5 ms; on SIGTERM keeps writing for argv[2] ms, then exits ('ignore' never exits).
const FAKE = `
const { writeFileSync } = require('node:fs'); const { join } = require('node:path')
const [dir, linger] = process.argv.slice(1); let n = 0
const tick = setInterval(() => { try { writeFileSync(join(dir, 'f' + (n++ % 50)), 'x') } catch {} }, 5)
process.on('SIGTERM', () => { if (linger !== 'ignore') setTimeout(() => { clearInterval(tick); process.exit(0) }, Number(linger)) })
process.send && process.send('up')
`

function fakeMongod(linger) {
  const dir = mkdtempSync(join(tmpdir(), 'slatebox-rooms-teardown-'))
  const child = spawn(process.execPath, ['-e', FAKE, dir, String(linger)], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'] })
  const up = new Promise((resolve) => child.once('message', resolve))
  return { dir, child, up }
}

test('the dbpath is removed only after mongod has exited, even while it writes during shutdown', async (t) => {
  const { dir, child, up } = fakeMongod(300)
  t.after(() => { child.kill('SIGKILL'); rmSync(dir, { recursive: true, force: true }) })
  await up
  const seen = []
  await stopMongod(child, dir, { rm: (path, options) => { seen.push({ exited: child.exitCode !== null || child.signalCode !== null }); rmSync(path, options) } })
  assert.deepEqual(seen, [{ exited: true }])
  assert.equal(existsSync(dir), false)
})

test('a mongod that ignores SIGTERM is killed after the grace period, then its dbpath removed', async (t) => {
  const { dir, child, up } = fakeMongod('ignore')
  t.after(() => { child.kill('SIGKILL'); rmSync(dir, { recursive: true, force: true }) })
  await up
  const started = Date.now()
  await stopMongod(child, dir, { graceMs: 300 })
  assert.equal(child.signalCode, 'SIGKILL')
  assert.ok(Date.now() - started < 5_000)
  assert.equal(existsSync(dir), false)
})

test('ENOTEMPTY is retried: two refusals, then removed, with no warning', async () => {
  let calls = 0
  const warnings = []
  await stopMongod(null, '/nowhere', {
    retryMs: 1, warn: (m) => warnings.push(m),
    rm: () => { calls += 1; if (calls < 3) throw Object.assign(new Error('directory not empty'), { code: 'ENOTEMPTY' }) },
  })
  assert.equal(calls, 3)
  assert.deepEqual(warnings, [])
})

test('a dbpath that never goes away is tried a bounded number of times, warned about, and never throws', async () => {
  let calls = 0
  const warnings = []
  await stopMongod(null, '/nowhere', {
    tries: 4, retryMs: 1, warn: (m) => warnings.push(m),
    rm: () => { calls += 1; throw Object.assign(new Error('directory not empty'), { code: 'ENOTEMPTY' }) },
  })
  assert.equal(calls, 4)
  assert.equal(warnings.length, 1)
  assert.match(warnings[0], /left \/nowhere behind after 4 tries: ENOTEMPTY/)
})

test('a test whose teardown cannot remove the dbpath still runs its later after hooks and ends (no hang)', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'slatebox-rooms-teardown-file-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'hang.test.mjs')
  writeFileSync(file, `
import { test } from 'node:test'
import { createServer } from 'node:net'
import { stopMongod } from ${JSON.stringify(new URL('./rooms-mongo.mjs', import.meta.url).href)}
test('teardown order as in rooms-http.integration: the database first, then the server', async (t) => {
  t.after(() => stopMongod(null, '/nowhere', { tries: 2, retryMs: 1, warn: () => {}, rm: () => { throw Object.assign(new Error('x'), { code: 'ENOTEMPTY' }) } }))
  const server = createServer().listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
})
`)
  // A plain run, not a child of this runner: under NODE_TEST_CONTEXT the child exits when its tests end, open handles or not.
  const env = { ...process.env }
  delete env.NODE_TEST_CONTEXT
  const child = spawn(process.execPath, ['--test', file], { stdio: ['ignore', 'pipe', 'pipe'], env })
  let out = ''
  child.stdout.on('data', (d) => { out += d })
  child.stderr.on('data', (d) => { out += d })
  const timer = setTimeout(() => child.kill('SIGKILL'), 20_000)
  const [code, signal] = await new Promise((resolve) => child.once('exit', (c, s) => resolve([c, s])))
  clearTimeout(timer)
  assert.equal(signal, null, `the file hung and was killed:\n${out}`)
  assert.equal(code, 0, out)
})

// A mongod that takes the connection and never answers (a machine too busy to serve it): openDatabase gives up after
// its server selection, and then the process must END with that error. It once threw and left the mongod running, so
// the test file never ended and held its slot for the whole run. Here a stand-in "mongod" listens on the port it is
// given and says nothing; a child process opens the database with it and is given 45 s to exit by itself.
const SILENT = `
const { createServer } = require('node:net'); const { writeFileSync } = require('node:fs')
const args = process.argv.slice(2); const port = Number(args[args.indexOf('--port') + 1])
writeFileSync(process.env.FAKE_MONGOD_PID, String(process.pid))
createServer(() => {}).listen(port, '127.0.0.1')
`
const OPENS = (url) => `
import { openDatabase } from ${JSON.stringify(url)}
try { await openDatabase('slatebox_gives_up_', { selectionMs: 1500 }); console.log('opened') } catch (error) { console.log('refused: ' + error.name) }
`

test('a mongod that never answers: openDatabase throws, stops that mongod, and the process ends by itself', { timeout: 60_000 }, async (t) => {
  const { mongoUnavailable } = await import('./rooms-mongo.mjs')
  const why = mongoUnavailable()
  if (why) return t.skip(why)
  const dir = mkdtempSync(join(tmpdir(), 'slatebox-gives-up-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const fake = join(dir, 'mongod')
  writeFileSync(fake, `#!${process.execPath}\n${SILENT}`, { mode: 0o755 })
  const env = { ...process.env, SLATEBOX_TEST_MONGOD: fake, FAKE_MONGOD_PID: join(dir, 'pid') }
  delete env.SLATEBOX_TEST_MONGO_PORT
  delete env.NODE_TEST_CONTEXT
  const child = spawn(process.execPath, ['--input-type=module', '-e', OPENS(new URL('./rooms-mongo.mjs', import.meta.url).href)], { env, stdio: ['ignore', 'pipe', 'inherit'] })
  let said = ''
  child.stdout.setEncoding('utf8').on('data', (text) => { said += text })
  const alive = (pid) => { try { process.kill(pid, 0); return true } catch { return false } }
  t.after(() => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
    const pid = existsSync(env.FAKE_MONGOD_PID) ? Number(readFileSync(env.FAKE_MONGOD_PID, 'utf8')) : 0
    if (pid && alive(pid)) process.kill(pid, 'SIGKILL')
  })
  const ended = await new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), 45_000)
    child.once('exit', () => { clearTimeout(timer); resolve(true) })
  })
  assert.ok(ended, `the process was still running 45 s later (said: ${said.trim() || 'nothing'})`)
  assert.match(said, /^refused: MongoServerSelectionError/m)
  const pid = Number(readFileSync(env.FAKE_MONGOD_PID, 'utf8'))
  assert.equal(alive(pid), false, 'the mongod it started was stopped')
})
