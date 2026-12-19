// link-guests.mjs on this server's database. Its windows are the action registry's (apiRateWindows, server/actions/mount.js).
import { Meteor } from 'meteor/meteor'
import { MongoInternals } from 'meteor/mongo'
import { createWindowQuota } from '../actions/rate-limit.mjs'
import { addressHash } from '../metering/address-store-meteor'
import { addressBucket, isProxyAddress } from '../metering/client-address.mjs'
import { createLinkGuestLimit } from './link-guests.mjs'

const take = createLinkGuestLimit({
  quota: createWindowQuota({ collection: MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection('apiRateWindows') }),
  hash: (bucket) => addressHash('link-guests', bucket),
})

/** Counts one guest start from a link, or throws as Meteor's own limiter does (guest-refusal.mjs reads the wait). */
export async function takeLinkGuest(connection) {
  const address = connection?.clientAddress
  // the cluster's own address, or a local network's: not one visitor's (metering/limits.mjs ddpRule)
  const refused = address && !isProxyAddress(address) ? await take(addressBucket(address)) : null
  if (refused) throw new Meteor.Error('too-many-requests', 'Too many new guests were started from this network just now.', { timeToReset: refused.retryAfter * 1000 })
}
