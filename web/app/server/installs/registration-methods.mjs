// The Meteor methods behind Cloud Admin › Installs and a self-hosted server's Admin › Registration,
// as a pure factory (registrations-meteor.js passes the real lookups; the tests fakes). Each one is
// for an administrator of this server only. Cloud's registrations answer { on: false } while
// Slatebox Cloud is off; a self-hosted server's record is read and cleared only on a self-hosted
// server.
//
// The registration store over the MongoDB driver (installRegistrations) is here too:
// mongoRegistrationStore.
import { forgetRegistration, registrationView } from './registration-local.mjs'

export class MethodRefusal extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

/**
 * isAdmin(userId) → true for an administrator of this server; cloudOn() and selfHosted() → boolean;
 * registrations: createRegistrations(...); settings: { read() → the row, replace(row) };
 * now() → Date. → { installRegistrations, removeInstallRegistration, status, forget }, each
 * (userId, ...args).
 */
export function registrationMethods({ isAdmin, cloudOn, selfHosted, registrations, settings, now = () => new Date() }) {
  const admin = async (userId) => {
    if (!userId || (await isAdmin(userId)) !== true) throw new MethodRefusal('denied', 'Only an administrator of this server can see this.')
  }
  return {
    async installRegistrations(userId) {
      await admin(userId)
      if (!cloudOn()) return { on: false }
      return registrations.view()
    },
    async removeInstallRegistration(userId, installId) {
      await admin(userId)
      if (!cloudOn()) throw new MethodRefusal('not-found', 'Registrations are kept on Slatebox Cloud only.')
      if (typeof installId !== 'string') throw new MethodRefusal('bad-request', 'Name the registration.')
      return registrations.adminRemove(installId)
    },
    // Self-hosted: what the installer recorded on this server when the person registered it.
    async status(userId) {
      await admin(userId)
      if (!selfHosted()) return { selfHosted: false }
      return { selfHosted: true, ...registrationView(await settings.read()) }
    },
    // After Remove in Admin › Registration: the browser removed it at Slatebox Cloud (removed: true),
    // or could not reach it, and the installer removes it there at its next run (removed: false).
    async forget(userId, removed) {
      await admin(userId)
      if (!selfHosted()) throw new MethodRefusal('not-found', 'There is no registration on this server.')
      const doc = await settings.read()
      if (!doc) return registrationView(null)
      const next = forgetRegistration(doc, { removedAtCloud: removed === true, now: now() })
      await settings.replace(next)
      return registrationView(next)
    },
  }
}

/** A filter as the store takes it ({ confirmed?, createdSince?, withCompany? }) as a MongoDB query. */
export function registrationQuery(filter = {}) {
  const query = {}
  if (filter.confirmed === true) query.confirmedAt = { $ne: null }
  // Rows made before confirmation existed hold no confirmedAt: they count as unconfirmed.
  if (filter.confirmed === false) query.confirmedAt = null
  if (filter.createdSince) query.createdAt = { $gte: filter.createdSince }
  if (filter.withCompany) query.company = { $nin: ['', null] }
  return query
}

/** The registration store createRegistrations takes, over the installRegistrations collection. */
export function mongoRegistrationStore(raw) {
  return {
    get: (id) => raw().findOne({ _id: id }),
    insert: (doc) => raw().insertOne(doc).then(() => undefined),
    update: (id, fields) => raw().updateOne({ _id: id }, { $set: fields }).then((r) => r.matchedCount > 0),
    remove: (id) => raw().deleteOne({ _id: id }).then((r) => r.deletedCount > 0),
    list: (limit, filter) => raw().find(registrationQuery(filter), { sort: { createdAt: -1 }, limit }).toArray(),
    count: (filter) => raw().countDocuments(registrationQuery(filter)),
    tally: async (field, filter) => (await raw().aggregate([
      { $match: registrationQuery(filter) },
      { $group: { _id: { $ifNull: [`$${field}`, 'other'] }, count: { $sum: 1 } } },
    ]).toArray()).map((row) => ({ value: row._id || 'other', count: row.count })),
    removeSeenBefore: (date) => raw().deleteMany({ lastSeenAt: { $lt: date } }).then((r) => r.deletedCount),
    // Only rows made waiting for confirmation (confirmedAt set to null), never one from before
    // confirmation existed (no confirmedAt): that one is asked to confirm at its next upgrade.
    removeUnconfirmedBefore: (date) => raw().deleteMany({ confirmedAt: { $type: 'null' }, confirmAskedAt: { $lt: date } }).then((r) => r.deletedCount),
  }
}
