// Whether somebody may open what a request names, asked before its team is (working-on.mjs): a stranger to a slate or a
// project hears nothing of the team it belongs to, and nothing of what they ask stands in that team's activity log. They
// get the answer a made-up address gets.
import { Meteor } from 'meteor/meteor'
import apiTokenService from '../api-token-auth.mjs'
import { openSlateRole } from '../common/slate-open-role.mjs'
import { slateOpenStores } from '../methods/slates'
import { projectAccess } from '../projects/access-meteor'
import { trash } from '../trash/meteor'
import { Slates } from '../../imports/api/common/models'
import { tokenLike } from '../actions/principal.mjs'
import { MEMBERSHIP_FIELDS, isMemberOf } from './memberships.mjs'
import { actingIn, keptTeam } from './own-team.mjs'
import { workOn, workOnNothing } from './working-on.mjs'

// A role in the project, whichever of their teams they have open; a token's, in its own team alone.
async function inProject(principal, projectId) {
  const drive = await projectAccess.driveOf(projectId)
  const found = drive && await Meteor.users.findOneAsync({ _id: principal.userId }, { fields: MEMBERSHIP_FIELDS })
  const team = keptTeam(principal)
  const user = found && actingIn(found, team)
  if (!user || (team !== undefined && drive.orgId && drive.orgId !== team && isMemberOf(found, drive.orgId))) return false
  const as = (orgId) => projectAccess.roleFor({ ...user, orgId: orgId ?? null, teams: user.teams ?? null }, drive._id, { token: true })
  return Boolean(await as(user.orgId) || (team === undefined && drive.orgId && isMemberOf(user, drive.orgId) && await as(drive.orgId)))
}

/** For a token's call (actions/registry.mjs): place is { shareId }, { slateId } or { projectId }. A slate in the trash counts for whoever may restore it. */
export async function opensPlace(principal, place) {
  if (!principal?.userId) return false
  if (place.projectId) return inProject(principal, place.projectId)
  const shareId = place.shareId ?? (await Slates.findOneAsync({ _id: place.slateId }, { fields: { shareId: 1 } }))?.shareId ?? place.slateId
  if ((await apiTokenService.authorizeTokenForSlate(tokenLike(principal), shareId, false)).authorized) return true
  return (await trash.lookup(principal, shareId))?.mayRestore === true
}

/**
 * Runs fn as work on the slate a page names, when that person may open it; else as work on no slate. An unlisted slate is
 * opened by its link, which the page does not send here: it counts as theirs, so its team's settings are never left out.
 */
export async function workOnOpened(user, shareId, fn) {
  if (!shareId) return fn()
  const opened = await openSlateRole(slateOpenStores, shareId, user || null, { inPage: true })
  if (opened?.slate && opened.accessLevel !== 'NONE') return workOn({ shareId }, fn)
  const slate = opened ? null : await Slates.findOneAsync({ shareId }, { fields: { 'options.isUnlisted': 1 } })
  return slate?.options?.isUnlisted ? workOn({ shareId }, fn) : workOnNothing(fn)
}
