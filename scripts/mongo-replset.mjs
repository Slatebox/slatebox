// A one-member MongoDB replica set for tests that need transactions (withTransaction refuses a
// standalone mongod). Uses `envPort` when that variable names a running replica set; otherwise it
// starts a throwaway mongod (SLATEBOX_TEST_MONGOD, or the one in the Meteor dev bundle) with
// --replSet on a free port, initiates it, and stops it on close(). The lookup of mongod and the
// driver is scripts/rooms-mongo.mjs's (the same as audit-store and team-memberships-mongo).
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdtempSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { findDriver, findMongod, mongoSkip, stopMongod } from './rooms-mongo.mjs'

const freePort = () => new Promise((ok, fail) => {
  const server = createServer()
  server.listen(0, '127.0.0.1', () => {
    const { port } = server.address()
    server.close(() => ok(port))
  })
  server.on('error', fail)
})

/** Why no replica set can be had here, or false (a failure instead with SUITE_REQUIRE_MONGO=1). */
export function replicaSetUnavailable(envPort) {
  if (!findDriver()) return mongoSkip('no MongoDB driver (set SLATEBOX_TEST_MONGODB_DRIVER)')
  if (!process.env[envPort] && !findMongod()) return mongoSkip(`no MongoDB (set ${envPort} or SLATEBOX_TEST_MONGOD)`)
  return false
}

const sleep = ms => new Promise(ok => setTimeout(ok, ms))

/** A connected client on a writable primary. → { client, close() } */
export async function openReplicaSet(envPort) {
  const { MongoClient } = createRequire(import.meta.url)(findDriver())
  const given = Number(process.env[envPort])
  if (given) {
    const client = new MongoClient(`mongodb://127.0.0.1:${given}`, { serverSelectionTimeoutMS: 20000 })
    await client.connect()
    return { client, close: () => client.close() }
  }
  const port = await freePort()
  const dir = mkdtempSync(join(tmpdir(), 'slatebox-replset-'))
  const child = spawn(findMongod(), ['--dbpath', dir, '--port', String(port), '--bind_ip', '127.0.0.1', '--replSet', 'rs0', '--quiet'], { stdio: 'ignore' })
  // A mongod that cannot start (a wrong SLATEBOX_TEST_MONGOD) fails now, not after the 20 s server selection.
  const exited = new Promise((_, fail) => {
    child.once('error', error => fail(new Error(`the test mongod did not start (${findMongod()}): ${error.message}`)))
    child.once('exit', code => fail(new Error(`the test mongod exited (${code}) before it served`)))
  })
  exited.catch(() => {})
  const stop = () => stopMongod(child, dir)
  let client = null
  try {
    const url = `mongodb://127.0.0.1:${port}/?directConnection=true`
    client = new MongoClient(url, { serverSelectionTimeoutMS: 20000 })
    await Promise.race([client.connect(), exited])
    const admin = client.db('admin')
    await admin.command({ replSetInitiate: { _id: 'rs0', members: [{ _id: 0, host: `127.0.0.1:${port}` }] } })
    for (let i = 0; !(await admin.command({ hello: 1 })).isWritablePrimary; i++) {
      if (i > 200) throw new Error('the test replica set never elected a primary')
      await sleep(50)
    }
    return {
      client,
      async close() {
        await client.close().catch(() => {})
        await stop()
      },
    }
  } catch (error) {
    // the client too: one that connected before the set failed would keep the process open
    await client?.close().catch(() => {})
    await stop()
    throw error
  }
}
