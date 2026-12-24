/**
 * Where a note added from the dock goes (addNote.js). It goes in the middle of the view; when a note already
 * covers that spot, it goes beside it instead, so a second Add never hides the first note (or the note under the
 * pointer) behind the new one. Pressing Add twice drew both notes on one spot, and a person's drag then took
 * whichever lay on top (2026-12-16 collab walk: the visitor "could not move" the first note, which was under two
 * others).
 *
 * Tries the middle first, then the spots one note-width or note-height away (right, below, left, above), then the
 * corners between them, then rings further out, and takes the first spot that lies wholly in the view and is clear
 * of every note (a frame the spot sits in does not count). When the view has no clear spot, the middle it is, as before.
 *
 * @param {{ center: {x: number, y: number}, width: number, height: number,
 *   notes?: Array<{x: number, y: number, width: number, height: number}>,
 *   view?: {x: number, y: number, width: number, height: number} | null, gap?: number, rings?: number }} spot
 * @returns {{x: number, y: number}} the new note's top-left corner, in canvas coordinates
 */
export function freeSpot({ center, width, height, notes = [], view = null, gap = 20, rings = 3 }) {
  const middle = { x: center.x - width / 2, y: center.y - height / 2 }
  if (!(width > 0) || !(height > 0)) return middle
  const boxes = notes.filter(
    (n) => n && [n.x, n.y, n.width, n.height].every(Number.isFinite) && n.width > 0 && n.height > 0
  )
  // A note at least twice as wide and tall that holds the spot whole is a frame or a background the new note sits
  // in, not one it would hide.
  const holds = (n, at) => n.width >= 2 * width && n.height >= 2 * height &&
    at.x >= n.x && at.y >= n.y && at.x + width <= n.x + n.width && at.y + height <= n.y + n.height
  const clear = (at) => boxes.every(
    (n) => at.x >= n.x + n.width || at.x + width <= n.x || at.y >= n.y + n.height || at.y + height <= n.y || holds(n, at)
  )
  const inView = (at) => !view || (
    at.x >= view.x && at.y >= view.y && at.x + width <= view.x + view.width && at.y + height <= view.y + view.height
  )
  if (clear(middle)) return middle
  const stepX = width + gap
  const stepY = height + gap
  for (let ring = 1; ring <= rings; ring++) {
    const offsets = []
    for (let i = -ring; i <= ring; i++) {
      for (let j = -ring; j <= ring; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) === ring) offsets.push([i, j])
      }
    }
    // Fewest steps first (beside before a corner); at one count: right, below, left, above.
    const order = ([i, j]) => [Math.abs(i) + Math.abs(j), i > 0 ? 0 : j > 0 ? 1 : i < 0 ? 2 : 3]
    offsets.sort((a, b) => {
      const [da, sa] = order(a)
      const [db, sb] = order(b)
      return da - db || sa - sb
    })
    for (const [i, j] of offsets) {
      const at = { x: middle.x + i * stepX, y: middle.y + j * stepY }
      if (inView(at) && clear(at)) return at
    }
  }
  return middle
}

/** The notes of a slate (the app's v1 facade) as boxes for freeSpot: their live canvas place and size. */
export function noteBoxes(slate) {
  return (slate?.nodes?.allNodes ?? []).map((n) => {
    const o = n?.v2?.options ?? n?.options ?? {}
    return { x: o.x ?? o.xPos, y: o.y ?? o.yPos, width: o.width, height: o.height }
  })
}

/**
 * The same while the slate's call is on: in the room the call leaves (huddle/useWordsInSight.js), or null when it is not
 * on. Where that room holds no clear spot, the nearest clear one: the view then moves to the note being written.
 */
export function spotInCall(slate, { width, height }) {
  const on = [width, height].every(Number.isFinite) ? slate?.duringCall?.spot({ width, height }) : null
  if (!on) return null
  const [center, from, to] = [on, { x: on.room.left, y: on.room.top }, { x: on.room.right, y: on.room.bottom }].map((at) => slate.v2.clientToWorld(at))
  const notes = noteBoxes(slate)
  const at = freeSpot({ center, width, height, notes, view: { x: from.x, y: from.y, width: to.x - from.x, height: to.y - from.y } })
  const covers = notes.some((n) => at.x < n.x + n.width && at.x + width > n.x && at.y < n.y + n.height && at.y + height > n.y)
  return covers ? freeSpot({ center, width, height, notes }) : at
}
