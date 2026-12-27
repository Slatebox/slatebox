/* eslint-disable no-underscore-dangle, no-await-in-loop, no-restricted-syntax */
// Nobody stays in a team that is deleted. The deletion itself puts out whoever is still in it (methods/organizations.js, in
// the same transaction as the team's end), and a job every few minutes does it for people in a team this server deleted
// before that. Only the membership ends, with what it opened: their account, their other teams and every slate of theirs
// stay as they are. Runs without Meteor (scripts/join-while-deleting.test.mjs).
import { MEMBERSHIP_FIELDS, leaveUpdate, memberSelector, membershipsOf } from './memberships.mjs'

export const GONE_TEAMS_EVERY_MS = 10 * 60_000
const AT_ONCE = 500

/** Takes orgId off everybody in it but its owner. → their ids */
export async function putOutOfTeam(users, orgId, { session } = {}) {
  const people = await users.find(memberSelector(orgId), { projection: MEMBERSHIP_FIELDS, ...(session && { session }) }).toArray()
  const out = []
  for (const person of people) {
    // (a team its owner still has was left by an older version: they finish it by deleting it again)
    const owner = membershipsOf(person).find((one) => one.orgId === orgId)?.owner
    const update = owner ? null : leaveUpdate(person, orgId)
    // their teams changed meanwhile: the next run asks again
    if (update && (await users.updateOne(update.selector, update.modifier, session ? { session } : {})).matchedCount) out.push(person._id)
  }
  return out
}

/**
 *   users, organizations, invitations   raw collections
 *   wasDeleted(orgId)          whether this server deleted that team: never guessed from a team it does not find
 *   endAccess(userId, orgId)   what the membership opened ends too
 *   log(line)                  the server's log: a count, nothing about anyone
 * → leaveGoneTeams() → how many people were put out
 */
export function createLeaveGoneTeams({ users, organizations, invitations, wasDeleted, endAccess, log = () => {} }) {
  return async function leaveGoneTeams() {
    // (a deletion withdraws the ones still open, also one that was just being accepted)
    const joined = await invitations.distinct('orgId', { status: { $in: ['accepted', 'withdrawn'] } })
    let count = 0
    for (let at = 0; at < joined.length; at += AT_ONCE) {
      const ids = joined.slice(at, at + AT_ONCE)
      const there = new Set((await organizations.find({ _id: { $in: ids } }, { projection: { _id: 1 } }).toArray()).map((team) => team._id))
      for (const orgId of ids) {
        if (there.has(orgId) || !await users.findOne(memberSelector(orgId), { projection: { _id: 1 } }) || !await wasDeleted(orgId)) continue
        const out = await putOutOfTeam(users, orgId)
        for (const userId of out) await endAccess(userId, orgId)
        count += out.length
      }
    }
    if (count) log(`${count} put out of a team that was deleted before`)
    return count
  }
}
