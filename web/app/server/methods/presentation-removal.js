// presentation-removal-core.mjs on this server's collections. No method is defined here, so any server module may import it.
import { SlatePresentationConversations, SlatePresentations } from '../../imports/api/common/models'
import { ownedSnapshotKey } from '../common/presentationSnapshot.mjs'
import { storedFileBase } from '../common/fileStore'
import { queuePreviews, releaseUploadsOfGone } from '../upload-removal'
import { createPresentationRemoval } from './presentation-removal-core.mjs'
import { madeFrom } from './presentations-made-from.mjs'

export const previewKeyOf = (imageUrl, id) => ownedSnapshotKey(imageUrl, storedFileBase(), id)

const removal = createPresentationRemoval({ rows: SlatePresentations.rawCollection(), keyOf: previewKeyOf, queue: (keys) => queuePreviews(keys), release: releaseUploadsOfGone })

/** Takes a published version down. → its row as it was, or null. */
export const withdrawPresentation = removal.withdraw
/** Takes the published ones the selector finds down for good (a held class slate's); they stay. */
export const holdPresentations = removal.hold
/** Deletes presentations with their preview pictures. → how many went. */
export const removePresentations = removal.remove
/** The slates with these share ids go for good: every presentation made from them goes too, whoever made it. → how many went. */
export const removePresentationsMadeFrom = (shareIds) => removal.remove(madeFrom(shareIds))

/**
 * A presentation was just saved: while the agent planned it, its slate may have gone for good (one in the trash is not gone).
 * → whether it is there; if not, what was saved for it is gone again.
 */
export async function keptWithItsSlate(shareId) {
  // (every slate that goes for good is recorded first: deleted-slates/core.mjs)
  if (!await SlatePresentations.rawDatabase().collection('deletedSlates').findOne({ shareId }, { projection: { _id: 1 } })) return true
  await removePresentationsMadeFrom([shareId])
  await SlatePresentationConversations.removeAsync({ slateShareId: shareId })
  return false
}
