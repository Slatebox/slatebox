// stat (KPI): one to four big numbers, each with its label and a short note.
import { defineKind } from './kind.mjs'
import { approvedMark, approvedUnsourced, displayOf, factOf, flagFor, flagged, flagSize, iconBadge, measure, readable, textPart, typeOf, accentAt, STACK } from './parts.mjs'
import { lineWidth } from './text.mjs'

/** The stat size at which `display` fits one line of width w. */
export function statSize(ctx, display, w, base) {
  let size = base.size
  const style = { ...base }
  while (size > 18 && lineWidth(display, { ...style, size, case: 'none', tracking: ctx.support.letterSpacing ? style.tracking : 0 }) > w - 6) size *= 0.95
  return Math.round(size * 10) / 10
}

/**
 * How many numbers stand side by side: all of them, unless they would come out small for the room the page gives them. Then they
 * stand each on a line of its own with its words beside it.
 */
function cells(items, w, ctx, big, gap) {
  const n = items.length
  const across = n <= 1 ? 1 : w / n >= 190 * ctx.scale ? n : 2
  if (n < 3 || w < 480 * ctx.scale) return { cols: across, beside: false }
  const sizeAt = (cols) => Math.min(...items.map((item) => statSize(ctx, displayOf(ctx, item.value) || '0', (w - gap * (cols - 1)) / cols, big)))
  if ((ctx.statScale ?? 1) < (n > 3 ? 0.6 : 0.9) || sizeAt(across) >= big.size * 0.6) return { cols: across, beside: false }
  return { cols: 1, beside: true }
}

export default defineKind('stat', {
  minW: 180,
  draw(data, box, ctx) {
    const items = data.items || []
    const gap = 24 * ctx.scale
    // a lone number in a wide card is drawn larger (it is the card's whole point)
    const lone = items.length === 1 && box.w >= 380 * ctx.scale ? 1.35 : 1
    const big = typeOf(ctx, 'stat', { scale: (ctx.emphasis === 'hero' ? 1.2 : ctx.emphasis === 'minor' ? 0.8 : 1) * lone })
    const { cols, beside } = cells(items, box.w, ctx, big, gap)
    const cw = beside ? box.w * 0.54 : (box.w - gap * (cols - 1)) / cols
    const label = typeOf(ctx, 'item')
    const note = typeOf(ctx, 'caption')
    const parts = []
    let rowTop = box.y
    let rowH = 0
    let height = 0
    // One size for every number in the section, so they line up.
    // (on a line of its own a number leaves room for its mark)
    const mark = (item) => (beside && flagged(ctx, item.value) ? flagSize(ctx, cw).w + 12 : 0)
    const sized = (room) => Math.min(...items.map((item) => statSize(ctx, displayOf(ctx, item.value) || '0', cw - room(item), big)))
    // (and its mark stands under it where that is what makes the number small)
    const stacked = beside && sized(mark) < label.size * 1.5, size = sized(stacked ? () => 0 : mark)
    // the marks of a row stand alike: under their numbers, as soon as one of them has no room beside it
    const low = items.some((item) => flagged(ctx, item.value) && measure(ctx, displayOf(ctx, item.value), { ...big, size }, 4000).width + flagSize(ctx, cw).w + 12 > cw)
    items.forEach((item, i) => {
      const col = i % cols
      if (col === 0 && i > 0) {
        rowTop += rowH + (beside ? gap * 0.6 : gap)
        rowH = 0
      }
      const x = box.x + col * (cw + gap)
      let y = rowTop
      const color = readable(items.length > 1 ? accentAt(ctx.theme, ctx.sectionIndex + i) : ctx.theme.colors.anchor, ctx.cardFill, ctx.theme, 3)
      const badge = beside ? [] : iconBadge(ctx, { index: i, icon: item.icon, x, y, size: 44 * ctx.scale, color: accentAt(ctx.theme, ctx.sectionIndex + i), on: ctx.cardFill })
      if (badge.length) {
        parts.push(...badge)
        y += 44 * ctx.scale + 10 * ctx.scale
      }
      const display = displayOf(ctx, item.value)
      const valueStyle = { ...big, size }
      // (one that is too long for a line at the smallest size has two, and its mark stands under both)
      const value = textPart(ctx, { slot: 'value', index: i, role: 'stat', text: display, style: valueStyle, color, x, y, w: cw, ...(lineWidth(display, { ...valueStyle, case: 'none', tracking: ctx.support.letterSpacing ? valueStyle.tracking : 0 }) > cw - 6 ? {} : { h: Math.ceil(size * 1.12 + 14) }) })
      parts.push(value)
      const fact = factOf(ctx, item.value)
      if (approvedUnsourced(fact)) parts.push(...approvedMark(ctx, { index: i, x: x + Math.min(cw - 14, measure(ctx, display, valueStyle, cw + 14).width + 2), y, size, color }))
      const flag = flagFor(ctx, item.value, value, { x, w: cw, style: valueStyle, under: stacked || (low && !beside) })
      parts.push(...flag.parts)
      const under = y + value.h - STACK + flag.below
      // its words: under it, or beside it on the number's own line
      const wx = beside ? box.x + cw + gap : x, ww = beside ? box.w - cw - gap : cw
      y = beside ? y + Math.max(0, (value.h - label.size * 2.6 - 14) / 2) : under
      const labelPart = textPart(ctx, { slot: 'label', index: i, role: 'label', text: item.label, style: label, color: ctx.ink, x: wx, y, w: ww })
      parts.push(labelPart)
      y += labelPart.h - STACK
      if (item.note) {
        const notePart = textPart(ctx, { slot: 'note', index: i, role: 'body', text: item.note, style: note, color: ctx.inkMuted, x: wx, y, w: ww })
        parts.push(notePart)
        y += notePart.h
      }
      if (beside) y = Math.max(y, under)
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

