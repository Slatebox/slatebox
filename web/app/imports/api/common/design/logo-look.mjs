// What a logo is, read from its pixels: how much see-through edge it carries, what it is painted in where it meets the page, and the plate it
// needs on a page it would be lost on. A logo with see-through paper is lost on its own color (white on cream, green on blue); a badge
// brings its ground along. The server reads the one in a brand kit so (server/design/team-logo.mjs), a browser the file somebody picks. Pure.
import { contrast } from '../note-style.mjs'

/** How far its colors stand off the page: lettering and every other thin stroke, and a shape. */
export const LOGO_READS = 4.5, LOGO_SEEN = 3
/** The longest side it is read at. */
export const LOOK_SIDE = 320
const hex = (rgb) => `#${rgb.map((n) => Math.round(n).toString(16).padStart(2, '0')).join('')}`

/** For each painted pixel, how far the paint goes on through it: the shorter of across and down. */
function strokesOf(painted, width, height) {
  const across = new Uint16Array(width * height), down = new Uint16Array(width * height)
  const runs = (out, lines, length, at) => {
    for (let line = 0; line < lines; line += 1) for (let from = 0; from < length; from += 1) {
      let to = from
      while (to < length && painted[at(line, to)]) to += 1
      for (let i = from; i < to; i += 1) out[at(line, i)] = to - from
      from = to
    }
  }
  runs(across, height, width, (y, x) => y * width + x)
  runs(down, width, height, (x, y) => y * width + x)
  return across.map((n, i) => Math.min(n, down[i]))
}
/** Every pixel of the pieces of paint that are thin all over (a letter, a line, a dot): a shape with a pointed corner is none. */
function finePieces(painted, strokes, width, height, thin) {
  const fine = new Uint8Array(width * height), met = new Uint8Array(width * height)
  for (let from = 0; from < painted.length; from += 1) {
    if (!painted[from] || met[from]) continue
    const piece = [from]
    let most = 0
    met[from] = 1
    for (let k = 0; k < piece.length; k += 1) {
      const i = piece[k], x = i % width
      most = Math.max(most, strokes[i])
      for (const to of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) if (to >= 0 && to < painted.length && painted[to] && !met[to]) { met[to] = 1; piece.push(to) }
    }
    if (most <= thin) for (const i of piece) fine[i] = 1
  }
  return fine
}

/**
 * { data: rgba, width, height } → { cut, inks }. cut: the part that is painted, { x, y, width, height } of 1, or null when that is nearly all of it.
 * inks: [{ color, least }], every color that meets the see-through, by its thinnest strokes, and the contrast it needs from the page. (White cut
 * into a green mark is seen on the green.) None for one with a ground of its own, that something is seen on.
 * nothing: there is nothing to see in it.
 */
export function logoLook({ data, width, height }) {
  const painted = new Uint8Array(width * height), box = { left: width, top: height, right: -1, bottom: -1 }
  // (one that is faint all over is read by what there is of it)
  let much = 0, solid = 24
  for (let i = 3; i < data.length && solid < 128; i += 4) if (data[i] >= 128) solid = 128
  for (let i = 0; i < width * height; i += 1) {
    const a = data[i * 4 + 3], x = i % width, y = Math.floor(i / width)
    if (a >= solid) { painted[i] = 1; much += 1 }
    if (a >= 24) { box.left = Math.min(box.left, x); box.right = Math.max(box.right, x); box.top = Math.min(box.top, y); box.bottom = Math.max(box.bottom, y) }
  }
  if (!much) return { cut: null, inks: [], nothing: true }
  const wide = box.right - box.left + 1, high = box.bottom - box.top + 1, cut = wide > width * 0.985 && high > height * 0.985 ? null : { x: box.left / width, y: box.top / height, width: wide / width, height: high / height }
  const fines = finePieces(painted, strokesOf(painted, width, height), width, height, Math.min(wide, high) * 0.3), kinds = new Map()
  const clear = (x, y) => x < 0 || y < 0 || x >= width || y >= height || data[(y * width + x) * 4 + 3] < Math.min(60, solid)
  const atTheEdge = (x, y) => [1, 2].some((far) => clear(x - far, y) || clear(x + far, y) || clear(x, y - far) || clear(x, y + far))
  let outline = 0
  for (let i = 0; i < width * height; i += 1) {
    if (!painted[i]) continue
    const [r, g, b] = data.subarray(i * 4, i * 4 + 3), key = `${r >> 6} ${g >> 6} ${b >> 6}`, edge = atTheEdge(i % width, Math.floor(i / width)), fine = fines[i]
    if (!kinds.has(key)) kinds.set(key, { n: 0, edge: 0, fine: 0, all: [0, 0, 0], sum: [0, 0, 0] })
    const kind = kinds.get(key)
    kind.n += 1
    kind.all = [kind.all[0] + r, kind.all[1] + g, kind.all[2] + b]
    if (edge) { kind.edge += 1; outline += 1 }
    if (fine) { kind.fine += 1; kind.sum = [kind.sum[0] + r, kind.sum[1] + g, kind.sum[2] + b] }
  }
  const mean = ({ all: sum, n }) => sum.map((one) => one / n), colorOf = (kind) => hex(mean(kind)), all = []
  // (one color in two shades, as a smooth edge has it, is one)
  for (const kind of [...kinds.values()].sort((a, b) => b.n - a.n)) {
    const same = all.find((one) => Math.hypot(...mean(one).map((n, i) => n - mean(kind)[i])) < 40)
    if (!same) { all.push(kind); continue }
    for (const key of ['n', 'edge', 'fine']) same[key] += kind[key]
    for (const key of ['all', 'sum']) same[key] = same[key].map((one, i) => one + kind[key][i])
  }
  if (much > wide * high * 0.98 || (much > wide * high * 0.62 && all.slice(1).some((one) => one.n > much * 0.03 && contrast(colorOf(one), colorOf(all[0])) >= LOGO_SEEN))) return { cut, inks: [] }
  const inks = all.filter(({ edge }) => edge > outline * 0.04).slice(0, 6).map((kind) => (kind.fine > kind.n * 0.02
    ? { color: hex(kind.sum.map((one) => one / kind.fine)), least: LOGO_READS }
    : { color: colorOf(kind), least: LOGO_SEEN }))
  return { cut, inks }
}

/** Whether all of it is seen on a color. */
export const seenOn = (inks, ground) => inks.every(({ color, least }) => /^#[0-9a-f]{6}$/i.test(ground ?? '') && contrast(color, ground) >= least)

/** A rounded plate for one of a size, with the same room on all four sides: { width, height, pad, round, fill }. White or dark, or gray for a logo painted in both. */
export function plateOf({ width, height }, inks) {
  const pad = Math.round(Math.max(Math.min(width, height) * 0.3, Math.max(width, height) * 0.03)), size = { width: width + pad * 2, height: height + pad * 2 }
  const reads = (ground) => Math.min(...inks.map(({ color, least }) => contrast(color, ground) / least), 21), grounds = ['#ffffff', '#16181d', '#767676']
  const fill = grounds.find((ground) => reads(ground) >= 1) ?? grounds.reduce((best, one) => (reads(one) > reads(best) ? one : best))
  return { ...size, pad, round: Math.round(Math.min(size.width, size.height) * 0.14), fill }
}
