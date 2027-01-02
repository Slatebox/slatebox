// timeline: two to ten events, evenly spaced, their dots joined by real connectors (connect_nodes: the line follows a
// dot a person drags); dates are printed exactly as written, so spacing is even, never computed from them; across
// when there is room, else down.
import { stepDrawings } from '../kit/explainers.mjs'
import { MIN_NOTE } from './geometry.mjs'
import { defineKind } from './kind.mjs'
import { accentAt, connectSteps, displayOf, flagChip, flagFor, flagged, flagRow, flagSize, mix, pillShape, shapePart, textPart, textStyle, typeOf, LAYER, STACK } from './parts.mjs'
import { TEXT_PAD, measureText } from './text.mjs'

export const timelineAcross = (data, w, ctx) => {
  const n = (data.events || []).length
  // (a number with no source wears its chip under it: where the events stand too close for that, they go down the page)
  const room = (data.events || []).some((event) => event?.value && flagged(ctx, event.value)) ? flagSize(ctx).w + 8 : 0
  return data.orientation !== 'vertical' && data.orientation !== 'road' && n <= 6 && w / n >= Math.max(130 * ctx.scale, room)
}

/** An event's number as a tinted chip, centered on cx. */
function valueChip(ctx, { index, text, cx, y, color }) {
  const style = typeOf(ctx, 'item', { weight: 800, scale: 0.92 })
  const m = measureText(text, style, 2000)
  const w = Math.ceil(m.width) + 2 * TEXT_PAD + 20 * ctx.scale
  const h = Math.max(MIN_NOTE, Math.ceil(style.size * 1.3 + 10))
  return shapePart({
    slot: 'value', index, role: 'stat', layer: LAYER.chip, x: cx - w / 2, y, w, h, text, shape: pillShape(w, h),
    style: { backgroundColor: mix(color, ctx.cardFill, 0.82), ...textStyle({ ...style, case: 'none', tracking: 0 }, ctx.accentText(color), { align: 'center', valign: 'center' }) },
  })
}

/** The line between two events: the theme's track, as thick as the rail was, no arrowheads. */
const railLine = (ctx) => ({ lineColor: ctx.track, lineWidth: Math.max(3, Math.round(6 * ctx.scale)), showChildArrow: false })

export default defineKind('timeline', {
  minW: 220,
  draw(data, box, ctx) {
    const events = data.events || []
    const when = typeOf(ctx, 'kicker', { scale: 1.05 })
    const label = typeOf(ctx, 'item', { weight: 700 })
    const note = typeOf(ctx, 'caption')
    const value = typeOf(ctx, 'item', { weight: 800 })
    const rail = MIN_NOTE
    const scene = ctx.content?.sections?.find(s => s.kind === 'hero')?.data?.sceneId
    const drawings = ctx.support.artwork && stepDrawings(scene, ctx.section)
    const dot = Math.max(MIN_NOTE + 6, Math.round((drawings ? 55 : 30) * ctx.scale))
    const parts = []
    if (timelineAcross(data, box.w, ctx)) {
      const n = events.length
      const step = box.w / n
      // (a year with no source says so in its own line, which may be two in a narrow step: the line of dots begins under the tallest)
      const whenH = Math.max(Math.ceil(when.size * 1.3 + 14), ...events.map((event) => textPart(ctx, { slot: 'when', index: 0, role: 'kicker', text: event.when, style: when, color: ctx.ink, x: 0, y: 0, w: step - 8 }).h))
      const railY = box.y + whenH + 6 + (dot - rail) / 2
      const dots = []
      let height = 0
      events.forEach((event, i) => {
        const cx = box.x + step * (i + 0.5)
        const color = accentAt(ctx.theme, ctx.sectionIndex + i)
        parts.push(textPart(ctx, { slot: 'when', index: i, role: 'kicker', text: event.when, style: when, color: ctx.accentText(color), x: cx - step / 2 + 4, y: box.y, w: step - 8, align: 'center' }))
        const d = drawings ? shapePart({ slot: 'dot', index: i, role: 'art', layer: LAYER.mark,
          x: cx - dot * 0.85, y: railY + rail / 2 - dot / 2, w: dot * 1.7, h: dot, shape: 'rectangle',
          style: { artwork: { svg: drawings[i], fit: 'meet', align: 'xMidYMid' } },
        }) : shapePart({ slot: 'dot', index: i, role: 'chart-mark', layer: LAYER.mark, x: cx - dot / 2, y: railY + rail / 2 - dot / 2, w: dot, h: dot, shape: 'circle', style: { backgroundColor: color, borderColor: ctx.cardFill, borderWidth: Math.max(3, Math.round(4 * ctx.scale)) }, geom: { centre: cx, step, index: i } })
        parts.push(d)
        dots.push(d)
        let y = railY + rail / 2 + dot / 2 + 10 * ctx.scale
        const l = textPart(ctx, { slot: 'label', index: i, role: 'label', text: event.label, style: label, color: ctx.ink, x: cx - step / 2 + 6, y, w: step - 12, align: 'center' })
        parts.push(l)
        y += l.h - STACK
        if (event.value) {
          // the event's number as a chip under its label ("Decision", then a "10 days" chip), never a second heading
          const v = valueChip(ctx, { index: i, text: displayOf(ctx, event.value), cx, y: y + 2, color })
          parts.push(v)
          y += v.note.height + 8 * ctx.scale
          if (flagged(ctx, event.value)) {
            parts.push(...flagChip(ctx, { index: i, x: cx - flagSize(ctx).w / 2, y: y - 2, sectionFill: ctx.cardFill }))
            y += flagRow(ctx)
          }
        }
        if (event.note) {
          const t = textPart(ctx, { slot: 'note', index: i, role: 'body', text: event.note, style: note, color: ctx.inkMuted, x: cx - step / 2 + 6, y, w: step - 12, align: 'center' })
          parts.push(t)
          y += t.h
        }
        height = Math.max(height, y - box.y)
      })
      connectSteps(dots, railLine(ctx))
      return { parts, height }
    }
    // Down: the rail on the left, each event's words beside its dot, every row the same height.
    const tx = box.x + dot + 20 * ctx.scale
    const w = box.w - (tx - box.x)
    const rowOf = (event) => {
      const whenH = textPart(ctx, { slot: 'when', index: 0, role: 'kicker', text: event.when, style: when, color: ctx.ink, x: 0, y: 0, w }).h
      const drawn = event.value ? textPart(ctx, { slot: 'value', index: 0, role: 'stat', text: displayOf(ctx, event.value), style: value, color: ctx.ink, x: 0, y: 0, w }) : null
      const v = drawn ? drawn.h - STACK + flagFor(ctx, event.value, drawn, { x: 0, w, style: value }).below : 0
      const l = textPart(ctx, { slot: 'label', index: 0, role: 'label', text: event.label, style: label, color: ctx.ink, x: 0, y: 0, w }).h - STACK
      const t = event.note ? textPart(ctx, { slot: 'note', index: 0, role: 'body', text: event.note, style: note, color: ctx.inkMuted, x: 0, y: 0, w }).h : 0
      return whenH - STACK + v + l + t
    }
    const rowH = Math.max(dot, ...events.map(rowOf)) + 12 * ctx.scale
    const total = rowH * events.length
    const dots = []
    events.forEach((event, i) => {
      const top = box.y + i * rowH
      const color = accentAt(ctx.theme, ctx.sectionIndex + i)
      const d = shapePart({ slot: 'dot', index: i, role: 'chart-mark', layer: LAYER.mark, x: box.x, y: top, w: dot, h: dot, shape: 'circle', style: { backgroundColor: color, borderColor: ctx.cardFill, borderWidth: Math.max(3, Math.round(4 * ctx.scale)) }, geom: { centre: top + dot / 2, step: rowH, index: i } })
      parts.push(d)
      dots.push(d)
      let y = top - 4
      const k = textPart(ctx, { slot: 'when', index: i, role: 'kicker', text: event.when, style: when, color: ctx.accentText(color), x: tx, y, w })
      parts.push(k)
      y += k.h - STACK
      if (event.value) {
        const v = textPart(ctx, { slot: 'value', index: i, role: 'stat', text: displayOf(ctx, event.value), style: value, color: ctx.ink, x: tx, y, w })
        parts.push(v)
        const flag = flagFor(ctx, event.value, v, { x: tx, w, style: value })
        parts.push(...flag.parts)
        y += v.h - STACK + flag.below
      }
      const l = textPart(ctx, { slot: 'label', index: i, role: 'label', text: event.label, style: label, color: ctx.ink, x: tx, y, w })
      parts.push(l)
      y += l.h - STACK
      if (event.note) parts.push(textPart(ctx, { slot: 'note', index: i, role: 'body', text: event.note, style: note, color: ctx.inkMuted, x: tx, y, w }))
    })
    connectSteps(dots, railLine(ctx))
    return { parts, height: total - 12 * ctx.scale }
  },
  bindings(data) {
    const out = {}
    ;(data.events || []).forEach((event, i) => {
      out[`when-${i}`] = { path: ['events', i, 'when'] }
      out[`label-${i}`] = { path: ['events', i, 'label'] }
      out[`note-${i}`] = { path: ['events', i, 'note'] }
      if (event.value) out[`value-${i}`] = { fact: event.value.fact }
    })
    return out
  },
  present(section, parts) {
    const order = []
    ;(section.data.events || []).forEach((_e, i) => {
      for (const slot of ['dot', 'when', 'value', 'label', 'note']) order.push(...parts.filter((p) => p.index === i && p.slot === slot))
    })
    return [{ layout: 'trace', parts, build: order }]
  },
})
