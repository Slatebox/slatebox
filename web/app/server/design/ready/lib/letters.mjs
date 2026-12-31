// Where the ink of a line of words really is, from its letters' outlines: how far down a "y" hangs and how high an "h" or an "É"
// stands, column by column. A line's height alone does not say whether two lines touch: "Maya" over "Theo" does, "Mara" over "Anna"
// does not. flow.mjs sets lines and blocks apart by this, check.mjs looks a finished page over with it. Pure but for the font files.
import { noteFont } from '../../../common/note-fonts.mjs'
import { numbers, pathParts, pathRings, ringsOf } from '../../../../imports/api/common/design/svg-points.mjs'

/** Columns to an em: a hair narrower than the stem of an "l". */
const COLS = 28
/** The least room between two lines' ink, in ems: less looks like a slip of the press. */
export const CLEAR = 0.045
const kept = new Map(), MOST = 800
// A line broken anew holds the same letters: note-fonts.mjs draw sets each at its place with an M and then tells its outline from there,
// so an outline is read once, and how high and low it reaches from a place is known without the rest of the line.
const read = new Map()
function lettersOf(d) {
  return d.split('M').filter(Boolean).map((one) => {
    const at = one.indexOf('m'), key = at < 0 ? '' : one.slice(at), [x, y] = numbers(at < 0 ? one : one.slice(0, at))
    let letter = read.get(key)
    if (!letter) { if (read.size > 3000) read.clear(); read.set(key, letter = { parts: key ? pathParts(key) : [], reach: new Map() }) }
    return { x, y, letter }
  })
}
const setAt = (x, y, { parts }) => [['M', [x, y]], ...parts]
/** How far a letter's ink reaches that stands at this height: up, down, and from its own place to the left and right. */
function reachFrom(y, letter) {
  let made = letter.reach.get(y)
  if (made) return made
  let high = 0, low = 0, left = Infinity, right = -Infinity
  for (const ring of ringsOf(setAt(0, y, letter), 5)) for (const [x, at] of ring) { high = Math.min(high, at / 100); low = Math.max(low, at / 100); left = Math.min(left, x); right = Math.max(right, x) }
  if (letter.reach.size > 20) letter.reach.clear()
  letter.reach.set(y, made = [high, low, left, right])
  return made
}
/** The highest and the lowest ink of a line over each column. */
function columnsOf(letters) {
  const rings = ringsOf(letters.flatMap(({ x, y, letter }) => setAt(x, y, letter)), 5), column = (x) => Math.floor((x / 100) * COLS)
  let least = Infinity, most = -Infinity
  for (const ring of rings) for (const [x] of ring) { if (x < least) least = x; if (x > most) most = x }
  const first = most >= least ? column(least) : 0, many = most >= least ? column(most) - first + 1 : 0
  const up = new Float32Array(many).fill(NaN), down = new Float32Array(many).fill(NaN), put = (col, y) => { const n = col - first; if (n < 0 || n >= many) return; if (!(up[n] <= y)) up[n] = y; if (!(down[n] >= y)) down[n] = y }
  for (const ring of rings) for (let i = 0; i < ring.length; i += 1) {
    const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % ring.length], left = Math.min(ax, bx), right = Math.max(ax, bx), from = column(left), to = column(right)
    if (from === to) { put(from, ay / 100); put(from, by / 100); continue }
    const at = (edge) => (ay + ((by - ay) * (Math.min(Math.max((edge / COLS) * 100, left), right) - ax)) / (bx - ax)) / 100
    for (let col = from; col <= to; col += 1) { put(col, at(col)); put(col, at(col + 1)) }
  }
  return { first, up, down }
}
/** A line as the page shows it → { first, up, down }: the highest and the lowest ink over each column from `first` on, in ems, y down from the baseline; NaN where there is none. high, low, left, right: of the whole line.
 *  The columns are worked out when they are asked for: most lines of a page stand clear of every other by these alone. */
export function inkOf(f, line) {
  const text = f.caps ? line.toUpperCase() : line, key = `${f.family}/${f.weight}/${Boolean(f.italic)}/${f.spacing || 0}|${text}`
  if (kept.has(key)) return kept.get(key)
  let letters = [], high = 0, low = 0, left = Infinity, right = -Infinity, columns = null
  try { letters = lettersOf(noteFont({ family: f.family, weight: f.weight, italic: Boolean(f.italic) }).draw(text, 0, 0, 100, f.spacing || 0).d) } catch { /* letters the font lacks: check.mjs says so by itself */ }
  for (const { x, y, letter } of letters) { const [up, down, from, to] = reachFrom(y, letter); high = Math.min(high, up); low = Math.max(low, down); left = Math.min(left, (x + from) / 100); right = Math.max(right, (x + to) / 100) }
  const all = () => { if (!columns) { columns = columnsOf(letters); letters = null } return columns }
  const made = { get first() { return all().first }, get up() { return all().up }, get down() { return all().down }, high, low, left, right }
  if (kept.size >= MOST) kept.delete(kept.keys().next().value)
  kept.set(key, made)
  return made
}
/** Whether two lines stand so far beside each other that no column of the one can lie over one of the other: `between` would say Infinity. */
export const beside = (a, b) => { const room = ((a.size + b.size) / COLS) * 3; return a.x + a.ink.right * a.size + room < b.x + b.ink.left * b.size || b.x + b.ink.right * b.size + room < a.x + a.ink.left * a.size }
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
  const step = a.size / COLS, one = { up: a.ink.up, down: a.ink.down, first: a.ink.first }, other = { up: b.ink.up, down: b.ink.down, first: b.ink.first }
  for (let i = 0; i < one.down.length; i += 1) {
    const low = one.down[i], x = a.x + (i + one.first) * step
    if (Number.isNaN(low)) continue
    for (let n = Math.floor(((x - step * 0.4 - b.x) / b.size) * COLS), to = Math.floor(((x + step * 1.4 - b.x) / b.size) * COLS); n <= to; n += 1) {
      const m = n - other.first, top = other.up[m]
      if (top === undefined || Number.isNaN(top)) continue
      // (the upper line's ink over the lower one's: a line that begins under it counts from where it ends)
      const bottom = other.down[m], high = one.up[i]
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
