// The Meteor side of forgetting an ended connection (ended.mjs, forget.mjs), off unless settings.connections.forgetOnEnd is
// true (why.mjs), and of the end dates that are off until the server's owner sets them (end-dates.mjs).
import { Meteor } from 'meteor/meteor'
import { MongoInternals } from 'meteor/mongo'
import { presence } from '../presence/meteor'
import { SWITCHED_INDEXES } from '../indexes/all.mjs'
import { ensureDeclaredIndexes } from '../indexes/meteor'
import { singleton } from '../singleton'
import { isMemberOf } from '../teams/memberships.mjs'
import { releaseUploads } from '../upload-removal'
import { createEndDates, endDates, endDateIndexes } from './end-dates.mjs'
import { SINCE, createEndedConnections } from './ended.mjs'
import { createForgetter } from './forget.mjs'
import { whenConnectionEnds } from './soon.mjs'
import { forgetSteps } from './steps.mjs'
import { forgetsOnEnd } from './why.mjs'

// What the page's Disconnect says (profile/DeveloperAccess.jsx). Absent, not false, while it is off: the page is sent
// exactly what it was sent before.
if (forgetsOnEnd()) Meteor.settings.public.connections = { ...(Meteor.settings.public.connections || {}), forgetOnEnd: true }

const collection = (name) => MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection(name)
const pause = () => new Promise((resolve) => { setTimeout(resolve, 20) })

export const forgetConnection = createForgetter({
  collection,
  agentIdOf: presence.agentIdOf,
  releaseUploads,
  // loaded on use: the course code imports the action registry, which leads back here
  removePreviewSlates: async (ids) => (await import('../learn/meteor')).coursePublisher.removeSlates(ids), // eslint-disable-line import/no-cycle
  more: () => forgetSteps,
})

// Somebody who left a team, was removed or was turned off: let in again, to the account and to the team the app was
// connected in.
async function isBack({ userId, orgId }) {
  const user = await collection('users').findOne({ _id: userId }, { projection: { orgId: 1, isOrgOwner: 1, teams: 1, isDisabled: 1, 'services.sso.revokedAt': 1 } })
  return Boolean(user && !user.isDisabled && !user.services?.sso?.revokedAt && (!orgId || isMemberOf(user, orgId)))
}

const ended = createEndedConnections({
  collection,
  forget: forgetConnection,
  holder: `${process.env.HOSTNAME || 'server'}:${process.pid}`,
  isBack,
  // apps disconnected before this was turned on: left as they are unless the server's owner says otherwise
  earlier: Meteor.settings.connections?.forgetEarlier === true,
  pause,
})

// Whether the indexes the steps read by are there (Meteor.startup below). What ends before that waits in its queue: the
// minute's run takes it.
let ready = false

/** Now, in the background: never holds up the door that asked. */
const soon = () => {
  if (!forgetsOnEnd() || !ready) return
  ended.run().catch((error) => console.error('[connections] forgetting an ended connection', error?.code || error?.name)) // eslint-disable-line no-console
}

export const connections = {
  run: async () => (forgetsOnEnd() ? ended.run() : { queued: 0, passes: 0, stopped: 0 }),
  /** Every path that removes an account calls this before the account's token rows go. */
  async accountEnding(userId) {
    if (forgetsOnEnd() && await ended.accountEnding(userId)) soon()
  },
}

Meteor.startup(async () => {
  if (forgetsOnEnd()) {
    whenConnectionEnds(soon)
    await ended.begin().catch(() => {}) // the first run writes it then
    // Made only now that this is on, and nothing is looked for in the large collections before they are there. Not made
    // (a failure is in the log): it runs all the same, slowly. Not awaited: the start goes on.
    ensureDeclaredIndexes({ name: 'forget-indexes', specs: SWITCHED_INDEXES.connections }).settled.catch(() => {}).then(() => {
      ready = true
      singleton('connections.forget', 60_000, () => ended.run(), { firstAfterMs: 30_000 })
    })
  } else {
    // turned off again: an app that ends while it is off is left as it is, also when it is turned on once more
    await collection('systemSettings').deleteOne({ _id: SINCE }).catch(() => {})
  }

  const days = endDates(Meteor.settings)
  if (!Object.keys(days).length) return
  ensureDeclaredIndexes({ name: 'end-date-indexes', specs: endDateIndexes(days) })
  const sweep = createEndDates({ collection, days, sourcePage: (id) => `${String(Meteor.settings.public?.baseUrl || Meteor.absoluteUrl()).replace(/\/+$/, '')}/courses/sources/${id}`, pause })
  singleton('connections.endDates', 24 * 60 * 60_000, sweep, { firstAfterMs: 20 * 60_000 })
})
