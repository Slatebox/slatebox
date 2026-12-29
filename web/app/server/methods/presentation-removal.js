// presentation-removal-core.mjs on this server's collections. No method is defined here, so any server module may import it.
import { SlatePresentations } from '../../imports/api/common/models'
import { ownedSnapshotKey } from '../common/presentationSnapshot.mjs'
import { storedFileBase } from '../common/fileStore'
import { queuePreviews } from '../upload-removal'
import { createPresentationRemoval } from './presentation-removal-core.mjs'

export const previewKeyOf = (imageUrl, id) => ownedSnapshotKey(imageUrl, storedFileBase(), id)

const removal = createPresentationRemoval({ rows: SlatePresentations.rawCollection(), keyOf: previewKeyOf, queue: (keys) => queuePreviews(keys) })

/** Takes a published version down. → its row as it was, or null. */
export const withdrawPresentation = removal.withdraw
/** Deletes presentations with their preview pictures. → how many went. */
export const removePresentations = removal.remove
