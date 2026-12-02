// A guest who signs in to an account takes the slates they made as the guest with them (owner
// 2026-12-02: "the guest's slates should carry over"). The page keeps the guest's session token
// from before the sign-in (imports/api/client/guest-handover.js) and hands it over right after it;
// holding that token is what proves the slates are theirs, as it is for the guest itself.
//
// What comes over: the guest's own slates, their history (snapshots), their presentations and the
// presentations' chats, and the shares of those slates (SlateAccess owningUserId). The guest
// account stays (a purchase made as the guest stays with it) and its token stops working, so the same slates are
// never handed over twice and the guest cannot be resumed afterwards. Pictures stay where they are:
// the slates still name them, so nothing removes them.
//
// deps: {
//   hashToken(token) -> hashed resume token (Accounts._hashLoginToken)
//   findGuest(hashedToken) -> { _id } of an account with isAnonymous: true holding that token, or null
//   findMember(memberId) -> { _id, isAnonymous, orgId } or null
//   moves: [{ name, move(fromId, toId) -> count }]   (each collection's update, in order)
//   endGuestSession(guestId, memberId) -> void   (removes the guest's resume tokens, marks where it went)
//   log(entry) -> void   (the server's log: the two ids and the counts)
// }
export async function handOverGuest(deps, { memberId, guestToken }) {
  if (typeof guestToken !== 'string' || !guestToken || guestToken.length > 200) return { moved: 0, reason: 'no-guest' }
  const member = memberId ? await deps.findMember(memberId) : null
  if (!member || member.isAnonymous !== false) return { moved: 0, reason: 'not-member' }
  const guest = await deps.findGuest(deps.hashToken(guestToken))
  if (!guest || guest._id === member._id) return { moved: 0, reason: 'no-guest' }
  const counts = {}
  let moved = 0
  for (const { name, move } of deps.moves) {
    const count = Number(await move(guest._id, member._id)) || 0
    counts[name] = count
    if (name === 'slates') moved = count
  }
  await deps.endGuestSession(guest._id, member._id)
  deps.log?.({ guestId: guest._id, memberId: member._id, counts })
  return { moved, counts }
}

// The page's words once it is done: nothing when there was nothing to bring.
export function handedOverText(moved) {
  if (!Number.isInteger(moved) || moved < 1) return null
  return moved === 1 ? 'The slate you made as a guest is now in your account.' : `The ${moved} slates you made as a guest are now in your account.`
}
