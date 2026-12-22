// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Kubernetes connections: one per cluster a person connects. The cluster is never reached from
// Slatebox; a tiny read-only reporter inside it posts snapshots out (intake.mjs). Each connection
// has its own reporter token, which Slatebox never holds: only its SHA-256 hash is stored, the
// token itself is shown once (in the manifest the install command fetches, or once for Helm).
//
// Install codes: connect() answers a one-line command, kubectl apply -f <server>/infra/k8s/agent.yaml?code=<code>.
// The code works once, for 30 minutes; fetching the manifest mints the reporter token into it and
// replaces any earlier token for that connection (installing again rotates it). Codes are stored as
// hashes too. Driver collections (meteor.js passes rawCollection(); tests the in-memory fake):
//   connections  { _id, ownerId, projectId, name, mode: 'agent'|'kubeconfig', state: 'waiting'|'active'|'revoked',
//                  tokenHash, tokenIssuedAt, lastSnapshotAt, lastCounts, created }
//   codes        { _id: sha256(code), connectionId, ownerId, expiresAt, usedAt }
//   snapshots    { _id: connectionId, receivedAt, json, bytes, counts }  (JSON text: label keys hold dots)
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

export const COLLECTIONS = Object.freeze({ connections: 'infraK8sConnections', codes: 'infraK8sInstallCodes', snapshots: 'infraK8sSnapshots' })
export const CONNECTION_LIMITS = Object.freeze({ codeMinutes: 30, perOwner: 50, nameChars: 80 })
export const MANIFEST_PATH = '/infra/k8s/agent.yaml'
export const SNAPSHOT_PATH = '/infra/k8s/snapshots'
const TOKEN = /^sbk8s\.([a-f0-9]{24})\.([A-Za-z0-9_-]{43})$/
const CODE = /^[A-Za-z0-9_-]{43}$/

const sha256 = (text) => createHash('sha256').update(String(text)).digest('hex')
const problem = (status, code, message) => Object.assign(new Error(message), { status, code })

/** What a person may see of a connection: never a token or its hash. */
export function publicConnection(doc) {
  if (!doc) return null
  return {
    id: doc._id, name: doc.name, mode: doc.mode, state: doc.state, projectId: doc.projectId ?? null,
    created: doc.created ?? null, tokenIssuedAt: doc.tokenIssuedAt ?? null, lastSnapshotAt: doc.lastSnapshotAt ?? null, lastCounts: doc.lastCounts ?? null,
  }
}

export function installCommand(origin, code) {
  return `kubectl apply -f '${origin}${MANIFEST_PATH}?code=${code}'`
}

/** An account is gone: its clusters' connections, install codes and last snapshots go. A reporter still running in a cluster is refused from then on. */
export async function forgetConnectionsOf({ connections, codes, snapshots }, ownerId) {
  if (typeof ownerId !== 'string' || !ownerId) return 0
  const ids = (await connections.find({ ownerId }).toArray()).map((doc) => doc._id)
  // first, their tokens stop working: a delete below that fails leaves no connection that still lets a cluster in
  await connections.updateMany({ ownerId }, { $set: { state: 'revoked', tokenHash: null } })
  await codes.deleteMany({ ownerId })
  await snapshots.deleteMany({ _id: { $in: ids } })
  await connections.deleteMany({ ownerId })
  return ids.length
}

/** deps: { store: { connections, codes, snapshots }, clock, origin() } */
export function createConnections({ store, clock = Date.now, origin = () => '', limits = CONNECTION_LIMITS }) {
  const { connections, codes, snapshots } = store

  async function owned(connectionId, ownerId) {
    const doc = typeof connectionId === 'string' ? await connections.findOne({ _id: connectionId }) : null
    if (!doc || doc.ownerId !== ownerId || doc.state === 'revoked') throw problem(404, 'not_found', 'There is no such cluster connection.')
    return doc
  }

  async function newCode(doc) {
    const code = randomBytes(32).toString('base64url')
    const expiresAt = new Date(clock() + limits.codeMinutes * 60_000)
    await codes.insertOne({ _id: sha256(code), connectionId: doc._id, ownerId: doc.ownerId, expiresAt, usedAt: null })
    return { code, command: installCommand(origin(), code), expiresAt }
  }

  async function mintToken(connectionId) {
    const secret = randomBytes(32).toString('base64url')
    const token = `sbk8s.${connectionId}.${secret}`
    const now = new Date(clock())
    await connections.updateOne({ _id: connectionId }, { $set: { tokenHash: sha256(secret), tokenIssuedAt: now } })
    return token
  }

  return {
    /** A new cluster connection and its one-line install command. */
    async create({ ownerId, projectId = null, name }) {
      if (typeof ownerId !== 'string' || !ownerId) throw problem(401, 'signed_out', 'Sign in to connect a cluster.')
      const label = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, limits.nameChars) : ''
      if (!label) throw problem(400, 'bad_input', 'Name the cluster, for example "prod-eu".')
      if ((await connections.countDocuments({ ownerId, state: { $ne: 'revoked' } })) >= limits.perOwner) throw problem(409, 'too_many', `At most ${limits.perOwner} clusters for one person.`)
      const doc = { _id: randomBytes(12).toString('hex'), ownerId, projectId, name: label, mode: 'agent', state: 'waiting', tokenHash: null, tokenIssuedAt: null, lastSnapshotAt: null, lastCounts: null, created: new Date(clock()) }
      await connections.insertOne(doc)
      return { connection: publicConnection(doc), install: await newCode(doc) }
    },
    /** Another install command for an existing connection (the last one expired, or a reinstall). */
    async installCode({ ownerId, connectionId }) {
      return newCode(await owned(connectionId, ownerId))
    },
    /** For Helm: the reporter token, shown this once. Replaces the earlier token. */
    async issueToken({ ownerId, connectionId }) {
      const doc = await owned(connectionId, ownerId)
      return { token: await mintToken(doc._id), snapshotUrl: `${origin()}${SNAPSHOT_PATH}` }
    },
    /** The manifest fetch: takes a code once → { connection, token } or throws. */
    async redeem(code) {
      if (typeof code !== 'string' || !CODE.test(code)) throw problem(404, 'not_found', 'This install link is not valid. Make a new one in Slatebox.')
      const now = new Date(clock())
      const taken = await codes.findOneAndUpdate({ _id: sha256(code), usedAt: null, expiresAt: { $gt: now } }, { $set: { usedAt: now } })
      const row = taken && 'value' in taken && !('_id' in taken) ? taken.value : taken
      if (!row) throw problem(404, 'not_found', 'This install link was used already or has expired. Make a new one in Slatebox.')
      const doc = await connections.findOne({ _id: row.connectionId })
      if (!doc || doc.state === 'revoked') throw problem(404, 'not_found', 'This cluster connection was removed.')
      return { connection: publicConnection(doc), token: await mintToken(doc._id) }
    },
    /** A reporter's bearer token → its connection, or null. Constant-time on the secret. */
    async authenticate(token) {
      const match = typeof token === 'string' ? TOKEN.exec(token) : null
      if (!match) return null
      const doc = await connections.findOne({ _id: match[1] })
      if (!doc || doc.state === 'revoked' || typeof doc.tokenHash !== 'string') return null
      const want = Buffer.from(doc.tokenHash, 'hex')
      const got = Buffer.from(sha256(match[2]), 'hex')
      return want.length === got.length && timingSafeEqual(want, got) ? doc : null
    },
    /** Disconnect: the token stops working at once and the last snapshot is forgotten. Nothing in the cluster is touched. */
    async revoke({ ownerId, connectionId }) {
      const doc = await owned(connectionId, ownerId)
      await connections.updateOne({ _id: doc._id }, { $set: { state: 'revoked', tokenHash: null } })
      await snapshots.deleteOne({ _id: doc._id })
      await codes.deleteMany({ connectionId: doc._id })
      return { removed: true, uninstall: 'kubectl delete namespace slatebox-agent && kubectl delete clusterrole,clusterrolebinding slatebox-agent-reader' }
    },
    async list({ ownerId }) {
      const docs = await connections.find({ ownerId, state: { $ne: 'revoked' } }).toArray()
      return docs.map(publicConnection)
    },
    /**
     * The snapshot reader one person's inventory run gets (the provider's ctx.snapshots): latest() of a
     * connection that is not theirs, or was removed, is null, so one person's run can never draw
     * another's cluster whatever id it is handed.
     */
    snapshotsFor(ownerId) {
      return Object.freeze({
        latest: async (connectionId) => {
          if (typeof ownerId !== 'string' || !ownerId || typeof connectionId !== 'string') return null
          const doc = await connections.findOne({ _id: connectionId })
          if (!doc || doc.ownerId !== ownerId || doc.state === 'revoked') return null
          const row = await snapshots.findOne({ _id: connectionId })
          return row ? { receivedAt: row.receivedAt, snapshot: JSON.parse(row.json) } : null
        },
      })
    },
    /** The latest snapshot a connection's reporter sent → { receivedAt, snapshot } or null. Not owner-checked: inventory runs use snapshotsFor(ownerId). */
    async latest(connectionId) {
      const row = await snapshots.findOne({ _id: connectionId })
      if (!row) return null
      return { receivedAt: row.receivedAt, snapshot: JSON.parse(row.json) }
    },
  }
}
