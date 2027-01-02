// bar: two to twelve bars, each exactly as long as its value is of the axis maximum.
import { MIN_NOTE } from './geometry.mjs'
import { defineKind } from './kind.mjs'
import { accentAt, displayOf, flagChip, flagged, flagRow, flagSize, measure, mix, pillShape, readable, seriesAt, shapePart, textPart, typeOf, valueOf, LAYER } from './parts.mjs'

/** The axis maximum: the max fact's value, else the largest value. */
export function barMax(data, ctx) {
  const max = valueOf(ctx, data.max)
  if (max != null && max > 0) return max
  return Math.max(0, ...(data.items || []).map((item) => valueOf(ctx, item.value) ?? 0))
}

/** The exact length of a bar on a track. */
export const barLength = (value, max, track) => (max > 0 ? (Math.max(0, value) / max) * track : 0)

function colors(data, ctx, i) {
  const strong = seriesAt(ctx.theme, ctx.sectionIndex)
  if (Number.isInteger(data.highlight)) {
    // the other bars in a neutral tint of the words' color (an accent faded into a dark card turns muddy)
    return i === data.highlight ? accentAt(ctx.theme, ctx.sectionIndex) : mix(ctx.ink, ctx.cardFill, 0.68)
  }
  return strong
}

export default defineKind('bar', {
  minW: 220,
  check(data, ctx) {
    const errors = []
    ;(data.items || []).forEach((item, i) => {
      const v = valueOf(ctx, item.value)
      if (v == null) errors.push({ path: `items[${i}].value`, message: 'A bar needs a fact with a number.' })
      else if (v < 0) errors.push({ path: `items[${i}].value`, message: 'A bar cannot show a value below zero.' })
    })
    const max = valueOf(ctx, data.max)
    if (data.max && max != null && (data.items || []).some((item) => (valueOf(ctx, item.value) ?? 0) > max)) {
      errors.push({ path: 'max', message: 'A bar is longer than the axis maximum.' })
    }
    if (Number.isInteger(data.highlight) && data.highlight >= (data.items || []).length) errors.push({ path: 'highlight', message: 'The highlighted bar is not one of the bars.' })
    return errors
  },
  draw(data, box, ctx) {
    return data.orientation === 'vertical' ? vertical(data, box, ctx) : horizontal(data, box, ctx)
  },
  bindings(data) {
    const out = {}
    ;(data.items || []).forEach((item, i) => {
      out[`label-${i}`] = { path: ['items', i, 'label'] }
      out[`value-${i}`] = { fact: item.value?.fact }
    })
    return out
  },
  present(section, parts) {
    return [{ layout: 'group', parts, build: parts.filter((p) => p.slot === 'bar').sort((a, b) => a.index - b.index) }]
  },
})

function horizontal(data, box, ctx) {
  const items = data.items || []
  const label = typeOf(ctx, 'item', { scale: items.length > 6 ? 0.9 : 1 })
  // the number is what a bar is there for: it is set larger than its label while the page has room
  const value = typeOf(ctx, 'item', { weight: 800, scale: items.length > 6 ? 0.9 : Math.max(1, Math.min(1.5, 1.2 * (ctx.statScale ?? 1))) })
  const thick = Math.max(MIN_NOTE, Math.round(20 * Math.min(1.3, ctx.scale)))
  const gap = (items.length > 6 ? 10 : 16) * ctx.scale
  const max = barMax(data, ctx)
  const parts = []
  let y = box.y
  items.forEach((item, i) => {
    const display = displayOf(ctx, item.value)
    const valueW = Math.min(box.w * 0.4, Math.max(60, display.length * value.size * 0.62 + 10))
    // a number with no source: its chip stands before it, or on a row of its own where the label would be left too little
    const chip = flagged(ctx, item.value) ? flagSize(ctx, box.w) : null
    const room = box.w - valueW - 8
    const own = chip && room - chip.w - 8 < Math.min(measure(ctx, item.label, label, 4000).width, room * 0.6) ? chip : null
    const l = textPart(ctx, { slot: 'label', index: i, role: 'label', text: item.label, style: label, color: ctx.inkMuted, x: box.x, y: y + Math.max(0, Math.round((value.size - label.size) * 1.2)), w: room - (chip && !own ? chip.w + 8 : 0) })
    const v = textPart(ctx, { slot: 'value', index: i, role: 'stat', text: display, style: value, color: ctx.ink, x: box.x + box.w - valueW, y, w: valueW, align: 'right' })
    parts.push(l, v)
    if (chip && !own) parts.push(...flagChip(ctx, { index: i, x: box.x + room - chip.w, y: y + (v.h - chip.h) / 2, sectionFill: ctx.cardFill, maxW: box.w }))
    // (a mark is as high as it is: the bar begins clear of it, as clear as the words)
    y = Math.max(l.note.y + l.h, y + v.h, chip && !own ? y + (v.h + chip.h) / 2 + 14 : 0) - 6
    if (own) {
      parts.push(...flagChip(ctx, { index: i, x: box.x + box.w - own.w, y, sectionFill: ctx.cardFill, maxW: box.w }))
      y += flagRow(ctx, box.w)
    }
    parts.push(shapePart({ slot: 'track', index: i, role: 'chart-mark', layer: LAYER.track, x: box.x, y, w: box.w, h: thick, shape: pillShape(box.w, thick), style: { backgroundColor: ctx.track } }))
    const length = barLength(valueOf(ctx, item.value) ?? 0, max, box.w)
    if (length > 0) {
      const drawn = Math.max(MIN_NOTE, length)
      parts.push(shapePart({
        slot: 'bar', index: i, role: 'chart-mark', x: box.x, y, w: drawn, h: thick, shape: pillShape(drawn, thick),
        style: { backgroundColor: colors(data, ctx, i) },
        geom: { length, track: box.w, value: valueOf(ctx, item.value), max, short: drawn !== length },
      }))
    }
    y += thick + gap
  })
  return { parts, height: y - gap - box.y }
}

function vertical(data, box, ctx) {
  const items = data.items || []
  const n = items.length
  const label = typeOf(ctx, 'caption', { weight: 600 })
  const value = typeOf(ctx, 'item', { weight: 700 })
  const plot = Math.max(140 * ctx.scale, Math.min(320 * ctx.scale, box.w * 0.5))
  const slot = box.w / n
  // a number with no source wears its chip over it: bars too close together for one are drawn lying down instead
  const chips = items.some((item) => flagged(ctx, item.value))
  const chip = chips ? flagSize(ctx) : null
  if (chip && slot < chip.w + 8) return horizontal(data, box, ctx)
  const thick = Math.max(MIN_NOTE, Math.min(64 * ctx.scale, slot * 0.56))
  const max = barMax(data, ctx)
  const parts = []
  const valueH = Math.ceil(value.size * 1.3 + 14)
  const base = box.y + valueH + plot + (chip ? flagRow(ctx) : 0)
  let labelsH = 0
  items.forEach((item, i) => {
    const cx = box.x + slot * (i + 0.5)
    const x = cx - thick / 2
    parts.push(shapePart({ slot: 'track', index: i, role: 'chart-mark', layer: LAYER.track, x, y: base - plot, w: thick, h: plot, shape: pillShape(thick, plot), style: { backgroundColor: ctx.track } }))
    const length = barLength(valueOf(ctx, item.value) ?? 0, max, plot)
    const drawn = Math.max(MIN_NOTE, length)
    if (length > 0) {
      parts.push(shapePart({
        slot: 'bar', index: i, role: 'chart-mark', x, y: base - drawn, w: thick, h: drawn, shape: pillShape(thick, drawn),
        style: { backgroundColor: colors(data, ctx, i) },
        geom: { length, track: plot, value: valueOf(ctx, item.value), max, short: drawn !== length },
      }))
    }
    const display = displayOf(ctx, item.value)
    parts.push(textPart(ctx, { slot: 'value', index: i, role: 'stat', text: display, style: value, color: readable(ctx.ink, ctx.cardFill, ctx.theme), x: cx - slot / 2 + 4, y: base - drawn - valueH, w: slot - 8, align: 'center' }))
    if (flagged(ctx, item.value)) parts.push(...flagChip(ctx, { index: i, x: cx - chip.w / 2, y: base - drawn - valueH - chip.h + 4, sectionFill: ctx.cardFill }))
    const l = textPart(ctx, { slot: 'label', index: i, role: 'label', text: item.label, style: label, color: ctx.inkMuted, x: cx - slot / 2 + 4, y: base + 8, w: slot - 8, align: 'center' })
    parts.push(l)
    labelsH = Math.max(labelsH, l.h)
  })
  return { parts, height: base + 8 + labelsH - box.y }
}
