// Registered OAuth clients (RFC 7591, core.mjs) that nobody uses: every MCP client that registers and never finishes
// signing in leaves a record in oauthClients, and so does every test walk. This keeps that collection to the clients
// people use:
//
//   unused   a registered client with no live connection (a token row, kind 'oauth', not revoked, whose refresh token
//            has not lapsed) and no sign-in in progress (an authorization request or code still waiting), whose last
//            use (it registered, or a connection of its own was made or ended) is `days` or more ago.
//   sweep    removes unused clients, a batch at a time, walking all of them by client id (oauth/meteor.js runs it on
//            one server, every few hours, carrying on where the last run stopped).
//   remove   removes one client that has no live connection and no sign-in in progress, for Admin (oauthClients.remove)
//            and for the client itself (DELETE /oauth/register/<id> with its registration access token, core.mjs).
//
// A client with a live connection is never removed, by any path. Removing a client never touches its token rows: a
// revoked or lapsed connection stays in the person's history. If a connection is made while a client is being
// removed, the client is put back.
/* eslint-disable no-underscore-dangle */

const DAY_MS = 24 * 60 * 60 * 1000
export const UNUSED_CLIENT_DAYS = 30
export const SWEEP_BATCH = 500

// settings.oauth.unusedClientDays: a whole number of days from 1 to 3650; anything else is the default (30).
export function unusedClientDays(settings) {
  const days = settings?.oauth?.unusedClientDays
  return Number.isInteger(days) && days >= 1 && days <= 3650 ? days : UNUSED_CLIENT_DAYS
}

export class ClientHousekeepingError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

const CLIENT_FIELDS = { _id: 1, client_name: 1, redirect_uris: 1, token_endpoint_auth_method: 1, software_id: 1, createdAt: 1, client_id_issued_at: 1 }

// clients: oauthClients; apiTokens: slateApiTokens; requests, codes: oauthRequests and oauthCodes (optional: without
// them a sign-in in progress is not looked for). days: how long an unused client is kept. reserved(clientId): an id
// Slatebox keeps for its own clients (core.mjs RESERVED_CLIENT_PREFIX), never touched here.
export function createClientHousekeeping({ clients, apiTokens, requests = null, codes = null, days = UNUSED_CLIENT_DAYS, reserved = () => false, now = Date.now }) {
  const keepMs = days * DAY_MS
  const createdOf = (doc) => {
    if (Number.isFinite(doc.createdAt)) return doc.createdAt
    return Number.isFinite(doc.client_id_issued_at) ? doc.client_id_issued_at * 1000 : 0
  }
  // one client after another (never all at once): each reads its own rows
  const eachInTurn = (docs, fn) => docs.reduce(async (before, doc) => [...(await before), await fn(doc)], Promise.resolve([]))

  // What a client's own rows say: live connections, whether a sign-in is waiting, and when it was last used.
  async function usage(doc) {
    const at = now()
    const rows = await apiTokens.find({ kind: 'oauth', clientId: doc._id }, { fields: { _id: 1, createdAt: 1, revokedAt: 1, refreshExpiresAt: 1 } }).fetchAsync()
    const live = rows.filter((row) => !row.revokedAt && row.refreshExpiresAt > at).length
    const ended = (row) => Math.min(row.revokedAt || Infinity, Number.isFinite(row.refreshExpiresAt) ? row.refreshExpiresAt : Infinity)
    const times = [createdOf(doc), ...rows.map((row) => row.createdAt || 0), ...rows.map(ended).filter(Number.isFinite)]
    const waitingRequest = requests ? (await requests.find({ clientId: doc._id, decidedAt: null }, { fields: { expiresAt: 1 } }).fetchAsync()).some((row) => row.expiresAt > at) : false
    const waitingCode = codes ? (await codes.find({ clientId: doc._id, usedAt: null }, { fields: { expiresAt: 1 } }).fetchAsync()).some((row) => row.expiresAt > at) : false
    return { live, connections: rows.length, signingIn: waitingRequest || waitingCode, lastUsedAt: Math.max(...times) }
  }

  // One row for Admin: never a secret or a hash.
  function rowOf(doc, use) {
    const inUse = use.live > 0 || use.signingIn
    return {
      clientId: doc._id,
      name: doc.client_name || 'An MCP app',
      createdAt: createdOf(doc) || null,
      redirects: doc.redirect_uris || [],
      method: doc.token_endpoint_auth_method || null,
      softwareId: doc.software_id || null,
      liveConnections: use.live,
      connections: use.connections,
      signingIn: use.signingIn,
      lastUsedAt: use.lastUsedAt || null,
      // when the sweep removes it, if it stays unused; null while it is in use
      removableAt: inUse ? null : use.lastUsedAt + keepMs,
      canRemove: !inUse,
    }
  }

  const unused = (use) => use.live === 0 && !use.signingIn && use.lastUsedAt <= now() - keepMs

  // Removes the client, then looks again: a connection or sign-in that began meanwhile puts it back.
  async function take(doc) {
    const removed = await clients.removeAsync({ _id: doc._id })
    if (!removed) return false
    const after = await usage(doc)
    if (after.live > 0 || after.signingIn) {
      await clients.insertAsync({ ...doc }).catch(() => {})
      return false
    }
    return true
  }

  async function stored(clientId) {
    if (typeof clientId !== 'string' || !clientId || clientId.length > 100 || reserved(clientId)) return null
    return clients.findOneAsync({ _id: clientId })
  }

  return {
    days,
    // Admin: every registered client, newest first, with its use. limit: at most this many (default 200, at most 1000).
    async list({ limit = 200 } = {}) {
      const count = Math.max(1, Math.min(1000, Number.isInteger(limit) ? limit : 200))
      const docs = await clients.find({}, { fields: CLIENT_FIELDS, sort: { createdAt: -1 }, limit: count }).fetchAsync()
      const rows = await eachInTurn(docs, async (doc) => rowOf(doc, await usage(doc)))
      rows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
      return { days, clients: rows }
    },

    // Removes one client. Refused (409) while it has a live connection or a sign-in in progress; 404 for an unknown id.
    // Returns the row it removed.
    async remove(clientId) {
      const doc = await stored(clientId)
      if (!doc) throw new ClientHousekeepingError(404, 'not_found', 'No registered app has that client id.')
      const use = await usage(doc)
      const busy = () => new ClientHousekeepingError(409, 'in_use', `${doc.client_name || 'This app'} is connected or signing in. It can be removed once its connections are disconnected or have lapsed.`)
      if (use.live > 0 || use.signingIn) throw busy()
      if (!(await take(doc))) throw busy()
      return rowOf(doc, use)
    },

    // Removes the unused clients registered `days` or more ago. It walks them in client id order, `limit` at a time,
    // for at most `pages` pages from just after `after`, so clients still in use never hold the walk at the same
    // first batch. Returns { removed: [clientId], next }: next is where the following run starts (null: the walk got
    // to the end, start over).
    async sweep({ limit = SWEEP_BATCH, pages = 1, after = null } = {}) {
      const removed = []
      const page = async (from, left) => {
        const selector = { createdAt: { $lte: now() - keepMs }, ...(from !== null && { _id: { $gt: from } }) }
        const docs = await clients.find(selector, { sort: { _id: 1 }, limit }).fetchAsync()
        const taken = await eachInTurn(docs.filter((doc) => !reserved(doc._id)), async (doc) => (unused(await usage(doc)) && (await take(doc)) ? doc._id : null))
        removed.push(...taken.filter(Boolean))
        const next = docs.length === limit ? docs[docs.length - 1]._id : null
        return next !== null && left > 1 ? page(next, left - 1) : next
      }
      const next = await page(after, Math.max(1, pages))
      return { removed, next }
    },
  }
}
