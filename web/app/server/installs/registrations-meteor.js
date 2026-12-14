/* eslint-disable no-console */
// Install registrations, the Meteor side (registrations-core.mjs, registration-local.mjs).
//
// On Slatebox Cloud: the installRegistrations collection, the routes the installer calls (opted in
// only), the removal page, Admin > Installs' registrations (admin.installRegistrations) and its
// Remove button (admin.removeInstallRegistration), and the daily retention sweep.
// On a self-hosted server: Admin > Registration (registration.status, registration.forget) reads
// what the installer recorded here. The server itself never sends a registration anywhere (its
// anonymous weekly install count is apart: server/installs/telemetry-core.mjs).
import { randomBytes } from 'node:crypto'
import { Meteor } from 'meteor/meteor'
import { singleton } from '../singleton'
import { Mongo } from 'meteor/mongo'
import { Email } from 'meteor/email'
import CONSTANTS from '../../imports/api/common/constants'
import { SystemSettings } from '../../imports/api/common/models'
import { selfHostedServer } from '../../imports/api/common/server-admin.mjs'
import { isInstanceAdmin } from '../permissions'
import { cloudOn } from '../cloud-lock-meteor'
import { clientAddress } from '../actions/http.mjs'
import app from '../expressApp'
import { CONFIRM_DAYS, RETENTION_DAYS, createRegistrations, registrationRoutes } from './registrations-core.mjs'
import { REGISTRATION_ID } from './registration-local.mjs'
import { MethodRefusal, mongoRegistrationStore, registrationMethods } from './registration-methods.mjs'

const KEY_ID = 'installRegistrationsKey'
const DAY_MS = 86_400_000
const Registrations = new Mongo.Collection('installRegistrations')
const raw = () => Registrations.rawCollection()

const store = mongoRegistrationStore(raw)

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
// The confirmation email for a new registration's address (the one email sent before it is confirmed).
const mail = ({ to, subject, text }) => Email.sendAsync({ from: Meteor.settings.mailFrom || 'no-reply@slatebox.com', to, subject, text })
export const registrations = createRegistrations({ store, key, origin, mail, log: (line) => console.warn(line) })
const forwardedCount = Number.parseInt(process.env.HTTP_FORWARDED_COUNT, 10) || 0

for (const route of registrationRoutes({
  gate: () => cloudOn(),
  service: () => registrations,
  address: (req) => clientAddress(req, forwardedCount),
  log: (line) => console.warn(line),
})) app[route.method.toLowerCase()](route.path, route.handler)

const methods = registrationMethods({
  isAdmin: isInstanceAdmin,
  cloudOn,
  selfHosted: () => selfHostedServer(Meteor.settings),
  registrations,
  settings: {
    read: () => SystemSettings.rawCollection().findOne({ _id: REGISTRATION_ID }),
    replace: (row) => SystemSettings.rawCollection().replaceOne({ _id: REGISTRATION_ID }, row),
  },
})
// A refusal from the methods, as the client reads a Meteor error.
const asMeteor = (fn) => (async function call(...args) {
  try {
    return await fn(this.userId, ...args)
  } catch (error) {
    if (error instanceof MethodRefusal) throw new Meteor.Error(error.code, error.message)
    throw error
  }
})

Meteor.methods({
  [CONSTANTS.methods.admin.installRegistrations]: asMeteor(methods.installRegistrations),
  [CONSTANTS.methods.admin.removeInstallRegistration]: asMeteor(methods.removeInstallRegistration),
  [CONSTANTS.methods.registration.status]: asMeteor(methods.status),
  [CONSTANTS.methods.registration.forget]: asMeteor(methods.forget),
})

Meteor.startup(() => {
  if (!cloudOn()) return
  raw().createIndex({ lastSeenAt: 1 }).catch((error) => console.warn(`install-registrations: index not made (${error.message})`))
  raw().createIndex({ createdAt: -1 }).catch((error) => console.warn(`install-registrations: index not made (${error.message})`))
  raw().createIndex({ confirmedAt: 1, confirmAskedAt: 1 }).catch((error) => console.warn(`install-registrations: index not made (${error.message})`))
  const sweep = () => registrations.prune()
    .then((n) => { if (n) console.log(`[install-registrations] deleted ${n}: ${RETENTION_DAYS} days without contact, or not confirmed in ${CONFIRM_DAYS} days`) })
    .catch((error) => console.warn(`install-registrations: sweep failed (${error.message})`))
  singleton('installRegistrations.prune', DAY_MS, sweep, { firstAfterMs: 10 * 60 * 1000 })
})
