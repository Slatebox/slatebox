// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
/* eslint-disable no-console */
//
// The Meteor side of Slatebox Cloud Connect's hub (hub.mjs), on Slatebox Cloud only: the collections,
// Cloud's key, the meter's stores, the team's pool and balance, Slatebox's registered vendor apps,
// Cloud's own model bindings, the device token check and the team's activity log. Started by
// ./index.mjs at startup; does nothing (and every route answers 404) unless Cloud's key proves this is
// Cloud and settings.cloudConnect.enabled is set.
import { Meteor } from 'meteor/meteor'
import { singleton } from '/server/singleton'
import { Mongo } from 'meteor/mongo'
import { Random } from 'meteor/random'
import { AIAudit, Organizations, Permissions, SlateApiTokens } from '/imports/api/common/models'
import CONSTANTS from '/imports/api/common/constants'
import { CONNECT_LIMITS, CONNECT_SCOPE, connectHubFlags } from '/imports/api/common/connect-protocol.mjs'
import { cloudOn } from '/server/cloud-lock-meteor'
import { departedHolds } from '/server/roster/departed-meteor.js'
import { loadMasterKey } from '/server/metering/vault.mjs'
import { alert, meterIo, meterSettings, poolFor as personPoolFor } from '/server/metering/meteor.js'
import { creditsForPool } from '/server/metering/pool.mjs'
import { actionCeilingMicros, actionEstimateMicros, aiCostMicros } from '/server/metering/prices.mjs'
import { audit } from '/server/audit/recorder.mjs'
import apiTokenService from '/server/api-token-auth.mjs'
import { createWindowCounter } from '/server/oauth/device.mjs'
import { device } from '/server/oauth/meteor'
import { aiControl, aiKeys } from '/server/ai-control/index.mjs'
import * as oauth from '../oauth.mjs'
import { mongoTable } from './store.mjs'
import { createConnectHub } from './hub.mjs'
import { createHubAdmin } from './admin.mjs'
import { createVendorApps } from './vendor-apps.mjs'
import { createUpstream } from './relay/upstream.mjs'
import { onpremOrgs, onpremSeats, serverUpgradeNow } from '/server/licenses/meteor'
import { namePart, shownName } from '/imports/api/common/person-name.mjs'

// Each collection is made once, here: Meteor refuses a second Mongo.Collection of the same name, so the
// indexes below use these (a second new Mongo.Collection('connectHandoffs') crashed Cloud at start the
// moment settings.cloudConnect.enabled was set).
const raw = (name) => new Mongo.Collection(name).rawCollection()
const collections = {
  installs: raw('connectInstalls'),
  grants: raw('connectGrants'),
  handoffs: raw('connectHandoffs'),
  states: raw('connectOAuthStates'),
  seen: raw('connectSeen'),
}
const tables = Object.fromEntries(Object.entries(collections).map(([name, collection]) => [name, mongoTable(collection)]))
const counters = raw('connectCounters')

export const hubOn = () => cloudOn() && connectHubFlags(Meteor.settings).enabled

const isTeamAdmin = async (userId, orgId) => Boolean(userId && orgId && (await Permissions.findOneAsync({ userId, orgId, claimId: CONSTANTS.claims.admin._id }, { fields: { _id: 1 } })) && !(await departedHolds.heldTeam(userId, orgId)))

// Cloud's own binding for the surface: an OpenAI-compatible provider in AI control, its key opened per
// request; the call, the stream reading and the cost in relay/upstream.mjs.
const upstream = createUpstream({
  async bind(surface) {
    const bound = await aiControl.bind({ surface })
    const route = bound?.route
    return bound?.enabled && route && !route.error && route.protocol === 'openai-chat' ? { model: route.model, baseUrl: route.baseUrl, provider: route.provider } : null
  },
  keyFor: async (provider) => (await aiKeys.keyFor(provider))?.apiKey || null,
  costOf: ({ model, provider, inputTokens, outputTokens }) => aiCostMicros({ model, usage: { inputTokens, outputTokens }, connection: `server:${provider}`, provider }).costMicros,
})

// The Cloud team's Business pool this month, as a member's (metering/meteor.js poolFor: the members it
// pays for, else its billable members): its agent micros and its voice minutes.
// A team whose paired server bought its upgrade (an on-prem license, server-upgrade.mjs) shares the
// same allowance, its seats as the members, when the team has no Business of its own.
async function teamPoolFor(orgId) {
  let pool = await personPoolFor({ _id: `connect:${orgId}`, orgId })
  if (!pool) {
    const seats = await onpremSeats(orgId).catch(() => 0)
    if (seats > 0) pool = { id: `onprem:${orgId}`, members: seats }
  }
  if (!pool) return null
  const { free } = creditsForPool(await meterSettings(), pool)
  return { aiMicrosPerMonth: free.aiMicrosPerMonth || 0, voiceMinutesPerMonth: free.voiceMinutesPerMonth || 0 }
}

// Teams whose paired server bought its upgrade, kept a minute (the hub asks on every signed request).
let paidOrgs = { set: new Set(), until: 0, loading: false }
function paidOrg(orgId) {
  if (paidOrgs.until < Date.now() && !paidOrgs.loading) {
    paidOrgs.loading = true
    onpremOrgs().then((set) => { paidOrgs = { set, until: Date.now() + 60_000, loading: false } }, () => { paidOrgs.loading = false })
  }
  return paidOrgs.set.has(orgId)
}

const ALERTS = {
  connect_bad_signatures: ({ address }) => `Slatebox Cloud Connect: one address (${address}) sent bad signatures past the limit three times in an hour.`,
  connect_cloud_day: ({ text }) => text,
}

let hub = null
let admin = null
export function startHub({ connectors }) {
  const master = loadMasterKey()
  if (!master) {
    console.warn('[connect-hub] no key encryption key: Slatebox Cloud Connect stays off')
    return null
  }
  const vendorApp = createVendorApps({
    apps: async () => (connectors()?.integrationApps ? connectors().integrationApps.apps() : {}),
    discover: (address) => oauth.discoverSignIn({ address, fetch: connectors()?.signInFetch || fetch }),
  })
  hub = createConnectHub({
    tables,
    kek: master.key,
    counter: createWindowCounter({ collection: counters }),
    io: meterIo,
    settings: () => Meteor.settings,
    origin: () => new URL(Meteor.absoluteUrl()).origin,
    poolFor: teamPoolFor,
    paidOrg,
    // a team may pair a server to buy its upgrade, allow-listed or not (no service comes with pairing)
    pairOpen: () => Boolean(serverUpgradeNow()?.onSale()),
    async policy() {
      const settings = await meterSettings()
      const own = (value, fallback) => (Number.isInteger(value) && value >= 0 ? value : fallback)
      return {
        cloudMicrosPerDay: own(Meteor.settings.cloudConnect?.cloudMicrosPerDay, CONNECT_LIMITS.cloudMicrosPerDayDefault),
        teamMicrosPerDay: own(Meteor.settings.cloudConnect?.teamMicrosPerDay, CONNECT_LIMITS.teamMicrosPerDayDefault),
        marginPercent: settings.marginPercent || 0,
      }
    },
    async teamDailyMicros(orgId) {
      const org = await Organizations.findOneAsync({ _id: orgId }, { fields: { cloudConnect: 1 } })
      return Number.isInteger(org?.cloudConnect?.dailyMicros) ? org.cloudConnect.dailyMicros : null
    },
    teamName: async (orgId) => (await Organizations.findOneAsync({ _id: orgId }, { fields: { name: 1 } }))?.name || '',
    vendorApp,
    oauth,
    fetch: (...args) => (connectors()?.signInFetch || fetch)(...args),
    callbackPath: oauth.CALLBACK_PATH,
    complete: upstream.complete,
    estimate: upstream.estimate,
    priceOf: (surface) => ({ estimateMicros: actionEstimateMicros(surface) || 5000, ceilingMicros: actionCeilingMicros(surface) }),
    // telemetry only: never a message, a prompt or an answer (relay/models.mjs TELEMETRY_FIELDS)
    telemetry: (row) => AIAudit.rawCollection().insertOne({ _id: Random.id(), kind: 'connect', ...row, created: new Date(row.created) }).catch(() => {}),
    audit: ({ action, orgId, installId, label, count, reason, vendor }) => audit.record({
      action, actor: { kind: 'system' }, via: 'system', scope: orgId, orgId,
      target: { type: 'server', id: installId, name: label },
      details: { ...(Number.isInteger(count) && { count }), ...(reason && { reason }), ...(vendor && { vendor }) },
    }),
    alert: (entry) => alert((ALERTS[entry?.kind] || (() => `Slatebox Cloud Connect: ${entry?.kind || 'alert'}`))(entry || {})),
  })
  admin = createHubAdmin({ hub, isTeamAdmin })
  // nothing is written while Connect is off, not even its indexes
  if (hubOn()) Promise.all([
    collections.handoffs.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    collections.states.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    collections.seen.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    counters.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    collections.installs.createIndex({ orgId: 1, status: 1 }),
    collections.grants.createIndex({ installId: 1, subject: 1 }),
  ]).catch((error) => console.error('[connect-hub] indexes', error?.message))
  // servers not seen for 90 days end, once a day; soon after a start too: a server updated more often than daily never
  // reaches its 24th hour (still once a day in all, singleton.js)
  singleton('connectHub.expireStale', 24 * 60 * 60_000, async () => {
    if (hubOn()) await hub.installs.expireStale().catch((error) => console.error('[connect-hub] expiry', error?.message))
  }, { firstAfterMs: 10 * 60_000 })
  if (hubOn()) console.log('[connect-hub] Slatebox Cloud Connect is on')
  return hub
}

export const currentHub = () => (hubOn() ? hub : null)
/** The server upgrade sold through the hub's signed routes (null where it is not sold). */
export const serverUpgrade = () => serverUpgradeNow()
export const hubAdmin = () => (hubOn() ? admin : null)

/**
 * The device token a server's admin approved on /device (client slatebox-server, scope connect:pair),
 * with the signing key and address that approval named, and consume(): the token used up, true for
 * the one request that did it.
 */
export async function authenticateDevice(req) {
  const found = await apiTokenService.authenticateApiRequest(req, { audience: device.resourceFor('slatebox-server', 'connect') })
  if (!found || !found.token.scopes?.includes(CONNECT_SCOPE)) return null
  const userId = found.account._id
  const tokenId = found.token._id
  const grantId = found.token.deviceGrantId ?? null
  return {
    userId,
    // the team the approval was for (web/app/server/oauth/device.mjs)
    teamId: found.token.orgId ?? null,
    binding: found.token.binding || null,
    consume: async () => (await SlateApiTokens.updateAsync({ _id: tokenId, userId, revokedAt: null }, { $set: { revokedAt: Date.now() } })) === 1,
    done: (outcome) => (grantId ? device.report({ grantId, userId, ...outcome }) : undefined),
  }
}

const nameOf = (profile = {}) => (namePart(profile?.name) || shownName({ profile })).slice(0, 80) || 'A team admin'

/** The approver's team: they must be its admin; their email confirmed. */
export async function teamFor(userId) {
  const user = await Meteor.users.findOneAsync(userId, { fields: { orgId: 1, emails: 1, profile: 1, isAnonymous: 1 } })
  if (!user?.orgId || user.isAnonymous) return null
  const org = await Organizations.findOneAsync({ _id: user.orgId }, { fields: { name: 1 } })
  return {
    orgId: user.orgId,
    name: org?.name || '',
    isAdmin: await isTeamAdmin(userId, user.orgId),
    ownerConfirmed: Boolean(user.emails?.[0]?.verified),
    // the approver's name, never their email address (the server is told it)
    pairedBy: nameOf(user.profile),
  }
}

/** The team's own daily ceiling for Connect (the Connected servers card). */
export async function setTeamCeiling(userId, orgId, dailyMicros) {
  if (!(await isTeamAdmin(userId, orgId))) throw new Meteor.Error('team_admin_required', 'Only a team owner or admin can do this.')
  await Organizations.updateAsync({ _id: orgId }, dailyMicros === null ? { $unset: { 'cloudConnect.dailyMicros': '' } } : { $set: { 'cloudConnect.dailyMicros': dailyMicros } })
  return true
}
