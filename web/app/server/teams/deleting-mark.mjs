/* eslint-disable no-underscore-dangle */
// While a server deletes a team, the team says so: deletingAt, written again every few seconds, so one whose server went
// down stops saying it by itself. A page loaded again meanwhile hears it in teams.mine (teams-core.mjs) and goes on saying
// "Deleting <team>…" for as long as it is true (components/teams/delete-outcome.mjs). It also keeps a team to one deletion
// at a time (takeDeletion): a second press while a server is at it follows the first. Whose turn it is
// goes by the database's clock alone; only the words (isBeingDeleted) are read by a server's own.
// deletionBegunAt stays on a team from the first thing that went until the team itself does: a deletion that stopped in
// between is said to its owner, who finishes it by deleting the team again. Runs without Meteor (scripts/team-deleting-mark.test.mjs).
import { randomUUID } from 'node:crypto'

export const DELETING_EVERY_MS = 5000
/** One older than this was left by a server that stopped. */
export const DELETING_FRESH_MS = 20000

export const isBeingDeleted = (team, now = Date.now()) => team?.deletingAt instanceof Date && now - team.deletingAt.getTime() < DELETING_FRESH_MS

/** Its deletion was begun, is not done, and no server is at it now. */
export const isDeletionUnfinished = (team, now = Date.now()) => !isBeingDeleted(team, now) && (team?.deletionBegunAt instanceof Date || team?.deletingAt instanceof Date)

/**
 * Takes the team's deletion for this caller, in one write, by the database's clock alone. → who holds it now (this caller's
 * own word), or null: a server is at it, or there is no such team.
 */
export async function takeDeletion(organizations, orgId) {
  const by = randomUUID()
  const { matchedCount } = await organizations.updateOne(
    { _id: orgId, $or: [{ deletingAt: null }, { $expr: { $lte: ['$deletingAt', { $subtract: ['$$NOW', DELETING_FRESH_MS] }] } }] },
    { $currentDate: { deletingAt: true }, $set: { deletingBy: by } },
  )
  return matchedCount === 1 ? by : null
}

/**
 * Somebody joins only a team that stands and that nobody is deleting (by the database's clock) or has begun to delete. The
 * membership is written in one transaction with the team's own row, which takeDeletion and the deletion's last step write as
 * well: so either the deletion finds the new member and refuses, or whoever joins is refused, whatever the moment.
 *   together(work)  runs work(session) in a transaction and answers what it answers
 *   join(session)   writes the membership
 * → join's answer, or null: nothing was written
 */
export function whileItStands({ organizations, together }, orgId, join) {
  return together(async (session) => {
    const { matchedCount } = await organizations.updateOne(
      { _id: orgId, deletionBegunAt: null, $or: [{ deletingAt: null }, { $expr: { $lte: ['$deletingAt', { $subtract: ['$$NOW', DELETING_FRESH_MS] }] } }] },
      { $currentDate: { lastJoinAt: true } },
      { session },
    )
    return matchedCount === 1 ? join(session) : null
  })
}

/** organizations: the driver collection. by: takeDeletion's answer. work(): the deletion; its answer or error is this one's. */
export async function whileDeleting(organizations, orgId, by, work, { every = setInterval, stop = clearInterval } = {}) {
  // one after the other, and beside the deletion: a mark that waits or cannot be written holds nothing up, and changes
  // nothing about how it ends (the page then goes by its minute). Only its own: one that stalled so long that another
  // server took over neither renews nor removes that one's
  let last = Promise.resolve()
  const write = (change) => {
    last = last.then(() => organizations.updateOne({ _id: orgId, deletingBy: by }, change)).catch(() => {})
    return last
  }
  const again = every(() => write({ $currentDate: { deletingAt: true } }), DELETING_EVERY_MS)
  try {
    return await work()
  } finally {
    stop(again)
    // refused or failed: the team is still there, and nobody is deleting it any more
    await write({ $unset: { deletingAt: '', deletingBy: '' } })
  }
}
