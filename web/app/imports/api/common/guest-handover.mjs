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
//   findHandedOver?(guestId, memberId) -> { _id } of a guest whose slates went to this member before, or null
//   findMember(memberId) -> { _id, isAnonymous, orgId } or null
//   moves: [{ name, move(fromId, toId) -> count }]   (each collection's update, in order)
//   endGuestSession(guestId, memberId) -> void   (removes the guest's resume tokens, marks where it went)
//   carryAttribution?(guestId, memberId) -> void (an account made during the guest's visit, e.g. by
//                     Continue with Google, keeps where the guest first came from: firstTouch, firstMade, referredBy)
//   linkFunnel?(guestId, memberId) -> void (the growth funnel's row for the guest names the account, and the
//                     account's row lists the guest, so the funnel joins up: server/growth/funnel-core.mjs handOver)
//   log(entry) -> void   (the server's log: the two ids and the counts)
// }
// `guestId`: the page asks again and says which guest it was: when that guest went to this very member before, only the answer
// was lost, and the page may bring that guest's changes on the device along.
export async function handOverGuest(deps, { memberId, guestToken, guestId = null }) {
  if (typeof guestToken !== 'string' || !guestToken || guestToken.length > 200) return { moved: 0, reason: 'no-guest' }
  const member = memberId ? await deps.findMember(memberId) : null
  if (!member || member.isAnonymous !== false) return { moved: 0, reason: 'not-member' }
  const guest = await deps.findGuest(deps.hashToken(guestToken))
  if (!guest && guestId) {
    const before = await deps.findHandedOver?.(guestId, member._id)
    if (before) return { moved: 0, reason: 'done', from: before._id }
  }
  if (!guest || guest._id === member._id) return { moved: 0, reason: 'no-guest' }
  const counts = {}
  let moved = 0
  for (const { name, move } of deps.moves) {
    const count = Number(await move(guest._id, member._id)) || 0
    counts[name] = count
    if (name === 'slates') moved = count
  }
  if (deps.carryAttribution) await deps.carryAttribution(guest._id, member._id)
  if (deps.linkFunnel) await deps.linkFunnel(guest._id, member._id)
  await deps.endGuestSession(guest._id, member._id)
  deps.log?.({ guestId: guest._id, memberId: member._id, counts })
  // `from`: whoever holds the token is the guest, and their browser keeps changes under that id (offline-slates.mjs)
  return { moved, counts, from: guest._id }
}

// The page's words once it is done: nothing when there was nothing to bring.
export function handedOverText(moved) {
  if (!Number.isInteger(moved) || moved < 1) return null
  return moved === 1 ? 'The slate you made as a guest is now in your account.' : `The ${moved} slates you made as a guest are now in your account.`
}

/**
 * What an account made during a guest's visit takes from the guest (sign-up attribution), or null: the
 * guest's first touch when the account has none, the guest's first thing made when the account has none or made its
 * own later, and the guest's referral when the account has only the
 * default. Only for an account newer than the guest: an older account keeps where it came from.
 */
export function attributionToCarry(guest, member) {
  if (!guest || !member) return null
  const made = (doc) => (doc.createdAt instanceof Date ? doc.createdAt.getTime() : Number(new Date(doc.createdAt)) || 0)
  if (!(made(member) >= made(guest))) return null
  const $set = {}
  if (guest.firstTouch && !member.firstTouch) $set.firstTouch = guest.firstTouch
  // the first thing made: the guest's, unless the account made something of its own before it
  const at = (first) => (first?.at instanceof Date ? first.at.getTime() : Number(new Date(first?.at)) || 0)
  if (guest.firstMade && (!member.firstMade || at(guest.firstMade) < at(member.firstMade))) $set.firstMade = guest.firstMade
  if (typeof guest.referredBy === 'string' && guest.referredBy && guest.referredBy !== 'slatebox' && (!member.referredBy || member.referredBy === 'slatebox')) $set.referredBy = guest.referredBy
  return Object.keys($set).length ? $set : null
}
