// Whether the picture and icon searches that ask another company are there to show on this page: not for a student account,
// nor for a class's members and guests on its slates, nor where a team turned them off (server/classroom/outside-search.mjs decides, and refuses whatever a page
// shows). The slate's first answer says it (slates.open: outsideSearch), so no search shows and then goes.
import React from 'react'
import { Meteor } from 'meteor/meteor'
import { canvasShareId } from '../../../api/client/shell-header.mjs'
import { picturesNeedProTold } from '../../../api/common/picture-words.mjs'

/** The share id (or the name or invitation) in the address of the slate this page shows, or null. */
export const slateHere = () => canvasShareId(window.location.pathname)

export const SEARCH_NOT_HERE = 'Searching for pictures and icons is off here.'
/** In a presentation's styles, where its slate or its person has none looked for. */
export const DECK_PICTURES_NOT_HERE = 'Slatebox adds no pictures to presentations of this slate.'
/** The same for a guest, where an account brings them. */
export { DECK_PICTURES_ACCOUNT } from '../../../api/common/picture-words.mjs'

// the answers this page has, each for one person on one slate: signing in on the slate asks again. what: 'search', or
// 'make' for "Make a picture" (a team's switch turns off the searches only), 'free' for the chat's card of free pictures, 'deck' for a presentation's
const answers = new Map()
const asker = (shareId, what = 'search') => `${Meteor.userId() ?? ''} ${shareId ?? ''} ${what}`

/** The canvas opened a slate: what its answer says of the searches and of making pictures. */
export function outsideSearchTold(shareId, opened) {
  if (typeof opened?.outsideSearch === 'boolean') answers.set(asker(shareId), opened.outsideSearch)
  if (typeof opened?.makePictures === 'boolean') answers.set(asker(shareId, 'make'), opened.makePictures)
  if (typeof opened?.freePictures === 'boolean') answers.set(asker(shareId, 'free'), opened.freePictures)
  if (typeof opened?.picturesNeedPro === 'boolean') picturesNeedProTold(opened.picturesNeedPro)
}

/** Whether the chat may answer with free pictures to press, as far as this page knows now; else the request is the agent's. */
export const freePicturesHere = () => answers.get(asker(slateHere(), 'free')) === true

/** true, false, 'account' (for 'deck': a guest, and an account brings them), or null while it is not known (nothing of it shows then). wanted: false asks nothing yet. */
export default function useOutsideSearch(what = 'search', wanted = true) {
  const shareId = slateHere()
  const key = asker(shareId, what)
  const [, show] = React.useReducer((n) => n + 1, 0)
  React.useEffect(() => {
    if (!wanted || answers.has(key)) return undefined
    let live = true
    Meteor.callAsync('classroom.outsideSearch', { shareId, ...(what === 'make' && { making: true }), ...(what === 'deck' && { deck: true }) }).then((yes) => { answers.set(key, yes === true || (yes === 'account' && yes)); if (live) show() }).catch(() => {})
    return () => { live = false }
  }, [key, wanted])
  return answers.get(key) ?? null
}
