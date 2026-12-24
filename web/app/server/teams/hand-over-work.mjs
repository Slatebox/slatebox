/* eslint-disable no-underscore-dangle */
// What a person made in a team goes to someone else when they are out of it: they left, were removed, or the company's
// directory turned them off. One rule for all three: the slates they own in the team (private ones too) with their links
// and the names on them, the team's slates in their trash, and the team's projects they own. What they made outside the
// team stays theirs, also a slate that sits in one of those projects: it comes out of it. A class slate they only hold for
// someone who left a school's roster is not theirs and never goes this way (roster/held-slates.mjs).
//
// Every step looks for what is still to do, never for what this run did, so a run that stopped is finished by the next one.
// What will move is told first (note), so whoever keeps a record has all of it, also after a stop.
// Runs without Meteor (scripts/hand-over-work.test.mjs).
import { handOverLinks } from '../sharing/hand-over-links.mjs'

/** The slates that go: the ones they own in this team. */
export const workOf = (userId, orgId) => ({ userId, orgId, heldOwnerId: { $exists: false } })

/**
 *   slates, slateAccess, projects   raw collections
 *   releaseHeld(userId)             class slates they only hold go back to the roster
 *   handOverTrash(orgId, from, to)  trash/core.mjs handOver
 *   personLeftTeam(userId, orgId, options)   projects/core.mjs
 * → handOverWork({ orgId, from, to, note, keepShares }) → { slates, projects }: how many moved in this run
 */
export function createHandOverWork({ slates, slateAccess, projects, releaseHeld, handOverTrash, personLeftTeam }) {
  return async function handOverWork({ orgId, from, to, note = async () => {}, keepShares = false }) {
    for (const id of [orgId, from, to]) if (typeof id !== 'string' || !id) throw new Error('hand over: a team, a person and who takes over')
    if (from === to) throw new Error('hand over: to someone else')
    await releaseHeld(from)
    const going = (await slates.find(workOf(from, orgId), { projection: { _id: 1 } }).toArray()).map((slate) => slate._id)
    const drives = (await projects.find({ ownerId: from, orgId, parentId: null }, { projection: { _id: 1 } }).toArray()).map((drive) => drive._id)
    if (going.length || drives.length) await note({ slateIds: going, projectIds: drives })
    // (a slate open on their page asks its access again: its owner is one of the fields followed, link-protection/slate-marks.mjs)
    const moved = going.length ? (await slates.updateMany({ _id: { $in: going }, ...workOf(from, orgId) }, { $set: { userId: to, formerOwnerId: from } })).modifiedCount : 0
    // always, not only when slates moved now: a run that stopped before this one left them behind
    await handOverLinks({ slates, slateAccess }, { orgId, from, to })
    await handOverTrash(orgId, from, to)
    await personLeftTeam(from, orgId, { handOverTo: to, keepOutside: true, keepShares })
    return { slates: moved, projects: drives.length }
  }
}
