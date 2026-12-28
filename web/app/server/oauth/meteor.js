// The Meteor side of OAuth for the hosted MCP endpoint: the collections, the MCP SDK's handlers
// (loaded the way mcp/meteor.js loads the SDK), the routes, and the two methods the consent page
// (/oauth/consent) calls. Only a signed-in, non-guest account may answer a request.
import express from 'express'
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { check, Match } from 'meteor/check'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { Organizations, Permissions, SlateApiTokens } from '../../imports/api/common/models'
import CONSTANTS from '../../imports/api/common/constants'
import { deps, registry } from '../actions/mount'
import { cloudOn } from '../cloud-lock-meteor'
import { createOAuthCore, REQUEST_ID } from './core.mjs'
import { createDeviceFlow, createWindowCounter, DeviceError, teamClaimsConfigured } from './device.mjs'
import { mountOAuth as mount } from './routes.mjs'
import { viewerClient } from './viewer.mjs'
import { phonesOn } from '../mobile/phones-meteor'
import { withPhonesSwitch } from '../mobile/phones.mjs'
import { integrationClients } from './integrations-meteor'
import { licenseIssuerConfigured } from '../licenses/issuer.mjs'
import { connectHubFlags } from '../../imports/api/common/connect-protocol.mjs'
import { growthAgentDoor } from '../growth/meteor'
import { connectionEnded } from '../connections/soon.mjs'
import { singleton } from '../singleton'
import { unusedClientDays } from './client-housekeeping.mjs'
import { departedHolds } from '../roster/departed-meteor.js'
import { agentPolicyRefusal } from '../agent-policy/hooks.mjs'
import { workOn } from '../teams/working-on.mjs'
import { outsideApps } from '../classroom/outside-search-meteor'
import { MEMBERSHIP_FIELDS, isMemberOf } from '../teams/memberships.mjs'
import { basicClientAuthOn } from './basic-auth.mjs'
import { googleDoorOn } from '../mcp/google.mjs'

/* eslint-disable camelcase, no-undef */
const load = createRequire(
  typeof __meteor_bootstrap__ === 'undefined'
    ? join(process.cwd(), 'package.json')
    : join(__meteor_bootstrap__.serverDir, 'npm', 'package.json')
)
/* eslint-enable camelcase, no-undef */

export const OAuthClients = new Mongo.Collection('oauthClients')
export const OAuthRequests = new Mongo.Collection('oauthRequests')
export const OAuthCodes = new Mongo.Collection('oauthCodes')
// Rotated refresh tokens, by hash only, until the connection they belonged to could have lapsed.
export const OAuthRefreshFamily = new Mongo.Collection('oauthRefreshFamily')

// Device-code sign-in (device.mjs): grants by hash only, and the counters its limits use.
export const OAuthDeviceGrants = new Mongo.Collection('oauthDeviceGrants')
const OAuthDeviceCounters = new Mongo.Collection('oauthDeviceCounters')

export const appOrigin = () => Meteor.settings.public?.baseUrl || Meteor.absoluteUrl()

// A team's own rule about outside apps, before one connected in no team may be allowed for it: its agent policy (read only: what an
// app does for a team is a change), then the rule for teams that hold classes (classroom/outside-apps.mjs).
const teamRefusal = async ({ userId, orgId }) =>
  (await workOn({ orgId }, () => agentPolicyRefusal(userId, { feature: 'outsideClients', probe: true })))?.reason || outsideApps.teamRefusal({ userId, orgId })
const teamName = async (orgId) => (await Organizations.findOneAsync({ _id: orgId }, { fields: { name: 1 } }))?.name || null

export const oauth = createOAuthCore({
  clients: OAuthClients,
  requests: OAuthRequests,
  codes: OAuthCodes,
  refreshFamily: OAuthRefreshFamily,
  apiTokens: SlateApiTokens,
  users: Meteor.users,
  origin: appOrigin(),
  errors: load('@modelcontextprotocol/sdk/server/auth/errors.js'),
  teamName,
  teamRefusal,
  // POST /mcp/google, the address for Google's products (mcp/google.mjs): off until settings.mcp.google.enabled
  google: googleDoorOn(Meteor.settings),
  // HTTP Basic for a client's id and secret (basic-auth.mjs): off until settings.oauth.basicClientAuth
  basicAuth: basicClientAuthOn(Meteor.settings),
  // The Slatebox viewer app (viewer.mjs): pre-registered, read only, settings.mobile.
  // It works only while phones are on (Admin › Phones, settings.mobile): mobile/phones.mjs.
  firstParty: [withPhonesSwitch(viewerClient(Meteor.settings), phonesOn)].filter(Boolean),
  // Automation services (integrations.mjs: Zapier, Make): confidential, off until Admin turns them on.
  integrations: integrationClients,
  // a token here holds only the scopes some action checks (no recipes:* or live:* without the enterprise code)
  offeredScopes: () => registry.neededScopes(),
  // an account made on the consent page to connect an agent is counted in the growth funnel (source agent)
  onConnect: growthAgentDoor,
  // what the app left is forgotten right away (server/connections)
  onEnded: connectionEnded,
  // a registered client with no live connection is removed after this many days (settings.oauth.unusedClientDays, 30)
  unusedClientDays: unusedClientDays(Meteor.settings),
})
// oauthClients.* (actions/oauth-clients.mjs): Admin's list of the registered agent apps, and removing an unused one
deps.oauthClients = oauth.housekeeping
// what a refused token is told of the team its person is in (actions/registry.mjs): nothing where they are not, or no longer
deps.teamOfApps = async ({ userId, orgId }) =>
  isMemberOf(await Meteor.users.findOneAsync({ _id: userId }, { fields: MEMBERSHIP_FIELDS }), orgId) ? { name: await teamName(orgId), why: await teamRefusal({ userId, orgId }) } : null

// A coding agent's diagrams on every server. Offered only on Slatebox Cloud: team addresses where the claim service is set up, moves
// (team:export and team:move for `slatebox migrate` / `import --from cloud`, and a self-hosted
// server's own Move to Slatebox Cloud) everywhere on Cloud, and enterprise license keys for
// self-hosted servers where Cloud holds the signing key (server/licenses).
export const device = createDeviceFlow({
  grants: OAuthDeviceGrants,
  apiTokens: SlateApiTokens,
  users: Meteor.users,
  origin: appOrigin(),
  teamName,
  counter: createWindowCounter({ collection: OAuthDeviceCounters.rawCollection() }),
  // connect: Slatebox Cloud Connect, only while settings.cloudConnect.enabled (off by default)
  // diagrams: a coding agent's diagrams (`npx slatebox-mcp connect`), on every server, Cloud or self-host
  enabled: (purpose) => purpose === 'diagrams' || (cloudOn() && (purpose === 'move' || (purpose === 'connect' ? connectHubFlags(Meteor.settings).enabled : purpose === 'license' ? licenseIssuerConfigured(Meteor.settings, process.env) : teamClaimsConfigured(Meteor.settings)))),
  pepper: Meteor.settings.cloudflare?.teamClaims?.auditPepper || 'slatebox-device',
  // Cloud Connect's /device names the team the server will be paired with, and whether the person
  // approving can pair it (a team owner or admin), before they approve
  async context(purpose, user) {
    if (purpose !== 'connect') return null
    const account = await Meteor.users.findOneAsync(user._id, { fields: { orgId: 1 } })
    if (!account?.orgId) return { team: null, teamAdmin: false }
    const org = await Organizations.findOneAsync({ _id: account.orgId }, { fields: { name: 1 } })
    const admin = await Permissions.findOneAsync({ userId: user._id, orgId: account.orgId, claimId: CONSTANTS.claims.admin._id }, { fields: { _id: 1 } })
    return { team: org?.name || null, teamAdmin: Boolean(admin) && !(await departedHolds.heldTeam(user._id, account.orgId)) }
  },
})

export function mountOAuth(app) {
  mount(app, {
    express,
    core: oauth,
    // What the metadata advertises: every scope a tool needs, from the actions.
    scopes: registry.neededScopes(),
    device,
    handlers: {
      authorizationHandler: load('@modelcontextprotocol/sdk/server/auth/handlers/authorize.js').authorizationHandler,
      tokenHandler: load('@modelcontextprotocol/sdk/server/auth/handlers/token.js').tokenHandler,
      clientRegistrationHandler: load('@modelcontextprotocol/sdk/server/auth/handlers/register.js').clientRegistrationHandler,
      revocationHandler: load('@modelcontextprotocol/sdk/server/auth/handlers/revoke.js').revocationHandler,
      metadataHandler: load('@modelcontextprotocol/sdk/server/auth/handlers/metadata.js').metadataHandler,
    },
  })
}

Meteor.startup(async () => {
  await Promise.all([
    // Requests and codes are short-lived; Mongo drops them at purgeAt (core.mjs).
    OAuthRequests.rawCollection().createIndex({ purgeAt: 1 }, { expireAfterSeconds: 0 }),
    OAuthCodes.rawCollection().createIndex({ purgeAt: 1 }, { expireAfterSeconds: 0 }),
    OAuthRefreshFamily.rawCollection().createIndex({ purgeAt: 1 }, { expireAfterSeconds: 0 }),
    OAuthRefreshFamily.rawCollection().createIndex({ tokenId: 1 }),
    OAuthDeviceGrants.rawCollection().createIndex({ purgeAt: 1 }, { expireAfterSeconds: 0 }),
    OAuthDeviceGrants.rawCollection().createIndex({ deviceHash: 1 }, { unique: true }),
    OAuthDeviceGrants.rawCollection().createIndex({ userCodeHash: 1, status: 1 }),
    OAuthDeviceCounters.rawCollection().createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    SlateApiTokens.rawCollection().createIndex({ refreshHash: 1 }, { unique: true, partialFilterExpression: { refreshHash: { $type: 'string' } } }),
    SlateApiTokens.rawCollection().createIndex({ refreshHashPrev: 1 }, { partialFilterExpression: { refreshHashPrev: { $type: 'string' } } }),
    SlateApiTokens.rawCollection().createIndex({ codeHash: 1 }, { partialFilterExpression: { codeHash: { $type: 'string' } } }),
    // the registered-client clean-up's indexes are declared in server/indexes/slate-api.mjs
  ]).catch((error) => console.error('oauth indexes', error)) // eslint-disable-line no-console
  // Registered clients nobody uses (client-housekeeping.mjs): one server removes them every six hours, a batch at a time.
  // Each run walks up to 20 batches and the next run carries on from there, so clients in use never stall the walk.
  let sweepAfter = null
  singleton('oauth.unusedClients', 6 * 60 * 60 * 1000, async () => {
    const { removed, next } = await oauth.housekeeping.sweep({ pages: 20, after: sweepAfter })
    sweepAfter = next
    if (removed.length) console.log('[oauth]', JSON.stringify({ kind: 'unusedClients.sweep', removed: removed.length, days: oauth.housekeeping.days, at: new Date().toISOString() })) // eslint-disable-line no-console
  }, { firstAfterMs: 10 * 60 * 1000 })
})

const currentUser = (userId) => (userId ? Meteor.users.findOneAsync(userId, { fields: { _id: 1, isAnonymous: 1, 'classroom.student': 1 } }) : null)

const deviceCall = async (fn) => {
  try {
    return await fn()
  } catch (error) {
    if (error instanceof DeviceError) throw new Meteor.Error(error.error, error.message)
    throw error
  }
}

Meteor.methods({
  // What the consent page shows, or null when the request is unknown, decided or lapsed.
  async [CONSTANTS.methods.oauth.describe]({ requestId }) {
    check(requestId, String)
    if (!REQUEST_ID.test(requestId)) return null
    return oauth.describeRequest(requestId, { userId: this.userId })
  },
  // Profile → Developer: the person's connected apps that lack a default permission, or were connected in no team
  // ([{ id, name, missing, team }]).
  async [CONSTANTS.methods.oauth.needsAccess]() {
    const user = await currentUser(this.userId)
    if (!user || user.isAnonymous) return []
    return oauth.connectionsMissingAccess(user._id) // eslint-disable-line no-underscore-dangle
  },
  // "Update access": a consent request for the permissions asked (none: the default ones it lacks); returns
  // { consentPath }, where the person allows or declines. Nothing changes until they allow.
  // teamId: for the team the page shows, one made while the person was in no team.
  async [CONSTANTS.methods.oauth.updateAccess]({ connectionId, scopes, teamId }) {
    check(connectionId, String)
    check(scopes, Match.Maybe([String]))
    check(teamId, Match.Maybe(String))
    try {
      const { consentPath } = await oauth.requestUpdate({ user: await currentUser(this.userId), connectionId, scopes, ...(teamId && { teamId }) })
      return { consentPath }
    } catch (error) {
      if (error.code) throw new Meteor.Error(error.code, error.message)
      throw error
    }
  },
  // The person's answer: returns { redirectTo }, the address the browser goes to next.
  // quiet: the browser sends Do Not Track or Global Privacy Control (growth.mjs privacySignal), so the connection this
  // makes is not counted in the growth funnel (onConnect is skipped for its code).
  async [CONSTANTS.methods.oauth.decide]({ requestId, allow, scopes, teamId, quiet = false }) {
    check(requestId, String)
    check(allow, Boolean)
    check(scopes, Match.Maybe([String]))
    check(teamId, Match.Maybe(String))
    check(quiet, Boolean)
    try {
      return await oauth.decide({ requestId, user: await currentUser(this.userId), allow, scopes, teamId, quiet })
    } catch (error) {
      if (error.code) throw new Meteor.Error(error.code, error.message)
      throw error
    }
  },
  // /device: what a code asks for (null when it is unknown, used or lapsed), and the person's answer.
  async [CONSTANTS.methods.oauth.deviceDescribe]({ userCode }) {
    check(userCode, String)
    return deviceCall(async () => device.describe({ userCode, user: await currentUser(this.userId) }))
  },
  async [CONSTANTS.methods.oauth.deviceDecide]({ userCode, allow, teamId }) {
    check(userCode, String)
    check(allow, Boolean)
    check(teamId, Match.Maybe(String))
    return deviceCall(async () => device.decide({ userCode, user: await currentUser(this.userId), allow, teamId }))
  },
  // After "Approve": what the command did with it (a team address claimed, or refused and why).
  async [CONSTANTS.methods.oauth.deviceOutcome]({ grant }) {
    check(grant, String)
    return deviceCall(async () => device.outcome({ grant, user: await currentUser(this.userId) }))
  },
})

// Twenty answers a minute per connection: enough for a person, not for guessing request ids.
;[CONSTANTS.methods.oauth.describe, CONSTANTS.methods.oauth.decide, CONSTANTS.methods.oauth.deviceDescribe, CONSTANTS.methods.oauth.deviceDecide, CONSTANTS.methods.oauth.needsAccess, CONSTANTS.methods.oauth.updateAccess].forEach((name) =>
  DDPRateLimiter.addRule({ type: 'method', name, connectionId: () => true }, 20, 60 * 1000)
)
// The page asks every two seconds while it waits for the outcome.
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.oauth.deviceOutcome, connectionId: () => true }, 60, 60 * 1000)
