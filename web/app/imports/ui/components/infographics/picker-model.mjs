// The infographic picker's words and choices, pure (docs/infographics-contract.md §7):
// the fact-sheet card ("Here's what I'll use"), the three variants side by side (A, B, C), "more
// like B but warmer", and the frame presets. VariantPicker.jsx and FactSheetCard.jsx draw these;
// scripts/infographic-picker.test.mjs checks them. No Meteor, no engine.
import { FRAME_IDS, FRAME_PRESETS, DEFAULT_FRAME, VARIANT_COUNT } from '../../../api/common/infographics/contract.mjs'

export const LETTERS = Object.freeze(['A', 'B', 'C'])
export const MORE_LIKE_MAX = 200

/** The variant's letter (A, B, C). */
export const letterOf = (index) => LETTERS[index] ?? String(index + 1)

const STYLE_WORDS = Object.freeze({ editorial: 'Editorial', 'bold-navy': 'Bold navy', friendly: 'Friendly', 'civic-serif': 'Civic serif' })
const LAYOUT_WORDS = Object.freeze({ stack: 'stacked', bands: 'in bands', grid: 'on a grid', road: 'along a road' })

/** "A · Editorial, stacked": the variant's style and layout. */
export function variantTitle(variant, index) {
  const style = STYLE_WORDS[variant?.styleId] || variant?.styleId || 'Style'
  const layout = LAYOUT_WORDS[variant?.layout] || variant?.layout || ''
  return `${letterOf(index)} · ${style}${layout ? `, ${layout}` : ''}`
}

/** At most VARIANT_COUNT variants, in order. */
export const variantsShown = (variants) => (Array.isArray(variants) ? variants.slice(0, VARIANT_COUNT) : [])

/**
 * "More like B but warmer": the request the picker sends back to the agent (infographics.update):
 * the variant to start from, and the person's words exactly as they typed them (trimmed, capped).
 * → { basedOn: { index, letter, styleId, layout }, request } | null when there are no words
 */
export function moreLike(variants, index, words) {
  const request = String(words ?? '').trim().slice(0, MORE_LIKE_MAX)
  const variant = variantsShown(variants)[index]
  if (!request || !variant) return null
  return { basedOn: { index, letter: letterOf(index), styleId: variant.styleId, layout: variant.layout }, request: `More like ${letterOf(index)}, but ${request.replace(/^but\s+/i, '')}` }
}

/** The frame presets as menu items: [{ id, label, w, h, ratio }], the default first. */
export function frameChoices() {
  const ids = [DEFAULT_FRAME, ...FRAME_IDS.filter((id) => id !== DEFAULT_FRAME)]
  return ids.map((id) => ({ ...FRAME_PRESETS[id], ratio: FRAME_PRESETS[id].w / FRAME_PRESETS[id].h }))
}

const sourceLine = (source) => {
  if (!source || source.kind === 'none') return 'No source'
  if (source.kind === 'computed') return `Worked out: ${source.method || 'from other numbers'}`
  if (source.kind === 'person') return `From ${source.ref || source.title || 'a person'}`
  return source.title || source.ref || 'Source'
}

/**
 * The fact-sheet card's rows: every number the infographic will print, exactly as printed, with its
 * source. flagged: no source and no OK yet (the card offers "Use it"; nothing lands until it is OK).
 */
export function factRows(content) {
  return (Array.isArray(content?.facts) ? content.facts : []).map((fact) => ({
    id: fact.id,
    display: String(fact.display ?? ''),
    text: String(fact.text ?? ''),
    source: sourceLine(fact.source),
    href: fact.source?.kind === 'url' && /^https?:\/\//i.test(String(fact.source.ref || '')) ? fact.source.ref : null,
    flagged: fact.status === 'unsourced' && fact.approved !== true,
    approved: fact.status === 'unsourced' && fact.approved === true,
  }))
}

/** Whether every number may land: no row is flagged. */
export const allClear = (rows) => rows.every((row) => !row.flagged)

// What a page with no numbers holds, by its sections' kinds (G1 run 3: the bill page of six steps said "No numbers
// yet", as if something were missing).
const HELD = Object.freeze({ process: ['steps', 'step', 'step'], timeline: ['events', 'event', 'event'], funnel: ['stages', 'stage', 'stage'], comparison: ['rows', 'row', 'comparison row'], stat: ['items', 'stat', 'stat'], bar: ['items', 'bar', 'bar'], ring: ['items', 'ring', 'ring'], segmented: ['items', 'part', 'part'] })

/** What the content's sections hold, in words ("6 steps", "3 events and 4 comparison rows"); '' when nothing. */
export function contentHeld(content) {
  const counts = new Map()
  for (const section of Array.isArray(content?.sections) ? content.sections : []) {
    const held = HELD[section?.kind]
    const n = held && Array.isArray(section.data?.[held[0]]) ? section.data[held[0]].length : 0
    if (n) counts.set(held[2], (counts.get(held[2]) || 0) + n)
  }
  const words = [...counts].map(([noun, n]) => `${n} ${noun}${n === 1 ? '' : 's'}`)
  return words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0] || ''
}

/** What the conversation's reply and the picker say was left out to fit one page ('' when nothing was). */
export const leftOutLine = (picker) => (typeof picker?.leftOut === 'string' ? picker.leftOut.trim() : '')

/** The card's heading and the line under it. content: the plan's, for a page with no numbers (what it will use instead). */
export function factSheetWords(rows, content = null) {
  const flagged = rows.filter((row) => row.flagged).length
  const held = rows.length ? '' : contentHeld(content)
  return {
    heading: 'Here\'s what I\'ll use',
    note: flagged
      ? `${flagged === 1 ? '1 number has' : `${flagged} numbers have`} no source. Choose Use it to keep ${flagged === 1 ? 'it' : 'them'}, or edit the content.`
      : rows.length ? 'Every number has a source.' : held ? `${held}. No numbers to check.` : 'Words only. No numbers to check.',
  }
}

// ---------- the conversation's Compare looks (InfographicLooks.jsx) ----------

// ---------- the looks drawn side by side (VariantPreview.jsx) ----------

/**
 * A look's operations with note ids of its own (G1 run 3, 2026-12-03). Every look of a plan, and the preview on the
 * canvas behind the picker, compile with the same seed, so their notes share ids; the engine names a note's gradient
 * after its note id (sb-g-<id>) in the page, and the page draws every look's gradients from the first with that name:
 * look B ("Bold navy, stacked") drew its page in look A's cream and its pale title could not be read. Each drawing
 * takes its own ids, numbered under `tag`; any value that names one of its notes follows it.
 */
export function previewOperations(operations, tag) {
  const ops = Array.isArray(operations) ? operations : []
  const safe = String(tag ?? 'pv').replace(/[^A-Za-z0-9_-]/g, '').slice(-24) || 'pv'
  const ids = new Map()
  for (const op of ops) if (op?.kind === 'add_nodes' && Array.isArray(op.ids)) for (const id of op.ids) if (typeof id === 'string' && !ids.has(id)) ids.set(id, `${safe}-${ids.size + 1}`)
  const swap = (value) => {
    if (typeof value === 'string') return ids.get(value) ?? value
    if (Array.isArray(value)) return value.map(swap)
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, swap(v)]))
    return value
  }
  return ops.map(swap)
}

/**
 * The plan's looks, drawn from its content the way infographics.create lands one (compile with the look, the frame,
 * seed 1 and the look's fixes). The fixes were found on the plan's own frame, so another frame is laid out without
 * them. A look that cannot be drawn here is shown with what went wrong, never stops the others.
 * picker: the conversation's ({ content, looks, frame }); compile: compile.mjs's. → [{ variantId, styleId, layout, operations, problems }]
 */
export function drawLooks(compile, picker, frame = picker?.frame || DEFAULT_FRAME) {
  const looks = Array.isArray(picker?.looks) ? picker.looks.slice(0, VARIANT_COUNT) : []
  return looks.map((look) => {
    try {
      const fixes = frame === (picker.frame || DEFAULT_FRAME) ? look.fixes || [] : []
      const compiled = compile(picker.content, { styleId: look.styleId, layout: look.layout, frame, origin: { x: 0, y: 0 }, seed: 1, fixes })
      return { variantId: look.variantId, styleId: look.styleId, layout: look.layout, operations: compiled.operations, problems: [] }
    } catch (error) {
      return { variantId: look.variantId, styleId: look.styleId, layout: look.layout, operations: [], problems: [String(error?.message || 'This look could not be drawn.')] }
    }
  })
}

/** The content with the numbers the person said yes to marked approved (the card's Use it). */
export function withApproved(content, ids = []) {
  if (!ids.length || !Array.isArray(content?.facts)) return content
  const yes = new Set(ids)
  return { ...content, facts: content.facts.map((fact) => (yes.has(fact.id) && fact.status === 'unsourced' ? { ...fact, approved: true } : fact)) }
}

/**
 * Use this one: infographics.create for the look picked, from the plan (no agent asked again), placed on the slate as a
 * suggestion the person keeps or discards (mode propose), with the frame shown and the numbers they said yes to.
 */
export function useLookInput(picker, index, { frame, approve = [] } = {}) {
  const look = variantsShown(picker?.looks)[index]
  if (!look || !picker?.planId || !picker?.shareId) return null
  return { planId: picker.planId, variant: look.variantId, shareId: picker.shareId, ...(frame && { frame }), ...(approve.length && { approve: [...new Set(approve)] }), mode: 'propose' }
}

/** What the conversation says once a look is placed: a suggestion it offers Keep and Discard for (SuggestionChoice), or saved. */
export const usedLookWords = (index, { suggested = true } = {}) => suggested
  ? `Placed look ${letterOf(index)} on the slate as a suggestion. Keep or discard it here or on the slate.`
  : `Placed look ${letterOf(index)} on the slate.`
