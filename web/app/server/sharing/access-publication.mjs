// The slateAccess publication's rows (server/publications.js): a person's own rows (named to them, never a former one,
// or the slate rows they own), and, for the one slate whose sharing they manage (sharing/link-owner.js, asked by the
// caller), every open row of it, whoever's id it carries: what that slate's visitors are given (methods/slate-role.mjs),
// so the Share window shows it. Never an ended row. Same documents and fields as slateAccess.get.
//   userId          the person
//   former          ids of their named rows from a team they are out of (sharing/named-access.mjs formerRowIds)
//   managedSlateId  the slate they manage and asked for, or null
export function slateAccessSelector({ userId, former = [], managedSlateId = null }) {
  return {
    $or: [
      { userId, ...(former.length && { _id: { $nin: former } }) },
      { owningUserId: userId },
      ...(managedSlateId ? [{ slateId: managedSlateId }] : []),
    ],
    endedAt: null,
  }
}
