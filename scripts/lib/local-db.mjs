#!/usr/bin/env node
// The throwaway database of a local browser run, from the command line. Three commands, the database in SLATEBOX_MONGO:
//   promote <userId> <first> <last> [reviewer]   a guest becomes a signed-in account (an administrator with "reviewer")
//   promote-own <userId> admin|member            the same on a self-hosted server, in team Roscoe
//   mark-paid                                    what a confirmed payment for the move to Cloud leaves behind
//   shell [--quiet] <url> --eval <script>        the few mongosh words the browser tests use (db.<collection>.<call>, print),
//                                                for a computer without mongosh
// Only a database on this computer. The driver is SLATEBOX_TEST_MONGODB_DRIVER or the app's (scripts/rooms-mongo.mjs).
import { realpathSync, writeSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { isMainThread, MessageChannel, receiveMessageOnPort, Worker, workerData } from 'node:worker_threads'
import { findDriver } from '../rooms-mongo.mjs'

const local = (url) => {
  if (!/^mongodb:\/\/(127\.0\.0\.1|localhost):\d+\//.test(String(url))) throw new Error('local-db: only a database on this computer')
  return url
}
const connect = (url) => createRequire(import.meta.url)(findDriver()).MongoClient.connect(url + (url.includes('?') ? '' : '?directConnection=true'), { serverSelectionTimeoutMS: 20000 })
// mongosh takes the fields to return as the second value of a find; the driver wants them named
const forDriver = (method, args) => (/^find(One)?$/.test(method) && args[1] ? [args[0], { projection: args[1] }] : args)

if (!isMainThread) {
  const { url, port, flag } = workerData
  const client = connect(url)
  port.on('message', async ({ collection, method, args }) => {
    let answer
    try { answer = { value: JSON.parse(JSON.stringify((await (await client).db().collection(collection)[method](...forDriver(method, args))) ?? null)) } } catch (error) { answer = { error: error.message } }
    port.postMessage(answer)
    Atomics.store(flag, 0, 1)
    Atomics.notify(flag, 0)
  })
} else if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  const [command, ...args] = process.argv.slice(2)
  if (command === 'shell') await shell(args.find((arg) => arg.startsWith('mongodb://')), args[args.indexOf('--eval') + 1])
  else await change(command, args)
  process.exit(0)
}

/** Runs a mongosh script whose database calls answer at once, as mongosh's do. */
export async function shell(url, script, print = (line) => writeSync(1, `${line}\n`)) {
  const flag = new Int32Array(new SharedArrayBuffer(4))
  const { port1, port2 } = new MessageChannel()
  const worker = new Worker(new URL(import.meta.url), { workerData: { url: local(url), port: port2, flag }, transferList: [port2] })
  const call = (collection, method, args) => {
    Atomics.store(flag, 0, 0)
    port1.postMessage({ collection, method, args })
    if (Atomics.wait(flag, 0, 0, 30000) === 'timed-out') throw new Error(`no answer to db.${collection}.${method}`)
    const { value, error } = receiveMessageOnPort(port1).message
    if (error) throw new Error(error)
    return value
  }
  const of = (make) => new Proxy({}, { get: (_, name) => (typeof name === 'string' ? make(name) : undefined) })
  const db = of((collection) => of((method) => (...args) => call(collection, method, JSON.parse(JSON.stringify(args)))))
  try { vm.runInNewContext(script, { db, print: (...said) => print(said.map((one) => (typeof one === 'string' ? one : one === undefined ? '' : typeof one === 'object' ? JSON.stringify(one) : String(one))).join(' ')) }) } finally { await worker.terminate() }
}

async function change(command, [id, first, last, role]) {
  const client = await connect(local(process.env.SLATEBOX_MONGO))
  const db = client.db(), of = (name) => db.collection(name)
  const person = (firstName, lastName, address, more = {}) => ({ $set: { isAnonymous: false, emails: [{ address, verified: true }], profile: { firstName, lastName, name: `${firstName} ${lastName}` }, ...more } })
  try {
    if (command === 'promote') {
      const { matchedCount } = await of('users').updateOne({ _id: id }, person(first, last, `${first}-${id}@nobody.invalid`.toLowerCase()))
      if (!matchedCount) throw new Error(`no account ${id}`)
      if (role === 'reviewer') await of('permissions').updateOne({ _id: `uber-${id}` }, { $set: { userId: id, claimId: 'uberMensch' } }, { upsert: true })
    } else if (command === 'promote-own') {
      const admin = first === 'admin', orgId = 'org-roscoe'
      await of('organizations').updateOne({ _id: orgId }, { $setOnInsert: { name: 'Roscoe', createdByUserId: id, createdOn: Date.now() } }, { upsert: true })
      await of('users').updateOne({ _id: id }, person(admin ? 'Ada' : 'Max', 'Roscoe', `${first}-${id}@roscoe.test`.toLowerCase(), { orgId, isOrgOwner: admin }))
      await of('slates').updateMany({ userId: id }, { $set: { orgId } })
      if (admin) await of('permissions').insertMany([{ _id: `adm-${id}`, userId: id, orgId, claimId: 'admin' }, { _id: `uber-${id}`, userId: id, claimId: 'uberMensch' }])
    } else if (command === 'mark-paid') {
      await of('systemSettings').updateOne({ _id: 'serverUpgrade' }, { $set: { move: { paidAt: Date.now(), sessionId: 'cs_test_e2e', seats: 1 } } }, { upsert: true })
    } else throw new Error(`local-db: ${command}?`)
  } finally { await client.close() }
}
