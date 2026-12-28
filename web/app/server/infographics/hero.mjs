// The optional image hero (P2-6, docs/infographics-contract.md §5.3): one picture at the top of an infographic, made
// by the image model bound to images.accent (an administrator's choice in AI control; unbound, it follows the existing
// Generating images surface), with no text in it (the words stay real notes). It is made once, after a variant is
// picked, so every look shares it; previews use the vector hero. At most config.heroRegenerations new pictures after
// the first, each one of the person's free agent requests (metered under infographic-hero, then Pro credits, a
// balance or their own key). The note carries role hero; the record keeps the model and the date, and the
// "Agent-drawn image" label (hidden in Present) and an optional credit line ("Image made by <model>") are notes of
// their own beside it. Pure: the caller makes and stores the picture.
import { ownNotes } from '../../imports/api/common/infographics/model.mjs'
import { promptText } from '../ai-control/prompts/index.mjs'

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

/** The image model's prompt: the concept and the palette, no text in the picture (images.accent.hero). */
export const heroPrompt = (content, theme) => promptText('images.accent.hero', { concept: heroConcept(content), palette: paletteWords(theme) })

/** Where the hero goes: the hero section's box, else the top 40% of the frame inside its margin. */
export function heroBox(record) {
  const heroId = (record?.content?.sections || []).find((s) => s.kind === 'hero')?.id
  const own = heroId && record.sections?.[heroId]?.box
  if (own) return { ...own, sectionId: heroId }
  const f = record?.frame?.box || { x: 0, y: 0, w: 1080, h: 1350 }
  const margin = Math.round(f.w * 0.06)
  return { x: f.x + margin, y: f.y + margin, w: f.w - 2 * margin, h: Math.round(f.h * 0.4), sectionId: heroId || 'hero' }
}

/** The model as a person reads it in a credit line: the provider's model name, never a key or an address. */
export const modelWords = (model) => String(model || 'an image model').replace(/[^\p{L}\p{N} ._/:-]/gu, '').slice(0, 80) || 'an image model'

/**
 * The operations that put the picture on the slate, and the record's hero. ids: { image, label, credit } new note
 * ids; old: the slate's previous hero notes (taken out). photo: { url, width, height }. → { operations, hero }
 */
export function heroOperations({ record, photo, model, now, ids, old = [], credit = true, theme = null }) {
  const box = heroBox(record)
  // the label and the credit line wear the theme's paper and ink (the frame's own colors)
  const hex = (value, fallback) => (/^#[0-9a-fA-F]{6}$/.test(value || '') ? value : fallback)
  const paper = hex(theme?.colors?.paper, '#FFFFFF')
  const ink = hex(theme?.colors?.ink, '#222222')
  const muted = hex(theme?.colors?.inkMuted, '#555555')
  const part = (slot) => ({ section: box.sectionId, slot })
  const operations = []
  if (old.length) operations.push({ kind: 'delete_nodes', target: { ids: old } })
  operations.push({ kind: 'add_nodes', count: 1, ids: [ids.image], photo: { url: photo.url, width: photo.width, height: photo.height, alt: '' }, x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.w), height: Math.round(box.h), style: { borderWidth: 0, role: 'hero', part: part(HERO_SLOTS.image) } })
  // the label sits in the picture's top right corner and the credit in its bottom left, inside the hero's own box, so
  // neither reaches the section the compiler placed below it
  const chip = { w: 150, h: 30 }
  operations.push({ kind: 'add_nodes', count: 1, ids: [ids.label], shape: 'roundedrectangle', text: HERO_LABEL, x: Math.round(box.x + box.w - chip.w - 12), y: Math.round(box.y + 12), width: chip.w, height: chip.h, style: { fontSize: 12, backgroundColor: paper, foregroundColor: ink, borderWidth: 0, role: 'badge', part: part(HERO_SLOTS.label) } })
  const line = `Image made by ${modelWords(model)}`
  // about 6 units a character at 11: the chip fits its words
  if (credit) operations.push({ kind: 'add_nodes', count: 1, ids: [ids.credit], shape: 'rectangle', text: line, x: Math.round(box.x + 12), y: Math.round(box.y + box.h - 22 - 12), width: Math.round(Math.min(box.w - 24, 24 + line.length * 6)), height: 22, style: { fontSize: 11, backgroundColor: paper, foregroundColor: muted, borderWidth: 0, textXAlign: 'left', role: 'source', part: part(HERO_SLOTS.credit) } })
  const hero = { noteId: ids.image, mode: 'raster', accent: 'raster', model: modelWords(model), madeAt: new Date(now).toISOString(), regenerations: 0 }
  return { operations, hero }
}

/**
 * The notes the new picture takes the place of: the last raster hero (record.hero.noteId), and in the hero's section
 * its vector art (role art or hero) and its label and credit line. Only ids on the slate now.
 */
export function heroNotesOn(slate, record) {
  const sectionId = heroBox(record).sectionId
  const ids = new Set()
  const own = ownNotes(slate, record)
  if (record?.hero?.noteId) ids.add(record.hero.noteId)
  for (const node of slate?.nodes || []) {
    const part = node?.options?.sbPart
    if (!part || part.section !== sectionId || !own(node.options)) continue
    if (['art', 'hero'].includes(node.options?.sbRole) || [HERO_SLOTS.label, HERO_SLOTS.credit].includes(part.slot)) ids.add(node.options.id)
  }
  const present = new Set((slate?.nodes || []).map((n) => n?.options?.id))
  return [...ids].filter((id) => present.has(id))
}
