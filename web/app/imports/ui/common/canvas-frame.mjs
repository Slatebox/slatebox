// Whether the app's frame is the canvas's (Main.jsx: no page padding, no main drawer, the canvas's toolbar). The canvas
// page says so as it mounts (onCanvas), but its chunk arrives after the frame is first drawn: a signed-in person opening
// a slate's address on a wide window saw the frame drawn with the main drawer, then the whole page moved 200 px left as
// the canvas mounted (layout shift 0.15-0.34, canvas lazy panels 2026-12-15). The frame reads the address too, so it is
// the canvas's from the first paint. /canvas/new leads to /new and is no slate.
//
// MIT, no Meteor, no React (scripts/canvas-lazy-panels.test.mjs).

const CANVAS_PAGE = /^\/canvas\/(?!new(?:\/|$))[^/]+/

/** Whether `pathname` opens a slate's canvas page (/canvas/<id>, a note's or an embed's address under it). */
export const opensCanvasPage = (pathname = '') => CANVAS_PAGE.test(String(pathname || ''))
