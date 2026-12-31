import { Meteor } from 'meteor/meteor'
import { SlatePresentations } from '../../imports/api/common/models'
import { lookTeam } from './kit-team.mjs'

/** The team whose look a slate's canvas, its card and its presentation wear (teams/kit-team.mjs lookTeam), read as it is now. slate: { shareId, userId, orgId }. */
export async function lookTeamOf(slate) {
  if (slate.orgId) return slate.orgId
  // the version that plays, else the newest (asked one after the other: a copy says isPublished: false, which a sort puts before a row that says nothing)
  const madeIn = (more) => SlatePresentations.findOneAsync({ slateShareId: slate.shareId, userId: slate.userId, orgId: { $type: 'string' }, ...more }, { sort: { version: -1 }, fields: { orgId: 1 } })
  const made = slate.shareId && (await madeIn({ isPublished: true }) ?? await madeIn())
  const owner = made ? null : await Meteor.users.findOneAsync(slate.userId, { fields: { orgId: 1 } })
  return lookTeam(slate, { madeIn: made?.orgId, ownerTeam: owner?.orgId })
}
