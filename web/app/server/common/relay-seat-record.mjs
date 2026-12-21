// The passes (room tokens) every app server has issued and not yet let go, on the database, so that no pass depends on
// the server that issued it. Each server watches the passes it issued (relay-seats.mjs) and says every BEAT_MS that it is
// there. When one has not for GONE_MS (it stopped, or a release replaced it), another takes its passes over and watches them.
//
//   relaySeats:   { _id: the pass's nonce, server, ask (sealed), room, role, soft, exp, until, next, expireAt }
//   relayServers: { _id: a server's id, seenAt, expireAt }
//
// The pass itself is never stored, only its nonce. Who asked, for what (`ask`) holds link keys, so it is sealed with a key
// made from the API secret (AES-256-GCM). Rows go when their pass has run out (indexes/publications.mjs).
// Meteor-free: the collections are passed in.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes, randomUUID } from 'node:crypto'

export const BEAT_MS = 3000
export const GONE_MS = 9000
const MAX_WAITING = 20000

const keyOf = (secret) => Buffer.from(hkdfSync('sha256', Buffer.from(secret, 'utf8'), Buffer.from('slatebox-relay', 'utf8'), Buffer.from('seat-record-v1', 'utf8'), 32))

export function sealAsk(ask, secret) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', keyOf(secret), iv)
  const text = Buffer.concat([cipher.update(JSON.stringify(ask), 'utf8'), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), text]).toString('base64url')
}
/** The ask, or null when it was not sealed with this secret. */
export function openAsk(sealed, secret) {
  try {
    const bytes = Buffer.from(sealed, 'base64url')
    const decipher = createDecipheriv('aes-256-gcm', keyOf(secret), bytes.subarray(0, 12))
    decipher.setAuthTag(bytes.subarray(12, 28))
    return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8'))
  } catch {
    return null
  }
}

/** seats, servers: raw collections. secret(): the API secret, or null (the relay is not set up: nothing is recorded). */
export function createSeatRecord({ seats, servers, secret, id = randomUUID(), now = Date.now }) {
  let waiting = []
  let beatAt = 0

  async function write() {
    const ops = waiting
    if (!ops.length) return
    waiting = []
    try { await seats.bulkWrite(ops, { ordered: false }) } catch (error) {
      // (said again at the next look; each states an end result, so twice is once)
      waiting = [...ops, ...waiting].slice(-MAX_WAITING)
      throw error
    }
  }

  // The passes of servers that are gone. One server takes each over: the one whose write finds it still gone.
  async function takeOver() {
    const at = now()
    const gone = await servers.find({ seenAt: { $lt: at - GONE_MS } }, { projection: { _id: 1, seenAt: 1 } }).toArray()
    const rows = []
    for (const { _id, seenAt } of gone) {
      if (_id === id) continue
      const mine = await servers.updateOne({ _id, seenAt }, { $set: { seenAt: at } }) // eslint-disable-line no-await-in-loop
      if (!mine.modifiedCount) continue
      const found = await seats.find({ server: _id, until: { $gt: at / 1000 } }).toArray() // eslint-disable-line no-await-in-loop
      await seats.updateMany({ server: _id }, { $set: { server: id } }) // eslint-disable-line no-await-in-loop
      await servers.deleteOne({ _id }) // eslint-disable-line no-await-in-loop
      rows.push(...found)
    }
    return rows.map(({ _id, ask, ...row }) => ({ ...row, n: _id, ask: openAsk(ask, secret()) })).filter((row) => row.ask)
  }

  return {
    id,
    issued({ n, ask, room, role, soft, exp, until }) {
      if (!secret() || waiting.length >= MAX_WAITING) return
      waiting.push({ updateOne: { filter: { _id: n }, upsert: true, update: { $set: {
        server: id, ask: sealAsk(ask, secret()), room, role, soft, exp, until, next: false, expireAt: new Date(until * 1000) } } } })
    },
    /** The connection of pass n carries on with another: n matters until `until`. */
    renewed(n, until) {
      if (!secret()) return
      waiting.push({ updateOne: { filter: { _id: n }, update: { $set: { next: true, until, expireAt: new Date(until * 1000) } } } })
    },
    /** Once a look: writes what is waiting, says this server is there, and answers the passes it takes over. */
    async turn() {
      if (!secret()) return []
      const at = now()
      const beat = at - beatAt >= BEAT_MS
      await write()
      if (!beat) return []
      await servers.updateOne({ _id: id }, { $set: { seenAt: at, expireAt: new Date(at + 3600000) } }, { upsert: true })
      beatAt = at
      return takeOver()
    },
  }
}
