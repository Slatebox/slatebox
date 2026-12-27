// What an embedded slate shows in another site's frame: all of it with a little room round it, clear of the Made with
// mark, as long as its words can still be read; else its top left corner at a size that can be read, on a sheet larger
// than the frame that scrolls in it (ui/common/useEmbedFrame.js). Boxes are in slate units, sizes in px. No DOM here.

/** The smallest its words are shown at (px), and the room at the foot for the Made with mark. */
export const EMBED_FRAME = Object.freeze({ words: 10, foot: 44 })

/** The smallest zoom at which the words can be read: all but the few smallest of `sizes` (the notes' font sizes). */
export function readableZoom(sizes) {
  const known = sizes.filter((size) => size > 0).sort((a, b) => a - b)
  return known.length ? Math.min(1, EMBED_FRAME.words / known[Math.floor(known.length / 4)]) : 0
}

/** Room at the frame's sides and top (px). */
const sideOf = (w) => (w < 600 ? 12 : 24)

/**
 * The sheet that shows what `boxAt(zoom)` holds (board titles are drawn larger as the zoom falls, so a few rounds settle
 * it) in a frame `w` by `h`, never past 100%: { zoom, x, y, w, h }, its corner on the slate and its size in px. As large
 * as the frame where all of it can be read there. Null with nothing to show.
 */
export function embedSheet(boxAt, { w, h }, least = 0) {
  const side = sideOf(w), room = { w: Math.max(40, w - side * 2), h: Math.max(40, h - side - EMBED_FRAME.foot) }
  let zoom = 1, box = boxAt(zoom)
  for (let i = 0; i < 6 && box; i += 1) {
    const across = Math.min(1, room.w / box.width), all = Math.min(across, room.h / box.height)
    zoom = all >= least ? all : Math.max(across, least)
    box = boxAt(zoom)
  }
  if (!box) return null
  // in the middle where it fits, if need be with less room round it (never a scroll of a few px); else from its left and its top
  const width = box.width * zoom, height = box.height * zoom, wide = width <= w, tall = height <= h - EMBED_FRAME.foot
  const left = wide ? (w - width) / 2 : side
  const top = !tall ? side : height <= room.h ? side + (room.h - height) / 2 : h - EMBED_FRAME.foot - height
  return { zoom, x: box.x - left / zoom, y: box.y - top / zoom,
    w: wide ? w : Math.ceil(width + side * 2), h: tall ? h : Math.ceil(height + side + EMBED_FRAME.foot) }
}

/** `sheet` made larger where `box` (what is drawn now) or the frame needs it; the same one where nothing does. */
export function grownSheet(sheet, box, frame) {
  const { zoom } = sheet, side = sideOf(frame.w)
  /** What sticks out by `px`, and the room round it. */
  const more = (px, room) => (px > 1 ? Math.ceil(px + room) : 0)
  const left = more((sheet.x - box.x) * zoom, side), top = more((sheet.y - box.y) * zoom, side)
  const w = Math.max(frame.w, left + sheet.w + more((box.x + box.width - sheet.x) * zoom - sheet.w, side))
  const h = Math.max(frame.h, top + sheet.h + more((box.y + box.height - sheet.y) * zoom - (sheet.h - EMBED_FRAME.foot), 0))
  return !left && !top && w === sheet.w && h === sheet.h ? sheet : { zoom, x: sheet.x - left / zoom, y: sheet.y - top / zoom, w, h }
}
