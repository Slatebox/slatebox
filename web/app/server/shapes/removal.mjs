// What the shape library keeps of a person, gone with their account: their outlines and drawings with the words they asked
// for them in, what was drawn for them in the last 30 days, and their places in the hour. What they shared with a team is
// the team's: it stays there with nobody's name on it until the team is deleted. Notes keep their own copies. Runs without Meteor.

/** shapes, generations, places: MongoDB collections. → removal hooks (server/removal-hooks.mjs) */
export function shapesRemoval({ shapes, generations, places }) {
  return {
    async accountRemoved(userId) {
      await shapes.deleteMany({ ownerId: userId, visibility: { $ne: 'team' } })
      await shapes.updateMany({ ownerId: userId }, { $set: { ownerId: null } })
      await generations.deleteMany({ userId })
      await places.deleteMany({ _id: userId })
    },
    // Only the team is deleted: someone who still has an account keeps what they made, for themselves.
    async teamRemoved(orgId) {
      await shapes.deleteMany({ teamId: orgId, ownerId: null })
      await shapes.updateMany({ teamId: orgId }, { $set: { visibility: 'private', teamId: null } })
      await generations.updateMany({ teamId: orgId }, { $set: { teamId: null } })
    },
  }
}
