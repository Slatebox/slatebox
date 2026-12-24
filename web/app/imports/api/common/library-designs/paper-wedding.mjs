// A wedding date as a cut paper picture: one sheet, one color, folded down the middle, so the left half is the right
// half turned over. The words sit in the opening the branches leave.
import { SHAPES, brushes, circle, describe, drawing, group, oval, page, path, polar, r1, smooth, words } from './kit.mjs'

const C = Object.freeze({ ice: '#d5e9f5', cut: '#b3122f' })
const { fill, line } = brushes(C)
const HEAD = 'Fraunces'
const TEXT = 'Courier Prime'
const RED = fill('cut')
const HOLE = fill('ice')

/** A leaf with its middle rib cut away, from (x, y), `turn` degrees clockwise from the right. */
const leaf = (x, y, long, turn, wide = 0.3) => { const w = long * wide; return group(path(`M0 0C${r1(long * 0.2)} ${r1(-w)} ${r1(long * 0.66)} ${r1(-w)} ${r1(long)} 0C${r1(long * 0.66)} ${r1(w)} ${r1(long * 0.2)} ${r1(w)} 0 0Z`, RED) + path(`M${r1(long * 0.2)} 0C${r1(long * 0.4)} ${r1(-w * 0.2)} ${r1(long * 0.66)} ${r1(-w * 0.2)} ${r1(long * 0.82)} 0C${r1(long * 0.66)} ${r1(w * 0.2)} ${r1(long * 0.4)} ${r1(w * 0.2)} ${r1(long * 0.2)} 0Z`, HOLE), `translate(${r1(x)} ${r1(y)}) rotate(${r1(turn)})`) }
/** A tulip opening upward from (x, y). */
const tulip = (x, y, s, turn) => group(path('M0 0C-46 -8 -62 -58 -50 -116L-22 -78L0 -130L22 -78L50 -116C62 -58 46 -8 0 0Z', RED) + path('M0 -16C-16 -40 -14 -74 0 -98C14 -74 16 -40 0 -16Z', HOLE) + path('M-24 -20C-38 -38 -40 -62 -38 -82C-26 -66 -22 -44 -24 -20ZM24 -20C38 -38 40 -62 38 -82C26 -66 22 -44 24 -20Z', HOLE), `translate(${r1(x)} ${r1(y)}) rotate(${turn}) scale(${s})`)
/** A round flower: petals with a slit each, a ring and a middle. */
function flower(x, y, r, petals = 10) {
  let marks = ''
  for (let i = 0; i < petals; i++) {
    const a = (i / petals) * 360 - 90
    const [px, py] = polar(0, 0, a, r * 0.66)
    marks += oval(px, py, r * 0.36, r * (1.9 / petals), RED, a)
  }
  for (let i = 0; i < petals; i++) { const a = (i / petals) * 360 - 90; const [px, py] = polar(0, 0, a, r * 0.72); marks += oval(px, py, r * 0.15, r * 0.045, HOLE, a) }
  return group(marks + circle(0, 0, r * 0.42, RED) + circle(0, 0, r * 0.34, HOLE) + circle(0, 0, r * 0.25, RED) + Array.from({ length: 6 }, (_, i) => { const [px, py] = polar(0, 0, i * 60, r * 0.14); return circle(px, py, r * 0.04, HOLE) }).join(''), `translate(${r1(x)} ${r1(y)})`)
}
const heart = (x, y, s, paint = RED) => path('M0 34C-58 -6 -44 -52 -18 -50C-6 -49 0 -38 0 -32C0 -38 6 -49 18 -50C44 -52 58 -6 0 34Z', paint, ` transform="translate(${r1(x)} ${r1(y)}) scale(${s})"`)

/** A dove looking left, its beak near (-150, -40), with a feathered wing raised and a long tail. */
function dove(x, y, s, turn = 0) {
  let marks = path('M-176 -52L-138 -72C-128 -104 -84 -110 -62 -82C-46 -60 -28 -44 6 -38C64 -28 104 -8 142 26L258 34C228 56 196 64 168 64L244 96C200 112 150 104 118 84C70 118 -10 118 -58 74C-92 42 -98 4 -106 -24C-116 -40 -134 -46 -176 -52Z', RED)
  marks += circle(-100, -68, 8, HOLE)
  // the wing, feather by feather
  marks += path('M-20 34C-34 -60 6 -150 96 -204C92 -176 98 -160 112 -146C128 -128 126 -112 116 -100C130 -88 128 -70 114 -58C124 -44 116 -26 100 -18C98 16 40 58 -20 34Z', `${line('ice', 9)}`) + path('M-20 34C-34 -60 6 -150 96 -204C92 -176 98 -160 112 -146C128 -128 126 -112 116 -100C130 -88 128 -70 114 -58C124 -44 116 -26 100 -18C98 16 40 58 -20 34Z', RED)
  marks += path('M4 12C4 -60 34 -118 78 -160M24 14C30 -44 58 -90 94 -118M44 12C54 -28 76 -58 100 -74M62 6C70 -14 82 -28 96 -36', line('ice', 7))
  marks += path('M-66 28C-54 58 -30 78 2 84M-70 2C-68 8 -66 14 -62 20', line('ice', 6)) + path('M150 40L214 46M154 77L212 95', line('ice', 6))
  marks += [[-84, -28], [-68, -10], [-88, -6]].map(([a, b]) => circle(a, b, 4.5, HOLE)).join('')
  return group(marks, `translate(${r1(x)} ${r1(y)}) rotate(${turn}) scale(${s})`)
}
/** A branch along points, thinning to its tip, with `count` leaves on both sides, smaller toward the tip; up to `bare` of the way only on its outer side. */
function branch(points, thick, long, count, start = 0.06, bare = 0) {
  const d = smooth(points)
  // walk the straight joins of a fine sample for even spacing
  const at = (t) => { // the point and direction at t of the way along the smooth curve
    const n = points.length - 1
    const k = Math.min(n - 1, Math.floor(t * n)), u = t * n - k
    const p = (i) => points[Math.max(0, Math.min(n, i))]
    const [a, b, c, e] = [p(k - 1), p(k), p(k + 1), p(k + 2)]
    const [q1, q2] = [[b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6], [c[0] - (e[0] - b[0]) / 6, c[1] - (e[1] - b[1]) / 6]]
    const f = (i) => (1 - u) ** 3 * b[i] + 3 * (1 - u) ** 2 * u * q1[i] + 3 * (1 - u) * u * u * q2[i] + u ** 3 * c[i]
    const g = (i) => 3 * (1 - u) ** 2 * (q1[i] - b[i]) + 6 * (1 - u) * u * (q2[i] - q1[i]) + 3 * u * u * (c[i] - q2[i])
    return [f(0), f(1), (Math.atan2(g(1), g(0)) * 180) / Math.PI]
  }
  let marks = path(d, line('cut', thick))
  const spots = Array.from({ length: count }, (_, i) => {
    const t = start + (i / count) * (0.99 - start)
    const [x, y, a] = at(t)
    return { x, y, a, size: long * (1 - t * 0.42), turn: a + (i % 2 ? 52 : -52), cut: !(i % 2) && t < bare }
  })
  const leaves = spots.filter((s) => !s.cut)
  marks += leaves.map((s) => leaf(s.x, s.y, s.size, s.turn)).join('')
  spots.forEach((s, i) => {
    if (i % 3 !== 1) return
    const [bx, by] = polar(s.x, s.y, s.a + (i % 2 ? -64 : 64), s.size * 0.52)
    // a berry only where no leaf is: paper cut in one color would run them together
    const clear = leaves.every((o) => [0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1].every((k) => { const [lx, ly] = polar(o.x, o.y, o.turn, o.size * k); return Math.hypot(lx - bx, ly - by) > o.size * 0.24 + s.size * 0.11 + 5 }))
    if (clear) marks += path(`M${r1(s.x)} ${r1(s.y)}L${r1(bx)} ${r1(by)}`, line('cut', 4)) + circle(bx, by, s.size * 0.11, RED)
  })
  const [x, y, a] = at(1)
  return marks + leaf(x, y, long * 0.62, a)
}

/** Both halves: what is drawn right of the fold at x = 0, and its mirror image. */
function unfold(half, middle, cx) {
  const both = (m) => group(m, `translate(${cx} 0)`) + group(m, `translate(${cx} 0) scale(-1 1)`)
  return both(half) + group(middle, `translate(${cx} 0)`)
}

const names = (at) => words('names', { text: 'Ada\n& Jun', font: HEAD, weight: 600, color: C.cut, align: 'middle', tall: 1, spacing: -0.02, role: 'title', ...at })
const when = (at) => words('when', { text: 'are getting married\non September 18', font: TEXT, weight: 700, color: C.cut, align: 'middle', valign: 'middle', tall: 1.3, ...at })

const paper = (W, H, marks) => drawing('paper', { x: 0, y: 0, w: W, h: H, marks, palette: C, says: 'Two paper doves among branches, tulips and hearts' })
/** A tulip on a stem that bends from (x0, y0) to the flower at (x, y), with a leaf on the way (`side` 0: none). */
const grown = (x0, y0, x, y, s, turn, side = 1) => path(`M${x0} ${y0}Q${r1(x0 + (x - x0) * 0.2)} ${r1(y + (y0 - y) * 0.42)} ${x} ${y}`, line('cut', 10 * s + 1)) + (side ? leaf(x0 + (x - x0) * 0.24, y + (y0 - y) * 0.5, 74 * s, side > 0 ? -28 : 208, 0.26) : '') + tulip(x, y, s, turn)
/** A jar for the branches to grow from, its rim at y. */
function jar(y, s) {
  const body = 'M-84 0H84L72 26C126 58 148 118 128 178C116 214 88 236 62 246L74 272H-74L-62 246C-88 236 -116 214 -128 178C-148 118 -126 58 -72 26Z'
  const zig = Array.from({ length: 9 }, (_, i) => `${i ? 'L' : 'M'}${-112 + i * 28} ${i % 2 ? 72 : 96}`).join('')
  return group(path(body, RED) + path('M-66 13H66', line('ice', 6)) + path(zig, line('ice', 7)) + heart(0, 158, 0.86, HOLE) + [[-78, 146], [78, 146], [-66, 190], [66, 190], [-100, 168], [100, 168]].map(([x, b]) => circle(x, b, 7, HOLE)).join('') + path('M-58 252H58', line('ice', 5)), `translate(0 ${y}) scale(${s})`)
}

function post() {
  const { width: W, height: H } = SHAPES.post
  const half = branch([[20, 1228], [190, 1244], [356, 1170], [430, 990], [428, 780], [382, 590], [318, 478]], 13, 104, 21, 0.13, 0.36)
    + dove(192, 254, 1, 3) + grown(168, 1240, 164, 1098, 0.86, 2, 0) + grown(276, 1216, 288, 1090, 0.7, 14, 0)
  return [
    page(SHAPES.post, C.ice),
    paper(W, H, unfold(half, circle(0, 1212, 106, HOLE) + flower(0, 1212, 88, 12) + heart(0, 186, 1.12), W / 2)),
    names({ x: 240, y: 440, w: 600, h: 356, size: 150, valign: 'bottom' }),
    when({ x: 160, y: 838, w: 760, h: 120, size: 36 }),
  ]
}
function story() {
  const { width: W, height: H } = SHAPES.story
  const half = branch([[40, 1600], [220, 1560], [380, 1430], [444, 1210], [438, 940], [392, 740], [326, 610]], 14, 116, 24, 0.17)
    + branch([[56, 132], [200, 116], [356, 150], [432, 244], [444, 356]], 12, 88, 11)
    + branch([[76, 1640], [230, 1666], [370, 1746], [440, 1856]], 12, 92, 8, 0.28)
    + dove(196, 398, 1.02, 3) + grown(34, 1600, 152, 1356, 0.96, 14)
  return [
    page(SHAPES.story, C.ice),
    paper(W, H, unfold(half, grown(0, 1600, 0, 1296, 1.12, 0) + jar(1578, 1.08) + heart(0, 330, 1.12) + heart(0, 146, 0.72), W / 2)),
    names({ x: 240, y: 566, w: 600, h: 350, size: 150, valign: 'bottom' }),
    when({ x: 160, y: 960, w: 760, h: 124, size: 38 }),
  ]
}
function wide() {
  const { width: W, height: H } = SHAPES.wide
  const half = branch([[40, 962], [260, 982], [500, 952], [740, 962], [880, 896]], 13, 98, 17, 0.14)
    + branch([[40, 116], [260, 102], [500, 128], [740, 108], [880, 182]], 13, 98, 17)
    + dove(626, 548, 1.16, 4) + grown(592, 954, 580, 826, 0.86, -4) + grown(690, 960, 716, 830, 0.7, 12)
  return [
    page(SHAPES.wide, C.ice),
    paper(W, H, unfold(half, circle(0, 950, 98, HOLE) + flower(0, 950, 82, 12) + heart(0, 122, 1.1), W / 2)),
    names({ x: 620, y: 234, w: 680, h: 390, size: 168, valign: 'bottom' }),
    when({ x: 510, y: 676, w: 900, h: 144, size: 45 }),
  ]
}

export default Object.freeze({
  slug: 'design-paper-wedding', title: 'Wedding date',
  summary: 'A wedding date as a post, a story and a wide picture: doves, branches and tulips, cut from one sheet of red paper.',
  description: describe('The words are text notes, the pale blue page is a plain colored note, and the cut paper is one drawing you can move or stretch.'),
  synonyms: ['wedding', 'save the date', 'engagement', 'getting married', 'marriage'],
  pages: [{ shape: SHAPES.post, notes: post() }, { shape: SHAPES.story, notes: story() }, { shape: SHAPES.wide, notes: wide() }],
})
