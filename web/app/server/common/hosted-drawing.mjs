// A slate's SVG for its hosted link (methods/cloudLinks.js), without what is more than a slate can draw at once. Each note
// is counted by itself with the SVG pictures it holds, as a save counts them (plain-stored.mjs): a slate of many ordinary
// notes comes to more than one drawing may. A picture that is still too much without those notes, or that names no notes, is not hosted.
//
// MIT, runs without Meteor (scripts/hosted-drawing.test.mjs).
import { MOST_PARTS, drawingTree } from '../../imports/api/common/drawing-parts.mjs'
import { readExportSvg } from '../../imports/api/common/export-svg-sanitize.mjs'
import { MOST_WORK, drawnParts, drawsTooMuch } from '../../imports/api/common/svg-parts.mjs'
import { budget, heldSvg, treeInSteps } from '../../imports/api/common/svg-pictures.mjs'
import { TOO_MUCH, drawingsLeft } from './plain-stored.mjs'
import { inTurns } from './turns.mjs'

// As much as one save's drawings may have, and their counts may do. (Of a picture only what a count reads is kept: the
// largest a slate sends, 30 MB, has about half of that.)
const MOST = 4
// And the SVG pictures it holds as much as this many of the largest: 3,600 different real drawings take a tenth of it.
const MOST_PICTURES = 16

/** The picture is too much as a whole: nothing is stored, and the one from before stays. */
export class PictureTooMuch extends Error {
  constructor() {
    super('No link was made: this slate is more than a browser can draw in one picture. Nothing was changed.')
    this.code = 'too-much'
  }
}

const isNote = (part) => part.attrs.some(([name]) => name === 'data-node-id')
function notesIn(part, found = []) {
  for (const child of part.children) if (child.attrs) isNote(child) ? found.push(child) : notesIn(child, found)
  return found
}

// What an SVG picture in its own address comes to, [drawn, its own elements] as a save counts it; null for more than a slate
// can draw at once, or one that can't be told.
function* pictureParts(address, left) {
  try {
    const svg = heldSvg(address)
    yield
    const tree = svg === null ? null : yield* treeInSteps(svg, left)
    if (!tree) return svg?.includes('<') ? null : [0, 0]
    yield
    const parts = drawnParts(tree, undefined, left)
    return drawsTooMuch(parts) ? null : parts
  } catch {
    return null
  }
}

// Reads every picture the drawing holds, each once, and notes on each part what its own come to (svg-parts.mjs holds).
function* picturesOf(root) {
  const known = new Map(), one = budget(), left = Object.fromEntries(Object.entries(one).map(([key, most]) => [key, most * MOST_PICTURES]))
  const parts = [root]
  for (const part of parts) {
    for (const child of part.children) if (child.attrs) parts.push(child)
    for (const address of part.pictures ?? []) {
      if (!known.has(address)) {
        const had = Object.fromEntries(Object.entries(one).map(([key, most]) => [key, Math.min(most, left[key])])), its = { ...had }
        const comes = yield* pictureParts(address, its)
        // (what all of them may take ran out, which says nothing of this one)
        if (!comes && Object.keys(one).some((key) => had[key] < one[key])) throw new PictureTooMuch()
        for (const key of Object.keys(one)) left[key] -= had[key] - Math.max(0, its[key])
        known.set(address, comes)
        yield
      }
      part.holds = (part.holds ?? 0) + (known.get(address)?.[0] ?? Infinity)
    }
  }
  // the elements of the different pictures a part holds
  return function own(part, seen = new Set()) {
    let sum = 0
    for (const address of part.pictures ?? []) if (!seen.has(address)) sum += (seen.add(address), known.get(address)?.[1] ?? 0)
    for (const child of part.children) if (child.attrs) sum += own(child, seen)
    return sum
  }
}

function* drawingsOver(svg) {
  const root = yield* drawingTree(svg, MOST * MOST_PARTS, true)
  if (!root) throw new PictureTooMuch()
  const heldBy = yield* picturesOf(root)
  const over = new Set()
  let drawn = 0, left = MOST * MOST_WORK
  for (const note of notesIn(root)) {
    yield
    const work = { left: Math.min(MOST_WORK, left) }, before = work.left
    const [parts, elements] = drawnParts(note, undefined, work)
    left -= before - Math.max(0, work.left)
    // (the whole picture's count ran out, which says nothing of this note)
    if (work.left < 0 && before < MOST_WORK) throw new PictureTooMuch()
    if (drawsTooMuch([parts, elements + heldBy(note)])) over.add(note)
    else drawn += parts
  }
  yield
  // What is around the notes, and what they use of each other, comes to no more than one drawing may.
  const leaveOut = (part) => {
    part.children = part.children.filter((child) => !over.has(child))
    for (const child of part.children) if (child.attrs) leaveOut(child)
  }
  if (over.size) leaveOut(root)
  const [all, own] = drawnParts(root, undefined, { left: MOST * MOST_WORK })
  if (!(all - drawn <= 5e4 + (own + heldBy(root)) * 5)) throw new PictureTooMuch()
  return [...over]
}

/** { svg, left }: the picture as the reader writes it, and what was left out of it, in words (undefined when nothing was). Throws PictureTooMuch. */
export async function hostedDrawing(input) {
  const { svg } = await inTurns(readExportSvg(input))
  const over = await inTurns(drawingsOver(svg))
  if (!over.length) return { svg }
  let kept = '', at = 0
  for (const note of over) {
    kept += svg.slice(at, note.at)
    at = note.end
  }
  const { message } = drawingsLeft({ left: new Map(over.map((_, i) => [i, TOO_MUCH])), unstyled: new Set() })
  return { svg: kept + svg.slice(at), left: message }
}
