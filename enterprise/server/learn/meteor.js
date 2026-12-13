// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The Meteor side of team learning: the team's course rules (learnTeamRules), the reminders sent (learnReminders), the
// app's learn services (server/learn/meteor.js), an in-app message for a reminder, the sweep that applies every team's
// rules hourly, and a team member's certificate as evidence for Send to compliance tool (team admins). Training and
// exercise evidence (evidence.mjs): training reports and after-action reports (learnEvidenceReports), their recurring
// sends (learnEvidenceSchedules, on the same hourly sweep), each report a source for Send to compliance tool too.
import { Meteor } from 'meteor/meteor'
import { singleton } from '/server/singleton'
import { Mongo } from 'meteor/mongo'
import CONSTANTS from '/imports/api/common/constants'
import { Messages, Organizations, Projects } from '/imports/api/common/models'
import { teamPerson } from '/server/common/team-person'
import { memberSelector, membershipIn } from '/server/teams/memberships.mjs'
import { learn } from '/server/learn/meteor'
import { addEvidenceSource } from '/server/evidence/bundles.mjs'
import { credentials } from '/server/credentials/meteor'
import { writeZip } from '/server/diagram-import/zip.mjs'
import { authorNameOf } from '/server/common/slate-authors.mjs'
import { audit } from '/server/audit/recorder.mjs'
import { addRemovalHooks } from '/server/removal-hooks.mjs'
import { createTeamLearning } from './service.mjs'
import { createTrainingEvidence } from './evidence.mjs'

const TeamRules = new Mongo.Collection('learnTeamRules')
const Reminders = new Mongo.Collection('learnReminders')
const EvidenceReports = new Mongo.Collection('learnEvidenceReports')
const EvidenceSchedules = new Mongo.Collection('learnEvidenceSchedules')
const SWEEP_MS = 60 * 60 * 1000

export function startTeamLearning({ evidence = () => null } = {}) {
  const service = createTeamLearning({
    teamPerson,
    teamCourses: (orgId) => Projects.rawCollection().find({ orgId, parentId: null, course: { $type: 'object' } }).toArray(),
    members: async (orgId) => (await Meteor.users.rawCollection().find(memberSelector(orgId), { projection: { _id: 1, orgId: 1, teams: 1, isAnonymous: 1 } }).toArray())
      .filter((user) => !user.isAnonymous)
      .map((user) => ({ _id: user._id, joinedAt: membershipIn(user, orgId)?.joinedAt ?? null })),
    rowsFor: (drive, course) => learn.report.rowsFor(drive, course),
    assignments: learn.assignments,
    certificates: learn.certificates,
    rules: {
      get: (orgId) => TeamRules.rawCollection().findOne({ _id: orgId }),
      save: (orgId, rules, { by, at }) => TeamRules.rawCollection().updateOne({ _id: orgId }, { $set: { rules, by, at } }, { upsert: true }),
    },
    reminders: {
      sent: async (certificateId) => Boolean(await Reminders.rawCollection().findOne({ _id: certificateId }, { projection: { _id: 1 } })),
      mark: (certificateId, { at }) => Reminders.rawCollection().updateOne({ _id: certificateId }, { $set: { at } }, { upsert: true }),
    },
    notify: (userId, { text, url }) => Messages.insertAsync({
      timestamp: Date.now(),
      userId,
      text,
      read: false,
      priority: 5,
      type: CONSTANTS.messageTypes.system,
      action: { type: CONSTANTS.messageActionTypes.link, url, toolTip: 'Open the course' },
    }),
  })
  // A team member's certificate, for the team's admins, through Send to compliance tool (enterprise/server/evidence).
  addEvidenceSource((principal, id, { accept }) => service.evidenceFor(principal, id, { accept }))
  // Training reports and after-action reports (evidence.mjs), through the same path.
  const userName = async (userId) => {
    const user = await Meteor.users.findOneAsync({ _id: userId }, { fields: { profile: 1, isAnonymous: 1 } })
    return user && !user.isAnonymous ? authorNameOf(user) : ''
  }
  const reports = EvidenceReports.rawCollection()
  const schedules = EvidenceSchedules.rawCollection()
  reports.createIndex({ orgId: 1, signedAt: -1 }).catch(() => {})
  reports.createIndex({ 'signedBy.userId': 1, signedAt: -1 }).catch(() => {})
  // one after-action report per exercise run, even when two sign-offs race
  reports.createIndex({ sessionId: 1 }, { unique: true, partialFilterExpression: { kind: 'exercise' } }).catch(() => {})
  schedules.createIndex({ orgId: 1 }).catch(() => {})
  const trainingEvidence = createTrainingEvidence({
    teamPerson,
    teamName: async (orgId) => (await Organizations.findOneAsync({ _id: orgId }, { fields: { name: 1 } }))?.name || '',
    adminTeams: async (userId) => {
      const user = await Meteor.users.findOneAsync({ _id: userId }, { fields: { orgId: 1, teams: 1 } })
      const ids = [...new Set([user?.orgId, ...(user?.teams || []).filter((t) => !t.disabled).map((t) => t.orgId)].filter(Boolean))]
      const out = []
      for (const orgId of ids) if ((await teamPerson(userId, orgId))?.isAdmin) out.push(orgId)
      return out
    },
    teamCourses: (orgId) => Projects.rawCollection().find({ orgId, parentId: null, course: { $type: 'object' } }).toArray(),
    members: async (orgId) => (await Meteor.users.rawCollection().find(memberSelector(orgId), { projection: { _id: 1, isAnonymous: 1 } }).toArray()).filter((user) => !user.isAnonymous),
    rowsFor: (drive, course) => learn.report.rowsFor(drive, course),
    userName,
    certificates: { store: learn.certificates.store, view: (row) => learn.certificates.view(row) },
    credentialJson: (id) => credentials?.getCredential?.(id) ?? null,
    rules: (orgId) => TeamRules.rawCollection().findOne({ _id: orgId }),
    drive: (projectId) => Projects.rawCollection().findOne({ _id: projectId, course: { $type: 'object' } }),
    roleFor: async (userId, projectId) => {
      const drive = await Projects.rawCollection().findOne({ _id: projectId }, { projection: { orgId: 1, ownerId: 1 } })
      return Boolean(drive) && (drive.ownerId === userId || (Boolean(drive.orgId) && Boolean(await teamPerson(userId, drive.orgId))))
    },
    closedRun: (projectId, stepId, sessionId) => learn.sessions.lastClosed(projectId, stepId, sessionId),
    reports: {
      insert: (doc) => reports.insertOne(doc),
      get: (id) => reports.findOne({ _id: id }),
      forOrg: (orgId) => reports.find({ orgId }, { sort: { signedAt: -1 }, limit: 100 }).toArray(),
      forUser: (userId) => reports.find({ 'signedBy.userId': userId }, { sort: { signedAt: -1 }, limit: 100 }).toArray(),
      forSession: (sessionId) => reports.findOne({ kind: 'exercise', sessionId }),
      removeFor: (selector) => reports.deleteMany(selector),
    },
    schedules: {
      forOrg: (orgId) => schedules.find({ orgId }).toArray(),
      put: (doc) => schedules.replaceOne({ _id: doc._id }, doc, { upsert: true }),
      // never brings back one removed meanwhile
      update: (id, fields) => schedules.updateOne({ _id: id }, { $set: fields }),
      remove: (id) => schedules.deleteOne({ _id: id }),
      removeFor: (selector) => schedules.deleteMany(selector),
      due: (at) => schedules.find({ kind: 'training', disabled: { $ne: true }, nextAt: { $lte: at } }).limit(100).toArray(),
      // every server process runs the sweep: only the one that moves nextAt on sends
      claim: async (s, nextAt) => (await schedules.updateOne({ _id: s._id, nextAt: s.nextAt }, { $set: { nextAt } })).modifiedCount === 1,
    },
    evidence,
    audit: (entry) => audit.record(entry),
    zip: writeZip,
  })
  addEvidenceSource((principal, id, { accept }) => trainingEvidence.evidenceFor(principal, id, { accept }))
  // a deleted team takes its reports and recurring sends with it; a deleted account its own
  addRemovalHooks({ teamRemoved: (orgId) => trainingEvidence.teamRemoved(orgId), accountRemoved: (userId) => trainingEvidence.accountRemoved(userId) })
  // Every team's rules, hourly: members who joined since get their courses; lapsing certificates are reminded.
  const sweep = async () => {
    for (const row of await TeamRules.rawCollection().find({ 'rules.0': { $exists: true } }, { projection: { _id: 1 } }).toArray()) {
      try {
        await service.apply(row._id)
      } catch (error) {
        console.error('[team learning] sweep', row._id, error?.message) // eslint-disable-line no-console
      }
    }
  }
  singleton('teamLearning.sweep', SWEEP_MS, async () => {
    await sweep().catch(() => null)
    // recurring training evidence that is due (evidence.mjs sweep): sent as the admin who set it up
    await trainingEvidence.sweep().catch((error) => console.error('[training evidence] sweep', error?.message)) // eslint-disable-line no-console
  })
  return { ...service, evidence: trainingEvidence }
}
