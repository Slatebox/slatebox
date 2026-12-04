// The course builder's live slate (/courses/new): while a course is built, the left pane shows the course AS the slate
// it compiles to (a course IS a slate), live on the canvas and read-only, and follows the conversation: a part that
// arrives, is focused, kept, discarded or revised is flown to with the engine's camera and lit, the rest of the slate
// dimmed. Nothing here draws: the presenter (livePresenter.mjs mountLiveDeck, present mode: a read-only engine, the
// slate unchanged) plays a small deck of framings made from the compiled course (compileCourse's frames and tour), so
// the camera, the dimming and the boards are the presenter's and the engine's own. Pure, so tests read it as is.
//
//   sectionRegions(course)                 where each part of the draft sits: { [sectionId]: { slate, box } }
//   liveSlateKey(course, focus)            the slate to show: the one that holds the focused part, else the root
//   builderDeck(course, slateKey, nodes)   the framings: the whole slate first, then one per part on that slate
//   framingIndex(deck, focus)              the framing that shows a part (0, the whole slate, for none)
//   boardsIn(deck, index, boards)          which boards a framing lights (the rest are dimmed with the slate)
//   touchedSection(before, after)          the part a change touched (kept, discarded, revised, its change kept)
//   liveFocus({ ... })                     which part the slate follows now
//   regionChips(draft, regions)            the parts the author can fly to, in course order, with the whole slate
import { previewRootKey } from './course-preview.mjs'

export const LIVE_WORDS = Object.freeze({
  label: 'The course as a slate',
  whole: 'Whole slate',
  regions: 'Fly to a part of the course',
  see: 'See the slate',
  hide: 'Hide the slate',
  readOnly: 'Read-only. Play the course to take it as a learner.',
  failed: 'The slate could not be drawn just now. It is drawn again on the next change.',
  pending: (title) => `The change to "${title}" is on the slate. Keep it or discard it on the right.`,
})

const OPENING = 'opening'
const FINALE = 'finale'
const OVERVIEW = 'overview'

const finite = (n) => Number.isFinite(n)
const validBox = (b) => Boolean(b) && finite(b.x) && finite(b.y) && b.width > 0 && b.height > 0
const union = (boxes) => {
  const ok = boxes.filter(validBox)
  if (!ok.length) return null
  const x = Math.min(...ok.map((b) => b.x))
  const y = Math.min(...ok.map((b) => b.y))
  const r = Math.max(...ok.map((b) => b.x + b.width))
  const btm = Math.max(...ok.map((b) => b.y + b.height))
  return { x, y, width: r - x, height: btm - y }
}
const within = (box, x, y) => finite(x) && finite(y) && x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height
const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

/**
 * The part of the draft a compiled frame or tour stop belongs to. The builder writes a section's steps in its own era
 * (s1, s2, ...), the overview's in the opening era and the finale as the step 'finale' (public-builder.mjs
 * partsFromDraft); the cover and the map are the course's own and belong to no part.
 */
function partOf({ era, id }) {
  const name = String(id || '')
  if (name === FINALE || name.startsWith(`${FINALE}~`) || name.startsWith(`${FINALE}__`)) return FINALE
  if (era === 'cover' || era === 'map' || name === '~overview' || name === '~map' || name.startsWith('cover__') || name.startsWith('map__')) return null
  if (era === OPENING) return OVERVIEW
  return typeof era === 'string' && era ? era : null
}

/**
 * Where each part of the draft sits on the compiled course: { [sectionId]: { slate, box } }, from the slates' era
 * frames (the box drawn around a section), else from the tour's stops. A part split over slates is placed on the
 * slate that holds most of it (its first frame's).
 */
export function sectionRegions(course) {
  const found = new Map()
  const add = (part, slate, box) => {
    if (!part || !validBox(box)) return
    const had = found.get(part)
    if (!had) found.set(part, { slate, boxes: [box] })
    else if (had.slate === slate) had.boxes.push(box)
  }
  for (const slate of course?.slates || []) {
    for (const frame of slate.frames || []) add(partOf({ era: frame.era, id: frame.note }), slate.key, frame.box)
  }
  for (const step of course?.tour?.steps || []) {
    const part = partOf(step)
    if (part && !found.has(part)) add(part, step.slate, step.box)
  }
  // a part that has no frame yet takes its stops' boxes
  const out = {}
  for (const [part, { slate, boxes }] of found) {
    const box = union(boxes)
    if (box) out[part] = { slate: slate || null, box }
  }
  return out
}

/** The slate to show: the one that holds the focused part, else the course's root slate. */
export function liveSlateKey(course, focus = null) {
  const regions = sectionRegions(course)
  const keys = new Set((course?.slates || []).map((s) => s.key))
  const held = focus && regions[focus]?.slate
  return held && keys.has(held) ? held : previewRootKey(course)
}

/** The box that holds every note on a slate (its notes' xPos, yPos, width, height). */
export function slateBounds(nodes) {
  return union((nodes || []).map((n) => n?.options || {}).map((o) => ({ x: Number(o.xPos), y: Number(o.yPos), width: Number(o.width), height: Number(o.height) })))
}

/**
 * The framings the live slate flies between, as a version 5 deck the presenter plays: the whole slate first (lit),
 * then one per part on this slate (its box, its notes lit, the rest dimmed). `nodes` are the slate's notes as drawn
 * (course-preview.mjs previewSlate's json.nodes). Each step names its part (`part`), so framingIndex finds it.
 */
export function builderDeck(course, slateKey, nodes = []) {
  const regions = sectionRegions(course)
  const slate = (course?.slates || []).find((s) => s.key === slateKey) || null
  const whole = union([slateBounds(nodes), ...(slate?.frames || []).map((f) => f.box)]) || { x: 0, y: 0, width: 1000, height: 600 }
  const steps = [{ id: '~whole', part: null, kind: 'overview', title: LIVE_WORDS.whole, box: whole, lit: 'all', camera: { fill: 0.96 } }]
  for (const [part, region] of Object.entries(regions)) {
    if (region.slate !== slateKey) continue
    const lit = (nodes || []).filter((n) => {
      const o = n?.options || {}
      const box = { x: Number(o.xPos), y: Number(o.yPos), width: Number(o.width), height: Number(o.height) }
      return validBox(box) && overlaps(box, region.box)
    }).map((n) => String(n.options.id))
    steps.push({ id: `~part:${part}`, part, kind: 'part', title: part, box: region.box, lit, dim: 0.22, camera: { fill: 0.9 } })
  }
  // in the course's own order: left to right, as the compiler lays sections out
  const [first, ...rest] = steps
  rest.sort((a, b) => a.box.x - b.box.x || a.box.y - b.box.y)
  return { version: 5, decor: [], live: true, steps: [first, ...rest] }
}

/** The framing that shows `focus` (a sectionId), or 0 (the whole slate) when no framing does. */
export function framingIndex(deck, focus) {
  if (!focus) return 0
  const i = (deck?.steps || []).findIndex((s) => s.part === focus)
  return i < 0 ? 0 : i
}

/**
 * Which boards a framing lights: every board on the whole slate, else those whose origin is inside the part's box.
 * `boards` are the slate's boards ({ id, scope, origin }). → Set of board ids.
 */
export function boardsIn(deck, index, boards = []) {
  const step = deck?.steps?.[index]
  if (!step || step.lit === 'all') return new Set(boards.map((b) => String(b.id)))
  return new Set(boards.filter((b) => within(step.box, Number(b.origin?.x), Number(b.origin?.y))).map((b) => String(b.id)))
}

const sectionKey = (s) => JSON.stringify([s.status, s.versions ?? 0, Boolean(s.pending), s.pending?.title ?? null])

/** The part a change touched: the first section whose status, version or pending change differs, or null. */
export function touchedSection(before, after) {
  const had = new Map((before?.sections || []).map((s) => [s.sectionId, sectionKey(s)]))
  for (const s of after?.sections || []) {
    if (had.has(s.sectionId) && had.get(s.sectionId) !== sectionKey(s)) return s.sectionId
  }
  return null
}

/**
 * The part the slate follows now, most direct first: the card the author points at or is in (hovered), the part being
 * revised (target), the part whose change is on the slate (previewing), the part last changed (touched), the part
 * that just arrived (arriving). A discarded part has no place on the slate: it falls through to the next.
 * `regions` (sectionRegions) says which parts are on the slate.
 */
export function liveFocus({ hovered = null, target = null, previewing = null, touched = null, arriving = null, regions = {} } = {}) {
  for (const id of [hovered, target, previewing, touched, arriving]) if (id && regions[id]) return id
  return null
}

/** The part that arrived last while the suggestions come in one by one (shown of them), or null. */
export function arrivingSection(draft, shown) {
  if (draft?.stage !== 'ready') return null
  const sections = draft.sections || []
  const n = Math.min(sections.length, Number.isFinite(shown) ? shown : sections.length)
  return n > 0 ? sections[n - 1].sectionId : null
}

/**
 * The parts the author can fly to, in course order: { id, label } with the whole slate first (id null). Only parts
 * on the slate shown now (a discarded part is not on it).
 */
export function regionChips(draft, regions, slateKey = null) {
  const chips = [{ id: null, label: LIVE_WORDS.whole }]
  for (const s of draft?.sections || []) {
    const region = regions?.[s.sectionId]
    if (!region || s.status === 'discarded') continue
    if (slateKey && region.slate !== slateKey) continue
    chips.push({ id: s.sectionId, label: (s.pending?.title || s.title || s.sectionId).slice(0, 48) })
  }
  return chips
}
