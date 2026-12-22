// A person's slates handed to someone else in their team (teams/store.js handOverSlates when they leave, scim/meteor.js
// moveSlates when the directory moves them): after the slates change owner, their link rows do too. A slate's general
// link (public or unlisted) and the names it was shared with are its owner's rows (owningUserId): the Share window, the
// owner's lists and the roster read them by owner, so they follow the slate.
//   slates, slateAccess   raw collections (find, updateMany)
// → how many rows moved

export async function handOverLinks({ slates, slateAccess }, { orgId, from, to }) {
  if (!orgId || !from || !to || from === to) return 0
  // every slate of this team that came to `to` from `from`, this time or before: its rows still under `from` follow it
  const handed = await slates.find({ orgId, userId: to, formerOwnerId: from }, { projection: { _id: 1 } }).toArray()
  if (!handed.length) return 0
  const { modifiedCount } = await slateAccess.updateMany({ slateId: { $in: handed.map((slate) => slate._id) }, owningUserId: from }, { $set: { owningUserId: to } })
  return modifiedCount
}
