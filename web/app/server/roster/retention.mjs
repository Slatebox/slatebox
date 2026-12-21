// Term rollover and the deletion sweep. Pure: rows and a clock in, what to do out.
//
// - Rollover: once a class's term has ended, its project turns read-only with a "Last term" badge;
//   the teacher copies items forward to the new term's class in one click.
// - Last-term projects are deleted after the district's retention: by default 30 days after the
//   following term ends (a year after the term ended when no following term is known), and never
//   sooner than 30 days after the day its dates first said so here (deleteDueAt): the dates come from
//   the roster, and one roster with old dates must not delete a class before anyone can put it right.
// - Leavers (archived identities) lose access at once; after 30 days their roster-made account,
//   slates and attempts are deleted. A teacher or admin is unlinked, never deleted (an account
//   that existed before the roster linked it, or one the roster made, keeps the person's own work).
// - Whatever a sync archived goes only once a later whole sync has said so too, and never while the last sync failed or a
//   removal waits for a person (stop.mjs): until then it waits. An uploaded file may never be followed by another, so
//   its admin sees what is deleted and when (deletesAt) and can keep it (keep). What a person took out by hand, and a
//   disconnected roster, are not a sync's and follow their own 30 days.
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

/** Whether a sync's word that a row is gone may delete it now; since: when the sync first said so. */
export function confirmedGone(row, connection, since) {
  if (connection?.status === 'disconnected' || connection?.source === 'manual' || row.source === 'manual') return true
  if (connection?.stopped || connection?.lastError || row.keep) return false
  return connection?.source === 'csv' || Boolean(connection?.lastFullSyncAt && new Date(connection.lastFullSyncAt) > new Date(since))
}

/** When a person or class would be deleted, in ms, or null: 30 days after it was archived, or its dates first made a past-term class due. */
export function deletesAt(row) {
  const grace = (at) => new Date(at).valueOf() + RETENTION_DAYS * DAY_MS
  if (row.archivedAt) return grace(row.archivedAt)
  return row.readOnly && row.deleteDueAt ? grace(row.deleteDueAt) : null
}

/** Whether a past-term class's dates say it may go now. The sweep writes the day they first did (deleteDueAt), and takes it off when they no longer do. */
export function pastDue(row, terms = [], days = RETENTION_DAYS, now = Date.now()) {
  const after = row.readOnly && !row.archivedAt ? classDeleteAfter(row, terms, days) : null
  return Boolean(after && after <= now)
}
/** How many days this connection keeps a past-term class after the following term. */
export const keepsDays = (connection) => (Number.isInteger(connection?.retentionDays) && connection.retentionDays >= RETENTION_DAYS ? connection.retentionDays : RETENTION_DAYS)

/**
 * What the daily sweep deletes now.
 *   identities   rosterIdentities rows ({ externalId, userId, archivedAt, createdByRoster, connectionId })
 *   classes      rosterClasses rows ({ externalId, projectId, readOnly, deleteDueAt, archivedAt, term })
 *   connection   the rosterConnections row ({ _id, source, status, disconnectedAt, retentionDays, lastFullSyncAt, lastError, stopped })
 *   terms        the connection's terms (for "the following term")
 * → { deleteAccounts: [userId], unlink: [{ userId, externalId }], deleteIdentities: [externalId], deleteClasses: [projectId], waiting, finished: [connectionId] }
 * waiting: how many people and classes are past their day and wait for a sync to say it again (confirmedGone)
 */
export function sweepDue({ identities = [], classes = [], connection = null, terms = [], now = Date.now() }) {
  const days = keepsDays(connection)
  const graceOver = (at) => Boolean(at) && new Date(at).valueOf() + RETENTION_DAYS * DAY_MS <= now
  const disconnectedOver = connection?.status === 'disconnected' && graceOver(connection.disconnectedAt)
  let waiting = 0
  const deleteAccounts = []
  const unlink = []
  const deleteIdentities = []
  for (const row of identities) {
    if (row.tombstone && !disconnectedOver) continue
    if (!(disconnectedOver || graceOver(row.archivedAt))) continue
    if (!confirmedGone(row, connection, row.archivedAt)) {
      waiting += 1
      continue
    }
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
    const due = disconnectedOver ? now : deletesAt(row)
    if (!due || due > now || !(disconnectedOver || row.archivedAt || pastDue(row, terms, days, now))) continue
    if (disconnectedOver || confirmedGone(row, connection, row.archivedAt || row.deleteDueAt)) deleteClasses.push(row.projectId)
    else waiting += 1
  }
  return { deleteAccounts, unlink, deleteIdentities, deleteClasses, waiting, finished: disconnectedOver ? [connection._id] : [] }
}
