// stat (KPI): one to four big numbers, each with its label and a short note.
import { defineKind } from './kind.mjs'
import { approvedMark, approvedUnsourced, displayOf, factOf, flagChip, iconBadge, measure, needsOk, readable, textPart, typeOf, accentAt, STACK } from './parts.mjs'
import { lineWidth } from './text.mjs'

/** The stat size at which `display` fits one line of width w. */
export function statSize(ctx, display, w, base) {
  let size = base.size
  const style = { ...base }
  while (size > 18 && lineWidth(display, { ...style, size, case: 'none', tracking: ctx.support.letterSpacing ? style.tracking : 0 }) > w - 6) size *= 0.95
  return Math.round(size * 10) / 10
}

function cells(n, w, ctx) {
  const cols = n <= 1 ? 1 : w / n >= 190 * ctx.scale ? n : 2
  return { cols, rows: Math.ceil(n / cols) }
}

export default defineKind('stat', {
  minW: 180,
  draw(data, box, ctx) {
    const items = data.items || []
    const { cols } = cells(items.length, box.w, ctx)
    const gap = 24 * ctx.scale
    const cw = (box.w - gap * (cols - 1)) / cols
    // a lone number in a wide card is drawn larger (it is the card's whole point)
    const lone = items.length === 1 && cw >= 380 * ctx.scale ? 1.35 : 1
    const big = typeOf(ctx, 'stat', { scale: (ctx.emphasis === 'hero' ? 1.2 : ctx.emphasis === 'minor' ? 0.8 : 1) * lone })
    const label = typeOf(ctx, 'item')
    const note = typeOf(ctx, 'caption')
    const parts = []
    let rowTop = box.y
    let rowH = 0
    let height = 0
    // One size for every number in the section, so they line up.
    const size = Math.min(...items.map((item) => statSize(ctx, displayOf(ctx, item.value) || '0', cw, big)))
    items.forEach((item, i) => {
      const col = i % cols
      if (col === 0 && i > 0) {
        rowTop += rowH + gap
        rowH = 0
      }
      const x = box.x + col * (cw + gap)
      let y = rowTop
      const color = readable(items.length > 1 ? accentAt(ctx.theme, ctx.sectionIndex + i) : ctx.theme.colors.anchor, ctx.cardFill, ctx.theme, 3)
      const badge = iconBadge(ctx, { index: i, icon: item.icon, x, y, size: 44 * ctx.scale, color: accentAt(ctx.theme, ctx.sectionIndex + i), on: ctx.cardFill })
      if (badge.length) {
        parts.push(...badge)
        y += 44 * ctx.scale + 10 * ctx.scale
      }
      const display = displayOf(ctx, item.value)
      const valueStyle = { ...big, size }
      const value = textPart(ctx, { slot: 'value', index: i, role: 'stat', text: display, style: valueStyle, color, x, y, w: cw, h: Math.ceil(size * 1.12 + 14) })
      parts.push(value)
      const fact = factOf(ctx, item.value)
      if (approvedUnsourced(fact)) parts.push(...approvedMark(ctx, { index: i, x: x + Math.min(cw - 14, measure(ctx, display, valueStyle, cw + 14).width + 2), y, size, color }))
      if (needsOk(fact)) {
        const m = measure(ctx, display, valueStyle, cw + 14)
        parts.push(...flagChip(ctx, { index: i, x: Math.min(x + m.width + 10, x + cw - 110 * ctx.scale), y: y + 4, sectionFill: ctx.cardFill }))
      }
      y += value.h - STACK
      const labelPart = textPart(ctx, { slot: 'label', index: i, role: 'label', text: item.label, style: label, color: ctx.ink, x, y, w: cw })
      parts.push(labelPart)
      y += labelPart.h - STACK
      if (item.note) {
        const notePart = textPart(ctx, { slot: 'note', index: i, role: 'body', text: item.note, style: note, color: ctx.inkMuted, x, y, w: cw })
        parts.push(notePart)
        y += notePart.h
      }
      rowH = Math.max(rowH, y - rowTop)
      height = Math.max(height, y - box.y)
    })
    return { parts, height }
  },
  bindings(data) {
    const out = {}
    ;(data.items || []).forEach((item, i) => {
      out[`value-${i}`] = { fact: item.value?.fact }
      out[`label-${i}`] = { path: ['items', i, 'label'] }
      out[`note-${i}`] = { path: ['items', i, 'note'] }
    })
    return out
  },
  present(section, parts) {
    // A big number per KPI.
    return (section.data.items || []).map((item, i) => ({
      layout: 'bigNumber',
      parts: parts.filter((p) => p.index === i),
      build: parts.filter((p) => p.index === i && p.slot === 'value'),
      number: i,
    }))
  },
})

