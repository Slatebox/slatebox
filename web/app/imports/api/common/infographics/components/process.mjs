// process: two to eight steps in order, numbered badges joined by real connectors (connect_nodes: the line moves with
// the notes when a person drags a step); a row when there is room, else a column. Steps that are a set in no order
// (ordered: false: a page's guardrails, the four DORA keys) get no arrows, so none reads as coming first (12-08
// review: "Keep people in charge" drew arrows that implied an order; edges B25).
import { stepDrawings } from '../kit/explainers.mjs'
import { vectorDrawing } from './chrome.mjs'
import { MIN_NOTE } from './geometry.mjs'
import { defineKind } from './kind.mjs'
import { connectSteps, iconBadge, mix, shapePart, textPart, textStyle, typeOf, LAYER, STACK } from './parts.mjs'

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
  check(data) {
    if (!Array.isArray(data.steps)) return []
    return data.steps.flatMap((step, i) => step?.svg != null && !vectorDrawing(step)
      ? [{ path: `steps[${i}].svg`, message: 'Use only a safe, compact SVG drawing with a viewBox or omit svg.' }] : [])
  },
  draw(data, box, ctx) {
    const steps = data.steps || []
    const sceneId = ctx.content?.sections?.find(s => s.kind === 'hero')?.data?.sceneId
    const drawings = ctx.support.artwork && (steps.some(step => step.svg)
      ? steps.map(step => step.svg && vectorDrawing(step)?.svg)
      : ctx.section && stepDrawings(sceneId, ctx.section))
    const numbered = data.numbered !== false
    const ordered = data.ordered !== false
    const label = typeOf(ctx, 'item', { weight: 700, scale: 1.05 })
    const note = typeOf(ctx, 'body', { scale: 0.95 })
    const D = Math.max(MIN_NOTE, Math.round(46 * ctx.scale))
    const stepArt = (i, x, y, w, h) => shapePart({
      slot: 'icon', index: i, role: 'art', layer: LAYER.icon, x, y, w, h, shape: 'rectangle',
      style: { artwork: { svg: drawings[i], fit: 'meet', align: 'xMidYMid' } },
    })
    const arrowColor = mix(ctx.anchorOnCard, ctx.cardFill, 0.55)
    const parts = []
    // each step's first mark (its badge, or its icon's disc): the connectors join them in order
    const marks = []
    const line = { lineColor: arrowColor, lineWidth: Math.max(2, Math.round(3 * ctx.scale)), showChildArrow: true }
    if (processAsRow(data, box.w, ctx)) {
      const n = steps.length
      const cw = box.w / n
      const markHeight = drawings ? Math.round(D * (steps.length === 5 ? 1.25 : 1.55)) : D
      let height = 0
      steps.forEach((step, i) => {
        const x = box.x + i * cw
        const mark = drawings?.[i]
          ? { parts: [stepArt(i, x, box.y, Math.min(cw * 0.76, markHeight * 1.72), markHeight)] }
          : stepMark(ctx, i, step, x, box.y, D, numbered)
        parts.push(...mark.parts)
        marks.push(mark.parts[0])
        if (mark.iconAt) parts.push(...iconBadge(ctx, { index: i, icon: step.icon, x: x + D + 8, y: box.y, size: D, color: ctx.accent, on: ctx.cardFill }))
        let y = box.y + markHeight + 12 * ctx.scale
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
      if (ordered) connectSteps(marks, line)
      return { parts, height }
    }
    // Down the page: a spine joins the numbered badges; on a wide card each step's words sit on one row (its name,
    // then its note beside it), so the card is filled across, not a narrow list down its left edge.
    let y = box.y
    const wideRows = box.w >= 560 * ctx.scale
    // (apart: the height a page with little on it has left for the steps to stand apart in)
    // (on a page with room, what stands beside its step's name is nearly as large)
    const beside = ctx.roomy ? typeOf(ctx, 'body', { scale: 1.12 }) : note
    const gap = (wideRows ? 12 : 14) * ctx.scale + (ctx.apart || 0) / Math.max(1, steps.length - 1)
    const tops = []
    // When any numbered step wears an icon beside its number, every step's words start after that icon column, so a
    // step with no icon (or one the kit lacks) keeps its words in line with the rest (TEST v2.12.x: a bill's step 6
    // drew no icon and its words jumped left of the others).
    const iconColumn = drawings || numbered && steps.some((step) => iconBadge(ctx, { icon: step.icon, x: 0, y: 0, size: D, color: ctx.accent, on: ctx.cardFill }).length > 0)
    steps.forEach((step, i) => {
      const top = y
      tops.push(top)
      const mark = stepMark(ctx, i, step, box.x, top, D, numbered)
      parts.push(...mark.parts)
      marks.push(mark.parts[0])
      const icon = drawings?.[i] ? [stepArt(i, box.x + D + 10 * ctx.scale, top, D * 1.7, D)] : mark.iconAt ? iconBadge(ctx, { index: i, icon: step.icon, x: box.x + D + 14 * ctx.scale, y: top, size: D, color: ctx.accent, on: ctx.cardFill }) : []
      parts.push(...icon)
      const tx = box.x + D + 18 * ctx.scale + (drawings ? D * 1.7 + 10 * ctx.scale : iconColumn ? D + 14 * ctx.scale : 0)
      const w = box.w - (tx - box.x)
      let bottom
      if (wideRows && step.note) {
        const lw = Math.min(260 * ctx.scale, w * 0.36)
        const l = textPart(ctx, { slot: 'label', index: i, role: 'label', text: step.label, style: label, color: ctx.ink, x: tx, y: top + Math.max(0, (D - label.size * 1.3 - 14) / 2), w: lw })
        const t = textPart(ctx, { slot: 'note', index: i, role: 'body', text: step.note, style: beside, color: ctx.inkMuted, x: tx + lw + 18 * ctx.scale, y: top + Math.max(0, (D - beside.size * 1.3 - 14) / 2) + 1, w: w - lw - 18 * ctx.scale })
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
    // down the page: the connectors join the badges in order
    if (ordered) connectSteps(marks, line)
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
    // Trace: the steps reveal in order (their connectors with them).
    const order = []
    ;(section.data.steps || []).forEach((_s, i) => {
      for (const slot of ['badge', 'iconbg', 'icon', 'label', 'note']) order.push(...parts.filter((p) => p.index === i && p.slot === slot))
    })
    return [{ layout: 'trace', parts, build: order }]
  },
})
