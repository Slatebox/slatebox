// A classes team: one that holds a teacher's classes. In one, a student's work stays the student's when they leave it (it
// never goes to the team's owner: trash/core.mjs handOver, teams/store.js handOverSlates). A team is one when the roster
// made it for a teacher (classroom.teacherId), or it carries the mark (classroom.classes): set when a school's LMS is
// connected to it (server/lti), kept when that connection is removed, and carried by a team export and its import
// (team-export). The mark is never taken away: a team that once held classes may still hold students' work.

/** The selector for classes teams, on organizations. */
export const CLASSES_TEAM = Object.freeze({ $or: [{ 'classroom.teacherId': { $exists: true } }, { 'classroom.classes': true }] })

/** The update that marks a team as a classes team (never undone). */
export const MARK_CLASSES_TEAM = Object.freeze({ $set: { 'classroom.classes': true } })

/**
 * Connects an LMS to team orgId (connect writes its row) and marks the team. What students wrote on the team's slates before is
 * marked first (classroom/class-leaving.mjs teamStarts); when that fails, nothing is connected. → what connect gives
 */
export async function holdClasses({ organizations, keepWordsOfBefore }, orgId, connect) {
  const named = typeof orgId === 'string' && orgId
  if (named) await keepWordsOfBefore(orgId)
  const connected = await connect()
  if (named) await organizations.updateOne({ _id: orgId }, MARK_CLASSES_TEAM)
  return connected
}

/** Whether a team document is a classes team. */
export const isClassesTeamDoc = (org) => Boolean(org?.classroom && (org.classroom.teacherId !== undefined || org.classroom.classes === true))

/**
 * Whether team orgId is a classes team. organizations: a collection; ltiPlatforms (optional): one whose rows name the team
 * (a team connected before the mark was written).
 */
export async function isClassesTeam({ organizations, ltiPlatforms = null }, orgId) {
  if (typeof orgId !== 'string' || !orgId) return false
  if (await organizations.findOne({ _id: orgId, ...CLASSES_TEAM }, { projection: { _id: 1 } })) return true
  return Boolean(ltiPlatforms && (await ltiPlatforms.findOne({ orgId }, { projection: { _id: 1 } })))
}
