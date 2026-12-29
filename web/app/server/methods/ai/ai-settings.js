// Meteor glue for the AI settings (ai-settings-core.mjs): the stores, who is an administrator or
// a team admin, and the guarded fetch every connection uses. The actions ai.get, ai.update and
// ai.check (server/actions) and every AI path (req.js, stabilityai.js, the meter) use this one
// instance; ai-control/index.mjs hands it AI control's routes and the backend's keys.
import { Meteor } from 'meteor/meteor'
import { Random } from 'meteor/random'
import CONSTANTS from '../../../imports/api/common/constants'
import { AIChoices, Permissions, ProviderKeys } from '../../../imports/api/common/models'
import { loadMasterKey } from '../../metering/vault.mjs'
import { typedKeyProblem } from '../../metering/key-box-meteor.js'
import { currentAIAction } from '../../metering/context.mjs'
import { payerOf } from '../../metering/paying-team-meteor.js'
import { createAISettings } from './ai-settings-core.mjs'
import WebSocket from 'ws'
import { MAX_CHECK_RESPONSE_BYTES, assertEndpointHost, connectionFetch, guardedLookup } from './endpoint-policy.mjs'
import { createConnectionStore } from './connection-store.mjs'
import { checkConnection } from './connection-check.mjs'
import { operatorConfig, surfaceFor } from './connections.mjs'
import { agentPolicyRefusal, policyFeatureOf } from '../../agent-policy/hooks.mjs'
import { protocolOf } from './connection-request.mjs'
import { isRealtimeProtocol } from '../../ai-control/providers.mjs'
import { checkRealtime } from '../../voice/check.mjs'
import { selfHosted } from '../../../imports/api/common/own-keys.mjs'
import { isInstanceAdmin } from '../../permissions'
import { departedHolds } from '../../roster/departed-meteor.js'

// Slatebox Cloud (any env but 'selfhost', own-keys.mjs): people's and teams' own AI must be at a
// public https address there (endpoint-policy.mjs); a self-hosted operator may allow private ones.
export const hosted = !selfHosted(Meteor.settings)

// A wrong ai.ownProviders or ai.privateEndpoints in the settings stops the start with a plain message.
operatorConfig(Meteor.settings)

// providerKeys and aiChoices through one store (connection-store.mjs), the same code the
// real-database test runs
const store = createConnectionStore({ keys: ProviderKeys.rawCollection(), choices: AIChoices.rawCollection(), newId: () => Random.id() })

// Every request to a connection connects through a lookup that applies the endpoint rules, and
// follows no redirect (endpoint-policy.mjs connectionFetch).
// Every answer is read up to a cap (endpoint-policy.mjs MAX_CONNECTION_RESPONSE_BYTES); Test
// connection reads less.
export const guardedFetch = (rules, options) => (url, init) => connectionFetch(String(url), rules, undefined, options)(url, init)

// An administrator of this server (the uberMensch claim, permissions.js isInstanceAdmin): the one
// who changes the server's AI.
export const isServerAdmin = (userId) => isInstanceAdmin(userId)

// Where changes are recorded: the AI control audit trail, set by ai-control/index.mjs once its
// store exists (it imports this file, so it hands the store in rather than this file importing it).
let auditSink = null
export const setAISettingsAudit = (record) => {
  auditSink = record
}

export const aiSettings = createAISettings({
  store,
  master: loadMasterKey(process.env),
  settings: Meteor.settings,
  hosted,
  loadUser: (id) => Meteor.users.findOneAsync(id, { fields: { orgId: 1, isAnonymous: 1, accountHold: 1, isOrgOwner: 1, teams: 1 } }),
  // for a request: the account as the team that pays for it sees it, so a team's connection answers on that team's slates
  asPayer: async (user) => (user ? (await payerOf(user)).user : user),
  isAdmin: isServerAdmin,
  isTeamAdmin: async (user) => Boolean(user?.orgId && await Permissions.findOneAsync({ userId: user._id, orgId: user.orgId, claimId: CONSTANTS.claims.admin._id }, { fields: { _id: 1 } }) && !(await departedHolds.heldTeam(user._id, user.orgId))),
  // a voice connection is tested by its socket's setup (server/voice/check.mjs), looked up with its level's rules
  check: (connection, rules) => (isRealtimeProtocol(protocolOf(connection))
    ? checkRealtime({ ...connection, protocol: protocolOf(connection) }, { connect: (url, headers) => new WebSocket(url, { headers, perMessageDeflate: false, handshakeTimeout: 10000, lookup: guardedLookup(rules) }) })
    : checkConnection(connection, { fetch: guardedFetch(rules, { maxBytes: MAX_CHECK_RESPONSE_BYTES }) })),
  assertHost: (baseUrl, rules) => assertEndpointHost(baseUrl, rules),
  keyProblem: typedKeyProblem,
  audit: (entry) => (auditSink ? auditSink(entry) : undefined),
})

function callerId() {
  const running = currentAIAction()
  if (running?.userId) return running.userId
  try {
    return Meteor.userId()
  } catch {
    return null
  }
}

// The connection that serves this AI request (see ai-settings-core.mjs resolveFor).
export function resolveRequestConnection({ feature, request = {}, userId = callerId(), useDefault = false, useFallback = false, forRequest = false }) {
  return aiSettings.resolveFor({ userId, feature, request, useDefault, useFallback, forRequest })
}

/**
 * Whether an administrator turned off the surface of this request feature (ai-settings-core.mjs
 * surfaceOff): checked before a rate limit or lock is taken, so a part that is off always answers
 * with the administrator's message. → null or { surface, message }. Never throws: a broken read
 * leaves the request to req(), which checks again.
 */
export async function surfaceOffFor({ feature, userId = callerId(), probe = false }) {
  try {
    const off = await aiSettings.surfaceOff({ userId, feature })
    if (off) return off
    // The person's team may have turned this agent feature off (its agent policy, enterprise code). A probe
    // (a page asking whether to offer the part) is answered the same, but stops nothing, so it is not logged.
    const surface = surfaceFor(feature)
    const policyFeature = policyFeatureOf(surface)
    const blocked = policyFeature ? await agentPolicyRefusal(userId, { feature: policyFeature, surface, ...(probe && { probe: true }) }) : null
    return blocked ? { surface, message: blocked.reason } : null
  } catch (error) {
    console.warn(`ai-settings: whether ${feature} is turned off could not be read: ${error.message}`)
    return null
  }
}

/**
 * The key of a service beside the models for one request (ai-settings-core.mjs auxCredential): its
 * active key in Admin → AI control, opened now, so a key replaced there is used at once; null when
 * there is none. Never throws.
 */
export async function auxCredential(provider) {
  try {
    return await aiSettings.auxCredential(provider)
  } catch (error) {
    console.warn(`ai-settings: the ${provider} key could not be read: ${error.message}`)
    return null
  }
}
