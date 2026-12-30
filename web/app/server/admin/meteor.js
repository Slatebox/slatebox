// Server admin: the admin.status and admin.dashboard methods (server/admin/dashboard-core.mjs over
// the app's collections and Stripe client). Plain methods for the admin pages, not registry
// actions: nothing a token or an agent should reach (like enterprise.status).
//
// admin.status answers for the signed-in account only: { admin, userId } (the uberMensch claim alone, no
// team needed). The browser uses it to draw the Admin links; every admin method still checks the
// claim itself (permissions.js isInstanceAdmin).
import { Meteor } from 'meteor/meteor'
import CONSTANTS from '../../imports/api/common/constants'
import { LibraryItems, MeterEvents, Organizations, WalletLedger } from '../../imports/api/common/models'
import { QUEUE_WAITING } from '../../imports/api/common/library-model.mjs'
import { PRO_CREDITS, PRO_LOOKUP_KEYS } from '../../imports/api/pro/catalog.mjs'
import { isInstanceAdmin } from '../permissions'
import { paymentsOn } from '../cloud-lock-meteor'
import { stripeClient } from '../methods/wallet'
import { meterOn } from '../metering/meteor'
import { keyMode } from '../pay-settings.mjs'
import { businessPriceIds } from '../business-billing.mjs'
import { createAdminDashboard } from './dashboard-core.mjs'
import { foldUsage, usagePipelines } from './usage-core.mjs'
import { agentSummary } from '../agent-reach/usage-core.mjs'
import { agentUsageIo } from '../agent-reach/usage-meteor'
import { ownSummary } from '../growth/meteor'
import { selfHosted } from '../../imports/api/common/own-keys.mjs'
import { visibleTeams } from './account-kind.mjs'
import { peoplePipeline, foldPeople, providerPipeline } from './account-stats.mjs'

const raw = (collection) => collection.rawCollection()
const users = () => raw(Meteor.users)
const LIVE = ['active', 'trialing', 'past_due']

const io = {
  async people(now) {
    const visibility = await visibleTeams(Organizations)
    return foldPeople(await users().aggregate(peoplePipeline(now, visibility)).toArray(), now)
  },
  async providers() {
    const [counts] = await users().aggregate(providerPipeline()).toArray()
    return counts || { google: 0, github: 0, microsoft: 0 }
  },
  async plans() {
    const [pro, business] = await Promise.all([
      users().aggregate([{ $match: { 'pro.status': { $in: LIVE } } }, { $group: { _id: '$pro.status', n: { $sum: 1 } } }]).toArray(),
      raw(Organizations).aggregate([
        { $match: { 'business.status': { $in: LIVE } } },
        { $group: { _id: null, teams: { $sum: 1 }, members: { $sum: { $ifNull: ['$business.members', 0] } } } },
      ]).toArray(),
    ])
    const proBy = Object.fromEntries(pro.map((row) => [row._id, row.n]))
    return {
      pro: { active: proBy.active || 0, trialing: proBy.trialing || 0, pastDue: proBy.past_due || 0 },
      business: { teams: business[0]?.teams || 0, members: business[0]?.members || 0 },
    }
  },
  async usage(month) {
    const events = raw(MeterEvents)
    const pipelines = usagePipelines(month)
    const names = Object.keys(pipelines)
    const rows = await Promise.all(names.map((name) => events.aggregate(pipelines[name]).toArray()))
    return foldUsage(Object.fromEntries(names.map((name, i) => [name, rows[i]])))
  },
  async grants(month, now) {
    const start = Date.parse(`${month}-01T00:00:00Z`)
    const [proPeople, topUps] = await Promise.all([
      users().countDocuments({ 'pro.status': { $in: ['active', 'trialing'] } }),
      raw(WalletLedger).aggregate([{ $match: { type: 'topup', created: { $gte: start, $lte: now } } }, { $group: { _id: null, micros: { $sum: '$amountMicros' } } }]).toArray(),
    ])
    return { proPeople, topUpMicros: topUps[0]?.micros || 0 }
  },
  async library() {
    const rows = await raw(LibraryItems).aggregate([
      { $match: { origin: 'user', reviewStatus: { $in: [...QUEUE_WAITING] } } },
      { $group: { _id: '$kind', count: { $sum: 1 } } },
      { $sort: { count: -1, _id: 1 } },
    ]).toArray()
    return { waiting: rows.reduce((sum,row)=>sum+row.count,0), byKind: rows.map(row=>({ kind:row._id, count:row.count })) }
  },
  // agent clients this week: connections, tool calls, top tools, accounts that came by an agent
  agents: (now) => agentSummary({ io: agentUsageIo, now }),
  // what this server counts for itself: videos, copies of shared presentations, Ask Slatebox, broken pages
  own: ownSummary,
  async emailsOf(ids) {
    const rows = await users().find({ _id: { $in: ids } }, { projection: { 'emails.address': 1 } }).toArray()
    return Object.fromEntries(rows.map((u) => [u._id, u.emails?.[0]?.address || null]))
  },
}

const admin = createAdminDashboard({
  isAdmin: isInstanceAdmin,
  // Slatebox Cloud's license and a Stripe key (cloud-lock.mjs); the key's mode only, never the key
  payments: () => ({ on: paymentsOn(), mode: keyMode(Meteor.settings.stripePrivateKey) }),
  stripe: () => stripeClient(),
  plans: () => ({ pro: PRO_LOOKUP_KEYS, business: businessPriceIds(Meteor.settings) }),
  io,
  meterOn: () => meterOn(),
  proAllowanceMicros: PRO_CREDITS.creditCostMicrosPerMonth,
  selfHosted: () => selfHosted(Meteor.settings),
})

export const adminStatus = (userId) => admin.status(userId)

Meteor.methods({
  async [CONSTANTS.methods.admin.status]() {
    return admin.status(this.userId)
  },
  async [CONSTANTS.methods.admin.dashboard](options) {
    // These reads are independent. A slow Stripe page must not queue other DDP methods.
    const userId = this.userId
    this.unblock?.()
    const section = options?.section
    const refresh = Boolean(options && typeof options === 'object' && options.refresh === true)
    try {
      return await admin.dashboard(userId, { refresh, section })
    } catch (error) {
      if (error?.code === 'denied') throw new Meteor.Error('denied', error.message)
      throw new Meteor.Error('admin-dashboard', 'Could not build the overview. Try again in a minute.')
    }
  },
})
