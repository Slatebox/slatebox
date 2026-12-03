// Assigning a course (Slatebox Learn U4): a manager of a course's project asks a person, a team or an email address to
// take it, with a due date and how often it must be taken again (recertMonths). Kept in learnAssignments:
//   { _id, projectId, assignee: { userId } | { teamId } | { email }, by, dueAt?, recertMonths?, createdAt, updatedAt }
// Someone who cannot open the project yet is let in as a viewer, through projects.share (so the project's sharing, its
// limits and its activity log entries are the ones Share makes): a person by their account, a team by its grant, and
// an address with no account yet by a project invitation, which becomes their grant when they sign in with it verified
// (projects core claimInvites); claim() then turns the address's assignment into theirs. A role someone already has is
// never lowered.
// Free for everyone (MIT). Org-wide rules that assign courses on their own live in enterprise/ (team admins).
// No Meteor here: stores are MongoDB driver collections and the projects core (server/learn/meteor.js).
import { createHash } from 'node:crypto'
import { atLeast } from '../../imports/api/common/project-roles.mjs'
import { RECERT_MONTHS } from '../../imports/api/common/learn/course-model.mjs'
import { accessIds, normalizeEmail } from '../projects/core.mjs'
import { LearnError } from './keys.mjs'

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,63}$/
const ID = /^[A-Za-z0-9_-]{1,64}$/
export const ASSIGNMENT_LIMIT = 2000
const fail = (status, code, message, details) => new LearnError(status, code, message, details)

export const assigneeKey = (assignee) => (assignee.userId ? 'user:' + assignee.userId : assignee.teamId ? 'team:' + assignee.teamId : 'email:' + assignee.email)
export const assignmentId = (projectId, assignee) => createHash('sha256').update(projectId + '\u0000' + assigneeKey(assignee)).digest('hex').slice(0, 24)
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * deps:
 *   collection     learnAssignments
 *   projectsCore   createProjectsCore (caller, withRole, share, stores.projectAccess, stores.users)
 *   now()
 *   onAssigned({ who, drive, input, assignee, updated, dueAt }) → { emailed } | null   after an assignment is kept (the
 *                  course email, server/learn/assignment-mail.mjs); never fails the assignment
 */
export function createLearnAssignments({ collection, projectsCore, onAssigned = null, now = () => Date.now() }) {
  if (!collection || !projectsCore) throw new Error('createLearnAssignments needs a collection and the projects core')
  // read when called: the projects core may be made after this (server/learn/meteor.js)
  const projectAccess = { findOne: (...args) => projectsCore.stores.projectAccess.findOne(...args) }
  const users = { findOne: (...args) => projectsCore.stores.users.findOne(...args) }

  // The course's drive and the caller's role, for a manager of it.
  async function managerOf(principal, projectId) {
    const who = await projectsCore.caller(principal)
    if (who.user.isAnonymous) throw fail(403, 'registration_required', 'Create an account to assign courses.')
    const { drive, role } = await projectsCore.withRole(who, projectId, null)
    if (!atLeast(role, 'manager')) throw fail(403, 'forbidden', 'Only a manager of this project can assign its course.')
    if (!drive.course) throw fail(404, 'no_course', 'This project is not a course yet.')
    return { who, drive, role }
  }

  // Let the assignee in as a viewer when they cannot open the project yet. → true when access was given.
  async function letIn(principal, drive, assignee) {
    if (assignee.userId) {
      if (assignee.userId === drive.ownerId) return false
      if (await projectsCore.access.roleFor({ _id: assignee.userId }, drive._id)) return false
      await projectsCore.share(principal, drive._id, { userId: assignee.userId, role: 'viewer' })
      return true
    }
    if (assignee.teamId) {
      if (await projectAccess.findOne({ _id: accessIds.team(assignee.teamId, drive._id) })) return false
      await projectsCore.share(principal, drive._id, { orgId: assignee.teamId, role: 'viewer' })
      return true
    }
    // an address with no account: a project invitation (one already there keeps its role)
    if (await projectAccess.findOne({ _id: accessIds.invite(assignee.email, drive._id) })) return false
    await projectsCore.share(principal, drive._id, { email: assignee.email, role: 'viewer' })
    return true
  }

  // Who the input names: a person (by account or by an address that has one), a team or an address.
  async function assigneeOf(input) {
    const forms = ['userId', 'email', 'teamId'].filter((key) => input[key] !== undefined && input[key] !== null)
    if (forms.length !== 1) throw fail(400, 'invalid_request', 'Assign the course to one of: userId, email or teamId (a team).')
    if (input.teamId !== undefined) {
      if (!ID.test(String(input.teamId))) throw fail(400, 'invalid_request', 'teamId names a team.')
      return { teamId: input.teamId }
    }
    if (input.userId !== undefined) {
      const person = ID.test(String(input.userId)) ? await users.findOne({ _id: input.userId }, { projection: { _id: 1, isAnonymous: 1 } }) : null
      if (!person || person.isAnonymous) throw fail(404, 'not_found', 'There is no such person.')
      return { userId: person._id }
    }
    const email = normalizeEmail(input.email)
    if (!EMAIL.test(email)) throw fail(400, 'invalid_request', 'Give a valid email address.')
    const found = await users.findOne({ 'emails.address': { $regex: `^${escapeRegex(email)}$`, $options: 'i' } }, { projection: { _id: 1, isAnonymous: 1 } })
    return found && !found.isAnonymous ? { userId: found._id } : { email }
  }

  const view = (doc) => ({
    assignmentId: doc._id,
    projectId: doc.projectId,
    assignee: { ...doc.assignee },
    dueAt: doc.dueAt ? new Date(doc.dueAt).toISOString() : null,
    recertMonths: doc.recertMonths ?? null,
    createdAt: new Date(doc.createdAt).toISOString(),
  })

  return {
    view,

    /** learn.assign: a manager asks someone to take the course (and lets them in as a viewer when they cannot open it). */
    async assign(principal, input) {
      const { who, drive } = await managerOf(principal, input.projectId)
      const assignee = await assigneeOf(input)
      // a team: your own (its members are listed in the report by name)
      if (assignee.teamId && assignee.teamId !== who.user.orgId) throw fail(403, 'forbidden', 'You can assign a course only to your own team.')
      let dueAt = null
      if (input.dueAt !== undefined && input.dueAt !== null) {
        dueAt = new Date(input.dueAt)
        if (Number.isNaN(dueAt.getTime())) throw fail(400, 'invalid_request', 'dueAt is a date, such as 2026-12-31.')
      }
      if (input.recertMonths !== undefined && input.recertMonths !== null && !RECERT_MONTHS.includes(input.recertMonths))
        throw fail(400, 'invalid_request', `recertMonths is one of ${RECERT_MONTHS.join(', ')}.`)
      const _id = assignmentId(drive._id, assignee)
      const had = await collection.findOne({ _id })
      if (!had && await collection.countDocuments({ projectId: drive._id }) >= ASSIGNMENT_LIMIT)
        throw fail(409, 'too_many', `A course is assigned at most ${ASSIGNMENT_LIMIT} times. Assign a team instead.`)
      const granted = await letIn(principal, drive, assignee)
      const at = new Date(now())
      const fields = { projectId: drive._id, assignee, by: who.user._id, dueAt, recertMonths: input.recertMonths ?? null, updatedAt: at }
      if (had) await collection.updateOne({ _id }, { $set: fields })
      else await collection.insertOne({ _id, ...fields, createdAt: at })
      let emailed = false
      if (onAssigned && input.email !== undefined && input.email !== null) {
        try {
          emailed = Boolean((await onAssigned({ who, drive, input, assignee, updated: Boolean(had), dueAt }))?.emailed)
        } catch { emailed = false }
      }
      return { assignment: view({ _id, ...fields, createdAt: had?.createdAt ?? at }), granted, invited: Boolean(assignee.email), updated: Boolean(had), emailed }
    },

    /** learn.unassign: a manager takes an assignment back (the access it gave stays: Share changes that). */
    async unassign(principal, { projectId, assignmentId: id }) {
      const { drive } = await managerOf(principal, projectId)
      const result = await collection.deleteOne({ _id: id, projectId: drive._id })
      if (!result.deletedCount) throw fail(404, 'not_found', 'There is no such assignment on this course.')
      return { ok: true, assignmentId: id }
    },

    /** A course's assignments. */
    forProject: (projectId) => collection.find({ projectId }).toArray(),

    /** A person's assignments: their own, and their teams'. */
    async forPerson(userId, teamIds = []) {
      const mine = await collection.find({ 'assignee.userId': userId }).toArray()
      const teams = teamIds.length ? await collection.find({ 'assignee.teamId': { $in: teamIds } }).toArray() : []
      return [...mine, ...teams]
    },

    /** How often a learner must take a course again by their assignment (their own, else the shortest of their teams'). */
    async recertFor(projectId, userId, teamIds = []) {
      const own = await collection.findOne({ _id: assignmentId(projectId, { userId }) })
      if (own?.recertMonths) return own.recertMonths
      const months = []
      for (const teamId of teamIds) {
        const row = await collection.findOne({ _id: assignmentId(projectId, { teamId }) })
        if (row?.recertMonths) months.push(row.recertMonths)
      }
      return months.length ? Math.min(...months) : null
    },

    /**
     * Someone signs in with a verified address that courses were assigned to: those assignments become theirs (after
     * claimInvites turned the address's invitations into grants). → how many.
     */
    async claim(user) {
      const verified = (user?.emails || []).filter((item) => item?.verified && typeof item.address === 'string').map((item) => normalizeEmail(item.address))
      if (!user?._id || user.isAnonymous || !verified.length) return 0
      const pending = await collection.find({ 'assignee.email': { $in: verified } }).toArray()
      for (const doc of pending) {
        const _id = assignmentId(doc.projectId, { userId: user._id })
        const theirs = await collection.findOne({ _id })
        if (!theirs) await collection.insertOne({ ...doc, _id, assignee: { userId: user._id }, claimedFrom: doc.assignee.email, updatedAt: new Date(now()) })
        await collection.deleteOne({ _id: doc._id })
      }
      return pending.length
    },

    /** A course's project deleted, or a person's account: their assignments go. */
    removeCourse: (projectId) => collection.deleteMany({ projectId }),
    removeLearner: (userId) => collection.deleteMany({ 'assignee.userId': userId }),
  }
}
