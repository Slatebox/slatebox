// What someone had in a team's projects when their school's roster took them out of the team: written on each project as it
// ends (leftShares), and given back when the roster lists them there again, for as long as `until` says. While it waits it
// gives nothing: who may open a project is read from projectAccess and the project's owner alone. An entry:
//   { userId, orgId, until, grant }                 a share made by hand
//   { userId, orgId, until, handedTo, theirGrant }  the project was theirs, and went to handedTo, who had theirGrant on it
//                                                   (written before 2026-12-21 only: a project someone made stays theirs now)
// Whatever someone decides by hand about that person drops their entries (forgetLeft). Runs without Meteor.

const of = (userId, orgId) => ({ userId, ...(orgId && { orgId }) })

/** Drops what waits for this person: in one team, or in all of them. */
export async function forgetLeft(projects, userId, orgId = null) {
  if (typeof userId !== 'string' || !userId) return
  await projects.updateMany({ 'leftShares.userId': userId }, { $pull: { leftShares: of(userId, orgId) } })
}

/** Drops every entry whose time is over. */
export const expireLeft = (projects, now) => projects.updateMany({ 'leftShares.until': { $lte: now } }, { $pull: { leftShares: { until: { $lte: now } } } })

/** Someone confirmed that they left: what still waits does so until then. */
export async function extendLeft(projects, userId, orgIds, until, now) {
  const longer = (row) => (row.userId === userId && orgIds.includes(row.orgId) && new Date(row.until) > now && new Date(row.until) < until ? { ...row, until } : row)
  for (const { _id } of await projects.find({ 'leftShares.userId': userId }, { projection: { _id: 1 } }).toArray()) {
    // written only over the list that was read: someone may be changing it
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const leftShares = (await projects.findOne({ _id }))?.leftShares
      if (!leftShares || (await projects.updateOne({ _id, leftShares }, { $set: { leftShares: leftShares.map(longer) } })).matchedCount) break
    }
  }
}
