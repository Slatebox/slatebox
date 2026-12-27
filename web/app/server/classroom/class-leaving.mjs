// What a slate keeps when the thing that made it a class's goes: it is moved out of the class, the class's project is deleted, or an
// assignment is forgotten here. It is the mark a copy has (class-mark.mjs, slates.classCopy: true), written before that thing goes,
// on slates in the trash too, for one may be put back. A write that fails stops what was about to happen.

/**
 * slates, slateTrash, projects: collections. classWords(slateId, slate): outside-search.mjs.
 */
export function createClassLeaving({ slates, slateTrash = null, projects, classWords }) {
  const inTrash = (selector) => slateTrash?.find(selector, { projection: { _id: 1, 'slate._id': 1, 'slate.shareId': 1, 'slate.userId': 1, 'slate.orgId': 1, 'slate.projectId': 1, 'slate.classCopy': 1, 'slate.studentTouched': 1 } }).toArray() ?? []

  /** One a guest or a student wrote on: students who don't sign in are guests, and out of the class nobody could tell. */
  async function slateLeaves(slateId) {
    if (await classWords(slateId)) await slates.updateOne({ _id: slateId }, { $set: { classCopy: true } })
  }

  /** The same for every slate in these folders of a project that is about to be deleted. */
  async function projectEnds(projectIds) {
    for (const { _id } of await slates.find({ projectId: { $in: projectIds } }, { projection: { _id: 1 } }).toArray()) await slateLeaves(_id)
    for (const row of await inTrash({ projectId: { $in: projectIds } })) {
      if (row.slate && await classWords(row._id, row.slate)) await slateTrash.updateOne({ _id: row._id }, { $set: { 'slate.classCopy': true } })
    }
  }

  /**
   * Assignments that are forgotten here and stay in Google Classroom, where students still open them: every slate they give out,
   * whoever wrote on it so far. posts: their rows ({ target }: a slate's share id, or a project's id for a course).
   */
  async function postsEnd(posts) {
    const targets = [...new Set(posts.map(({ target }) => target))].filter((target) => typeof target === 'string' && target)
    if (!targets.length) return
    const ids = [...new Set([...targets, ...(await projects.find({ rootId: { $in: targets } }, { projection: { _id: 1 } }).toArray()).map(({ _id }) => _id)])]
    const given = { $or: [{ shareId: { $in: targets } }, { projectId: { $in: ids } }] }
    await slates.updateMany(given, { $set: { classCopy: true } })
    await slateTrash?.updateMany(given, { $set: { 'slate.classCopy': true } })
  }

  return { slateLeaves, projectEnds, postsEnd }
}
