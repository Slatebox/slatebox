/* eslint-disable no-underscore-dangle */
// While a server deletes a team, the team says so: deletingAt, written again every few seconds, so one whose server went
// down stops saying it by itself. A page loaded again meanwhile hears it in teams.mine (teams-core.mjs) and goes on saying
// "Deleting <team>…" for as long as it is true (components/teams/delete-outcome.mjs). It decides nothing: whether a team
// may be deleted, or deleted again, never depends on it. One server writes the time and another may read it, so their clocks
// are compared here: only because it is about words, and a clock that is off makes the page go by its own minute. Runs without Meteor (scripts/team-deleting-mark.test.mjs).
export const DELETING_EVERY_MS = 5000
/** One older than this was left by a server that stopped. */
export const DELETING_FRESH_MS = 20000

export const isBeingDeleted = (team, now = Date.now()) => team?.deletingAt instanceof Date && now - team.deletingAt.getTime() < DELETING_FRESH_MS

/** organizations: the driver collection. work(): the deletion; its answer or error is this one's. */
export async function whileDeleting(organizations, orgId, work, { now = Date.now, every = setInterval, stop = clearInterval } = {}) {
  // one after the other, and beside the deletion: a mark that waits or cannot be written holds nothing up, and changes
  // nothing about how it ends (the page then goes by its minute)
  let last = Promise.resolve()
  const write = (change) => {
    last = last.then(() => organizations.updateOne({ _id: orgId }, change)).catch(() => {})
    return last
  }
  write({ $set: { deletingAt: new Date(now()) } })
  const again = every(() => write({ $set: { deletingAt: new Date(now()) } }), DELETING_EVERY_MS)
  try {
    return await work()
  } finally {
    stop(again)
    // refused or failed: the team is still there, and nobody is deleting it any more
    await write({ $unset: { deletingAt: '' } })
  }
}
