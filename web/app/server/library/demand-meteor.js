// The Meteor side of library demand (demand.mjs): the browser's reports (library.demand), the copies the library core
// makes (countLibraryCopy, wired in meteor.js), share pictures fetched (countSharePicture, learn/public-catalog-meteor.js)
// and Admin › Library review › Demand (admin.libraryDemand, administrators only). On every server, Cloud and self-hosted:
// the rows stay in this server's own database and are never sent anywhere.
// Not counted: Slatebox staff (a verified primary email at a staff domain: metering/staff.mjs), this server's
// administrators, our own probes (marked at first touch, a made-up .invalid address, the probe user agent), crawlers and
// headless browsers, and the item's own author (demand.mjs).
import { createHmac } from 'node:crypto'
import { Meteor } from 'meteor/meteor'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import { check, Match } from 'meteor/check'
import CONSTANTS from '../../imports/api/common/constants'
import { LibraryItems } from '../../imports/api/common/models'
import { automatedFromHeaders, probeFromHeaders } from '../../imports/api/common/growth.mjs'
import { LibraryCounters } from './counters'
import { BROWSER_DEMAND_EVENTS, createLibraryDemand, ensureDemandIndexes, fetcherOf } from './demand.mjs'
import { isStaff } from '../metering/staff.mjs'
import { loadMasterKey } from '../metering/vault.mjs'
import { isInstanceAdmin } from '../permissions'

function markSecret() {
  const master = loadMasterKey()?.key
  return master ? createHmac('sha256', master).update('slatebox library demand marks').digest('base64') : 'slatebox-library-demand'
}

const demand = createLibraryDemand({
  items: LibraryItems.rawCollection(),
  counters: LibraryCounters.rawCollection(),
  // the marks are keyed with the server's own key where it has one, so they cannot be matched to account ids
  // (a key derived for this use only, never the encryption key itself)
  secret: markSecret(),
})

async function staffDomains() {
  try {
    const { meterSettings } = await import('../metering/meteor')
    return (await meterSettings())?.staffDomains || []
  } catch {
    return []
  }
}

/** Whether this account is left out of the counts (staff, an administrator of this server, or a probe), and whether it is a guest (counted, never adds to popularity). */
async function leftOut(userId) {
  if (!userId) return { staff: false, probe: false, guest: false }
  const user = await Meteor.users.findOneAsync(userId, { fields: { emails: 1, isAnonymous: 1, isDisabled: 1, 'classroom.student': 1, 'firstTouch.probe': 1 } })
  if (!user) return { staff: false, probe: false, guest: true }
  const probe = user.firstTouch?.probe === true || (user.emails || []).some((entry) => /\.invalid$/i.test(String(entry?.address || '')))
  const staff = isStaff(user, await staffDomains()) || (!user.isAnonymous && (await isInstanceAdmin(userId)))
  return { staff, probe, guest: user.isAnonymous === true }
}

/** A copy, add or branch the library core made (core.mjs bump): counted for the day's demand. Never throws. */
export async function countLibraryCopy({ item, userId }) {
  try {
    if (!userId) return false
    return await demand.count({ item, event: 'copy', who: { userId, ...(await leftOut(userId)) } })
  } catch {
    return false
  }
}

/** A share picture fetched (GET /library/<slug>/og.png answered): one share per link preview service and day. Never throws. */
export async function countSharePicture({ slug, userAgent }) {
  try {
    if (probeFromHeaders({ 'user-agent': userAgent })) return false
    const item = await LibraryItems.rawCollection().findOne({ slug, status: 'published' })
    if (!item) return false
    return await demand.count({ item, event: 'share', who: { fetcher: fetcherOf(userAgent) } })
  } catch {
    return false
  }
}

Meteor.methods({
  // { itemId (id or slug), event: view | play | share | complete, visitor? (a browser with no account), probe? }
  async [CONSTANTS.methods.libraryDemand](input) {
    check(input, Match.ObjectIncluding({ itemId: String, event: String }))
    if (!BROWSER_DEMAND_EVENTS.includes(input.event) || input.itemId.length > 160) return false
    const headers = this.connection?.httpHeaders || {}
    if (automatedFromHeaders(headers)) return false
    const items = LibraryItems.rawCollection()
    const item = await items.findOne({ $or: [{ _id: input.itemId }, { slug: input.itemId }], status: 'published' })
    if (!item) return false
    const who = this.userId ? { userId: this.userId, ...(await leftOut(this.userId)) } : { visitor: typeof input.visitor === 'string' ? input.visitor : null }
    if (input.probe === true || probeFromHeaders(headers)) who.probe = true
    return demand.count({ item, event: input.event, who })
  },
  async [CONSTANTS.methods.admin.libraryDemand](options) {
    if (!(await isInstanceAdmin(this.userId))) throw new Meteor.Error('denied', 'Only an administrator of this server can see this.')
    const days = Number.isInteger(options?.days) ? options.days : undefined
    return demand.table({ days })
  },
})

// a page seen, a player started, a link copied and a last step: a few a minute per connection, and per address so
// many connections do not multiply it
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.libraryDemand, connectionId: () => true }, 30, 60000)
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.libraryDemand, clientAddress: () => true }, 120, 60000)
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.admin.libraryDemand, connectionId: () => true }, 10, 60000)

Meteor.startup(() => {
  ensureDemandIndexes(LibraryCounters.rawCollection()).catch((error) => console.warn(`library: demand indexes not made (${error.message})`)) // eslint-disable-line no-console
})
