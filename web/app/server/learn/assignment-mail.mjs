// The email a course assignment sends (Slatebox Learn): when a manager assigns a course to an email address
// (learn.assign with email), the address gets one plain invite through the app's mail path, with a link to the course
// and a link to stop course emails or say "this is not me". Free for everyone (MIT).
//
// When no email goes (reason, in the order checked):
//   off             the server turned course emails off (settings.learn.assignmentMail false), or sends no mail
//   unconfirmed-assigner  on Slatebox Cloud, the person assigning has not confirmed their own email address (a fresh
//                   throwaway account never gets to send mail from us)
//   test-inbox      not production (settings.public.env is not prod or selfhost) and the address is not one of the
//                   server's own test inboxes (settings.learn.testInboxes: addresses, or @domain): TEST never mails a
//                   real person
//   k12-teacher     the person assigning is a K-12 teacher (users.education.track k12): their learners are classroom
//                   students, who may be under 13
//   k12-address     the address is at a K-12 school (server/education/domains.mjs academicDomainOf)
//   student-address the address looks like a student's (domains.mjs studentSignal)
//   opted-out       the address chose Stop course emails or This is not me
//   already-sent    this course was already emailed to this address
//   busy-assigner   the person assigning sent ASSIGNMENT_MAIL_LIMITS.perAssignerHour in the last hour, or perAssignerDay in a day
//   busy-address    the address got ASSIGNMENT_MAIL_LIMITS.perAddressDay course emails in a day
// Re-assigning (a new due date) never sends again. The email goes to the address exactly as assigned (lowercase, a
// +tag kept: the invitation is for that address); opt-outs and limits count by its normal form (no +tag).
//
// The stop page: GET and POST /course-mail/<token> (no account). The token is random and kept only as its hash. The
// page shows two buttons; POST with choice=stop or choice=not-me (or the List-Unsubscribe one-click body) records the
// choice. This is not me also takes back that course's pending assignment and project invitation for the address.
// Pure: the stores, the sender and the clock are passed in (server/learn/meteor.js gives the real ones; the tests fakes).
import { requestBucket } from '../metering/client-address.mjs'
import { noteRefusal } from '../limit-refusals.mjs'
import { createHash, randomBytes } from 'node:crypto'
import { renderEmail } from '../email/templates.mjs'
import { academicDomainOf, normalizeEmail, studentSignal } from '../education/domains.mjs'

export const ASSIGNMENT_MAIL_LIMITS = Object.freeze({ perAssignerHour: 20, perAssignerDay: 100, perAddressDay: 3, keepDays: 365 })
export const COURSE_MAIL_ROUTE = '/course-mail/:token'
export const COURSE_MAIL_BODY_BYTES = 2 * 1024
const HOUR = 3_600_000
const DAY = 24 * HOUR
const TOKEN = /^[A-Za-z0-9_-]{43}$/

// The same form domains.mjs keeps (lowercase, no +tag), so one person's address is one opt-out.
export const addressKey = (email) => normalizeEmail(email)?.address ?? null
export const addressHash = (email) => createHash('sha256').update(`slatebox-course-mail:${addressKey(email) ?? ''}`).digest('hex')
export const tokenHash = (token) => createHash('sha256').update(String(token)).digest('hex')
export const newMailToken = (bytes = randomBytes(32)) => Buffer.from(bytes).toString('base64url')
export const isMailToken = (token) => TOKEN.test(String(token || ''))

// one line, no control characters, capped (a subject with a line break in it is two headers)
const oneLine = (value, max) => Array.from(String(value ?? '')).map((c) => (c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 ? ' ' : c)).join('').replace(/\s+/g, ' ').trim().slice(0, max)

/** Whether this server mails anyone at all, and whether this address may get mail here: settings → reason | null. */
export function serverMailBlock({ settings = {}, mailAvailable = false, email }) {
  if (settings?.learn?.assignmentMail === false || !mailAvailable) return 'off'
  const env = settings?.public?.env
  if (env === 'prod' || env === 'selfhost') return null
  const address = addressKey(email)
  const inboxes = Array.isArray(settings?.learn?.testInboxes) ? settings.learn.testInboxes.map((entry) => String(entry).trim().toLowerCase()).filter(Boolean) : []
  const ours = address && inboxes.some((entry) => (entry.startsWith('@') ? address.endsWith(entry) : entry === address))
  return ours ? null : 'test-inbox'
}

/** Whether a classroom rule keeps this email from going: the person assigning, the address → reason | null. */
export function classroomMailBlock({ assigner = null, email, lists = {} }) {
  if (assigner?.education?.track === 'k12') return 'k12-teacher'
  if (academicDomainOf(email, lists).track === 'k12') return 'k12-address'
  if (studentSignal(email, lists)) return 'student-address'
  return null
}

/** The invite's words: { subject, preheader, html, text }. */
export function courseAssignedMail({ courseTitle, assignerName, dueAt = null, url, stopUrl, logoUrl }) {
  const course = oneLine(courseTitle || 'a course', 80) || 'a course'
  const who = oneLine(assignerName, 60)
  const due = dueAt ? new Date(dueAt).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }) : null
  return renderEmail({
    subject: `You've been asked to take "${course}" on Slatebox`,
    preheader: `${who || 'Someone'} assigned you the course "${course}"${due ? `, due ${due}` : ''}.`,
    headline: `Take "${course}"`,
    paragraphs: [
      `${who || 'Someone on Slatebox'} assigned you the course "${course}"${due ? `. It is due ${due}` : ''}.`,
      'Open it with this email address. If you are new to Slatebox, make a free account with this address and the course is waiting for you.',
    ],
    cta: { label: 'Open the course', shortLabel: 'Open the course', url, textLabel: 'Open the course' },
    after: [['Not you, or want no more course emails? ', { href: stopUrl, label: 'Stop course emails or tell us this is not you' }, '.']],
    reason: 'You got this email because someone assigned this address a course on Slatebox. Slatebox sends one email per course.',
    logoUrl,
  })
}

/**
 * deps:
 *   afterAssign's assigner: { _id, name, education?, unconfirmed? }   unconfirmed: on Cloud, no confirmed email address
 *   sent       { insert(row), byToken(hash) → row | null, count({ by } | { addressHash } | { addressHash, projectId }, since) → n,
 *                remove({ addressHash, projectId }) }
 *   optOuts    { has(addressHash) → bool, add(addressHash, { at, notMe }) }
 *   send({ to, subject, text, html, headers })       one email (the app's Email.sendAsync)
 *   serverBlock(email) → reason | null                serverMailBlock with the server's settings
 *   classroomBlock({ assigner, email }) → reason | null   classroomMailBlock with Admin › Education's lists
 *   forget({ projectId, email })                      This is not me: the course's pending assignment and invitation for the address
 *   appOrigin() → https://…   logoUrl() → the email logo   now()   newToken()
 */
export function createAssignmentMail({ sent, optOuts, send, serverBlock, classroomBlock = async () => null, forget = async () => {}, appOrigin, logoUrl = () => undefined, now = Date.now, newToken = () => newMailToken(), limits = ASSIGNMENT_MAIL_LIMITS, log = console }) {
  const origin = () => String(appOrigin() || '').replace(/\/+$/, '')

  async function blocked({ assigner, email, projectId, at }) {
    const server = await serverBlock(email)
    if (server) return server
    if (assigner.unconfirmed) return 'unconfirmed-assigner'
    const classroom = await classroomBlock({ assigner, email })
    if (classroom) return classroom
    const hash = addressHash(email)
    if (await optOuts.has(hash)) return 'opted-out'
    if (await sent.count({ addressHash: hash, projectId }, 0)) return 'already-sent'
    if (await sent.count({ by: assigner._id }, at - HOUR) >= limits.perAssignerHour) return 'busy-assigner'
    if (await sent.count({ by: assigner._id }, at - DAY) >= limits.perAssignerDay) return 'busy-assigner'
    if (await sent.count({ addressHash: hash }, at - DAY) >= limits.perAddressDay) return 'busy-address'
    return null
  }

  return {
    /**
     * After learn.assign: a new assignment to an email address gets its one invite. Never throws (the assignment
     * stands either way). → { emailed: boolean, reason: string | null }
     */
    async afterAssign({ assigner, drive, email, dueAt = null, updated = false }) {
      if (!email || updated || !assigner?._id || !drive?._id) return { emailed: false, reason: updated ? 'already-sent' : null }
      // the address as assigned (assignments.mjs keeps it lowercase and trimmed): the invitation and the forget are for it
      const to = String(email).trim().toLowerCase()
      if (!addressKey(to)) return { emailed: false, reason: 'off' }
      try {
        const at = now()
        const reason = await blocked({ assigner, email: to, projectId: drive._id, at })
        if (reason) return { emailed: false, reason }
        const token = newToken()
        const stopUrl = `${origin()}/course-mail/${token}`
        const mail = courseAssignedMail({
          courseTitle: drive.course?.title, assignerName: assigner.name, dueAt,
          url: `${origin()}/projects/${encodeURIComponent(drive._id)}?tab=course`, stopUrl, logoUrl: logoUrl(),
        })
        // recorded first, so a failed send still counts toward the limits and is never retried into a flood
        await sent.insert({ _id: tokenHash(token), projectId: drive._id, email: to, addressHash: addressHash(to), by: assigner._id, at: new Date(at), expireAt: new Date(at + limits.keepDays * DAY) })
        await send({
          to, subject: mail.subject, text: mail.text, html: mail.html,
          headers: { 'List-Unsubscribe': `<${stopUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
        })
        return { emailed: true, reason: null }
      } catch (error) {
        log.error?.('[learn] course email', error?.message)
        return { emailed: false, reason: 'failed' }
      }
    },

    /** The stop page's row for a token: { courseTitle?, stopped } | null (unknown, malformed or expired). */
    async page(token) {
      if (!isMailToken(token)) return null
      const row = await sent.byToken(tokenHash(token))
      if (!row) return null
      return { stopped: await optOuts.has(row.addressHash) }
    },

    /** Stop course emails (choice 'stop') or This is not me ('not-me'). → { ok, choice } | null for an unknown token. */
    async stop(token, choice) {
      if (!isMailToken(token)) return null
      const row = await sent.byToken(tokenHash(token))
      if (!row) return null
      const notMe = choice === 'not-me'
      await optOuts.add(row.addressHash, { at: new Date(now()), notMe })
      if (notMe) await forget({ projectId: row.projectId, email: row.email })
      return { ok: true, choice: notMe ? 'not-me' : 'stop' }
    },
  }
}

// ---------- the stop page ----------

export const PAGE_HEADERS = Object.freeze({
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'X-Robots-Tag': 'noindex, nofollow',
})

export const STOP_WORDS = Object.freeze({
  title: 'Slatebox course emails',
  pick: 'Someone assigned this address a course on Slatebox. Choose what you want.',
  stop: 'Stop course emails',
  notMe: 'This is not me',
  notMeHint: 'Takes back the course invitation sent to this address, and stops course emails.',
  stopped: 'Done. This address gets no more course emails from Slatebox.',
  notMeDone: 'Done. The invitation is taken back, and this address gets no more course emails from Slatebox.',
  already: 'This address already gets no course emails from Slatebox. You can still say this is not you.',
  gone: 'This link does not work any more. If you keep getting course emails, reply to one of them.',
  limited: 'Too many tries. Wait a minute and try again.',
})

const escapeHtml = (value) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

/** The page: state 'pick' | 'stopped' | 'not-me' | 'gone' | 'limited'. Plain HTML, no script. */
export function stopPage({ state, already = false }) {
  const message = state === 'pick' ? (already ? STOP_WORDS.already : STOP_WORDS.pick)
    : state === 'stopped' ? STOP_WORDS.stopped
      : state === 'not-me' ? STOP_WORDS.notMeDone
        : state === 'limited' ? STOP_WORDS.limited : STOP_WORDS.gone
  const buttons = state === 'pick'
    ? `<form method="post"><p>${already ? '' : `<button type="submit" name="choice" value="stop">${STOP_WORDS.stop}</button> `}<button type="submit" name="choice" value="not-me">${STOP_WORDS.notMe}</button></p><p class="hint">${STOP_WORDS.notMeHint}</p></form>`
    : ''
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${STOP_WORDS.title}</title>
<style>body{margin:0;background:#f8f7ef;color:#213d32;font-family:Manrope,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif}main{max-width:520px;margin:48px auto;padding:24px 28px;background:#fffef8;border:1px solid #d3d7c9;border-radius:12px}h1{font-size:22px;margin:0 0 12px}p{font-size:15px;line-height:24px}button{font:inherit;font-weight:700;padding:10px 16px;border-radius:8px;border:1px solid #254b3b;background:#254b3b;color:#fff;cursor:pointer;margin:4px 8px 4px 0}button[value="not-me"]{background:#fffef8;color:#254b3b}.hint{font-size:13px;color:#53685b}</style></head>
<body><main><h1>${STOP_WORDS.title}</h1><p data-course-mail="${escapeHtml(state)}">${escapeHtml(message)}</p>${buttons}</main></body></html>`
}

// The choice in a POST body (application/x-www-form-urlencoded): choice=stop|not-me, or a mail client's one-click
// List-Unsubscribe=One-Click (RFC 8058), which is a stop.
export function pickedChoice(raw) {
  const form = new URLSearchParams(String(raw || ''))
  const choice = form.get('choice')
  if (choice === 'stop' || choice === 'not-me') return choice
  if (form.get('List-Unsubscribe') === 'One-Click') return 'stop'
  return null
}

function readBody(req, limit) {
  if (typeof req.body === 'string') return Promise.resolve(req.body)
  if (req.body && typeof req.body === 'object' && !(req.body instanceof Uint8Array) && Object.keys(req.body).length) return Promise.resolve(new URLSearchParams(req.body).toString())
  // a body parser already read the stream (body-parser marks it _body): nothing more will come
  if (req._body || req.readableEnded) return Promise.resolve('')
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) {
        reject(Object.assign(new Error('too large'), { status: 413 }))
        req.destroy?.()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

// A small limit per caller address for the page (no account): limit tries in windowMs.
export function createPageLimit({ limit = 30, windowMs = 60_000, now = Date.now } = {}) {
  const seen = new Map()
  return (key) => {
    const at = now()
    const row = seen.get(key)
    if (!row || at - row.start >= windowMs) {
      // oldest first: clearing it all would reset every limit
      seen.delete(key)
      while (seen.size >= 10_000) seen.delete(seen.keys().next().value)
      seen.set(key, { start: at, n: 1 })
      return true
    }
    row.n += 1
    return row.n <= limit
  }
}

/** The page's handlers: [{ method, path, handler }]. mail() → createAssignmentMail's service (null before start). */
export function courseMailRoutes({ mail, addressOf = requestBucket, now = Date.now } = {}) {
  // 30 a minute from one address, and 600 from everyone (a mail scanner opens every link it is sent)
  const own = createPageLimit({ now })
  const everyone = createPageLimit({ limit: 600, now })
  const take = (key) => own(key) && everyone('everyone')
  const answer = (res, status, html) => {
    res.statusCode = status
    for (const [name, value] of Object.entries(PAGE_HEADERS)) res.setHeader(name, value)
    res.end(html)
  }
  async function handle(req, res, method) {
    if (!take(addressOf(req))) {
      noteRefusal('course mail page')
      res.setHeader('Retry-After', '60')
      return answer(res, 429, stopPage({ state: 'limited' }))
    }
    const service = mail()
    const token = String(req.params?.token || '')
    if (!service) return answer(res, 503, stopPage({ state: 'gone' }))
    const here = await service.page(token)
    if (!here) return answer(res, 404, stopPage({ state: 'gone' }))
    if (method === 'GET') return answer(res, 200, stopPage({ state: 'pick', already: here.stopped }))
    let raw
    try {
      raw = await readBody(req, COURSE_MAIL_BODY_BYTES)
    } catch (error) {
      return answer(res, error?.status === 413 ? 413 : 400, stopPage({ state: 'pick', already: here.stopped }))
    }
    const choice = pickedChoice(raw)
    if (!choice) return answer(res, 400, stopPage({ state: 'pick', already: here.stopped }))
    const done = await service.stop(token, choice)
    if (!done) return answer(res, 404, stopPage({ state: 'gone' }))
    return answer(res, 200, stopPage({ state: done.choice === 'not-me' ? 'not-me' : 'stopped' }))
  }
  const handler = (method) => async (req, res) => {
    try {
      await handle(req, res, method)
    } catch (error) {
      console.warn('[learn] course email page', error?.message) // eslint-disable-line no-console
      if (!res.headersSent) answer(res, 500, stopPage({ state: 'gone' }))
    }
  }
  return [
    { method: 'GET', path: COURSE_MAIL_ROUTE, handler: handler('GET') },
    { method: 'POST', path: COURSE_MAIL_ROUTE, handler: handler('POST') },
  ]
}
