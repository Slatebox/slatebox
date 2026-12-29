// Where a slate an outside agent made opens (options.madeByAgent, agent-made.mjs). Whole, where its words can be read then;
// else at its beginning, at a size that can be read, with "See the whole slate" in the canvas's corner (SeeWholeSlate.jsx).
// Agents made plans of 27 to 40 notes that opened at 33 to 40%, every word 7 px high (2026-12-28), and on a phone hardly
// any whole slate can be read. The beginning is the slate's own width from its top where that is readable already (a tall
// sheet), else its top left corner, as far out as shows the whole title while its notes' words keep 11 px; a mind map opens
// round its middle, with all of the first ring.
// A slate with a board, a design's page or a note it says it opens on (open-on.mjs) keeps that. People's own slates open
// as they always have, and so does any slate for somebody who only reads it (client/createSlate.js, which asks here).
// Pure: no Meteor, no DOM. scripts/first-view.test.mjs
import { READABLE_LETTER, START_LETTER } from './finished-view.mjs'
import { AGENT_MADE_FIELD } from './agent-made.mjs'
import { slateBoards } from './slate-boards.mjs'

const MARGIN = 50 // the engine's own fit leaves this much
const EDGE = 28 // round its beginning on a small screen
const LETTER_WIDTH = 0.5 // a bold letter's width, of its height, with a little to spare
const FEW = 4 // a slate of fewer notes with words is shown whole

const middle = (list) => [...list].sort((a, b) => a - b)[list.length >> 1]
const clamp = (at, from, to) => Math.max(from, Math.min(at, Math.max(from, to)))

/** The one note lines start from and none lead to (a mind map's middle), or null. */
const rootOf = (notes) => {
  const led = new Set(notes.flatMap((n) => n.lines.map((line) => line?.childId)))
  const roots = notes.filter((n) => n.lines.some((line) => line?.parentId === n.id) && !led.has(n.id))
  return roots.length === 1 && roots[0].lines.length > 2 ? roots[0] : null
}

/** Where the words of the slate's title end: its largest letters, in its first rows, clearly larger than its notes' and on no line. Or null. */
const titleOf = (all, letter, top) => {
  const joined = new Set(all.flatMap((n) => n.lines.flatMap((line) => [line?.parentId, line?.childId])))
  const notes = all.filter((n) => !joined.has(n.id))
  if (!notes.length) return null
  const largest = Math.max(...notes.map((n) => n.letter))
  const title = largest >= letter * 1.3 && notes.filter((n) => n.letter === largest).sort((a, b) => a.y - b.y || a.x - b.x)[0]
  if (!title || title.y > top + MARGIN + 6 * largest) return null
  const words = Math.min(title.width, title.longest * largest * LETTER_WIDTH)
  return title.x + (title.align === 'left' ? words : title.align === 'right' ? title.width : (title.width + words) / 2)
}

/** A note's letters: the middle of its lines' own sizes, else the note's. */
const letterOf = (o) => {
  const own = Number(o.fontSize) > 0 ? Number(o.fontSize) : 14
  const lines = String(o.text).split('\n').map((_, i) => (Number(o.textLines?.[i]?.fontSize) > 0 ? Number(o.textLines[i].fontSize) : own))
  return middle(lines)
}

/** The slate's notes, as they are looked at here. */
const notesOf = (slate) => (Array.isArray(slate?.nodes) ? slate.nodes : []).flatMap(({ options: o, relationships } = {}) => {
  const box = o && { id: o.id, x: Number(o.x ?? o.xPos), y: Number(o.y ?? o.yPos), width: Number(o.width), height: Number(o.height) }
  if (!box || ![box.x, box.y, box.width, box.height].every(Number.isFinite) || !(box.width > 0) || !(box.height > 0)) return []
  return [{ ...box, letter: String(o.text ?? '').trim() ? letterOf(o) : 0, longest: Math.max(...String(o.text ?? '').split('\n').map((line) => line.trim().length)), align: o.textXAlign, lines: relationships?.associations ?? [] }]
})

/**
 * Whether a view somebody left (last-view.mjs) still shows a note with words: a fair part of the note, or of the view when
 * they were close to it. An agent may have drawn the slate anew elsewhere since, and an empty canvas says nothing.
 */
export function stillShows(slate, view, canvas) {
  if (!(view?.width > 0) || !(canvas?.width > 1) || !(canvas?.height > 1)) return false
  const height = (view.width * canvas.height) / canvas.width // (as this screen shows it from its top, at its full width)
  return notesOf(slate).some((n) => {
    const across = Math.min(n.x + n.width, view.x + view.width) - Math.max(n.x, view.x), down = Math.min(n.y + n.height, view.y + height) - Math.max(n.y, view.y)
    return n.letter > 0 && across > 0 && down > 0 && across * down >= Math.min(n.width * n.height, view.width * height) / 4
  })
}

/**
 * slate: as stored; canvas: { width, height } in screen pixels. → the box of the slate to show at the canvas's full width,
 * from its top ({ x, y, width, height }: engine.fitToWidth(box, 0, 1)), or null: it opens whole, as always.
 */
export function firstView(slate, canvas) {
  const options = slate?.options ?? {}
  if (typeof options[AGENT_MADE_FIELD] !== 'string' || !options[AGENT_MADE_FIELD]) return null
  if (slateBoards(slate).length || options.openOn || options.made || !(canvas?.width > 1) || !(canvas?.height > 1)) return null
  const notes = notesOf(slate)
  const sizes = notes.filter((note) => note.letter).map((note) => note.letter)
  if (sizes.length < FEW) return null
  const left = Math.min(...notes.map((n) => n.x)) - MARGIN, top = Math.min(...notes.map((n) => n.y)) - MARGIN
  const wide = Math.max(...notes.map((n) => n.x + n.width)) + MARGIN - left, high = Math.max(...notes.map((n) => n.y + n.height)) + MARGIN - top
  const letter = middle(sizes)
  if (letter * Math.min(1, canvas.width / wide, canvas.height / high) >= READABLE_LETTER) return null
  const see = (x, y, width) => ({ x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(Math.max((width * canvas.height) / canvas.width, top + high - y)) })
  const widest = (canvas.width * letter) / READABLE_LETTER, near = Math.max(canvas.width, (canvas.width * letter) / START_LETTER)
  const root = rootOf(notes), title = titleOf(notes, letter, top)
  // a mind map: its middle and all the notes round it, while those can be read
  if (root && title === null) {
    const ring = notes.filter((n) => n.letter && root.lines.some((line) => line?.childId === n.id))
    const seen = [root, ...ring], x0 = Math.min(...seen.map((n) => n.x)), x1 = Math.max(...seen.map((n) => n.x + n.width)), y0 = Math.min(...seen.map((n) => n.y)), y1 = Math.max(...seen.map((n) => n.y + n.height))
    const least = Math.min(root.letter || letter, ...ring.map((n) => n.letter))
    const all = Math.max(x1 - x0 + 2 * EDGE, ((y1 - y0 + 2 * EDGE) * canvas.width) / canvas.height)
    const width = Math.max(Math.min(wide, near), Math.min(all, (canvas.width * least) / READABLE_LETTER))
    const height = (width * canvas.height) / canvas.width
    const whole = all <= width, cx = whole ? (x0 + x1) / 2 : root.x + root.width / 2, cy = whole ? (y0 + y1) / 2 : root.y + root.height / 2
    // (never further past the slate's own edges than it has to)
    const along = (at, size, from, room) => (size > room ? from + room / 2 - size / 2 : clamp(at - size / 2, from, from + room - size))
    return see(along(cx, width, left, wide), along(cy, height, top, high), width)
  }
  // the whole width, from the top, while that can be read
  if (letter * (canvas.width / wide) >= READABLE_LETTER) {
    const width = Math.max(wide, canvas.width)
    return see(left + wide / 2 - width / 2, top, width)
  }
  // else its beginning: as near as its letters are good to read, further out where that shows its whole title
  const from = left + MARGIN - EDGE
  const width = Math.max(near, Math.min(widest, title === null ? 0 : title - from + EDGE))
  return see(from, top + MARGIN - EDGE, width)
}
