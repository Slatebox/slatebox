// The Meteor side of picture-look.mjs: the server's own drawing of a slate (slate-export.mjs), in the exports' lane.
import { Slates } from '../../imports/api/common/models'
import { waitingNotes } from '../../imports/api/common/waiting-notes.mjs'
import { makeSlateFile } from '../actions/slate-export.mjs'
import { checkCopies } from '../learn/check-copy-meteor.js'
import { storedFileBase, storedFileKey, storeImage } from './fileStore'
import { quizzesOn } from './past-quizzes.mjs'
import { createPictureLook } from './picture-look.mjs'
import { drawPicture } from './picture-worker.mjs'
import { PUBLIC_SLATE } from './share-image.mjs'
import { exportLane } from './slate-export.mjs'
import { slatePictures } from '../slate-own-picture-meteor'
import { removePreviewNow } from '../upload-removal'

async function draw({ _id }) {
  const slate = await Slates.rawCollection().findOne({ _id })
  if (!slate || quizzesOn(slate).length) return null
  const { bytes } = await exportLane.run('old slate pictures', async (deadline) => makeSlateFile(await checkCopies.forReader(slate), { format: 'png', scale: 1, deadline }))
  const { data } = await drawPicture(Buffer.from(bytes), { who: 'old slate pictures', maxPngInOrder: 68_000_000, maxSide: 1200 })
  const url = await storeImage(data, slate.options.id, false, undefined, undefined, false, { asExport: true })
  const kept = await Slates.rawCollection().updateOne({ _id, ...PUBLIC_SLATE, revision: slate.revision, 'options.staticImage': slate.options.staticImage }, { $set: { 'options.staticImage': url, 'options.staticImageTimestamp': Date.now(), previewHid: [...waitingNotes(slate)], pictureQuizzes: [], pictureFor: 'link' } })
  // (changed meanwhile: this one is nobody's)
  await (kept.modifiedCount ? slatePictures.replaced(slate, url) : removePreviewNow(storedFileKey(url)))
  return kept.modifiedCount ? url : null
}

export const pictureLook = createPictureLook({ start: checkCopies.start, base: storedFileBase, draw })
