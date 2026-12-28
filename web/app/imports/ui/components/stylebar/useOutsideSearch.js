// Whether the picture and icon searches that ask another company are there to show on this page: not for a student account,
// nor for a class's members and guests on its slates, nor where a team turned them off (server/classroom/outside-search.mjs decides, and refuses whatever a page
// shows). The slate's first answer says it (slates.open: outsideSearch), so no search shows and then goes.
import React from 'react'
import { Meteor } from 'meteor/meteor'
import { canvasShareId } from '../../../api/client/shell-header.mjs'

/** The share id (or the name or invitation) in the address of the slate this page shows, or null. */
export const slateHere = () => canvasShareId(window.location.pathname)

export const SEARCH_NOT_HERE = 'Searching for pictures and icons is off here.'
/** The same in a presentation, which searches for pictures only. */
export const PICTURES_NOT_HERE = 'Searching for pictures is off here.'

// the answers this page has, each for one person on one slate: signing in on the slate asks again. what: 'search', or
// 'make' for "Make a picture" (a team's switch turns off the searches only), 'free' for the chat's card of free pictures
const answers = new Map()
const asker = (shareId, what = 'search') => `${Meteor.userId() ?? ''} ${shareId ?? ''} ${what}`

/** The canvas opened a slate: what its answer says of the searches and of making pictures. */
export function outsideSearchTold(shareId, opened) {
  if (typeof opened?.outsideSearch === 'boolean') answers.set(asker(shareId), opened.outsideSearch)
  if (typeof opened?.makePictures === 'boolean') answers.set(asker(shareId, 'make'), opened.makePictures)
  if (typeof opened?.freePictures === 'boolean') answers.set(asker(shareId, 'free'), opened.freePictures)
}

/** Whether the chat may answer with free pictures to press, as far as this page knows now; else the request is the agent's. */
export const freePicturesHere = () => answers.get(asker(slateHere(), 'free')) === true

/** true, false, or null while it is not known (nothing of it shows then). */
export default function useOutsideSearch(what = 'search') {
  const shareId = slateHere()
  const key = asker(shareId, what)
  const [, show] = React.useReducer((n) => n + 1, 0)
  React.useEffect(() => {
    if (answers.has(key)) return undefined
    let live = true
    Meteor.callAsync('classroom.outsideSearch', { shareId, ...(what === 'make' && { making: true }) }).then((yes) => { answers.set(key, yes === true); if (live) show() }).catch(() => {})
    return () => { live = false }
  }, [key])
  return answers.get(key) ?? null
}
