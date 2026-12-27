// A course's learners (Slatebox Learn U4): for the managers and the owner of its project, everyone the course was
// assigned to and everyone who started it: where they are, their highest score on each knowledge check, their
// certificate and when it lapses. The Course tab's Learners table (with a CSV download) and learn.report on every
// surface. Members, editors and learners never see anyone else's progress: a learner reads only their own
// (learn.progress). Guests who took the course by its link are counted, never listed (they have no name yet).
// Free for everyone (MIT). The report across all of a team's courses is an enterprise extra (enterprise/server/learn).
// No Meteor here.
import { atLeast } from '../../imports/api/common/project-roles.mjs'
import { deriveProgress, passMarkOf } from '../../imports/api/common/learn/course-model.mjs'
import { learnerStatus } from '../../imports/api/common/learn/report.mjs'
import { authorNameOf } from '../common/slate-authors.mjs'
import { memberSelector } from '../teams/memberships.mjs'
import { LearnError } from './keys.mjs'

export const REPORT_LIMIT = 2000
const iso = (value) => (value ? new Date(value).toISOString() : null)
const fail = (status, code, message) => new LearnError(status, code, message)

/**
 * deps: projectsCore (caller, withRole, stores.users), progress (everyone), assignments (forProject),
 * certificates ({ store, view }), teamMembers(teamId) → [{ _id }] (default: the users store, memberSelector), now()
 */
export function createLearnReport({ projectsCore, progress, assignments, certificates, teamMembers = null, now = () => Date.now() }) {
  // read when called: the projects core may be made after this (server/learn/meteor.js)
  const users = { find: (...args) => projectsCore.stores.users.find(...args) }

  /** The rows of one course: who, where, how well. Used by learn.report and the team report (enterprise). */
  async function rowsFor(drive, course) {
    const at = now()
    const assigned = await assignments.forProject(drive._id)
    const docs = await progress.everyone(drive._id)
    const certs = await certificates.store.forCourse(drive._id)
    const people = new Map()
    const person = (userId) => {
      if (!people.has(userId)) people.set(userId, { userId, assignment: null, viaTeam: null, doc: null, certs: [] })
      return people.get(userId)
    }
    const invited = []
    for (const row of assigned) {
      if (row.assignee.userId) person(row.assignee.userId).assignment = row
      else if (row.assignee.email) invited.push(row)
      else if (row.assignee.teamId) {
        const members = teamMembers ? await teamMembers(row.assignee.teamId) : await users.find(memberSelector(row.assignee.teamId), { projection: { _id: 1 } }).toArray()
        for (const m of members.slice(0, REPORT_LIMIT)) {
          if (m._id === drive.ownerId) continue
          const p = person(m._id)
          if (!p.viaTeam || (row.dueAt && (!p.viaTeam.dueAt || row.dueAt < p.viaTeam.dueAt))) p.viaTeam = row
        }
      }
    }
    let guests = 0
    for (const doc of docs) {
      if (doc.userId) person(doc.userId).doc = doc
      else guests += 1
    }
    for (const cert of certs) if (cert.learner?.userId) person(cert.learner.userId).certs.push(cert)
    const ids = [...people.keys()].slice(0, REPORT_LIMIT)
    const named = ids.length ? await users.find({ _id: { $in: ids } }, { projection: { _id: 1, isAnonymous: 1, profile: 1 } }).toArray() : []
    const byId = new Map(named.map((u) => [u._id, u]))
    const checks = (course.path || []).filter((step) => step.kind === 'check')
    const rows = []
    for (const userId of ids) {
      const p = people.get(userId)
      const user = byId.get(userId)
      if (!user || user.isAnonymous) continue
      const derived = deriveProgress(course, p.doc?.steps || {})
      const latest = p.certs.sort((a, b) => b.seq - a.seq)[0] || null
      const cert = latest ? certificates.view(latest) : null
      const assignment = p.assignment || p.viaTeam
      const complete = Boolean(p.doc?.completedAt) || (p.doc ? derived.complete : false)
      const dueAt = assignment?.dueAt ? new Date(assignment.dueAt) : null
      const status = learnerStatus({ started: Boolean(p.doc), complete, certificate: cert })
      rows.push({
        userId,
        name: authorNameOf(user),
        assigned: Boolean(assignment),
        viaTeam: !p.assignment && Boolean(p.viaTeam),
        assignmentId: p.assignment?._id ?? null,
        dueAt: iso(dueAt),
        overdue: Boolean(dueAt) && dueAt.getTime() < at && !['certified', 'complete'].includes(status),
        status,
        done: p.doc ? derived.done : 0,
        required: derived.required,
        percent: p.doc ? derived.percent : 0,
        startedAt: iso(p.doc?.startedAt),
        completedAt: iso(p.doc?.completedAt),
        checks: checks.map((step) => {
          const best = p.doc?.steps?.[step.stepId]?.bestApp || null
          return { stepId: step.stepId, title: step.title || '', passMark: passMarkOf(course, step), score: best?.score ?? null, max: best?.max ?? null, percent: best?.max ? Math.round((best.score / best.max) * 100) : null }
        }),
        certificateId: cert?.certificateId ?? null,
        certificateUrl: cert?.verifyUrl ?? null,
        issuedAt: cert?.issuedAt ?? null,
        expiresAt: cert?.expiresAt ?? null,
        revoked: Boolean(cert?.revoked),
        // moved to the student's own account (certificate-move.mjs): that it did, never where
        moved: Boolean(cert?.movedAway),
      })
    }
    rows.sort((a, b) => a.name.localeCompare(b.name))
    return {
      rows,
      invited: invited.map((row) => ({ assignmentId: row._id, email: row.assignee.email, dueAt: iso(row.dueAt), status: 'invited' })),
      guests,
    }
  }

  return {
    rowsFor,

    /** learn.report: a course's learners, for the managers and the owner of its project. */
    async report(principal, { projectId }) {
      const who = await projectsCore.caller(principal)
      if (who.user.isAnonymous) throw fail(403, 'forbidden', 'Only a manager of this project can see its learners.')
      const { drive, role } = await projectsCore.withRole(who, projectId, null)
      if (!atLeast(role, 'manager')) throw fail(403, 'forbidden', 'Only a manager of this project can see its learners. Your own progress is on the Course tab.')
      const course = drive.course
      if (!course) throw fail(404, 'no_course', 'This project is not a course yet.')
      const { rows, invited, guests } = await rowsFor(drive, course)
      const count = (status) => rows.filter((row) => row.status === status).length
      return {
        projectId: drive._id,
        title: course.title,
        version: course.version || 0,
        checks: (course.path || []).filter((step) => step.kind === 'check').map((step) => ({ stepId: step.stepId, title: step.title || '', passMark: passMarkOf(course, step) })),
        learners: rows,
        invited,
        guests,
        totals: { learners: rows.length, certified: count('certified'), complete: count('complete'), inProgress: count('in_progress'), notStarted: count('not_started'), lapsed: count('lapsed'), overdue: rows.filter((row) => row.overdue).length, invited: invited.length },
      }
    },
  }
}
