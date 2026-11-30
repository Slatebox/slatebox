// In-memory stand-ins for the feedback stores (web/app/server/feedback/meteor.js), and a service built on
// them, for the feedback tests. Only what core.mjs calls.
import { createFeedback } from '../web/app/server/feedback/core.mjs'

const get = (doc, path) => path.split('.').reduce((value, key) => (value == null ? undefined : value[key]), doc)
const time = (value) => (value instanceof Date ? value.getTime() : value)
export function matches(doc, filter = {}) {
  return Object.entries(filter).every(([path, want]) => {
    const have = get(doc, path)
    if (want && typeof want === 'object' && !(want instanceof Date) && !Array.isArray(want)) {
      return Object.entries(want).every(([op, arg]) => {
        if (op === '$ne') return have !== arg
        if (op === '$gte') return have !== undefined && time(have) >= time(arg)
        if (op === '$lt') return have !== undefined && time(have) < time(arg)
        throw new Error(`no ${op} here`)
      })
    }
    return have === want
  })
}

export function memoryFeedbackStores() {
  const rows = []
  const pictures = []
  const store = {
    rows,
    insert: async (doc) => { rows.push(structuredClone(doc)) },
    get: async (id) => structuredClone(rows.find((row) => row._id === id) ?? null),
    set: async (id, fields) => { const row = rows.find((r) => r._id === id); if (row) Object.assign(row, fields); return Boolean(row) },
    pushReply: async (id, reply, fields) => { const row = rows.find((r) => r._id === id); if (row) { row.replies.push(reply); Object.assign(row, fields) } return Boolean(row) },
    remove: async (id) => { const at = rows.findIndex((r) => r._id === id); if (at >= 0) rows.splice(at, 1); return at >= 0 },
    list: async ({ status, q, tag, source, limit }) => rows
      .filter((row) => (!status || row.status === status) && (!tag || row.tags.includes(tag)) && (!source || row.source === source) && (!q || row.text.toLowerCase().includes(q.toLowerCase())))
      .sort((a, b) => b.createdAt - a.createdAt).slice(0, limit).map((row) => structuredClone(row)),
    countBy: async (field) => rows.reduce((out, row) => ({ ...out, [row[field]]: (out[row[field]] || 0) + 1 }), {}),
    countSince: async (filter, since) => rows.filter((row) => matches(row, filter) && row.createdAt >= since).length,
    findOne: async (filter) => rows.find((row) => matches(row, filter)) ?? null,
    recent: async (since, oldest) => [...rows.filter((row) => row.createdAt >= since), ...rows.filter((row) => row.status === 'new').sort((a, b) => a.createdAt - b.createdAt).slice(0, oldest)],
    removeExpired: async (now) => { const before = rows.length; for (let i = rows.length - 1; i >= 0; i -= 1) if (rows[i].deleteAfter < now) rows.splice(i, 1); return before - rows.length },
    removeOfUser: async (userId) => {
      const mine = rows.filter((row) => row.userId === userId)
      for (const row of mine) rows.splice(rows.indexOf(row), 1)
      return { removed: mine.length, shotIds: mine.map((row) => row.shotId).filter(Boolean) }
    },
  }
  const shots = {
    rows: pictures,
    insert: async (doc) => { pictures.push(doc) },
    get: async (id) => pictures.find((row) => row._id === id) ?? null,
    remove: async (id) => { const at = pictures.findIndex((r) => r._id === id); if (at >= 0) pictures.splice(at, 1); return at >= 0 },
    removeExpired: async (now) => { const before = pictures.length; for (let i = pictures.length - 1; i >= 0; i -= 1) if (pictures[i].deleteAfter < now) pictures.splice(i, 1); return before - pictures.length },
  }
  return { store, shots }
}

/**
 * A feedback service over memory stores. options: { cloud, central, admins, relay, mail, proofOk, emails }.
 * → { service, store, shots, audits, mails, clock: { now, advance(ms) } }
 */
export function makeFeedback({ cloud = true, central = true, admins = ['admin'], relay = null, mail = true, proofOk = null, emails = { ada: 'ada@example.test' } } = {}) {
  const { store, shots } = memoryFeedbackStores()
  const audits = []
  const mails = []
  let now = Date.parse('2026-11-30T12:00:00Z')
  let n = 0
  const service = createFeedback({
    store,
    shots,
    settings: { cloud: () => cloud, central: async () => central, app: () => ({ version: '2.2.1', build: 'abcdef012345', edition: cloud ? 'cloud' : 'selfhost' }) },
    isAdmin: async (userId) => admins.includes(userId),
    relay,
    mail: mail ? { available: () => true, send: async (message) => { mails.push(message) } } : { available: () => false, send: async () => { throw new Error('no mail') } },
    replyMail: ({ excerpt, reply, source }) => ({ subject: source === 'local' ? 'A reply to your feedback' : 'A reply to your Slatebox feedback', html: `<p>${reply}</p>`, text: [excerpt, reply].filter(Boolean).join('\n') }),
    audit: { record: (entry) => { audits.push(entry) } },
    users: { emailOf: async (userId) => emails[userId] ?? null },
    hashAddress: async (address) => (address ? `h:${address}` : null),
    proofOk,
    now: () => now,
    newId: () => `fb${++n}`,
  })
  return { service, store, shots, audits, mails, clock: { now: () => now, advance: (ms) => { now += ms } } }
}

export const jpegBase64 = (bytes = 64) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(Math.max(0, bytes - 4), 7)]).toString('base64')
