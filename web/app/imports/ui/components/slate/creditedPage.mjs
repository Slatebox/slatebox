// A page of a presentation's file (PDF, PowerPoint, the slides sent to another app) with the credit of its pictures under it: the words
// the stage shows (picture-credit.mjs stepCredit), all of them, in as many rows as they need. The step's own picture is made as much
// smaller as the rows take, so the credit lies over nothing. Drawn into the page, in the page's own letters, so no program leaves it out.

import { creditRows, stepCredit } from '../../../api/common/picture-credit.mjs'

/** What a page of this step says of its pictures, or ''. step: a deck's (presentationBake.mjs credits). */
export const sourcesOf = (step) => stepCredit(step?.credits)

/** The credit's letters: this part of the page's height (about 11 points on a slide). */
const LETTERS = 0.02
const ROW = 1.3

// The color most of the picture's edge has: the page goes on in it around the smaller picture. (A star or a note at the edge is not in it:
// their mean was a shade off a dark ground, a band to see.)
function edgeColor(ink, width, height) {
  const counts = [0, 1, 2].map(() => new Uint32Array(256))
  let count = 0
  for (const [x, y, w, h] of [[0, 0, width, 1], [0, height - 1, width, 1], [0, 0, 1, height], [width - 1, 0, 1, height]]) {
    const { data } = ink.getImageData(x, y, w, h)
    for (let i = 0; i < data.length; i += 4) { counts[0][data[i]] += 1; counts[1][data[i + 1]] += 1; counts[2][data[i + 2]] += 1; count += 1 }
  }
  return counts.map((of) => { let at = 0; for (let seen = of[0]; seen * 2 < count; seen += of[at]) at += 1; return at })
}
const channel = (value) => { const part = value / 255; return part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4 }
/** Black or white letters, whichever is read better on this color. */
export const lettersOn = (rgb) => (0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]) > 0.179 ? '#000000' : '#ffffff')

/** How a page's picture goes above its credit: its width and height are `part` of what they were, and it begins at `y`. What stood below `top`
 *  (the words over a page, export-words.mjs, end there) still does. All but `part` in the page's pixels. */
export function pictureAbove(height, foot, top = 0) {
  const part = (height - top - foot) / (height - top)
  return { part, y: top * (1 - part) }
}

/** png: the step's page; top: the part of its height that words over it take; size: [width, height] of its page in points. → { png: the page with the credit under it, foot: the part of its height
 *  the credit takes, place: where the step's own picture stands now, says: the credit's rows as words of the page (pdf-words.mjs), both in points }; no credit: { png: the page as it was, foot: 0 }. */
export async function creditedPage(png, credit, { top = 0, size: [wide, tall] }) {
  if (!credit) return { png, foot: 0 }
  const picture = await createImageBitmap(new Blob([png], { type: 'image/png' }))
  const { width, height } = picture
  const canvas = document.createElement('canvas')
  Object.assign(canvas, { width, height })
  const ink = canvas.getContext('2d')
  ink.fillStyle = '#ffffff'
  ink.fillRect(0, 0, width, height)
  ink.drawImage(picture, 0, 0)
  const ground = edgeColor(ink, width, height)
  const size = Math.max(1, height * LETTERS)
  const font = `500 ${size}px Manrope, system-ui, sans-serif`
  await document.fonts?.load?.(font, credit).catch(() => {})
  ink.font = font
  const rows = creditRows(credit, width - 4 * size, (text) => ink.measureText(text).width)
  const foot = Math.min(height * 0.5, Math.ceil((rows.length * ROW + 1.2) * size))
  const { part, y } = pictureAbove(height, foot, height * top)
  ink.fillStyle = `rgb(${ground.join(',')})`
  ink.fillRect(0, 0, width, height)
  ink.imageSmoothingQuality = 'high'
  ink.drawImage(picture, (width - width * part) / 2, y, width * part, height * part)
  picture.close?.()
  ink.fillStyle = lettersOn(ground)
  ink.textAlign = 'center'
  ink.textBaseline = 'middle'
  const middle = (at) => height - foot + (0.6 + (at + 0.5) * ROW) * size
  rows.forEach((row, at) => ink.fillText(row, width / 2, middle(at)))
  const across = wide / width, down = tall / height
  const says = rows.map((text, at) => { const long = Math.min(width, ink.measureText(text).width); return { text, x: ((width - long) / 2) * across, y: (middle(at) - (ROW * size) / 2) * down, width: long * across, height: ROW * size * down, size: size * down } })
  const blob = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/png') })
  if (!blob?.size) throw new Error('The credit of this step\'s pictures could not be drawn.')
  return { png: new Uint8Array(await blob.arrayBuffer()), foot: foot / height, says, place: { x: ((width - width * part) / 2) * across, y: y * down, width: width * part * across, height: height * part * down } }
}
