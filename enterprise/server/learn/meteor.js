// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The Meteor side of team learning: the team's course rules (learnTeamRules), the reminders sent (learnReminders), the
// app's learn services (server/learn/meteor.js), an in-app message for a reminder, the sweep that applies every team's
// rules hourly, and a team member's certificate as evidence for Send to compliance tool (team admins).
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import CONSTANTS from '/imports/api/common/constants'
import { Messages, Organizations, Projects } from '/imports/api/common/models'
import { teamPerson } from '/server/common/team-person'
import { memberSelector, membershipIn } from '/server/teams/memberships.mjs'
import { learn } from '/server/learn/meteor'
import { addEvidenceSource } from '/server/evidence/bundles.mjs'
import { BUSINESS_WORDS, teamSecurityOn } from '/imports/api/common/team-security.mjs'
import { createTeamLearning } from './service.mjs'

const TeamRules = new Mongo.Collection('learnTeamRules')
const Reminders = new Mongo.Collection('learnReminders')
const SWEEP_MS = 60 * 60 * 1000

export function startTeamLearning() {
  const service = createTeamLearning({
    teamPerson,
    teamCourses: (orgId) => Projects.rawCollection().find({ orgId, parentId: null, course: { $type: 'object' } }).toArray(),
    members: async (orgId) => (await Meteor.users.rawCollection().find(memberSelector(orgId), { projection: { _id: 1, orgId: 1, teams: 1, isAnonymous: 1 } }).toArray())
      .filter((user) => !user.isAnonymous)
      .map((user) => ({ _id: user._id, joinedAt: membershipIn(user, orgId)?.joinedAt ?? null })),
    rowsFor: (drive, course) => learn.report.rowsFor(drive, course),
    // the report (and its screen) follow the team security switch: Business on Cloud, every team on a self-hosted server
    gateOn: async (orgId) => teamSecurityOn({ settings: Meteor.settings, org: await Organizations.findOneAsync({ _id: orgId }, { fields: { business: 1 } }) }),
    planWords: BUSINESS_WORDS.teamLearning,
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
  Meteor.setInterval(() => { sweep().catch(() => null) }, SWEEP_MS)
  return service
}
