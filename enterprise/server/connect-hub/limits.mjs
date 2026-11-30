// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Slatebox Cloud Connect's abuse limits, on the window counter every app process shares
// (web/app/server/oauth/device.mjs createWindowCounter: one Mongo collection), keyed connect:<installId>…
// Meter holds (meter.mjs) are the hard limit on spending; these bound bursts and volume.
//   pairing    3 servers per team (staff may raise it per team), 5 device starts an hour per address
//              (the device flow's own counter), the team owner's email confirmed
//   OAuth      30 starts an hour per server, 5 per person; hand-off codes single use, 2 minutes;
//              grants per vendor at most twice the server's active people this month
//   refresh    12 an hour per grant
//   models     60 requests a minute per server, 10 per person
//   streams    2 at once per server, 4 per team (staff may change both)
import { CONNECT_LIMITS } from '/imports/api/common/connect-protocol.mjs'
import { HubError } from './store.mjs'

const HOUR = 60 * 60_000
const MINUTE = 60_000

export const LIMIT_RULES = Object.freeze({
  oauthInstall: Object.freeze({ count: CONNECT_LIMITS.oauthStartsPerHourPerInstall, windowMs: HOUR }),
  oauthSubject: Object.freeze({ count: CONNECT_LIMITS.oauthStartsPerHourPerSubject, windowMs: HOUR }),
  refreshGrant: Object.freeze({ count: CONNECT_LIMITS.refreshesPerHourPerGrant, windowMs: HOUR }),
  modelsInstall: Object.freeze({ count: CONNECT_LIMITS.modelRequestsPerMinutePerInstall, windowMs: MINUTE }),
  modelsSubject: Object.freeze({ count: CONNECT_LIMITS.modelRequestsPerMinutePerSubject, windowMs: MINUTE }),
  deviceAddress: Object.freeze({ count: CONNECT_LIMITS.deviceStartsPerHourPerAddress, windowMs: HOUR }),
})

/**
 * @param {{ take: (key, limit, windowMs) => Promise<{ allowed: boolean, retryAfter: number }>, peek?: Function }} counter
 */
export function createConnectLimits({ counter }) {
  async function take(rule, key) {
    const spec = LIMIT_RULES[rule]
    if (!spec) throw new Error(`connect-hub: no limit ${rule}`)
    const result = await counter.take(`connect:${rule}:${key}`, spec.count, spec.windowMs)
    if (!result.allowed) throw new HubError(429, 'rate_limited', 'Too many requests from this server. Try again in a few minutes.', { retryAfter: result.retryAfter })
  }
  /** The OAuth start: per server and per person. */
  async function oauthStart(installId, subject) {
    await take('oauthInstall', installId)
    await take('oauthSubject', `${installId}:${subject}`)
  }
  /** Each model request: per server and per person. */
  async function modelRequest(installId, subject) {
    await take('modelsInstall', installId)
    if (subject) await take('modelsSubject', `${installId}:${subject}`)
  }
  const refresh = (grantId) => take('refreshGrant', grantId)
  const deviceStart = (addressHash) => take('deviceAddress', addressHash || 'unknown')
  return { take, oauthStart, modelRequest, refresh, deviceStart }
}

/** Whether one more grant for a vendor fits: at most twice the server's active people this month. */
export function grantFits({ activeGrants, activeSubjects }) {
  return activeGrants < Math.max(1, activeSubjects) * CONNECT_LIMITS.grantsPerActiveSubject
}

/** Whether one more listening stream fits, per server and per team. */
export function streamFits({ install, team, limits = {} }) {
  return install < (limits.streamsPerInstall ?? CONNECT_LIMITS.streamsPerInstall) && team < (limits.streamsPerTeam ?? CONNECT_LIMITS.streamsPerTeam)
}
