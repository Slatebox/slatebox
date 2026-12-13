/* eslint-disable no-console */
// A self-hosted server's weekly "still running" ping (telemetry-core.mjs), and its switch in
// Admin › Registration (telemetry.status, telemetry.set: administrators of this server only).
// Never on Slatebox Cloud, never in a development run, never while SLATEBOX_TELEMETRY=0 or
// DO_NOT_TRACK=1 said so at start, and never after an administrator turned it off.
import { Meteor } from 'meteor/meteor'
import { singleton } from '../singleton'
import { check } from 'meteor/check'
import CONSTANTS from '../../imports/api/common/constants'
import { SystemSettings } from '../../imports/api/common/models'
import { selfHostedServer } from '../../imports/api/common/server-admin.mjs'
import release from '../../imports/ui/common/release.json'
import { isInstanceAdmin } from '../permissions'
import { cloudOn } from '../cloud-lock-meteor'
import { audit } from '../audit/recorder.mjs'
import { ROW_ID, createHeartbeat, telemetryState, telemetryView } from './telemetry-core.mjs'

const HOUR_MS = 60 * 60 * 1000
const rows = () => SystemSettings.rawCollection()
const row = {
  read: () => rows().findOne({ _id: ROW_ID }),
  update: (fields) => rows().updateOne({ _id: ROW_ID }, { $set: fields }, { upsert: true }).then(() => undefined),
}
const state = (current) => telemetryState({
  settings: Meteor.settings,
  row: current,
  env: { SLATEBOX_TELEMETRY: process.env.SLATEBOX_TELEMETRY, DO_NOT_TRACK: process.env.DO_NOT_TRACK },
  development: Meteor.isDevelopment,
  cloud: cloudOn(),
  selfHosted: selfHostedServer(Meteor.settings),
})

const heartbeat = createHeartbeat({
  fetch: (...args) => fetch(...args),
  row,
  seats: () => Meteor.users.rawCollection().countDocuments({ isAnonymous: { $ne: true } }),
  state,
  version: release.version,
  settings: () => Meteor.settings,
})

const admin = async (userId) => {
  if (!userId || (await isInstanceAdmin(userId)) !== true) throw new Meteor.Error('denied', 'Only an administrator of this server can see this.')
}

Meteor.methods({
  async [CONSTANTS.methods.telemetry.status]() {
    await admin(this.userId)
    if (!selfHostedServer(Meteor.settings) || cloudOn()) return { selfHosted: false }
    const current = await row.read()
    return { selfHosted: true, ...telemetryView(state(current), current) }
  },
  async [CONSTANTS.methods.telemetry.set](on) {
    check(on, Boolean)
    await admin(this.userId)
    if (!selfHostedServer(Meteor.settings) || cloudOn()) throw new Meteor.Error('not-found', 'The install count is for self-hosted servers.')
    const before = state(await row.read())
    if (before.locked) throw new Meteor.Error('locked', "This server's settings turn the install count off (SLATEBOX_TELEMETRY or DO_NOT_TRACK).")
    await row.update({ off: !on, updatedAt: new Date(), updatedBy: this.userId })
    await audit.record({ scope: 'server', action: 'telemetry.changed', actor: { kind: 'person', userId: this.userId }, details: { outcome: on ? 'on' : 'off' } })
    const current = await row.read()
    return { selfHosted: true, ...telemetryView(state(current), current) }
  },
})

Meteor.startup(() => {
  if (!state(null).on && state(null).locked) return
  // The first look an hour after start (a short test run sends nothing), then hourly: sent once 7 days have passed.
  const tick = () => heartbeat.tick().catch(() => {})
  // one server sends it (two at once could each make a different installId)
  singleton('telemetry.heartbeat', HOUR_MS, tick, { firstAfterMs: HOUR_MS })
})
