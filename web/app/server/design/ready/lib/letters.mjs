// Where the ink of a line of words really is, from its letters' outlines: how far down a "y" hangs and how high an "h" or an "É"
// stands, column by column. A line's height alone does not say whether two lines touch: "Maya" over "Theo" does, "Mara" over "Anna"
// does not. flow.mjs sets lines and blocks apart by this, check.mjs looks a finished page over with it. Pure but for the font files.
import { noteFont } from '../../../common/note-fonts.mjs'
import { pathRings } from '../../../../imports/api/common/design/svg-points.mjs'

/** Columns to an em: a hair narrower than the stem of an "l". */
const COLS = 28
/** The least room between two lines' ink, in ems: less looks like a slip of the press. */
export const CLEAR = 0.045
const kept = new Map(), MOST = 800
/** A line as the page shows it → { first, up, down }: the highest and the lowest ink over each column from `first` on, in ems, y down from the baseline; NaN where there is none. high, low: of the whole line. */
export function inkOf(f, line) {
  const text = f.caps ? line.toUpperCase() : line, key = `${f.family}/${f.weight}/${Boolean(f.italic)}/${f.spacing || 0}|${text}`
  if (kept.has(key)) return kept.get(key)
  let rings = []
  try { rings = pathRings(noteFont({ family: f.family, weight: f.weight, italic: Boolean(f.italic) }).draw(text, 0, 0, 100, f.spacing || 0).d, 5) } catch { /* letters the font lacks: check.mjs says so by itself */ }
  const xs = rings.flatMap((ring) => ring.map(([x]) => x)), column = (x) => Math.floor((x / 100) * COLS), first = xs.length ? column(xs.reduce((a, b) => Math.min(a, b))) : 0, many = xs.length ? column(xs.reduce((a, b) => Math.max(a, b))) - first + 1 : 0
  const up = new Float32Array(many).fill(NaN), down = new Float32Array(many).fill(NaN), put = (col, y) => { const n = col - first; if (n < 0 || n >= many) return; if (!(up[n] <= y)) up[n] = y; if (!(down[n] >= y)) down[n] = y }
  let high = 0, low = 0
  for (const ring of rings) for (let i = 0; i < ring.length; i += 1) {
    const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % ring.length], from = column(Math.min(ax, bx)), to = column(Math.max(ax, bx))
    high = Math.min(high, ay / 100); low = Math.max(low, ay / 100)
    if (from === to) { put(from, ay / 100); put(from, by / 100); continue }
    for (let col = from; col <= to; col += 1) for (const edge of [col, col + 1]) { const x = Math.min(Math.max((edge / COLS) * 100, Math.min(ax, bx)), Math.max(ax, bx)); put(col, (ay + ((by - ay) * (x - ax)) / (bx - ax)) / 100) }
  }
  const made = { first, up, down, high, low }
  if (kept.size >= MOST) kept.delete(kept.keys().next().value)
  kept.set(key, made)
  return made
}
const spans = new Map()
/** How high the highest and how low the lowest letter of a line reaches, in ems, from the letters one by one: quick, for a page that is still being set. → [high (below none: 0), low] */
export function reachOf(f, line) {
  const key = `${f.family}/${f.weight}/${Boolean(f.italic)}/${Boolean(f.caps)}|${line}`
  if (!reaches.has(key)) { if (reaches.size > 4000) reaches.clear(); reaches.set(key, reaching(f, line)) }
  return reaches.get(key)
}
const reaches = new Map()
function reaching(f, line) {
  const face = `${f.family}/${f.weight}/${Boolean(f.italic)}`
  if (!spans.has(face)) { if (spans.size > 60) spans.clear(); spans.set(face, new Map()) }
  const own = spans.get(face); let high = 0, low = 0
  for (const letter of f.caps ? line.toUpperCase() : line) {
    if (letter === ' ') continue
    if (!own.has(letter)) { if (own.size > 600) own.clear(); let ys = [0]; try { ys = pathRings(noteFont({ family: f.family, weight: f.weight, italic: Boolean(f.italic) }).draw(letter, 0, 0, 100, 0).d, 5).flatMap((ring) => ring.map(([, y]) => y / 100)) } catch { /* as above */ } own.set(letter, [ys.reduce((a, b) => Math.min(a, b), 0), ys.reduce((a, b) => Math.max(a, b), 0)]) }
    const [a, b] = own.get(letter)
    high = Math.min(high, a); low = Math.max(low, b)
  }
  return [high, low]
}
/**
 * The room between the ink of two lines, the upper one's first: { ink, x, y, size } each, x and y where its baseline begins.
 * → units, the least over the columns they share and the ones beside them; Infinity when neither stands over the other. Less than none: they touch.
 */
export function between(a, b) {
  let least = Infinity
  const step = a.size / COLS
  for (let i = 0; i < a.ink.down.length; i += 1) {
    const low = a.ink.down[i], x = a.x + (i + a.ink.first) * step
    if (Number.isNaN(low)) continue
    for (let n = Math.floor(((x - step * 0.4 - b.x) / b.size) * COLS), to = Math.floor(((x + step * 1.4 - b.x) / b.size) * COLS); n <= to; n += 1) {
      const m = n - b.ink.first, top = b.ink.up[m]
      if (top === undefined || Number.isNaN(top)) continue
      // (the upper line's ink over the lower one's: a line that begins under it counts from where it ends)
      const bottom = b.ink.down[m], high = a.ink.up[i]
      if (b.y + bottom * b.size < a.y + high * a.size) continue
      least = Math.min(least, b.y + top * b.size - (a.y + low * a.size))
    }
  }
  return least
}
/** How tall the lines of one text must be set, in ems, so that no two of them touch. x: where each line begins, in ems. */
export function tallFor(f, lines, x) {
  let tall = f.tall
  const reach = lines.map((line) => reachOf(f, line))
  for (let i = 1; i < lines.length; i += 1) {
    // (most lines stand clear whatever their letters are: nothing to look at)
    if (reach[i - 1][1] - reach[i][0] + CLEAR <= f.tall) continue
    const room = between({ ink: inkOf(f, lines[i - 1]), x: x[i - 1], y: 0, size: 1 }, { ink: inkOf(f, lines[i]), x: x[i], y: 10, size: 1 }) - 10 + f.tall
    if (room < CLEAR) tall = Math.max(tall, f.tall + CLEAR - room)
  }
  return Math.ceil(tall * 200) / 200
}
