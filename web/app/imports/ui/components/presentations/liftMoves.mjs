// What a step shown in 3D asks of the engine's 3D view, as plain numbers and lists of notes: the camera's angle, the
// light, and who is lit, low, raised or kept flat. Read by the stage (liftStage.mjs), the stills and the planner
// (liftPlan.mjs), so a planned step, a played step and a printed page agree. Pure, no page.
import { STYLES } from './presentationStyles.mjs'
import { DECOR_ROLES } from './presentationBake.mjs'
import { noteWords, slateNoteBoxes } from './presentationDim.mjs'
import { LIFT_LOOKS, cleanLift } from '../../../api/common/presentation-lift.mjs'
import { contrast, parseColor, toHex } from '../../common/canvasTheme.mjs'

/** Each move's angle: tilt and turn in degrees, the strength of the lens, layers apart. */
export const MOVES = Object.freeze({
  rise: { tilt: 34, turn: 13, lens: 0.5, spread: 0 },
  follow: { tilt: 32, turn: 13, lens: 0.62, spread: 0 },
  layers: { tilt: 43, turn: -10, lens: 0.4, spread: 1 },
  hold: { tilt: 41, turn: 12, lens: 0.62, spread: 0 },
  stand: { tilt: 58, turn: 0, lens: 0.5, spread: 0 },
})
export const moveOf = (lift) => (Object.hasOwn(MOVES, lift?.move ?? '') ? lift.move : 'rise')

/** A frame this many times wider than high, or a column of notes this wide, is seen from the front, so its words keep their lines. */
const WIDE = 2.2
const ROW = { tilt: 36, turn: 0, lens: 0.5 }

const span = (a0, a1, b0, b1) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0))
/** Whether notes read as rows of text: two or more wide ones, one under the other. */
export function areRows(boxes) {
  const wide = boxes.filter((b) => b.width > WIDE * b.height)
  if (wide.length < 2 || wide.length < boxes.length * 0.6) return false
  const [first, ...rest] = wide
  return rest.every((b) => span(first.x, first.x + first.width, b.x, b.x + b.width) >= 0.6 * Math.min(first.width, b.width))
}

/** The smallest type that is read on a phone, in its own pixels. */
const LEAST_TYPE = 9
const around = (boxes) => {
  const [x, y] = [Math.min(...boxes.map((b) => b.x)), Math.min(...boxes.map((b) => b.y))]
  return { x, y, width: Math.max(...boxes.map((b) => b.x + b.width)) - x, height: Math.max(...boxes.map((b) => b.y + b.height)) - y }
}
/** Where points of the slate ([x, y, z], y down as on the canvas) are on a screen { w, h } in a shot: the engine's own camera (its project). ahead: how far before the eye, of 1 for the frame's own plane; none and less is behind it. */
export function pointsIn(shot, { w, h }, points) {
  const { frame, turn = 0, tilt = 0, lens = 0 } = shot, [t, k] = [(turn * Math.PI) / 180, (tilt * Math.PI) / 180], [st, ct, sk, ck] = [Math.sin(t), Math.cos(t), Math.sin(k), Math.cos(k)]
  const half = Math.max(frame.height, (frame.width * h) / w) / 2, far = lens < 0.01 ? Infinity : half / (Math.tan((17.5 * Math.PI) / 180) * lens)
  const [cx, cy, cz] = [frame.x + frame.width / 2, -(frame.y + frame.height / 2), frame.z || 0]
  return points.map(([x, y, z]) => {
    const [dx, dy, dz] = [x - cx, -y - cy, z - cz], depth = dx * st * sk - dy * ct * sk + dz * ck
    const size = ((far === Infinity ? 1 : far / Math.max(1e-6, far - depth)) * h) / (2 * half)
    return { x: w / 2 + (dx * ct + dy * st) * size, y: h / 2 - (-dx * st * ck + dy * ct * ck + dz * sk) * size, ahead: far === Infinity ? 1 : (far - depth) / far }
  })
}
/** Where a note is on the screen in a shot, from its foot to `high` over the slate. → { left, top, right, bottom } */
export function rectIn(shot, screen, { x, y, width, height }, high = 0) {
  const at = pointsIn(shot, screen, [0, high].flatMap((z) => [[x, y, z], [x + width, y, z], [x, y + height, z], [x + width, y + height, z]]))
  return { left: Math.min(...at.map((p) => p.x)), top: Math.min(...at.map((p) => p.y)), right: Math.max(...at.map((p) => p.x)), bottom: Math.max(...at.map((p) => p.y)) }
}
/** How high a note may stand in a shot, at the most: its own body (the engine's automatic thickness), on a plate, and raised as the cast has it. */
export function highIn({ up, stand }, id, box) { return stand?.includes(id) ? box.height : Math.min(40, box.width, box.height) + 8 + (up?.[id] ?? 0) }

/** Whether notes, all of them side by side in `width` pixels, can still be read. boxes: with `type`, their font size (null: no words). */
export function readsAt(boxes, width) {
  const types = boxes.map((b) => b.type).filter(Boolean)
  return !types.length || Math.min(...types) * (width / around(boxes).width) >= LEAST_TYPE
}
/**
 * Notes without the ones that others of them stand on: of a frame and what is in it, what is in it. Never without one in
 * `parts`: a drawn part is what the holes in it are about; nor without a card that has the words, with only an icon or a
 * picture on it.
 */
export function withoutPlates(ids, boxes, parts = new Set()) {
  const words = noteWords(boxes)
  const holds = (a, b) => b.x >= a.x && b.y >= a.y && b.x + b.width <= a.x + a.width && b.y + b.height <= a.y + a.height && b.width * b.height < a.width * a.height
  const kept = ids.filter((id) => {
    const on = parts.has(id) ? [] : ids.filter((other) => other !== id && holds(boxes.get(id), boxes.get(other)))
    return !on.length || Boolean(words?.has(id) && !on.some((other) => words.has(other)))
  })
  return kept.length ? kept : ids
}

/**
 * The angle of a lifted step: its move's, seen from the front for rows and wide frames, turned the other way on each
 * next step of a run, what the lift itself says on top, and all of it gentler on a phone held upright. A turn or a lean
 * that somebody chose stays there, for everybody: a lift has one of its own only where it was chosen, and what visitors
 * are sent does not say by whom (presentation-lift.mjs stepGivenOut).
 */
export function angleOf(lift, { rows = false, place = 0, phone = false } = {}) {
  const move = moveOf(lift)
  const base = { ...MOVES[move], ...(rows && (move === 'rise' || move === 'follow') ? ROW : null) }
  if (place % 2 && move !== 'layers' && move !== 'stand') base.turn = -base.turn
  const angle = Object.fromEntries(Object.entries(base).map(([key, value]) => [key, lift?.[key] ?? value]))
  if (phone) {
    const chosen = ['turn', 'tilt', 'lens'].filter((key) => lift?.[key] !== undefined)
    if (!chosen.includes('turn')) angle.turn *= 0.45
    if (!chosen.includes('tilt')) angle.tilt = Math.min(angle.tilt, move === 'layers' ? 40 : 28)
    angle.lens = Math.min(angle.lens, chosen.length ? 0.6 : 0.5)
  }
  return angle
}

/** Whether a scene needs the engine's part for scenes: a light or a space of its own, a low view or one from behind. */
export const asksScenes = (lift, angle = lift) => Boolean(lift && (lift.set || lift.light || lift.space || angle.tilt > 50 || Math.abs(angle.turn) > 60))
/** How far a camera leans where that part is not to be had. */
export const LEAN_MOST = 84

/** The camera's right and up over the slate, as [x, y, height], y down as on the slate. */
export function sides({ turn, tilt }) {
  const [t, k] = [turn, tilt].map((d) => (d * Math.PI) / 180)
  return { right: [Math.cos(t), -Math.sin(t), 0], up: [-Math.sin(t) * Math.cos(k), -Math.cos(t) * Math.cos(k), Math.sin(k)] }
}
/** A frame that fits, seen from as near and as far to the side as a scene says (near, x and y: presentation-lift.mjs). */
export function placed(frame, { near = 1, x = 0, y = 0 }, angle) {
  if (near === 1 && !x && !y) return frame
  const { right, up } = sides(angle)
  const at = [frame.x + frame.width / 2, frame.y + frame.height / 2, frame.z || 0].map((v, k) => v - (right[k] * x * frame.width + up[k] * y * frame.height) / 2)
  const [width, height] = [frame.width / near, frame.height / near]
  return { x: at[0] - width / 2, y: at[1] - height / 2, width, height, z: at[2] }
}

const SPACES = Object.freeze({
  stars: { top: '#050816', low: '#141b3d', floor: 0, pattern: 'stars' },
  paper: { top: '#f6efe0', low: '#efe5d1', floor: 0, pattern: 'grain' },
  drafting: { top: '#12468f', low: '#0f3b7a', floor: 0, pattern: 'grid' },
})
/** What is behind a scene as the engine draws it, or null: the slate's own ground, for a name this release does not know too. */
export function spaceOf(space) {
  if (space?.color) return { top: space.color, low: space.color, floor: 0 }
  if (space?.gradient) return { top: space.gradient.colors[0], low: space.gradient.colors.at(-1), floor: 0 }
  return (Object.hasOwn(SPACES, space?.name ?? '') && SPACES[space.name]) || null
}
/** The ink for words over a space, or null where their own reads: a dark or a light one that reads on both its ends, or the one that comes nearest. */
export function inkOver(ink, space, least = 4.5) {
  if (!space) return null
  const reads = (color) => Math.min(contrast(color, space.top), contrast(color, space.low))
  if (!ink || reads(ink) >= least) return null
  // (on any one color white or black reads at 4.58 or better)
  return ['#111827', '#ffffff', '#000000'].find((color) => reads(color) >= least) ?? (reads('#ffffff') > reads('#000000') ? '#ffffff' : '#000000')
}

/** On a dark slate the looks alone leave nearly one picture. Dusk and Night bring a light with them there, low and warm, and dim
 * and cool, as somebody would set it by hand (and can go on from it); Paper is Day there, and is not offered. */
const DARK_LIGHTS = Object.freeze({ dusk: { from: 200, high: 25, strength: 1.4, warmth: 1 }, night: { from: 320, high: 40, strength: 0.4, warmth: -1 } })
/** What choosing a look sets on a step. */
export const lookSet = (look, dark) => ({ look, ...(dark && Object.hasOwn(DARK_LIGHTS, look) && { light: { ...DARK_LIGHTS[look] } }) })
/** The looks worth choosing on this slate, and the one it has (`now`). */
export const looksOn = (dark, now) => LIFT_LOOKS.filter((look) => look === now || !(dark && look === 'paper'))

/** What the engine's looks leave of the slate's own ground, as linear light: out of the pool of light, and in it (its looks.ts;
 * scripts/present-words-in-light.test.mjs holds the two together). Day leaves it as it is. */
const LEFT_BY = Object.freeze({
  dusk: { light: [[0.27, 0.28, 0.37], [0.95, 0.955, 0.99]], dark: [[0.6, 0.6, 0.72], [4, 3.7, 2.8]] },
  night: { light: [[0.0075, 0.0095, 0.028], [0.72, 0.73, 0.84]], dark: [[0.35, 0.35, 0.5], [9, 8, 5.4]] },
  paper: { light: [[0.86, 0.855, 0.84], [1.03, 1.025, 1.01]], dark: [[0.86, 0.855, 0.84], [1.6, 1.5, 1.3]] },
  drafting: { light: [[0.72, 0.75, 0.84], [1.12, 1.1, 1.06]], dark: [[0.72, 0.75, 0.84], [1.12, 1.1, 1.06]] },
})
const toLinear = (v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
const toByte = (v) => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055))
/** The slate's ground (`surface`, `dark`: whether it is a dark one) as a look shows it: { low: where the light does not fall, high: where it does }, or null where it is as it was. */
export function groundIn(look, surface, dark = false) {
  const left = Object.hasOwn(LEFT_BY, look ?? '') && LEFT_BY[look][dark ? 'dark' : 'light'], own = left && parseColor(surface)
  if (!own || own.a < 1) return null
  const [low, high] = left.map((part) => toHex(Object.fromEntries(['r', 'g', 'b'].map((key, k) => [key, toByte(toLinear(own[key]) * part[k])]))))
  return { low, high }
}
/** The ink for words over the slate's own ground in a look (groundIn), or null where theirs still reads where the light does not
 * fall: that is where words stand, as a rule. Another one reads there too, and as well as may be in the light. `least`: what
 * reads; words that read worse on the slate itself are held to less. */
export function inkIn(ink, ground, surface, least = 4.5) {
  if (!parseColor(ink) || contrast(ink, ground.low) >= Math.min(least, contrast(ink, surface) * 0.75)) return null
  const reads = (color) => Math.min(contrast(color, ground.low), contrast(color, ground.high))
  const able = ['#111827', '#ffffff', '#000000'].filter((color) => contrast(color, ground.low) >= 4.5 || reads(color) >= 3)
  return able.find((color) => reads(color) >= least) ?? able.reduce((a, b) => (reads(b) > reads(a) ? b : a))
}
/** The edge that keeps words of this ink apart from what else may be behind them. */
export const edgeIn = (ink, { low, high }) => (contrast(ink, low) > contrast(ink, high) ? low : high)

/** How the talk gets to a step in 3D: { ms, feel } or { ms: 0, cut }. `usual`: the length nobody chose. */
export function glideOf(lift, usual) {
  const glide = lift?.glide
  if (glide?.cut) return { ms: 0, cut: true }
  return { ms: glide?.ms ?? usual, feel: ['soft', 'swoop'].includes(glide?.feel) ? glide.feel : 'smooth' }
}

const STYLE_LOOKS = { calm: 'day', journey: 'dusk', voyage: 'night', stage: 'night', neon: 'night', editorial: 'paper', sketch: 'paper', blueprint: 'drafting' }
/** The light of a lifted step: the lift's own, else by its move and the deck's style, else by the slate's ground. */
export function lookFor(lift, { style = null, dark = false, singled = true } = {}) {
  if (lift?.look) return lift.look
  if (moveOf(lift) === 'hold') return 'night'
  if (!singled) return 'day'
  return (Object.hasOwn(STYLES, style ?? '') && STYLE_LOOKS[style]) || (dark ? 'night' : 'dusk')
}

/** What a slate's notes and lines are for this: { nodes: Map id → options, links: [{ id, from, to }] }. */
export function slateParts(slate) {
  const nodes = new Map()
  const links = []
  for (const node of slate?.nodes || []) {
    if (node?.options?.id == null) continue
    nodes.set(String(node.options.id), node.options)
    for (const line of node.relationships?.associations || []) {
      if (line?.parentId != null && line.childId != null) links.push({ id: String(line.id ?? `${line.parentId}->${line.childId}`), from: String(line.parentId), to: String(line.childId) })
    }
  }
  return { nodes, links: [...new Map(links.map((link) => [link.id, link])).values()] }
}

/** How much of a broken line is there: what is left of it as a plain one, which is how 3D draws it. */
const DASHES = { dashed: 0.6, dotted: 0.4 }
/**
 * The slate for the 3D view, so that what it starts from is what the presenter draws: where the page paints a note's fill
 * over its border (BasePresent.jsx paint-order), half of the border is seen, and a dashed or dotted line is a plain, paler
 * one. A board is the notes the presenter has of it, not the plate the 3D editor puts in its place. `covered`: whether the
 * page paints a fill over its border.
 */
export function drawnSlate(slate, { covered = false } = {}) {
  const clear = (fill) => !fill || /^(transparent|none)$/i.test(fill)
  const { creative: _board, boards: _more, ...rest } = slate || {}
  return { ...rest, nodes: (slate?.nodes || []).map((node) => {
    const { options, relationships } = node
    const lines = relationships?.associations
    const broken = lines?.some((line) => Object.hasOwn(DASHES, line?.lineDash ?? ''))
    const half = covered && Number(options?.borderWidth) > 0 && !clear(options.backgroundColor)
    return !broken && !half ? node : {
      ...node,
      ...(half && { options: { ...options, borderWidth: Number(options.borderWidth) / 2 } }),
      ...(broken && { relationships: { ...relationships, associations: lines.map((line) => (Object.hasOwn(DASHES, line?.lineDash ?? '') ? { ...line, lineOpacity: Number(line.lineOpacity ?? 1) * DASHES[line.lineDash] } : line)) } }),
    }
  }) }
}

/** The words of a step that stay on the screen while the slate rises behind them, and what is drawn with them. */
const WORD_ROLES = new Set(['kicker', 'caption', 'headline', 'title', 'subtitle', 'number', 'quote', 'attribution', 'label', 'cta', 'underline', 'quoteMark', 'brace'])
/** The same of a note nobody's style drew: what the note is said to be (the engine's note key `role`). */
const NOTE_WORDS = new Set(['title', 'subtitle', 'kicker', 'body', 'stat', 'callout', 'source'])
const DECOR = new Set(DECOR_ROLES)
/** A note that is words and nothing else: no color, no picture under them. */
const wordsAlone = ({ text, backgroundColor, opacity, image, svgContent, borderWidth, borderOpacity }) => Boolean(String(text ?? '').trim()) && !image && !svgContent && (!backgroundColor || /^(transparent|none)$/i.test(backgroundColor) || Number(opacity) === 0) && !(Number(borderWidth) > 0 && Number(borderOpacity ?? 1) > 0)
/** The step's own notes that are its caption (a worn style's, or words the slate has for this step, said to be or alone), as ids in the order the slate draws them. */
export function captionIds(step, nodes) {
  const own = new Set((step?.own || []).map(String))
  const speaks = (options) => WORD_ROLES.has(options.styleRole) || (!options.styleRole && !options.image && !options.svgContent && (options.sbRole ? NOTE_WORDS.has(options.sbRole) : wordsAlone(options)))
  return [...nodes].filter(([id, options]) => own.has(id) && speaks(options)).map(([id]) => id)
}

/** The least of what the notes would have without the words, beside them; and as a share of the screen's height, where nothing is beside them. */
const BESIDE = 0.55
/** Where the words would lie over the notes all the same (a title in the middle): the least of that size worth being beside them. */
const CLEAR = 0.6
const ROOM = 0.45
/**
 * The room left around the notes a step holds, as margins of the screen { w, h }: clear of the words (boxes on the screen)
 * on whichever sides leave those notes largest. `edge`: what the page's controls need. Where the words leave too little on
 * every side, the notes keep a share of the screen and go behind them, and with `keep` never into that room of the controls (a credit stands there).
 */
export function roomBeside(words, { w, h }, edge, lit = [], keep = false) {
  const GAP = 12
  const all = { left: edge.left, top: edge.top, right: w - edge.right, bottom: h - edge.bottom }
  const box = lit.length ? { w: Math.max(...lit.map((b) => b.x + b.width)) - Math.min(...lit.map((b) => b.x)), h: Math.max(...lit.map((b) => b.y + b.height)) - Math.min(...lit.map((b) => b.y)) } : { w, h }
  const large = (r) => Math.min((r.right - r.left) / box.w, (r.bottom - r.top) / box.h)
  const inside = (side, low, high, own) => [own, ...words.map((b) => b[side] + (side === 'right' || side === 'bottom' ? GAP : -GAP)).filter((v) => v > low && v < high)]
  let best = null
  for (const left of inside('right', all.left, all.right, all.left)) for (const right of inside('left', all.left, all.right, all.right)) {
    if (right <= left) continue
    for (const top of inside('bottom', all.top, all.bottom, all.top)) for (const bottom of inside('top', all.top, all.bottom, all.bottom)) {
      const r = { left, top, right, bottom }
      if (bottom <= top || words.some((b) => b.left < right && b.right > left && b.top < bottom && b.bottom > top)) continue
      if (!best || large(r) > large(best) + 1e-6) best = r
    }
  }
  const beside = () => ({ top: best.top, bottom: h - best.bottom, left: best.left, right: w - best.right })
  if (best && large(best) >= BESIDE * large(all)) return beside()
  const out = { ...edge }
  for (const { top, bottom } of words) {
    if ((top + bottom) / 2 > h / 2) out.bottom = Math.max(out.bottom, h - top + GAP)
    else out.top = Math.max(out.top, bottom + GAP)
  }
  const over = out.top + out.bottom - h * (1 - ROOM)
  // the least each side keeps: with `keep` only what the words asked for gives way
  const [top, bottom] = keep ? [edge.top, edge.bottom] : [0, 0]
  const gives = out.top + out.bottom - top - bottom
  if (over > 0 && gives > 0) { const share = Math.max(0, 1 - over / gives); out.top = top + (out.top - top) * share; out.bottom = bottom + (out.bottom - bottom) * share; if (best && large(best) >= CLEAR * large({ left: out.left, top: out.top, right: w - out.right, bottom: h - out.bottom })) return beside() }
  return out
}

/** The order the light runs in: along the links between lit notes, from the ones nothing lit leads to. At most `most` lists. */
export function hopsOf(lit, links, most = 4) {
  const inside = links.filter((link) => lit.has(link.from) && lit.has(link.to) && link.from !== link.to)
  const reached = new Set([...lit].filter((id) => inside.some((link) => link.from === id) && !inside.some((link) => link.to === id)))
  if (!reached.size && inside.length) reached.add(inside[0].from)
  const hops = []
  const left = new Set(inside)
  while (left.size) {
    const next = [...left].filter((link) => reached.has(link.from))
    // a ring, or links that only meet at their ends: the rest go together
    const hop = next.length ? next : [...left]
    hop.forEach((link) => left.delete(link))
    hop.forEach((link) => reached.add(link.to))
    if (hops.length < most) hops.push([])
    hops[hops.length - 1].push(...hop.map((link) => link.id))
  }
  return hops
}

const meets = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
/**
 * Which heights of a talk are numbers. A step says it for all it shows (`exact: true`), or for the whole deck ('deck'). A
 * height belongs to its note, so a step that shows one of those notes too plays the same way, whatever it says itself,
 * and so does one whose 3D is turned on later. What a step shows: the notes in its box that it does not hide.
 * On a slate drawn to scale (`scaled`, below) every height is one, without a word from anybody: a table top is as thick as
 * it was drawn. Only a step that holds a note up, stands notes up or takes layers apart moves them, each with its own true shape.
 * → { notes: the ids drawn as their exact parts, on(index) } or null, when no step says so.
 */
export function exactHeights(steps, boxes, { scaled = false } = {}) {
  const said = steps.map((step) => cleanLift(step?.lift)?.exact)
  if (!scaled && !said.some(Boolean)) return null
  const all = [...boxes.keys()].map(String)
  if (said.includes('deck')) return { notes: all, on: () => true }
  if (scaled) return { notes: all, on: (index) => Boolean(said[index]) || !['hold', 'stand', 'layers'].includes(cleanLift(steps[index]?.lift)?.move) }
  const shown = steps.map((step) => {
    const gone = new Set((step.hide || []).map(String))
    return all.filter((id) => !gone.has(id) && (!step.box || meets(step.box, boxes.get(id))))
  })
  const exact = new Set(shown.flatMap((ids, k) => (said[k] ? ids : [])))
  return { notes: [...exact], on: (index) => Boolean(said[index]) || Boolean(shown[index]?.some((id) => exact.has(id))) }
}

/** Whether a slate has a real size: somebody said how long something on it is. */
export const drawnToScale = (slate) => Number(slate?.options?.space3d?.mmPerUnit) > 0

export const holds = (outer, inner) => inner !== outer && inner.x >= outer.x - 1 && inner.y >= outer.y - 1 && inner.x + inner.width <= outer.x + outer.width + 1 && inner.y + inner.height <= outer.y + outer.height + 1
  && outer.width * outer.height > inner.width * inner.height
/** The layers of a drawing, the notes that hold two others or more: → (id) → the layer it is or lies on, or undefined, as for a line's loose end, which is no note. */
export function layersOf(ids, boxes) {
  const frames = ids.filter((id) => ids.filter((other) => holds(boxes.get(id), boxes.get(other))).length >= 2)
  return (id) => (frames.includes(id) ? id : boxes.has(id) ? frames.find((frame) => holds(boxes.get(frame), boxes.get(id))) : undefined)
}
/** Whether a step's layers can be pulled apart: it shows two or more of them, and its heights are not numbers (exactHeights). */
export function pullsApart(slate, steps, index) {
  const { nodes } = slateParts(slate), { boxes } = slateNoteBoxes(slate?.nodes || [])
  const plain = [...nodes.keys()].filter((id) => !DECOR.has(nodes.get(id).styleRole) && boxes.get(id)?.width > 0), layerOf = layersOf(plain, boxes)
  const shown = (steps[index]?.nodeIds ?? []).map(String).filter((id) => plain.includes(id))
  if (new Set(shown.map(layerOf).filter(Boolean)).size < 2) return false
  const apart = steps.map((step, k) => (k === index ? { ...step, lift: { ...step.lift, move: 'layers' } } : step))
  return !exactHeights(apart, boxes, { scaled: drawnToScale(slate) })?.on(index)
}

const area = (box) => (box ? box.width * box.height : 0)
const RAISED = 16

/**
 * Who is lit, hidden, flat, low and raised on a step: the engine's SolidCast. levels: what the flat stage shows each note
 * at (livePresenter.mjs emphasis: 0 hidden, 1 lit). framed: whether a note is in the step's frame. words: the notes the
 * page draws itself. exact: the heights are numbers, so the light alone says what a step is about.
 */
export function castOf({ lift = null, levels, parts, deck, boxes, words = [], framed = () => true, all = false, exact = Boolean(lift?.exact) }) {
  const { nodes, links } = parts
  const decor = new Set([...(deck?.decor || []).map(String), ...[...nodes].filter(([, options]) => DECOR.has(options.styleRole)).map(([id]) => id)])
  const spoken = new Set(words)
  const hidden = [...nodes.keys()].filter((id) => spoken.has(id) || levels.get(id) === 0)
  const gone = new Set(hidden)
  const flat = [...decor].filter((id) => !gone.has(id))
  const lit = new Set([...nodes.keys()].filter((id) => !gone.has(id) && !decor.has(id) && levels.get(id) === 1))
  const cast = { hidden, flat, ...(all ? {} : { lit: [...lit, ...flat] }), ...(exact && { exact }) }
  if (!lift) return cast
  const move = moveOf(lift)
  if (exact) return move === 'follow' ? { ...cast, hops: hopsOf(lit, links) } : cast
  if (move === 'layers') return cast
  if (move === 'stand') return { ...cast, stand: [...lit] }
  if (move === 'hold') {
    const solid = [...lit].filter((id) => nodes.get(id).solidKind !== 'cut' && nodes.get(id).solidKind !== 'flat')
    const part = solid.sort((a, b) => area(boxes.get(b)) - area(boxes.get(a)))[0]
    const box = boxes.get(part)
    if (!box) return cast
    const height = 0.23 * Math.max(box.width, box.height)
    const up = { [part]: height }
    for (const { from, to } of links) {
      const other = from === part ? to : to === part ? from : null
      if (other && !gone.has(other)) up[other] ??= height * 0.94
    }
    return { ...cast, up }
  }
  const inFrame = [...nodes.keys()].filter((id) => !gone.has(id) && !decor.has(id) && framed(id))
  const bright = inFrame.filter((id) => lit.has(id))
  if (!all && bright.length < inFrame.length) {
    cast.up = Object.fromEntries([...lit].map((id) => [id, RAISED]))
    if (bright.length >= inFrame.length * 0.6) cast.low = inFrame.filter((id) => !lit.has(id))
  }
  if (move === 'follow') cast.hops = hopsOf(lit, links)
  return cast
}
