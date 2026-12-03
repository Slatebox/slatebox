// comparison: two to four columns compared row by row. A cell is a mark (yes: a filled disc,
// partial: a smaller disc in a ring, no: an empty ring), text, or a fact's number; the highlighted column sits
// on a tinted card.
import { MIN_NOTE } from './geometry.mjs'
import { defineKind } from './kind.mjs'
import { displayOf, factOf, flagChip, mix, needsOk, roundedShape, shapePart, textPart, typeOf, LAYER } from './parts.mjs'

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
    const mark = Math.max(30, Math.round(30 * ctx.scale))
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
    rows.forEach((row, r) => {
      const l = textPart(ctx, { slot: 'rowlabel', index: r, role: 'label', text: row.label, style: label, color: ctx.ink, x: box.x, y, w: labelW - 12 })
      let h = Math.max(l.h, mark + 12 * ctx.scale)
      const cells = []
      ;(row.cells || []).slice(0, n).forEach((cell, c) => {
        const index = r * n + c
        const cx = box.x + labelW + c * cw + cw / 2
        if (cell.mark === 'text' || cell.value) {
          const text = cell.value ? displayOf(ctx, cell.value) : cell.text
          const t = textPart(ctx, { slot: 'cell', index, role: cell.value ? 'stat' : 'body', text, style: cell.value ? { ...cellText, weight: 800 } : cellText, color: ctx.ink, x: cx - cw / 2 + 6, y, w: cw - 12, align: 'center' })
          cells.push(t)
          if (cell.value && needsOk(factOf(ctx, cell.value))) cells.push(...flagChip(ctx, { index, x: cx - 50 * ctx.scale, y: y + t.h - 6, sectionFill: ctx.cardFill }))
          h = Math.max(h, t.h)
        } else {
          const color = columns[c]?.highlight ? ctx.anchorOnCard : mix(ctx.ink, ctx.cardFill, 0.25)
          const at = { x: cx - mark / 2, w: mark, h: mark }
          if (cell.mark === 'yes') cells.push(shapePart({ slot: 'mark', index, role: 'chart-mark', ...at, y, shape: 'circle', style: { backgroundColor: color }, geom: { mark: 'yes' } }))
          else if (cell.mark === 'partial') {
            cells.push(shapePart({ slot: 'markbg', index, role: 'chart-mark', layer: LAYER.track, ...at, y, shape: 'circle', style: { backgroundColor: ctx.cardFill, borderColor: color, borderWidth: 2 } }))
            // A disc inside the ring (a half disc would be narrower than the engine's smallest note).
            const inner = Math.max(MIN_NOTE, Math.round(mark * 0.56))
            cells.push(shapePart({ slot: 'mark', index, role: 'chart-mark', x: cx - inner / 2, y, w: inner, h: inner, shape: 'circle', style: { backgroundColor: color }, geom: { mark: 'partial', inner } }))
          } else cells.push(shapePart({ slot: 'mark', index, role: 'chart-mark', ...at, y, shape: 'circle', style: { backgroundColor: ctx.cardFill, borderColor: mix(ctx.ink, ctx.cardFill, 0.4), borderWidth: 2 }, geom: { mark: 'no' } }))
        }
      })
      // Marks sit in the row's middle.
      for (const p of cells) if (p.slot === 'mark' || p.slot === 'markbg') p.note.y = y + (h - p.note.height) / 2
      parts.push(l, ...cells)
      rowTops.push(y)
      y += h + 6 * ctx.scale
    })
    const bottom = y + pad - 6 * ctx.scale
    // The highlighted column's card, behind its header and cells.
    columns.forEach((col, c) => {
      if (!col.highlight) return
      const x = box.x + labelW + c * cw + 4
      parts.push(shapePart({ slot: 'colcard', index: c, role: 'card', layer: LAYER.track, x, y: box.y, w: cw - 8, h: bottom - box.y, shape: roundedShape(cw - 8, bottom - box.y, 16 * ctx.scale, 'ig-colcard'), style: { backgroundColor: mix(ctx.anchorOnCard, ctx.cardFill, 0.9) } }))
    })
    parts.push(...headers)
    return { parts, height: bottom - box.y }
  },
  bindings(data) {
    const out = {}
    const n = (data.columns || []).length
    ;(data.columns || []).forEach((_c, c) => { out[`column-${c}`] = { path: ['columns', c, 'label'] } })
    ;(data.rows || []).forEach((row, r) => {
      out[`rowlabel-${r}`] = { path: ['rows', r, 'label'] }
      ;(row.cells || []).forEach((cell, c) => {
        if (cell.value) out[`cell-${r * n + c}`] = { fact: cell.value.fact }
        else if (cell.mark === 'text') out[`cell-${r * n + c}`] = { path: ['rows', r, 'cells', c, 'text'] }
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
