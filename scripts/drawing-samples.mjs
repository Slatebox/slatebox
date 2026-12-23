// Drawings for the tests of how much a drawing comes to: each uses its words or its path several times.
import { LETTERS } from '../web/app/imports/api/common/svg-parts.mjs'

const svg = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 90">${inner}</svg>`
const TIMES = 100
// The letters that come to the 50,000 parts any drawing may draw.
export const MOST_LETTERS = 50_000 * LETTERS
const uses = (of = 's') => `<use href="#${of}"/>`.repeat(TIMES)
const words = (share) => 'word '.repeat(Math.round((share * MOST_LETTERS) / TIMES / 5))
const line = (share) => `M0 0${'h1v1'.repeat(Math.round((share * MOST_LETTERS) / TIMES / 4))}`

/** share: how much of that it draws again. */
export const usedAgain = (share) => svg(`<text id="s" y="9">${words(share)}</text>${uses()}`)
/** The same with 1.2 of it: more than a slate draws at once; and with 0.8: taken. */
export const OVER = usedAgain(1.2)
export const UNDER = usedAgain(0.8)

/** The ways a drawing uses a part of itself again. */
export const WAYS = {
  words: usedAgain,
  'a path': (share) => svg(`<path id="s" d="${line(share)}"/>${uses()}`),
  'a path in a style': (share) => svg(`<path id="s" style="d:path('${line(share)}')"/>${uses()}`),
  'words in a symbol': (share) => svg(`<symbol id="s"><text y="9">${words(share)}</text></symbol>${uses()}`),
  // (both the text and its path hold the words)
  'words on a path': (share) => svg(`<path id="l" d="M0 0h9"/><text id="s"><textPath href="#l">${words(share / 2)}</textPath></text>${uses()}`),
  'a group in a group': (share) => svg(`<g id="t"><text y="9">${words(share / 10)}</text></g><g id="s">${'<use href="#t"/>'.repeat(10)}</g>${uses()}`),
  'a pattern': (share) => svg(`<pattern id="p" width="9" height="9">${`<path d="${line(share)}"/>`}</pattern>${'<rect width="9" height="9" fill="url(#p)"/>'.repeat(TIMES)}`),
  'a pattern its group is painted with': (share) => svg(`<pattern id="p" width="9" height="9"><path d="${line(share)}"/></pattern>${`<g fill="url(#p)">${'<rect width="9" height="9"/>'.repeat(10)}</g>`.repeat(TIMES / 10)}`),
  'a mask': (share) => svg(`<mask id="m"><text y="9">${words(share)}</text></mask>${'<rect width="9" height="9" mask="url(#m)"/>'.repeat(TIMES)}`),
  'a clip': (share) => svg(`<clipPath id="c"><path d="${line(share)}"/></clipPath>${'<rect width="9" height="9" clip-path="url(#c)"/>'.repeat(TIMES)}`),
}
