// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The Connected servers card on Cloud (web/app/imports/ui/components/teams/connect/ConnectedServersCard.jsx),
// for the team's owners and admins: each paired server with its label, address, key fingerprint,
// version, last contact, connections by vendor, people this month and use, and Pause, Turn back on,
// Remove and the per-server share of the team's daily ceiling. Staff suspend through the same calls.
import { HubError } from './store.mjs'

const publicServer = (doc, usage, grants) => ({
  id: doc._id,
  label: doc.label,
  origin: doc.origin,
  originVerified: Boolean(doc.originVerifiedAt),
  fingerprint: doc.fingerprint,
  version: doc.version,
  status: doc.status,
  pairedAt: doc.pairedAt,
  lastSeenAt: doc.lastSeenAt,
  removedAt: doc.removedAt || null,
  limits: doc.limits || {},
  grants,
  usage,
})

/**
 * @param {object} deps
 * @param {ReturnType<import('./hub.mjs').createConnectHub>} deps.hub
 * @param {(userId: string, orgId: string) => Promise<boolean>} deps.isTeamAdmin
 */
export function createHubAdmin({ hub, isTeamAdmin }) {
  async function own(userId, orgId, installId = null) {
    if (!userId || !orgId || !(await isTeamAdmin(userId, orgId))) throw new HubError(403, 'team_admin_required', 'Only a team owner or admin can do this.')
    if (!installId) return null
    const doc = await hub.installs.get(installId)
    if (!doc || doc.orgId !== orgId) throw new HubError(404, 'not_found', 'There is no such server in this team.')
    return doc
  }
  async function list(userId, orgId) {
    await own(userId, orgId)
    const docs = (await hub.installs.forOrg(orgId)).filter((doc) => doc.status !== 'revoked' && doc.status !== 'expired')
    return Promise.all(docs.map(async (doc) => publicServer(doc, await hub.meter.usage(doc._id), await hub.grants.countsByVendor(doc._id))))
  }
  async function suspend(userId, orgId, installId) {
    await own(userId, orgId, installId)
    return hub.installs.suspend(installId, { reason: 'team' })
  }
  async function resume(userId, orgId, installId) {
    await own(userId, orgId, installId)
    return hub.installs.resume(installId)
  }
  async function remove(userId, orgId, installId) {
    await own(userId, orgId, installId)
    return hub.installs.revoke(installId, { by: userId, reason: 'team' })
  }
  async function setLimits(userId, orgId, installId, limits) {
    await own(userId, orgId, installId)
    // a team admin sets the share and the streams; the number of servers is staff's (settings)
    const { maxInstalls: _staffOnly, ...allowed } = limits || {}
    return hub.installs.setLimits(installId, allowed)
  }
  return { list, suspend, resume, remove, setLimits }
}
