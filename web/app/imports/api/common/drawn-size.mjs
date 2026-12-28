// The letters of a note whose size the agent planned. The engine makes a note taller when its words need more room, and the
// next note, planned right below, would cover the last line. So the words are set smaller until they fit the planned height.
import { wrapWords } from '../client/draw-page/wrap-words.mjs'

const LINE = 1.3 // the engine's line height
const LAST = 1.45 // one line as drawn, in the tallest of the served fonts
const SIDE = 14, EDGE = 14 // the room the engine keeps beside and above the words
export const SMALLEST = 12 // smaller than this nobody reads it: then the note may grow

/** measure: the width of a text at letter size 100. Never larger than asked. */
export function fittedSize({ text, size, width, height, measure }) {
  const asked = Number(size) || 16
  if (!String(text ?? '').trim()) return asked
  const fits = (at) => {
    const { lines, scale } = wrapWords(text, Math.max(24, width - SIDE), (part) => (measure(part) * at) / 100)
    return scale === 1 && ((lines.length - 1) * LINE + LAST) * at + EDGE <= height
  }
  let at = asked
  while (at > SMALLEST && !fits(at)) at = Math.max(SMALLEST, Math.min(at - 1, Math.floor(at * 0.96)))
  return at
}

/**
 * The height a note needs when even its smallest letters don't fit the planned one, else null. Only for words: a line drawn
 * of dashes may run over its edge.
 */
export function neededHeight({ text, size, width, height, measure }) {
  if (!/[\p{L}\p{N}]/u.test(text ?? '')) return null
  const { lines } = wrapWords(text, Math.max(24, width - SIDE), (part) => (measure(part) * size) / 100)
  const words = ((lines.length - 1) * LINE + LAST) * size
  return words > height ? Math.ceil(words + EDGE) : null
}

const faces = new Map()
let before = Promise.resolve()

/** Resolves when every note asked about so far has its letters. */
export const allFitted = () => before

/**
 * The same with the page's own fonts, each waited for once, at most a second and a half. Notes get their answer in the order
 * they came, words or none: they are drawn in that order, a background first. → { size, needs } (needs: neededHeight's)
 */
export function fittedInPage({ family, ...note }) {
  const face = `100px ${/[,"']/.test(family) ? family : `"${family}"`}`
  const words = String(note.text ?? '')
  const asked = { size: Number(note.size) || 16, needs: null }
  const answer = before.then(async () => {
    if (!words.trim()) return asked
    if (!faces.has(face)) faces.set(face, Promise.race([document.fonts.load(face, words), new Promise((done) => setTimeout(done, 1500))]).catch(() => {}))
    await faces.get(face)
    const pen = document.createElement('canvas').getContext('2d')
    pen.font = face
    const measure = (part) => pen.measureText(part).width, size = fittedSize({ ...note, measure })
    return { size, needs: neededHeight({ ...note, size, measure }) }
  }).catch(() => asked)
  before = answer.then(() => {})
  return answer
}
