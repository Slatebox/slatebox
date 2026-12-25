import { Meteor } from 'meteor/meteor'
import { hiddenNotes } from '../../common/hiddenNotes.mjs'
import { ownPhotosShown, photosDrawnLine, photosKeptBack, photosLine } from '../../../api/common/published-photos.mjs'

// The notes a visitor is given of the open slate: without what a board hides, and what it draws (its lanes' pictures too) is no note of the saved slate.
const notesOf = (slate, engine) => { const hidden = hiddenNotes(slate); return (engine?.nodes?.allNodes ?? []).filter((node) => !hidden.has(node.options?.id) && !engine.isDerivedNode?.(node)) }
const how = () => ({ own: ownPhotosShown(Meteor.user?.()) })

/**
 * The line beside Publish of the photos visitors won't see, for the open slate; '' when there are none. A talk without a
 * direction plays over the slate's own drawing, which has them, so there is nothing to say of it (presentations.js publishedLook).
 */
export function photosNotShown(slate, direction) {
  if (!Array.isArray(direction?.steps)) return ''
  const engine = slate?.v2 ?? slate
  return photosLine(photosKeptBack(notesOf(slate, engine), engine?.options?.containerStyle, how()))
}
/** What is said after Publish when that talk went out as the slate's drawing after all: the photos on its notes are seen. (The one behind them is no part of the drawing.) */
export const photosDrawn = (slate) => photosDrawnLine(photosKeptBack(notesOf(slate, slate?.v2 ?? slate), null, how()))
