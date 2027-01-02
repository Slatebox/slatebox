// the default note's size
const NOTE = { width: 160, height: 68 }

/**
 * Where a note added from the dock goes (addNote.js). It goes in the middle of the view; when a note already
 * covers that spot, it goes beside it instead, so a second Add never hides the first note (or the note under the
 * pointer) behind the new one. Pressing Add twice drew both notes on one spot, and a person's drag then took
 * whichever lay on top (2026-12-16 collab walk: the visitor "could not move" the first note, which was under two
 * others).
 *
 * Tries the middle first, then the spots one note-width or note-height away (right, below, left, above), then the
 * corners between them, then rings further out, and takes the first spot that lies wholly in the view and is clear
 * of every note (a frame the spot sits in does not count; a note with words where the spot falls is no frame, however
 * small the new one is: a comment bubble goes beside it, not on its words). When those spots are taken, the clear one in the view nearest
 * the middle; when the view is full, the nearest clear one outside it, and the view follows (spotInSight, addNote.js). It
 * was the middle until 2026-12-27: on a phone the tenth note hid the ninth, and the eleventh hid both.
 *
 * @param {{ center: {x: number, y: number}, width: number, height: number,
 *   notes?: Array<{x: number, y: number, width: number, height: number, over?: boolean, written?: boolean}>,
 *   view?: {x: number, y: number, width: number, height: number} | null, gap?: number, rings?: number }} spot
 * @returns {{x: number, y: number}} the new note's top-left corner, in canvas coordinates
 */
export function freeSpot({ center, width, height, notes = [], view = null, gap = 20, rings = Math.max(3, Math.ceil((3 * (NOTE.width + 20)) / (width + gap)) || 3) }) {
  const middle = { x: center.x - width / 2, y: center.y - height / 2 }
  if (!(width > 0) || !(height > 0)) return middle
  const boxes = notes.filter(
    (n) => n && [n.x, n.y, n.width, n.height].every(Number.isFinite) && n.width > 0 && n.height > 0
  )
  // A note at least twice as wide and tall that holds the spot whole is a frame or a background the new note sits
  // in, not one it would hide. What lies over the slate (`over`) never is: a note would be under it. Beside something as
  // small as a comment bubble every note is that large, so a frame is at least twice a default note too, and holds no words
  // in its middle.
  const holds = (n, at) => !n.over && !n.written && n.width >= 2 * Math.max(width, NOTE.width) && n.height >= 2 * Math.max(height, NOTE.height) &&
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
  const far = (at) => Math.hypot(at.x - middle.x, at.y - middle.y)
  const nearest = (spots) => spots.sort((a, b) => far(a) - far(b)).find(clear)
  // Smaller steps in the view: a gap between notes seldom lies a whole step from the middle.
  if (view && width <= view.width && height <= view.height) {
    const steps = 24, across = (view.width - width) / steps, down = (view.height - height) / steps
    const spots = Array.from({ length: (steps + 1) ** 2 }, (_, i) => ({ x: view.x + (i % (steps + 1)) * across, y: view.y + Math.floor(i / (steps + 1)) * down }))
    const at = nearest(spots)
    if (at) return at
  }
  // Out of the view: level with the middle or with the edge of a note, right beside one. One such spot is always clear.
  const xs = [middle.x], ys = [middle.y]
  const about = boxes.length > MANY ? [boundsOf(boxes)] : boxes
  for (const n of about) { xs.push(n.x + n.width + gap, n.x - gap - width); ys.push(n.y + n.height + gap, n.y - gap - height) }
  const beside = about.flatMap((n) => [
    ...ys.map((y) => [{ x: n.x + n.width + gap, y }, { x: n.x - gap - width, y }]),
    ...xs.map((x) => [{ x, y: n.y + n.height + gap }, { x, y: n.y - gap - height }]),
  ].flat())
  return nearest(beside) ?? middle
}

/** Past this many notes the spot outside the view is one beside all of them: trying the edge of each would be felt. */
const MANY = 60
const boundsOf = (boxes) => {
  const x = Math.min(...boxes.map((n) => n.x)), y = Math.min(...boxes.map((n) => n.y))
  return { x, y, width: Math.max(...boxes.map((n) => n.x + n.width)) - x, height: Math.max(...boxes.map((n) => n.y + n.height)) - y }
}

/**
 * How far the view moves so a note is wholly in it, with some air: only as far as needed, not at all where it is in view.
 * A note larger than the view gets its middle there. → { x, y } in canvas coordinates
 */
export function spotInSight(at, view, air = 24) {
  const by = (from, size, start, room) => {
    if (from >= start && from + size <= start + room) return 0
    const edge = Math.min(air, Math.max(0, (room - size) / 2))
    if (size > room) return from + size / 2 - (start + room / 2)
    return from < start ? from - edge - start : from + size + edge - (start + room)
  }
  return { x: by(at.x, at.width, view.x, view.width), y: by(at.y, at.height, view.y, view.height) }
}

/** The notes of a slate (the app's v1 facade) as boxes for freeSpot: their live canvas place and size. */
export function noteBoxes(slate) {
  return (slate?.nodes?.allNodes ?? []).map((n) => {
    const o = n?.v2?.options ?? n?.options ?? {}
    return { x: o.x ?? o.xPos, y: o.y ?? o.yPos, width: o.width, height: o.height, ...(String(o.text ?? '').trim() && !['top', 'bottom'].includes(o.textYAlign) && { written: true }) }
  })
}

/** What a new note keeps clear of: the notes, and the strip that asks a quiz's question over them (learn/QuestionStrip.jsx). */
export function takenBoxes(slate, doc = globalThis.document) {
  const strip = doc?.querySelector?.('[data-question-strip]')?.getBoundingClientRect(), world = slate?.v2?.clientToWorld
  if (!strip?.width || !strip.height || typeof world !== 'function') return noteBoxes(slate)
  const from = slate.v2.clientToWorld({ x: strip.left, y: strip.top }), to = slate.v2.clientToWorld({ x: strip.right, y: strip.bottom })
  return [...noteBoxes(slate), { x: from.x, y: from.y, width: to.x - from.x, height: to.y - from.y, over: true }]
}

/**
 * The same while the slate's call is on: in the room the call leaves (huddle/useWordsInSight.js), or null when it is not
 * on. Where that room holds no clear spot, the nearest clear one: the view then moves to the note being written.
 */
export function spotInCall(slate, { width, height }) {
  const on = [width, height].every(Number.isFinite) ? slate?.duringCall?.spot({ width, height }) : null
  if (!on) return null
  const [center, from, to] = [on, { x: on.room.left, y: on.room.top }, { x: on.room.right, y: on.room.bottom }].map((at) => slate.v2.clientToWorld(at))
  const notes = takenBoxes(slate)
  const at = freeSpot({ center, width, height, notes, view: { x: from.x, y: from.y, width: to.x - from.x, height: to.y - from.y } })
  const covers = notes.some((n) => at.x < n.x + n.width && at.x + width > n.x && at.y < n.y + n.height && at.y + height > n.y)
  return covers ? freeSpot({ center, width, height, notes }) : at
}
