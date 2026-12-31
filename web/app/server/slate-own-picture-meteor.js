// The Meteor side of common/slate-own-picture.mjs. Called where a slate stops being public or goes: Share (methods/slateAccess.js),
// Delete (trash/meteor.js), a class that ends or is left (roster/held-slates.mjs), and every way a slate is deleted for good (removal-hooks.mjs).
import { Slates } from '../imports/api/common/models'
import { createSlatePictures, usePictures } from './common/slate-own-picture.mjs'
import { storedFileKey } from './common/fileStore'
import { addRemovalHooks } from './removal-hooks.mjs'
import { keepEarlierPicture, queuePreviews, releaseEarlierPictures, removePreviewNow } from './upload-removal'

export const slatePictures = createSlatePictures({
  slates: Slates.rawCollection(),
  trash: Slates.rawDatabase().collection('slateTrash'),
  keyOf: storedFileKey,
  queue: queuePreviews,
  removeNow: removePreviewNow,
  remember: keepEarlierPicture,
  release: releaseEarlierPictures,
})
usePictures(slatePictures)
addRemovalHooks({ slatesRemoved: (slateIds) => slatePictures.deleted(slateIds) })
