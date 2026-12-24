import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { Email } from 'meteor/email'
import { Mongo } from 'meteor/mongo'
import { WebApp } from 'meteor/webapp'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import { isInstanceAdmin } from '../permissions'
import { cloudOn } from '../cloud-lock-meteor'
import { addRemovalHooks } from '../removal-hooks.mjs'
import { loadMasterKey } from '../metering/vault.mjs'
import { createOutbox, KEEP_DAYS } from './outbox.mjs'
import { tipEngagement } from './tip-engagement.mjs'
import { mailgunEvent } from './mailgun-event.mjs'

const master = loadMasterKey()
const signedKey = process.env.MAILGUN_WEBHOOK_SIGNING_KEY || Meteor.settings.mailGun?.webhookSigningKey
const enabled = () => cloudOn() && Meteor.absoluteUrl() === 'https://app.slatebox.com/'
const rows = new Mongo.Collection('outboundMail').rawCollection()
const reads = new Mongo.Collection('outboundMailViews').rawCollection()
const receipts = new Mongo.Collection('outboundMailEvents').rawCollection()
const outbox = createOutbox({
  rows, reads, master,
  engagement: mail => tipEngagement(Meteor.users.rawDatabase().collection('personalizedTips'), mail),
  userOf: async address => (await Accounts.findUserByEmail(address, { fields: { _id: 1 } }))?._id,
  addressesOf: async userId => ((await Meteor.users.findOneAsync({ _id: userId }, { fields: { emails: 1 } }))?.emails || []).map(e => e.address),
  warn: message => console.warn(message),
})

export async function requireMailAdmin(userId) {
  if (!userId || !(await isInstanceAdmin(userId)) ||
    !(await Meteor.users.findOneAsync({ _id: userId, isDisabled: { $ne: true }, isAnonymous: false, 'classroom.student': { $ne: true } }, { fields: { _id: 1 } }))) {
    throw new Meteor.Error('denied', 'Only a Slatebox Cloud administrator can read email history.')
  }
  if (!enabled()) throw new Meteor.Error('cloud_only', 'Email history is available on Slatebox Cloud.')
}

export const mailReady = () => Boolean(master && Email.sendAsync.slateboxAudit && enabled() && (process.env.MAIL_URL || Meteor.settings.mailGun?.server))

// The accounts package, server methods and enterprise notifications all call this same
// Meteor Email object. Delegate to the original so all transport hooks still run.
export function installOutbox() {
  if (!enabled() || !master || Email.sendAsync.slateboxAudit) return
  const original = Email.sendAsync.bind(Email)
  const audited = options => enabled() ? outbox.send(options, original) : original(options)
  audited.slateboxAudit = true
  Email.sendAsync = audited
}

addRemovalHooks({ accountRemoved: userId => outbox.forget(userId) })
Meteor.methods({
  async 'admin.mail.list'(input) {
    await requireMailAdmin(this.userId)
    if (!master) throw new Meteor.Error('disabled', 'The archive encryption key is unavailable.')
    const result = await outbox.list(input)
    return { ...result, retention: KEEP_DAYS, events: !!signedKey, ready: mailReady() }
  },
  async 'admin.mail.detail'(id) {
    await requireMailAdmin(this.userId)
    return outbox.detail(id, this.userId)
  },
})

for (const name of ['admin.mail.list', 'admin.mail.detail']) {
  DDPRateLimiter.addRule({ type: 'method', name, connectionId: () => true }, 60, 60000)
}

const handlers = WebApp.handlers || WebApp.connectHandlers
handlers.use('/_mailgun/events', async (req, res) => {
  const end = status => { res.statusCode = status; res.end() }
  if (!signedKey || !enabled() || !master || req.method !== 'POST') return end(404)
  let body = req.body
  if (!body) {
    try {
      const chunks = []
      let size = 0
      for await (const chunk of req) {
        size += chunk.length
        if (size > 65536) return end(413)
        chunks.push(Buffer.from(chunk))
      }
      body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    } catch { return end(400) }
  }
  const event = mailgunEvent(body, signedKey)
  if (!event) return end(406)
  try {
    await receipts.insertOne({ _id: event.token, expires: new Date(Date.now() + 3600000) })
  } catch (e) { return end(e.code === 11000 ? 200 : 503) }
  try {
    await outbox.delivery(event)
    return end(200)
  } catch {
    await receipts.deleteOne({ _id: event.token }).catch(() => {})
    return end(503)
  }
})
