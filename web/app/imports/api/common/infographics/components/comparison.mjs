// comparison: two to four columns compared row by row. A cell is a mark (yes: a filled disc,
// partial: a smaller disc in a ring, no: an empty ring), text, or a fact's number; the highlighted column sits
// on a tinted card.
import { MIN_NOTE } from './geometry.mjs'
import { defineKind } from './kind.mjs'
import { contrast, factOf, flagChip, flagged, flagRow, flagSize, iconBadge, mix, roundedShape, shapePart, textPart, typeOf, LAYER } from './parts.mjs'

// What a mark means, drawn as a kit glyph in a tinted disc: a check, a cross, a half disc.
const MARK_WORDS = Object.freeze({ yes: 'Yes', partial: 'Partly', no: 'No' })
const SEMANTIC = Object.freeze({ yes: '#16A34A', partial: '#D97706', no: '#E11D48' })
/** A mark's color, readable on the card: green, amber or rose (the highlighted column's yes wears its own color). */
function markColor(ctx, mark, highlight) {
  let c = highlight && mark === 'yes' ? ctx.anchorOnCard : SEMANTIC[mark]
  for (let k = 0; k < 8 && contrast(c, ctx.cardFill) < 3; k += 1) c = mix(c, ctx.ink, 0.2)
  return c
}
/** Partly: a half disc in a ring (a ring with a smaller disc when the half would be under the engine's smallest note). */
function partialMark(ctx, { index, x, y, size, color }) {
  const ring = shapePart({ slot: 'markbg', index, role: 'chart-mark', layer: LAYER.track, x, y, w: size, h: size, shape: 'circle', style: { backgroundColor: mix(color, ctx.cardFill, 0.84), borderColor: color, borderWidth: 2 } })
  if (size / 2 >= MIN_NOTE) {
    const r = size / 2
    return [ring, shapePart({ slot: 'mark', index, role: 'chart-mark', x: x + r, y, w: r, h: size, shape: { name: 'ig-half', d: `M 0 0 A ${r} ${r} 0 0 1 0 ${size} Z` }, style: { backgroundColor: color }, geom: { mark: 'partial' } })]
  }
  const inner = Math.max(MIN_NOTE, Math.round(size * 0.56))
  return [ring, shapePart({ slot: 'mark', index, role: 'chart-mark', x: x + (size - inner) / 2, y: y + (size - inner) / 2, w: inner, h: inner, shape: 'circle', style: { backgroundColor: color }, geom: { mark: 'partial', inner } })]
}

// What a cell prints (2026-12-06, PROD prod-ig: "How a city recycling program works" printed the phase names
// Collection / Sorting / Processing in every Key Goal and Responsibility cell). Every cell cites the fact that says it,
// and a cell with a fact prints that fact's display, so a number is printed exactly as its source says it. On thin
// input the agent cites the fact that names the row ("Collection") and writes the cell's own words in its text; the
// display then only repeats the row's (or the column's) label. Such a display is not what the cell says: the cell
// prints its own text instead, or a dash when it has none (typing into it writes its text).
const DASH = '\u2014'
const plain = (s) => String(s ?? '').normalize('NFKD').toLowerCase()
  .replace(/^\s*(?:\d{1,2}|[a-z])[.)]\s+/, '')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
/** Whether words only repeat a label (the same words, numbering, case and punctuation aside). */
export const repeatsLabel = (words, ...labels) => {
  const w = plain(words)
  return Boolean(w) && labels.some((l) => plain(l) === w)
}
/**
 * What cell c of a row prints → { text, from: 'fact' | 'text' | 'dash' } (null for a mark drawn as a glyph).
 * factById: id → fact. A cell bound to its fact ('fact') writes an edit to the fact; otherwise to its own text.
 */
export function cellShows(cell, { row, column, factById }) {
  if (!cell || (cell.mark !== 'text' && !cell.value)) return null
  if (!cell.value) return { text: cell.text ?? '', from: 'text' }
  const fact = cell.value && typeof cell.value.fact === 'string' ? factById(cell.value.fact) : null
  const display = fact?.display ?? ''
  if (!repeatsLabel(display, row?.label, column?.label)) return { text: display, from: 'fact' }
  const own = String(cell.text ?? '').trim()
  if (own && !repeatsLabel(own, row?.label, column?.label)) return { text: own, from: 'text' }
  return { text: DASH, from: 'dash' }
}
const factLookup = (facts) => {
  if (facts instanceof Map) return (id) => facts.get(id) || null
  const byId = new Map((Array.isArray(facts) ? facts : []).map((f) => [f?.id, f]))
  return (id) => byId.get(id) || null
}

const measure2 = (ctx, text, style) => Math.ceil(textPart(ctx, { slot: 'probe', role: 'legend', text, style, color: '#000000', x: 0, y: 0, w: 2000 }).measured.width) + 6

export default defineKind('comparison', {
  minW: 300,
  check(data) {
    const cols = (data.columns || []).length
    const errors = []
    ;(data.rows || []).forEach((row, r) => {
      if ((row.cells || []).length !== cols) errors.push({ path: `rows[${r}].cells`, message: `A row needs one cell per column (${cols}).` })
      ;(row.cells || []).forEach((cell, c) => {
        if (cell.mark === 'text' && !cell.text && !cell.value) errors.push({ path: `rows[${r}].cells[${c}]`, message: 'A text cell needs its text or a fact.' })
      })
    })
    return errors
  },
  draw(data, box, ctx) {
    const columns = data.columns || []
    const rows = data.rows || []
    const n = columns.length
    const labelW = Math.min(box.w * 0.36, Math.max(140 * ctx.scale, box.w * 0.28))
    const cw = (box.w - labelW) / n
    const head = typeOf(ctx, 'item', { weight: 800 })
    const label = typeOf(ctx, 'item', { weight: 600, scale: 0.95 })
    const cellText = typeOf(ctx, 'caption', { weight: 600 })
    const mark = Math.max(40, Math.round(38 * ctx.scale))
    const parts = []
    const pad = 12 * ctx.scale
    // Header.
    let headH = 0
    const headers = columns.map((col, c) => {
      const t = textPart(ctx, { slot: 'column', index: c, role: 'label', text: col.label, style: head, color: col.highlight ? ctx.accentText(ctx.anchorOnCard) : ctx.ink, x: box.x + labelW + c * cw + 6, y: box.y + pad, w: cw - 12, align: 'center' })
      headH = Math.max(headH, t.h)
      return t
    })
    let y = box.y + pad + headH + 6 * ctx.scale
    const rowTops = []
    const used = new Set()
    // the marks that stand at the top of their row, with a chip under them
    const chipped = new Set()
    rows.forEach((row, r) => {
      const l = textPart(ctx, { slot: 'rowlabel', index: r, role: 'label', text: row.label, style: label, color: ctx.ink, x: box.x, y, w: labelW - 12 })
      let h = Math.max(l.h, mark + 12 * ctx.scale)
      const cells = []
      ;(row.cells || []).slice(0, n).forEach((cell, c) => {
        const index = r * n + c
        const cx = box.x + labelW + c * cw + cw / 2
        const shows = cellShows(cell, { row, column: columns[c], factById: (id) => factOf(ctx, { fact: id }) })
        if (shows) {
          const { text, from } = shows
          const t = textPart(ctx, { slot: 'cell', index, role: from === 'fact' ? 'stat' : 'body', text, style: from === 'fact' ? { ...cellText, weight: 800 } : cellText, color: ctx.ink, x: cx - cw / 2 + 6, y, w: cw - 12, align: 'center' })
          cells.push(t)
          h = Math.max(h, t.h)
          if (cell.value && flagged(ctx, cell.value)) {
            cells.push(...flagChip(ctx, { index, x: cx - flagSize(ctx, cw - 12).w / 2, y: y + t.h - 5, sectionFill: ctx.cardFill, maxW: cw - 12 }))
            h = Math.max(h, t.h + flagRow(ctx, cw - 12))
          }
        } else {
          const kind = MARK_WORDS[cell.mark] ? cell.mark : 'no'
          const color = markColor(ctx, kind, columns[c]?.highlight)
          used.add(kind)
          if (kind === 'partial') cells.push(...partialMark(ctx, { index, x: cx - mark / 2, y, size: mark, color }))
          else {
            // the highlighted column's marks are filled discs in its color (the column reads first)
            const look = columns[c]?.highlight ? { ...ctx, theme: { ...ctx.theme, icon: { style: 'filled', badge: 'circle', tint: 1 } } } : ctx
            const glyph = iconBadge(look, { slot: 'mark', index, icon: kind === 'yes' ? 'check' : 'close', x: cx - mark / 2, y, size: mark, color, on: ctx.cardFill })
            for (const g of glyph) {
              if (g.slot === 'iconbg' || g.slot === 'markbg') g.slot = 'markbg'
              g.role = 'chart-mark'
              g.geom = { mark: kind }
            }
            // no kit glyph here: a filled disc says yes, an empty ring no
            if (!glyph.some((g) => g.slot === 'mark')) {
              glyph.length = 0
              glyph.push(kind === 'yes'
                ? shapePart({ slot: 'mark', index, role: 'chart-mark', x: cx - mark / 2, y, w: mark, h: mark, shape: 'circle', style: { backgroundColor: color }, geom: { mark: 'yes' } })
                : shapePart({ slot: 'mark', index, role: 'chart-mark', x: cx - mark / 2, y, w: mark, h: mark, shape: 'circle', style: { backgroundColor: ctx.cardFill, borderColor: color, borderWidth: 2 }, geom: { mark: 'no' } }))
            }
            cells.push(...glyph)
          }
          // (what a mark claims may have no source either: its chip stands under it)
          if (cell.value && flagged(ctx, cell.value)) {
            cells.push(...flagChip(ctx, { index, x: cx - flagSize(ctx, cw - 12).w / 2, y: y + mark + 6, sectionFill: ctx.cardFill, maxW: cw - 12 }))
            h = Math.max(h, mark + 6 + flagRow(ctx, cw - 12))
            chipped.add(index)
          }
        }
      })
      // Marks sit in the row's middle (a glyph keeps its place in its disc).
      for (const p of cells) if ((p.slot === 'mark' || p.slot === 'markbg') && !chipped.has(p.index)) p.note.y += (h - mark) / 2
      parts.push(l, ...cells)
      rowTops.push(y)
      y += h + 6 * ctx.scale
    })
    const tableBottom = y + pad - 6 * ctx.scale
    // The key: what each mark means, under the table.
    if (used.size) {
      const key = typeOf(ctx, 'caption', { weight: 600 })
      const D = Math.max(MIN_NOTE, Math.round(22 * ctx.scale))
      let kx = box.x
      ;['yes', 'partial', 'no'].filter((k) => used.has(k)).forEach((k, i) => {
        const color = markColor(ctx, k, false)
        const ky = tableBottom + 2 * ctx.scale
        if (k === 'partial') parts.push(...partialMark(ctx, { index: 900 + i, x: kx, y: ky, size: D, color }).map((p) => ({ ...p, slot: p.slot === 'mark' ? 'keymark' : 'keybg' })))
        else parts.push(...iconBadge(ctx, { slot: 'keymark', index: 900 + i, icon: k === 'yes' ? 'check' : 'close', x: kx, y: ky, size: D, color, on: ctx.cardFill }).map((p) => ({ ...p, slot: p.slot === 'keymarkbg' ? 'keybg' : 'keymark' })))
        const t = textPart(ctx, { slot: 'key', index: i, role: 'legend', text: MARK_WORDS[k], style: key, color: ctx.inkMuted, x: kx + D + 8, y: ky + (D - (key.size * 1.3 + 14)) / 2, w: measure2(ctx, MARK_WORDS[k], key) })
        parts.push(t)
        kx += D + 8 + measure2(ctx, MARK_WORDS[k], key) + 22 * ctx.scale
      })
      y = tableBottom + D + 10 * ctx.scale
    }
    const bottom = used.size ? y : tableBottom
    // The highlighted column's card, behind its header and cells.
    columns.forEach((col, c) => {
      if (!col.highlight) return
      const x = box.x + labelW + c * cw + 4
      parts.push(shapePart({ slot: 'colcard', index: c, role: 'card', layer: LAYER.track, x, y: box.y, w: cw - 8, h: tableBottom - box.y, shape: roundedShape(cw - 8, tableBottom - box.y, 16 * ctx.scale, 'ig-colcard'), style: { backgroundColor: mix(ctx.anchorOnCard, ctx.cardFill, 0.9) } }))
    })
    parts.push(...headers)
    return { parts, height: bottom - box.y }
  },
  // facts: the content's facts (a cell that prints its own words, not its fact's, is bound to its text)
  bindings(data, facts) {
    const out = {}
    const n = (data.columns || []).length
    const factById = factLookup(facts)
    ;(data.columns || []).forEach((_c, c) => { out[`column-${c}`] = { path: ['columns', c, 'label'] } })
    ;(data.rows || []).forEach((row, r) => {
      out[`rowlabel-${r}`] = { path: ['rows', r, 'label'] }
      ;(row.cells || []).forEach((cell, c) => {
        const shows = cell.value ? cellShows(cell, { row, column: data.columns?.[c], factById }) : null
        if (cell.value && (!facts || shows?.from === 'fact')) out[`cell-${r * n + c}`] = { fact: cell.value.fact }
        else if (cell.value || cell.mark === 'text') out[`cell-${r * n + c}`] = { path: ['rows', r, 'cells', c, 'text'] }
      })
    })
    return out
  },
  present(section, parts) {
    const n = (section.data.columns || []).length
    const order = []
    for (let c = 0; c < n; c += 1) order.push(...parts.filter((p) => ['mark', 'markbg', 'cell'].includes(p.slot) && p.index % n === c))
    return [{ layout: 'compare', parts, build: order }]
  },
})
