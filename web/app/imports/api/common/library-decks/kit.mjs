// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The kit the library's catalog decks are drawn with (library-decks/: the Lapsus$ story, Passkeys explained, NIST CSF
// 2.0 in 10 minutes). The slate IS the presentation: every title, number, quote, icon, citation and stage light is a
// real note (or the slate's own background), drawn by the engine's applier (applyPlanToJSON), so a copy opens a slate
// that looks like the deck and Present plays the same notes. The deck is a version 5 deck (presentationBake.mjs): one
// camera move per step over the drawn slate, each named with the camera journey vocabulary (course-journey.mjs:
// overview, zoom, pan, push, pull, hold; context, compare, follow, detail, connect, arrive) so a deck can be checked
// for a varied journey the way a course is.
//
// A deck entry: { slug, title, summary, description, background, ops(), steps, attribution }.
//   ops()  the applier operations that draw the slate (notes first, then lines; any count, run 50 at a time)
//   steps  [{ id, move, reason, focus: [ids] | 'all', layout?, lit?: [ids] | 'all', own?: [ids], hide?: [ids], fill?, roll?, deep?,
//            duration?, kicker?, narrative, phoneFocus?: [ids], lift?, hold?: [ids] }]
//          focus: the notes the camera frames (their union box, padded); lit: the notes at full strength (default the
//          focus); own: notes that come in once the camera lands; hide: notes not shown on this step; phoneFocus: what a
//          phone frames instead (a narrow screen cannot read a wide frame); lift: the step stands up (presentation-lift.mjs),
//          hold: the notes the 3D camera keeps in view then (default the focus). How high a note stands is on the note:
//          style.solid { thickness, base, kind, form }. A deck with a whole scene in 3D: scene.mjs.
import { ROLE_ICONS } from '../architecture/role-icons.mjs'
import { cleanLift } from '../presentation-lift.mjs'

export const DECK_VERSION = 5
export const DECK_MOVES = Object.freeze(['overview', 'zoom', 'pan', 'push', 'pull', 'hold'])
export const DECK_REASONS = Object.freeze(['context', 'compare', 'follow', 'detail', 'connect', 'arrive'])
const PLAN_SIZE = 50

/**
 * Glyphs drawn for these decks (our own outlines, in their own boxes: w by h units, from 0,0): the objects the
 * stories need that the role icons do not have. Never a company, agency or project mark.
 */
export const DECK_GLYPHS = Object.freeze({
  key: { w: 100, h: 44, d: 'M22 0A22 22 0 1 1 22 44A22 22 0 1 1 22 0ZM22 13A9 9 0 1 0 22 31A9 9 0 1 0 22 13ZM43 16L100 16L100 28L90 28L90 42L80 42L80 28L72 28L72 37L62 37L62 28L43 28Z' },
  shield: { w: 80, h: 100, d: 'M40 0L80 14L80 46C80 74 62 92 40 100C18 92 0 74 0 46L0 14Z' },
  sim: { w: 72, h: 100, d: 'M0 0L52 0L72 20L72 100L0 100ZM16 40L16 84L56 84L56 40Z' },
  chat: { w: 100, h: 90, d: 'M12 0L88 0Q100 0 100 12L100 56Q100 68 88 68L40 68L18 90L22 68L12 68Q0 68 0 56L0 12Q0 0 12 0Z' },
  headset: { w: 100, h: 100, d: 'M50 0C22 0 4 20 4 48L4 54L18 54L18 48C18 28 32 14 50 14C68 14 82 28 82 48L82 54L96 54L96 48C96 20 78 0 50 0ZM0 54L0 86L24 86L24 54ZM76 54L76 86L100 86L100 54ZM84 86L84 90Q84 94 76 94L56 94L56 100L76 100Q90 100 90 90L90 86Z' },
  siren: { w: 90, h: 100, d: 'M10 90L10 50C10 26 26 10 45 10C64 10 80 26 80 50L80 90ZM0 90L90 90L90 100L0 100Z' },
  rewind: { w: 100, h: 60, d: 'M48 0L48 60L0 30ZM100 0L100 60L52 30Z' },
  gavel: { w: 100, h: 100, d: 'M38 0L64 26L42 48L16 22ZM50 44L56 38L96 78L90 84ZM0 88L52 88L52 100L0 100Z' },
  quote: { w: 100, h: 76, d: 'M0 40Q0 0 40 0L40 14Q16 16 16 38L40 38L40 76L0 76ZM60 40Q60 0 100 0L100 14Q76 16 76 38L100 38L100 76L60 76Z' },
  laptop: { w: 100, h: 64, d: 'M10 0L90 0L90 52L10 52ZM16 6L16 46L84 46L84 6ZM0 55L100 55L96 64L4 64Z' },
  shard: { w: 100, h: 100, d: 'M0 0L100 30L36 100Z' },
  check: { w: 100, h: 78, d: 'M0 44L14 30L36 52L86 0L100 14L36 78Z' },
  cross: { w: 100, h: 100, d: 'M14 0L50 36L86 0L100 14L64 50L100 86L86 100L50 64L14 100L0 86L36 50L0 14Z' },
  // education and team decks (2026-12-08): a flag (where learners are going), a map pin (where they are now), a light
  // bulb (an insight), a stack of flash cards (recall)
  flag: { w: 100, h: 100, d: 'M0 0L12 0L12 100L0 100ZM12 4L100 4L80 30L100 56L12 56Z' },
  pin: { w: 80, h: 100, d: 'M40 0C62 0 80 18 80 40C80 66 40 100 40 100C40 100 0 66 0 40C0 18 18 0 40 0ZM40 22A18 18 0 1 0 40 58A18 18 0 1 0 40 22Z' },
  bulb: { w: 100, h: 100, d: 'M50 0C78 0 96 20 96 44C96 62 84 72 76 82L76 90L24 90L24 82C16 72 4 62 4 44C4 20 22 0 50 0ZM28 94L72 94L72 100L28 100Z' },
  cards: { w: 100, h: 80, d: 'M14 0L100 0L100 64L92 64L92 8L14 8ZM0 16L86 16L86 80L0 80Z' },
  packet: { w: 100, h: 64, d: 'M8 0L92 0Q100 0 100 8L100 56Q100 64 92 64L8 64Q0 64 0 56L0 8Q0 0 8 0ZM8 8L50 38L92 8L92 12L50 44L8 12Z' },
})

const round = (v) => Math.round(v)
const plain = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v)

/** A note: an add_nodes operation. shape is an engine shape name or { name, d } (a custom outline). */
export function note(id, text, box, style = {}, shape = 'rectangle') {
  return {
    kind: 'add_nodes', count: 1, ids: [id], text: text ?? '', shape,
    x: round(box.x), y: round(box.y), width: Math.max(20, round(box.width)), height: Math.max(20, round(box.height)),
    style: { borderWidth: 0, ...style },
  }
}

/**
 * A filled card with its words set inside it (the engine sets a note's words edge to edge, so words on a fill sit in
 * their own note, inset by `pad`): [card, `${id}-text`]. A step that lights, reveals or hides the card does the same to
 * its words (deckOf).
 */
export function boxed(id, text, box, { pad = 32, words = {}, ...style } = {}, shape = 'roundedrectangle') {
  const fill = style.backgroundColor || '#ffffff'
  return [
    note(id, '', box, style, shape),
    note(`${id}-text`, text, { x: box.x + pad, y: box.y + pad * 0.8, width: box.width - 2 * pad, height: box.height - 1.6 * pad }, { backgroundColor: fill, opacity: 0, textXAlign: 'left', textYAlign: 'middle', ...words }),
  ]
}

/**
 * An icon: a role icon (role-icons.mjs, Noun Project, CC0, credited) or a deck glyph (DECK_GLYPHS), as a note in one
 * color. size: its longer side. at: its top left corner.
 */
export function icon(id, key, at, { size = 80, color = '#ffffff', ...style } = {}) {
  const role = ROLE_ICONS[key]
  const glyph = DECK_GLYPHS[key]
  if (!role && !glyph) throw new Error(`no icon ${key}`)
  const aspect = role ? role.aspect : glyph.w / glyph.h
  const width = aspect >= 1 ? size : size * aspect
  const height = aspect >= 1 ? size / aspect : size
  const shape = role
    ? { name: String(role.name).replace(/[^A-Za-z0-9 _-]/g, '').slice(0, 40) || key, d: role.d, fillRule: role.fillRule === 'evenodd' ? 'evenodd' : 'nonzero' }
    : { name: key, d: glyph.d, fillRule: 'nonzero' }
  return note(id, '', { x: at.x, y: at.y, width, height }, { backgroundColor: color, borderColor: color, ...style }, shape)
}

/** The credit a role icon carries (null for a deck glyph, which is ours). */
export const iconCredit = (key) => ROLE_ICONS[key]?.credit?.text || null

/** A line between two notes. */
export function line(from, to, style = {}) {
  return { kind: 'connect_nodes', from: { ids: [from] }, to: { ids: [to] }, style: { lineType: 'straight', showChildArrow: true, lineWidth: 4, ...style } }
}

/** Plans of at most 50 operations each (the applier's cap), notes before lines. */
export function plansOf(message, operations) {
  const isLine = (op) => op.kind === 'connect_nodes' || op.kind === 'update_connections'
  const ordered = [...operations.filter((op) => !isLine(op)), ...operations.filter(isLine)]
  const plans = []
  for (let k = 0; k < ordered.length; k += PLAN_SIZE) plans.push({ message, operations: ordered.slice(k, k + PLAN_SIZE) })
  return plans
}

/** Each note's box on a drawn slate: id → { x, y, width, height }. */
export function boxesOf(slate) {
  const boxes = new Map()
  for (const node of slate.nodes || []) {
    const o = node.options || {}
    boxes.set(String(o.id), { x: o.xPos, y: o.yPos, width: o.width, height: o.height })
  }
  return boxes
}

/** The box holding `ids` (each a note on the slate), grown by `pad` on every side. */
export function unionBox(boxes, ids, pad = 0) {
  const list = ids.map((id) => {
    const box = boxes.get(String(id))
    if (!box) throw new Error(`no note ${id}`)
    return box
  })
  if (!list.length) throw new Error('a step frames at least one note')
  const x0 = Math.min(...list.map((b) => b.x)) - pad
  const y0 = Math.min(...list.map((b) => b.y)) - pad
  const x1 = Math.max(...list.map((b) => b.x + b.width)) + pad
  const y1 = Math.max(...list.map((b) => b.y + b.height)) + pad
  return { x: round(x0), y: round(y0), width: round(x1 - x0), height: round(y1 - y0) }
}

/** What is drawn of `ops` when the notes `ids` are on the screen: they, and the lines between them. */
export const drawnOf = (ops, ids) => {
  const seen = new Set(ids)
  return ops.filter((op) => (op.kind === 'add_nodes' ? seen.has(op.ids[0]) : [...op.from.ids, ...op.to.ids].every((id) => seen.has(id))))
}

/**
 * Draw a deck entry's slate with the engine's applier (`apply`: applyPlanToJSON). Its background first (a plan that
 * names the background, which the applier asks for), then its notes and lines. → the stored slate.
 */
export function drawSlate(entry, apply) {
  const run = (doc, plan, said) => apply(doc, plan, { userMessage: said, requireMatches: true }).slate
  let doc = { options: { name: entry.title, description: entry.summary }, nodes: [] }
  doc = run(doc, { message: 'Set the canvas background', operations: [{ kind: 'update_slate', changes: { background: entry.background } }] }, 'Set the canvas background for this presentation.')
  for (const plan of plansOf(`Draw ${entry.title}`, entry.ops())) doc = run(doc, plan, `Draw ${entry.title}.`)
  return { options: doc.options, nodes: doc.nodes }
}

/** A list of ids with the words of each boxed card in it (`${id}-text`, where the slate has one). */
const withWords = (list, boxes) => [...new Set(list.flatMap((id) => (boxes.has(`${id}-text`) ? [String(id), `${id}-text`] : [String(id)])))]

/** The ids a step lights: its lit list, else its focus (each card's words with it). */
const litOf = (step, boxes) => (step.lit === 'all' ? 'all' : withWords([...(step.lit || step.focus)].map(String), boxes))

/**
 * The deck that plays a drawn slate: version 5, one step per entry step, each framing its focus. `credits`: id → the
 * credit of the icon drawn there (role icons only), so a step names the pictures it shows. → deck.
 */
export function deckOf(entry, slate, { credits = {} } = {}) {
  const boxes = boxesOf(slate)
  const all = [...boxes.keys()]
  const steps = entry.steps.map((entryStep) => {
    // focus 'all': the whole drawn slate (a title step's establishing shot)
    const step = entryStep.focus === 'all' ? { ...entryStep, focus: all } : entryStep
    const box = unionBox(boxes, step.focus, step.pad ?? 40)
    const lit = litOf(step, boxes)
    const shown = lit === 'all' ? all : lit
    const named = [...new Set(shown.map((id) => credits[id]).filter(Boolean))]
    const out = {
      id: step.id, layout: step.layout || (step.move === 'overview' ? 'overview' : 'group'), move: step.move, reason: step.reason,
      box, lit, own: withWords([...(step.own || [])].map(String), boxes), hide: withWords([...(step.hide || [])].map(String), boxes),
      camera: { fill: step.fill ?? 0.86, roll: step.roll ?? 0 }, reveal: step.reveal || 'fade', duration: step.duration || 4200,
      kicker: step.kicker || '', narrative: step.narrative || '', nodeIds: step.focus.map(String),
      ...(step.deep && { deep: true }), ...(step.dim !== undefined && { dim: step.dim }),
      ...(named.length && { credits: named }),
    }
    const lift = step.lift ? cleanLift(step.lift) : null
    if (lift) { out.lift = lift; if (step.hold) out.nodeIds = step.hold.map(String) }
    if (step.phoneFocus) out.phone = { box: unionBox(boxes, step.phoneFocus, step.phonePad ?? 24), fill: step.phoneFill ?? 0.94 }
    return out
  })
  return { version: DECK_VERSION, style: entry.motionStyle ? { id: entry.motionStyle } : null, decor: [...(entry.decor || [])].map(String), steps }
}

/** The icon credits of an entry's operations: id → credit (role icons only). */
export function creditsOf(operations) {
  const out = {}
  for (const op of operations) {
    if (op.kind !== 'add_nodes' || !plain(op.shape) || !op.ids?.[0]) continue
    const role = Object.entries(ROLE_ICONS).find(([, value]) => value.d === op.shape.d)
    if (role) out[op.ids[0]] = role[1].credit?.text
  }
  return out
}

/** A deck entry drawn: { slate, deck }. apply is applyPlanToJSON (slateboxjs/operations). */
export function buildDeck(entry, apply) {
  const slate = drawSlate(entry, apply)
  const deck = deckOf(entry, slate, { credits: creditsOf(entry.ops()) })
  return { slate, deck }
}

/** Every text a deck shows (its notes' words), for the copy and rights checks. */
export function wordsOf(entry) {
  return entry.ops().filter((op) => op.kind === 'add_nodes' && op.text).map((op) => ({ id: op.ids[0], text: op.text }))
}

/** The quotes a deck shows: text between curly or straight double quotes, with the note it sits on. */
export function quotesOf(entry) {
  const out = []
  for (const { id, text } of wordsOf(entry)) {
    for (const m of text.matchAll(/[“"]([^”"]+)[”"]/g)) out.push({ id, quote: m[1].trim(), words: (m[1].match(/\S+/g) || []).length })
  }
  return out
}
