// Feedback, the service (imports/api/common/feedback.mjs has the shared rules). Pure: the Meteor glue
// (meteor.js) hands in the stores, the mail path, the activity log, the relay to Slatebox Cloud and the
// clock; the tests hand in fakes.
//
//   submit(principal, input, meta)  feedback.send (server/actions/feedback.mjs): a person, a guest, or an
//                                   agent on a person's behalf (held by the exec gate until the person
//                                   agrees). On Slatebox Cloud it joins the queue here. On a self-hosted
//                                   server it joins this server's queue (to: 'admin'), or, only when the
//                                   person picks Slatebox and the admin has not turned that off, is relayed
//                                   to Slatebox Cloud and kept nowhere here.
//   intake(body, meta)              Slatebox Cloud's intake for what self-hosted installs relay (intake.mjs)
//   list, get, counts, digest,      Admin > Feedback: the server administrator only
//   setStatus, setTags, reply,
//   remove, shot
//   sweep()                         deletes what is past its keep-until date (24 months; screenshots 12)
//   removeOfUser(userId)            an account deleted: its feedback and screenshots go too
//
// The text is never put in the activity log: feedback.sent keeps the kind and where it went only.
import { createHash, randomUUID } from 'node:crypto'
import {
  AGENT_ADMIN_ONLY, INTAKE_VERSION, KINDS, LIMITS, RETENTION_MS, SHOT_RETENTION_MS, SOURCES, STATUSES, cleanTags, excerpt, oneLine, validateFeedback, weeklyDigest,
} from '../../imports/api/common/feedback.mjs'
import { createLimiter, isInstallId } from '../installs/registrations-core.mjs'

const DAY = 86_400_000
const HOUR = 3_600_000
// How many a day each may send (stored here or relayed), and from one address. guests: every guest on this
// server together (a guest account costs nothing to make). shots: pictures kept on this server a day, from
// every source together (each up to 1 MB); past it, feedback still goes, without the picture.
export const DAILY_CAPS = Object.freeze({ person: 20, guest: 3, agent: 20, address: 30, guests: 300, shots: 300 })
// Slatebox Cloud's intake: a registered install (its proof checks: a confirmed registration) by its install
// id, since its one address stands for all of its people, and every such install together; anything else
// by address, and all of it together.
export const INTAKE_CAPS = Object.freeze({ verifiedPerDay: 60, verifiedAllPerDay: 1000, unverifiedPerHour: 10, unverifiedPerDay: 200 })
export const DEDUPE_MS = DAY
export const CLOCK_SKEW_MS = 10 * 60_000
export const ADMIN_PAGE = 50
export const ADMIN_MAX = 200

export class FeedbackError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message)
    this.name = 'FeedbackError'
    this.status = status
    this.code = code
    Object.assign(this, extra)
  }
}

export const sha256 = (text) => createHash('sha256').update(String(text)).digest('hex')
// A stored picture's bytes: a Buffer, or the database's Binary.
const bytesOf = (data) => (Buffer.isBuffer(data) ? data : data?._bsontype === 'Binary' ? Buffer.from(data.buffer.subarray(0, data.position ?? data.buffer.length)) : Buffer.from(data || []))
const JPEG = (buffer) => buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff

/** Whether a self-hosted server may send feedback to Slatebox: on unless its admin turned it off, or settings did. */
export function centralOn({ hardOff = false, row = null } = {}) {
  if (hardOff) return false
  return row?.central !== false
}

/** What an admin sees of one item: never the address hash or the text hash. */
export function itemView(row, { full = false } = {}) {
  if (!row) return null
  const base = {
    id: row._id,
    source: row.source,
    kind: row.kind || null,
    status: row.status,
    tags: row.tags || [],
    excerpt: excerpt(row.text),
    createdAt: row.createdAt,
    contactOk: Boolean(row.contact?.email),
    hasShot: Boolean(row.shotId),
    guest: Boolean(row.guest),
    via: row.via || 'app',
    replies: (row.replies || []).length,
  }
  if (!full) return base
  return {
    ...base,
    text: row.text,
    contact: row.contact?.email ? { email: row.contact.email, verified: row.contact.verified === true } : null,
    app: row.app || null,
    browser: row.browser || null,
    page: row.page || 'other',
    install: row.install ? { id: row.install.id, verified: Boolean(row.install.verified) } : null,
    signedIn: Boolean(row.userId) && !row.guest,
    replies: (row.replies || []).map((reply) => ({ at: reply.at, text: reply.text, mailed: Boolean(reply.mailed) })),
    updatedAt: row.updatedAt,
    statusAt: row.statusAt,
    deleteAfter: row.deleteAfter,
  }
}

/**
 * @param {object} o
 * @param {object} o.store    feedback rows: insert(doc), get(id), set(id, fields), pushReply(id, reply, fields),
 *                            remove(id), list({ status, q, tag, source, limit }), countBy(field) → { value: n },
 *                            countSince(filter, since), findOne(filter), recent(since, oldestNew),
 *                            removeExpired(now) → n, removeOfUser(userId) → { removed, shotIds }
 * @param {object} o.shots    screenshots: insert(doc), get(id), remove(id), removeExpired(now) → n
 * @param {object} o.settings { cloud(): bool, central(): Promise<bool>, app(): { version, build, edition } }
 * @param {(userId) => Promise<boolean>} o.isAdmin  this server's administrator (isInstanceAdmin)
 * @param {object} [o.relay]  { send(payload) → Promise<{ id }> } (relay.mjs), on a self-hosted server
 * @param {object} [o.mail]   { available(): bool, send({ to, subject, html, text }) }
 * @param {(ctx) => object} [o.replyMail]  the reply email ({ excerpt, reply }) → { subject, html, text }
 * @param {object} [o.audit]  { record(entry) }
 * @param {object} [o.users]  { emailOf(userId) → Promise<string|null> }
 * @param {(address) => string|null|Promise<string|null>} [o.hashAddress]  a keyed hash of an address (null for none or a proxy's)
 * @param {(installId, ts, textSha256, proof) => Promise<boolean>} [o.proofOk]  Slatebox Cloud's install proof
 */
export function createFeedback({
  store, shots, settings, isAdmin, relay = null, mail = null, replyMail = null, audit = null, users = null,
  hashAddress = () => null, proofOk = null, now = Date.now, newId = () => randomUUID(),
}) {
  // What a self-hosted server relays is kept nowhere here, so its daily caps are counted in memory.
  const relayed = {
    person: createLimiter({ limit: DAILY_CAPS.person, windowMs: DAY, now }),
    guest: createLimiter({ limit: DAILY_CAPS.guest, windowMs: DAY, now }),
    agent: createLimiter({ limit: DAILY_CAPS.agent, windowMs: DAY, now }),
    address: createLimiter({ limit: DAILY_CAPS.address, windowMs: DAY, now }),
  }
  const record = (entry) => {
    try {
      return Promise.resolve(audit?.record(entry)).catch(() => null)
    } catch {
      return null
    }
  }
  const tooMany = (message = 'You have sent a lot of feedback today. Try again tomorrow.', retryAfter = 3600) =>
    new FeedbackError(429, 'rate_limited', message, { retryAfter })
  const invalid = (fields) => new FeedbackError(400, 'invalid', Object.values(fields)[0] || 'Check the feedback and send it again.', { fields })

  // Whether today's pictures are used up on this server (DAILY_CAPS.shots, every source together).
  const shotsFull = async (at) => (await store.countSince({ shotId: { $ne: null } }, new Date(at.getTime() - DAY))) >= DAILY_CAPS.shots
  const SHOTS_FULL = 'Pictures are paused for today. Send it without the picture.'

  async function storeShot(screenshot, at) {
    if (!screenshot) return null
    const data = Buffer.from(screenshot.data, 'base64')
    if (!JPEG(data) || data.length > LIMITS.shotBytes) throw invalid({ screenshot: 'The picture is a JPEG of at most 1 MB.' })
    if (await shotsFull(at)) throw tooMany(SHOTS_FULL)
    const id = newId()
    await shots.insert({ _id: id, type: 'image/jpeg', data, createdAt: at, deleteAfter: new Date(at.getTime() + SHOT_RETENTION_MS) })
    return id
  }

  async function insert(fields, at) {
    const shotId = await storeShot(fields.screenshot, at)
    const { screenshot: _s, ...rest } = fields
    const doc = {
      _id: newId(),
      status: 'new',
      tags: [],
      replies: [],
      ...rest,
      shotId,
      createdAt: at,
      updatedAt: at,
      statusAt: at,
      deleteAfter: new Date(at.getTime() + RETENTION_MS),
    }
    await store.insert(doc)
    return doc
  }

  const mustAdmin = async (userId) => {
    if (!userId || (await isAdmin(userId)) !== true) throw new FeedbackError(403, 'denied', 'Only an administrator of this server can see this.')
  }
  const mustFind = async (id) => {
    const row = typeof id === 'string' && id ? await store.get(id) : null
    if (!row) throw new FeedbackError(404, 'not_found', 'There is no such feedback.')
    return row
  }

  /**
   * Where feedback asked to go (to) goes on this server: { to, cloud, refusal: null } or { to, cloud, refusal: { status, code, message } }.
   * Slatebox Cloud: the Slatebox team only. A self-hosted server: its admin (the default), or the Slatebox
   * team when its admin has not turned that off.
   */
  async function destination(asked) {
    const cloud = settings.cloud()
    const to = asked || (cloud ? 'slatebox' : 'admin')
    if (cloud && to === 'admin')
      return { to, cloud, refusal: { status: 400, code: 'no_admin', message: 'On Slatebox Cloud, feedback goes to the Slatebox team. Send it to Slatebox.' } }
    if (!cloud && to === 'slatebox' && !(await settings.central()))
      return { to, cloud, refusal: { status: 403, code: 'central_off', message: 'Sending feedback to Slatebox is turned off on this server. Send it to your admin.' } }
    return { to, cloud, refusal: null }
  }

  async function counts() {
    const byStatus = await store.countBy('status')
    const bySource = await store.countBy('source')
    const status = Object.fromEntries(STATUSES.map((key) => [key, byStatus[key] || 0]))
    return { ...status, total: STATUSES.reduce((sum, key) => sum + status[key], 0), bySource: Object.fromEntries(SOURCES.map((key) => [key, bySource[key] || 0])) }
  }

  return {
    destination,

    /**
     * feedback.send. principal: { kind: 'person' | 'guest' | 'agent', userId }. input: the action's input
     * ({ text, kind?, to?, contactOk?, email?, screenshot?, page?, via?, browser? }). meta: { address }.
     * → { id, to, received: true }
     */
    async submit(principal, input = {}, meta = {}) {
      if (!principal || !['person', 'guest', 'agent'].includes(principal.kind) || !principal.userId)
        throw new FeedbackError(401, 'unauthorized', 'Sign in to send feedback.')
      const cloud = settings.cloud()
      const where = await destination(input.to)
      if (where.refusal) throw new FeedbackError(where.refusal.status, where.refusal.code, where.refusal.message)
      const { to } = where
      const agent = principal.kind === 'agent'
      if (agent && input.screenshot) throw new FeedbackError(400, 'no_screenshot', 'An agent sends text only. A picture of a slate is attached by the person, in the app.')
      // Nothing leaves a self-hosted server unless a person sends it there, in the app: an agent's call there
      // goes to the admin only.
      if (agent && !cloud && to === 'slatebox') throw new FeedbackError(403, 'agent_admin_only', AGENT_ADMIN_ONLY)
      // Contact only when the person said so: the address they typed, else their account's.
      let email = null
      let own = null
      if (input.contactOk === true) {
        own = (await users?.emailOf(principal.userId)) || null
        email = typeof input.email === 'string' && input.email.trim() ? input.email : own
        if (!email) throw invalid({ email: 'Add an email address so the team can reply, or untick "OK to contact me".' })
      }
      const checked = validateFeedback({ text: input.text, kind: input.kind ?? null, email, screenshot: input.screenshot ?? null, page: input.page, browser: agent ? 'Agent' : input.browser })
      if (!checked.ok) throw invalid(checked.fields)
      const value = checked.value
      const via = agent ? 'agent' : input.via === 'chat' ? 'chat' : 'app'
      const guest = principal.kind === 'guest'
      const who = agent ? 'agent' : guest ? 'guest' : 'person'
      const addressHash = (await hashAddress(meta.address)) || null
      const at = new Date(now())

      if (!cloud && to === 'slatebox') {
        if (!relay) throw new FeedbackError(503, 'unreachable', "Couldn't reach Slatebox. Send it to your admin instead?")
        // Counted before it goes: one person cannot use this server's address to flood Slatebox. A send that
        // never reached Slatebox gives its count back, so a retry while offline costs nothing.
        const personOk = relayed[who](principal.userId)
        const addressOk = !addressHash || relayed.address(addressHash)
        const giveBack = () => {
          relayed[who].undo(principal.userId)
          if (addressHash) relayed.address.undo(addressHash)
        }
        if (!personOk || !addressOk) {
          giveBack()
          throw tooMany()
        }
        try {
          const sent = await relay.send(relayPayload(value, settings.app()))
          return { id: String(sent.id), to: 'slatebox', received: true }
        } catch (error) {
          if (error?.code === 'unreachable') giveBack()
          throw error
        }
      }

      const since = new Date(at.getTime() - DAY)
      const mine = agent ? { userId: principal.userId, via: 'agent' } : { userId: principal.userId, via: { $ne: 'agent' } }
      if ((await store.countSince(mine, since)) >= DAILY_CAPS[who]) throw tooMany()
      if (addressHash && (await store.countSince({ addressHash }, since)) >= DAILY_CAPS.address) throw tooMany()
      if (guest && (await store.countSince({ guest: true }, since)) >= DAILY_CAPS.guests)
        throw tooMany('A lot of feedback has come from guests today. Sign in to send yours, or try again tomorrow.')
      // The address is the person's own when it is their account's: one they typed is not checked.
      const verified = Boolean(value.email && own && value.email === String(own).trim().toLowerCase())
      const doc = await insert({
        source: cloud ? 'cloud' : 'local',
        kind: value.kind,
        text: value.text,
        textHash: sha256(value.text),
        contact: value.email ? { ok: true, email: value.email, verified } : null,
        userId: principal.userId,
        guest,
        app: settings.app(),
        browser: value.browser,
        page: value.page,
        install: null,
        via,
        screenshot: value.screenshot,
        addressHash,
      }, at)
      return { id: doc._id, to, received: true }
    },

    /**
     * Slatebox Cloud's intake: one POST from a self-hosted server, on a person's explicit send.
     * meta: { address, proxy } (proxy: the address stands for many people, so it is not counted).
     * → { status, body }
     */
    async intake(body, meta = {}) {
      if (!settings.cloud()) return { status: 404, body: { ok: false, error: 'unknown_route' } }
      const fail = (fields) => ({ status: 400, body: { ok: false, error: 'invalid', fields } })
      if (!body || typeof body !== 'object' || Array.isArray(body)) return fail({ body: 'Send one JSON object.' })
      const allowed = new Set(['v', 'kind', 'text', 'contact', 'screenshot', 'app', 'browser', 'page', 'install'])
      const extra = Object.keys(body).filter((key) => !allowed.has(key))
      if (extra.length) return fail(Object.fromEntries(extra.map((key) => [key, 'is not a field Slatebox takes.'])))
      if (body.v !== INTAKE_VERSION) return fail({ v: `is ${INTAKE_VERSION}.` })
      const contact = body.contact ?? null
      if (contact !== null && (typeof contact !== 'object' || Array.isArray(contact) || Object.keys(contact).some((key) => key !== 'email')))
        return fail({ contact: 'is { email } or null.' })
      const app = body.app
      if (!app || typeof app !== 'object' || typeof app.version !== 'string' || !/^[0-9A-Za-z.+-]{1,40}$/.test(app.version)
        || typeof app.build !== 'string' || !/^(?:[0-9a-f]{7,12}|unknown)$/i.test(app.build) || app.edition !== 'selfhost'
        || Object.keys(app).some((key) => !['version', 'build', 'edition'].includes(key)))
        return fail({ app: 'is { version, build, edition: "selfhost" }.' })
      const checked = validateFeedback({ text: body.text, kind: body.kind ?? null, email: contact?.email ?? null, screenshot: body.screenshot ?? null, page: body.page, browser: body.browser })
      if (!checked.ok) return fail(checked.fields)
      const value = checked.value
      const textHash = sha256(value.text)
      const at = new Date(now())

      let install = null
      if (body.install !== undefined && body.install !== null) {
        const given = body.install
        if (!given || typeof given !== 'object' || !isInstallId(given.id) || !Number.isFinite(given.ts) || typeof given.proof !== 'string')
          return fail({ install: 'is { id, ts, proof } or null.' })
        if (Math.abs(at.getTime() - given.ts) > CLOCK_SKEW_MS) return fail({ install: 'was signed more than 10 minutes from now. Check the server clock.' })
        install = { id: given.id, verified: Boolean(proofOk && (await proofOk(given.id, given.ts, textHash, given.proof))) }
      }

      const addressHash = meta.proxy ? null : (await hashAddress(meta.address)) || null
      const dayAgo = new Date(at.getTime() - DAY)
      if (install?.verified) {
        if ((await store.countSince({ source: 'selfhost', 'install.id': install.id, 'install.verified': true }, dayAgo)) >= INTAKE_CAPS.verifiedPerDay)
          return { status: 429, body: { ok: false, error: 'rate_limited', retryAfter: 3600 } }
        if ((await store.countSince({ source: 'selfhost', 'install.verified': true }, dayAgo)) >= INTAKE_CAPS.verifiedAllPerDay)
          return { status: 429, body: { ok: false, error: 'rate_limited', retryAfter: 3600 } }
      } else {
        if (addressHash && (await store.countSince({ source: 'selfhost', addressHash, 'install.verified': { $ne: true } }, new Date(at.getTime() - HOUR))) >= INTAKE_CAPS.unverifiedPerHour)
          return { status: 429, body: { ok: false, error: 'rate_limited', retryAfter: 3600 } }
        if ((await store.countSince({ source: 'selfhost', 'install.verified': { $ne: true } }, new Date(at.getTime() - DAY))) >= INTAKE_CAPS.unverifiedPerDay)
          return { status: 429, body: { ok: false, error: 'rate_limited', retryAfter: 3600 } }
      }
      // The same words again within a day from the same install (or, unregistered, the same address):
      // answered as received, kept once. Someone else's same words are their own item.
      const sender = install ? { 'install.id': install.id } : addressHash ? { addressHash } : null
      const same = sender && await store.findOne({ source: 'selfhost', ...sender, textHash, createdAt: { $gte: new Date(at.getTime() - DEDUPE_MS) } })
      if (same) return { status: 201, body: { ok: true, id: same._id } }
      // Today's pictures used up: the words are kept, the picture is not.
      const screenshot = value.screenshot && (await shotsFull(at)) ? null : value.screenshot
      try {
        const doc = await insert({
          source: 'selfhost',
          kind: value.kind,
          text: value.text,
          textHash,
          contact: value.email ? { ok: true, email: value.email, verified: false } : null,
          userId: null,
          guest: false,
          app: { version: app.version, build: app.build, edition: 'selfhost' },
          browser: value.browser,
          page: value.page,
          install,
          via: 'app',
          screenshot,
          addressHash,
        }, at)
        return { status: 201, body: { ok: true, id: doc._id } }
      } catch (error) {
        if (error instanceof FeedbackError && error.status === 400) return fail(error.fields || { screenshot: error.message })
        throw error
      }
    },

    // ---------------------------------------------------------------- Admin > Feedback

    async list(userId, { status = null, q = '', tag = null, source = null, limit = ADMIN_PAGE } = {}) {
      await mustAdmin(userId)
      const filter = {
        status: STATUSES.includes(status) ? status : null,
        q: oneLine(q).slice(0, 200),
        tag: tag ? cleanTags([tag])[0] || null : null,
        source: SOURCES.includes(source) ? source : null,
        limit: Math.max(1, Math.min(ADMIN_MAX, Number.parseInt(limit, 10) || ADMIN_PAGE)),
      }
      const rows = await store.list(filter)
      return { items: rows.map((row) => itemView(row)), counts: await counts() }
    },

    async counts(userId) {
      await mustAdmin(userId)
      return counts()
    },

    async digest(userId) {
      await mustAdmin(userId)
      const t = now()
      return weeklyDigest(await store.recent(new Date(t - 14 * DAY), 5), t)
    },

    async get(userId, id) {
      await mustAdmin(userId)
      return itemView(await mustFind(id), { full: true })
    },

    async shot(userId, id) {
      await mustAdmin(userId)
      const row = await mustFind(id)
      if (!row.shotId) return null
      const picture = await shots.get(row.shotId)
      if (!picture) return null
      return { type: 'image/jpeg', data: bytesOf(picture.data).toString('base64') }
    },

    async setStatus(userId, id, status) {
      await mustAdmin(userId)
      if (!STATUSES.includes(status)) throw new FeedbackError(400, 'invalid', `The status is one of ${STATUSES.join(', ')}.`)
      const row = await mustFind(id)
      if (row.status === status) return itemView(row, { full: true })
      const at = new Date(now())
      await store.set(id, { status, statusAt: at, updatedAt: at })
      await record({ scope: 'server', action: 'feedback.statusChanged', actor: { kind: 'person', userId }, details: { to: status } })
      return itemView(await store.get(id), { full: true })
    },

    async setTags(userId, id, tags) {
      await mustAdmin(userId)
      if (!Array.isArray(tags)) throw new FeedbackError(400, 'invalid', 'Tags are a list.')
      await mustFind(id)
      await store.set(id, { tags: cleanTags(tags), updatedAt: new Date(now()) })
      return itemView(await store.get(id), { full: true })
    },

    /** A reply by email: only to someone who ticked "OK to contact me", one item at a time. */
    async reply(userId, id, text) {
      await mustAdmin(userId)
      const row = await mustFind(id)
      if (!row.contact?.email) throw new FeedbackError(409, 'no_contact', 'This person did not ask to be contacted, so there is no one to reply to.')
      if (!mail?.available()) throw new FeedbackError(501, 'mail_off', 'This server sends no email. Set up email to reply.')
      const body = typeof text === 'string' ? text.replace(/\r\n?/g, '\n').trim() : ''
      if (!body || body.length > LIMITS.reply) throw new FeedbackError(400, 'invalid', `Write a reply of at most ${LIMITS.reply} characters.`)
      // Their words are quoted back only to their account's own address: an address typed in is not
      // checked, so a reply to it never carries what was written.
      const message = replyMail({ excerpt: row.contact.verified === true ? excerpt(row.text, 300) : null, reply: body, source: row.source })
      await mail.send({ to: row.contact.email, subject: message.subject, html: message.html, text: message.text })
      const at = new Date(now())
      await store.pushReply(id, { at, by: userId, text: body, mailed: true }, { updatedAt: at })
      await record({ scope: 'server', action: 'feedback.replied', actor: { kind: 'person', userId } })
      return itemView(await store.get(id), { full: true })
    },

    async remove(userId, id) {
      await mustAdmin(userId)
      const row = await mustFind(id)
      if (row.shotId) await shots.remove(row.shotId)
      await store.remove(id)
      await record({ scope: 'server', action: 'feedback.deleted', actor: { kind: 'person', userId } })
      return { removed: true }
    },

    /** Deletes items and screenshots past their keep-until date. → { items, shots } */
    async sweep() {
      const at = new Date(now())
      return { items: await store.removeExpired(at), shots: await shots.removeExpired(at) }
    },

    /** An account was deleted: its feedback and screenshots go too. → how many items. */
    async removeOfUser(userId) {
      if (typeof userId !== 'string' || !userId) return 0
      const { removed, shotIds } = await store.removeOfUser(userId)
      for (const shotId of shotIds) await shots.remove(shotId)
      return removed
    },
  }
}

/** What a self-hosted server sends to Slatebox Cloud for one item, before the install's proof. */
export function relayPayload(value, app = {}) {
  return {
    v: INTAKE_VERSION,
    kind: KINDS.includes(value.kind) ? value.kind : null,
    text: value.text,
    contact: value.email ? { email: value.email } : null,
    screenshot: value.screenshot ? { type: 'image/jpeg', data: value.screenshot.data } : null,
    app: { version: String(app.version || 'unknown'), build: String(app.build || 'unknown'), edition: 'selfhost' },
    browser: value.browser,
    page: value.page,
    install: null,
  }
}
