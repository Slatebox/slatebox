import { slateVisibility } from './slate-role.mjs'

// Both the Share dialog and authenticated owner API use the same grant and visibility mutations.
// A slate's visibility here is the one every door opens it by, whatever its three flags say together.
export { slateVisibility as sharingVisibility }

const flagsOf = (type) => ({ isPublic: type === 'public', isUnlisted: type === 'unlisted', isPrivate: type === 'private' })

export const generalGrantSelector = (slateId) => ({
  slateId,
  userId: null,
  type: { $in: ['public', 'unlisted'] },
})

// A link with a password or an end date (server/link-protection/guard.mjs) keeps its role under guard.role and
// 'NONE' as its own permission; changing its role changes guard.role. Only an unlisted link is
// protected: made public, the protection goes (and its stored password hash, when secrets is given);
// made private, the link and its protection go.
export async function configureGeneralLink(
  { board, boards, grants, owner, session, secrets = null },
  { type, permission, initialize = false, generateKey }
) {
  const current = slateVisibility(board)
  if (initialize && (current !== type || type === 'private')) return null
  const slateId = owner._id
  const general = generalGrantSelector(slateId)
  const canonical = { _id: slateId, userId: null }
  if (type === 'private' || current === 'private') {
    if (secrets) await secrets.deleteMany({ slateId }, { session })
    await grants.deleteMany({ $or: [canonical, general] }, { session })
  }
  let link = null
  if (type !== 'private') {
    link =
      (await grants.findOne(canonical, { session })) ||
      (await grants.findOne({ ...general, type: current }, { session }))
    if (link) {
      if (!initialize) {
        if (link.guard && type === 'unlisted') {
          await grants.updateOne(
            { _id: link._id },
            { $set: { type, slateAccessPermissionId: 'NONE', 'guard.role': permission } },
            { session }
          )
          link = { ...link, type, slateAccessPermissionId: 'NONE', guard: { ...link.guard, role: permission } }
        } else if (link.guard) {
          await grants.updateOne(
            { _id: link._id },
            { $set: { type, slateAccessPermissionId: permission }, $unset: { guard: '' } },
            { session }
          )
          if (secrets) await secrets.deleteMany({ _id: link._id }, { session })
          const { guard: _gone, ...rest } = link
          link = { ...rest, type, slateAccessPermissionId: permission }
        } else {
          await grants.updateOne(
            { _id: link._id },
            { $set: { type, slateAccessPermissionId: permission } },
            { session }
          )
          link = { ...link, type, slateAccessPermissionId: permission }
        }
      }
    } else {
      link = {
        _id: slateId,
        slateId,
        owningUserId: owner.userId,
        ...(board.orgId && { orgId: board.orgId }),
        accessKey: generateKey(),
        type,
        slateAccessPermissionId: initialize ? 'READ' : permission,
      }
      await grants.insertOne(link, { session })
    }
  }
  // (flags that say something else beside the same visibility are put right too)
  const flags = Object.entries(flagsOf(type))
  if (!initialize && flags.some(([flag, on]) => board.options?.[flag] !== on)) {
    await boards.updateOne(owner, { $set: Object.fromEntries(flags.map(([flag, on]) => [`options.${flag}`, on])) }, { session })
  }
  return link
}

/**
 * A recipe's own setting opens or closes a slate's link (Living architecture's "Anyone with the link can
 * view the architecture": enterprise/server/recipes/public-view.mjs linkSharingPlan). A person's choice
 * always wins:
 *   open   a Private slate becomes Unlisted, can view; a slate already Unlisted or Public is left as it is
 *   close  an Unlisted slate becomes Private again only while its link is still what open made (can view,
 *          no password or end date); a Public slate, or a link a person changed, is left as it is
 * goesWithEndedClass(slateId): a slate that goes with a class its teacher ended is opened by no recipe (sharing/ended-class.mjs).
 * → whether the slate's sharing changed.
 */
export async function recipeLinkSharing({ board, boards, grants, secrets = null, session }, { open, generateKey, goesWithEndedClass = async () => false }) {
  if (!board?._id || !board.userId) return false
  const visibility = slateVisibility(board)
  const owner = { _id: board._id, userId: board.userId }
  if (open) {
    if (visibility !== 'private' || (await goesWithEndedClass(board._id))) return false
    await configureGeneralLink({ board, boards, grants, owner, session, secrets }, { type: 'unlisted', permission: 'READ', generateKey })
    // (its class was ended meanwhile: the end may have looked before this link stood)
    if (await goesWithEndedClass(board._id)) await configureGeneralLink({ board: { ...board, options: { ...board.options, isUnlisted: true, isPrivate: false } }, boards, grants, owner, session, secrets }, { type: 'private', permission: 'READ', generateKey })
    return true
  }
  if (visibility !== 'unlisted') return false
  const link = await grants.findOne({ $or: [{ _id: board._id, userId: null }, { ...generalGrantSelector(board._id), type: 'unlisted' }] }, { session })
  if (link && (link.guard || link.slateAccessPermissionId !== 'READ')) return false
  await configureGeneralLink({ board, boards, grants, owner, session, secrets }, { type: 'private', permission: 'READ', generateKey })
  return true
}
