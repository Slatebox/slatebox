/* eslint-disable no-console */
// The Meteor side of Admin › Installs (installs-core.mjs): the installStats collection, the
// refresh (at most every 6 hours, one process), and admin.installs (administrators of this server
// only). Slatebox Cloud only, where the people running Slatebox want to know how self-hosting is
// picked up; on another server it is off (no outbound request) unless the operator sets
// SLATEBOX_INSTALL_STATS=on. Every request goes through the safe fetch, to npm's and GitHub's API
// hosts only, and sends nothing about this server.
import { Meteor } from 'meteor/meteor'
import { singleton } from '../singleton'
import { Mongo } from 'meteor/mongo'
import CONSTANTS from '../../imports/api/common/constants'
import { isInstanceAdmin } from '../permissions'
import { cloudOn } from '../cloud-lock-meteor'
import { safeFetch } from '../common/safe-fetch.mjs'
import { ALLOW_HOSTS, createInstallStats } from './installs-core.mjs'

const InstallStats = new Mongo.Collection('installStats')
const TICK_MS = 60 * 60 * 1000
const MAX_BYTES = 2 * 1024 * 1024

export const installStatsOn = () => cloudOn() || /^on$/i.test(String(process.env.SLATEBOX_INSTALL_STATS || ''))

// Browsers learn at start whether to show the Installs page (settings.public reaches every browser).
if (Meteor.settings.public && typeof Meteor.settings.public === 'object') {
  Meteor.settings.public.installStats = { on: installStatsOn() }
}

async function get(url) {
  const accept = new URL(url).hostname === 'api.github.com' ? 'application/vnd.github+json' : 'application/json'
  const { bytes } = await safeFetch(url, { allowHosts: ALLOW_HOSTS, maxBytes: MAX_BYTES, timeoutMs: 20000, accept, userAgent: 'Slatebox admin install stats' })
  return JSON.parse(bytes.toString('utf8'))
}

export const installStats = createInstallStats({ stats: InstallStats.rawCollection(), get, enabled: installStatsOn })

Meteor.methods({
  async [CONSTANTS.methods.admin.installs]() {
    if (!this.userId || (await isInstanceAdmin(this.userId)) !== true) throw new Meteor.Error('denied', 'Only an administrator of this server can see install counts.')
    // a first look (or one after 6 hours) fetches first; otherwise the stored counts answer at once
    await installStats.refresh().catch(() => {})
    return installStats.view()
  },
})

Meteor.startup(() => {
  if (!installStatsOn()) return
  InstallStats.rawCollection().createIndex({ kind: 1, day: -1 }).catch((error) => console.warn(`install-stats: index not made (${error.message})`))
  const tick = () => installStats.refresh().catch((error) => console.warn(`install-stats: ${error.message}`))
  singleton('installStats.refresh', TICK_MS, tick, { firstAfterMs: 5 * 60 * 1000 })
})
