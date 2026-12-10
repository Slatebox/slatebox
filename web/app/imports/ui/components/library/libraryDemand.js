// Library demand from the browser (server/library/demand-meteor.js, library.demand): an item's page seen ('view'), its
// player started ('play'), its link copied ('share'), a course's finale or a deck's last step reached ('complete').
// On every server, Cloud and self-hosted: the counts stay on the server that serves the page. The server counts each
// once per person (or browser with no account), item, event and day, and leaves out staff, probes, crawlers and the
// item's author. Nothing is sent with Do Not Track or Global Privacy Control, nor from a crawler or headless browser; a
// page's view is sent once per item in a tab. A browser with no account sends a random visitor id kept in this
// browser (localStorage), never anything that names the person.
import { Meteor } from 'meteor/meteor'
import CONSTANTS from '../../../api/common/constants'
import { privacySignal, readRemembered, uncountedBrowser } from '../../../api/common/growth.mjs'

const VISITOR_KEY = 'sb-library-visitor'
const sentKey = (event, itemId) => `sb-library-${event}:${itemId}`

function visitorId() {
  try {
    const had = window.localStorage.getItem(VISITOR_KEY)
    if (had && /^[A-Za-z0-9_-]{8,64}$/.test(had)) return had
    const made = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
    window.localStorage.setItem(VISITOR_KEY, made)
    return made
  } catch {
    return null
  }
}

/** event: view | play | share | complete. item: { id } (or { slug }). */
export default function reportLibraryDemand(event, item) {
  try {
    const itemId = item?.id || item?.slug
    if (!itemId || privacySignal()) return
    const remembered = readRemembered()
    if (uncountedBrowser({ location: window.location, remembered })) return
    // a page's view and a player's start once per item in a tab (a reload or Back is not a second look)
    if (event === 'view' || event === 'play' || event === 'complete') {
      try {
        if (sessionStorage.getItem(sentKey(event, itemId))) return
        sessionStorage.setItem(sentKey(event, itemId), '1')
      } catch { /* blocked storage: sent for this load */ }
    }
    Meteor.callAsync(CONSTANTS.methods.libraryDemand, {
      itemId, event, ...(!Meteor.userId() && { visitor: visitorId() }), ...(remembered?.p === 1 && { probe: true }),
    }).catch(() => {})
  } catch { /* never in the person's way */ }
}
