// ring: one to three donut rings, each sweeping exactly share x 360 degrees from twelve o'clock.
import { MIN_NOTE, annulusPath, arcBand } from './geometry.mjs'
import { defineKind } from './kind.mjs'
import { TEXT_PAD } from './text.mjs'
import { accentAt, approvedMark, approvedUnsourced, displayOf, factOf, flagFor, iconBadge, measure, shapePart, textPart, typeOf, valueOf, LAYER, STACK } from './parts.mjs'
import { statSize } from './stat.mjs'

// "75%", "~75 %", "about 37,5 percent", "75 Prozent", "75% of adults": its first number is a percentage
const PERCENT = /^\D*(\d+(?:[.,]\d+)?)\s*(?:%|per\s?cent(?!age)|prozent(?!punkt)|por ciento|por cento|pour cent)/i

/**
 * The share (0..1) a ring item shows, or null. A percentage is its own share, whatever total is named beside it (an
 * agent names the number itself as its total: 75% of 75% is no full ring); any other value is out of `of`.
 */
export function ringShare(item, ctx) {
  const fact = factOf(ctx, item.value)
  const v = valueOf(ctx, item.value)
  if (v == null) return null
  const shown = PERCENT.exec(String(fact?.display ?? ''))?.[1]
  // (75% may be kept as 0.75: model.mjs takes both)
  if (shown && v <= 1 && Math.abs(Number(shown.replace(',', '.')) / 100 - v) < 0.006) return v
  if (shown || fact?.unit === '%' || /%\s*$/.test(fact?.display || '')) return v / 100
  if (item.of) {
    const of = valueOf(ctx, item.of)
    return of > 0 ? v / of : null
  }
  return v >= 0 && v <= 1 ? v : null
}

function ring(ctx, item, i, cx, top, D) {
  const R = D / 2
  const thick = Math.max(MIN_NOTE, Math.round(D * 0.13))
  const r = R - thick
  const color = accentAt(ctx.theme, ctx.sectionIndex + i)
  const x0 = cx - R
  const parts = [shapePart({
    slot: 'track', index: i, role: 'chart-mark', layer: LAYER.track, x: x0, y: top, w: D, h: D,
    shape: { name: 'ig-ring', d: annulusPath(R, r), fillRule: 'evenodd' }, style: { backgroundColor: ctx.track },
  })]
  const share = ringShare(item, ctx)
  const sweep = share == null ? 0 : Math.max(0, Math.min(1, share)) * 360
  const band = arcBand(R, r, sweep)
  if (band) {
    parts.push(shapePart({
      slot: 'arc', index: i, role: 'chart-mark', x: x0 + band.box.x, y: top + band.box.y, w: band.box.w, h: band.box.h,
      shape: { name: 'ig-arc', d: band.d, fillRule: band.full ? 'evenodd' : 'nonzero' },
      style: { backgroundColor: color },
      geom: { share, sweep: band.sweep, start: 0, capped: band.capped, R, r, centre: { x: cx, y: top + R }, box: { x: x0 + band.box.x, y: top + band.box.y, w: band.box.w, h: band.box.h } },
    }))
  }
  return { parts, R, r, color }
}

export default defineKind('ring', {
  minW: 180,
  check(data, ctx) {
    const errors = []
    ;(data.items || []).forEach((item, i) => {
      const share = ringShare(item, ctx)
      if (share == null) errors.push({ path: `items[${i}].value`, message: 'A ring needs a share: a % fact, or a value with `of`.' })
      else if (share < 0 || share > 1) errors.push({ path: `items[${i}].value`, message: 'A ring shows a share from 0 to 100%.' })
    })
    return errors
  },
  draw(data, box, ctx) {
    const items = data.items || []
    const parts = []
    const label = typeOf(ctx, 'item')
    const note = typeOf(ctx, 'caption')
    const big = typeOf(ctx, 'stat', { scale: ctx.emphasis === 'hero' ? 1.15 : 1 })
    if (items.length === 1 && box.w >= 420 * ctx.scale) {
      // One ring with its number beside it: the ring first, the number, label and note right after it (one group,
      // not two ends of the card).
      const item = items[0]
      const D = Math.max(96, Math.min(150 * ctx.scale, box.w * 0.36))
      const gapX = Math.round(28 * ctx.scale)
      const tx = box.x + D + gapX
      const left = Math.min(box.w - D - gapX, Math.max(260 * ctx.scale, box.w * 0.5))
      const display = displayOf(ctx, item.value)
      const size = statSize(ctx, display, left, big)
      let y = box.y + Math.max(0, (D - (size * 1.12 + 14) - 60 * ctx.scale) / 2)
      const top = box.y
      const g = ring(ctx, item, 0, box.x + D / 2, top, D)
      parts.push(...g.parts)
      const icon = iconBadge(ctx, { index: 0, icon: item.icon, x: box.x + D / 2 - g.r * 0.55, y: top + D / 2 - g.r * 0.55, size: g.r * 1.1, color: g.color, on: ctx.cardFill })
      parts.push(...icon)
      const v = textPart(ctx, { slot: 'value', index: 0, role: 'stat', text: display, style: { ...big, size }, color: ctx.anchorOnCard, x: tx, y, w: left, h: Math.ceil(size * 1.12 + 14) })
      parts.push(v)
      if (approvedUnsourced(factOf(ctx, item.value))) parts.push(...approvedMark(ctx, { index: 0, x: tx + Math.min(left - 14, measure(ctx, display, { ...big, size }, left + 14).width + 2), y, size, color: ctx.anchorOnCard }))
      const flag = flagFor(ctx, item.value, v, { x: tx, w: left, style: { ...big, size } })
      parts.push(...flag.parts)
      y += v.h - STACK + flag.below
      const l = textPart(ctx, { slot: 'label', index: 0, role: 'label', text: item.label, style: label, color: ctx.ink, x: tx, y, w: left })
      parts.push(l)
      y += l.h - STACK
      if (item.note) {
        const n = textPart(ctx, { slot: 'note', index: 0, role: 'body', text: item.note, style: note, color: ctx.inkMuted, x: tx, y, w: left })
        parts.push(n)
        y += n.h
      }
      return { parts, height: Math.max(D, y - box.y) }
    }
    // Rings side by side, the number inside each, the label under it.
    const n = Math.max(1, items.length)
    const gap = 24 * ctx.scale
    const cw = (box.w - gap * (n - 1)) / n
    const D = Math.min(cw, 200 * ctx.scale * (ctx.emphasis === 'hero' ? 1.2 : 1))
    let height = 0
    items.forEach((item, i) => {
      const cx = box.x + i * (cw + gap) + cw / 2
      const g = ring(ctx, item, i, cx, box.y, D)
      parts.push(...g.parts)
      const display = displayOf(ctx, item.value)
      const inner = g.r * 2 * 0.78
      const size = statSize(ctx, display, inner, { ...big, size: Math.min(big.size, g.r * 0.9) })
      const vh = Math.ceil(size * 1.12 + 14)
      parts.push(textPart(ctx, { slot: 'value', index: i, role: 'stat', text: display, style: { ...big, size }, color: ctx.anchorOnCard, x: cx - inner / 2, y: box.y + D / 2 - vh / 2, w: inner, align: 'center', valign: 'center', h: vh }))
      // (the number is inside its ring: its chip stands under the ring, over the words)
      const flag = flagFor(ctx, item.value, { index: i, note: { text: display, y: box.y, height: D + TEXT_PAD } }, { x: cx - cw / 2, w: cw, style: big, align: 'center', under: true })
      parts.push(...flag.parts)
      let y = box.y + D + 10 * ctx.scale + flag.below
      const l = textPart(ctx, { slot: 'label', index: i, role: 'label', text: item.label, style: label, color: ctx.ink, x: cx - cw / 2, y, w: cw, align: 'center' })
      parts.push(l)
      y += l.h - STACK
      if (item.note) {
        const t = textPart(ctx, { slot: 'note', index: i, role: 'body', text: item.note, style: note, color: ctx.inkMuted, x: cx - cw / 2, y, w: cw, align: 'center' })
        parts.push(t)
        y += t.h
      }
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
    return [{ layout: 'group', parts, build: parts.filter((p) => p.slot === 'arc').sort((a, b) => a.index - b.index) }]
  },
})
