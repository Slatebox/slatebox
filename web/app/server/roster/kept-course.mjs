// A course a teacher made from a class's project (Slatebox Learn: `course` on the project), when they end the class
// (service.mjs endClass). The course stays theirs. Everything of it is found by its project's id (its links, progress,
// certificates, assignments), so that project stays, with the slates its steps need, and is no class's any more. The rest of
// the class (its students' slates, the slates a student wrote on, the trash) moves into a new project, which is the class's
// from then on and is deleted with it.
//
// A step whose slate goes with the class is taken out of the course. A step whose slate belongs to somebody else (no
// student) stays, and so does the slate: its owner takes it away when they like. The window names both before the press.
//
// It may stop anywhere and be done again: the class row names its new project first (courseHolds) and moves to it last.
import { shownName } from '../../imports/api/common/person-name.mjs'

/** Whether a project is a course: its record has a path (a class's own `course` from a school's roster has none). */
const isCourse = (project) => Array.isArray(project?.course?.path)

/**
 * slates, slateTrash, projects, classes, identities, users: collections. held: () => held-slates.mjs.
 * io: newId, keepClassMark. at: () => Date
 */
export function createKeptCourse({ slates, slateTrash = null, projects, classes, identities, users, held, io, at }) {
  const treeOf = async (projectId) => projects.find({ rootId: projectId }).toArray()

  /** The class teacher's course in the class's project, or null. */
  async function courseOf(row) {
    if (!slates || !row.projectId) return null
    const project = await projects.findOne({ _id: row.projectId })
    return isCourse(project) && project.ownerId === row.teacherUserId ? project : null
  }

  // Whether somebody else's slate goes with the class all the same: a student's (one on the class's list with an account of
  // their own too), one a student wrote on, or one nobody here owns any more.
  async function goesAnyway(row, slate) {
    const owner = slate.userId && await users.findOne({ _id: slate.userId }, { projection: { classroom: 1 } })
    if (!owner || owner.classroom?.student === true) return true
    if (await identities.countDocuments({ connectionId: row.connectionId, role: 'student', userId: slate.userId })) return true
    return !(await held().noStudentWrote(slate._id, slate.userId, slate.revision, slate.studentTouched === true))
  }

  /** The course's steps by what becomes of their slates. goes: the teacher's slates that go with the class. */
  async function stepsOf(row, project, goes) {
    const tree = new Set([project._id, ...(await treeOf(project._id)).map((one) => one._id)])
    const wanted = [...new Set(project.course.path.map((step) => step.slateId))]
    const found = await slates.find({ _id: { $in: wanted } }, { projection: { _id: 1, userId: 1, projectId: 1, revision: 1, studentTouched: 1, 'options.name': 1 } }).toArray()
    const what = new Map()
    for (const slate of found) {
      // a slate that is elsewhere, or deleted, is no step's any more: the course says so itself
      if (!tree.has(slate.projectId)) continue
      const mine = slate.userId === row.teacherUserId
      what.set(slate._id, { slate, mine, stays: mine ? !goes.includes(slate._id) : !(await goesAnyway(row, slate)) })
    }
    return { tree, what }
  }

  const stepName = (step, slate) => step.title || slate.options?.name || 'Untitled slate'

  /** What the window says of the course before the press, and what the press is held to (key). goes: as stepsOf. null: no course. */
  async function survey(row, goes) {
    const project = await courseOf(row)
    if (!project) return null
    const { what } = await stepsOf(row, project, goes)
    const out = []
    const others = []
    const key = []
    for (const step of project.course.path) {
      const one = what.get(step.slateId)
      if (!one || (one.stays && one.mine)) continue
      key.push([step.stepId, step.slateId, one.stays])
      if (!one.stays) out.push(stepName(step, one.slate))
      else others.push({ step: stepName(step, one.slate), owner: shownName(await users.findOne({ _id: one.slate.userId }, { projection: { profile: 1 } })) || 'someone else' })
    }
    return { key: [project._id, project.course.rev ?? 0, key], said: { title: project.course.title || project.name, out, others } }
  }

  /** Whoever else the class's project belongs to by now, while their account is here; null while it is the class's teacher's. */
  async function otherOwner(row) {
    const project = row.projectId && await projects.findOne({ _id: row.projectId }, { projection: { ownerId: 1 } })
    return project?.ownerId && project.ownerId !== row.teacherUserId ? users.findOne({ _id: project.ownerId }, { projection: { profile: 1 } }) : null
  }
  /** Whether the project's link and invitations go on when its class ends: they are a course's of the teacher's, or somebody else's. */
  const linksGoOn = async (row) => Boolean(await courseOf(row) || await otherOwner(row))

  /** The slates of the teacher's that steps of their course use: they stay in its project. */
  async function stepSlates(row) {
    return new Set(((await courseOf(row))?.course.path || []).map((step) => step.slateId))
  }

  // The steps whose slates went with the class leave the course, and a drill-in under one comes up a level (as
  // projects/core.mjs removeCourseSteps), on the course's own revision: one saved meanwhile is read again.
  async function takeStepsOut(projectId, classTree) {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const course = (await projects.findOne({ _id: projectId }, { projection: { course: 1 } }))?.course
      if (!course) return
      const went = new Set((await slates.find({ _id: { $in: course.path.map((step) => step.slateId) }, projectId: { $in: classTree } }, { projection: { _id: 1 } }).toArray()).map((one) => one._id))
      const gone = new Set(course.path.filter((step) => went.has(step.slateId)).map((step) => step.stepId))
      if (!gone.size) return
      const path = course.path.filter((step) => !gone.has(step.stepId)).map((step) => {
        if (!gone.has(step.parentStepId)) return step
        const { parentStepId: _up, ...rest } = step
        return rest
      })
      const done = await projects.updateOne({ _id: projectId, 'course.rev': course.rev ?? null }, { $set: { 'course.path': path, 'course.rev': (course.rev ?? 0) + 1 } })
      if (done.matchedCount) return
    }
    throw new Error('the course kept changing while its class ended')
  }

  /**
   * The course of a class that ended goes on as its teacher's own project, and the class's rest moves to a project of its
   * own. Not while the teacher's account isn't here: then it waits, and is asked again before the class is deleted.
   * → the class as it is now
   */
  async function settle(asked) {
    let row = await classes.findOne({ _id: asked._id })
    const project = row && await courseOf(row)
    if (!project || !(await users.findOne({ _id: row.teacherUserId }, { projection: { _id: 1 } }))) return row || asked
    if (!row.courseHolds || row.courseHolds === row.projectId) {
      await classes.updateOne({ _id: row._id, courseHolds: row.courseHolds ?? null }, { $set: { courseHolds: io.newId() } })
      row = await classes.findOne({ _id: row._id })
    }
    const holds = row.courseHolds
    const { roster, term } = project
    await projects.updateOne({ _id: holds }, {
      $setOnInsert: {
        ownerId: project.ownerId, orgId: project.orgId, rootId: holds, parentId: null, depth: 0, name: row.name, description: '', color: project.color ?? null,
        created: at(), lastSaved: at(), sharingRevision: 0, recipesPaused: false, roster: roster || { classId: row._id, source: row.source, externalId: row.externalId, termId: null, schoolId: row.schoolId || null, period: row.period || null }, ...(term && { term }),
      },
    }, { upsert: true })

    const { what } = await stepsOf(row, project, row.endedWith || [])
    const stay = [...what.values()].filter((one) => one.stays).map((one) => one.slate)
    // each says it was in a class while its project still is one
    for (const slate of stay) await io.keepClassMark?.(slate._id)

    // the folders that hold a slate that stays, and those above them, stay; every other folder moves with what is in it
    const folders = new Map((await treeOf(project._id)).filter((one) => one._id !== project._id).map((one) => [one._id, one]))
    const staying = new Set([project._id])
    for (const slate of stay) for (let id = slate.projectId; id && folders.has(id) && !staying.has(id); id = folders.get(id).parentId) staying.add(id)
    const here = [...staying]
    await slates.updateMany({ projectId: { $in: here }, _id: { $nin: stay.map((one) => one._id) } }, { $set: { projectId: holds } })
    if (slateTrash) {
      // (a restore reads the slate as it was kept, trash/core.mjs: its project goes with the row)
      await slateTrash.updateMany({ projectId: { $in: here } }, { $set: { projectId: holds, 'slate.projectId': holds } })
    }
    const depthOf = (one) => (staying.has(one.parentId) || !folders.has(one.parentId) ? 1 : 1 + depthOf(folders.get(one.parentId)))
    // the deepest first: one that stops half way still finds every folder that is left under the one it lies in
    const moving = [...folders.values()].filter((folder) => !staying.has(folder._id)).map((one) => ({ one, depth: depthOf(one) })).sort((a, b) => b.depth - a.depth)
    for (const { one, depth } of moving) {
      await projects.updateOne({ _id: one._id }, { $set: { rootId: holds, depth, ...(depth === 1 && { parentId: holds }) }, $inc: { sharingRevision: 1 } })
    }

    const classTree = [holds, ...(await treeOf(holds)).map((one) => one._id)]
    await takeStepsOut(project._id, classTree)
    await projects.updateOne({ _id: project._id }, { $set: { name: project.name === row.name && project.course.title ? project.course.title : project.name }, $unset: { roster: '', term: '' }, $inc: { sharingRevision: 1 } })
    // whoever has one of either open is asked again whether they still may (projects/core.mjs askAgainIn)
    await slates.updateMany({ projectId: { $in: [...here, ...classTree] } }, { $inc: { sharingRevision: 1 } })
    await classes.updateOne({ _id: row._id, projectId: project._id }, { $set: { projectId: holds } })
    return classes.findOne({ _id: row._id })
  }

  return Object.freeze({ survey, otherOwner, linksGoOn, stepSlates, settle })
}
