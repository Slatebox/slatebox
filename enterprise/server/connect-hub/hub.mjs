// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Slatebox Cloud Connect's hub, put together from its parts over the stores it is given: memory tables
// in the tests (scripts/connect-*.test.mjs, scripts/fake-slatebox-cloud.mjs) and Mongo on Cloud
// (meteor.js). Runs only on Slatebox Cloud: meteor.js starts it where Cloud's key proves it (cloud-lock)
// and settings.cloudConnect.enabled is set; routes.mjs answers 404 otherwise.
import { CONNECT_LIMITS, connectHubFlags, hubOrgAllowed, hubServiceOn, hubVendorOn } from '/imports/api/common/connect-protocol.mjs'
import { createAssertionVerifier } from './assertion.mjs'
import { createInstalls } from './installs.mjs'
import { createGrants } from './grants.mjs'
import { createHandoffs } from './seal-to-install.mjs'
import { createConnectLimits } from './limits.mjs'
import { createConnectMeter } from './meter.mjs'
import { createBroker } from './broker.mjs'
import { createModelRelay } from './relay/models.mjs'
import { createListenRelay } from './relay/listen.mjs'

/**
 * @param {object} deps
 * @param {{ installs, grants, handoffs, states, seen }} deps.tables   store.mjs tables
 * @param {Buffer} deps.kek   Cloud's key encryption key (grants.mjs)
 */
export function createConnectHub({
  tables, kek, counter, io, settings, origin,
  poolFor = async () => null,
  policy = async () => ({ cloudMicrosPerDay: Infinity, marginPercent: 0 }),
  teamDailyMicros = async () => null,
  teamName = async () => '',
  vendorApp = async () => { throw new Error('No vendor apps.') },
  oauth, fetch, callbackPath,
  complete = async () => { throw new Error('No model binding.') },
  estimate = async () => 0,
  priceOf = () => ({ estimateMicros: 5000, ceilingMicros: 50_000 }),
  openStt = null,
  minuteMicros = () => 10_000,
  telemetry = () => {},
  toolNames = () => new Set(),
  // a team whose paired server bought its upgrade (an on-prem license): Connect is open to it, and
  // the services Cloud offers at all (settings.cloudConnect.services) are on for it
  paidOrg = () => false,
  // the server upgrade is on sale (licenses/server-upgrade.mjs onSale): any team may pair a server to
  // buy it, even one not on settings.cloudConnect.orgs. Pairing alone turns no service on (servicesFor).
  pairOpen = () => false,
  audit = () => {},
  alert = () => {},
  now = Date.now,
}) {
  const grants = createGrants({ rows: tables.grants, kek, now })
  let listen = null
  // a server removed or paused: its listening streams close at once (relay/listen.mjs)
  const installs = createInstalls({ rows: tables.installs, grants, audit, fetch, now, onEnd: (installId, status) => listen?.closeInstall(installId, status === 'suspended' ? 'paused' : 'removed') })
  const handoffs = createHandoffs({ rows: tables.handoffs, now })
  const limits = createConnectLimits({ counter })
  const meter = createConnectMeter({ io, poolFor, policy, teamDailyMicros, alert: (text) => alert({ kind: 'connect_cloud_day', text }), now })
  const verifier = createAssertionVerifier({ installs, seen: tables.seen, counter, origin, alert, now })
  const vendorOn = (vendor, orgId) => hubVendorOn(settings(), vendor, orgId)
  const broker = createBroker({
    installs, grants, handoffs, states: tables.states, vendorOn, vendorApp, oauth, limits, origin, callbackPath, fetch, audit, teamName, now,
    activeSubjects: async (installId) => (await meter.usage(installId)).people,
  })
  const relay = createModelRelay({ meter, limits, complete, estimate, priceOf, telemetry, toolNames, now })
  listen = openStt ? createListenRelay({ meter, openStt, minuteMicros, stillActive: async (installId) => (await installs.get(installId))?.status === 'active' }) : null
  const paid = (orgId) => typeof orgId === 'string' && connectHubFlags(settings()).enabled && paidOrg(orgId) === true
  const serviceOn = (service, orgId) => hubServiceOn(settings(), service, orgId) || (paid(orgId) && connectHubFlags(settings()).services[service] === true)
  const servicesFor = (orgId) => Object.fromEntries(['models', 'listen', 'broker'].map((s) => [s, serviceOn(s, orgId)]))
  return {
    verifier, installs, grants, handoffs, limits, meter, broker, relay, listen,
    orgAllowed: (orgId) => hubOrgAllowed(settings(), orgId) || paid(orgId),
    pairAllowed: (orgId) => hubOrgAllowed(settings(), orgId) || paid(orgId) || (typeof orgId === 'string' && connectHubFlags(settings()).enabled && pairOpen() === true),
    serviceOn,
    servicesFor,
    flags: () => connectHubFlags(settings()),
    teamName,
    // staff may raise a team's number of servers (settings.cloudConnect.maxInstalls[orgId])
    maxInstalls: async (orgId) => {
      const raised = settings()?.cloudConnect?.maxInstalls?.[orgId]
      return Number.isInteger(raised) && raised > 0 ? raised : CONNECT_LIMITS.installsPerTeam
    },
  }
}
