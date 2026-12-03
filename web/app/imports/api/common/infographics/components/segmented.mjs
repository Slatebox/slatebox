// segmented: parts of one whole on one track, each segment exactly its share of the track; the
// parts must add up to the total (or to 100 for percentages).
import { MIN_NOTE, outlineFits, roundedRectPath } from './geometry.mjs'
import { defineKind } from './kind.mjs'
import { displayOf, factOf, flagChip, needsOk, seriesAt, shapePart, textPart, typeOf, valueOf, STACK } from './parts.mjs'

const isPercent = (fact) => fact?.unit === '%' || /%\s*$/.test(fact?.display || '')

/** The whole the segments divide: the total fact, else 100 for percentages, else their sum. */
export function segmentWhole(data, ctx) {
  const total = valueOf(ctx, data.total)
  if (total != null) return total
  const items = data.items || []
  if (items.length && items.every((item) => isPercent(factOf(ctx, item.value)))) return 100
  return items.reduce((sum, item) => sum + (valueOf(ctx, item.value) ?? 0), 0)
}

/** Tolerance for parts adding up: half a unit of the least precise display. */
export function tolerance(values) {
  const decimals = Math.max(0, ...values.map((v) => (String(v).split('.')[1] || '').length))
  return 0.5 * 10 ** -decimals * Math.max(1, values.length - 1) + 1e-9
}

export default defineKind('segmented', {
  minW: 240,
  check(data, ctx) {
    const errors = []
    const values = (data.items || []).map((item) => valueOf(ctx, item.value))
    values.forEach((v, i) => {
      if (v == null) errors.push({ path: `items[${i}].value`, message: 'A segment needs a fact with a number.' })
      else if (v < 0) errors.push({ path: `items[${i}].value`, message: 'A segment cannot be below zero.' })
    })
    if (values.every((v) => v != null)) {
      const sum = values.reduce((a, b) => a + b, 0)
      const whole = segmentWhole(data, ctx)
      const percent = !data.total && (data.items || []).every((item) => isPercent(factOf(ctx, item.value)))
      if ((data.total || percent) && Math.abs(sum - whole) > tolerance([...values, whole])) {
        errors.push({ path: data.total ? 'total' : 'items', message: `The parts add up to ${Math.round(sum * 1000) / 1000}, not ${whole}.` })
      }
    }
    return errors
  },
  draw(data, box, ctx) {
    const items = data.items || []
    const parts = []
    const thick = Math.max(28, Math.round(30 * ctx.scale))
    const whole = segmentWhole(data, ctx)
    const r = thick / 2
    let y = box.y
    if (data.total) {
      const t = textPart(ctx, { slot: 'total', index: 0, role: 'stat', text: displayOf(ctx, data.total), style: typeOf(ctx, 'item', { weight: 700 }), color: ctx.ink, x: box.x + box.w * 0.5, y, w: box.w * 0.5, align: 'right' })
      parts.push(t)
      y += t.h - STACK
    }
    let x = box.x
    items.forEach((item, i) => {
      const width = whole > 0 ? ((valueOf(ctx, item.value) ?? 0) / whole) * box.w : 0
      if (width <= 0) return
      const first = i === 0
      const last = i === items.length - 1
      const drawn = Math.max(MIN_NOTE, width)
      const corners = [first, last, last, first]
      const shape = first || last
        ? (outlineFits(drawn, thick) ? { name: 'ig-segment', d: roundedRectPath(drawn, thick, r, corners), fillRule: 'nonzero' } : 'roundedrectangle')
        : 'rectangle'
      parts.push(shapePart({ slot: 'segment', index: i, role: 'chart-mark', x, y, w: drawn, h: thick, shape, style: { backgroundColor: seriesAt(ctx.theme, ctx.sectionIndex + i) }, geom: { width, track: box.w, whole, value: valueOf(ctx, item.value), short: drawn !== width } }))
      x += width
    })
    y += thick + 14 * ctx.scale
    // The legend: a dot, the label, the value at the column's end.
    const cols = items.length > 4 && box.w > 520 * ctx.scale ? 2 : 1
    const cw = (box.w - (cols - 1) * 24 * ctx.scale) / cols
    const label = typeOf(ctx, 'item', { scale: 0.92 })
    const value = typeOf(ctx, 'item', { scale: 0.92, weight: 700 })
    const dot = MIN_NOTE
    let rowY = y
    let rowH = 0
    items.forEach((item, i) => {
      const col = i % cols
      if (col === 0 && i > 0) {
        rowY += rowH - 8
        rowH = 0
      }
      const cx = box.x + col * (cw + 24 * ctx.scale)
      const display = displayOf(ctx, item.value)
      const vw = Math.min(cw * 0.45, Math.max(56, display.length * value.size * 0.62 + 8))
      const l = textPart(ctx, { slot: 'label', index: i, role: 'legend', text: item.label, style: label, color: ctx.ink, x: cx + dot + 10, y: rowY, w: cw - dot - 10 - vw })
      const v = textPart(ctx, { slot: 'value', index: i, role: 'stat', text: display, style: value, color: ctx.ink, x: cx + cw - vw, y: rowY, w: vw, align: 'right' })
      parts.push(shapePart({ slot: 'dot', index: i, role: 'legend', x: cx, y: rowY + (Math.min(l.h, v.h) - dot) / 2 - Math.round(label.size * 0.12), w: dot, h: dot, shape: 'circle', style: { backgroundColor: seriesAt(ctx.theme, ctx.sectionIndex + i) } }), l, v)
      if (needsOk(factOf(ctx, item.value))) parts.push(...flagChip(ctx, { index: i, x: cx + cw - vw - 110 * ctx.scale, y: rowY + 2, sectionFill: ctx.cardFill }))
      rowH = Math.max(rowH, l.h, v.h)
    })
    return { parts, height: rowY + rowH - box.y }
  },
  bindings(data) {
    const out = { 'total-0': { fact: data.total?.fact } }
    ;(data.items || []).forEach((item, i) => {
      out[`label-${i}`] = { path: ['items', i, 'label'] }
      out[`value-${i}`] = { fact: item.value?.fact }
    })
    return out
  },
  present(section, parts) {
    return [{ layout: 'group', parts, build: parts.filter((p) => p.slot === 'segment').sort((a, b) => a.index - b.index) }]
  },
})
