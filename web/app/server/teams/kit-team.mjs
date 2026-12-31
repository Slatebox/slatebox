// Whose brand kit "our" means on a slate: the one rule for the logo (design/team-logo.mjs), for "use our brand" on a design
// (methods/canvas-conversation.js teamKit) and for brand.apply (actions/brand.mjs), by hand, in the chat and by an agent. The slate's own team
// decides, whichever team the person has open: a full member of it has its kit there. Whoever is not (they are in another team, or the slate was
// shared with them, or they are in it by a class alone) gets nothing by itself, is told why, and chooses by hand. No Meteor.
import { seesTeamList } from '../common/slate-people.mjs'
import { brandKitFrom } from '../../imports/api/common/brand-apply.mjs'

/**
 * user: the account with VIEWER_FIELDS; slate: { orgId, userId }, its team, when it is in one, and its owner.
 * A slate in no team (as all older ones are) is its owner's: theirs takes the kit of the team they are in, and nobody else's does.
 * shown: the team the page shows, for that case; in another team by now, they have none here.
 * → { orgId }, { notOurs: true } where it is the slate that is not theirs, or null: they have no kit at all, or there is no slate.
 */
export function kitTeam(user, slate, { userId = user?._id, shown } = {}) {
  if (!user || !slate) return null
  if (slate.orgId && seesTeamList(user, slate.orgId)) return { orgId: slate.orgId }
  if (!user.orgId || !seesTeamList(user, user.orgId)) return null
  if (slate.orgId || !userId || slate.userId !== userId) return { notOurs: true }
  return shown === undefined || shown === user.orgId ? { orgId: user.orgId } : null
}

/**
 * Whose colors and logo a presentation of a slate wears, for everybody who sees it: the slate's own team's; of one in no team, those of the team its
 * owner made it in (madeIn), so it keeps its look when they open another team; else those of the team its owner is in. → an id, or null.
 */
export const lookTeam = (slate, { madeIn = null, ownerTeam = null } = {}) => slate?.orgId || madeIn || ownerTeam || null

/** That kit, as brand.get answers one: { teamId, hasKit, colors, logo, style }, with notOurs where the slate is not their team's. */
export async function ourKit(user, slate, { teamBrand, ...how }) {
  const team = kitTeam(user, slate, how)
  return { teamId: team?.orgId ?? null, ...brandKitFrom(team?.orgId && teamBrand ? await teamBrand(team.orgId, how.userId ?? user._id) : {}), ...(team?.notOurs && { notOurs: true }) }
}
