// What a slate keeps when the thing that made it a class's goes: it is moved out of the class, the class's project is deleted, or an
// assignment is forgotten here. And when it comes into a class, or its team becomes one, with students' words of before, which are not that class's. It is the
// mark a copy has (class-mark.mjs, slates.classCopy: true, and classCopyFrom where the classes are known), written before that thing
// goes, on slates in the trash too, for one may be put back. A write that fails stops what was about to happen.
import { SLATE } from './class-slates.mjs'

const IN_TRASH = { projection: { _id: 1, 'slate._id': 1, ...Object.fromEntries(Object.keys(SLATE.projection).map((field) => [`slate.${field}`, 1])) } }

/**
 * slates, slateTrash, projects: collections. rule: { classWords, studentsWords, wordsFrom } (outside-search.mjs).
 * classSlates: { inClassProject, placeOf } (class-slates.mjs).
 */
export function createClassLeaving({ slates, slateTrash = null, projects, rule, classSlates }) {
  // at: where the slate lies in its row (in the trash: 'slate.')
  const mark = (from, at = '') => (from
    ? { $set: { [`${at}classCopy`]: true, [`${at}classCopyFrom`]: from } }
    : { $set: { [`${at}classCopy`]: true }, $unset: { [`${at}classCopyFrom`]: '' } })

  /**
   * Before a slate goes to another project (to), or to none. One a guest or a student wrote on in a class: students who don't sign in
   * are guests, and out of the class nobody could tell. And one that comes into a class with students' words.
   */
  async function slateMoves(slateId, to = null) {
    const slate = await slates.findOne({ _id: slateId }, SLATE)
    if (!slate) return
    if (slate.classCopy === true || await rule.classWords(slateId, slate) || (to && await rule.studentsWords(slate) && await classSlates.inClassProject(to))) {
      await slates.updateOne({ _id: slateId }, mark(await rule.wordsFrom(slate)))
    }
  }

  /** The same for every slate in these folders of a project that is about to be deleted. */
  async function projectEnds(projectIds) {
    for (const { _id } of await slates.find({ projectId: { $in: projectIds } }, { projection: { _id: 1 } }).toArray()) await slateMoves(_id)
    for (const { _id, slate } of await slateTrash?.find({ projectId: { $in: projectIds } }, IN_TRASH).toArray() ?? []) {
      if (slate && (slate.classCopy === true || await rule.classWords(_id, slate))) await slateTrash.updateOne({ _id }, mark(await rule.wordsFrom(slate), 'slate.'))
    }
  }

  /**
   * Assignments that are forgotten here and stay in Google Classroom, where students still open them: every slate they give out,
   * whoever wrote on it so far. posts: their rows ({ target }: a slate's share id, or a project's id for a course). Only one that is
   * in a class here as well can say of which class it is.
   */
  async function postsEnd(posts) {
    const targets = [...new Set(posts.map(({ target }) => target))].filter((target) => typeof target === 'string' && target)
    if (!targets.length) return
    const ids = [...new Set([...targets, ...(await projects.find({ rootId: { $in: targets } }, { projection: { _id: 1 } }).toArray()).map(({ _id }) => _id)])]
    const given = { $or: [{ shareId: { $in: targets } }, { projectId: { $in: ids } }] }
    const from = async (slate) => (await classSlates.placeOf(slate) ? rule.wordsFrom(slate) : null)
    for (const slate of await slates.find(given, SLATE).toArray()) await slates.updateOne({ _id: slate._id }, mark(await from(slate)))
    for (const { _id, slate } of await slateTrash?.find(given, IN_TRASH).toArray() ?? []) if (slate) await slateTrash.updateOne({ _id }, mark(await from(slate), 'slate.'))
  }

  /**
   * Before a team becomes a classes team (an LMS is connected to it): what students wrote on its slates until then is no class's of
   * this team, whoever teaches in it afterwards. A slate that is in a class already (its project's, or its team is a classes team by
   * now) says itself of which.
   */
  async function teamStarts(orgId) {
    const ids = (await projects.find({ orgId }, { projection: { _id: 1 } }).toArray()).map(({ _id }) => _id)
    const its = { $or: [{ orgId }, { projectId: { $in: ids } }] }
    const keep = async (store, slate, _id, at) => {
      if (slate && slate.classCopy !== true && !(await classSlates.placeOf(slate)) && await rule.studentsWords(slate)) await store.updateOne({ _id }, mark(null, at))
    }
    const each = async (rows, one) => { for (let i = 0; i < rows.length; i += 20) await Promise.all(rows.slice(i, i + 20).map(one)) }
    await each(await slates.find(its, SLATE).toArray(), (slate) => keep(slates, slate, slate._id))
    await each(await slateTrash?.find(its, IN_TRASH).toArray() ?? [], ({ _id, slate }) => keep(slateTrash, slate, _id, 'slate.'))
  }

  return { slateMoves, projectEnds, postsEnd, teamStarts }
}
