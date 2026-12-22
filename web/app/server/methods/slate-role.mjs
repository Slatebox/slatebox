import { isCourseSlate } from '../learn/course-mark.mjs'
import { maxSlateRole, projectRoleToSlateRole } from '../projects/project-role.mjs'
import { standingGrants } from '../sharing/named-access.mjs'

const roles = ['NONE', 'READ', 'COMMENT', 'EDIT']
const permitted = grant => roles.includes(grant?.slateAccessPermissionId) && grant.slateAccessPermissionId !== 'NONE'
  ? grant.slateAccessPermissionId : null

/**
 * isAdmin, as every door hands it to resolveSlateRole: what roster/staff-reach.mjs slateAdmin answered for this person and
 * this slate, never a bare true. A team admin's right on a school student's slate counts only for present staff on that
 * student's roster (and, in a class's project, its present real teacher), so the right is asked there, once, for every
 * door: anything else given here counts as no admin at all.
 */
export const SLATE_ADMIN = Symbol('slate admin')
export const adminOn = (isAdmin, board) => Boolean(isAdmin && isAdmin[SLATE_ADMIN] === true && board?._id && isAdmin.slateId === board._id)

export function slateVisibility(board) {
  return board.options?.isPublic ? 'public' : board.options?.isUnlisted ? 'unlisted' : 'private'
}

// The rows the rule reads besides those of the slate's visibility: on a public slate, the person's own name (stored as a
// 'private' row), which counts where the slate has no general link row (ownSlateRole). Every door loads both
// ({ slateId, type } and this), so a named editor is an editor at each of them. null: nothing more to read.
export function ownNameQuery(board, user) {
  if (slateVisibility(board) !== 'public' || !user?._id || user._id === board.userId) return null
  return { slateId: board._id, type: 'private', userId: user._id }
}
// What a door read with ownNameQuery: the person's own name only, whatever else the store answered.
export const ownName = (query, rows) => (query ? rows.filter(row => row.slateId === query.slateId && row.type === 'private' && row.userId === query.userId) : [])

// Native saves and the canvas reader use the same active grant rows. A bare
// board URL cannot choose between two different invitations on older slates.
//
// A person's own name counts only while they are an active member of the team it was given through, and an ended one never
// (sharing/named-access.mjs): user is read with PERSON_FIELDS, rows with GRANT_FIELDS, the slate with its orgId.
//
// projectRole: the person's role in the project (drive) the slate sits in, from
// server/projects/project-access.mjs (null when the slate is in none, or the person has none). A
// drive's people get its role on every slate in it, on top of the slate's own sharing: the higher
// of the two wins.
export function resolveSlateRole(board, user, isAdmin, rows, invitation, projectRole = null) {
  const role = maxSlateRole(ownSlateRole(board, user, adminOn(isAdmin, board), rows, invitation), projectRoleToSlateRole(projectRole))
  return courseSlateCap(board, user, role)
}

// A published course's slate (server/learn/course-publish.mjs, options.learn.compiled): only the course's owner edits
// it; anyone else who may open it (its general READ link, a project, a team admin) reads it, never more. A built-in
// Slatebox course has no owner (userId null): nobody edits it, a change is a new version. (The save core refuses every
// other writer too: slate-save-core.mjs.)
export function courseSlateCap(board, user, role) {
  if (!isCourseSlate(board)) return role
  if (user?._id && board.userId && user._id === board.userId) return 'EDIT'
  return role ? 'READ' : null
}

/**
 * The role a published deck's author has for keeping its link up (methods/published-deck.mjs), and for nothing else: it never
 * gives access. It is resolveSlateRole with the author's name on the slate counting as it did while they were in its team: an
 * ended name by the role it had. One the owner took away (NONE, not ended) is none. rows are read with FORMER_GRANT_FIELDS.
 */
export function deckAuthorRole(board, user, isAdmin, rows, invitation, projectRole = null) {
  const were = rows.map(row => (row.endedAt ? { ...row, endedAt: null, slateAccessPermissionId: row.endedRole } : row))
  const open = invitation === undefined && user?._id && slateVisibility(board) === 'public' && !were.some(row => row.slateId === board._id && row.type === 'public')
  // (on a public slate with no link row, a deck its author published stays up)
  const role = open ? 'EDIT' : maxSlateRole(ownSlateRole(board, user, adminOn(isAdmin, board), were, invitation, (_board, all) => all), projectRoleToSlateRole(projectRole))
  return courseSlateCap(board, user, role)
}

function ownSlateRole(board, user, isAdmin, rows, invitation, counting = standingGrants) {
  if (user?._id && user._id === board.userId) return 'EDIT'
  const type = slateVisibility(board)
  const grants = counting(board, rows.filter(row => row.slateId === board._id && row.type === type), user)
  const named = user?._id && grants.find(row => row.userId === user._id)
  const exact = invitation === undefined ? null : grants.find(row => row.accessKey === invitation)
  if (invitation !== undefined && (!exact || (exact.userId && exact.userId !== user?._id && !isAdmin))) return null
  if (type === 'private') {
    if (!user?._id) return null
    return named ? permitted(named) : isAdmin ? 'EDIT' : null
  }
  if (exact) {
    const link = permitted(exact)
    if (!link || (named && !permitted(named))) return null
    return named && roles.indexOf(permitted(named)) < roles.indexOf(link) ? permitted(named) : link
  }
  if (!user?._id && type === 'public') return 'READ'
  if (named) return permitted(named)
  if (type === 'unlisted' && grants.length > 1) return isAdmin ? 'EDIT' : null
  const general = grants.filter(row => !row.userId)
  if (general.length === 1) return permitted(general[0])
  if (isAdmin) return 'EDIT'
  if (type === 'unlisted') return null
  // A public slate with no link row: whom its owner named on it keeps the name's role (a viewer, an ended or removed name,
  // NONE: what everyone gets). Only the person's own name (ownNameQuery), never another's key.
  if (!general.length && user?._id && invitation === undefined) {
    const own = counting(board, rows.filter(row => row.slateId === board._id && row.type === 'private' && row.userId === user._id), user)
      .find(row => row.userId === user._id)
    return maxSlateRole('READ', permitted(own))
  }
  // A public slate with no link row, or with rows that disagree, is read by everyone, as its owner is told (SlateSharing.jsx).
  return 'READ'
}
