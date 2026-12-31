// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// A picture of a thing we have no drawing of ("with a picture of a submarine", picture-of.mjs), drawn by the model for one request and
// used like any of ours (things/index.mjs): its colors are letters, so a template sets it in the colors of the page. Its page keeps it with
// it (the record's `pictured`), and it is laid out again from there.
//
// It is asked for twice at the most. An answer that can't be read, is too small, too large or cut off, or in which somebody who knows nothing of the
// request sees another thing, is none. A page without a picture and one plain sentence about it is better than a wrong one.
import { askDrawing, askSame, askStranger, readSame, readSeen, said } from './asks.mjs'
import { artNote, DrawingRefused, drawingParts, readDrawing, svgIn } from './drawing.mjs'
import { drawingWrong, namedIt } from './look.mjs'
import { BARE } from './picture-of.mjs'
import { keepThing } from './things/index.mjs'
import { drawnThing } from '../../imports/api/common/design/take-names.mjs'

const SIDE = 240, PAGE = Object.freeze({ width: SIDE, height: SIDE }), INSET = 12
/** The most its marks may be: a template sets a thing several times on one page. */
const LONGEST = 9000
// a design's colors to draw it in, each far from the others, and the letter each becomes (things/pen.mjs)
const COLORS = Object.freeze({ page: '#fff8ea', words: '#1d2433', main: '#2b62b8', second: '#3f8f5a', loud: '#f2b632' })
const LETTER = { main: 'A', second: 'B', loud: 'L', words: 'D', page: 'C' }, TONE = { '-dark': '-', '-light': '+' }
const lettered = (marks) => marks.replace(/\b(fill|stroke)="#[0-9a-f]{3,8}" data-sb-token-\1="([a-z]+)(-dark|-light)?"/gi, (_, key, slot, tone) => `${key}="${LETTER[slot] ?? 'A'}${TONE[tone] ?? ''}"`)
const n1 = (n) => Math.round(n * 10) / 10

/** What the model is asked: its usual drawing request, for a page with no word on it. */
export const askThing = ({ what, retry = null, maxTokens }) => askDrawing({
  known: { viewBox: `0 0 ${SIDE} ${SIDE}`, idea: `One clear picture of ${what}, by itself: no ground, no sky and nothing around it.`, picture: what, touch: '', leaveEmpty: '', artBox: [INSET, INSET, SIDE - 2 * INSET, SIDE - 2 * INSET], runsOff: '', wordBoxes: [], colors: { ...COLORS } },
  task: 'rough', retry, maxTokens,
})

/** A drawing the model made as a thing: { w, h, marks, says, notes } (notes: the picture somebody looks at), or it is refused. */
export function thingFrom(answer, what) {
  const drawing = readDrawing(svgIn(answer), PAGE)
  // (whatever it put behind the thing is not the thing)
  const { parts } = drawingParts({ ...drawing, groups: { ...drawing.groups, back: drawing.groups.main.length ? [] : drawing.groups.back } }, COLORS, PAGE)
  const x = Math.min(...parts.map(({ box }) => box.x)), y = Math.min(...parts.map(({ box }) => box.y)), w = Math.max(...parts.map(({ box }) => box.x + box.w)) - x, h = Math.max(...parts.map(({ box }) => box.y + box.h)) - y
  if (Math.max(w, h) < SIDE * 0.45 || Math.min(w, h) < SIDE * 0.08) throw new DrawingRefused('small', 'it is much too small: fill artBox with it')
  const marks = `<g transform="translate(${n1(-x)} ${n1(-y)})">${parts.map((part) => lettered(part.marks)).join('')}</g>`
  if (marks.length > LONGEST) throw new DrawingRefused('too-large', 'it has far too many shapes: at most 40, with few points')
  const says = what.replace(BARE, '').replace(/[<>&"]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)
  return { w: Math.round(w), h: Math.round(h), marks, says: says[0].toUpperCase() + says.slice(1), notes: [{ kind: 'add_nodes', count: 1, ids: ['page'], shape: 'rectangle', text: '', x: 0, y: 0, width: SIDE, height: SIDE, style: { backgroundColor: COLORS.page, borderWidth: 0 } }, ...parts.map((part, i) => artNote(part, `part${i}`))] }
}

/**
 * Draws it. ask(step, name, request): one call inside the run's money and time, null when there is none; png(notes, page): its picture, or null.
 * → { key, w, h, marks, says } (kept, to be used by its key) or null.
 */
export async function drawThing({ ask, png, looks = true, log = [] }, { what, maxTokens, lookTokens }) {
  let retry = null
  for (let turn = 0; turn < 2; turn += 1) {
    const answer = await ask('draw', turn ? 'the picture again' : 'the picture', askThing({ what, retry, maxTokens }))
    if (!answer) { retry = { problem: 'there was no whole drawing in it' }; continue }
    let made
    try { made = thingFrom(said(answer), what) } catch (error) {
      if (!(error instanceof DrawingRefused)) throw error
      log.push({ step: 'draw', name: 'refused', why: error.code }); retry = { problem: error.message }
      continue
    }
    const { notes, ...thing } = made, picture = looks ? await png(notes, PAGE) : null
    const answered = picture && await ask('look', 'stranger', askStranger({ png: picture, maxTokens: lookTokens })), seen = answered ? readSeen(answered) : null
    if (seen) {
      // (nothing seen where something was drawn is no picture of it either)
      const nothing = seen.known === 'nothing' || !seen.drawn
      let same = nothing ? false : namedIt(seen.drawn, drawnThing(what))
      if (same === null && !drawingWrong(seen)) { const told = await ask('look', 'the same thing', askSame({ meant: what, seen: seen.drawn, maxTokens: lookTokens })); same = told ? readSame(told) : null }
      const wrong = nothing ? 'nothing can be seen in it' : drawingWrong(seen, same)
      if (wrong) { log.push({ step: 'look', name: 'drawing dropped', why: wrong }); retry = { problem: `somebody who looked at it said: ${wrong}` }; continue }
    }
    return { key: keepThing(thing), ...thing }
  }
  return null
}
