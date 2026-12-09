// A self-hosted server's own record of its install registration: Admin > Registration.
//
// The installer (packages/slatebox/src/register.mjs) writes it into this server's database, in the
// systemSettings row REGISTRATION_ID, when the person who installed it chose to register (and
// again at each upgrade while registered). The server only reads it: it never sends a
// registration to Slatebox Cloud. It sends only its weekly anonymous install count
// (server/installs/telemetry-core.mjs: no email or name; off in Admin > Registration or with
// SLATEBOX_TELEMETRY=0) and feedback a person chooses to send to Slatebox (server/feedback/relay.mjs,
// signed with removeToken while registered); admins can turn that off (Admin > Feedback).
//
// The row: { state: 'registered' | 'removed', installId, email, company, version, method, os, arch,
//   teamSize, cloud (the Slatebox Cloud address it went to), removeToken, removeUrl, registeredAt,
//   lastSentAt, removedAt?, removedAtCloud? }
// removeToken lets an administrator's browser remove the registration at Slatebox Cloud from
// Admin > Registration; it can do nothing else.
//
// Pure: no Meteor.

export const REGISTRATION_ID = 'installRegistration'

const str = (v) => (typeof v === 'string' ? v : '')
const iso = (d) => (d ? new Date(d).toISOString() : null)

/** The page's view of the row (null: never registered). */
export function registrationView(doc) {
  if (!doc || (doc.state !== 'registered' && doc.state !== 'removed')) return { state: 'none' }
  const base = {
    state: doc.state,
    installId: str(doc.installId),
    cloud: str(doc.cloud),
    sent: {
      email: str(doc.email), company: str(doc.company), version: str(doc.version), method: str(doc.method), os: str(doc.os), arch: str(doc.arch), teamSize: str(doc.teamSize),
    },
    registeredAt: iso(doc.registeredAt),
    lastSentAt: iso(doc.lastSentAt),
  }
  if (doc.state === 'removed') return { ...base, sent: { email: '', company: '', version: '', method: '', os: '', arch: '', teamSize: '' }, removedAt: iso(doc.removedAt), removedAtCloud: doc.removedAtCloud === true }
  return { ...base, removeToken: str(doc.removeToken), removeUrl: str(doc.removeUrl) }
}

/**
 * The row after Remove: what was sent is dropped here too. removedAtCloud false (the browser could
 * not reach Slatebox Cloud) keeps the install id and token, so the installer removes it there at
 * its next run (slatebox upgrade or slatebox register --off).
 */
export function forgetRegistration(doc, { removedAtCloud, now = new Date() }) {
  return {
    _id: REGISTRATION_ID,
    state: 'removed',
    removedAt: now,
    removedAtCloud: Boolean(removedAtCloud),
    ...(removedAtCloud ? {} : { installId: doc.installId, cloud: doc.cloud, removeToken: doc.removeToken }),
  }
}
