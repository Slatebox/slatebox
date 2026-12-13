// How a phone shows a workshop board, as pure arithmetic: the canvas (ui/components/workshop/useWorkshopOnCanvas.js)
// and the server's first view of a public slate (server/first-load/canvas-shell-board.mjs) both frame it with these,
// so the board the server paints is the board the app then draws, at the same place and size.
//
// On a canvas under 600 px wide the board's lanes stack one per row (workshop-look.mjs lanesPerRow) and the board is
// shown at its full width, never past 100%, from its top (slateboxjs Slate.fitToWidth, PanZoom.fitWidth). The box it is
// fitted to is the board with its title row and legend (the board's chrome), and room above for the toolbar's floating
// buttons. Framed whole instead (a quarter of its size), the server's paint was smaller than the app's and the app's
// became the page's largest paint: 9.3 s on a phone (walk C, 2026-12-13).
//
// MIT, no Meteor, no DOM.

/** A phone's canvas: narrower than `under`. `pad`: room each side (16 for a board in focus); `clear`: room above. */
export const PHONE_VIEW = Object.freeze({ under: 600, pad: 24, focusPad: 16, clear: 52 })

/** Whether a canvas this many CSS pixels wide shows boards the phone way. */
export const isPhoneView = width => Number(width) < PHONE_VIEW.under

/**
 * The box a board is fitted to: the board (its origin and its lanes' size) with its chrome (`chrome`, the title row and
 * legend as drawn at the zoom it is about to be shown at; world units), and `clear` above for what lies over the
 * canvas's top.
 */
export function boardViewBox({ origin, size, chrome, clear = 0 }) {
  const frame = chrome || { x: origin.x, y: origin.y, width: size.width, height: size.height }
  const left = Math.min(origin.x, frame.x)
  const top = Math.min(origin.y, frame.y) - clear
  const right = Math.max(origin.x + size.width, frame.x + frame.width)
  const bottom = Math.max(origin.y + size.height, frame.y + frame.height)
  return { x: left, y: top, width: right - left, height: bottom - top }
}

/**
 * A phone's fit of a board: the zoom that shows the box's full width with `pad` each side (never past 100%), and the
 * box at that zoom. `boxAt(zoom)` gives the box at a zoom (the chrome grows as the zoom falls; `boxAt()` is the box at
 * full size). Two rounds settle it, as the chrome grows in steps.
 */
export function phoneBoardFrame(boxAt, viewWidth, pad = PHONE_VIEW.pad) {
  const zoomFor = box => Math.min(1, viewWidth / (box.width + pad * 2))
  const box = boxAt(zoomFor(boxAt(zoomFor(boxAt()))))
  return { box, zoom: zoomFor(box) }
}

/**
 * Where a region lands on a canvas `view` ({ w, h }, CSS pixels) shown the way slateboxjs PanZoom.fitWidth shows it:
 * as wide as the canvas allows with `padding` each side (world units), never past `maxZoom`, centered across; centered
 * down too when it all fits, else from its top less `padding`. Returns the scale and the world point at the canvas's
 * top-left corner ({ x, y }): a world point P is drawn at ((P.x - x) * scale, (P.y - y) * scale).
 */
export function fitWidthView(region, view, padding = 16, maxZoom = 1) {
  const limit = maxZoom > 0 ? maxZoom : 1
  const width = Math.max(view.w / limit, region.width + padding * 2)
  const height = (view.h / view.w) * width
  const x = region.x + region.width / 2 - width / 2
  const y = region.height + padding * 2 <= height ? region.y + region.height / 2 - height / 2 : region.y - padding
  return { scale: view.w / width, x, y }
}
