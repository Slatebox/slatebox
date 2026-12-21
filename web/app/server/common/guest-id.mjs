// Who a visitor with no account is. Their browser keeps a secret (imports/api/common/guest-secret.mjs) and sends it where
// it acts: opening a slate, taking its live room's token, saving, joining, keeping their edits. The server knows the guest
// by an id made from it, which is all it stores, writes in a slate's history and shows: nobody can act as a guest with
// their id, as the secret cannot be made from it, and an id is never taken for a secret.
//
// A browser may still send an id from an earlier release (its canvas's number in the live room, kept for a day at most):
// taken as it is, so whoever is on a slate goes on as they were. It never names a guest who has a secret.
import { createHash } from 'node:crypto'
import { isGuestSecret } from '../../imports/api/common/guest-secret.mjs'

const PUBLIC = 'g_'
const RESERVED = /^gs?_/

/** The id of the guest whose browser sent `sent`, or null when it names nobody (a guest's id offered as one's own). */
export function guestIdOf(sent) {
  if (typeof sent !== 'string' || !sent || sent.length > 128) return null
  if (isGuestSecret(sent)) return PUBLIC + createHash('sha256').update(`slatebox-guest:${sent}`).digest('base64url').slice(0, 32)
  return RESERVED.test(sent) ? null : sent
}

/**
 * During a release a server of the version before may have admitted this guest: it wrote their receipt under what their
 * browser sent. The same admission is written under their id, unless there is one, so they go on here as they were there;
 * an offer to keep their edits which that server recorded since is added, when they have none and have not kept them.
 * views: the raw guestViews collection.
 */
export async function carryAdmission(views, sent) {
  if (!isGuestSecret(sent)) return
  const id = guestIdOf(sent)
  const rows = await views.find({ guestCollaboratorId: sent }, {}).toArray()
  await Promise.all(rows.map(async ({ _id, ...receipt }) => {
    const own = JSON.stringify(['guest', receipt.slateId, id, receipt.userId ?? null])
    await views.updateOne({ _id: own }, { $setOnInsert: { ...receipt, guestCollaboratorId: id } }, { upsert: true })
      .catch((error) => { if (error?.code !== 11000) throw error })
    const { nativeEditProof, nativeEditKey } = receipt
    if (nativeEditProof) await views.updateOne({ _id: own, joinedUserId: null, nativeEditProof: null }, { $set: { nativeEditProof, nativeEditKey } })
  }))
}
