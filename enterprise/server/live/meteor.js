// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The Meteor side of Slatebox Live's plan gating and listening minutes: the usage collection
// (store.mjs), the administrator's stored overrides (SystemSettings 'live', read at start and every
// minute, so a change in Admin reaches every server within a minute), and the real dependencies
// of live.status and live.usage (status.mjs). Imported at start by index.mjs.
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { Organizations, SystemSettings } from '/imports/api/common/models'
import { businessActive } from '/imports/api/business/membership.mjs'
import { MEMBER_FIELDS, billableMembers } from '/server/business-billing.mjs'
import { aiControl } from '/server/ai-control/index.mjs'
import { resolveModel } from '/server/ai-control/resolve.mjs'
import { tokenLike } from '/server/actions/principal.mjs'
import { liveConfig } from '../../live/config.mjs'
import { LIVE_COLLECTIONS, LIVE_SETTINGS_ID, createLiveStore } from './store.mjs'
import { createLiveStatus } from './status.mjs'

const collections = Object.fromEntries(Object.values(LIVE_COLLECTIONS).map((name) => [name, new Mongo.Collection(name)]))
export const liveStore = createLiveStore((name) => collections[name].rawCollection())

const REFRESH_MS = 60_000
const PERSON_FIELDS = { _id: 1, isAnonymous: 1, isDisabled: 1, emails: 1, orgId: 1, pro: 1 }

/**
 * Starts Live's gating on this server. cloud: Slatebox Cloud by its key (context.via === 'cloud').
 * → { config(), refresh(), status, store }
 */
export async function startLiveGating({ settings, cloud, log = console }) {
  let current = liveConfig(settings)
  const said = new Set()
  async function refresh() {
    const stored = await SystemSettings.findOneAsync({ _id: LIVE_SETTINGS_ID })
    current = liveConfig(settings, stored)
    for (const problem of current.problems) {
      if (said.has(problem)) continue
      said.add(problem)
      log.warn?.('[live]', problem)
    }
    return current
  }
  await liveStore.ensureIndexes()
  await refresh().catch((error) => log.warn?.('[live] stored settings could not be read', error?.message))
  Meteor.setInterval(() => refresh().catch((error) => log.warn?.('[live] stored settings could not be read', error?.message)), REFRESH_MS)

  const status = createLiveStatus({
    config: () => current,
    cloud,
    settings,
    io: liveStore.usageIo,
    async person(userId) {
      const user = await Meteor.users.findOneAsync({ _id: userId }, { fields: PERSON_FIELDS })
      if (!user) return { user: null }
      const org = user.orgId ? await Organizations.findOneAsync({ _id: user.orgId }, { fields: { _id: 1, business: 1 } }) : null
      // the seats a team pays for: Stripe's quantity when bought in the app, else its joined members
      let members = 1
      if (org && businessActive(org) && !Number.isInteger(org.business?.members)) {
        members = billableMembers(await Meteor.users.rawCollection().find({ orgId: org._id }, { projection: MEMBER_FIELDS }).toArray())
      }
      return { user, org, members }
    },
    async listenReady() {
      const resolved = resolveModel(aiControl.snapshot(), { surface: 'call.listen' })
      return Boolean(resolved.enabled && resolved.route && !resolved.route.error)
    },
    async canEdit(principal, shareId, ctx) {
      const authorize = ctx?.deps?.authorizeTokenForSlate
      if (typeof authorize !== 'function') return false
      const { authorized } = await authorize(tokenLike(principal), shareId, true)
      return Boolean(authorized)
    },
  })
  return { config: () => current, refresh, status, store: liveStore }
}
