// A slate's SVG for its hosted link (methods/cloudLinks.js), without what is more than a slate can draw at once. Each note
// is counted by itself, as a save counts its drawing (plain-stored.mjs): a slate of many ordinary notes comes to more than
// one drawing may. A file that names no notes is one drawing.
//
// MIT, runs without Meteor (scripts/hosted-drawing.test.mjs).
import { MOST_PARTS, drawingTree, roughParts } from '../../imports/api/common/drawing-parts.mjs'
import { readExportSvg } from '../../imports/api/common/export-svg-sanitize.mjs'
import { MOST_WORK, drawnParts, drawsTooMuch } from '../../imports/api/common/svg-parts.mjs'
import { TOO_MUCH, drawingsLeft } from './plain-stored.mjs'
import { inTurns } from './turns.mjs'

// As much as one save's drawings may have, and their counts may do.
const MOST = 4

const isNote = (part) => part.attrs.some(([name]) => name === 'data-node-id')
function notesIn(part, found = []) {
  for (const child of part.children) if (child.attrs) isNote(child) ? found.push(child) : notesIn(child, found)
  return found
}

function* drawingsOver(svg) {
  const most = MOST * MOST_PARTS
  const root = roughParts(svg, most) > most ? null : yield* drawingTree(svg, most)
  if (!root) return null
  const over = new Set()
  let drawn = 0, left = MOST * MOST_WORK
  for (const note of notesIn(root)) {
    yield
    const work = { left: Math.min(MOST_WORK, left) }, before = work.left
    const parts = drawnParts(note, undefined, work)
    left -= before - Math.max(0, work.left)
    if (drawsTooMuch(parts)) over.add(note)
    else drawn += parts[0]
  }
  yield
  // What is around the notes, and what they use of each other, comes to no more than one drawing may.
  const without = (part) => ({ ...part, children: part.children.flatMap((child) => (over.has(child) ? [] : child.attrs ? [without(child)] : [child])) })
  const [all, own] = drawnParts(without(root), undefined, { left: MOST * MOST_WORK })
  return all - drawn <= 5e4 + own * 5 ? [...over] : null
}

/** { svg, left }: the drawing as the reader writes it, and what was left out of it, in words (undefined when nothing was). */
export async function hostedDrawing(input) {
  const { svg } = await inTurns(readExportSvg(input))
  const over = await inTurns(drawingsOver(svg))
  if (over && !over.length) return { svg }
  let kept = '', at = 0
  for (const note of over ?? []) {
    kept += svg.slice(at, note.at)
    at = note.end
  }
  // (one that is too much as a whole keeps only its size)
  const whole = over ? kept + svg.slice(at) : `${/^[^]*?<svg[^>]*>/.exec(svg)[0].replace(/\/>$/, '>')}</svg>`
  const { message } = drawingsLeft({ left: new Map((over ?? [0]).map((_, i) => [i, TOO_MUCH])), unstyled: new Set() })
  return { svg: whole, left: message }
}
