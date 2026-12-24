// Where a note can be read while the slate's call is on: the places of the canvas that no part of the call and no canvas
// tool covers, and how far the view moves so that a note's words stand in one. Every box is { left, top, right, bottom } in
// viewport px. Loads with the call (ui/components/huddle), never with the page. Tests: scripts/clear-room.test.mjs.

/** What a note keeps from everything around it. */
export const CLEAR = 8
/** The note's own bar over it (its handles between them), where there is room for both. */
export const BAR_OVER = 116
// a place smaller than this holds no words
const LEAST = 28

const wide = (box) => box.right - box.left
const tall = (box) => box.bottom - box.top
const real = (box) => Boolean(box) && [box.left, box.top, box.right, box.bottom].every(Number.isFinite) && wide(box) > 0 && tall(box) > 0
const holds = (room, box) => box.left >= room.left - 0.5 && box.right <= room.right + 0.5 && box.top >= room.top - 0.5 && box.bottom <= room.bottom + 0.5

/** The canvas as the person sees it: without what the phone's keyboard covers (view: window.visualViewport). */
export function seenCanvas(canvas, view = null) {
  if (!real(canvas)) return null
  const { left, right, top, bottom } = canvas
  if (!view || !(view.height > 0)) return { left, right, top, bottom }
  const from = view.offsetTop || 0
  const seen = { left, right, top: Math.max(top, from), bottom: Math.min(bottom, from + view.height) }
  return real(seen) ? seen : { left, right, top, bottom }
}

/** Every place of `canvas` that none of `taken` reaches into, each as large as it can be. */
export function clearRooms(canvas, taken = [], gap = CLEAR) {
  if (!real(canvas)) return []
  const area = { left: canvas.left + gap, right: canvas.right - gap, top: canvas.top + gap, bottom: canvas.bottom - gap }
  const over = taken.filter(real).map((box) => ({ left: box.left - gap, right: box.right + gap, top: box.top - gap, bottom: box.bottom + gap }))
    .filter((box) => box.left < area.right && box.right > area.left && box.top < area.bottom && box.bottom > area.top)
  const lefts = [area.left, ...over.map((box) => box.right)]
  const rights = [area.right, ...over.map((box) => box.left)]
  const rooms = []
  for (const left of new Set(lefts)) for (const right of new Set(rights)) {
    if (left < area.left || right > area.right || right - left < LEAST) continue
    let top = area.top
    const add = (bottom) => { if (bottom - top >= LEAST) rooms.push({ left, right, top, bottom }) }
    for (const box of over.filter((one) => one.left < right && one.right > left).sort((a, b) => a.top - b.top)) {
      add(Math.min(box.top, area.bottom))
      top = Math.max(top, box.bottom)
    }
    add(area.bottom)
  }
  return rooms.filter((room, i) => !rooms.some((other, k) => k !== i && holds(other, room) && (!holds(room, other) || k < i)))
}

/** On one line: how far [from, to] moves to lie within [low, high]. */
const into = (from, to, low, high) => (from < low ? low - from : to > high ? high - to : 0)

/**
 * How far a note moves on the screen to be read in this place: whole where it fits; else its words, in the middle of the
 * place; else (more words than that) the line being written. words: the box of its words; line: of the line with the cursor.
 */
export function moveInto(room, { note, words = note, line = words }) {
  const axis = (low, high) => {
    const space = room[high] - room[low]
    if (note[high] - note[low] <= space) return into(note[low], note[high], room[low], room[high])
    if (words[high] - words[low] <= space) return (room[low] + room[high] - words[low] - words[high]) / 2
    return into(line[low], line[high], room[low], room[high])
  }
  return { x: axis('left', 'right'), y: axis('top', 'bottom') }
}

/** How much of a note this size the place shows, 0 to 1. */
const shows = (room, note) => Math.min(1, wide(room) / wide(note)) * Math.min(1, tall(room) / tall(note))

/** The place that shows the most of the note; among places that show the same, the one it has the least way to. */
export function roomFor(rooms, at) {
  let best = null
  for (const room of rooms) {
    const { x, y } = moveInto(room, at)
    const worth = shows(room, at.note) - Math.hypot(x, y) / 1e5
    if (!best || worth > best.worth) best = { ...room, worth }
  }
  if (!best) return null
  const { worth, ...room } = best
  return { ...room, whole: shows(room, at.note) >= 0.999 }
}

/**
 * Where a note is read during a call, and what steps aside for it. The call's buttons and the canvas's tools always stay.
 * Only where the note has no place it fits in whole does the line about the microphone wait, then the people's circles
 * too, until the person is done with the note. call: { bar, line, people } → { room, waits: [] | ['line'] | ['line', 'people'] }
 */
export function placeForNote({ canvas, call = {}, tools = [], at }) {
  const bar = [call.bar, ...tools]
  let found = null
  for (const [waits, taken] of [[[], [...bar, call.line, call.people]], [['line'], [...bar, call.people]], [['line', 'people'], bar]]) {
    const room = roomFor(clearRooms(canvas, taken), at)
    // (nothing steps aside for no gain)
    if (room && (!found || shows(room, at.note) > shows(found.room, at.note) + 0.02)) found = { room, waits: waits.filter((part) => real(call[part])) }
    if (found?.room.whole) break
  }
  return found
}

/** The middle of a new note of this size in its place, with room for its own bar over it where there is any. */
export function newNoteAt(room, { width, height }) {
  const middle = (room.top + room.bottom) / 2
  const least = Math.min(room.top + BAR_OVER, room.bottom - height) + height / 2
  return { x: (room.left + room.right) / 2, y: height <= tall(room) ? Math.max(middle, least) : middle }
}

/** Where the note's own bar stands clear of the note's place, the call and the tools: { left, top }, or null for none. */
export function barBeside({ canvas, call = {}, tools = [], room, bar }) {
  const rooms = clearRooms(canvas, [...tools, call.bar, room && { left: room.left, right: room.right, top: room.top + CLEAR, bottom: room.bottom - CLEAR }], 6)
    .filter((one) => wide(one) >= bar.width && tall(one) >= bar.height)
  if (!rooms.length) return null
  const middle = room ? (room.left + room.right) / 2 : (canvas.left + canvas.right) / 2
  const [best] = rooms.map((one) => ({ left: Math.max(one.left, Math.min(middle - bar.width / 2, one.right - bar.width)), top: one.bottom - bar.height }))
    .sort((a, b) => a.top - b.top)
  return best
}
