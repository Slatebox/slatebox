// Term rollover and the deletion sweep. Pure: rows and a clock in, what to do out.
//
// - Rollover: once a class's term has ended, its project turns read-only with a "Last term" badge;
//   the teacher copies items forward to the new term's class in one click.
// - Last-term projects are deleted after the district's retention: by default 30 days after the
//   following term ends (a year after the term ended when no following term is known), and never
//   sooner than 30 days after we turned it read-only: the term dates come from the roster, and one
//   roster with old dates must not delete a class before anyone can put it right.
// - Leavers (archived identities) lose access at once; after 30 days their roster-made account,
//   slates and attempts are deleted. A teacher or admin is unlinked, never deleted (an account
//   that existed before the roster linked it, or one the roster made, keeps the person's own work).
// - A disconnected district: every roster-made student loses access at once and is deleted 30 days
//   later, with an audit entry and a deletion confirmation the district admin can download.
import { DAY_MS, RETENTION_DAYS, dayMs } from './model.mjs'

/** Whether a term has ended by `now` (its end date's whole day counts). */
export const termEnded = (term, now) => Boolean(term?.end) && dayMs(term.end) + DAY_MS <= now

/** Whether a term has an end that is still to come. */
export const termCurrent = (term, now) => Boolean(term?.end) && !termEnded(term, now)

/** The classes to turn read-only now: their term ended and they are not read-only yet. */
export function rolloverDue(classes = [], now = Date.now()) {
  return classes.filter((row) => !row.archivedAt && !row.readOnly && termEnded(row.term, now)).map((row) => row.externalId)
}

// When a last-term class may go: retention days after the following term ends.
export function classDeleteAfter(row, terms = [], retentionDays = RETENTION_DAYS) {
  if (!row?.term?.end) return null
  const ended = dayMs(row.term.end) + DAY_MS
  const following = terms
    .filter((t) => t.start && t.end && dayMs(t.start) >= ended - DAY_MS && t.externalId !== row.term.externalId)
    .sort((a, b) => dayMs(a.start) - dayMs(b.start))[0]
  const until = following ? dayMs(following.end) + DAY_MS : ended + 365 * DAY_MS
  return until + retentionDays * DAY_MS
}

/**
 * What the daily sweep deletes now.
 *   identities   rosterIdentities rows ({ externalId, userId, archivedAt, createdByRoster, connectionId })
 *   classes      rosterClasses rows ({ externalId, projectId, readOnly, readOnlyAt, archivedAt, term })
 *   connections  rosterConnections rows ({ _id, status, disconnectedAt, retentionDays })
 *   terms        the connection's terms (for "the following term")
 * → { deleteAccounts: [userId], unlink: [{ userId, externalId }], deleteIdentities: [externalId], deleteClasses: [projectId], finished: [connectionId] }
 */
export function sweepDue({ identities = [], classes = [], connection = null, terms = [], now = Date.now() }) {
  const days = Number.isInteger(connection?.retentionDays) && connection.retentionDays >= RETENTION_DAYS ? connection.retentionDays : RETENTION_DAYS
  const graceOver = (at) => Boolean(at) && new Date(at).valueOf() + RETENTION_DAYS * DAY_MS <= now
  const disconnectedOver = connection?.status === 'disconnected' && graceOver(connection.disconnectedAt)
  const deleteAccounts = []
  const unlink = []
  const deleteIdentities = []
  for (const row of identities) {
    if (row.tombstone && !disconnectedOver) continue
    if (!(disconnectedOver || graceOver(row.archivedAt))) continue
    if (row.userId) {
      // a roster-made student account goes; a teacher or admin keeps theirs (their own work is theirs), and so does
      // anyone listed as a student whose account is not a student's (service.mjs sweep reads the account)
      if (row.createdByRoster && row.role === 'student') deleteAccounts.push(row.userId)
      else unlink.push({ userId: row.userId, externalId: row.externalId })
    }
    // a tombstone outlives the account it stopped (until the district goes)
    if (!row.tombstone || disconnectedOver) deleteIdentities.push(row.externalId)
  }
  const deleteClasses = []
  for (const row of classes) {
    if (!row.projectId) continue
    if (disconnectedOver || graceOver(row.archivedAt)) {
      deleteClasses.push(row.projectId)
      continue
    }
    // readOnlyAt is ours, not the roster's; without it the class waits (the sweep writes it first)
    const after = row.readOnly && graceOver(row.readOnlyAt) ? classDeleteAfter(row, terms, days) : null
    if (after && after <= now) deleteClasses.push(row.projectId)
  }
  return { deleteAccounts, unlink, deleteIdentities, deleteClasses, finished: disconnectedOver ? [connection._id] : [] }
}
