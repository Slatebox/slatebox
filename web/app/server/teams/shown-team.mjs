// What a person is sent of their own team, by its feed (publications.js) and by organizations.get. Old billing fields stay
// on the server until the cleanup step removes them.
import { placeInTeam } from '../common/slate-people.mjs'
import { PLAN_FIELDS } from '../metering/migrations.mjs'

export const hiddenTeamFields = Object.freeze(Object.fromEntries([...PLAN_FIELDS, 'customerId', 'invitationLease', 'lastJoinAt', 'deletingAt', 'deletingBy', 'business.customerId', 'business.subscriptionId', 'business.itemId', 'business.priceId'].map(field => [field, 0])))

/**
 * What a student or a co-teacher of a class (Slatebox Classes) is sent of the team it is in: what their pages read, and nothing
 * else, a field that comes later neither. scripts/team-record-read.test.mjs reads the pages and holds this list to them.
 */
export const classTeamFields = Object.freeze({ name: 1, createdOn: 1 })

/** The fields of team orgId's record this person is sent, or null for who is not in it. user: read with VIEWER_FIELDS. */
export function teamFieldsFor(user, orgId) {
  const place = placeInTeam(user, orgId)
  if (!place) return null
  return place === 'class' ? classTeamFields : hiddenTeamFields
}
