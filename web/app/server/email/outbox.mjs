// Application mail only. Never archive transport settings, envelope headers, attachments,
// passwords or actionable links. Recipient and message snapshots are sealed separately so
// listing 25 rows never reads or decrypts 25 message bodies.
import { randomBytes } from 'node:crypto'
import { seal, open } from '../metering/vault.mjs'
import { createSignupKeys } from '../growth/signup-keys.mjs'
import { sendFailure } from './send-failure.mjs'

const DAY = 86400000
export const KEEP_DAYS = 90
const uid = () => randomBytes(16).toString('hex')
const validId = value => typeof value === 'string' && /^[a-f0-9]{32}$/.test(value)
const mailboxes = value => (Array.isArray(value) ? value.flatMap(mailboxes) : typeof value === 'object' && value
  ? mailboxes(value.address) : (String(value || '').match(/[^\s<>,;@"()]+@[^\s<>,;@"()]+/g) || []).map(v => v.toLowerCase()))
const unique = values => [...new Set(values)]
const owner = (id, part) => ({ ownerType: 'email-audit', ownerId: id, provider: part })
const asset = /^https:\/\/app\.slatebox\.com\/(?:brand\/email-logo\.png|tips\/[a-z0-9-]+\.(?:gif|jpg|png))$/
const scrub = value => String(value ?? '').replace(/https?:\/\/[^\s<>"']+/gi, url => asset.test(url) ? url : '[link removed]')
  .replace(/\b(?:sk-(?:proj-)?|sb_key_|Bearer\s+)[\w.-]{12,}/gi, '[secret removed]')
const scrubHtml = value => scrub(value)
  .replace(/\s(?:href|action|formaction|srcset|background|on[a-z]+)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
  .replace(/\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)'|[^\s>]+)/gi, (attr, a, b) => asset.test(a || b || '') ? attr : '')

// A mail that asks its person to confirm an address, known by its link, whoever sends it (a new account, a resend, a changed
// address). Kept beside the sealed copy, so how many were sent, arrived and led to a confirmed address is counted unopened.
const confirms = mail => /https:\/\/app\.slatebox\.com\/verify-email\/[\w-]+/.test(String(mail.text ?? ''))

export function snapshot(mail) {
  return { text: scrub(mail.text), html: scrubHtml(mail.html) }
}

export function createOutbox({ rows, reads, master, engagement = async () => new Map(), userOf, addressesOf = async () => [], clock = Date.now, warn = () => {} }) {
  const keys = createSignupKeys(master?.key)
  const hash = address => keys({ emails: [{ address }] })[0]
  const encrypt = (id, part, value) => seal({ master, owner: owner(id, part), plaintext: JSON.stringify(value) })
  const decrypt = (row, part) => JSON.parse(open({ master, owner: owner(row._id, part), cipher: row[part] }))
  const since = () => new Date(clock() - KEEP_DAYS * DAY)

  async function begin(mail) {
    const recipients = unique([mail.to, mail.cc, mail.bcc].flatMap(mailboxes))
    const at = new Date(clock())
    const kind = mail.headers?.['X-Slatebox-Tip'] ? 'tip' : mail.headers?.['X-Slatebox-Welcome'] ? 'welcome' : 'service'
    const message = String(mail.messageId || '').replace(/[<>]/g, '')
    const purpose = kind === 'service' && confirms(mail) ? { purpose: 'confirm' } : {}
    const body = snapshot(mail)
    const docs = await Promise.all(recipients.map(async recipient => {
      const id = uid()
      const userId = await userOf(recipient)
      return { _id: id, at, expires: new Date(+at + KEEP_DAYS * DAY), kind, ...purpose, message, status: 'pending',
        userId: userId || null, recipientKey: hash(recipient),
        summary: encrypt(id, 'summary', { recipient, from: scrub(mail.from?.address || mail.from), subject: scrub(mail.subject) }),
        body: encrypt(id, 'body', body) }
    }))
    if (docs.length) await rows.insertMany(docs)
    return docs
  }

  async function finish(docs, result, error) {
    const accepted = mailboxes(result?.accepted)
    const rejected = mailboxes(result?.rejected)
    await Promise.all(docs.map(row => {
      const { recipient } = decrypt(row, 'summary')
      const status = error || rejected.includes(recipient) ? 'failed' :
        accepted.includes(recipient) ? 'accepted' : result == null || accepted.length ? 'skipped' : 'unconfirmed'
      return rows.updateOne({ _id: row._id, status: 'pending' }, { $set: { status, updated: new Date(clock()), ...(error && { failure: sendFailure(error) }) } })
    }))
  }

  // Use the same transport and all normal Meteor send hooks. Preserve the result or error.
  // Never retry a send on an archive fault. Account recovery cannot depend on audit availability.
  async function send(options, transport) {
    const mail = options.mailComposer?.mail || options
    const required = mail.headers?.['X-Slatebox-Tip'] || mail.headers?.['X-Slatebox-Welcome']
    const outgoing = mail.messageId || options.mailComposer ? options : { ...options, messageId: '<' + uid() + '@slatebox.com>' }
    const docs = await begin(outgoing.mailComposer?.mail || outgoing).catch(() => {
      warn('email archive write unavailable')
      return []
    })
    if (required && !docs.length) throw new Error('Cannot archive campaign email')
    let result
    try {
      result = await transport(outgoing)
    } catch (error) {
      await finish(docs, null, error || true).catch(() => warn('email archive status unavailable'))
      throw error
    }
    await finish(docs, result, false).catch(() => warn('email archive status unavailable'))
    if (required && !mailboxes(result?.accepted).includes(mailboxes(mail.to)[0])) throw new Error('Campaign email not accepted')
    return result
  }

  function describe(row, signals) {
    return { id: row._id, at: row.at, kind: row.kind, status: row.status, updated: row.updated, userId: row.userId,
      ...decrypt(row, 'summary'), ...(signals.has(row._id) && { engagement:signals.get(row._id) }) }
  }

  async function list({ email = '', userId = '', kind = '', status = '', before = null } = {}) {
    const filter = { at: { $gte: since() } }
    if (email) {
      if (typeof email !== 'string' || email.length > 320 || !/^[^\s@]+@[^\s@]+$/.test(email.trim())) throw new Error('Invalid email')
      filter.recipientKey = hash(email.trim().toLowerCase())
    }
    if (userId) {
      if (typeof userId !== 'string' || !/^[\w-]{1,100}$/.test(userId)) throw new Error('Invalid account')
      filter.userId = userId
    }
    if (kind) {
      if (!['service', 'tip', 'welcome'].includes(kind)) throw new Error('Invalid category')
      filter.kind = kind
    }
    if (status) {
      if (!['accepted','failed','pending','skipped','unconfirmed','delivered','bounced','complained','deferred'].includes(status)) throw new Error('Invalid status')
      filter.status = status
    }
    if (before) {
      if (!validId(before.id) || !Number.isSafeInteger(before.at)) throw new Error('Invalid cursor')
      const at = new Date(before.at)
      filter.$or = [{ at: { $lt: at } }, { at, _id: { $lt: before.id } }]
    }
    const found = await rows.find(filter, { projection: { body: 0 } }).sort({ at: -1, _id: -1 }).limit(26).toArray()
    const page = found.slice(0,25)
    const signals = await engagement(page)
    return { items: page.map(row => describe(row, signals)), more: found.length > 25 }
  }

  async function detail(id, adminId) {
    if (!validId(id) || !adminId) return null
    const row = await rows.findOne({ _id: id, at: { $gte: since() } })
    if (!row) return null
    await reads.insertOne({ _id: uid(), adminId, mailId: id, at: new Date(clock()), expires: new Date(clock() + KEEP_DAYS * DAY) })
    return { ...describe(row, await engagement([row])), ...decrypt(row, 'body'), message: row.message }
  }

  // An account goes: the copies linked to it, then those sent to its addresses before there was an account there (an
  // invitation). Called while the account can still be read. A copy linked to another account is never touched.
  async function forget(userId) {
    if (typeof userId !== 'string' || !userId) return
    await rows.deleteMany({ userId })
    const recipientKeys = unique((await addressesOf(userId)).flatMap(mailboxes)).map(hash).filter(Boolean)
    if (recipientKeys.length) await rows.deleteMany({ userId: null, recipientKey: { $in: recipientKeys } })
  }

  async function delivery({ message, recipient, status, at }) {
    if (!['delivered','bounced','complained','deferred'].includes(status) || !message || !recipient || !Number.isFinite(at)) return
    const prior = { deferred: ['pending','accepted','unconfirmed','deferred'], delivered: ['pending','accepted','unconfirmed','deferred'],
      bounced: ['pending','accepted','unconfirmed','deferred'], complained: ['pending','accepted','unconfirmed','deferred','delivered'] }
    await rows.updateOne({ message, recipientKey: hash(recipient), status: { $in: prior[status] }, at: { $gte: since() } },
      { $set: { status, updated: new Date(at) } })
  }
  return { send, list, detail, forget, delivery }
}
