/* eslint-disable no-underscore-dangle */
// Google Classroom's Meteor side: its three collections, the student-link lookups, and startClassroom,
// which the Google connector calls once it runs (enterprise/server/meteor.js) with the person's Google
// grant for Classroom (vault address google://classroom). Where the connector does not run, nothing is
// started and every classroom.* action answers not_configured (classroom.status: available false).
//
// Settings (server only):
//   classroom.enabled        true offers Google Classroom here (the Google app, settings.googleDocs.web,
//                            and the server's key-encryption key are needed too). Off by default: turn it
//                            on once Google has verified the Classroom scopes for the app.
//   classroom.gradePassback  true offers sending knowledge-check scores as draft grades. Off by default,
//                            until Learn's knowledge checks are settled.
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { Random } from 'meteor/random'
import { ProjectAccess, SlateAccess } from '../../imports/api/common/models'
import { generalGrantSelector } from '../methods/general-slate-link.mjs'
import { addRemovalHooks } from '../removal-hooks.mjs'
import { learn } from '../learn/meteor'
import { createClassroomService } from './service.mjs'
import { keepAssignedMarks } from './outside-search-meteor.js'
import { classroomRosterImporter, setClassroomLinks, setClassroomService } from './hub.mjs'

export const ClassroomLinks = new Mongo.Collection('classroomLinks')
export const ClassroomImports = new Mongo.Collection('classroomImports')
export const ClassroomPosts = new Mongo.Collection('classroomPosts')

const settings = () => Meteor.settings?.classroom || {}
export const classroomEnabled = () => settings().enabled === true

// The student links: a slate's unlisted or public link grant, and a course project's drive link key.
setClassroomLinks({
  async slateGrant(slateId) {
    const grant = await SlateAccess.rawCollection().findOne(generalGrantSelector(slateId), { projection: { type: 1, accessKey: 1 } })
    return grant ? { type: grant.type, accessKey: grant.accessKey } : null
  },
  async projectLinkKey(driveId) {
    const row = await ProjectAccess.rawCollection().findOne({ projectId: driveId, kind: 'link', role: { $nin: ['none'] } }, { projection: { accessKey: 1 } })
    return typeof row?.accessKey === 'string' ? row.accessKey : null
  },
})

Meteor.startup(async () => {
  await ClassroomImports.rawCollection().createIndex({ userId: 1, courseId: 1 }, { unique: true }).catch(() => {})
  await ClassroomPosts.rawCollection().createIndex({ userId: 1, createdAt: -1 }).catch(() => {})
})

// An account deleted: what Classroom kept about it goes too (its grant is the vault's, removed with the account).
addRemovalHooks({
  async accountRemoved(userId) {
    await keepAssignedMarks(await ClassroomPosts.rawCollection().find({ userId }, { projection: { target: 1 } }).toArray())
    await ClassroomLinks.rawCollection().deleteOne({ _id: userId })
    await ClassroomImports.rawCollection().deleteMany({ userId })
    await ClassroomPosts.rawCollection().deleteMany({ userId })
  },
})

const people = {
  async isStudent(userId) {
    const user = await Meteor.users.findOneAsync(userId, { fields: { classroom: 1 } })
    return Boolean(user?.classroom?.student)
  },
  async googleIdsOf(userIds) {
    const ids = [...new Set((userIds || []).filter((id) => typeof id === 'string'))].slice(0, 2000)
    const rows = ids.length ? await Meteor.users.find({ _id: { $in: ids } }, { fields: { 'services.google.id': 1 } }).fetchAsync() : []
    return new Map(rows.filter((u) => typeof u.services?.google?.id === 'string').map((u) => [u._id, u.services.google.id]))
  },
}

/**
 * Starts Google Classroom (the connector's wiring calls this once): google is the Classroom grant's
 * adapter (service.mjs explains it), fetch a guarded fetch that may GET, POST and PATCH, base () => the
 * Classroom API's address (Google's own, or a development server's one fake Google).
 */
export function startClassroom({ google, fetch, base = null, audit = () => {} }) {
  const service = createClassroomService({
    google: { ...google, usable: async () => Boolean(classroomEnabled() && (await google.usable())) },
    fetch,
    ...(base && { base }),
    stores: { links: ClassroomLinks.rawCollection(), imports: ClassroomImports.rawCollection(), posts: ClassroomPosts.rawCollection() },
    people,
    rosterImporter: classroomRosterImporter,
    scores: () => (learn?.report ? async (principal, projectId) => {
      const report = await learn.report.report(principal, { projectId })
      return report.learners || []
    } : null),
    gradePassback: () => settings().gradePassback === true,
    keepAssignedMarks,
    newId: () => Random.id(),
    audit,
  })
  setClassroomService(service)
  return service
}
