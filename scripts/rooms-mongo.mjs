// A MongoDB for the rooms tests and the local rooms server: SLATEBOX_TEST_MONGO_PORT when it is set, else a throwaway
// mongod (SLATEBOX_TEST_MONGOD, or the one in the Meteor dev bundle) on a free port. The driver is the app's, or
// SLATEBOX_TEST_MONGODB_DRIVER, or Meteor's npm-mongo. The same lookup as scripts/team-memberships-mongo.test.mjs.
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

export function findMongod() {
  if (process.env.SLATEBOX_TEST_MONGOD) return process.env.SLATEBOX_TEST_MONGOD
  const tools = join(homedir(), '.meteor/packages/meteor-tool')
  if (!existsSync(tools)) return null
  for (const version of readdirSync(tools).sort().reverse()) {
    const dir = join(tools, version)
    for (const arch of existsSync(dir) ? readdirSync(dir) : []) {
      const bin = join(dir, arch, 'dev_bundle/mongodb/bin/mongod')
      if (existsSync(bin)) return bin
    }
  }
  return null
}

export function findDriver() {
  if (process.env.SLATEBOX_TEST_MONGODB_DRIVER) return process.env.SLATEBOX_TEST_MONGODB_DRIVER
  try {
    return createRequire(new URL('../web/app/package.json', import.meta.url)).resolve('mongodb')
  } catch {}
  const npm = join(homedir(), '.meteor/packages/npm-mongo')
  if (!existsSync(npm)) return null
  for (const version of readdirSync(npm).sort().reverse()) {
    const dir = join(npm, version, 'npm/node_modules/mongodb')
    if (existsSync(dir)) return dir
  }
  return null
}

/**
 * Stop a throwaway mongod and remove its dbpath, without ever failing the caller's teardown. A plain
 * kill('SIGTERM') then rmSync raced mongod's own shutdown writes (journal, diagnostic.data): rmSync threw
 * ENOTEMPTY in an after hook, node:test then skipped the hooks after it (the HTTP server and feeds stayed
 * open) and the file hung until the suite's timeout. So: SIGTERM, wait for the process to exit (SIGKILL
 * after `graceMs`, then wait again, bounded), then remove the directory with a bounded number of tries;
 * if it still cannot be removed, warn and leave it in the temp dir.
 */
export async function stopMongod(child, dir, { graceMs = 10_000, killWaitMs = 5_000, tries = 10, retryMs = 100, rm = rmSync, warn = console.warn } = {}) {
  if (child) {
    const exited = () => child.exitCode !== null || child.signalCode !== null
    const exit = (ms) => exited() ? Promise.resolve(true) : new Promise((resolve) => {
      const timer = setTimeout(() => { child.off('exit', done); resolve(false) }, ms)
      function done() { clearTimeout(timer); resolve(true) }
      child.once('exit', done)
    })
    if (!exited()) child.kill('SIGTERM')
    if (!await exit(graceMs)) {
      child.kill('SIGKILL')
      if (!await exit(killWaitMs)) warn(`[test mongo] mongod ${child.pid} did not exit after SIGKILL`)
    }
  }
  if (!dir) return
  for (let attempt = 1; ; attempt++) {
    try {
      rm(dir, { recursive: true, force: true })
      return
    } catch (error) {
      if (attempt >= tries) {
        warn(`[test mongo] left ${dir} behind after ${tries} tries: ${error.code || error.message}`)
        return
      }
      await new Promise((resolve) => setTimeout(resolve, retryMs * attempt))
    }
  }
}

const freePort = () => new Promise((ok, fail) => {
  const server = createServer()
  server.listen(0, '127.0.0.1', () => {
    const { port } = server.address()
    server.close(() => ok(port))
  })
  server.on('error', fail)
})

/**
 * A "no MongoDB" skip reason, passed through; with SUITE_REQUIRE_MONGO=1 (the build box, where a mongod is
 * always there) it throws instead, so a Mongo proof that cannot run is a failure, never a quiet skip.
 */
export function mongoSkip(reason, env = process.env) {
  if (reason && env.SUITE_REQUIRE_MONGO === '1')
    throw new Error(`SUITE_REQUIRE_MONGO=1, but ${reason}: this MongoDB proof cannot run here`)
  return reason
}

/** Why a MongoDB cannot be had here, or false. */
export function mongoUnavailable() {
  if (!findDriver()) return mongoSkip('no MongoDB driver (set SLATEBOX_TEST_MONGODB_DRIVER)')
  if (!process.env.SLATEBOX_TEST_MONGO_PORT && !findMongod()) return mongoSkip('no MongoDB (set SLATEBOX_TEST_MONGO_PORT or SLATEBOX_TEST_MONGOD)')
  return false
}

/**
 * A fresh database. → { db, close() }. A mongod that does not answer within `selectionMs` (a machine too busy to serve
 * it) is stopped, and the client closed, before the error is thrown: left running, it kept the test file from ever ending.
 */
export async function openDatabase(prefix = 'slatebox_rooms_', { selectionMs = 20000 } = {}) {
  let port = Number(process.env.SLATEBOX_TEST_MONGO_PORT)
  let child = null
  let dir = null
  if (!port) {
    port = await freePort()
    dir = mkdtempSync(join(tmpdir(), 'slatebox-rooms-mongo-'))
    child = spawn(findMongod(), ['--dbpath', dir, '--port', String(port), '--bind_ip', '127.0.0.1', '--quiet'], { stdio: 'ignore' })
  }
  const { MongoClient } = createRequire(import.meta.url)(findDriver())
  const client = new MongoClient(`mongodb://127.0.0.1:${port}`, { serverSelectionTimeoutMS: selectionMs })
  try {
    await client.connect()
  } catch (error) {
    await client.close().catch(() => {})
    await stopMongod(child, dir)
    throw error
  }
  const db = client.db(prefix + randomUUID().replaceAll('-', '').slice(0, 16))
  return {
    db,
    async close() {
      await db.dropDatabase().catch(() => {})
      await client.close().catch(() => {})
      await stopMongod(child, dir)
    },
  }
}

export const roomCollectionsOf = (db) => ({
  rooms: db.collection('rooms'),
  seats: db.collection('roomSeats'),
  responses: db.collection('roomResponses'),
  tallies: db.collection('roomTallies'),
  questions: db.collection('roomQuestions'),
})
