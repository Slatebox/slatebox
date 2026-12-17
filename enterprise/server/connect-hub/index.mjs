// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Slatebox Cloud Connect in the enterprise module (docs/cloud-connect.md), both sides:
//   on Slatebox Cloud   the hub (this directory): /connect/v1/*, /connect/consent, the broker's branch
//                       of the registered OAuth callback, and the Connected servers card's methods
//   on a self-hosted    the broker client (../connect): connecting a vendor account through Slatebox's
//   install             registered app, and the vault's renewals through Cloud (wired in ../meteor.js)
// Everything is off by default: settings.cloudConnect.enabled on Cloud (and Cloud's key), and
// settings.public.selfhost.cloudConnect with a paired server and its broker switched on, on an install.
import { CONNECT_VENDORS, installConnectOn } from '/imports/api/common/connect-protocol.mjs'
import { connectHost } from '/server/cloud-connect/host.mjs'
import { clientAddress } from '/server/actions/http.mjs'
import { connectHubRoutes } from './routes.mjs'
import { connectInstallRoutes } from '../connect/routes.mjs'
import { createBrokerClient } from '../connect/broker-client.mjs'

/** The hub's running instance and the callback branch the sign-in routes take (null off Cloud). */
export function registerConnectHub(api, context, { connectors }) {
  if (context?.edition !== 'cloud') return null
  let mod = null
  const hub = () => mod?.currentHub() || null
  for (const route of connectHubRoutes({
    hub,
    on: () => Boolean(mod?.hubOn()),
    settings: () => context.settings,
    origin: () => (connectors()?.origin ? connectors().origin() : ''),
    authenticateDevice: (req) => mod.authenticateDevice(req),
    teamFor: (userId) => mod.teamFor(userId),
    upgrade: () => mod?.serverUpgrade?.() || null,
    // behind the proxies, as /api/v1 counts (HTTP_FORWARDED_COUNT)
    address: (req) => clientAddress(req, Number.parseInt(process.env.HTTP_FORWARDED_COUNT, 10) || 0),
    log: (entry) => console.log('[connect-hub]', JSON.stringify(entry)), // eslint-disable-line no-console
  })) api.addRoute(route)
  // The Connected servers card (team owners and admins); nothing here is an action, a token scope or an MCP tool.
  const call = (fn) => async function method(...args) {
    const running = mod?.hubAdmin()
    if (!running) throw Object.assign(new Error('Slatebox Cloud Connect is not on.'), { error: 'not_found', reason: 'Slatebox Cloud Connect is not on.' })
    try {
      return await fn(running, this.userId, ...args)
    } catch (error) {
      throw Object.assign(new Error(error?.message || 'failed'), { error: error?.code || 'failed', reason: error?.message })
    }
  }
  const id = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value)
  api.addMethods({
    'connectHub.servers': call((admin, userId, orgId) => (id(orgId) ? admin.list(userId, orgId) : [])),
    'connectHub.suspend': call((admin, userId, orgId, installId) => admin.suspend(userId, orgId, installId)),
    'connectHub.resume': call((admin, userId, orgId, installId) => admin.resume(userId, orgId, installId)),
    'connectHub.remove': call((admin, userId, orgId, installId) => admin.remove(userId, orgId, installId)),
    'connectHub.setLimits': call((admin, userId, orgId, installId, limits) => admin.setLimits(userId, orgId, installId, limits)),
    'connectHub.setTeamCeiling': call((_admin, userId, orgId, dailyMicros) => mod.setTeamCeiling(userId, orgId, Number.isInteger(dailyMicros) && dailyMicros >= 0 ? dailyMicros : null)),
  })
  api.onStartup(async () => {
    mod = await import('./meteor.js')
    mod.startHub({ connectors })
  })
  return {
    callback: async (query) => {
      const running = hub()
      return running ? running.broker.callback(query) : null
    },
  }
}

/** On a self-hosted install: connecting vendor accounts through Slatebox Cloud (off unless paired). */
export function registerConnectInstall(api, context, { connectors }) {
  if (context?.edition === 'cloud') return
  let broker = null
  const ensure = () => {
    if (broker) return broker
    const started = connectors()
    if (!started?.vault) return null
    broker = createBrokerClient({
      pairing: connectHost.pairing,
      vault: started.vault,
      flows: started.connectFlows,
      audit: (entry) => api.audit({ ...entry, actor: entry.userId ? { kind: 'person', userId: entry.userId } : { kind: 'system' }, userId: undefined, via: 'app', scope: 'server', target: { type: 'server', name: 'This server' } }),
    })
    return broker
  }
  for (const route of connectInstallRoutes({
    broker: ensure,
    on: async () => installConnectOn(context.settings) && Boolean(await connectHost.pairing()?.serviceOn('broker')),
    userFor: async (req) => (connectors() ? connectors().userFor(req) : null),
    log: (entry) => console.log('[cloud-connect]', JSON.stringify(entry)), // eslint-disable-line no-console
  })) api.addRoute(route)
}

export const CONNECT_VENDOR_IDS = Object.freeze(Object.keys(CONNECT_VENDORS))
