// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The Microsoft vendor as the recipes runtime starts it (enterprise/server/recipes/index.mjs
// VENDOR_FACTORIES): runtime deps in ({ store, clock, trigger, settings, log }), the vault, Graph's
// guarded fetch and the Microsoft account rows borrowed from the running integrations
// (connectors-hand-off), Graph's subscriptions and each file's last content tag kept as rows in the
// runtime's recipeLedger (kinds microsoft.subscription, microsoft.tag). Its timers run on every
// process and are safe with many: the poll checks each recipe at its own cadence; a change is one
// debounced trigger, however many processes saw it.
//   every minute   active Microsoft recipes are watched (push, when this server is reachable over
//                  https and a watch secret is set) and polled
//   every 15 min   subscriptions ending within 3 days are renewed; those no active recipe needs are deleted
// The watch secret: settings.recipes.microsoftWatchSecret, else one derived from
// settings.recipes.googleWatchSecret (so an install that pushes for Google pushes for Microsoft too).
import { createHmac } from 'node:crypto'
import { recipeConnectors } from '../connectors-hand-off.mjs'
import { createVendor } from './index.mjs'
import { GRAPH_BASE } from './session.mjs'
import { LIFECYCLE_PATH, NOTIFY_PATH } from './watch.mjs'

const MICROSOFT_ADDRESS = 'microsoft://graph'

/** Graph's subscriptions and the files' content tags as recipeLedger rows. */
export function ledgerGraphStores(ledger) {
  const sid = (id) => `msub:${id}`
  const tid = (id) => `mtag:${id}`
  const back = (row) => (row ? { ...row, _id: row.rowId } : null)
  const many = async (query) => (await ledger.find({ kind: 'microsoft.subscription', ...query }, { limit: 5000 }).toArray()).map(back)
  return {
    subs: {
      put: (row) => ledger.updateOne({ _id: sid(row._id) }, { $set: { ...row, _id: sid(row._id), rowId: row._id, kind: 'microsoft.subscription' } }, { upsert: true }),
      get: async (id) => back(await ledger.findOne({ _id: sid(id) })),
      remove: (id) => ledger.deleteOne({ _id: sid(id) }),
      bySubscription: async (subscriptionId) => back(await ledger.findOne({ kind: 'microsoft.subscription', subscriptionId })),
      forOwnerDrive: (ownerId, driveId) => many({ ownerId, driveId }),
      forOwner: (ownerId) => many({ ownerId }),
      expiring: (before) => many({ expiresAt: { $lt: before } }),
      all: () => many({}),
    },
    tags: {
      get: (id) => ledger.findOne({ _id: tid(id) }),
      put: (id, row) => ledger.updateOne({ _id: tid(id) }, { $set: { ...row, kind: 'microsoft.tag' } }, { upsert: true }),
    },
  }
}

/** The secret clientState is signed with: its own setting, else derived from Google's watch secret. */
export function microsoftWatchSecret(settings = {}) {
  const own = settings.recipes?.microsoftWatchSecret
  if (typeof own === 'string' && own.length >= 16) return own
  const google = settings.recipes?.googleWatchSecret
  return typeof google === 'string' && google ? createHmac('sha256', google).update('microsoft-graph-watch').digest('hex') : null
}

export function microsoftVendorFactory({ store, clock = Date.now, trigger, settings = {}, log = () => {}, timers = { setInterval, clearInterval } }) {
  const connectors = () => {
    const found = recipeConnectors()
    if (!found?.microsoft) throw Object.assign(new Error('Connect Microsoft again (Import a diagram › SharePoint or OneDrive).'), { name: 'SignInNeeded', code: 'needs_sign_in' })
    return found
  }
  const watchStore = ledgerGraphStores(store.ledger)
  const origin = () => String(settings.public?.siteUrl || process.env.ROOT_URL || '').replace(/\/+$/, '')
  const secret = () => microsoftWatchSecret(settings)
  const instances = {
    get: (id) => store.instances.findOne({ _id: id }),
    active: () => store.instances.find({ state: 'active', 'match.microsoft.items.0': { $exists: true } }, { limit: 500 }).toArray(),
    forOwnerDrive: (ownerId, driveId) => store.instances.find({ state: 'active', ownerId, 'match.microsoft.drives': driveId }, { limit: 200 }).toArray(),
  }
  const vendor = createVendor({
    accountOf: async (userId) => (await connectors().microsoft.accounts.get(userId)) || null,
    tokenFor: (userId, { force = false } = {}) => connectors().vault.tokenFor(userId, MICROSOFT_ADDRESS, { force }),
    fetch: (...args) => connectors().microsoft.fetch(...args),
    base: GRAPH_BASE,
    watch: { store: watchStore, instances, secret: () => secret() || '', origin },
    trigger: (instanceId, event) => trigger({ _id: instanceId }, event),
    log,
    now: clock,
  })

  // Push only where Graph can reach this server and clientState can be signed.
  const pushable = () => Boolean(secret()) && /^https:\/\//.test(origin())
  async function tick() {
    if (!recipeConnectors()?.microsoft) return
    if (pushable()) for (const instance of await instances.active()) await vendor.activated(instance).catch(() => {})
    await vendor._graph.poll().catch((error) => log({ kind: 'graph_poll_failed', code: error?.code || null }))
  }
  async function tidy() {
    if (!recipeConnectors()?.microsoft) return
    // subscriptions no active recipe needs any more (a recipe deleted while this process was down) are deleted
    let stale = false
    for (const row of await watchStore.subs.all()) if (!(await instances.forOwnerDrive(row.ownerId, row.driveId)).length) stale = true
    if (stale) await vendor.deactivated(null).catch(() => {})
    await vendor._graph.renew().catch(() => {})
  }
  const every = [timers.setInterval(() => void tick(), 60000), timers.setInterval(() => void tidy(), 15 * 60000)]
  for (const timer of every) timer?.unref?.()
  vendor.stop = () => every.forEach((timer) => timers.clearInterval(timer))
  vendor.tick = tick
  vendor.tidy = tidy
  return vendor
}
microsoftVendorFactory.routes = () => [
  { method: 'POST', path: NOTIFY_PATH, raw: true, vendor: 'microsoft' },
  { method: 'POST', path: LIFECYCLE_PATH, raw: true, vendor: 'microsoft' },
]
