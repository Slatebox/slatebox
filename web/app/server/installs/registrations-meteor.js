/* eslint-disable no-console */
// Install registrations, the Meteor side (registrations-core.mjs, registration-local.mjs).
//
// On Slatebox Cloud: the installRegistrations collection, the routes the installer calls (opted in
// only), the removal page, Admin > Installs' registrations (admin.installRegistrations) and its
// Remove button (admin.removeInstallRegistration), and the daily retention sweep.
// On a self-hosted server: Admin > Registration (registration.status, registration.forget) reads
// what the installer recorded here. The server itself never sends a registration anywhere.
import { randomBytes } from 'node:crypto'
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import CONSTANTS from '../../imports/api/common/constants'
import { SystemSettings } from '../../imports/api/common/models'
import { selfHostedServer } from '../../imports/api/common/server-admin.mjs'
import { isInstanceAdmin } from '../permissions'
import { cloudOn } from '../cloud-lock-meteor'
import { clientAddress } from '../actions/http.mjs'
import app from '../expressApp'
import { RETENTION_DAYS, createRegistrations, registrationRoutes } from './registrations-core.mjs'
import { REGISTRATION_ID, forgetRegistration, registrationView } from './registration-local.mjs'

const KEY_ID = 'installRegistrationsKey'
const DAY_MS = 86_400_000
const Registrations = new Mongo.Collection('installRegistrations')
const raw = () => Registrations.rawCollection()

const store = {
  get: (id) => raw().findOne({ _id: id }),
  insert: (doc) => raw().insertOne(doc).then(() => undefined),
  update: (id, fields) => raw().updateOne({ _id: id }, { $set: fields }).then((r) => r.matchedCount > 0),
  remove: (id) => raw().deleteOne({ _id: id }).then((r) => r.deletedCount > 0),
  list: (limit) => raw().find({}, { sort: { createdAt: -1 }, limit }).toArray(),
  count: () => raw().countDocuments({}),
  removeSeenBefore: (date) => raw().deleteMany({ lastSeenAt: { $lt: date } }).then((r) => r.deletedCount),
}

// The HMAC key behind every removal token: made once, kept in this server's own database.
let keyPromise = null
const key = () => {
  keyPromise ??= (async () => {
    const settings = SystemSettings.rawCollection()
    await settings.updateOne({ _id: KEY_ID }, { $setOnInsert: { key: randomBytes(32).toString('base64'), createdAt: new Date() } }, { upsert: true }).catch((error) => {
      if (error?.code !== 11000) throw error
    })
    const doc = await settings.findOne({ _id: KEY_ID })
    return Buffer.from(doc.key, 'base64')
  })().catch((error) => {
    keyPromise = null
    throw error
  })
  return keyPromise
}

const origin = () => String(Meteor.settings.public?.baseUrl || Meteor.absoluteUrl()).replace(/\/$/, '')
export const registrations = createRegistrations({ store, key, origin })
const forwardedCount = Number.parseInt(process.env.HTTP_FORWARDED_COUNT, 10) || 0

for (const route of registrationRoutes({
  gate: () => cloudOn(),
  service: () => registrations,
  address: (req) => clientAddress(req, forwardedCount),
  log: (line) => console.warn(line),
})) app[route.method.toLowerCase()](route.path, route.handler)

const admin = async (userId) => {
  if (!userId || (await isInstanceAdmin(userId)) !== true) throw new Meteor.Error('denied', 'Only an administrator of this server can see this.')
}

Meteor.methods({
  async [CONSTANTS.methods.admin.installRegistrations]() {
    await admin(this.userId)
    if (!cloudOn()) return { on: false }
    return registrations.view()
  },
  async [CONSTANTS.methods.admin.removeInstallRegistration](installId) {
    await admin(this.userId)
    if (!cloudOn()) throw new Meteor.Error('not-found', 'Registrations are kept on Slatebox Cloud only.')
    if (typeof installId !== 'string') throw new Meteor.Error('bad-request', 'Name the registration.')
    return registrations.adminRemove(installId)
  },
  // Self-hosted: what the installer recorded on this server when the person registered it.
  async [CONSTANTS.methods.registration.status]() {
    await admin(this.userId)
    if (!selfHostedServer(Meteor.settings)) return { selfHosted: false }
    return { selfHosted: true, ...registrationView(await SystemSettings.rawCollection().findOne({ _id: REGISTRATION_ID })) }
  },
  // After Remove in Admin > Registration: the browser removed it at Slatebox Cloud (removed: true),
  // or could not reach it, and the installer removes it at its next run (removed: false).
  async [CONSTANTS.methods.registration.forget](removed) {
    await admin(this.userId)
    if (!selfHostedServer(Meteor.settings)) throw new Meteor.Error('not-found', 'There is no registration on this server.')
    const doc = await SystemSettings.rawCollection().findOne({ _id: REGISTRATION_ID })
    if (!doc) return registrationView(null)
    const next = forgetRegistration(doc, { removedAtCloud: removed === true, now: new Date() })
    await SystemSettings.rawCollection().replaceOne({ _id: REGISTRATION_ID }, next)
    return registrationView(next)
  },
})

Meteor.startup(() => {
  if (!cloudOn()) return
  raw().createIndex({ lastSeenAt: 1 }).catch((error) => console.warn(`install-registrations: index not made (${error.message})`))
  raw().createIndex({ createdAt: -1 }).catch((error) => console.warn(`install-registrations: index not made (${error.message})`))
  const sweep = () => registrations.prune()
    .then((n) => { if (n) console.log(`[install-registrations] deleted ${n} after ${RETENTION_DAYS} days without contact`) })
    .catch((error) => console.warn(`install-registrations: sweep failed (${error.message})`))
  Meteor.setTimeout(sweep, 10 * 60 * 1000)
  Meteor.setInterval(sweep, DAY_MS)
})
