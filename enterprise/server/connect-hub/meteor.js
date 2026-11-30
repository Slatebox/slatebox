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
import { Mongo } from 'meteor/mongo'
import { Random } from 'meteor/random'
import { AIAudit, Organizations, Permissions } from '/imports/api/common/models'
import CONSTANTS from '/imports/api/common/constants'
import { businessActive } from '/imports/api/business/membership.mjs'
import { CONNECT_SCOPE, connectHubFlags } from '/imports/api/common/connect-protocol.mjs'
import { cloudOn } from '/server/cloud-lock-meteor'
import { loadMasterKey } from '/server/metering/vault.mjs'
import { alert, meterIo, meterSettings } from '/server/metering/meteor.js'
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

const raw = (name) => new Mongo.Collection(name).rawCollection()
const tables = {
  installs: mongoTable(raw('connectInstalls')),
  grants: mongoTable(raw('connectGrants')),
  handoffs: mongoTable(raw('connectHandoffs')),
  states: mongoTable(raw('connectOAuthStates')),
  seen: mongoTable(raw('connectSeen')),
}
const counters = raw('connectCounters')

export const hubOn = () => cloudOn() && connectHubFlags(Meteor.settings).enabled

const isTeamAdmin = async (userId, orgId) => Boolean(userId && orgId && (await Permissions.findOneAsync({ userId, orgId, claimId: CONSTANTS.claims.admin._id }, { fields: { _id: 1 } })))

// Cloud's own binding for the surface: an OpenAI-compatible provider in AI control, its key opened per request.
async function complete({ surface, request, stream, write }) {
  const bound = await aiControl.bind({ surface })
  const route = bound?.route
  if (!bound?.enabled || !route || route.error || route.protocol !== 'openai-chat') throw Object.assign(new Error('no binding'), { code: 'no_binding' })
  const key = await aiKeys.keyFor(route.provider)
  if (!key?.apiKey) throw Object.assign(new Error('no key'), { code: 'no_key' })
  const response = await fetch(`${String(route.baseUrl).replace(/\/+$/, '')}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key.apiKey}` },
    body: JSON.stringify({ ...request, model: route.model }),
    signal: AbortSignal.timeout(120_000),
  })
  if (!response.ok) throw Object.assign(new Error('upstream'), { code: `http_${response.status}` })
  let usage = {}
  let answer = null
  if (stream) {
    const decoder = new TextDecoder()
    let buffered = ''
    for await (const chunk of response.body) {
      const text = decoder.decode(chunk, { stream: true })
      write(text)
      buffered = (buffered + text).slice(-8192)
      const match = /"usage"\s*:\s*(\{[^{}]*\})/.exec(buffered)
      if (match) {
        try {
          usage = JSON.parse(match[1])
        } catch {}
      }
    }
  } else {
    answer = await response.json()
    usage = answer?.usage || {}
  }
  const tokens = { inputTokens: usage.prompt_tokens || 0, outputTokens: usage.completion_tokens || 0 }
  const { costMicros } = aiCostMicros({ model: route.model, usage: tokens, connection: `server:${route.provider}`, provider: route.provider })
  return { model: route.model, ...tokens, costMicros, response: answer && { ...answer, model: `slatebox:${surface}` } }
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
    async poolFor(orgId) {
      const org = await Organizations.findOneAsync({ _id: orgId }, { fields: { business: 1 } })
      if (!org || !businessActive(org, Date.now())) return null
      const members = Number.isInteger(org.business?.members) && org.business.members > 0 ? org.business.members : 1
      return { aiMicrosPerMonth: ((await meterSettings()).free?.aiMicrosPerMonth || 0) * members }
    },
    async policy() {
      const settings = await meterSettings()
      const day = Meteor.settings.cloudConnect?.cloudMicrosPerDay
      return { cloudMicrosPerDay: Number.isInteger(day) && day >= 0 ? day : 50_000_000, marginPercent: settings.marginPercent || 0 }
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
    complete,
    priceOf: (surface) => ({ estimateMicros: actionEstimateMicros(surface) || 5000, ceilingMicros: actionCeilingMicros(surface) }),
    // telemetry only: never a message, a prompt or an answer (relay/models.mjs TELEMETRY_FIELDS)
    telemetry: (row) => AIAudit.rawCollection().insertOne({ _id: Random.id(), kind: 'connect', ...row, created: new Date(row.created) }).catch(() => {}),
    audit: ({ action, orgId, installId, label, count, reason, vendor }) => audit.record({
      action, actor: { kind: 'system' }, via: 'system', scope: orgId, orgId,
      target: { type: 'server', id: installId, name: label },
      details: { ...(Number.isInteger(count) && { count }), ...(reason && { reason }), ...(vendor && { vendor }) },
    }),
    alert: ({ installId }) => alert(`Slatebox Cloud Connect: server ${installId} was locked out three times in an hour.`),
  })
  admin = createHubAdmin({ hub, isTeamAdmin })
  Promise.all([
    raw('connectHandoffs').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    raw('connectOAuthStates').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    raw('connectSeen').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    counters.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    raw('connectInstalls').createIndex({ orgId: 1, status: 1 }),
    raw('connectGrants').createIndex({ installId: 1, subject: 1 }),
  ]).catch((error) => console.error('[connect-hub] indexes', error?.message))
  // servers not seen for 90 days end, once a day
  Meteor.setInterval(() => {
    if (hubOn()) hub.installs.expireStale().catch((error) => console.error('[connect-hub] expiry', error?.message))
  }, 24 * 60 * 60_000)
  if (hubOn()) console.log('[connect-hub] Slatebox Cloud Connect is on')
  return hub
}

export const currentHub = () => (hubOn() ? hub : null)
export const hubAdmin = () => (hubOn() ? admin : null)

/** The device token a server's admin approved on /device (client slatebox-server, scope connect:pair). */
export async function authenticateDevice(req) {
  const found = await apiTokenService.authenticateApiRequest(req, { audience: device.resourceFor('slatebox-server', 'connect') })
  if (!found || !found.token.scopes?.includes(CONNECT_SCOPE)) return null
  const userId = found.account._id
  const grantId = found.token.deviceGrantId ?? null
  return { userId, done: (outcome) => (grantId ? device.report({ grantId, userId, ...outcome }) : undefined) }
}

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
    pairedBy: user.profile?.name || user.emails?.[0]?.address || null,
  }
}

/** The team's own daily ceiling for Connect (the Connected servers card). */
export async function setTeamCeiling(userId, orgId, dailyMicros) {
  if (!(await isTeamAdmin(userId, orgId))) throw new Meteor.Error('team_admin_required', 'Only a team owner or admin can do this.')
  await Organizations.updateAsync({ _id: orgId }, dailyMicros === null ? { $unset: { 'cloudConnect.dailyMicros': '' } } : { $set: { 'cloudConnect.dailyMicros': dailyMicros } })
  return true
}
