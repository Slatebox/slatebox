// A presentation's points drawn as places on a journey, not as a tree of rounded boxes: where 3D is turned on,
// create_presentation from a topic or an outline draws them so (server/actions/presentations.mjs drawDeckSource).
// Each section is an island with its own outline, its own body when it rises, a drawing of what it is about, and its
// points on tags of different cuts. The planner names a section's `shape`, `body`, `surface` and `drawing`
// (TALK_LOOKS, asked for in the planPoints tool); what it leaves out, or no planner ran for, is chosen here from the
// section's own words, and two neighbors never look the same. Pure: the engine's applier draws the plans.
import { DECK_GLYPHS, note, plansOf } from './library-decks/kit.mjs'
import { blobPts, cap, circ, gear, hole, ngon, pathBox, petals, poly, smooth, starPts } from './library-talks/shapes.mjs'

/** Outlines of a section, around a middle. All of them our own arithmetic. */
const SHAPES = {
  hexagon: (x, y, r) => poly(ngon(x, y, r, 6)),
  petals: (x, y, r) => petals(x, y, r * 0.96, 8, 0.72, 0.92),
  gear: (x, y, r) => gear(x, y, r, 12, 0.14),
  star: (x, y, r) => poly(starPts(x, y, r * 1.08, r * 0.74, 8)),
  circle: (x, y, r) => circ(x, y, r * 0.96),
  shield: (x, y, r) => `M${x} ${y - r}L${x + r * 0.9} ${y - r * 0.66}V${y + r * 0.1}C${x + r * 0.9} ${y + r * 0.62} ${x + r * 0.45} ${y + r * 0.88} ${x} ${y + r}C${x - r * 0.45} ${y + r * 0.88} ${x - r * 0.9} ${y + r * 0.62} ${x - r * 0.9} ${y + r * 0.1}V${y - r * 0.66}Z`,
  drop: (x, y, r) => `M${x} ${y - r * 1.12}C${x + r * 0.42} ${y - r * 0.6} ${x + r * 0.92} ${y - r * 0.2} ${x + r * 0.92} ${y + r * 0.2}C${x + r * 0.92} ${y + r * 0.7} ${x + r * 0.5} ${y + r} ${x} ${y + r}C${x - r * 0.5} ${y + r} ${x - r * 0.92} ${y + r * 0.7} ${x - r * 0.92} ${y + r * 0.2}C${x - r * 0.92} ${y - r * 0.2} ${x - r * 0.42} ${y - r * 0.6} ${x} ${y - r * 1.12}Z`,
  arch: (x, y, r) => `M${x - r * 0.9} ${y + r}V${y - r * 0.1}C${x - r * 0.9} ${y - r * 0.66} ${x - r * 0.5} ${y - r} ${x} ${y - r}C${x + r * 0.5} ${y - r} ${x + r * 0.9} ${y - r * 0.66} ${x + r * 0.9} ${y - r * 0.1}V${y + r}Z`,
  kite: (x, y, r) => poly([[x, y - r * 1.1], [x + r * 0.96, y - r * 0.1], [x, y + r * 1.1], [x - r * 0.96, y - r * 0.1]]),
  blob: (x, y, r) => smooth(blobPts(x, y, r, r * 0.96, Math.round(x) % 17, 0.12, 10)),
}
/** The drawings a section may carry: the deck glyphs that are things, and a few more of our own. */
const DRAWINGS = {
  ...Object.fromEntries(['key', 'shield', 'chat', 'headset', 'laptop', 'check', 'flag', 'pin', 'bulb', 'cards', 'packet', 'gavel'].map((name) => [name, DECK_GLYPHS[name]])),
  clock: { w: 100, h: 100, d: circ(50, 50, 50) + hole(50, 50, 39) + 'M45 20H55V48L74 62L68 70L45 54Z' },
  people: { w: 120, h: 100, d: circ(38, 26, 22) + 'M0 100C0 70 14 56 38 56C62 56 76 70 76 100Z' + circ(88, 34, 17) + 'M84 100C84 80 80 66 74 60C96 54 120 66 120 100Z' },
  chart: { w: 100, h: 100, d: 'M0 60H22V100H0ZM39 34H61V100H39ZM78 0H100V100H78Z' },
  rocket: { w: 80, h: 120, d: 'M40 0C62 20 64 50 60 84H20C16 50 18 20 40 0ZM40 28A11 11 0 1 0 40 50A11 11 0 1 0 40 28ZM14 58L0 92H15ZM66 58L80 92H65ZM28 92H52L40 120Z' },
  leaf: { w: 100, h: 100, d: 'M100 0C100 62 74 88 34 84L12 100L4 92L22 74C18 34 44 4 100 0Z' },
  heart: { w: 100, h: 90, d: 'M50 90C20 66 0 48 0 26C0 10 12 0 26 0C36 0 46 6 50 16C54 6 64 0 74 0C88 0 100 10 100 26C100 48 80 66 50 90Z' },
  coin: { w: 100, h: 100, d: circ(50, 50, 50) + hole(50, 50, 40) + poly(starPts(50, 50, 28, 12, 5)) },
  globe: { w: 100, h: 100, d: circ(50, 50, 50) + 'M46 8C34 18 28 32 28 46H46ZM54 8V46H72C72 32 66 18 54 8ZM8 54C10 70 20 84 34 90C26 80 21 68 20 54ZM92 54H80C79 68 74 80 66 90C80 84 90 70 92 54Z' },
}
const BODIES = ['slab', 'dome', 'ball', 'gem', 'drum', 'puff', 'panel']
const SURFACES = ['matte', 'glossy', 'glass', 'metal']
/** What a planner may choose from, by the field it fills. */
export const TALK_LOOKS = Object.freeze({ shape: Object.freeze(Object.keys(SHAPES)), body: Object.freeze(BODIES), surface: Object.freeze(SURFACES), drawing: Object.freeze(Object.keys(DRAWINGS)) })

/** The body each outline is best as, and what it is made of. */
const SUITS = { hexagon: 'gem glossy', petals: 'puff', gear: 'drum metal', star: 'gem', circle: 'ball glossy', shield: 'dome', drop: 'ball glass', arch: 'slab', kite: 'gem glass', blob: 'puff glossy' }
/** Words that say which drawing a section wants. */
const SAYS = [
  [/\b(cost|price|budget|money|pay|revenue|sales?|profit)/i, 'coin'], [/\b(time|when|schedule|deadline|hours?|days?|weeks?|calendar|slow|fast)/i, 'clock'],
  [/\b(team|people|customers?|users?|who|hir|roles?|community|students?)/i, 'people'], [/\b(grow|results?|metrics?|numbers?|measure|data|track|progress|key results)/i, 'chart'],
  [/\b(launch|start|begin|first steps?|kick)/i, 'rocket'], [/\b(secur|protect|safe|risk|trust|privacy)/i, 'shield'], [/\b(access|sign.?in|password|unlock)/i, 'key'],
  [/\b(talk|feedback|speak|listen|messag|communicat|meeting)/i, 'chat'], [/\b(support|help|service)/i, 'headset'], [/\b(software|app|website|online|tool|code|comput)/i, 'laptop'],
  [/\b(rules?|legal|law|polic|complian)/i, 'gavel'], [/\b(world|global|market|countr|region|climate)/i, 'globe'], [/\b(nature|green|energy|sustain|food|plant)/i, 'leaf'],
  [/\b(health|care|love|well.?being|patient)/i, 'heart'], [/\b(where|place|location|map|site)/i, 'pin'], [/\b(learn|teach|train|study|practice|lesson)/i, 'cards'],
  [/\b(goals?|next|plan|target|vision|mission|objective)/i, 'flag'], [/\b(done|agree|check|quality|decid)/i, 'check'], [/\b(send|deliver|ship|mail)/i, 'packet'], [/\b(why|idea|what|insight|matter)/i, 'bulb'],
]
/** Ground, ink, the islands, and a loud color for each section. */
const PAINTS = [
  { ground: '#F6EFE2', ink: '#2B2119', island: '#EADFC9', tag: '#FFFAF0', loud: ['#D9532C', '#2F8F9D', '#E2A72E', '#6B8F3C', '#8A4FA3', '#C23B5B'] },
  { ground: '#12203A', ink: '#F3F6FF', island: '#1D3158', tag: '#E8EEFF', loud: ['#FF7A59', '#4DD0B5', '#FFC93C', '#8FA8FF', '#FF9EC4', '#7FD1F2'] },
  { ground: '#DDF0E6', ink: '#12342A', island: '#C2E2D1', tag: '#F8FFFB', loud: ['#0F7A5A', '#F2683C', '#F4B92F', '#3167C8', '#B23A6E', '#5A8F2C'] },
  { ground: '#FFE3DA', ink: '#3B1020', island: '#FBC9BB', tag: '#FFF8F4', loud: ['#B3123C', '#1F6F8B', '#E48A1C', '#5B3FA0', '#2E7D4F', '#D9527A'] },
]
const hash = (text) => [...String(text)].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)) % 1e6, 7)
/** Dark or white words, whichever reads on a color. */
const inkOn = (color) => { const [r, g, b] = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16)); return r * 0.299 + g * 0.587 + b * 0.114 > 150 ? '#1B1B1B' : '#FFFFFF' }

/** Each section's look: what the planner chose where it is one of ours, else what its words say; no two in a row alike. */
export function looksFor(sections, given = []) {
  const shapes = TALK_LOOKS.shape, drawings = TALK_LOOKS.drawing, taken = new Set()
  let last = null
  return sections.map((section, index) => {
    const asked = given.find((one) => one?.heading && String(one.heading).trim().toLowerCase() === section.text.trim().toLowerCase()) || {}
    const from = hash(section.text), turned = (list) => list.map((_, k) => list[(from + k) % list.length])
    const shape = shapes.includes(asked.shape) && !taken.has(asked.shape) ? asked.shape : turned(shapes).find((name) => !taken.has(name))
    const [suit, stuff] = SUITS[shape].split(' ')
    let body = BODIES.includes(asked.body) ? asked.body : suit
    if (body === last?.body) body = BODIES[(BODIES.indexOf(body) + 1 + (index % 2)) % BODIES.length]
    const surface = SURFACES.includes(asked.surface) ? asked.surface : stuff
    const says = SAYS.filter(([words]) => words.test(section.text)).map(([, name]) => name), kept = says.find((name) => !taken.has(name))
    const drawing = drawings.includes(asked.drawing) && !taken.has(asked.drawing) ? asked.drawing : kept || turned(drawings).find((name) => !taken.has(name))
    taken.add(shape).add(drawing) // (a shield is on both lists: one of them is enough)
    last = { shape, body, form: [body, surface].filter(Boolean).join(' '), drawing }
    return last
  })
}

/** The cuts of a point's tag, taken in turn. */
const TAGS = [
  (x, y, w, h) => cap(x, y, w, h),
  (x, y, w, h) => poly([[x, y], [x + w - h * 0.42, y], [x + w, y + h / 2], [x + w - h * 0.42, y + h], [x, y + h], [x + h * 0.24, y + h / 2]]),
  (x, y, w, h) => poly([[x + h * 0.3, y], [x + w, y], [x + w, y + h * 0.7], [x + w - h * 0.3, y + h], [x, y + h], [x, y + h * 0.3]]),
  (x, y, w, h) => `M${x} ${y + h * 0.5}C${x} ${y + h * 0.1} ${x + h * 0.4} ${y} ${x + h} ${y}H${x + w}V${y + h * 0.5}C${x + w} ${y + h * 0.9} ${x + w - h * 0.4} ${y + h} ${x + w - h} ${y + h}H${x}Z`,
]
const SECTIONS = { least: 2, most: 8 }, POINTS_MOST = 5, STEP = 1020, R = 165

/**
 * The plans that draw an outline's model (parseOutline: { root: { text, children } }) as a journey. `looks`: what the
 * planner chose, [{ heading, shape, body, surface, drawing }].
 * → { plans, notes, lines }, or null when the outline is not a title, two to eight sections and their points (deeper or
 * longer ones stay a mind map).
 */
export function talkPlans(model, { looks = [] } = {}) {
  const root = model?.root, sections = root?.children || []
  if (!root?.text || sections.length < SECTIONS.least || sections.length > SECTIONS.most) return null
  if (sections.some((section) => (section.children || []).length > POINTS_MOST || (section.children || []).some((point) => point.children?.length))) return null
  const paint = PAINTS[hash(root.text) % PAINTS.length], look = looksFor(sections, looks), notes = [], lines = []
  const shaped = (id, text, d, style) => {
    const [left, top, right, bottom] = pathBox(d)
    notes.push(note(id, text, { x: left, y: top, width: right - left, height: bottom - top }, style, { name: id.replace(/-?\d+.*$/, '') || 'outline', d }))
  }
  const plain = { backgroundColor: 'transparent', foregroundColor: paint.ink, textXAlign: 'left' }
  notes.push(note('talk-title', root.text, { x: 0, y: -500, width: Math.min(3000, sections.length * STEP), height: 400 }, { ...plain, fontSize: root.text.length > 40 ? 120 : 170, fontWeight: 800, textYAlign: 'middle', role: 'title' }))
  sections.forEach((section, i) => {
    const points = section.children || [], x = i * STEP, y = [0, 210, -60, 170][i % 4], loud = paint.loud[i % paint.loud.length], { shape, form, drawing } = look[i]
    const tall = Math.max(560, 250 + points.length * 112)
    shaped(`island-${i}`, '', smooth(blobPts(x + 430, y + tall / 2, 480, tall / 2 + 40, i + 3, 0.07, 12)), { backgroundColor: paint.island, solid: { thickness: 14, form: 'slab' } })
    shaped(`section-${i}`, '', SHAPES[shape](x + 190, y + 200, R), { backgroundColor: loud, solid: { thickness: 70, form } })
    const glyph = DRAWINGS[drawing], size = 132 / Math.max(glyph.w, glyph.h)
    notes.push(note(`drawing-${i}`, '', { x: x + 190 - (glyph.w * size) / 2, y: y + 200 - (glyph.h * size) / 2, width: glyph.w * size, height: glyph.h * size }, { backgroundColor: inkOn(loud), solid: { thickness: 16, form: 'slab' } }, { name: drawing, d: glyph.d }))
    notes.push(note(`heading-${i}`, section.text, { x: x + 385, y: y + 60, width: 470, height: 130 }, { ...plain, fontSize: section.text.length > 26 ? 40 : 52, fontWeight: 800, textYAlign: 'middle', role: 'subtitle' }))
    points.forEach((point, k) => {
      const id = `point-${i}-${k}`, left = x + 395 + [0, 34, 12, 44, 22][k]
      shaped(id, point.text, TAGS[(i + k) % TAGS.length](left, y + 206 + k * 112, 440, 92), { backgroundColor: paint.tag, foregroundColor: '#1B1B1B', fontSize: point.text.length > 60 ? 20 : 24, fontWeight: 600, solid: { thickness: 22, form: ['slab', 'panel'][(i + k) % 2] } })
      lines.push({ kind: 'connect_nodes', from: { ids: [`section-${i}`] }, to: { ids: [id] }, style: { lineType: 'curved', lineWidth: 4, lineColor: loud, showChildArrow: false } })
    })
    if (i) lines.push({ kind: 'connect_nodes', from: { ids: [`island-${i - 1}`] }, to: { ids: [`island-${i}`] }, style: { lineType: 'curved', lineWidth: 10, lineColor: paint.loud[(i - 1) % paint.loud.length], showChildArrow: true } })
  })
  const background = { message: 'Set the canvas background', operations: [{ kind: 'update_slate', changes: { background: { color: paint.ground } } }] }
  return { plans: [background, ...plansOf('Draw the points', [...notes, ...lines])], notes: notes.length, lines: lines.length, looks: look }
}
