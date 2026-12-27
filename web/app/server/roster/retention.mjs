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
// - Whatever a feed's sync archived goes only once a later whole sync has said so too (one with no students in any class
//   says nothing), and never while the last sync failed or a removal waits for a person (stop.mjs): until then it waits.
//   What an uploaded file left out, and any row archived with no word of who said so (gone), goes only once a person has
//   confirmed it, 30 days after that. What a person took out by hand, and a disconnected roster, follow their own 30 days.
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

/** A district Clever or ClassLink sign-in ended with nothing kept of who ended it: maybe only a short list of districts. A person says whether it did leave. */
export const unsaid = (connection) => connection?.status === 'disconnected' && ['clever', 'classlink'].includes(connection.source) && !connection.disconnectedBy

/**
 * The day a gone row's 30 days start, or null while nobody has said it may go. A feed's own sync says so (gone.by sync), a
 * person who confirms does (gone.by person), and for an uploaded file only a person. A row archived with no such word waits.
 * What a person took out by hand, and a disconnected roster, need none; a past-term class of a feed goes by its dates.
 */
export function goneSince(row, connection) {
  if (unsaid(connection)) return null
  if (connection?.status === 'disconnected' || connection?.source === 'manual' || row.source === 'manual') return row.archivedAt || row.deleteDueAt || null
  if (row.gone?.by === 'person') return row.gone.at
  // a teacher's own list whose teacher is gone (service.mjs teacherGone): nobody is left to say so, so the 30 days start
  // when the teacher went, or when the row was archived if that came later
  if (connection?.ownerGoneAt && row.archivedAt) return new Date(Math.max(new Date(row.archivedAt).valueOf(), new Date(connection.ownerGoneAt).valueOf()))
  if (connection?.source === 'csv') return null
  return row.archivedAt ? row.gone?.at || null : row.deleteDueAt || null
}

/** Whether a row that is gone may be deleted now, once its 30 days are over: never while the last sync failed or a removal waits, and what a sync said only once a later whole one said it too. */
export function confirmedGone(row, connection) {
  const since = goneSince(row, connection)
  if (!since) return false
  if (connection?.status === 'disconnected' || connection?.source === 'manual' || row.source === 'manual' || connection?.ownerGoneAt) return true
  // their school's list has them under another name, and nobody has said yet whether it is them (reconcile.mjs renumbered)
  if (row.renamed) return false
  const person = row.gone?.by === 'person'
  // a feed that never comes whole still brings back whoever it lists: a person's word is enough there
  if (connection?.stopped || (connection?.lastError && !(person && connection.lastError === 'roster_partial'))) return false
  return person || Boolean(connection?.lastFullSyncAt && new Date(connection.lastFullSyncAt) > new Date(since))
}

/** When a person or class would be deleted, in ms, or null. */
export function deletesAt(row, connection) {
  const since = row.archivedAt || row.readOnly ? goneSince(row, connection) : null
  return since ? new Date(since).valueOf() + RETENTION_DAYS * DAY_MS : null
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
 *   identities   rosterIdentities rows ({ externalId, userId, archivedAt, gone: { at, by }, createdByRoster, connectionId })
 *   classes      rosterClasses rows ({ externalId, projectId, readOnly, deleteDueAt, archivedAt, gone, term })
 *   connection   the rosterConnections row ({ _id, source, status, disconnectedAt, retentionDays, lastFullSyncAt, lastError, stopped })
 *   terms        the connection's terms (for "the following term")
 * → { deleteAccounts: [userId], unlink: [{ userId, externalId }], deleteIdentities: [externalId], deleteClasses: [projectId], waiting, finished: [connectionId] }
 * waiting: how many people and classes are past their day and wait for a sync or a person to say so (confirmedGone)
 */
export function sweepDue({ identities = [], classes = [], connection = null, terms = [], now = Date.now() }) {
  const days = keepsDays(connection)
  const graceOver = (at) => Boolean(at) && new Date(at).valueOf() + RETENTION_DAYS * DAY_MS <= now
  const disconnectedOver = connection?.status === 'disconnected' && !unsaid(connection) && graceOver(connection.disconnectedAt)
  let waiting = 0
  const deleteAccounts = []
  const unlink = []
  const deleteIdentities = []
  for (const row of identities) {
    if (row.tombstone && !disconnectedOver) continue
    if (!(disconnectedOver || graceOver(row.archivedAt))) continue
    if (!disconnectedOver && !confirmedGone(row, connection)) {
      waiting += 1
      continue
    }
    // a person's word starts the 30 days again
    if (!disconnectedOver && deletesAt(row, connection) > now) continue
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
    if (!disconnectedOver && !graceOver(row.archivedAt || (pastDue(row, terms, days, now) && row.deleteDueAt))) continue
    if (!disconnectedOver && !confirmedGone(row, connection)) waiting += 1
    else if (disconnectedOver || deletesAt(row, connection) <= now) deleteClasses.push(row.projectId)
  }
  return { deleteAccounts, unlink, deleteIdentities, deleteClasses, waiting, finished: disconnectedOver ? [connection._id] : [] }
}
