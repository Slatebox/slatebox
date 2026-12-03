// Admin › Unlinked subscriptions (imports/ui/pages/admin/UnlinkedSubscriptions.jsx, /admin#unlinked-subscriptions):
// paid Pro or Business subscriptions Slatebox could not place on an account or team
// (server/unlinked-subscriptions.mjs reportUnlinked keeps them here and alerts). Plain methods for the
// admin page, the server administrator only (permissions.js isInstanceAdmin), never registry actions.
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { check } from 'meteor/check'
import CONSTANTS from '../../imports/api/common/constants'
import { Audit, Organizations } from '../../imports/api/common/models'
import { isInstanceAdmin } from '../permissions'
import { refundTargetOfInvoice } from '../pro-billing.mjs'
import { cancelUnlinked, stripeSubscriptionUrl } from '../unlinked-subscriptions.mjs'
import { stripeClient } from '../methods/wallet'

// Server only: never published.
export const UnlinkedSubscriptions = new Mongo.Collection('unlinkedSubscriptions')

/** Keeps (or refreshes) one unlinked subscription: open until it is linked, cancelled here, or marked handled. */
export async function noteUnlinked(record) {
  const { _id, seenAt, ...fields } = record
  await UnlinkedSubscriptions.rawCollection().updateOne(
    { _id },
    { $set: { ...fields, lastSeenAt: seenAt, resolved: null }, $setOnInsert: { firstSeenAt: seenAt }, $inc: { seen: 1 } },
    { upsert: true },
  )
}

async function requireAdmin(userId) {
  if (!await isInstanceAdmin(userId)) throw new Meteor.Error('denied', 'Only this server\'s administrator can do this.')
}

const ID = /^(pro|business):sub_[A-Za-z0-9]+$/

// One that an account or team now holds (a webhook that came before the account, then linked) is
// settled by itself.
async function linkedNow(row) {
  if (row.kind === 'pro') {
    return Boolean(await Meteor.users.rawCollection().findOne({ 'pro.subscriptionId': row.subscriptionId }, { projection: { _id: 1 } }))
  }
  return Boolean(await Organizations.rawCollection().findOne({ 'business.subscriptionId': row.subscriptionId }, { projection: { _id: 1 } }))
}

const view = row => ({
  id: row._id,
  kind: row.kind,
  subscriptionId: row.subscriptionId,
  customerId: row.customerId ?? null,
  status: row.status ?? null,
  livemode: row.livemode !== false,
  startedBy: row.startedBy ?? null,
  orgId: row.orgId ?? null,
  firstSeenAt: row.firstSeenAt ?? null,
  lastSeenAt: row.lastSeenAt ?? null,
  seen: row.seen ?? 1,
  stripeUrl: stripeSubscriptionUrl(row.subscriptionId, row.livemode !== false),
})

Meteor.methods({
  // → [{ id, kind, subscriptionId, customerId, status, livemode, ..., stripeUrl }] the open ones, newest first
  async [CONSTANTS.methods.admin.unlinked.list]() {
    await requireAdmin(this.userId)
    const raw = UnlinkedSubscriptions.rawCollection()
    const open = await raw.find({ resolved: null }).sort({ lastSeenAt: -1 }).limit(100).toArray()
    const out = []
    for (const row of open) {
      // eslint-disable-next-line no-await-in-loop
      if (await linkedNow(row)) {
        // eslint-disable-next-line no-await-in-loop
        await raw.updateOne({ _id: row._id, resolved: null }, { $set: { resolved: { how: 'linked', at: Date.now() } } })
      } else {
        out.push(view(row))
      }
    }
    return out
  },

  // Ends it at once and refunds its latest paid invoice in full. → { cancelled, refunded, alreadyRefunded }
  async [CONSTANTS.methods.admin.unlinked.cancel]({ id } = {}) {
    check(id, String)
    await requireAdmin(this.userId)
    if (!ID.test(id)) throw new Meteor.Error('invalid', 'Not an unlinked subscription.')
    const row = await UnlinkedSubscriptions.rawCollection().findOne({ _id: id })
    if (!row) throw new Meteor.Error('not-found', 'Not an unlinked subscription.')
    if (await linkedNow(row)) throw new Meteor.Error('linked', 'It is linked now: manage it from the account or team.')
    let out
    try {
      out = await cancelUnlinked({ stripe: stripeClient(), refundTargetOfInvoice }, row.subscriptionId)
    } catch (error) {
      throw new Meteor.Error('stripe', `Stripe said: ${error?.message || 'it could not be cancelled'}`)
    }
    await UnlinkedSubscriptions.rawCollection().updateOne({ _id: id }, { $set: { resolved: { how: 'cancelled', by: this.userId, at: Date.now(), ...out } } })
    await Audit.insertAsync({ type: 'unlinked-subscription-cancelled', userId: this.userId, subscriptionId: row.subscriptionId, kind: row.kind, ...out, created: Date.now() })
    return out
  },

  // Handled elsewhere (in Stripe, or by hand): it leaves the list. → { ok: true }
  async [CONSTANTS.methods.admin.unlinked.resolve]({ id } = {}) {
    check(id, String)
    await requireAdmin(this.userId)
    if (!ID.test(id)) throw new Meteor.Error('invalid', 'Not an unlinked subscription.')
    await UnlinkedSubscriptions.rawCollection().updateOne({ _id: id }, { $set: { resolved: { how: 'handled', by: this.userId, at: Date.now() } } })
    await Audit.insertAsync({ type: 'unlinked-subscription-handled', userId: this.userId, subscriptionId: id.split(':')[1], created: Date.now() })
    return { ok: true }
  },
})
