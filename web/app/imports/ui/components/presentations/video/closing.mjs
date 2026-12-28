// What a film has over its pictures: the words said of a step, where they do not stand on the slate, and the closing picture.
// Drawn with a canvas's own pen, in the app's faces, at the film's own size.
import { linesIn } from './paint.mjs'

const FACE = '"Manrope", system-ui, sans-serif'
/** The mark's five blocks (public/brand/slatebox.svg), [x, y, width, height] in a box of 50 x 46 round 0, 0. */
const MARK = [[1.6, 15.37, 14.89, 7.45], [-16.49, -18.03, 14.89, 7.45], [1.6, -2.61, 14.89, 14.9], [-25, -7.39, 23.4, 21.27], [1.6, -22.82, 23.4, 17.02]]
const GOLD = '#fbcc88', PINE = '#17251f', CREAM = '#fffef8', SAGE = '#bdcdbd'
export const CLOSING_WORDS = Object.freeze(['Made with Slatebox', 'slatebox.com'])
/** Of such words: a line's height and the air round them, in their size; and how much larger the large ones are. */
const LINE = 1.32, PAD = 0.62, LARGE = 1.5
const ease = (u) => { const c = Math.min(1, Math.max(0, u)); return c * c * (3 - 2 * c) }

/** The faces are there before the first picture needs them. */
export const facesReady = (doc = document) => Promise.all([`700 40px ${FACE}`, `800 40px ${FACE}`, `600 20px ${FACE}`].map((face) => doc.fonts.load(face, CLOSING_WORDS[0]).catch(() => []))).then(() => {})

/**
 * Words over the picture, on a panel of their own. page: { w, h }, scale: pixels to one of the page's; on 0..1: how much of them is
 * there: they come and go as a whole, the panel never before its words (a still of any second shows a whole sentence or none);
 * foot: how far from the page's lower edge they end (the places that show tall films lay their own buttons over it)
 */
export function writeSaid(pen, text, { page: { w, h }, scale, on = 1, foot, large = false }) {
  if (!text || on <= 0) return
  const size = sizeOfSaid({ w, h }, large), pad = size * PAD
  pen.save(); pen.setTransform(scale, 0, 0, scale, 0, 0); pen.globalAlpha = 1
  pen.textAlign = 'center'; pen.textBaseline = 'middle'
  const { lines, high } = linesOfSaid(pen, text, { w, h }, large), wide = Math.max(...lines.map((line) => pen.measureText(line).width)) + 2 * pad, top = h - foot - high
  if (large) { largeWords(pen, lines, { size, x: w / 2, y: (k) => top + pad * 0.55 + size * LINE * (k + 0.5) + size * 0.04, on: ease(on) }); pen.restore(); return }
  pen.globalAlpha = ease(on); pen.fillStyle = 'rgba(16, 26, 22, .84)'; pen.beginPath(); pen.roundRect((w - wide) / 2, top, wide, high, size * 0.55); pen.fill()
  pen.globalAlpha = ease(Math.min(1, on * 1.6)); pen.fillStyle = CREAM
  lines.forEach((line, k) => pen.fillText(line, w / 2, top + pad * 0.55 + size * LINE * (k + 0.5) + size * 0.04))
  pen.restore()
}
/** Large ones have no panel: light, with a dark edge, they are read on any picture. */
function largeWords(pen, lines, { size, x, y, on }) {
  pen.globalAlpha = on; pen.lineJoin = 'round'; pen.lineWidth = size * 0.2; pen.strokeStyle = 'rgba(16, 26, 22, .92)'; pen.shadowColor = 'rgba(16, 26, 22, .45)'; pen.shadowBlur = size * 0.5
  lines.forEach((line, k) => pen.strokeText(line, x, y(k)))
  pen.shadowColor = 'transparent'; pen.fillStyle = CREAM
  lines.forEach((line, k) => pen.fillText(line, x, y(k)))
}
/** Such words, laid out: their lines and how high all of it is. */
function linesOfSaid(pen, text, { w, h }, large = false) {
  const size = sizeOfSaid({ w, h }, large), pad = size * PAD
  pen.font = `${large ? 800 : 600} ${size}px ${FACE}`
  const lines = evenLines(pen, text, w * (w > h ? 0.72 : 0.86) - (large ? 0 : 2 * pad))
  return { lines, size, high: lines.length * size * LINE + pad * 1.1 }
}
export const heightOfSaid = (pen, text, page, large = false) => (text ? linesOfSaid(pen, text, page, large).high : 0)
/** How much of a step's words is there at `second` (writeSaid's `on`): all of them before the camera has landed (`to`), from the first picture on the film's first step, and gone as the next one begins (`next`). */
export const saidOn = (second, { to, next = Infinity, first = false }) => Math.min(1, first ? 1 : Math.max(0, (second - to + 0.4) / 0.25), Math.max(0, (next - second + 0.05) / 0.2))
export const sizeOfSaid = ({ w, h }, large = false) => (w > h ? h * 0.042 : w * 0.05) * (large ? LARGE : 1)
/** As few lines as it takes, and those as even as they get: no single word on the last one. */
export function evenLines(pen, text, most) {
  const lines = linesIn(pen, text, most)
  if (lines.length < 2) return lines
  let [least, enough] = [0, most]
  for (let k = 0; k < 12; k += 1) { const middle = (least + enough) / 2; if (linesIn(pen, text, middle).length > lines.length) least = middle; else enough = middle }
  const even = linesIn(pen, text, enough)
  return even.length === lines.length ? even : lines
}
/** How much of the foot such words take, for the camera to keep clear of. */
export function roomForSaid(pen, texts, page, foot, large = false) {
  const most = Math.max(0, ...texts.map((text) => heightOfSaid(pen, text, page, large)))
  return most ? foot + most + airOfSaid(page, large) : 0
}

/** Between them and what the step shows. */
export const airOfSaid = (page, large = false) => sizeOfSaid(page, large) * 0.7

/** The mark, small, over a film that has no closing picture: at its upper left, beside where the apps' own words begin. */
export function markOver(pen, { page: { w }, scale, top }) {
  const size = 20, x = w * 0.05 + size / 2, y = top - 8 - size / 2
  pen.save(); pen.setTransform(scale, 0, 0, scale, 0, 0); pen.globalAlpha = 1
  pen.fillStyle = 'rgba(23, 37, 31, .86)'; pen.beginPath(); pen.roundRect(x - size * 0.8, y - size * 0.8, size * 1.6, size * 1.6, size * 0.42); pen.fill()
  pen.fillStyle = GOLD
  MARK.forEach(([a, b, c, d]) => pen.fillRect(x + (a * size) / 50, y + (b * size) / 50, (c * size) / 50, (d * size) / 50))
  pen.restore()
}

/** The closing picture over the last one. u: seconds since it began. */
export function closeOver(pen, u, { width, height }) {
  if (u <= 0) return
  const k = Math.min(width, height), rise = (from, long = 0.6) => ease((u - from) / long)
  pen.save(); pen.setTransform(1, 0, 0, 1, 0, 0)
  pen.globalAlpha = rise(0, 0.45); pen.fillStyle = PINE; pen.fillRect(0, 0, width, height)
  const tall = height > width, mark = k * 0.2, middle = height * (tall ? 0.45 : 0.44)
  pen.fillStyle = GOLD
  // (its blocks come together, one after the other)
  MARK.forEach(([x, y, w, h], i) => {
    const s = rise(0.12 + i * 0.07, 0.55), by = mark / 50, off = (1 - s) * 14
    pen.globalAlpha = s; pen.fillRect(width / 2 + (x + Math.sign(x) * off) * by, middle - mark * 0.62 + (y + Math.sign(y) * off * 0.6) * by, w * by, h * by)
  })
  pen.textAlign = 'center'; pen.textBaseline = 'alphabetic'
  const big = k * 0.062, small = k * 0.034, lift = (s) => (1 - s) * k * 0.018, first = rise(0.45), second = rise(0.62)
  pen.fillStyle = CREAM; pen.globalAlpha = first; pen.font = `700 ${big}px ${FACE}`; pen.letterSpacing = `${-0.025 * big}px`
  pen.fillText(CLOSING_WORDS[0], width / 2, middle + k * 0.115 + lift(first))
  pen.fillStyle = SAGE; pen.globalAlpha = second; pen.font = `600 ${small}px ${FACE}`; pen.letterSpacing = '0px'
  pen.fillText(CLOSING_WORDS[1], width / 2, middle + k * 0.178 + lift(second))
  pen.restore()
}
