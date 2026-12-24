// A picture whose drawings are more than the renderer draws in time (soft shadows on large notes, very
// dense curves) is drawn again at a smaller size, then with the heaviest of them left out, then with none:
// the person gets the slate and is told, instead of a failure that trying again would only repeat.
import { boxesMeet } from '../../imports/api/common/export-layout.mjs'
import { turnedBounds } from './slate-export-svg.mjs'

// What is kept of the drawings, by weight, each time drawing them ran out of time.
const KEEP = [0.25, 0]
// A drawing again has at most this long: the first try has had its whole time.
export const AGAIN_MS = 8 * 1000

/** How much a drawing asks of the renderer: its letters, and each filter for every point of its note. */
const weightOf = (node) => node.drawing.length + (node.drawing.match(/<fe[A-Z]/g)?.length || 0) * node.w * node.h * 0.08

/** The picture with its lightest drawings, up to `share` of the weight of them all. */
export function lighterPicture(picture, share) {
  const drawn = picture.nodes.filter((node) => node.drawing).map((node) => ({ node, weight: weightOf(node) })).sort((a, b) => a.weight - b.weight)
  let room = drawn.reduce((sum, { weight }) => sum + weight, 0) * share
  const gone = new Set()
  for (const { node, weight } of drawn) {
    room -= weight
    if (room < 0) gone.add(node)
  }
  return { left: gone.size, picture: { ...picture, nodes: picture.nodes.map((node) => (gone.has(node) ? { ...node, drawing: undefined } : node)) } }
}

/**
 * Draws a picture's pages: `await draw(fn, frame)` calls fn(picture, { again, small }), and calls it again when
 * the renderer ran out of time (code 'timeout'): first with small set (smaller: the caller can draw it at a
 * smaller size), then, on a page that holds a drawing, with a lighter picture. again: AGAIN_MS then, else null. The
 * pages after it are drawn that way too, so one file waits once.
 * small: whether it came to that. warnings(): the drawings left out, in plain words.
 */
export function lighterWhenSlow(picture, { smaller = false } = {}) {
  const keep = [...KEEP]
  let shown = picture
  let left = 0
  let small = false
  return {
    get small() {
      return small
    },
    /** How many drawings are left out so far. */
    get left() {
      return left
    },
    async draw(fn, frame = null) {
      for (;;) {
        try {
          return await fn(shown, { again: small || left ? AGAIN_MS : null, small })
        } catch (error) {
          const here = shown.nodes.some((node) => node.drawing && (!frame || boxesMeet(turnedBounds(node), frame, 0)))
          if (error?.code !== 'timeout') throw error
          // words alone can take too long too: a smaller size is tried for them as well
          if (smaller && !small) {
            small = true
            continue
          }
          if (!here || !keep.length) throw error
          const lighter = lighterPicture(shown, keep.shift())
          shown = lighter.picture
          left += lighter.left
        }
      }
    },
    warnings: () => (left ? [`${left === 1 ? '1 drawing is' : `${left} drawings are`} left out: with ${left === 1 ? 'it' : 'them'} the file takes too long to draw. Download from the slate in Slatebox to keep ${left === 1 ? 'it' : 'them all'}.`] : []),
  }
}
