// process: two to eight steps in order, numbered badges joined by arrows; a row when there is room,
// else a column.
import { MIN_NOTE, chevronDownPath, chevronPath } from './geometry.mjs'
import { defineKind } from './kind.mjs'
import { iconBadge, mix, shapePart, textPart, textStyle, typeOf, LAYER, STACK } from './parts.mjs'

export const processAsRow = (data, w, ctx) => {
  const n = (data.steps || []).length
  return n <= 5 && w / n >= 150 * ctx.scale && ctx.orientation !== 'column'
}

function badge(ctx, i, x, y, D, numbered) {
  const fill = ctx.anchorOnCard
  const on = ctx.onAnchorCard
  const num = typeOf(ctx, 'h2', { size: Math.round(D * 0.44) })
  return shapePart({
    slot: 'badge', index: i, role: 'badge', layer: LAYER.badge, x, y, w: D, h: D, shape: 'circle',
    text: numbered ? String(i + 1) : '',
    style: { backgroundColor: fill, ...textStyle({ ...num, case: 'none', tracking: 0 }, on, { align: 'center', valign: 'center' }) },
  })
}

export default defineKind('process', {
  minW: 200,
  draw(data, box, ctx) {
    const steps = data.steps || []
    const numbered = data.numbered !== false
    const label = typeOf(ctx, 'item', { weight: 700, scale: 1.05 })
    const note = typeOf(ctx, 'body', { scale: 0.95 })
    const D = Math.max(MIN_NOTE, Math.round(46 * ctx.scale))
    const arrowColor = mix(ctx.anchorOnCard, ctx.cardFill, 0.55)
    const parts = []
    if (processAsRow(data, box.w, ctx)) {
      const n = steps.length
      const cw = box.w / n
      let height = 0
      steps.forEach((step, i) => {
        const x = box.x + i * cw
        parts.push(badge(ctx, i, x, box.y, D, numbered))
        parts.push(...iconBadge(ctx, { index: i, icon: step.icon, x: x + D + 8, y: box.y, size: D, color: ctx.accent, on: ctx.cardFill }))
        if (i < n - 1) {
          const aw = MIN_NOTE
          const ah = Math.round(MIN_NOTE * 1.3)
          parts.push(shapePart({ slot: 'arrow', index: i, role: 'divider', x: x + cw - aw - 6 * ctx.scale, y: box.y + (D - ah) / 2, w: aw, h: ah, shape: { name: 'ig-arrow', d: chevronPath(aw, ah) }, style: { backgroundColor: arrowColor } }))
        }
        let y = box.y + D + 12 * ctx.scale
        const w = cw - 18 * ctx.scale
        const l = textPart(ctx, { slot: 'label', index: i, role: 'label', text: step.label, style: label, color: ctx.ink, x, y, w })
        parts.push(l)
        y += l.h - STACK
        if (step.note) {
          const t = textPart(ctx, { slot: 'note', index: i, role: 'body', text: step.note, style: note, color: ctx.inkMuted, x, y, w })
          parts.push(t)
          y += t.h
        }
        height = Math.max(height, y - box.y)
      })
      return { parts, height }
    }
    let y = box.y
    const gap = 14 * ctx.scale
    steps.forEach((step, i) => {
      const top = y
      parts.push(badge(ctx, i, box.x, top, D, numbered))
      const tx = box.x + D + 18 * ctx.scale
      const w = box.w - (tx - box.x)
      const l = textPart(ctx, { slot: 'label', index: i, role: 'label', text: step.label, style: label, color: ctx.ink, x: tx, y: top + Math.max(0, (D - label.size * 1.3 - 14) / 2) - (step.note ? 6 : 0), w })
      parts.push(l)
      let bottom = l.note.y + l.h
      if (step.note) {
        const t = textPart(ctx, { slot: 'note', index: i, role: 'body', text: step.note, style: note, color: ctx.inkMuted, x: tx, y: bottom - 8, w })
        parts.push(t)
        bottom = t.note.y + t.h
      }
      bottom = Math.max(bottom, top + D)
      if (i < steps.length - 1) {
        const aw = Math.round(MIN_NOTE * 1.2)
        const ah = MIN_NOTE
        parts.push(shapePart({ slot: 'arrow', index: i, role: 'divider', x: box.x + (D - aw) / 2, y: bottom + gap / 2 - 4, w: aw, h: ah, shape: { name: 'ig-arrow-down', d: chevronDownPath(aw, ah) }, style: { backgroundColor: arrowColor } }))
        y = bottom + gap + ah
      } else y = bottom
    })
    return { parts, height: y - box.y }
  },
  bindings(data) {
    const out = {}
    ;(data.steps || []).forEach((_step, i) => {
      out[`label-${i}`] = { path: ['steps', i, 'label'] }
      out[`note-${i}`] = { path: ['steps', i, 'note'] }
    })
    return out
  },
  present(section, parts) {
    // Trace: the steps reveal in order, each with its arrow.
    const order = []
    ;(section.data.steps || []).forEach((_s, i) => {
      for (const slot of ['badge', 'iconbg', 'icon', 'label', 'note', 'arrow']) order.push(...parts.filter((p) => p.index === i && p.slot === slot))
    })
    return [{ layout: 'trace', parts, build: order }]
  },
})
