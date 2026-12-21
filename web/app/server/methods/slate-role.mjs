import { maxSlateRole, projectRoleToSlateRole } from '../projects/project-role.mjs'
import { standingGrants } from '../sharing/named-access.mjs'

const roles = ['NONE', 'READ', 'COMMENT', 'EDIT']
const permitted = grant => roles.includes(grant?.slateAccessPermissionId) && grant.slateAccessPermissionId !== 'NONE'
  ? grant.slateAccessPermissionId : null

export function slateVisibility(board) {
  return board.options?.isPublic ? 'public' : board.options?.isUnlisted ? 'unlisted' : 'private'
}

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
  const role = maxSlateRole(ownSlateRole(board, user, isAdmin, rows, invitation), projectRoleToSlateRole(projectRole))
  return courseSlateCap(board, user, role)
}

// A published course's slate (server/learn/course-publish.mjs, options.learn.compiled): only the course's owner edits
// it; anyone else who may open it (its general READ link, a project, a team admin) reads it, never more. A built-in
// Slatebox course has no owner (userId null): nobody edits it, a change is a new version. (The save core refuses every
// other writer too: slate-save-core.mjs.)
export function courseSlateCap(board, user, role) {
  if (board?.options?.learn?.compiled !== true) return role
  if (user?._id && board.userId && user._id === board.userId) return 'EDIT'
  return role ? 'READ' : null
}

/**
 * Whether the slate names this person as an editor, or did until they left its team: what they put out for the slate then
 * may stay up (methods/published-deck.mjs). It gives them nothing now; resolveSlateRole says what they may do. rows are read
 * with FORMER_GRANT_FIELDS. A name taken away on purpose (the role NONE, not ended) is no.
 */
export function namedAsEditor(board, rows, userId) {
  if (!board?._id || typeof userId !== 'string' || !userId || !Array.isArray(rows) || board.options?.learn?.compiled === true) return false
  const type = slateVisibility(board)
  return rows.some(row => row.userId === userId && row.slateId === board._id && row.type === type &&
    (row.endedAt ? row.endedRole : row.slateAccessPermissionId) === 'EDIT')
}

function ownSlateRole(board, user, isAdmin, rows, invitation) {
  if (user?._id && user._id === board.userId) return 'EDIT'
  const type = slateVisibility(board)
  const grants = standingGrants(board, rows.filter(row => row.slateId === board._id && row.type === type), user)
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
  // The bare public URL retains its signed-in default on boards with no grants.
  // When historical rows disagree, it is still a publicly readable board.
  return grants.length ? 'READ' : 'EDIT'
}
