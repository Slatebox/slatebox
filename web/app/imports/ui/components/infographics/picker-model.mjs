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

/** The card's heading and the line under it. */
export function factSheetWords(rows) {
  const flagged = rows.filter((row) => row.flagged).length
  return {
    heading: 'Here\'s what I\'ll use',
    note: flagged
      ? `${flagged === 1 ? '1 number has' : `${flagged} numbers have`} no source. Choose Use it to keep ${flagged === 1 ? 'it' : 'them'}, or edit the content.`
      : rows.length ? 'Every number has a source.' : 'No numbers yet.',
  }
}
