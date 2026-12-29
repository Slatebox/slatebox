// What a course certificate and its round badge look like: one drawing, as a list of shapes and lines of text, that the
// certificate's page, its picture (SVG and PNG) and its PDF all draw (certificate-render.mjs). Each course has its own
// color and emblem; the engraved lines are drawn here from sine curves. Flat colors only, so paper, a black-and-white
// printer and a PDF show what the screen shows. Pure: a record in, shapes out.
import { EMBLEMS, emblemFor } from '../../imports/api/common/learn/badge-emblems.mjs'
import { isFromRight } from '../common/letters.mjs'
// (a name's and a title's every line goes the way the whole of it does: fromRight)
import { fitLines, inkBoxes, inkOf, leadOf, plainLine, shape, widthOf } from './certificate-type.mjs'

// ─── Colors ────────────────────────────────────────────────────────────

const HEX = /^#[0-9a-fA-F]{6}$/
export const DEFAULT_BADGE_COLOR = '#2d6cdf'
/** A badge color as given, else the default blue. */
export const badgeColor = (color) => (HEX.test(String(color || '')) ? color : DEFAULT_BADGE_COLOR)

const parts = (hex) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16))
const hexOf = (rgb) => `#${rgb.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`
/** `share` of the way from one color to another. */
export const mix = (from, to, share) => { const [a, b] = [parts(from), parts(to)]; return hexOf(a.map((v, i) => v + (b[i] - v) * share)) }
const light = (hex) => { const [r, g, b] = parts(hex).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
/** The WCAG contrast between two colors. */
export const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) }
/** A color darkened until it reads at `least` to 1 on `on`. */
function deepened(color, on, least) {
  let out = color
  for (let share = 0.05; contrast(out, on) < least && share <= 1; share += 0.05) out = mix(color, '#0b1020', share)
  return out
}

export const PAPER = '#fffdf7'
const INK = '#1c2430'
const QUIET = '#4d5866'
const GOLD = '#f3cf7a'
/** The colors of a certificate, all from its badge's own. */
export function tones(color) {
  const own = badgeColor(color)
  const deep = deepened(own, '#ffffff', 7.5)
  return { own, deep, night: mix(deep, '#070b16', 0.38), pale: mix(own, PAPER, 0.62), mist: mix(own, PAPER, 0.86), gold: GOLD, paper: PAPER, ink: INK, quiet: QUIET }
}

// ─── Lines ─────────────────────────────────────────────────────────────

const n = (value) => String(Math.round(value * 100) / 100)
/** A closed curve through points (Catmull-Rom as cubic curves), each told from the last as written, so nothing drifts. */
function closed(points) {
  const at = (i) => points[(i + points.length) % points.length]
  const to = (value) => Math.round(value * 100) / 100
  let [x, y] = points[0].map(to)
  let d = `M${x} ${y}c`
  points.forEach((p, i) => {
    const [a, b, c] = [at(i - 1), at(i + 1), at(i + 2)]
    const told = [p[0] + (b[0] - a[0]) / 6 - x, p[1] + (b[1] - a[1]) / 6 - y, b[0] - (c[0] - p[0]) / 6 - x, b[1] - (c[1] - p[1]) / 6 - y, b[0] - x, b[1] - y].map(to)
    d += `${i ? ' ' : ''}${told.join(' ')}`
    x = to(x + told[4])
    y = to(y + told[5])
  })
  return `${d.replace(/ -/g, '-').replace(/(^|[^0-9])0\./g, '$1.')}Z`
}
/** A ring whose line swings `depth` in and out `lobes` times round, `turn` (0 to 1) of a lobe further on; `each` points tell a lobe, its peak among them. */
export function wavyRing(r, depth, lobes, turn = 0, each = 6) {
  const count = lobes * each
  return closed(Array.from({ length: count }, (_, i) => {
    const a = ((i / each + turn) / lobes) * 2 * Math.PI
    const away = r + depth * Math.cos((i / each) * 2 * Math.PI)
    return [away * Math.cos(a), away * Math.sin(a)]
  }))
}
/** A line from (x, y) of `waves` whole waves, each `long`, swinging `tall`, along x or down y; it starts at `turn` (0: rising, 1: falling). */
export function wave(x, y, { waves, long, tall, turn = 0, down = false }) {
  // half a sine as one cubic curve: its handles at 0.3642 of its length
  const half = long / 2
  const h = 0.3642 * half
  const peak = tall / 0.75 // (a cubic curve goes three quarters of the way to its handles)
  let d = `M${n(x)} ${n(y)}`
  for (let i = 0; i < waves * 2; i += 1) {
    const way = (i + turn) % 2 ? 1 : -1
    d += down ? `c${n(way * peak)} ${n(h)} ${n(way * peak)} ${n(half - h)} 0 ${n(half)}` : `c${n(h)} ${n(way * peak)} ${n(half - h)} ${n(way * peak)} ${n(half)} 0`
  }
  return d
}

export const circle = (x, y, r) => `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0Z`
export const rect = (x, y, w, h) => `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}Z`

// ─── The badge ─────────────────────────────────────────────────────────

/** An emblem as shapes, `size` across, its middle at (x, y). */
export function emblemShapes(name, { x, y, size, color, weight = 5 }) {
  const emblem = EMBLEMS[name] || EMBLEMS.cap
  const at = { x: x - size / 2, y: y - size / 2, scale: size / 100 }
  return [
    ...(emblem.lines ? [{ d: emblem.lines, stroke: color, width: weight, ...at }] : []),
    ...(emblem.solid ? [{ d: emblem.solid, fill: color, ...at }] : []),
  ]
}

/** The round of the badge, its middle at (x, y) and `r` from there to its edge: an engraved rim round a deep middle. */
export function medalRound({ x, y, r, color }) {
  const t = tones(color)
  const at = { x, y, scale: r / 100 }
  // 36 rays, every other one a little lighter, as light falls on struck metal
  let rays = ''
  for (let i = 0; i < 36; i += 1) {
    const [a, b] = [(i / 36) * 2 * Math.PI, ((i + 0.5) / 36) * 2 * Math.PI]
    rays += `M0 0L${n(72 * Math.cos(a))} ${n(72 * Math.sin(a))}L${n(72 * Math.cos(b))} ${n(72 * Math.sin(b))}Z`
  }
  return [
    { d: wavyRing(97, 2.6, 60, 0, 2), fill: t.deep, ...at },
    { d: circle(0, 0, 92), fill: t.own, ...at },
    { d: circle(0, 0, 92), stroke: t.gold, width: 1.6, ...at },
    { d: [0, 1, 2].map((i) => wavyRing(83.5, 5.6, 36, i / 3, 2)).join(''), stroke: '#ffffff', width: 0.6, opacity: 0.75, ...at },
    { d: circle(0, 0, 74.5), fill: t.night, ...at },
    { d: rays, fill: t.deep, opacity: 0.55, ...at },
    { d: circle(0, 0, 74.5), stroke: t.gold, width: 1.8, ...at },
    { d: circle(0, 0, 70.5), stroke: t.gold, width: 0.5, opacity: 0.8, ...at },
  ]
}

/** Two ribbon tails under a badge. */
export function ribbonTails({ x, y, r, color }) {
  const t = tones(color)
  const at = { x, y, scale: r / 100 }
  return [
    { d: 'M-62 58L-78 158L-46 142L-24 166L-6 72Z', fill: t.own, ...at },
    { d: 'M62 58L78 158L46 142L24 166L6 72Z', fill: t.own, ...at },
    { d: 'M-54 66L-69 143M-15 80L-29 151M54 66L69 143M15 80L29 151', stroke: t.gold, width: 1.6, ...at },
    { d: 'M-62 58L-68 96C-46 108 -22 108 -11 100L-6 72ZM62 58L68 96C46 108 22 108 11 100L6 72Z', fill: t.night, opacity: 0.45, ...at },
  ]
}

// What stands in the round keeps 3.5 clear of its inner ring. An emblem's own lines keep within 46 of its middle, up where it stands.
const ROOM = 1.98 * 70.25 - 3.5
const EMBLEM_REACH = 46
const NAME_SIZES = [34, 31, 28, 25, 22, 20, 18, 16]
const ISSUER_SIZES = [15, 13, 11.5]
/** How far from the middle of the badge the ink of its lines goes, each moved down by `by`. */
function reachOf(lines) {
  const corners = lines.flatMap(({ role, text, y, size, tracking = 0 }) => {
    const half = widthOf(role, text, size, tracking) / 2
    return inkBoxes(shape(role, text).runs, tracking).map(({ from, to, up, down }) => [Math.max(half - from * size, to * size - half), y - up * size - 200, y + down * size - 200])
  })
  return (by) => Math.max(0, ...corners.map(([x, high, low]) => Math.hypot(x, Math.max(Math.abs(high + by), Math.abs(low + by)))))
}

/** Emblem, name and issuer as one group in the middle of the round: the largest name that fits it, moved a little up or down where that is enough. */
function badgeGroup(name, issuer) {
  let best = null
  const issuers = ISSUER_SIZES.map((_, i) => fitLines('strong', issuer, { width: 168, sizes: ISSUER_SIZES.slice(i), most: 1 }))
  for (let i = 0; i < NAME_SIZES.length; i += 1) {
    const set = fitLines('title', name, { width: 212, sizes: NAME_SIZES.slice(i), most: 3 })
    i = NAME_SIZES.indexOf(set.size)
    const step = set.size * leadOf('title', set.lines, 1.06)
    const under = Math.max(32, inkOf(shape('title', set.lines.at(-1)).runs).down * set.size + 23)
    const top = 200 - (96 + 20 + set.lines.length * step + under - 6) / 2
    const first = top + 96 + 20 + set.size * 0.74
    const names = set.lines.map((text, at) => ({ role: 'title', text, y: first + at * step, size: set.size }))
    for (const from of issuers) {
      const lines = [...names, { role: 'strong', text: from.lines[0], y: first + (set.lines.length - 1) * step + under, size: from.size, tracking: 0.04 }]
      const reach = reachOf(lines)
      for (let away = 0; away <= 32; away += 1) {
        const by = away % 2 ? -(away + 1) / 2 : away / 2
        const over = Math.max(reach(by), Math.abs(top + 48 + by - 200) + EMBLEM_REACH) - ROOM
        if (!best || over < best.over) best = { over, top: top + by, lines: lines.map((one) => ({ ...one, y: one.y + by })) }
        if (over <= 0) return best
      }
    }
  }
  return best
}

/** The round badge, 400 by 400: its rim, the course's emblem, its name, who issued it, and "Lapsed" across its foot once it has. */
export function badgeLook({ name, title = '', projectId = '', color, issuer = 'Slatebox', expired = false } = {}) {
  const t = tones(color)
  const line = (role, text, y, size, paint, more) => ({ role, text, x: 200, y, size, color: paint, anchor: 'middle', ...more })
  const { top, lines } = badgeGroup(plainLine(name) || 'Course badge', plainLine(issuer) || 'Slatebox')
  return {
    width: 400, height: 400, color: t.own,
    shapes: [
      ...medalRound({ x: 200, y: 200, r: 198, color }),
      ...emblemShapes(emblemFor({ title, badge: plainLine(name), projectId }), { x: 200, y: top + 48, size: 96, color: t.gold, weight: 5.4 }),
      ...lines.map(({ role, text, y, size, tracking }) => (role === 'title' ? line(role, text, y, size, '#ffffff', { fromRight: isFromRight(name) }) : line(role, text, y, size, t.gold, { tracking }))),
      ...(expired ? [{ d: 'M137 346h126a17 17 0 0 1 0 34h-126a17 17 0 0 1 0-34Z', fill: '#7a4b00', stroke: '#ffffff', width: 2 }, line('strong', 'Lapsed', 369, 17, '#ffffff')] : []),
    ],
  }
}

// ─── The certificate ───────────────────────────────────────────────────

/** The two papers it is printed on, lying, in points of 1/96 inch. */
export const PAPERS = Object.freeze({ letter: { width: 1056, height: 816 }, a4: { width: 1122.52, height: 793.7 } })
/** The paper a reader most likely has: US Letter in North America and where it is used beside it, A4 everywhere else. */
export function paperFor(acceptLanguage) {
  const region = (/^\s*[a-z]{2,3}(?:-[a-z]{4})?-([a-z]{2})\b/i.exec(String(acceptLanguage || '')) || [])[1]?.toUpperCase()
  return !region || ['US', 'CA', 'MX', 'CO', 'CL', 'VE', 'PH', 'GT', 'CR', 'DO', 'PR', 'SV', 'HN', 'NI', 'PA'].includes(region) ? 'letter' : 'a4'
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** "Dec 27, 2026" (UTC, as the record keeps it), or ''. */
export function writtenDate(value) {
  const at = new Date(value ?? NaN)
  return Number.isNaN(at.getTime()) ? '' : `${MONTHS[at.getUTCMonth()]} ${at.getUTCDate()}, ${at.getUTCFullYear()}`
}

/** What the learner showed they know, from the record: the topics of the knowledge checks they passed, else the badge's criteria. */
export function learnedOf(view) {
  const topics = [...new Set((view?.checks || []).map((check) => plainLine(check?.title).replace(/^(?:badge |knowledge )?check\s*(?:\d+\s*)?(?:[:.–-]\s*|$)/i, '').trim()).filter(Boolean))]
  if (topics.length) return { label: 'Passed knowledge checks on', topics: topics.map((topic) => topic.replace(/^\p{Ll}/u, (letter) => letter.toLocaleUpperCase('en'))) }
  return { label: null, topics: [], text: plainLine(view?.badge?.criteria) }
}

/** Topics on lines of `width`, a dot between two that share one; past `most` lines, how many more there are. */
function topicLines(topics, { width, size, most }) {
  const lay = (list) => list.reduce((lines, topic) => {
    const next = lines.length ? `${lines.at(-1)}  ·  ${topic}` : topic
    if (lines.length && widthOf('text', next, size) <= width) return [...lines.slice(0, -1), next]
    return [...lines, fitLines('text', topic, { width, sizes: [size], most: 1 }).lines[0]]
  }, [])
  for (let left = topics.length; left > 0; left -= 1) {
    const lines = lay(left === topics.length ? topics : [...topics.slice(0, left), `and ${topics.length - left} more`])
    if (lines.length <= most || left === 1) return lines
  }
  return []
}

/** The server a certificate that is not a library course's is checked on ("app.slatebox.com"), or null. */
export function verifiedByOf(view) {
  if (view?.issuedBy?.verifiedBy) return view.issuedBy.verifiedBy
  if (view?.issuedBy?.library !== false) return null
  try { return new URL(view.verifyUrl).host || null } catch { return null }
}

const FRAME = 30 // from the paper's edge to the frame: more than the 0.25 inch a home printer leaves white
const BAND = 26 // how wide the engraved band is

/** The engraved frame: four waves woven along each side, a rosette in each corner, and fine lines inside. */
function frameShapes(W, H, t) {
  const out = []
  const [x, y] = [FRAME + BAND / 2, FRAME + BAND / 2]
  const [w, h] = [W - 2 * x, H - 2 * y]
  const across = Math.round((w - 2 * BAND) / 24), downward = Math.round((h - 2 * BAND) / 24)
  for (const [tall, color] of [[BAND * 0.42, t.deep], [BAND * 0.18, t.own]]) {
    let d = ''
    for (const turn of [0, 1]) for (const far of [0, 1]) {
      d += wave(x + BAND, y + far * h, { waves: across, long: (w - 2 * BAND) / across, tall, turn })
      d += wave(x + far * w, y + BAND, { waves: downward, long: (h - 2 * BAND) / downward, tall, turn, down: true })
    }
    out.push({ d, stroke: color, width: 0.8 })
  }
  const outer = FRAME - 6, inner = FRAME + BAND + 6
  out.push({ d: rect(outer, outer, W - 2 * outer, H - 2 * outer), stroke: t.deep, width: 1.6 })
  out.push({ d: rect(inner, inner, W - 2 * inner, H - 2 * inner), stroke: t.deep, width: 0.8 })
  out.push({ d: rect(inner + 4, inner + 4, W - 2 * inner - 8, H - 2 * inner - 8), stroke: t.gold, width: 1.2 })
  const petals = [0, 1, 2].map((i) => wavyRing(BAND * 0.62, BAND * 0.3, 8, i / 3)).join('')
  for (const cx of [x, x + w]) for (const cy of [y, y + h]) {
    out.push({ d: circle(cx, cy, BAND * 0.95), fill: t.paper }, { d: petals, stroke: t.deep, width: 0.8, x: cx, y: cy, scale: 1 }, { d: circle(cx, cy, 3), fill: t.deep })
  }
  return out
}

/**
 * A certificate (certificates.mjs view) on a paper: { width, height, shapes, link: where its address may be pressed }.
 * code(url) → { size, path }: the code as dark squares (qr-svg.mjs).
 */
export function certificateLook(view, { paper = 'letter', code = null } = {}) {
  const { width: W, height: H } = PAPERS[paper] || PAPERS.letter
  const t = tones(view.badge?.color)
  const cx = W / 2
  const mid = (role, text, y, size, color, more) => ({ role, text, x: cx, y, size, color, anchor: 'middle', ...more })
  const title = plainLine(view.course?.title) || 'Course'
  const learner = plainLine(view.learner?.name) || 'Someone'
  const record = view.kind === 'completion-record'
  const issuer = plainLine(view.issuedBy?.name || view.issuer) || 'Slatebox'
  const learned = learnedOf(view)
  const facts = [view.score?.max ? `Score ${view.score.score} of ${view.score.max} (${view.score.percent}%)` : null, view.course?.version ? `Version ${view.course.version}` : null].filter(Boolean).join(' · ')

  // The middle: each piece says how far under the one before it stands; all of it shrinks together until it has room.
  const medalY = H - 192, medalR = 66
  const from = FRAME + BAND + 48, until = medalY - medalR - 16
  const lay = (k, large = 1) => {
    const set = []
    const put = (role, lines, size, color, gap, more) => lines.forEach((text, i) => set.push({ role, text, size, color, gap: i ? size * leadOf(role, lines, 1.1) : gap, more }))
    // (tall letters and an emoji stand higher than others: they keep clear of the line above, and what follows of the deepest)
    const over = (role, line, size, usual) => Math.max(usual, inkOf(shape(role, line).runs).up * size + 9 * k)
    const one = (role, value, options) => fitLines(role, value, { ...options, sizes: options.sizes.map((size) => size * k) })
    const by = one('strong', issuer, { width: 640, sizes: [20, 18, 16], most: 1 })
    put('strong', by.lines, by.size, t.quiet, by.size)
    const head = 50 * k
    put('title', [record ? 'Record of Completion' : 'Certificate of Completion'], head, t.deep, head * 1.16)
    put('italic', ['This certifies that'], 23 * k, t.quiet, 46 * k)
    // the name: one line as large as it goes, or two when one would make it small
    const single = one('name', learner, { width: W - 300, sizes: [90, 82, 74, 66, 60].map((size) => size * large), most: 1 })
    const name = single.cut ? one('name', learner, { width: W - 260, sizes: [58, 52, 46, 40].map((size) => size * large), most: 2 }) : single
    put('name', name.lines, name.size, t.ink, over('name', name.lines[0], name.size, name.size * 0.95 + 4 * k), { name: true, fromRight: isFromRight(learner) })
    set.push({ rule: true, gap: name.size * Math.max(0.36, inkOf(shape('name', name.lines.at(-1)).runs).down + 0.05) })
    put('italic', ['finished the course'], 23 * k, t.quiet, 36 * k)
    const course = one('title', title, { width: W - 290, sizes: [42, 38, 34, 30].map((size) => size * large), most: 2 })
    put('title', course.lines, course.size, t.deep, over('title', course.lines[0], course.size, course.size * 1.06), { fromRight: isFromRight(title) })
    const foot = inkOf(shape('title', course.lines.at(-1)).runs).down * course.size + 14 * k // (what follows keeps clear of the deepest letters)
    if (learned.label) put('strong', [learned.label], 15 * k, t.ink, Math.max(38 * k, foot + 11 * k))
    const said = learned.label ? { size: 16 * k, lines: topicLines(learned.topics, { width: 690, size: 16 * k, most: 3 }) } : one('text', learned.text, { width: 640, sizes: [16, 15, 14], most: 2 })
    said.lines.forEach((l, i) => set.push({ role: 'text', text: l, size: said.size, color: t.quiet, gap: i ? said.size * leadOf('text', said.lines, 1.42) : learned.label ? 25 * k : Math.max(36 * k, foot + 12 * k) }))
    if (facts) put('strong', [facts], 15 * k, t.ink, said.lines.length ? 30 * k : Math.max(38 * k, foot + 11 * k))
    return set
  }
  let set
  let tall
  // (then the name and the title alone, whose letters may stand so tall that two lines of each leave no room for the rest)
  for (const [k, large] of [[1], [0.95], [0.9], [0.85], [0.8], [0.75], [0.75, 0.9], [0.75, 0.8], [0.75, 0.7], [0.7, 0.65], [0.65, 0.65]]) {
    set = lay(k, large)
    tall = set.reduce((sum, piece) => sum + piece.gap, 0)
    if (tall <= until - from) break
  }
  let y = from + Math.max(0, (until - from - tall) * 0.45)
  const words = set.map((piece) => {
    y += piece.gap
    return piece.rule ? { d: `M${n(cx - 190)} ${n(y)}H${n(cx + 190)}`, stroke: t.gold, width: 1.8 } : mid(piece.role, piece.text, y, piece.size, piece.color, piece.more)
  })

  const left = 72 + (cx - medalR - 72) / 2 + 6, right = W - left
  const foot = medalY + 14
  const by = verifiedByOf(view)
  const under = [
    ...fitLines('text', `Issued by ${issuer}`, { width: 290, sizes: [13], most: 2 }).lines,
    ...(by ? [`verified by ${by}`] : []),
    ...(view.expiresAt ? [view.expired ? `Lapsed on ${writtenDate(view.expiresAt)}` : `Valid until ${writtenDate(view.expiresAt)}`] : []),
  ]
  // more than two lines under the date: it all stands higher, well clear of the certificate's number at the foot
  const dated = foot - Math.max(0, Math.min(4, under.length) - 2) * 15
  const url = String(view.verifyUrl || '')
  const shown = url.replace(/^https?:\/\//, '')
  const address = fitLines('mono', shown, { width: 326, sizes: [10, 9.4, 8.8], most: 1 })
  const drawn = code && url ? code(url) : null
  const SQUARE = 84
  const watermark = [0, 1, 2, 3, 4, 5].map((i) => wavyRing(190, 70, 12, i / 6)).join('')
  return {
    width: W, height: H, color: t.own, title: record ? 'Record of completion' : 'Certificate of completion',
    link: url ? { url, x: right - 165, y: foot - SQUARE - 22, width: 330, height: SQUARE + 62 } : null,
    shapes: [
      { d: rect(0, 0, W, H), fill: t.paper },
      { d: watermark, stroke: t.mist, width: 0.8, x: cx, y: H * 0.44, scale: 1 },
      ...frameShapes(W, H, t),
      ...words,
      ...ribbonTails({ x: cx, y: medalY, r: medalR * 0.84, color: view.badge?.color }),
      ...medalRound({ x: cx, y: medalY, r: medalR, color: view.badge?.color }),
      ...emblemShapes(emblemFor({ title: view.course?.title, badge: plainLine(view.badge?.name), projectId: view.course?.projectId }), { x: cx, y: medalY, size: 58, color: t.gold, weight: 5.4 }),
      { role: 'title', text: writtenDate(view.issuedAt), x: left, y: dated, size: 27, color: t.ink, anchor: 'middle' },
      { d: `M${n(left - 104)} ${n(dated + 13)}H${n(left + 104)}`, stroke: t.quiet, width: 0.8 },
      ...under.slice(0, 4).map((text, i) => ({ role: 'text', text, x: left, y: dated + 32 + i * 16, size: 13, color: view.expired && text.startsWith('Lapsed') ? '#8a3b00' : t.quiet, anchor: 'middle' })),
      ...(drawn ? [{ d: drawn.path, fill: t.ink, x: right - SQUARE / 2, y: foot - SQUARE + 12, scale: SQUARE / drawn.size }] : []),
      { role: 'strong', text: 'Scan to check it', x: right, y: foot + 34, size: 14, color: t.ink, anchor: 'middle' },
      { role: 'mono', text: address.lines[0], x: right, y: foot + 52, size: address.size, color: t.quiet, anchor: 'middle' },
      { role: 'mono', text: [`${record ? 'Record' : 'Certificate'} ${plainLine(view.certificateId)}`, view.entryHash ? `Record SHA-256 ${view.entryHash}` : null].filter(Boolean).join(' · '), x: cx, y: H - FRAME - BAND - 20, size: 8.4, color: t.quiet, anchor: 'middle' },
    ],
  }
}
