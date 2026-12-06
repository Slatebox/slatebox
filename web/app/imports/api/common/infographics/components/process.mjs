// process: two to eight steps in order, numbered badges joined by arrows; a row when there is room,
// else a column.
import { MIN_NOTE, chevronDownPath, chevronPath } from './geometry.mjs'
import { defineKind } from './kind.mjs'
import { iconBadge, mix, shapePart, textPart, textStyle, typeOf, LAYER, STACK } from './parts.mjs'

export const processAsRow = (data, w, ctx) => {
  const n = (data.steps || []).length
  return n <= 5 && w / n >= 150 * ctx.scale && ctx.orientation !== 'column'
}

// An unnumbered step wears its icon where the number would be; a step with neither is numbered (TEST v2.10.11: a
// toolchain's steps were drawn as empty circles beside their icons).
function stepMark(ctx, i, step, x, y, D, numbered) {
  const icon = numbered ? [] : iconBadge(ctx, { index: i, icon: step.icon, x, y, size: D, color: ctx.accent, on: ctx.cardFill })
  return icon.length ? { parts: icon, iconAt: false } : { parts: [badge(ctx, i, x, y, D, true)], iconAt: numbered }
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
        const mark = stepMark(ctx, i, step, x, box.y, D, numbered)
        parts.push(...mark.parts)
        if (mark.iconAt) parts.push(...iconBadge(ctx, { index: i, icon: step.icon, x: x + D + 8, y: box.y, size: D, color: ctx.accent, on: ctx.cardFill }))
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
    // Down the page: a spine joins the numbered badges; on a wide card each step's words sit on one row (its name,
    // then its note beside it), so the card is filled across, not a narrow list down its left edge.
    let y = box.y
    const wideRows = box.w >= 560 * ctx.scale
    const gap = (wideRows ? 12 : 14) * ctx.scale
    const tops = []
    // When any numbered step wears an icon beside its number, every step's words start after that icon column, so a
    // step with no icon (or one the kit lacks) keeps its words in line with the rest (TEST v2.12.x: a bill's step 6
    // drew no icon and its words jumped left of the others).
    const iconColumn = numbered && steps.some((step) => iconBadge(ctx, { icon: step.icon, x: 0, y: 0, size: D, color: ctx.accent, on: ctx.cardFill }).length > 0)
    steps.forEach((step, i) => {
      const top = y
      tops.push(top)
      const mark = stepMark(ctx, i, step, box.x, top, D, numbered)
      parts.push(...mark.parts)
      const icon = mark.iconAt ? iconBadge(ctx, { index: i, icon: step.icon, x: box.x + D + 14 * ctx.scale, y: top, size: D, color: ctx.accent, on: ctx.cardFill }) : []
      parts.push(...icon)
      const tx = box.x + D + 18 * ctx.scale + (iconColumn ? D + 14 * ctx.scale : 0)
      const w = box.w - (tx - box.x)
      let bottom
      if (wideRows && step.note) {
        const lw = Math.min(260 * ctx.scale, w * 0.36)
        const l = textPart(ctx, { slot: 'label', index: i, role: 'label', text: step.label, style: label, color: ctx.ink, x: tx, y: top + Math.max(0, (D - label.size * 1.3 - 14) / 2), w: lw })
        const t = textPart(ctx, { slot: 'note', index: i, role: 'body', text: step.note, style: note, color: ctx.inkMuted, x: tx + lw + 18 * ctx.scale, y: top + Math.max(0, (D - note.size * 1.3 - 14) / 2) + 1, w: w - lw - 18 * ctx.scale })
        parts.push(l, t)
        bottom = Math.max(top + D, l.note.y + l.h - 6, t.note.y + t.h - 6)
      } else {
        const l = textPart(ctx, { slot: 'label', index: i, role: 'label', text: step.label, style: label, color: ctx.ink, x: tx, y: top + Math.max(0, (D - label.size * 1.3 - 14) / 2) - (step.note ? 6 : 0), w })
        parts.push(l)
        bottom = l.note.y + l.h
        if (step.note) {
          const t = textPart(ctx, { slot: 'note', index: i, role: 'body', text: step.note, style: note, color: ctx.inkMuted, x: tx, y: bottom - 8, w })
          parts.push(t)
          bottom = t.note.y + t.h
        }
        bottom = Math.max(bottom, top + D)
      }
      y = i < steps.length - 1 ? bottom + gap : bottom
    })
    if (steps.length > 1) {
      // the spine, behind the badges: from the first badge's middle to the last's
      const spineW = MIN_NOTE
      const y0 = tops[0] + D / 2
      const h = Math.max(MIN_NOTE, tops[tops.length - 1] + D / 2 - y0)
      parts.push(shapePart({ slot: 'arrow', index: 0, role: 'divider', layer: LAYER.track, x: box.x + (D - spineW) / 2, y: y0, w: spineW, h, shape: 'roundedrectangle', style: { backgroundColor: arrowColor } }))
    }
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
