// The optional image hero (P2-6, docs/infographics-contract.md §5.3): one picture at the top of an infographic, made
// by the image model bound to images.accent (an administrator's choice in AI control; unbound, it follows the existing
// Generating images surface), with no text in it (the words stay real notes). It is made once, after a variant is
// picked, so every look shares it; previews use the vector hero. At most config.heroRegenerations new pictures after
// the first, each one of the person's free agent requests (metered under infographic-hero, then Pro credits, a
// balance or their own key). The note carries role hero; the record keeps the model and the date, and the
// "Agent-drawn image" label (hidden in Present) and an optional credit line ("Image made by <model>") are notes of
// their own beside it. Pure: the caller makes and stores the picture.
import { heroIdOf } from '../../imports/api/common/infographics/compile.mjs'
import { ownNotes, recordView } from '../../imports/api/common/infographics/model.mjs'
import { promptText } from '../ai-control/prompts/index.mjs'
import { boxOf, chipBoxes, freeArea, labelBox, laidWithPlace, layoutPlace, meet, takenOn, undrawn } from './hero-place.mjs'

export const HERO_LABEL = 'Agent-drawn image'
// A hero picture's quality on a GPT Image model when its binding names none (owner, 2026-12-03: low): one picture
// behind a page's words, at about $0.025 a picture (meteor.js makePictureWith).
export const HERO_QUALITY = 'low'
export const HERO_SLOTS = Object.freeze({ image: 'image', label: 'accent-label', credit: 'credit' })

/** The plain sentences a hero refusal answers with. Self-host wording names no payment. */
export const HERO_WORDS = Object.freeze({
  cap: (n) => `This infographic has had its ${n} new ${n === 1 ? 'picture' : 'pictures'}. Keep this one, or take the picture out.`,
  off: 'Hero pictures are off on this server. An administrator turns them on by choosing an image model in Admin, AI control.',
  noRecord: 'This slate has no infographic to add a picture to.',
  full: 'There is no room for a picture on this infographic without covering something, so none was made. Move the notes around the page away, or take something off it, and ask again.',
})

/** Whether one more hero may be made: the first, then up to heroRegenerations more. → { ok, regenerations } | { refused, message } */
export function heroAllowed(record, config) {
  if (!config.heroOn) return { refused: 'off', message: HERO_WORDS.off }
  const made = record?.hero?.mode === 'raster' && record.hero.noteId
  const regenerations = made ? (record.hero.regenerations || 0) + 1 : 0
  if (regenerations > config.heroRegenerations) return { refused: 'cap', message: HERO_WORDS.cap(config.heroRegenerations) }
  return { ok: true, regenerations }
}

/** What the picture shows: the hero section's concept, else the title. */
export function heroConcept(content) {
  const hero = (content?.sections || []).find((s) => s.kind === 'hero')
  return String(hero?.data?.concept || content?.title || 'the subject of the infographic').slice(0, 200)
}

/** The theme's colors in words a picture model reads ("paper #F7F3EA, anchor #1B2A4A ..."). */
export function paletteWords(theme) {
  const c = theme?.colors
  if (!c) return 'soft neutral colors with one warm accent'
  const named = [['paper', c.paper], ['ink', c.ink], ['anchor', c.anchor], ...(c.accents || []).map((hex, i) => [`accent ${i + 1}`, hex])]
  return named.filter(([, hex]) => /^#[0-9a-fA-F]{6}$/.test(hex || '')).map(([name, hex]) => `${name} ${hex.toLowerCase()}`).join(', ')
}

const PARTS = [[0.8, 'three quarters'], [0.7, 'two thirds'], [0.55, 'half'], [0.42, 'third'], [0, 'quarter']]
/**
 * What is seen of the picture. The model draws wide (3:2), tall (2:3) or square, whichever is nearest, and the page shows the middle of
 * it: a strip four times as wide as it is tall lost the top and the bottom of everything drawn. So the model is told which part is seen.
 */
export function heroShape(box) {
  const shape = box?.w / box?.h
  if (!(shape > 0 && Number.isFinite(shape))) return ''
  const drawn = shape >= 1.25 ? 1.5 : shape <= 0.8 ? 2 / 3 : 1, wide = shape > drawn, seen = wide ? drawn / shape : shape / drawn
  if (seen > 0.92) return ''
  const part = PARTS.find(([least]) => seen >= least)[1]
  return wide
    ? ` Only the middle ${part} of the picture's height is shown, as a wide strip: draw everything in one single row, left to right, whole inside that middle ${part}, with plain empty ground above and below it.`
    : ` Only the middle ${part} of the picture's width is shown: draw everything whole inside that middle ${part}, with plain empty ground to the left and right of it.`
}

/** The image model's prompt: the concept and the palette, no text in the picture (images.accent.hero), and what of it is seen in its place. */
export const heroPrompt = (content, theme, box) => promptText('images.accent.hero', { concept: heroConcept(content), palette: paletteWords(theme) }) + heroShape(box)

/** The page's box as it is on the slate now, or null. */
export function pageNow(slate, record) {
  const page = (slate?.nodes || []).map((node) => node?.options).find((o) => o?.id && o.id === record?.frame?.noteId)
  return page ? boxOf(page) : null
}

/** The section the hero belongs to (the drawing the compiler gives a page without one: compile.mjs autoHero). */
const heroSection = (record) => heroIdOf(record?.content)
const isHeroSlot = (part, sectionId) => part?.section === sectionId && Object.values(HERO_SLOTS).includes(part.slot)
const inside = (a, b) => a.x >= b.x - 2 && a.y >= b.y - 2 && a.x + a.w <= b.x + b.w + 2 && a.y + a.h <= b.y + b.h + 2

/**
 * Where the hero goes: the place its last picture was given, wherever a person has put that since, else where the page has its hero
 * section now (its own, or the drawing the compiler gave it), else the largest area of the page with nothing on it. A page with neither
 * grows by a strip at its top, above the heading, so that nothing on it is covered or moved; at its bottom when something else of the
 * slate is right above it. grow: false, never (null, so that the page can be laid out again); 'always', also over what stands on both
 * sides (a page laid out again has its picture already). null: nowhere without covering something.
 * → { x, y, w, h, sectionId, page?: the page as it is then, above: how far it grew above what it holds }
 */
export function heroBox(record, slate = null, { grow = true } = {}) {
  const sectionId = heroSection(record), kept = slate ? picturesNotes(slate, record) : []
  if (kept.length || record?.hero?.box) {
    // (the picture's place, wherever a person has put the picture since; the page may have moved, and its place with it)
    const page = (slate?.nodes || []).map((node) => node?.options).find((o) => o?.id && o.id === record?.frame?.noteId), was = record?.frame?.box
    const by = page && was ? { x: boxOf(page).x - was.x, y: boxOf(page).y - was.y } : { x: 0, y: 0 }
    const place = record.hero?.box && { ...record.hero.box, x: record.hero.box.x + by.x, y: record.hero.box.y + by.y }
    if (place && (!page || inside(place, boxOf(page)))) return { ...place, sectionId }
    // one from before its place was kept, still where it was put
    const picture = slate?.nodes.map((node) => node?.options).find((o) => o?.id === kept[0])
    if (picture && !place && !movedByHand(slate, record, picture, kept.slice(1).map((id) => slate.nodes.find((node) => node?.options?.id === id).options))) return { ...boxOf(picture), sectionId }
    slate = { ...slate, nodes: (slate?.nodes || []).filter((node) => !kept.includes(node?.options?.id)) }
  }
  // (the section's own notes: neither a picture nor what stands on it says how large the place is)
  const without = slate && { ...slate, nodes: (slate.nodes || []).filter((node) => !isHeroSlot(node?.options?.sbPart, sectionId)) }
  const has = ((without && recordView(without)?.sections) ?? record?.sections)?.[sectionId]?.box
  if (has) return { ...has, sectionId }
  const notes = (slate?.nodes || []).map((node) => node?.options).filter((o) => o?.id)
  const frame = notes.find((o) => o.id === record?.frame?.noteId)
  const f = frame ? boxOf(frame) : record?.frame?.box || { x: 0, y: 0, w: 1080, h: 1350 }
  const margin = Math.round(f.w * 0.06)
  const h = Math.round(Math.min(f.h * 0.3, f.w * 0.5))
  const strip = { x: f.x + margin, w: f.w - 2 * margin, sectionId }
  const own = notes.length ? layoutPlace(slate, record, f) : null
  if (own) return { ...own, sectionId }
  const empty = notes.length ? freeArea(f, takenOn(slate, f, frame), { margin, gap: Math.round(f.w * 0.02) }) : null
  if (empty) return { ...empty, sectionId }
  if (!grow) return null
  const grown = h + margin
  const free = (y) => !takenOn(slate, { x: f.x, y, w: f.w, h: grown }, frame).some((box) => !meet(box, f))
  const top = free(f.y - grown) || !free(f.y + f.h)
  if (grow !== 'always' && !free(top ? f.y - grown : f.y + f.h)) return null
  return { ...strip, y: top ? f.y - h : f.y + f.h, h, page: { x: f.x, y: top ? f.y - grown : f.y, w: f.w, h: f.h + grown, above: top ? grown : 0, noteId: frame?.id ?? null } }
}

/**
 * Where a picture made for this page goes without covering anything: its place, an area with nothing on it, a place the page is laid out
 * again with, or a strip it grows by. → { box, slate, record: as they are then, first: the operations that lay the page out again }, or null
 */
export function placeForPicture(slate, record) {
  const box = heroBox(record, slate, { grow: false })
  if (box) return { box, slate, record, first: [] }
  const laid = laidWithPlace(slate, record), at = laid && heroBox(laid.record, laid.slate, { grow: false })
  if (at) {
    // (the empty panel that kept the place is never drawn)
    const empty = new Set(heroNotesOn(laid.slate, laid.record)), first = undrawn(laid.operations.filter((op) => op.kind !== 'update_slate'), empty)
    return { box: at, slate: { ...laid.slate, nodes: laid.slate.nodes.filter((node) => !empty.has(node?.options?.id)) }, record: laid.record, first }
  }
  const grown = heroBox(record, slate)
  return grown && { box: grown, slate, record, first: [] }
}

/** Whether a page laid out again keeps a place for the picture on it: not for one a person has put somewhere themselves. */
export function wantsPlace(slate, record) {
  const kept = picturesNotes(slate, record), of = (id) => slate.nodes.find((node) => node?.options?.id === id).options
  return kept.length > 0 && !movedByHand(slate, record, of(kept[0]), kept.slice(1).map(of))
}

/**
 * The notes that stand in the hero's place and belong there (the callouts of a page point into its picture), and what somebody put there
 * before the page: they stay before a new picture.
 */
export function heroOver(slate, record, box, old = []) {
  const own = ownNotes(slate, record), notes = (slate?.nodes || []).map((node) => node?.options).filter((o) => o?.id), page = notes.findIndex((o) => o.id === record?.frame?.noteId)
  const belongs = (o, i) => (own(o) && o.sbPart?.section ? !['page', box.sectionId].includes(o.sbPart.section) : i > page)
  return notes.filter((o, i) => belongs(o, i) && !old.includes(o.id) && meet(boxOf(o), box)).map((o) => o.id)
}

/** The model as a person reads it in a credit line: the provider's model name, never a key or an address. */
export const modelWords = (model) => String(model || 'an image model').replace(/[^\p{L}\p{N} ._/:-]/gu, '').slice(0, 80) || 'an image model'

/** What the record keeps of where a picture was put: its box, and how far the page grew above its heading for it (before: for the last one). */
function placeOf(box, before = null) {
  const grew = (before?.grew || 0) + (box.page?.above || 0)
  return { box: { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.w), h: Math.round(box.h) }, ...(grew > 0 && { grew }) }
}

/**
 * The operations that put the picture on the slate, and the record's hero. ids: { image, label, credit } new note
 * ids; old: the slate's previous hero notes (taken out). photo: { url, width, height }. box: heroBox of this slate; over: heroOver;
 * standing: the boxes of those, which the label and the credit line keep clear of.
 * → { operations, hero }
 */
export function heroOperations({ record, photo, model, now, ids, old = [], credit = true, theme = null, box = heroBox(record), over = [], standing = [] }) {
  // the label and the credit line wear the theme's paper and ink (the frame's own colors)
  const hex = (value, fallback) => (/^#[0-9a-fA-F]{6}$/.test(value || '') ? value : fallback)
  const paper = hex(theme?.colors?.paper, '#FFFFFF')
  const ink = hex(theme?.colors?.ink, '#222222')
  const muted = hex(theme?.colors?.inkMuted, '#555555')
  const part = (slot) => ({ section: box.sectionId, slot })
  const line = `Image made by ${modelWords(model)}`, chips = chipBoxes(box, line, standing)
  const operations = []
  if (old.length) operations.push({ kind: 'delete_nodes', target: { ids: old } })
  if (box.page?.noteId) operations.push({ kind: 'update_nodes', target: { ids: [box.page.noteId] }, changes: { y: Math.round(box.page.y), height: Math.round(box.page.h) } })
  operations.push({ kind: 'add_nodes', count: 1, ids: [ids.image], photo: { url: photo.url, width: photo.width, height: photo.height, alt: '' }, x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.w), height: Math.round(box.h), style: { borderWidth: 0, role: 'hero', part: part(HERO_SLOTS.image) } })
  if (over.length) operations.push({ kind: 'update_nodes', target: { ids: over }, changes: { order: 'front' } })
  operations.push({ kind: 'add_nodes', count: 1, ids: [ids.label], shape: 'roundedrectangle', text: HERO_LABEL, ...chips.label, style: { fontSize: 12, backgroundColor: paper, foregroundColor: ink, borderWidth: 0, role: 'badge', part: part(HERO_SLOTS.label) } })
  if (credit) operations.push({ kind: 'add_nodes', count: 1, ids: [ids.credit], shape: 'rectangle', text: line, ...chips.credit, style: { fontSize: 11, backgroundColor: paper, foregroundColor: muted, borderWidth: 0, textXAlign: 'left', role: 'source', part: part(HERO_SLOTS.credit) } })
  const hero = { noteId: ids.image, mode: 'raster', accent: 'raster', model: modelWords(model), madeAt: new Date(now).toISOString(), regenerations: 0, ...placeOf(box, record.hero) }
  return { operations, hero }
}

/**
 * The picture that was made for the infographic, while it is on the slate, with its label and its credit line. → ids, the picture's first;
 * none when a person took it out. It is known by its part too: a record from before the picture may have been kept over the picture's own.
 */
export function picturesNotes(slate, record) {
  const own = ownNotes(slate, record), notes = (slate?.nodes || []).map((node) => node?.options).filter((o) => o?.id)
  const picture = (record?.hero?.mode === 'raster' && notes.find((o) => o.id === record.hero.noteId && (o.photo || o.sbPart?.slot === HERO_SLOTS.image)))
    || notes.filter((o) => o.photo && o.sbPart?.slot === HERO_SLOTS.image && o.sbPart.section === heroSection(record) && own(o)).pop()
  if (!picture) return []
  const section = picture.sbPart?.section ?? heroSection(record)
  return [picture.id, ...notes.filter((o) => o.sbPart?.section === section && [HERO_SLOTS.label, HERO_SLOTS.credit].includes(o.sbPart.slot) && own(o)).map((o) => o.id)]
}

const near = (a, b) => ['x', 'y', 'w', 'h'].every((side) => Math.abs(a[side] - b[side]) <= 2)

/** Whether a person moved or resized the picture since it was put there. */
function movedByHand(slate, record, picture, chips) {
  const at = boxOf(picture), { box } = record.hero ?? {} // (none: a record that lost its picture)
  if (box) {
    // (the whole page moved, its picture with it: that is no move of the picture)
    const page = slate.nodes.map((node) => node.options).find((o) => o?.id === record.frame?.noteId), was = record.frame?.box
    const by = page && was ? { x: boxOf(page).x - was.x, y: boxOf(page).y - was.y } : { x: 0, y: 0 }
    return !near(at, { ...box, x: box.x + by.x, y: box.y + by.y }) && !near(at, box)
  }
  // one from before its place was kept: its label tells, which was put in its corner
  const label = chips.find((o) => o.sbPart.slot === HERO_SLOTS.label)
  if (label) return Math.abs(boxOf(label).x - labelBox(at).x) > 2 || Math.abs(boxOf(label).y - labelBox(at).y) > 2
  const order = slate.nodes.map((node) => node?.options?.id)
  return order.indexOf(picture.id) > order.indexOf(record.frame?.noteId)
}

/**
 * A page laid out again keeps the picture that was made for it (operations: compile.mjs relayout's, or update.mjs's; they say how the
 * page is drawn again, and take out its old notes). The picture goes to its place on the new page (heroBox), or stays where a person put
 * it, and is before the page either way, the callouts that point into it before the picture. One that a person took out stays out. With
 * only some sections drawn again the page stays as it is, and so does its picture, unless it lies under the page. Nothing is made, so
 * nothing is charged. → operations
 */
export function heroStays(slate, record, operations) {
  const kept = picturesNotes(slate, record)
  if (!kept.length && record?.hero?.mode !== 'raster') return operations
  const whole = operations.some((op) => op.kind === 'add_nodes' && op.style?.part?.slot === 'backdrop')
  const out = operations.map((op) => (op.kind === 'delete_nodes' ? { ...op, target: { ids: op.target.ids.filter((id) => !kept.includes(id)) } } : op)).filter((op) => op.kind !== 'delete_nodes' || op.target.ids.length)
  // the slate as it is then
  const gone = new Set(out.filter((op) => op.kind === 'delete_nodes').flatMap((op) => op.target.ids))
  const before = (slate.nodes || []).map((node) => node?.options).filter((o) => o?.id)
  const drawn = out.filter((op) => op.kind === 'add_nodes' && op.ids?.length === 1).map((op) => ({ id: op.ids[0], xPos: op.x, yPos: op.y, width: op.width, height: op.height, sbPart: op.style?.part, sbRole: op.style?.role }))
  const saved = out.find((op) => op.kind === 'update_slate' && op.changes?.infographic)
  const after = { options: { ...slate.options, ...(saved && { infographic: saved.changes.infographic }) }, nodes: [...before.filter((o) => !gone.has(o.id) && !kept.includes(o.id)), ...drawn].map((options) => ({ options })) }
  const remember = (hero, page) => out.map((op) => (op === saved ? { ...op, changes: { ...op.changes, infographic: withHero(op.changes.infographic, hero, page) } } : op))
  const { box: _box, grew: _grew, ...hero } = named(record, kept)
  if (!kept.length) return whole ? remember(hero, null) : remember(record.hero, record.frame?.box)
  const picture = before.find((o) => o.id === kept[0]), chips = kept.slice(1).map((id) => before.find((o) => o.id === id))
  const order = before.map((o) => o.id), under = order.indexOf(picture.id) < order.indexOf(record.frame?.noteId)
  const taken = without(artOf(drawn, heroSection(recordView(after) ?? record)))
  if (!whole && !under) return [...remember({ ...named(record, kept) }, record.frame?.box), ...taken]
  if (movedByHand(slate, record, picture, chips)) return [...remember(whole ? { ...hero, ...(record.hero?.box && { box: record.hero.box }) } : named(record, kept), whole ? null : record.frame?.box), ...taken, ...front(kept)]
  const view = recordView(after) ?? record
  const box = whole ? heroBox({ ...view, hero: undefined }, after, { grow: 'always' }) : heroBox(record, slate, { grow: 'always' })
  const { page } = box
  return [
    ...remember({ ...hero, ...placeOf(box, whole ? null : record.hero) }, page ? { x: page.x, y: page.y, w: page.w, h: page.h } : whole ? null : record.frame?.box),
    ...taken, ...putThere(after, view, box, picture, chips),
  ]
}

const front = (ids) => (ids.length ? [{ kind: 'update_nodes', target: { ids }, changes: { order: 'front' } }] : [])
const without = (ids) => (ids.length ? [{ kind: 'delete_nodes', target: { ids } }] : [])
/** The compiler's own drawing in the hero's section: a picture stands in its place. */
const artOf = (notes, sectionId) => notes.filter((o) => o.sbPart?.section === sectionId && ['art', 'hero'].includes(o.sbRole) && !isHeroSlot(o.sbPart, sectionId)).map((o) => o.id)
/** The record's hero, naming the picture that is there. */
const named = (record, [id] = []) => (!id || record.hero?.noteId === id ? record.hero : { mode: 'raster', accent: 'raster', noteId: id })
/** A stored record with this hero, and this box of its page. */
function withHero(infographic, hero, page) {
  const { provenance } = infographic
  return provenance ? { ...infographic, provenance: { ...provenance, hero, ...(page && { look: { ...provenance.look, box: page } }) } } : infographic
}
/** Puts the picture, its label and its credit there, before the page, the callouts that point into it before it; the page grows for it where it must. */
function putThere(slate, view, box, picture, chips) {
  const put = (o, at) => ({ kind: 'update_nodes', target: { ids: [o.id] }, changes: { ...at, order: 'front' } }), { page } = box
  const notes = slate.nodes.map((node) => node?.options).filter(Boolean), art = artOf(notes, box.sectionId), over = heroOver(slate, view, box, [...art, picture.id, ...chips.map((o) => o.id)])
  const places = chipBoxes(box, String(chips.find((o) => o.sbPart.slot === HERO_SLOTS.credit)?.text ?? ''), notes.filter((o) => over.includes(o.id)).map(boxOf))
  return [
    ...(page?.noteId ? [{ kind: 'update_nodes', target: { ids: [page.noteId] }, changes: { y: Math.round(page.y), height: Math.round(page.h) } }] : []),
    put(picture, { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.w), height: Math.round(box.h) }),
    ...front(over),
    ...chips.map((o) => put(o, o.sbPart.slot === HERO_SLOTS.label ? places.label : places.credit)),
  ]
}

/**
 * A suggestion waits with the record of the page it lays out; a picture made meanwhile is in no such record, and stands where the page
 * was. Kept, it would leave a picture that was paid for across the new cards and forgotten. So the picture goes along.
 * was, then: the slate before and after its notes are kept (then: still with the record the slate has); held: the record that comes with it.
 * → { record, operations }, or null when no picture was made since.
 */
export function pictureMadeSince(was, then, held) {
  const record = recordView(was), kept = record ? picturesNotes(was, record) : []
  if (!held?.provenance || record?.hero?.mode !== 'raster' || held.provenance.hero?.noteId === record.hero.noteId || (held.provenance.look?.prefix || null) !== record.prefix) return null
  const { box: _box, grew: _grew, ...hero } = record.hero
  if (kept[0] !== record.hero.noteId) return { record: withHero(held, hero, null), operations: [] }
  const notes = then.nodes.map((node) => node?.options).filter((o) => o?.id), picture = notes.find((o) => o.id === kept[0]), chips = notes.filter((o) => kept.slice(1).includes(o.id))
  const after = { options: { ...then.options, infographic: held }, nodes: then.nodes.filter((node) => !kept.includes(node?.options?.id)) }
  const view = recordView(after), sectionId = heroSection(view), own = ownNotes(after, view), art = artOf(notes.filter(own), sectionId)
  const before = (id) => was.nodes.find((node) => node?.options?.id === id)?.options
  if (movedByHand(was, record, before(kept[0]), kept.slice(1).map(before))) return { record: withHero(held, { ...hero, ...(record.hero.box && { box: record.hero.box }) }, null), operations: [...without(art), ...front(kept)] }
  // the page as the kept one was laid out, with the strip it grew by for this picture (its own item may have left it with the one or the other)
  const page = notes.find((o) => o.id === view.frame?.noteId), look = view.frame?.box || (page && boxOf(page)), last = held.provenance.hero
  const more = Math.max(0, (record.hero.grew || 0) - (last?.grew || 0)), grownBy = { x: look.x, y: look.y - more, w: look.w, h: look.h + more }
  const to = (box, on, grew) => ({
    record: withHero(held, { ...hero, ...placeOf(box, grew) }, on),
    operations: [...without(art), ...putThere(after, view, { ...box, page: page && { ...on, noteId: page.id } }, picture, chips)],
  })
  // a picture that stood there when it was laid out: this one takes its place
  if (last?.mode === 'raster' && last.box) return to({ ...last.box, sectionId }, look, last)
  // it stands well where it is: only some sections were drawn again, or a change somewhere else
  const callouts = view.content.sections.filter(({ kind }) => kind === 'callout').map(({ id }) => id), at = boxOf(picture)
  if (!art.length && inside(at, grownBy) && !notes.some((o) => own(o) && o.sbPart?.section && !['page', sectionId, ...callouts].includes(o.sbPart.section) && meet(boxOf(o), at))) return to({ ...at, sectionId }, grownBy, record.hero)
  const laid = { ...after, nodes: after.nodes.map((node) => (page && node?.options?.id === page.id ? { ...node, options: { ...node.options, xPos: look.x, yPos: look.y, width: look.w, height: look.h } } : node)) }
  const box = heroBox({ ...view, hero: undefined }, laid, { grow: 'always' })
  return to(box, box.page ? { x: box.page.x, y: box.page.y, w: box.page.w, h: box.page.h } : look, null)
}

/**
 * The notes the new picture takes the place of: the last raster hero (record.hero.noteId), and in the hero's section
 * its vector art (role art or hero) and its label and credit line. Only ids on the slate now.
 */
export function heroNotesOn(slate, record) {
  const sectionId = heroSection(record), ids = new Set()
  const own = ownNotes(slate, record)
  if (record?.hero?.noteId) ids.add(record.hero.noteId)
  for (const id of picturesNotes(slate, record)) ids.add(id)
  for (const node of slate?.nodes || []) {
    const part = node?.options?.sbPart
    if (!part || part.section !== sectionId || !own(node.options)) continue
    if (['art', 'hero'].includes(node.options?.sbRole) || [HERO_SLOTS.label, HERO_SLOTS.credit].includes(part.slot)) ids.add(node.options.id)
  }
  const present = new Set((slate?.nodes || []).map((n) => n?.options?.id))
  return [...ids].filter((id) => present.has(id))
}
