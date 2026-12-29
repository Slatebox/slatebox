// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The Meteor side of a team's agent policy: kept on the team (organizations.agentPolicy), the Business
// switch shared with single sign-on, SCIM and the activity log (team-security.mjs), and the app's hook.
import { Meteor } from 'meteor/meteor'
import { Organizations } from '/imports/api/common/models'
import { teamPerson } from '/server/common/team-person'
import { teamSecurityOn } from '/imports/api/common/team-security.mjs'
import { isCloudEdition } from '/imports/api/common/edition.mjs'
import { setAgentPolicy } from '/server/agent-policy/hooks.mjs'
import { rulingTeams } from '/server/teams/working-on-meteor.js'
import { audit as activityLog, auditContext } from '/server/audit/recorder.mjs'
import { createAgentPolicyService } from './service.mjs'

export function startAgentPolicy() {
  const service = createAgentPolicyService({
    store: {
      policyOf: async (orgId) => (await Organizations.findOneAsync({ _id: orgId }, { fields: { agentPolicy: 1 } }))?.agentPolicy ?? null,
      save: (orgId, policy, { by, at }) => Organizations.updateAsync({ _id: orgId }, { $set: { agentPolicy: { ...policy, updatedAt: at, updatedBy: by } } }),
    },
    teamPerson,
    orgOf: async (userId) => (await Meteor.users.findOneAsync(userId, { fields: { orgId: 1 } }))?.orgId || null,
    teamsFor: rulingTeams,
    gateOn: async (orgId) => teamSecurityOn({ settings: Meteor.settings, org: await Organizations.findOneAsync({ _id: orgId }, { fields: { business: 1 } }) }),
    cloud: isCloudEdition(Meteor.settings),
    // Inside an action the entry names its caller (the person, or the token's agent); a model request made
    // outside one names the person it was for.
    audit: (entry, { userId }) => activityLog.record(auditContext()?.principal || !userId ? entry : { ...entry, actor: { kind: 'person', userId } }),
  })
  setAgentPolicy({ refusal: (userId, ask) => service.refusal(userId, ask) })
  return service
}
