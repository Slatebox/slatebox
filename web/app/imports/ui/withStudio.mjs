// A page's chunk, with the design studio's part beside it where the studio is on: both are there before the page is drawn, so
// what the page reads of the studio (api/common/design/held.mjs) never changes under it. Off, the page's chunk and nothing else.
import { designHere } from '../api/common/design/flag.mjs'
import { slicedImport } from '../api/client/sliced-import-meteor'

// in slices like the page's own chunk: run in one go it held a phone for half a second as a slate opened
const loadStudio = () => slicedImport(module, './studioParts', () => import('./studioParts'))
export const withStudio = (load) => (designHere() ? Promise.all([load(), loadStudio()]).then(([page]) => page) : load())
