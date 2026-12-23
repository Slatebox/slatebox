// Who may read or edit a slate, by the same sharing rules the canvas and the save methods use
// (slate-role.mjs, native-slate-save.mjs). Every method and publication that takes a slate id
// from a caller asks here before it reads or writes anything of that slate.
import { Meteor } from 'meteor/meteor'
import AuthManager from '../../imports/api/common/AuthManager'
import CONSTANTS from '../../imports/api/common/constants'
import { GuestViews, SlateAccess, Slates } from '../../imports/api/common/models'
import { deckAuthorRole, ownName, ownNameQuery, resolveSlateRole, slateVisibility } from '../methods/slate-role.mjs'
import { FORMER_GRANT_FIELDS, GRANT_FIELDS, PERSON_FIELDS } from '../sharing/named-access.mjs'
import { canEditNativeSlate } from '../methods/native-slate-save.mjs'
import { slateInArchive, slateProjectRoleOf } from '../projects/access-meteor'
import { isLinkUnlocked } from '../link-protection/meteor'
import { isGuarded, openGuardedRows } from '../link-protection/guard.mjs'
import { slateAdminOf } from '../roster/staff-reach-meteor'

// A slate in a project (projectId) gives the project's people its role on top of its own sharing.
const slateFields = { _id: 1, userId: 1, orgId: 1, shareId: 1, options: 1, sharingRevision: 1, projectId: 1 }
const isTeamAdmin = (userId) => AuthManager.userHasClaim(userId, [CONSTANTS.claims.admin._id])
// a team admin's right on a slate, the one way every door works it out (roster/staff-reach.mjs)
export const slateAdmin = (user, slate) => slateAdminOf(user, slate, isTeamAdmin)

export const isId = (value) => typeof value === 'string' && value.length > 0 && value.length <= 128

export async function findSlate({ slateId, shareId }) {
  if (isId(slateId)) return Slates.findOneAsync({ _id: slateId }, { fields: slateFields })
  if (isId(shareId)) return Slates.findOneAsync({ shareId }, { fields: slateFields })
  return null
}

// A slate a caller handed in may have been read without projectId: read it, so a project's people
// are never refused at one door and admitted at another.
async function withProjectId(slate) {
  if (Object.hasOwn(slate, 'projectId') || !isId(slate._id)) return slate
  const stored = await Slates.findOneAsync({ _id: slate._id }, { fields: { projectId: 1 } })
  return { ...slate, projectId: stored?.projectId ?? null }
}
// publicView: whether a slate its recipe opens to anyone with the link counts (canReadSlate's architectureLink).
const projectRoleFor = async (slate, user, { publicView = false } = {}) => slateProjectRoleOf(await withProjectId(slate), user, { publicView })

async function viewer(userId) {
  if (!isId(userId)) return null
  return Meteor.users.findOneAsync(userId, { fields: { ...PERSON_FIELDS, isMasterUser: 1, isAnonymous: 1 } })
}

// A slate is readable by its owner, by anyone when it is public or unlisted (the slate's own id
// is what an unlisted link resolves to), and otherwise by whoever its sharing names.
// An unlisted slate whose link has a password or an end date (server/link-protection) is read only
// by whoever that link is open to now, and by whoever the sharing names: the same rule as the canvas.
const grantFields = { ...GRANT_FIELDS, guard: 1 }
// On a public slate, the person's own name too (methods/slate-role.mjs ownNameQuery).
const grantsFor = async (slate, user) => {
  const read = (query) => SlateAccess.find(query, { fields: grantFields }).fetchAsync()
  const own = ownNameQuery(slate, user)
  return openGuardedRows([...await read({ slateId: slate._id, type: slateVisibility(slate) }), ...ownName(own, own ? await read(own) : [])],
    { user, isUnlocked: isLinkUnlocked })
}

// architectureLink: true only at the doors that serve the drawing itself (the canvas's live edits and
// agent runs, a guest's admission): a Living architecture slate anyone with the link opens
// (projects/project-access.mjs slateProjectRole) is read there, and nowhere else. Its team's chat,
// comments, meeting transcripts, calls and voice stay with the people the slate is shared with.
export async function canReadSlate(userId, given, { architectureLink = false } = {}) {
  if (!given) return false
  let slate = given
  if (userId && slate.userId === userId) return true
  if (slate.options?.isPublic) return true
  const user = await viewer(userId)
  if (slate.options?.isUnlisted) {
    const links = await SlateAccess.find({ slateId: slate._id, type: 'unlisted', userId: null }, { fields: { _id: 1, guard: 1 } }).fetchAsync()
    if (!links.some(isGuarded)) return true
  // Someone with no account reads a private slate only through its project: a slate its recipe opens to
  // anyone with the link (projects/project-access.mjs slateProjectRole, Living architecture).
  } else if (!user) {
    if (!architectureLink) return false
    slate = await withProjectId(slate)
    if (!slate.projectId) return false
  }
  const isAdmin = user ? await slateAdmin(user, slate) : false
  const grants = await grantsFor(slate, user)
  return Boolean(resolveSlateRole(slate, user, isAdmin, grants, undefined, await projectRoleFor(slate, user, { publicView: architectureLink })))
}

// Commenting follows the slate's sharing comment role (owner decision 2026-11-23): COMMENT or EDIT,
// never plain read access. The owner and whoever may edit always may.
export async function canCommentSlate(userId, slate) {
  if (!slate) return false
  // a read-only archive (last term's class) takes no comments either
  if (await slateInArchive(await withProjectId(slate))) return false
  if (userId && slate.userId === userId) return true
  const user = await viewer(userId)
  if (!user) return false
  if (await canEditSlate(userId, slate)) return true
  const isAdmin = await slateAdmin(user, slate)
  const grants = await grantsFor(slate, user)
  return ['COMMENT', 'EDIT'].includes(resolveSlateRole(slate, user, isAdmin, grants, undefined, await projectRoleFor(slate, user)))
}

export async function canEditSlate(userId, slate) {
  return editRight(userId, slate)
}

// A slate's talk (its chat and its meeting transcripts) is for whoever may comment or edit there: a right to view alone,
// a public slate or a view link never brings it. In a read-only archive, where nobody comments, its owner still reads it.
export async function canReadTalk(userId, slate) {
  if (!slate) return false
  return Boolean(userId && slate.userId === userId) || canCommentSlate(userId, slate)
}

/**
 * Whether a deck its author published stays up on the slate's link: they may edit the slate, or could but for having left its
 * team (methods/slate-role.mjs deckAuthorRole). Only a published deck asks; it is never a reason to let someone in.
 */
export async function deckAuthorMayKeep(userId, slate) {
  return editRight(userId, slate, { roleOf: deckAuthorRole, grantFields: FORMER_GRANT_FIELDS })
}

async function editRight(userId, slate, rule = {}) {
  if (!slate) return false
  // last term's class is a read-only archive: its slates' owners included, nobody edits them
  const placed = await withProjectId(slate)
  if (await slateInArchive(placed)) return false
  if (userId && slate.userId === userId) return true
  const user = await viewer(userId)
  if (!user) return false
  return Boolean(await canEditNativeSlate({
    access: SlateAccess.rawCollection(), guestViews: GuestViews.rawCollection(), slateAdmin, projectRoleOf: slateProjectRoleOf, isLinkUnlocked, inArchive: slateInArchive, ...rule,
  }, user, placed))
}

export async function requireEditableSlate(userId, query) {
  const slate = await findSlate(query)
  if (!slate || !await canEditSlate(userId, slate)) {
    throw new Meteor.Error('slate-denied', 'You do not have permission to change this slate.')
  }
  return slate
}

export async function requireReadableSlate(userId, query) {
  const slate = await findSlate(query)
  if (!slate || !await canReadSlate(userId, slate)) {
    throw new Meteor.Error('slate-denied', 'You do not have access to this slate.')
  }
  return slate
}
