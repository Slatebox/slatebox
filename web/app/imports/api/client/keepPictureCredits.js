// After an edit on this page: the note that names who made the slate's pictures says what the pictures there now ask for, and goes with
// the last of them (common/picture-credit-note.mjs). It is not a step of the person's: as another's change it is carried into every
// record of their undo history, so an undo that brings a picture back finds its credit made again by the edit that undo is.
import { pictureCreditFollow } from '../common/picture-credit-note.mjs'
import executeSlateOperations from './executeSlateOperations'

const SOON = 400
let waiting = null

export default function keepPictureCredits(slateNow) {
  clearTimeout(waiting)
  waiting = setTimeout(() => {
    const slate = slateNow()
    const operations = slate ? pictureCreditFollow(slate.nodes?.allNodes ?? []) : []
    if (operations.length) executeSlateOperations({ slate, plan: { message: 'Named who made the pictures.', operations }, as: 'others' })
      // eslint-disable-next-line no-console
      .catch((error) => console.warn('The picture credits were not brought up to date', error.message))
  }, SOON)
}
