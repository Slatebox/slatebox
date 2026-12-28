// What a step shown in 3D asks of the engine's 3D view, as plain numbers and lists of notes: the camera's angle, the
// light, and who is lit, low, raised or kept flat. Read by the stage (liftStage.mjs), the stills and the planner
// (liftPlan.mjs), so a planned step, a played step and a printed page agree. Pure, no page.
import { STYLES } from './presentationStyles.mjs'
import { DECOR_ROLES } from './presentationBake.mjs'
import { cleanLift } from '../../../api/common/presentation-lift.mjs'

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
/** Whether notes, all of them side by side in `width` pixels, can still be read. boxes: with `type`, their font size (null: no words). */
export function readsAt(boxes, width) {
  const types = boxes.map((b) => b.type).filter(Boolean)
  return !types.length || Math.min(...types) * (width / around(boxes).width) >= LEAST_TYPE
}
/** Notes without the ones that others of them stand on: of a frame and what is in it, what is in it. Never without one in `parts`: a drawn part is what the holes in it are about. */
export function withoutPlates(ids, boxes, parts = new Set()) {
  const holds = (a, b) => b.x >= a.x && b.y >= a.y && b.x + b.width <= a.x + a.width && b.y + b.height <= a.y + a.height && b.width * b.height < a.width * a.height
  const kept = ids.filter((id) => parts.has(id) || !ids.some((other) => other !== id && holds(boxes.get(id), boxes.get(other))))
  return kept.length ? kept : ids
}

/** As far as this camera goes. A step may keep a wider angle (presentation-lift.mjs): the release that plays it keeps it whole. */
const REACH = Object.freeze({ turn: [-25, 25], tilt: [10, 45] })
const reached = (move, key, value) => {
  if (value === undefined || !REACH[key]) return value
  const [least, most] = REACH[key]
  return Math.min(key === 'tilt' && move === 'stand' ? 60 : most, Math.max(least, value))
}

/**
 * The angle of a lifted step: its move's, seen from the front for rows and wide frames, turned the other way on each
 * next step of a run, what the lift itself says on top, and all of it gentler on a phone held upright.
 */
export function angleOf(lift, { rows = false, place = 0, phone = false } = {}) {
  const move = moveOf(lift)
  const base = { ...MOVES[move], ...(rows && (move === 'rise' || move === 'follow') ? ROW : null) }
  if (place % 2 && move !== 'layers' && move !== 'stand') base.turn = -base.turn
  const angle = Object.fromEntries(Object.entries(base).map(([key, value]) => [key, reached(move, key, lift?.[key]) ?? value]))
  if (phone) {
    angle.turn *= 0.45
    angle.tilt = Math.min(angle.tilt, move === 'layers' ? 40 : 28)
    angle.lens = Math.min(angle.lens, 0.5)
  }
  return angle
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
  if (best && large(best) >= BESIDE * large(all)) return { top: best.top, bottom: h - best.bottom, left: best.left, right: w - best.right }
  const out = { ...edge }
  for (const { top, bottom } of words) {
    if ((top + bottom) / 2 > h / 2) out.bottom = Math.max(out.bottom, h - top + GAP)
    else out.top = Math.max(out.top, bottom + GAP)
  }
  const over = out.top + out.bottom - h * (1 - ROOM)
  // the least each side keeps: with `keep` only what the words asked for gives way
  const [top, bottom] = keep ? [edge.top, edge.bottom] : [0, 0]
  const gives = out.top + out.bottom - top - bottom
  if (over > 0 && gives > 0) { const share = Math.max(0, 1 - over / gives); out.top = top + (out.top - top) * share; out.bottom = bottom + (out.bottom - bottom) * share }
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
 * → { notes: the ids drawn as their exact parts, on(index) } or null, when no step says so.
 */
export function exactHeights(steps, boxes) {
  const said = steps.map((step) => cleanLift(step?.lift)?.exact)
  if (!said.some(Boolean)) return null
  const all = [...boxes.keys()].map(String)
  if (said.includes('deck')) return { notes: all, on: () => true }
  const shown = steps.map((step) => {
    const gone = new Set((step.hide || []).map(String))
    return all.filter((id) => !gone.has(id) && (!step.box || meets(step.box, boxes.get(id))))
  })
  const exact = new Set(shown.flatMap((ids, k) => (said[k] ? ids : [])))
  return { notes: [...exact], on: (index) => Boolean(said[index]) || Boolean(shown[index]?.some((id) => exact.has(id))) }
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
