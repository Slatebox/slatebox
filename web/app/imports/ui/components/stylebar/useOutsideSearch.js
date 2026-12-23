// Whether the picture and icon searches that ask another company are there to show on this page: not for a student account,
// nor for a class's members and guests on its slates (server/classroom/outside-search.mjs decides, and refuses whatever a page
// shows). The slate's first answer says it (slates.open: outsideSearch), so no search shows and then goes.
import React from 'react'
import { Meteor } from 'meteor/meteor'
import { canvasShareId } from '../../../api/client/shell-header.mjs'

/** The share id (or the name or invitation) in the address of the slate this page shows, or null. */
export const slateHere = () => canvasShareId(window.location.pathname)

export const SEARCH_NOT_HERE = 'Searching for pictures and icons is off here.'

// the answers this page has, each for one person on one slate: signing in on the slate asks again
const answers = new Map()
const asker = (shareId) => `${Meteor.userId() ?? ''} ${shareId ?? ''}`

/** The canvas opened a slate: what its answer says of the searches. */
export function outsideSearchTold(shareId, opened) {
  if (typeof opened?.outsideSearch === 'boolean') answers.set(asker(shareId), opened.outsideSearch)
}

/** true, false, or null while it is not known (nothing of the searches shows then). */
export default function useOutsideSearch() {
  const shareId = slateHere()
  const key = asker(shareId)
  const [, show] = React.useReducer((n) => n + 1, 0)
  React.useEffect(() => {
    if (answers.has(key)) return undefined
    let live = true
    Meteor.callAsync('classroom.outsideSearch', { shareId }).then((yes) => { answers.set(key, yes === true); if (live) show() }).catch(() => {})
    return () => { live = false }
  }, [key])
  return answers.get(key) ?? null
}
