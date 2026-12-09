/* eslint-disable no-console */
// The anonymous install count, the Meteor side (pings-core.mjs). Slatebox Cloud only: the
// installPings collection (rows leave after RETENTION_DAYS by a TTL index), POST /api/install-ping,
// and admin.installPings for Admin › Installs (counts only, administrators of this server only).
// Off Slatebox Cloud the route is 404 and nothing is stored.
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import CONSTANTS from '../../imports/api/common/constants'
import { isInstanceAdmin } from '../permissions'
import { cloudOn } from '../cloud-lock-meteor'
import { clientAddress } from '../actions/http.mjs'
import app from '../expressApp'
import { RETENTION_DAYS, createPings, mongoPingStore, pingRoutes } from './pings-core.mjs'

const Pings = new Mongo.Collection('installPings')
const raw = () => Pings.rawCollection()
export const pings = createPings({ store: mongoPingStore(raw) })
const forwardedCount = Number.parseInt(process.env.HTTP_FORWARDED_COUNT, 10) || 0

for (const route of pingRoutes({
  gate: () => cloudOn(),
  service: () => pings,
  address: (req) => clientAddress(req, forwardedCount),
  log: (line) => console.warn(line),
})) app[route.method.toLowerCase()](route.path, route.handler)

Meteor.methods({
  async [CONSTANTS.methods.admin.installPings]() {
    if (!this.userId || (await isInstanceAdmin(this.userId)) !== true) throw new Meteor.Error('denied', 'Only an administrator of this server can see install counts.')
    if (!cloudOn()) return { on: false }
    return pings.view()
  },
})

Meteor.startup(() => {
  if (!cloudOn()) return
  const warn = (error) => console.warn(`install-pings: index not made (${error.message})`)
  raw().createIndex({ at: 1 }, { expireAfterSeconds: RETENTION_DAYS * 86_400 }).catch(warn)
  raw().createIndex({ event: 1, at: -1 }).catch(warn)
  raw().createIndex({ installId: 1, event: 1, at: -1 }).catch(warn)
})
