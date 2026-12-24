/* eslint-disable no-underscore-dangle, no-await-in-loop, no-restricted-syntax */
// Someone's way out of a team that stopped part way (a server went down) is finished by itself, with nobody pressing anything:
// one server does it, shortly after a start and every few minutes (methods/team-member-slates.js). Two things say that one is
// unfinished: a removal's record with no doneAt (removals.mjs), and leavingTeams on the account, written with the end of the
// membership and taken off as the very last step (teams-core.mjs leave, and the removal).
// Each step of both looks for what is still to do, so running one again moves nothing twice; the activity log is asked first.
// Runs without Meteor (scripts/hand-over-work.test.mjs).
import { MEMBERSHIP_FIELDS, membershipsOf } from './memberships.mjs'

/** One that began less than this ago may still be running. */
export const STILL_RUNNING_MS = 5 * 60_000
export const FINISH_EVERY_MS = 10 * 60_000
/** After so many tries it is left alone, and the server's log says so; removing or leaving again still finishes it. */
export const FINISH_TRIES = 5

/**
 *   users                              raw collection
 *   removals()                         removals.mjs
 *   takeOut({ orgId, memberId, by })   the removal's own steps
 *   leave(userId, orgId)               teams-core.mjs
 *   log(line)                          the server's log: counts, record ids and error codes, nothing about anyone
 * → finishLeaving() → { finished, failed, givenUp }
 */
export function createFinishLeaving({ users, removals, takeOut, leave, now = Date.now, log = () => {} }) {
  const membershipIn = (person, orgId) => membershipsOf(person).find((one) => one.orgId === orgId) || null

  async function removal(row) {
    const person = await users.findOne({ _id: row.from }, { projection: { ...MEMBERSHIP_FIELDS, leavingTeams: 1 } })
    const membership = membershipIn(person, row.orgId)
    const onTheWay = (person?.leavingTeams || []).some((one) => one?.orgId === row.orgId)
    // the account is gone; everything was done but the last mark; they joined again since; or they are the owner by now
    const over = !person || (!membership && !onTheWay) || (membership && (membership.owner || new Date(membership.joinedAt || 0) > row.at))
    // (the removal was confirmed when it began: it is finished also when roles or rights changed since)
    if (!over) await takeOut({ orgId: row.orgId, memberId: row.from, by: row.by })
    else await removals().finish(row._id)
  }
  async function leaving(person, { orgId }) {
    // in the team again: joining ended what was left of the time before
    if (membershipIn(person, orgId)) await users.updateOne({ _id: person._id }, { $pull: { leavingTeams: { orgId } } })
    else await leave(person._id, orgId)
  }

  // only what these two marks say, never a search for anything older
  return async function finishLeaving() {
    const before = new Date(now() - STILL_RUNNING_MS)
    const count = { finished: 0, failed: 0, givenUp: 0 }
    const why = new Set()
    // the try is counted before it starts, so one that takes the server down with it ends as well
    const attempt = async (tries, countIt, work) => {
      try {
        await countIt()
        await work()
        count.finished += 1
      } catch (error) {
        count[tries + 1 >= FINISH_TRIES ? 'givenUp' : 'failed'] += 1
        why.add(String(error?.code || error?.error || error?.name))
      }
    }
    for (const row of await removals().unfinished(before, FINISH_TRIES)) await attempt(row.tries || 0, () => removals().tried(row._id), () => removal(row))
    const due = { at: { $lt: before }, tries: { $not: { $gte: FINISH_TRIES } } }
    const people = await users.find({ leavingTeams: { $elemMatch: due } }, { projection: { ...MEMBERSHIP_FIELDS, leavingTeams: 1 }, limit: 100 }).toArray()
    for (const person of people) {
      for (const [i, one] of person.leavingTeams.entries()) {
        // (somebody removed them: that is the record's to finish, above)
        if (!(one.at < before) || one.tries >= FINISH_TRIES || await removals().open(one.orgId, person._id)) continue
        const mark = `leavingTeams.${i}`
        await attempt(one.tries || 0, () => users.updateOne({ _id: person._id, [`${mark}.orgId`]: one.orgId }, { $inc: { [`${mark}.tries`]: 1 } }), () => leaving(person, one))
      }
    }
    if (count.finished + count.failed + count.givenUp) {
      log(`removals and leavings a stop had cut short: ${count.finished} finished, ${count.failed} to try again, ${count.givenUp} left alone after ${FINISH_TRIES} tries${why.size ? ` (${[...why].join(', ')})` : ''}`)
    }
    return count
  }
}
