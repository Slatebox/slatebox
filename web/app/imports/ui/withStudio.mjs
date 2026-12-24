// A page's chunk, with the design studio's part beside it where the studio is on: both are there before the page is drawn, so
// what the page reads of the studio (api/common/design/held.mjs) never changes under it. Off, the page's chunk and nothing else.
import { designHere } from '../api/common/design/flag.mjs'

const loadStudio = () => import('./studioParts')
export const withStudio = (load) => (designHere() ? Promise.all([load(), loadStudio()]).then(([page]) => page) : load())
