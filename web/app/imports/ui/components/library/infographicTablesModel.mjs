// An infographic's tables as words (A10, growth-1213 walks): on a phone the item page draws the whole infographic in a
// box 358 px wide, so a comparison table's cells print a few pixels high and could only be read after a tap. Under the
// picture the page lists each table as stacked rows (InfographicTables.jsx): the row's label, then each column's label
// and value, wrapping in the page's width, never wider than it.
//
// What a table says is read from the slate itself: its structure and its marks from the infographic's provenance
// (content.sections, comparison data), and every label and cell's words from the note that prints it (options.sbPart:
// { section, slot: 'column' | 'rowlabel' | 'cell', index }), so an edit made on the slate before publishing is what the
// list says. A note gone from the slate falls back to what the content prints (comparison.mjs cellShows). Pure.
import { cellShows } from '../../../api/common/infographics/components/comparison.mjs'

/** How a mark reads in words (comparison.mjs MARK_WORDS: the glyph's meaning). */
export const MARK_WORDS = Object.freeze({ yes: 'Yes', partial: 'Partly', no: 'No' })
const DASH = '—'
const clip = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)

/** The infographic content a slate's provenance holds (record v2: provenance.content; v1: content), or null. */
export function provenanceContent(slate) {
  const record = slate?.options?.infographic
  if (!record || typeof record !== 'object') return null
  const content = record.v === 2 ? record.provenance?.content : record.content || record.provenance?.content
  return content && Array.isArray(content.sections) ? content : null
}

/**
 * The tables of an infographic slate (its comparison sections), as words: [{ id, heading, columns: [label], rows:
 * [{ label, cells: [text] }] }]. Empty for any other slate.
 */
export function infographicTables(slate) {
  const content = provenanceContent(slate)
  if (!content) return []
  // the words each note prints now, by section, slot and index
  const printed = new Map()
  for (const node of Array.isArray(slate?.nodes) ? slate.nodes : []) {
    const o = node?.options || {}
    const p = o.sbPart
    if (!p || typeof p.section !== 'string' || typeof o.text !== 'string') continue
    printed.set(`${p.section}|${p.slot}|${p.index ?? 0}`, o.text)
  }
  const facts = new Map((Array.isArray(content.facts) ? content.facts : []).map((f) => [f?.id, f]))
  const factById = (id) => facts.get(id) || null
  const out = []
  for (const section of content.sections) {
    if (section?.kind !== 'comparison') continue
    const columns = Array.isArray(section.data?.columns) ? section.data.columns : []
    const rows = Array.isArray(section.data?.rows) ? section.data.rows : []
    const n = columns.length
    if (!n || !rows.length) continue
    const said = (slot, index, fallback) => {
      const own = printed.get(`${section.id}|${slot}|${index}`)
      return clip(own ?? fallback, 240) || DASH
    }
    out.push({
      id: String(section.id),
      heading: clip(section.heading, 120),
      columns: columns.map((col, c) => said('column', c, col?.label)),
      rows: rows.map((row, r) => ({
        label: said('rowlabel', r, row?.label),
        cells: columns.map((col, c) => {
          const cell = (row?.cells || [])[c]
          const shows = cell ? cellShows(cell, { row, column: col, factById }) : null
          if (shows) return said('cell', r * n + c, shows.text)
          return MARK_WORDS[cell?.mark] || DASH
        }),
      })),
    })
  }
  return out
}
