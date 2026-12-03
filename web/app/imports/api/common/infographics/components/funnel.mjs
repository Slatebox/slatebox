// funnel: two to seven stages, widest first; each band's top edge is exactly its share of the first
// stage, and it narrows to the next stage's width. Labels and values sit beside the bands.
import { MIN_NOTE, outlineFits, trapezoidPath } from './geometry.mjs'
import { defineKind } from './kind.mjs'
import { displayOf, factOf, flagChip, measure, needsOk, seriesAt, mix, shapePart, textPart, typeOf, valueOf, STACK, approvedMark, approvedUnsourced } from './parts.mjs'

export default defineKind('funnel', {
  minW: 280,
  check(data, ctx) {
    const errors = []
    const values = (data.stages || []).map((stage) => valueOf(ctx, stage.value))
    values.forEach((v, i) => {
      if (v == null) errors.push({ path: `stages[${i}].value`, message: 'A stage needs a fact with a number.' })
      else if (v < 0) errors.push({ path: `stages[${i}].value`, message: 'A stage cannot be below zero.' })
      else if (i > 0 && values[i - 1] != null && v > values[i - 1]) errors.push({ path: `stages[${i}].value`, message: 'A funnel narrows: each stage is at most the one before it.' })
    })
    if (values[0] === 0) errors.push({ path: 'stages[0].value', message: 'The first stage must be above zero.' })
    return errors
  },
  draw(data, box, ctx) {
    const stages = data.stages || []
    const fw = Math.round(box.w * 0.56)
    const tx = box.x + fw + 24 * ctx.scale
    const tw = box.w - fw - 24 * ctx.scale
    const label = typeOf(ctx, 'item', { weight: 700 })
    const value = typeOf(ctx, 'item', { weight: 800, scale: 1.15 })
    const bandH = Math.max(MIN_NOTE * 2, Math.round(54 * ctx.scale))
    const gap = Math.round(6 * ctx.scale)
    const first = valueOf(ctx, stages[0]?.value) || 1
    const widths = stages.map((stage) => ((valueOf(ctx, stage.value) ?? 0) / first) * fw)
    const parts = []
    const vh = Math.ceil(value.size * 1.3 + 14)
    // The first value sits above its band's middle: start low enough that it stays in the box.
    let y = box.y + Math.max(0, vh - STACK - bandH / 2)
    let bottom = y
    stages.forEach((stage, i) => {
      const top = widths[i]
      const lower = i < stages.length - 1 ? widths[i + 1] : top * 0.94
      const w = Math.max(top, lower)
      const drawn = Math.max(MIN_NOTE, w)
      const cx = box.x + fw / 2
      const shape = outlineFits(drawn, bandH) && top > 0 ? { name: 'ig-band', d: trapezoidPath(Math.max(1, top), Math.max(1, lower), bandH) } : 'rectangle'
      const fill = mix(seriesAt(ctx.theme, ctx.sectionIndex), ctx.cardFill, Math.min(0.6, i * (0.5 / Math.max(1, stages.length - 1))))
      parts.push(shapePart({ slot: 'band', index: i, role: 'chart-mark', x: cx - drawn / 2, y, w: drawn, h: bandH, shape, style: { backgroundColor: fill }, geom: { top, bottom: lower, share: top / fw, value: valueOf(ctx, stage.value), short: drawn !== w } }))
      const display = displayOf(ctx, stage.value)
      const v = textPart(ctx, { slot: 'value', index: i, role: 'stat', text: display, style: value, color: ctx.ink, x: tx, y: y + bandH / 2 - (value.size * 1.3 + 14) + 6, w: tw })
      const l = textPart(ctx, { slot: 'label', index: i, role: 'label', text: stage.label, style: label, color: ctx.inkMuted, x: tx, y: v.note.y + v.h - STACK, w: tw })
      parts.push(v, l)
      if (approvedUnsourced(factOf(ctx, stage.value))) parts.push(...approvedMark(ctx, { index: i, x: tx + Math.ceil(measure(ctx, display, value, tw + 14).width) + 2, y: v.note.y, size: value.size, color: ctx.ink }))
      if (needsOk(factOf(ctx, stage.value))) parts.push(...flagChip(ctx, { index: i, x: tx + Math.ceil(measure(ctx, display, value, tw + 14).width) + 16, y: v.note.y + 4, sectionFill: ctx.cardFill }))
      // The next band starts where its words clear this one's.
      bottom = Math.max(bottom, y + bandH, l.note.y + l.h)
      y = Math.max(y + bandH + gap, l.note.y + l.h - bandH / 2 + v.h - STACK + gap)
    })
    return { parts, height: bottom - box.y }
  },
  bindings(data) {
    const out = {}
    ;(data.stages || []).forEach((stage, i) => {
      out[`label-${i}`] = { path: ['stages', i, 'label'] }
      out[`value-${i}`] = { fact: stage.value?.fact }
    })
    return out
  },
  present(section, parts) {
    return [{ layout: 'trace', parts, build: parts.filter((p) => p.slot === 'band').sort((a, b) => a.index - b.index) }]
  },
})
