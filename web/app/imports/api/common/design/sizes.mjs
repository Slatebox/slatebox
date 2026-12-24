// Every size a page can have, said once: the size list in the page's bar and in Add > Page, the page a kind of design starts
// with (make/list.mjs `page`), and what is stored on the page's note (slateboxjs src/design/types.ts PageSize, less its v).
// bleed: how far a printed page's picture runs past its edge, for a print shop to trim; margin: the edge kept quiet.
const size = (id, name, group, w, h, unit, more = {}) => Object.freeze({ id, name, group, w, h, unit, ...(unit !== 'px' && { bleed: unit === 'mm' ? 3 : 0.125, margin: unit === 'mm' ? 6 : 0.25 }), ...more })
export const SIZE_GROUPS = Object.freeze([['screen', 'To post'], ['paper', 'To print'], ['small', 'Small and folded']].map(([id, label]) => Object.freeze({ id, label })))
export const SIZES = Object.freeze([
  size('post', 'Post', 'screen', 1080, 1350, 'px'),
  size('square', 'Square', 'screen', 1080, 1080, 'px'),
  size('story', 'Story', 'screen', 1080, 1920, 'px', { safe: 'story' }),
  size('wide', 'Wide picture', 'screen', 1920, 1080, 'px'),
  size('banner', 'Banner', 'screen', 1920, 640, 'px'),
  size('letter', 'Letter', 'paper', 8.5, 11, 'in'),
  size('letter-wide', 'Letter, wide', 'paper', 11, 8.5, 'in'),
  size('a4', 'A4', 'paper', 210, 297, 'mm'),
  size('a3', 'A3', 'paper', 297, 420, 'mm'),
  size('poster-18x24', 'Poster', 'paper', 18, 24, 'in', { margin: 0.75 }),
  size('invitation-5x7', 'Invitation', 'small', 5, 7, 'in'),
  size('card-5x7', 'Card', 'small', 5, 7, 'in'),
  size('a5', 'A5', 'small', 148, 210, 'mm'),
  size('a6', 'A6', 'small', 105, 148, 'mm'),
  size('postcard', 'Postcard', 'small', 6, 4, 'in'),
  size('business-card-us', 'Business card, US', 'small', 3.5, 2, 'in', { margin: 0.125 }),
  size('business-card-eu', 'Business card, Europe', 'small', 85, 55, 'mm', { margin: 4 }),
  size('ticket', 'Ticket', 'small', 5.5, 2, 'in'),
  size('badge', 'Badge', 'small', 4, 3, 'in'),
  size('label', 'Label', 'small', 3, 2, 'in'),
  size('sticker', 'Sticker', 'small', 3, 3, 'in'),
  size('bookmark', 'Bookmark', 'small', 2, 6, 'in'),
  size('door-hanger', 'Door hanger', 'small', 4.25, 11, 'in'),
  size('booklet', 'Booklet page', 'small', 5.5, 8.5, 'in'),
  size('photo-8x8', 'Photo page', 'small', 8, 8, 'in'),
])
export const sizeOf = (id) => SIZES.find((one) => one.id === id) ?? null
/** What a size writes on a page's note (the plan key `page`). A field the size does not have is taken off. */
export const pageChange = ({ w, h, unit, bleed = null, margin = null, safe = null }) => ({ unit, w, h, bleed, margin, safe })
/** The size a page has, by its numbers: the first of the list with them, or null. */
export const sizeNamed = (page) => (page ? SIZES.find((one) => one.unit === page.unit && one.w === page.w && one.h === page.h) ?? null : null)

const UNIT = { px: 1, in: 96, mm: 96 / 25.4 }
/** Canvas units a size takes: 1 to a pixel, 96 to an inch. The engine's own sum (slateboxjs/design pageBox). */
export const boxOf = ({ w, h, unit }) => ({ width: Math.round(w * UNIT[unit] * 1000) / 1000, height: Math.round(h * UNIT[unit] * 1000) / 1000 })
export const UNIT_NAMES = Object.freeze({ px: 'pixels', in: 'inches', mm: 'millimeters' })
const number = (n) => String(Math.round(n * 1000) / 1000)
/** "5 x 7 in", "1080 x 1350 px". */
export const saidSize = ({ w, h, unit }) => `${number(w)} x ${number(h)} ${unit}`

/** The smallest and largest side a page may have, in its own unit: 2 to 5,000 canvas units, and never less than anyone can use. */
export const sideRange = (unit) => ({ least: { px: 16, in: 0.5, mm: 10 }[unit], most: Math.floor((5000 / UNIT[unit]) * 10) / 10 })
/** A size a person typed: { w, h, unit } or the sentence that says what is wrong. */
export function typedSize({ w, h, unit }) {
  const [width, height] = [w, h].map((n) => Number(String(n ?? '').trim().replace(',', '.')))
  if (!UNIT[unit]) return { problem: 'Choose pixels, inches or millimeters.' }
  const { least, most } = sideRange(unit)
  if (![width, height].every((n) => n >= least && n <= most)) return { problem: `Each side is from ${least} to ${most} ${UNIT_NAMES[unit]}.` }
  const round = (n) => Math.round(n * 1000) / 1000
  const short = Math.min(width, height)
  // a very small page has no room for the usual edges
  return { size: { w: round(width), h: round(height), unit, ...(unit !== 'px' && { bleed: unit === 'mm' ? 3 : 0.125, margin: Math.min(unit === 'mm' ? 6 : 0.25, round(short / 10)) }) } }
}
