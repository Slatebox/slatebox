// Whether the words of whoever wants a presentation ask for pictures in it. Only then do the open collections give it any, unless
// the operator turned them on for every presentation (pictures/choice.mjs `presentations`). Pure.
import { pictureWish } from '../../imports/api/common/picture-ask.mjs'
import { withPictures } from '../../imports/api/common/with-pictures.mjs'

const SOME = "(?:(?:me|us|in|a|an|another|one|two|three|some|more|nice|good|better|real)\\s+){1,4}"
const ORDER = new RegExp(`\\b(?:show|give|put|get|place)\\s+${SOME}(?:pictures?|photos?|photographs?|images?)\\b`, 'i')

/** kind: 'change' (words about a presentation that is there), 'brief' or 'subject' (what a new one is made from: a subject may speak
 *  of pictures without wanting any). */
export function deckPicturesAsked(words, { kind = 'change' } = {}) {
  if (!String(words ?? '').trim()) return false
  const { ask, change } = pictureWish(words, { kind })
  if (ask === 'add' || change?.length) return true
  return ask !== 'none' && (withPictures(words) !== '' || (kind !== 'subject' && ORDER.test(words) && !/\b(?:no|not|don['’]?t|never|without)\b/i.test(words)))
}
