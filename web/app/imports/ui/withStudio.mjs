// A page's chunk, with the design studio's part beside it where the studio is on: both are there before the page is drawn, so
// what the page reads of the studio (api/common/design/held.mjs) never changes under it. Off, the page's chunk and nothing else, but
// for the words that ask for a picture where the museums' pictures are on without the studio: a page opens without them too.
import { designHere } from '../api/common/design/flag.mjs'
import { museumPicturesHere } from '../api/common/design/parts.mjs'
import { slicedImport } from '../api/client/sliced-import-meteor'

// in slices like the page's own chunk: run in one go it held a phone for half a second as a slate opened
const loadStudio = () => slicedImport(module, './studioParts', () => import('./studioParts'))
const loadPictureWords = () => import('../api/common/chat-intents/picture-rows.mjs').catch(() => {})
const beside = () => (designHere() ? loadStudio : museumPicturesHere() ? loadPictureWords : null)
export const withStudio = (load) => { const more = beside(); return more ? Promise.all([load(), more()]).then(([page]) => page) : load() }
