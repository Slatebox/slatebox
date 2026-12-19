// Install registrations (Slatebox Cloud only): the people who chose, at the end of `npx slatebox
// install`, to tell Slatebox who they are. Opt-in only: an install that did not opt in sends no
// registration, and a self-hosted server never sends one itself (only the installer does, once at the
// install and once at each `slatebox upgrade` while opted in). The anonymous install count, with no
// email or name and off with --no-telemetry, is apart: pings-core.mjs. So is feedback a person
// chooses to send to Slatebox (server/feedback/relay.mjs); admins can turn that off.
//
// What a registration holds, and nothing more:
//   installId   a random id the installer made (a UUID), not derived from the computer
//   email       the address the person typed
//   company     optional, as typed
//   version     the installer's version (slatebox X.Y.Z)
//   method      how it was installed: local (Docker here), ssh (Docker on a server), k8s
//   os, arch    the computer that ran the installer (process.platform, process.arch)
//   teamSize    the install size chosen: small, team, large, or custom
//   createdAt, updatedAt, lastSeenAt, upgrades (how many upgrades reported)
//   confirmedAt null until the owner of the email presses Confirm on the page the confirmation
//               email links to; only confirmed registrations are counted, listed or ever emailed
//               about releases. Anyone can type any address, so one still unconfirmed
//               CONFIRM_DAYS after the email was sent (confirmAskedAt) is deleted. A row from before
//               confirmation existed has no confirmedAt: it is asked at its next upgrade.
// No IP address, host name, team address or anything about the slates is stored.
//
// Removal: the installer gets a removal token at registration (removeToken). It is an HMAC of the
// install id under a key only Slatebox Cloud holds, so the same link can go in any email Slatebox
// sends to a registration (removalLink: that link is the unsubscribe link), without storing a
// token. `slatebox register --off`, Admin > Registration on the self-hosted server (from the
// admin's browser), the link, and Cloud Admin > Installs all delete the row at once.
//
// Retention: a registration with no contact (install or upgrade) for RETENTION_DAYS is deleted, and
// one never confirmed is deleted CONFIRM_DAYS after it was made.
//
// Pure: the Meteor glue (registrations-meteor.js) hands in the store, the key and the clock; the
// tests hand in fakes.
import { requestBucket } from '../metering/client-address.mjs'
import { createAddressLimit } from '../address-limit.mjs'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { proofMessage } from '../../imports/api/common/feedback.mjs'

export const RETENTION_DAYS = 730
export const RETENTION_MS = RETENTION_DAYS * 86_400_000
export const API_PATH = '/api/v1/install-registrations'
export const REMOVE_PAGE = '/installs/remove'
export const CONFIRM_PAGE = '/installs/confirm'
export const CONFIRM_DAYS = 7
export const METHODS = Object.freeze(['local', 'ssh', 'k8s'])
export const TEAM_SIZES = Object.freeze(['small', 'team', 'large', 'custom'])
export const OSES = Object.freeze(['linux', 'darwin', 'win32', 'freebsd', 'openbsd', 'netbsd', 'sunos', 'aix', 'android', 'other'])
export const ADMIN_ROWS = 500
// Each address may register this many installs an hour, and update or remove this many.
export const REGISTER_PER_HOUR = 10
export const CHANGE_PER_HOUR = 60
// every address together, in one server process (each registration sends an email); from a third of it on, only an
// address's first (address-limit.mjs busy), so a few callers never close registration for the rest
export const REGISTER_PER_HOUR_EVERYONE = 360
export const CHANGE_PER_HOUR_EVERYONE = 1800

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/
const VERSION = /^[0-9A-Za-z.+-]{1,40}$/
const ARCH = /^[a-z0-9_]{1,16}$/
const TOKEN = /^[A-Za-z0-9_-]{43}$/

export class RegistrationError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}
const bad = (field, message) => new RegistrationError(400, 'invalid_request', `${field}: ${message}`)

// Letters, numbers, spaces and ordinary punctuation; no control characters or markup.
const clean = (value) => String(value).normalize('NFC').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim()

export const isInstallId = (id) => typeof id === 'string' && UUID.test(id)

/** The fields an installer sends, checked. → { installId?, email, company, version, method, os, arch, teamSize } */
export function readFields(body, { requireEmail = true } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new RegistrationError(400, 'invalid_request', 'Send the fields as one JSON object.')
  const allowed = new Set(['installId', 'email', 'company', 'version', 'method', 'os', 'arch', 'teamSize'])
  for (const key of Object.keys(body)) if (!allowed.has(key)) throw bad(key, 'is not a field Slatebox takes.')
  const out = {}
  if (body.email !== undefined || requireEmail) {
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    if (!EMAIL.test(email) || email.length > 254) throw bad('email', 'enter an email address, like you@example.com.')
    out.email = email
  }
  if (body.company !== undefined && body.company !== null) {
    if (typeof body.company !== 'string') throw bad('company', 'is text.')
    const company = clean(body.company)
    if (company.length > 120) throw bad('company', 'use at most 120 characters.')
    out.company = company
  }
  if (typeof body.version !== 'string' || !VERSION.test(body.version)) throw bad('version', 'is the installer version, like 0.4.0.')
  out.version = body.version
  if (!METHODS.includes(body.method)) throw bad('method', `is one of ${METHODS.join(', ')}.`)
  out.method = body.method
  out.os = OSES.includes(body.os) ? body.os : 'other'
  if (typeof body.arch !== 'string' || !ARCH.test(body.arch)) throw bad('arch', 'is the processor type, like x64 or arm64.')
  out.arch = body.arch
  out.teamSize = TEAM_SIZES.includes(body.teamSize) ? body.teamSize : 'custom'
  return out
}

/** A small fixed-window counter per address. */
export function createLimiter({ limit, windowMs = 3_600_000, now = Date.now, max = 10_000 }) {
  const seen = new Map()
  const take = (key) => {
    const t = now()
    const k = String(key || 'unknown')
    let entry = seen.get(k)
    if (!entry || t - entry.start >= windowMs) {
      if (seen.size >= max) for (const [name, old] of seen) if (t - old.start >= windowMs) seen.delete(name)
      entry = { start: t, count: 0 }
      seen.set(k, entry)
    }
    entry.count += 1
    return entry.count <= limit
  }
  // undo(key): gives back one counted call (one that never went through, such as a send that could not be delivered).
  return Object.assign(take, {
    undo(key) {
      const entry = seen.get(String(key || 'unknown'))
      if (entry && entry.count > 0) entry.count -= 1
    },
  })
}

/** The confirmation email: who it is to, and the link that confirms. */
export function confirmationMail({ email, link, removeLink }) {
  const text = [
    'Someone registered a self-hosted Slatebox install with this email address.',
    '',
    `If it was you, confirm it here: ${link}`,
    '',
    'Until you confirm, Slatebox sends nothing else to this address, and the registration is deleted after a week.',
    `If it was not you, do nothing, or remove it now: ${removeLink}`,
  ].join('\n')
  return { to: email, subject: 'Confirm your Slatebox install registration', text }
}

/**
 * @param {object} options
 * @param {{ get(id): Promise<object|null>, insert(doc): Promise<void>, update(id, fields): Promise<boolean>,
 *           remove(id): Promise<boolean>, list(limit, filter): Promise<object[]>, count(filter): Promise<number>,
 *           tally(field, filter): Promise<[{ value, count }]>, removeSeenBefore(date): Promise<number>,
 *           removeUnconfirmedBefore(date): Promise<number> }} options.store
 *   filter: { confirmed?: boolean, createdSince?: Date, withCompany?: true }
 * @param {() => Promise<Buffer|string>} options.key   the HMAC key (Slatebox Cloud's own)
 * @param {string|(() => string)} options.origin       this server's address, for removal links
 * @param {(mail: { to, subject, text }) => Promise<void>} [options.mail]   sends the confirmation email
 * @param {(line: string) => void} [options.log]
 * @param {() => number} [options.now]
 */
export function createRegistrations({ store, key, origin, mail = null, log = () => {}, now = Date.now }) {
  const tokenFor = async (installId) => createHmac('sha256', await key()).update(`install-registration:${installId}`).digest('base64url')
  // The confirmation token covers the email too: a link sent to one address never confirms another.
  const confirmTokenFor = async (installId, email) => createHmac('sha256', await key()).update(`install-registration-confirm:${installId}:${email}`).digest('base64url')
  const confirmOk = async (installId, email, token) => {
    if (typeof token !== 'string' || !TOKEN.test(token) || !email) return false
    const want = Buffer.from(await confirmTokenFor(installId, email))
    const got = Buffer.from(token)
    return want.length === got.length && timingSafeEqual(want, got)
  }
  const tokenOk = async (installId, token) => {
    if (typeof token !== 'string' || !TOKEN.test(token)) return false
    const want = Buffer.from(await tokenFor(installId))
    const got = Buffer.from(token)
    return want.length === got.length && timingSafeEqual(want, got)
  }
  const base = () => String(typeof origin === 'function' ? origin() : origin).replace(/\/$/, '')
  const link = (installId, token) => `${base()}${REMOVE_PAGE}/${installId}?t=${token}`
  // One confirmation email for a new address. Never fails the registration: an address that gets
  // no email is never confirmed, and leaves after CONFIRM_DAYS.
  const askToConfirm = async (installId, email) => {
    if (!mail) return 'unavailable'
    try {
      const confirmLink = `${base()}${CONFIRM_PAGE}/${installId}?t=${await confirmTokenFor(installId, email)}`
      await mail(confirmationMail({ email, link: confirmLink, removeLink: link(installId, await tokenFor(installId)) }))
      return 'sent'
    } catch (error) {
      log(`[install-registrations] confirmation email not sent: ${error?.name || 'Error'}`)
      return 'failed'
    }
  }
  const removalLink = async (installId) => link(installId, await tokenFor(installId))
  /** The confirmation link's token, for the registration's current email. */
  const confirmTokenOk = async (installId, token) => {
    if (!isInstallId(installId)) return false
    const row = await store.get(installId)
    return Boolean(row) && (await confirmOk(installId, row.email, token))
  }
  const mustOwn = async (installId, token) => {
    if (!isInstallId(installId)) throw new RegistrationError(404, 'not_found', 'There is no such registration.')
    if (!(await tokenOk(installId, token))) throw new RegistrationError(401, 'unauthorized', 'This removal token is not valid for that registration.')
  }

  // Feedback from a registered install (server/feedback/intake.mjs): the install signs what it sends
  // with its removal token, which Slatebox Cloud works out again from the install id. No token is
  // stored or sent. Only a registration that is here and confirmed (its owner pressed Confirm in the
  // email) counts: a token handed back to a new, unconfirmed registration, or one whose registration
  // was removed, proves nothing.
  const proofOk = async (installId, ts, textSha256, proof) => {
    if (!isInstallId(installId) || !Number.isFinite(ts) || typeof textSha256 !== 'string' || !/^[0-9a-f]{64}$/.test(textSha256)) return false
    if (typeof proof !== 'string' || !TOKEN.test(proof)) return false
    const row = await store.get(installId)
    if (!row?.confirmedAt) return false
    const want = Buffer.from(createHmac('sha256', await tokenFor(installId)).update(proofMessage(installId, ts, textSha256)).digest('base64url'))
    const got = Buffer.from(proof)
    return want.length === got.length && timingSafeEqual(want, got)
  }

  return {
    tokenOk,
    proofOk,
    removalLink,

    /** A new registration. The installer sends a fresh installId; a known one needs its token. */
    async register(body, { token } = {}) {
      const fields = readFields(body)
      if (!isInstallId(body.installId)) throw bad('installId', 'is a random UUID the installer makes.')
      const { installId } = body
      const t = new Date(now())
      const existing = await store.get(installId)
      let confirmation = 'confirmed'
      if (existing) {
        if (!(await tokenOk(installId, token))) throw new RegistrationError(409, 'exists', 'This install is registered already. Send its removal token to change it.')
        // A new address is confirmed again; the company is what was sent (none clears it).
        const changed = existing.email !== fields.email
        await store.update(installId, { ...fields, company: fields.company ?? '', updatedAt: t, lastSeenAt: t, ...(changed && { confirmedAt: null, confirmAskedAt: t }) })
        if (changed || !existing.confirmedAt) confirmation = await askToConfirm(installId, fields.email)
      } else {
        await store.insert({ _id: installId, ...fields, company: fields.company || '', createdAt: t, updatedAt: t, lastSeenAt: t, upgrades: 0, confirmedAt: null, confirmAskedAt: t })
        confirmation = await askToConfirm(installId, fields.email)
      }
      const removeToken = await tokenFor(installId)
      return { status: existing ? 200 : 201, body: { installId, registered: true, confirmation, removeToken, removeUrl: link(installId, removeToken), retentionDays: RETENTION_DAYS, confirmDays: CONFIRM_DAYS } }
    },

    /** `slatebox upgrade` while opted in: the new version, and the rest as the installer sees it now. */
    async update(installId, token, body) {
      await mustOwn(installId, token)
      const fields = readFields(body, { requireEmail: false })
      const existing = await store.get(installId)
      if (!existing) throw new RegistrationError(404, 'not_found', 'There is no such registration. It was removed, or deleted after two years without contact.')
      const t = new Date(now())
      // A registration from before confirmation existed (no confirmedAt) is asked to confirm now,
      // at its owner's own upgrade, once.
      const legacy = !Object.hasOwn(existing, 'confirmedAt')
      // The company is what the installer sends now: left out, it is cleared.
      await store.update(installId, { ...fields, company: fields.company ?? '', updatedAt: t, lastSeenAt: t, upgrades: (existing.upgrades || 0) + 1, ...(legacy && { confirmedAt: null, confirmAskedAt: t }) })
      const confirmation = legacy ? await askToConfirm(installId, existing.email) : existing.confirmedAt ? 'confirmed' : 'waiting'
      return { status: 200, body: { installId, registered: true, confirmation } }
    },

    confirmTokenOk,

    /** The owner of the email pressed Confirm. → { confirmed: true } */
    async confirm(installId, token) {
      if (!(await confirmTokenOk(installId, token))) throw new RegistrationError(404, 'not_found', 'This confirmation link does not work.')
      const row = await store.get(installId)
      if (!row.confirmedAt) await store.update(installId, { confirmedAt: new Date(now()) })
      return { confirmed: true }
    },

    /** Removal by the token holder. Removing one already gone is fine (204 either way). */
    async remove(installId, token) {
      await mustOwn(installId, token)
      await store.remove(installId)
      return { status: 204 }
    },

    /** Cloud Admin > Installs: removal by an administrator of Slatebox Cloud. */
    async adminRemove(installId) {
      if (!isInstallId(installId)) throw new RegistrationError(404, 'not_found', 'There is no such registration.')
      return { removed: await store.remove(installId) }
    },

    /**
     * Deletes registrations with no contact for RETENTION_DAYS, and those never confirmed
     * CONFIRM_DAYS after they were made. → how many.
     */
    async prune() {
      const old = await store.removeSeenBefore(new Date(now() - RETENTION_MS))
      const unconfirmed = await store.removeUnconfirmedBefore(new Date(now() - CONFIRM_DAYS * 86_400_000))
      return old + unconfirmed
    },

    /**
     * The admin view: counts over every confirmed registration (from the store, not from the rows
     * shown), how many wait for confirmation, then the newest confirmed rows (at most ADMIN_ROWS).
     */
    async view() {
      const t = now()
      const confirmed = { confirmed: true }
      const since = (days) => new Date(t - days * 86_400_000)
      const order = (list) => [...list].sort((a, b) => b.count - a.count || String(a.value).localeCompare(String(b.value)))
      const [rows, total, unconfirmed, last7, last30, withCompany, byMethod, byVersion, byTeamSize, byOs] = await Promise.all([
        store.list(ADMIN_ROWS, confirmed),
        store.count(confirmed),
        store.count({ confirmed: false }),
        store.count({ ...confirmed, createdSince: since(7) }),
        store.count({ ...confirmed, createdSince: since(30) }),
        store.count({ ...confirmed, withCompany: true }),
        store.tally('method', confirmed),
        store.tally('version', confirmed),
        store.tally('teamSize', confirmed),
        store.tally('os', confirmed),
      ])
      return {
        on: true,
        total,
        unconfirmed,
        shown: rows.length,
        last7,
        last30,
        withCompany,
        byMethod: order(byMethod),
        byVersion: order(byVersion),
        byTeamSize: order(byTeamSize),
        byOs: order(byOs),
        retentionDays: RETENTION_DAYS,
        confirmDays: CONFIRM_DAYS,
        rows: rows.map((r) => ({
          installId: r._id, email: r.email, company: r.company || '', version: r.version, method: r.method, os: r.os, arch: r.arch,
          teamSize: r.teamSize, createdAt: r.createdAt, lastSeenAt: r.lastSeenAt, upgrades: r.upgrades || 0, confirmedAt: r.confirmedAt || null,
        })),
      }
    },
  }
}

// ------------------------------------------------------------------ HTTP

const json = (res, status, body) => {
  res.statusCode = status
  res.setHeader('Cache-Control', 'no-store')
  if (body === undefined) return res.end()
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  return res.end(JSON.stringify(body))
}
const fail = (res, status, code, message) => json(res, status, { error: { code, message } })
// A self-hosted admin's browser removes its server's registration from Admin > Registration (no
// cookies: the token is the only credential), so every route answers any origin.
const cors = (res) => {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'POST, PUT, DELETE')
  res.setHeader('Access-Control-Allow-Headers', 'authorization, content-type')
  res.setHeader('Access-Control-Max-Age', '600')
}
const bearer = (req) => /^Bearer\s+(\S+)$/i.exec(req.headers?.authorization || '')?.[1] || null

export function readBody(req, { limit = 4096, type = 'json' } = {}) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    const stop = (status, code, message) => reject(new RegistrationError(status, code, message))
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) {
        stop(413, 'payload_too_large', 'The request body is too large.')
        req.destroy?.()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8')
      if (type === 'form') return resolve(Object.fromEntries(new URLSearchParams(text)))
      if (!text) return resolve({})
      try {
        resolve(JSON.parse(text))
      } catch {
        stop(400, 'invalid_json', 'The request body is not valid JSON.')
      }
    })
    req.on('error', reject)
  })
}

const escape = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
export function removePage({ title, lines = [], form = null }) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${escape(title)} · Slatebox</title><style>body{font:16px/1.5 system-ui,sans-serif;margin:0;background:#f6f6ef;color:#1d2b24}main{max-width:34rem;margin:12vh auto;padding:2rem;background:#fffef8;border:1px solid #e1e3d6;border-radius:14px}h1{font-size:1.4rem;margin-top:0}button{font:inherit;padding:.55rem 1.1rem;border-radius:8px;border:0;background:#1f5c3f;color:#fff;cursor:pointer}</style></head>
<body><main><h1>${escape(title)}</h1>${lines.map((line) => `<p>${escape(line)}</p>`).join('')}${form ? `<form method="post" action="${escape(form.action)}"><input type="hidden" name="t" value="${escape(form.token)}"><button type="submit">${escape(form.button)}</button></form>` : ''}</main></body></html>`
}
const page = (res, status, html) => {
  res.statusCode = status
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'")
  res.end(html)
}

/**
 * The routes: [{ method, path, handler(req, res) }] in Express's path syntax.
 *   POST   /api/v1/install-registrations              register (the installer, opted in)
 *   PUT    /api/v1/install-registrations/:id          an upgrade's new version (Bearer: removal token)
 *   DELETE /api/v1/install-registrations/:id          remove (Bearer: removal token)
 *   GET    /installs/remove/:id?t=<token>             the removal (unsubscribe) page: one button
 *   POST   /installs/remove/:id                       its form: removes, and says so
 *   GET    /installs/confirm/:id?t=<token>            the confirmation page the email links to: one button
 *   POST   /installs/confirm/:id                      its form: confirms, and says so
 * gate() is checked on every request: off Slatebox Cloud every route is the API's unknown route.
 */
export function registrationRoutes({ gate, service, address = requestBucket, log = () => {}, now = Date.now }) {
  const limiter = (name, perAddress, everyone) => {
    const take = createAddressLimit({ name, perAddress, everyone, busy: everyone / 3, windowMs: 3_600_000, now })
    return (key) => take(key).ok
  }
  const registerLimit = limiter('install registration', REGISTER_PER_HOUR, REGISTER_PER_HOUR_EVERYONE)
  const changeLimit = limiter('install change', CHANGE_PER_HOUR, CHANGE_PER_HOUR_EVERYONE)
  const api = (limiter, fn) => async (req, res) => {
    if (!gate()) return fail(res, 404, 'unknown_route', 'There is no such API route. See /api/v1/openapi.json.')
    cors(res)
    if (!limiter(address(req))) {
      res.setHeader('Retry-After', '3600')
      return fail(res, 429, 'rate_limited', 'Too many requests from this address. Try again in an hour.')
    }
    try {
      const { status, body } = await fn(req)
      return json(res, status, body)
    } catch (error) {
      if (error instanceof RegistrationError) return fail(res, error.status, error.code, error.message)
      log(`[install-registrations] ${req.method} failed: ${error?.name || 'Error'}`)
      return fail(res, 500, 'internal_error', 'The request could not be completed.')
    }
  }
  const preflight = (req, res) => {
    if (!gate()) return fail(res, 404, 'unknown_route', 'There is no such API route. See /api/v1/openapi.json.')
    cors(res)
    res.statusCode = 204
    return res.end()
  }
  const removeHtml = async (req, res, token, confirmed) => {
    if (!gate()) {
      res.statusCode = 404
      return res.end()
    }
    const id = req.params?.id
    if (!changeLimit(address(req))) return page(res, 429, removePage({ title: 'Try again later', lines: ['Too many requests from this address. Try again in an hour.'] }))
    try {
      if (!isInstallId(id) || !(await service().tokenOk(id, token))) {
        return page(res, 404, removePage({ title: 'This link does not work', lines: ['Check that the whole link was copied. You can also run slatebox register --off on the computer that installed Slatebox.'] }))
      }
      if (!confirmed) {
        return page(res, 200, removePage({
          title: 'Remove this install registration?',
          lines: ['Slatebox deletes the email, company and install details sent when this install was registered. Nothing is sent again, and no more email is sent to this address about this install.'],
          form: { action: `${REMOVE_PAGE}/${id}`, token, button: 'Remove it' },
        }))
      }
      await service().remove(id, token)
      return page(res, 200, removePage({ title: 'Removed', lines: ['The registration is deleted. Slatebox keeps no copy.', 'Your server keeps running as before.'] }))
    } catch (error) {
      log(`[install-registrations] removal page failed: ${error?.name || 'Error'}`)
      return page(res, 500, removePage({ title: 'Something went wrong', lines: ['Nothing was removed. Try the link again in a moment.'] }))
    }
  }
  // The confirmation page: a button press (a mail scanner that follows the link confirms nothing).
  const confirmHtml = async (req, res, token, confirmed) => {
    if (!gate()) {
      res.statusCode = 404
      return res.end()
    }
    const id = req.params?.id
    if (!changeLimit(address(req))) return page(res, 429, removePage({ title: 'Try again later', lines: ['Too many requests from this address. Try again in an hour.'] }))
    try {
      if (!(await service().confirmTokenOk(id, token))) {
        return page(res, 404, removePage({ title: 'This link does not work', lines: ['Check that the whole link was copied. A registration not confirmed within a week is deleted; register again with slatebox register.'] }))
      }
      if (!confirmed) {
        return page(res, 200, removePage({
          title: 'Confirm this install registration?',
          lines: ['Confirm that this email address is yours, so Slatebox can tell you about security fixes and new releases of self-hosted Slatebox. You can remove it any time.'],
          form: { action: `${CONFIRM_PAGE}/${id}`, token, button: 'Confirm' },
        }))
      }
      await service().confirm(id, token)
      return page(res, 200, removePage({ title: 'Confirmed', lines: ['Thank you. Remove it any time with slatebox register --off, or the link in any email we send about it.'] }))
    } catch (error) {
      log(`[install-registrations] confirmation page failed: ${error?.name || 'Error'}`)
      return page(res, 500, removePage({ title: 'Something went wrong', lines: ['Nothing changed. Try the link again in a moment.'] }))
    }
  }
  return [
    { method: 'OPTIONS', path: API_PATH, handler: preflight },
    { method: 'GET', path: `${CONFIRM_PAGE}/:id`, handler: (req, res) => confirmHtml(req, res, typeof req.query?.t === 'string' ? req.query.t : '', false) },
    { method: 'POST', path: `${CONFIRM_PAGE}/:id`, handler: async (req, res) => {
      let form = {}
      try { form = await readBody(req, { type: 'form' }) } catch { /* answered as a bad link */ }
      return confirmHtml(req, res, typeof form.t === 'string' ? form.t : '', true)
    } },
    { method: 'OPTIONS', path: `${API_PATH}/:id`, handler: preflight },
    { method: 'POST', path: API_PATH, handler: api(registerLimit, async (req) => service().register(await readBody(req), { token: bearer(req) })) },
    { method: 'PUT', path: `${API_PATH}/:id`, handler: api(changeLimit, async (req) => service().update(req.params?.id, bearer(req), await readBody(req))) },
    { method: 'DELETE', path: `${API_PATH}/:id`, handler: api(changeLimit, async (req) => service().remove(req.params?.id, bearer(req))) },
    { method: 'GET', path: `${REMOVE_PAGE}/:id`, handler: (req, res) => removeHtml(req, res, typeof req.query?.t === 'string' ? req.query.t : '', false) },
    { method: 'POST', path: `${REMOVE_PAGE}/:id`, handler: async (req, res) => {
      let form = {}
      try { form = await readBody(req, { type: 'form' }) } catch { /* answered as a bad link */ }
      return removeHtml(req, res, typeof form.t === 'string' ? form.t : '', true)
    } },
  ]
}
