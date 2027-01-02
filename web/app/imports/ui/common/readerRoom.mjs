import { over } from '../../api/client/canvas-reserve.mjs'

/**
 * The canvas page's own rules while somebody only reads or comments on a plain slate (Canvas.jsx adds them then, so the first
 * page does not carry them). Nothing stands under the canvas there: from 1000px the slate, once drawn, reaches the foot of
 * the window, under a cookie notice not yet answered. The page keeps the notice's room (main.css), so all that stands over
 * the canvas's foot stays above the notice; the zoom control and Undo/Redo are part of the canvas (21px over its foot on a
 * wide screen) and are lifted by that room.
 */
const ROOM = 'calc(max(12px,env(safe-area-inset-bottom)) + var(--sb-cookie-strip))'
export const READER_ROOM_CSS = `@media(min-width:1000px){
html.sb-drawn body:has(.sb-cookie) .sb-canvas-page #slateCanvas{margin-bottom:calc(-1*${ROOM})}
html.sb-drawn body:has(.sb-cookie) .sb-canvas-page #slateCanvas :is(${over('zoom', 'undo')}){bottom:calc(21px + ${ROOM})!important}}`
