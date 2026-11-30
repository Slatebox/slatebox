/* eslint-disable no-console */
// Feedback, the Meteor side (core.mjs is the service; server/actions/feedback.mjs is feedback.send).
//
// Every install: the feedback and feedbackShots collections, Admin › Feedback's methods (the server
// administrator only), the dialog's options, and the daily sweep of what is past its keep-until date.
// Slatebox Cloud: the intake route self-hosted installs relay to (intake.mjs).
// A self-hosted server: the switch for sending feedback to Slatebox (the systemSettings row
// 'feedback' { central }, on by default; settings.selfHosted.feedback.central false turns it off for
// good), and the relay (relay.mjs), which sends only what a person chose to send to Slatebox.
import { createHmac, randomBytes } from 'node:crypto'
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { Email } from 'meteor/email'
import { check, Match } from 'meteor/check'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import CONSTANTS from '../../imports/api/common/constants'
import { SystemSettings } from '../../imports/api/common/models'
import { CENTRAL_ORIGIN } from '../../imports/api/common/feedback.mjs'
import { appVersion } from '../../imports/ui/common/supportLinks.mjs'
import release from '../../imports/ui/common/release.json'
import { isInstanceAdmin } from '../permissions'
import { cloudOn } from '../cloud-lock-meteor'
import { isProxyAddress, resolveClientAddress } from '../metering/client-address.mjs'
import { addRemovalHooks } from '../removal-hooks.mjs'
import { ddpRule } from '../metering/limits.mjs'
import { audit } from '../audit/recorder.mjs'
import { feedbackReply, logoUrlFor } from '../email/templates.mjs'
import { REGISTRATION_ID } from '../installs/registration-local.mjs'
import { registrations } from '../installs/registrations-meteor'
import app from '../expressApp'
import { FeedbackError, centralOn, createFeedback } from './core.mjs'
import { createRelay } from './relay.mjs'
import { intakeRoutes } from './intake.mjs'

export const SETTINGS_ROW = 'feedback'
const ADDRESS_KEY_ROW = 'feedbackAddressKey'
const DAY_MS = 86_400_000
export const Feedback = new Mongo.Collection('feedback')
export const FeedbackShots = new Mongo.Collection('feedbackShots')
const raw = () => Feedback.rawCollection()
const shotsRaw = () => FeedbackShots.rawCollection()
const SUMMARY = { projection: { addressHash: 0, textHash: 0 } }

const store = {
  insert: (doc) => raw().insertOne(doc).then(() => undefined),
  get: (id) => raw().findOne({ _id: id }),
  set: (id, fields) => raw().updateOne({ _id: id }, { $set: fields }).then((r) => r.matchedCount > 0),
  pushReply: (id, reply, fields) => raw().updateOne({ _id: id }, { $push: { replies: reply }, $set: fields }).then((r) => r.matchedCount > 0),
  remove: (id) => raw().deleteOne({ _id: id }).then((r) => r.deletedCount > 0),
  list: ({ status, q, tag, source, limit }) => {
    const filter = {}
    if (status) filter.status = status
    if (tag) filter.tags = tag
    if (source) filter.source = source
    // Part of a word finds it ("expor"), and so does a tag or the address someone gave (to answer a
    // request to delete what they sent).
    if (q) {
      const lower = q.toLowerCase()
      filter.$or = [{ text: { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } }, { tags: lower }, { 'contact.email': lower }]
    }
    return raw().find(filter, { ...SUMMARY, sort: { createdAt: -1 }, limit }).toArray()
  },
  countBy: async (field) => Object.fromEntries((await raw().aggregate([{ $group: { _id: `$${field}`, n: { $sum: 1 } } }]).toArray()).map((row) => [row._id, row.n])),
  countSince: (filter, since) => raw().countDocuments({ ...filter, createdAt: { $gte: since } }),
  findOne: (filter) => raw().findOne(filter, { projection: { _id: 1 } }),
  recent: async (since, oldest) => {
    const fields = { projection: { kind: 1, status: 1, source: 1, tags: 1, text: 1, createdAt: 1 } }
    const rows = await raw().find({ createdAt: { $gte: since } }, { ...fields, limit: 5000 }).toArray()
    const old = await raw().find({ status: 'new' }, { ...fields, sort: { createdAt: 1 }, limit: oldest }).toArray()
    return [...rows, ...old]
  },
  removeExpired: (now) => raw().deleteMany({ deleteAfter: { $lt: now } }).then((r) => r.deletedCount),
  removeOfUser: async (userId) => {
    const rows = await raw().find({ userId }, { projection: { shotId: 1 } }).toArray()
    await raw().deleteMany({ userId })
    return { removed: rows.length, shotIds: rows.map((row) => row.shotId).filter(Boolean) }
  },
}
const shots = {
  insert: (doc) => shotsRaw().insertOne(doc).then(() => undefined),
  get: (id) => shotsRaw().findOne({ _id: id }),
  remove: (id) => shotsRaw().deleteOne({ _id: id }).then((r) => r.deletedCount > 0),
  removeExpired: (now) => shotsRaw().deleteMany({ deleteAfter: { $lt: now } }).then((r) => r.deletedCount),
}

// A keyed hash of the caller's address, for the per-address limits: the key is made once and kept in
// this server's own database; a proxy's address (a Cloudflare edge, the cluster's own) is not counted.
let addressKey = null
const keyOfAddresses = () => {
  addressKey ??= (async () => {
    const rows = SystemSettings.rawCollection()
    await rows.updateOne({ _id: ADDRESS_KEY_ROW }, { $setOnInsert: { key: randomBytes(32).toString('base64'), createdAt: new Date() } }, { upsert: true }).catch((error) => {
      if (error?.code !== 11000) throw error
    })
    return Buffer.from((await rows.findOne({ _id: ADDRESS_KEY_ROW })).key, 'base64')
  })().catch((error) => {
    addressKey = null
    throw error
  })
  return addressKey
}
const hashAddress = async (address) => {
  const text = typeof address === 'string' ? address.trim().replace(/^::ffff:/i, '').toLowerCase() : ''
  if (!text || text.length > 64 || isProxyAddress(text)) return null
  return createHmac('sha256', await keyOfAddresses()).update(`feedback:${text}`).digest('hex').slice(0, 32)
}

const hardOff = () => Meteor.settings.selfHosted?.feedback?.central === false
const centralNow = async () => centralOn({ hardOff: hardOff(), row: await SystemSettings.rawCollection().findOne({ _id: SETTINGS_ROW }) })
// Where a self-hosted server relays to: Slatebox Cloud, or (for a test install) another https address.
const centralOrigin = () => {
  const given = Meteor.settings.selfHosted?.feedback?.centralOrigin
  return typeof given === 'string' && /^https:\/\/[A-Za-z0-9.-]+(?::\d+)?\/?$/.test(given) ? given : CENTRAL_ORIGIN
}
const origin = () => String(Meteor.settings.public?.baseUrl || Meteor.absoluteUrl()).replace(/\/$/, '')
const mailAvailable = () => Boolean(process.env.MAIL_URL || Meteor.settings.packages?.email?.service)

export const feedbackService = createFeedback({
  store,
  shots,
  settings: {
    cloud: () => cloudOn(),
    central: centralNow,
    app: () => ({ version: release.version, build: appVersion(Meteor.gitCommitHash), edition: cloudOn() ? 'cloud' : 'selfhost' }),
  },
  isAdmin: (userId) => isInstanceAdmin(userId),
  relay: createRelay({
    fetch: (...args) => fetch(...args),
    registration: () => SystemSettings.rawCollection().findOne({ _id: REGISTRATION_ID }),
    version: release.version,
    origin: centralOrigin(),
  }),
  mail: {
    available: mailAvailable,
    send: (message) => Email.sendAsync({
      from: Meteor.settings.mailFrom || 'Slatebox <info@slatebox.com>',
      // Answers go where feedback.replyTo says, else to the sender address (on Slatebox Cloud a person reads it).
      replyTo: (typeof Meteor.settings.feedback?.replyTo === 'string' && Meteor.settings.feedback.replyTo) || Meteor.settings.mailFrom || 'Slatebox <info@slatebox.com>',
      ...message,
    }),
  },
  replyMail: ({ excerpt, reply, source }) => feedbackReply({ firstName: null, excerpt, reply, source, logoUrl: logoUrlFor(origin()) }),
  audit,
  users: {
    emailOf: async (userId) => {
      const user = await Meteor.users.findOneAsync(userId, { fields: { emails: 1, isAnonymous: 1 } })
      return user && !user.isAnonymous ? user.emails?.[0]?.address || null : null
    },
  },
  hashAddress,
  proofOk: (installId, ts, textSha256, proof) => registrations.proofOk(installId, ts, textSha256, proof),
})

/** An account deleted: its feedback and screenshots go too. */
export const removeFeedbackOf = (userId) => feedbackService.removeOfUser(userId)
// On every path that removes an account: users.delete, a team owner deleting the team, an admin removing a
// member (all call removalHooks.accountRemoved).
addRemovalHooks({ accountRemoved: removeFeedbackOf })

// Slatebox Cloud's intake: mounted on every server, answered only on Slatebox Cloud. The caller's address is
// read past Cloudflare and the cluster's own hops (the in-cluster tunnel), as every other per-address limit is.
for (const route of intakeRoutes({
  gate: () => cloudOn(),
  service: () => feedbackService,
  address: (req) => resolveClientAddress({ forwardedFor: req.get?.('x-forwarded-for') ?? req.headers?.['x-forwarded-for'], forwardedCount: process.env.HTTP_FORWARDED_COUNT, fallback: req.socket?.remoteAddress ?? null }),
  proxy: (address) => isProxyAddress(address),
  log: (line) => console.warn(line),
})) app[route.method.toLowerCase()](route.path, route.handler)

const asMeteor = (fn) =>
  async function wrapped(...args) {
    try {
      return await fn.apply(this, args)
    } catch (error) {
      if (error instanceof FeedbackError) throw new Meteor.Error(error.code, error.message)
      throw error
    }
  }
const admin = async (userId) => {
  if (!userId || (await isInstanceAdmin(userId)) !== true) throw new Meteor.Error('denied', 'Only an administrator of this server can see this.')
}
const selfHosted = () => !cloudOn()

const M = CONSTANTS.methods.feedback
const A = M.admin
Meteor.methods({
  // The dialog: where feedback can go here, and the signed-in member's address to prefill.
  [M.options]: asMeteor(async function options() {
    const cloud = cloudOn()
    const user = this.userId ? await Meteor.users.findOneAsync(this.userId, { fields: { emails: 1, isAnonymous: 1 } }) : null
    const registration = cloud ? null : await SystemSettings.rawCollection().findOne({ _id: REGISTRATION_ID }, { projection: { state: 1 } })
    return {
      cloud,
      central: cloud ? true : await centralNow(),
      email: user && !user.isAnonymous ? user.emails?.[0]?.address || '' : '',
      guest: Boolean(user?.isAnonymous),
      // A self-hosted server: whether this person is its admin (Send to my admin would be their own queue),
      // and whether the install is registered (its install id goes with what is sent to Slatebox).
      admin: !cloud && Boolean(this.userId) && (await isInstanceAdmin(this.userId)) === true,
      registered: !cloud && registration?.state === 'registered',
    }
  }),
  [A.list]: asMeteor(async function list(filter) {
    check(filter, Match.Maybe(Match.ObjectIncluding({})))
    return feedbackService.list(this.userId, filter || {})
  }),
  [A.get]: asMeteor(async function get(id) {
    check(id, String)
    return feedbackService.get(this.userId, id)
  }),
  [A.counts]: asMeteor(async function counts() {
    return feedbackService.counts(this.userId)
  }),
  [A.digest]: asMeteor(async function digest() {
    return feedbackService.digest(this.userId)
  }),
  [A.setStatus]: asMeteor(async function setStatus(id, status) {
    check(id, String)
    check(status, String)
    return feedbackService.setStatus(this.userId, id, status)
  }),
  [A.setTags]: asMeteor(async function setTags(id, tags) {
    check(id, String)
    check(tags, [String])
    return feedbackService.setTags(this.userId, id, tags)
  }),
  [A.reply]: asMeteor(async function reply(id, text) {
    check(id, String)
    check(text, String)
    return feedbackService.reply(this.userId, id, text)
  }),
  [A.remove]: asMeteor(async function remove(id) {
    check(id, String)
    return feedbackService.remove(this.userId, id)
  }),
  [A.shot]: asMeteor(async function shot(id) {
    check(id, String)
    return feedbackService.shot(this.userId, id)
  }),
  // A self-hosted server's switch: whether people here may send feedback to Slatebox.
  [M.settings.get]: asMeteor(async function getSettings() {
    await admin(this.userId)
    if (!selfHosted()) return { selfHosted: false }
    return { selfHosted: true, central: await centralNow(), locked: hardOff() }
  }),
  [M.settings.set]: asMeteor(async function setSettings(central) {
    check(central, Boolean)
    await admin(this.userId)
    if (!selfHosted()) throw new Meteor.Error('not-found', 'Slatebox Cloud always takes feedback.')
    if (hardOff()) throw new Meteor.Error('locked', "This server's settings turn sending feedback to Slatebox off (selfHosted.feedback.central).")
    await SystemSettings.rawCollection().updateOne({ _id: SETTINGS_ROW }, { $set: { central, updatedAt: new Date(), updatedBy: this.userId } }, { upsert: true })
    await audit.record({ scope: 'server', action: 'feedback.centralChanged', actor: { kind: 'person', userId: this.userId }, details: { outcome: central ? 'on' : 'off' } })
    return { selfHosted: true, central: await centralNow(), locked: false }
  }),
})

// feedback.send (the action) a few a minute per person and per address; the admin's replies (each an email) 30 an hour.
for (const rule of [
  { method: 'feedback.send', per: 'user', count: 5, intervalMs: 60_000 },
  { method: 'feedback.send', per: 'address', count: 10, intervalMs: 60_000 },
]) DDPRateLimiter.addRule(ddpRule(rule), rule.count, rule.intervalMs)
DDPRateLimiter.addRule({ type: 'method', name: A.reply, userId: () => true }, 30, 60 * 60 * 1000)
for (const name of [A.list, A.get, A.counts, A.digest, A.setStatus, A.setTags, A.remove, A.shot, M.options, M.settings.get, M.settings.set])
  DDPRateLimiter.addRule({ type: 'method', name, connectionId: () => true }, 120, 60 * 1000)

Meteor.startup(() => {
  const warn = (what) => (error) => console.warn(`feedback: ${what} (${error.message})`)
  raw().createIndex({ status: 1, createdAt: -1 }).catch(warn('index not made'))
  raw().createIndex({ deleteAfter: 1 }, { expireAfterSeconds: 0 }).catch(warn('keep-until index not made'))
  raw().createIndex({ userId: 1 }).catch(warn('index not made'))
  raw().createIndex({ textHash: 1, createdAt: -1 }).catch(warn('index not made'))
  raw().createIndex({ addressHash: 1, createdAt: -1 }).catch(warn('index not made'))
  shotsRaw().createIndex({ deleteAfter: 1 }, { expireAfterSeconds: 0 }).catch(warn('keep-until index not made'))
  const sweep = () => feedbackService.sweep()
    .then(({ items, shots: pictures }) => { if (items || pictures) console.log(`[feedback] deleted ${items} items and ${pictures} pictures past their keep-until date`) })
    .catch(warn('sweep failed'))
  Meteor.setTimeout(sweep, 15 * 60 * 1000)
  Meteor.setInterval(sweep, DAY_MS)
})
