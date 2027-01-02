// Chrome kinds (owner AppA, A1): the title band, the hero, callout chips, the legend and the
// footer with its source line. The compiler places them around the data sections.
import { sanitizeArtwork } from 'slateboxjs/operations'
import { EXPLAINERS } from '../kit/explainers.mjs'
import { MIN_NOTE, outlineFits } from './geometry.mjs'
import { defineKind } from './kind.mjs'
import { accentAt, cardPart, displayOf, flagChip, flagged, flagRow, flagSize, saysUnsourced, inkOn, mix, pillShape, roundedShape, shapePart, textPart, textStyle, typeOf, measure, LAYER, STACK } from './parts.mjs'
import { panorama } from './panorama.mjs'
import { TEXT_PAD } from './text.mjs'
import { CREDIT_TEXT } from '../contract.mjs'

// ─── title ───────────────────────────────────────────────────────────

/** The share of the title column a subtitle leaves clear before a hero beside it on the right. */
export const HERO_CLEAR = 0.14

export const title = defineKind('title', {
  minW: 300,
  draw(data, box, ctx) {
    const parts = []
    let y = box.y
    const center = ctx.titleAlign === 'center'
    const kicker = typeOf(ctx, 'kicker', { scale: 1.1 })
    if (data.kicker) {
      const m = measure(ctx, data.kicker, kicker, 2000)
      const h = Math.max(MIN_NOTE + 8, Math.ceil(kicker.size * 1.3 + 16))
      const w = Math.ceil(m.width) + 2 * TEXT_PAD + 24 * ctx.scale
      const fill = ctx.theme.colors.anchor === ctx.theme.colors.paper ? ctx.theme.colors.ink : ctx.theme.colors.anchor
      parts.push(shapePart({
        slot: 'kicker', index: 0, role: 'kicker', layer: LAYER.text, x: center ? box.x + (box.w - w) / 2 : box.x, y, w, h, text: data.kicker,
        shape: pillShape(w, h),
        style: { backgroundColor: fill, ...textStyle(kicker, inkOn(fill, ctx.theme) === ctx.theme.colors.ink ? ctx.theme.colors.ink : ctx.theme.colors.onAnchor, { align: 'center', valign: 'center' }) },
      }))
      y += h + 14 * ctx.scale
    }
    const display = typeOf(ctx, 'display', { scale: (ctx.emphasis === 'minor' ? 0.8 : 1) * (ctx.titleScale || 1) })
    // (a title too long for two lines beside its subtitle has the whole width, and the subtitle stands under it)
    const side = data.subtitle && box.w >= 820 * ctx.scale && !center && measure(ctx, data.title, { ...display, size: display.size * 0.8 }, box.w * 0.58).lines <= 2
    // (before a picture on its right it keeps the gutter its subtitle keeps)
    let tw = side ? box.w * 0.62 : ctx.heroRight ? box.w - Math.round(box.w * HERO_CLEAR) : box.w
    // The title never wraps a word apart: smaller type until its longest word fits.
    let size = display.size
    while (size > 28 && measure(ctx, data.title, { ...display, size }, tw + 2 * TEXT_PAD).longestWord > tw - 4) size *= 0.95
    // A long title is set smaller rather than in three or four lines: the page is for its numbers.
    const least = Math.max(28, size * 0.58)
    while (size > least && measure(ctx, data.title, { ...display, size }, tw * 0.95 + 2 * TEXT_PAD).lines > 2) size *= 0.96
    const titleStyle = { ...display, size: Math.round(size * 10) / 10 }
    // Balanced lines: a title that wraps is set in a column just wide enough for even lines, so no word sits alone.
    const lines = measure(ctx, data.title, titleStyle, tw + 2 * TEXT_PAD).lines
    if (lines > 1) {
      const one = measure(ctx, data.title, titleStyle, 100000).width
      for (let k = 0; k < 40; k += 1) {
        const narrower = Math.max(one / lines + 24, tw * 0.97)
        if (narrower >= tw || measure(ctx, data.title, titleStyle, narrower * 0.95 + 2 * TEXT_PAD).lines > lines) break
        tw = narrower
      }
    }
    const tx = center ? box.x + (box.w - tw) / 2 : box.x
    const t = textPart(ctx, { slot: 'title', index: 0, role: 'title', text: data.title, style: titleStyle, color: ctx.theme.colors.ink, x: tx, y, w: tw, ...(center ? { align: 'center' } : {}) })
    parts.push(t)
    let bottom = y + t.h
    if (data.subtitle) {
      const sub = typeOf(ctx, 'h2', { scale: 0.78, weight: 500 })
      if (center) {
        const s = textPart(ctx, { slot: 'subtitle', index: 0, role: 'subtitle', text: data.subtitle, style: sub, color: ctx.theme.colors.inkMuted, x: box.x + box.w * 0.1, y: bottom - 4, w: box.w * 0.8, align: 'center' })
        parts.push(s)
        bottom += s.h - STACK
      } else if (side) {
        const sw = box.w - tw - 24 * ctx.scale
        const s = textPart(ctx, { slot: 'subtitle', index: 0, role: 'subtitle', text: data.subtitle, style: sub, color: ctx.theme.colors.inkMuted, x: box.x + box.w - sw, y: 0, w: sw, align: 'right' })
        s.note.y = bottom - s.h - 6 * ctx.scale
        parts.push(s)
      } else {
        // With the hero beside the title on its right, the subtitle keeps a clear gutter before the picture: words the
        // canvas wraps before its web font lands are drawn wider than they were measured, and the rag-vs-fine-tuning
        // subtitle ran under the hero (PROD walk 2026-12-07) with 17px to spare.
        const clear = ctx.heroRight ? Math.round(box.w * HERO_CLEAR) : 0
        const s = textPart(ctx, { slot: 'subtitle', index: 0, role: 'subtitle', text: data.subtitle, style: sub, color: ctx.theme.colors.inkMuted, x: box.x, y: bottom - 4, w: box.w - clear })
        parts.push(s)
        bottom += s.h - STACK
      }
    }
    // a number in the headline or under it that has no source: the chip stands under both
    if ([data.kicker, data.title, data.subtitle].some((text) => saysUnsourced(text, ctx.facts))) {
      const chip = flagSize(ctx, box.w)
      parts.push(...flagChip(ctx, { index: 0, x: center ? box.x + (box.w - chip.w) / 2 : box.x, y: bottom + 4, sectionFill: ctx.theme.colors.paper, maxW: box.w }))
      bottom += flagRow(ctx, box.w) + 4
    }
    return { parts, height: bottom - box.y }
  },
  bindings() {
    return { 'kicker-0': { content: 'kicker' }, 'title-0': { content: 'title' }, 'subtitle-0': { content: 'subtitle' } }
  },
  present(section, parts) {
    return [{ layout: 'cover', parts, build: [] }]
  },
})

// ─── hero ────────────────────────────────────────────────────────────

/** A hill's top as a gentle wave, sampled (exact bounds for the engine's outline). → { d, minY } */
function hillPath(w, h, { amp, base, phase, freq, radius }) {
  const pts = []
  for (let i = 0; i <= 36; i += 1) {
    const x = (w * i) / 36
    pts.push([x, base + amp * Math.sin((2 * Math.PI * freq * i) / 36 + phase)])
  }
  const minY = Math.min(...pts.map((p) => p[1]))
  const r = Math.min(radius, (h - minY) / 2, w / 2)
  const n = (v) => String(Math.round(v * 100) / 100)
  const top = pts.map(([x, y], i) => `${i ? 'L' : 'M'} ${n(x)} ${n(y - minY)}`).join(' ')
  const H = h - minY
  const d = r > 0
    ? `${top} L ${n(w)} ${n(H - r)} A ${n(r)} ${n(r)} 0 0 1 ${n(w - r)} ${n(H)} L ${n(r)} ${n(H)} A ${n(r)} ${n(r)} 0 0 1 0 ${n(H - r)} Z`
    : `${top} L ${n(w)} ${n(H)} L 0 ${n(H)} Z`
  return { d, minY, height: H }
}

/** The theme's art tokens as colors (a token may name a theme color key or be a hex color). */
export function artColors(theme) {
  const tokens = theme.artTokens || {}
  const out = {}
  for (const [name, value] of Object.entries(tokens)) {
    if (/^#[0-9a-f]{6}$/i.test(value)) out[name] = value
    else if (theme.colors[value] && typeof theme.colors[value] === 'string') out[name] = theme.colors[value]
    else if (/^accent([1-4])$/.test(value)) out[name] = theme.colors.accents[Number(value.slice(6)) - 1] || theme.colors.anchor
  }
  return out
}

// Model markup never reaches the DOM. The same engine allowlist used at
// application time also guards previews and relayout of older records.
export function vectorDrawing(data) {
  if (data.mode && data.mode !== 'vector') return null
  if (data.svg != null) {
    if (typeof data.svg !== 'string' || data.svg.length > 5000) return null
    const clean = sanitizeArtwork(data.svg)
    if (clean.ok && clean.viewBox[2] / clean.viewBox[3] >= 0.5 && clean.viewBox[2] / clean.viewBox[3] <= 6 &&
        /<(path|rect|line|circle|ellipse|polygon|polyline)\b/.test(clean.svg)) return { svg: clean.svg }
    return null
  }
  return Object.hasOwn(EXPLAINERS, data.sceneId) ? EXPLAINERS[data.sceneId] : null
}

// An explanatory drawing must keep both ends of every path in view.
// Its key is editable, in the same group as the graphic it describes.
function illustratedBand(box, h, ctx, drawing) {
  const { x, y, w } = box
  const { svg, labels = [], bg = '#fff9eb', fg = '#132f3d' } = drawing
  const key = labels.length ? Math.min(44, Math.round(h * 0.19)) : 0
  const parts = [
    shapePart({ slot: 'panel', index: 0, role: 'hero', layer: LAYER.art, x, y, w, h, shape: 'rectangle', style: { backgroundColor: bg } }),
    shapePart({ slot: 'art', index: 0, role: 'art', layer: LAYER.art, x: x + 6, y: y + 6, w: w - 12, h: h - key - 12, shape: 'rectangle',
      style: { artwork: { svg, fit: 'meet', align: 'xMidYMid' } } }),
  ]
  const cell = w / Math.max(1, labels.length)
  labels.forEach((text, index) => {
    const style = typeOf(ctx, 'item', { size: Math.min(21, Math.max(14, cell / 8)), weight: 700 })
    parts.push(textPart(ctx, { slot: 'key', index, role: 'label', text, style, color: fg, x: x + index * cell + 9,
      y: y + h - key, w: cell - 18, h: key, align: 'center', valign: 'center' }))
  })
  return { parts, height: h }
}

export const hero = defineKind('hero', {
  check(data) {
    return data.svg != null && !vectorDrawing(data) ? [{ path: 'svg', message: 'Use a compact, safe drawing with a viewBox and visible shapes, or omit svg.' }] : []
  },
  minW: 200,
  draw(data, box, ctx) {
    const mode = data.mode || 'vector'
    const h = box.h || ctx.heroHeight || 0
    if (mode === 'none' || !h) return { parts: [], height: 0 }
    const drawing = ctx.support.artwork && vectorDrawing(data)
    if (drawing && box.w >= 80 && h >= 90) return illustratedBand(box, h, ctx, drawing)
    const colors = artColors(ctx.theme)
    const sky = colors.sky || ctx.theme.colors.anchor
    const ground = colors.ground || mix(sky, '#000000', 0.2)
    // a hero from edge to edge (the stack layout) has square corners
    const r = ctx.heroBleed ? 0 : ctx.theme.card.radius * Math.min(1.2, ctx.scale)
    const sceneId = mode === 'vector' ? data.sceneId || ctx.sceneFor?.(data.concept) : null
    const scene = sceneId ? ctx.scenes?.[sceneId] : null
    const parts = []
    const panel = shapePart({
      slot: 'panel', index: 0, role: 'hero', layer: LAYER.art, x: box.x, y: box.y, w: box.w, h,
      shape: r > 0 ? roundedShape(box.w, h, scene && ctx.support.artwork ? Math.min(r, 10) : r, 'ig-hero') : 'rectangle',
      style: {
        backgroundColor: sky,
        fillGradient: { type: 'linear', angle: 90, stops: [{ offset: 0, color: mix(sky, '#000000', 0.12) }, { offset: 0.62, color: sky }, { offset: 1, color: mix(sky, colors.accent3 || ctx.theme.colors.accents[0], 0.45) }] },
        elevation: ctx.heroBleed ? 'e0' : ctx.theme.card.elevation || 'e2',
      },
    })
    parts.push(panel)
    if (mode === 'raster') return { parts, height: h }
    if (scene && ctx.support.artwork && scene.svg) {
      parts.push(shapePart({
        slot: 'art', index: 0, role: 'art', layer: LAYER.art, x: box.x, y: box.y, w: box.w, h, shape: 'rectangle',
        // whole: a panel wider than the scene shows more of its sky and ground at both sides, nothing is cut in two
        style: { backgroundColor: sky, opacity: 1, artwork: { svg: panorama(scene.svg, box.w / h), fit: 'slice', align: 'xMidYMid', tokens: colors } },
      }))
      return { parts, height: h }
    }
    // No kit scene yet (or an engine without artwork): a calm abstract landscape of real notes, a sun
    // and two hills, in the theme's art colors. Never text, never a hand-drawn icon.
    const sunD = Math.max(MIN_NOTE, Math.round(Math.min(h * 0.42, box.w * 0.22)))
    const sun = colors.accent3 || ctx.theme.colors.accents[0]
    parts.push(shapePart({
      slot: 'sun', index: 0, role: 'art', layer: LAYER.art, x: box.x + box.w * 0.62, y: box.y + h * 0.2, w: sunD, h: sunD, shape: 'circle',
      style: { backgroundColor: sun, fillGradient: { type: 'radial', center: { x: 0.4, y: 0.35 }, radius: 0.7, stops: [{ offset: 0, color: mix(sun, '#FFFFFF', 0.35) }, { offset: 1, color: sun }] }, glow: { color: sun, radius: Math.round(28 * ctx.scale), opacity: 0.55 } },
    }))
    const hills = [
      { color: mix(ground, sky, 0.35), amp: h * 0.05, base: h * 0.55, phase: 0.6, freq: 1.1 },
      { color: ground, amp: h * 0.06, base: h * 0.72, phase: 2.4, freq: 0.8 },
    ]
    hills.forEach((hill, i) => {
      const p = hillPath(box.w, h, { ...hill, radius: r })
      if (!outlineFits(box.w, p.height)) return
      parts.push(shapePart({
        slot: 'hill', index: i, role: 'art', layer: LAYER.art, x: box.x, y: box.y + p.minY, w: box.w, h: p.height,
        shape: { name: 'ig-hill', d: p.d }, style: { backgroundColor: hill.color },
      }))
    })
    return { parts, height: h }
  },
  bindings() {
    return {}
  },
  present(section, parts) {
    return [{ layout: 'hero', parts, build: [] }]
  },
})

// ─── callout ─────────────────────────────────────────────────────────

/** A callout chip: a numbered badge, the words, and a fact's number when it has one. */
export function calloutChip(data, box, ctx, n) {
  const parts = []
  const pad = 14 * ctx.scale
  const badgeD = Math.max(MIN_NOTE + 6, Math.round(30 * ctx.scale))
  const text = typeOf(ctx, 'item', { weight: 700, scale: 0.95 })
  const val = typeOf(ctx, 'caption', { weight: 600 })
  const maxW = Math.min(box.w, 340 * ctx.scale)
  const inner = maxW - pad * 2 - badgeD - 12 * ctx.scale
  const m = measure(ctx, data.text, text, inner + 2 * TEXT_PAD)
  const tw = Math.min(inner, Math.ceil(m.width) + 4)
  const value = data.value ? displayOf(ctx, data.value) : ''
  // a second line under the words: the callout's note, in the caption style
  const noteStyle = typeOf(ctx, 'caption', { weight: 500 })
  const nm = data.note ? measure(ctx, data.note, noteStyle, inner + 2 * TEXT_PAD) : null
  const nw = nm ? Math.min(inner, Math.ceil(nm.width) + 4) : 0
  const nh = nm ? Math.max(MIN_NOTE, nm.height) - 8 : 0
  const th = Math.max(MIN_NOTE, m.height)
  const vh = value ? Math.ceil(val.size * 1.3 + 14) : 0
  // a number with no source: its chip stands under it, inside the card
  const flag = value && flagged(ctx, data.value) ? flagSize(ctx, inner) : null
  const fh = flag ? flagRow(ctx, inner) : 0
  const h = Math.max(badgeD + 2 * pad - 8, th + nh + (value ? vh - 8 : 0) + fh + 2 * pad - 14)
  const w = Math.max(tw, nw, value ? measure(ctx, value, val, 2000).width : 0, flag?.w ?? 0) + pad * 2 + badgeD + 12 * ctx.scale
  const x = box.x
  const y = box.y
  const fill = ctx.theme.card.fill
  parts.push(cardPart(ctx, { slot: 'chip', x, y, w, h, fill, radius: 14, role: 'callout' }))
  parts[0].layer = LAYER.chip
  const color = accentAt(ctx.theme, n - 1)
  parts.push(shapePart({
    slot: 'number', index: 0, role: 'badge', layer: LAYER.chipText, x: x + pad, y: y + (h - badgeD) / 2, w: badgeD, h: badgeD, shape: 'circle', text: String(data.number || n),
    // one line as tall as its digit (as a number is set), so the canvas never stretches the disc to fit its words
    style: { backgroundColor: color, ...textStyle({ ...typeOf(ctx, 'item', { weight: 800, size: Math.round(badgeD * 0.5) }), case: 'none', tracking: 0, lineHeight: 1 }, inkOn(color, ctx.theme), { align: 'center', valign: 'center' }) },
  }))
  const tx = x + pad + badgeD + 12 * ctx.scale
  const ty = y + (h - th - nh - (value ? vh - 8 : 0) - fh) / 2
  const t = textPart(ctx, { slot: 'text', index: 0, role: 'callout', text: data.text, style: text, color: inkOn(fill, ctx.theme), x: tx, y: ty, w: tw })
  t.layer = LAYER.chipText
  parts.push(t)
  if (nm) {
    const n2 = textPart(ctx, { slot: 'note', index: 0, role: 'body', text: data.note, style: noteStyle, color: mix(inkOn(fill, ctx.theme), fill, 0.3), x: tx, y: ty + th - 8, w: Math.max(tw, nw) })
    n2.layer = LAYER.chipText
    parts.push(n2)
  }
  if (value) {
    const v = textPart(ctx, { slot: 'value', index: 0, role: 'stat', text: value, style: val, color: mix(inkOn(fill, ctx.theme), fill, 0.25), x: tx, y: ty + th + nh - 8, w: w - (tx - x) - pad })
    v.layer = LAYER.chipText
    parts.push(v)
    if (flag) parts.push(...flagChip(ctx, { index: 0, x: tx, y: v.note.y + v.h - 5, sectionFill: fill, maxW: inner }))
  }
  return { parts, height: h, width: w }
}

export const callout = defineKind('callout', {
  minW: 160,
  draw(data, box, ctx) {
    return calloutChip(data, box, ctx, ctx.calloutNumber || 1)
  },
  bindings(data) {
    return { 'text-0': { path: ['text'] }, ...(data.note ? { 'note-0': { path: ['note'] } } : {}), ...(data.value ? { 'value-0': { fact: data.value.fact } } : {}) }
  },
  present(section, parts) {
    return [{ layout: 'group', parts, build: parts }]
  },
})

// ─── legend ──────────────────────────────────────────────────────────

const legendColor = (ctx, key) => {
  if (key === 'anchor') return ctx.theme.colors.anchor
  const m = /^(accent|series)(\d)$/.exec(key)
  if (!m) return ctx.theme.colors.anchor
  return (m[1] === 'accent' ? ctx.theme.colors.accents : ctx.theme.colors.series)[Number(m[2]) - 1] || ctx.theme.colors.anchor
}

export const legend = defineKind('legend', {
  minW: 160,
  draw(data, box, ctx) {
    const parts = []
    const label = typeOf(ctx, 'caption', { weight: 600 })
    const dot = MIN_NOTE
    let x = box.x
    let y = box.y
    const lineH = Math.max(dot, Math.ceil(label.size * 1.3 + 14))
    ;(data.items || []).forEach((item, i) => {
      const w = Math.ceil(measure(ctx, item.label, label, 2000).width) + 6
      if (x > box.x && x + dot + 8 + w > box.x + box.w) {
        x = box.x
        y += lineH + 4
      }
      parts.push(shapePart({ slot: 'dot', index: i, role: 'legend', x, y: y + (lineH - dot) / 2, w: dot, h: dot, shape: 'circle', style: { backgroundColor: legendColor(ctx, item.color) } }))
      parts.push(textPart(ctx, { slot: 'label', index: i, role: 'legend', text: item.label, style: label, color: ctx.ink, x: x + dot + 8, y, w }))
      x += dot + 8 + w + 22 * ctx.scale
    })
    return { parts, height: y + lineH - box.y }
  },
  bindings(data) {
    const out = {}
    ;(data.items || []).forEach((_item, i) => { out[`label-${i}`] = { path: ['items', i, 'label'] } })
    return out
  },
  present(section, parts) {
    return [{ layout: 'group', parts, build: [] }]
  },
})

// ─── footer ──────────────────────────────────────────────────────────

/** The source line: every source the drawn facts use, as titled (exact), once each. */
export function sourceLine(facts, used) {
  const names = []
  const seen = new Set()
  let unsourced = false
  for (const id of used) {
    const fact = facts.get(id)
    if (!fact) continue
    const source = fact.source || {}
    if (fact.status === 'unsourced' || source.kind === 'none') {
      // Approved by the person: said once on the page. Not approved yet: its own flag chip says so.
      if (fact.approved === true) unsourced = true
      continue
    }
    // the person's own words are not a source to print on their page ("Source: Your words", sentence test, 2026-12-21)
    if (source.kind === 'computed' || source.kind === 'person') continue
    let name = source.title || source.ref || ''
    if (!source.title && source.kind === 'url' && source.ref) {
      try {
        name = new URL(source.ref).hostname.replace(/^www\./, '')
      } catch { /* keep the ref as written */ }
    }
    name = String(name).trim()
    if (name && !seen.has(name.toLowerCase())) {
      seen.add(name.toLowerCase())
      names.push(name)
    }
  }
  const line = names.length ? `${names.length === 1 ? 'Source' : 'Sources'}: ${names.join('; ')}` : ''
  return { line, names, unsourced }
}

/** The sources the drawn facts use, as citations: [{ n, name, url? }] in the source line's order. */
export function sourceList(facts, used) {
  const { names } = sourceLine(facts, used)
  const urls = new Map()
  for (const id of used) {
    const source = facts.get(id)?.source || {}
    if (source.kind !== 'url' || !/^https?:\/\/\S+$/.test(String(source.ref || ''))) continue
    let name = source.title || source.ref
    if (!source.title) {
      try {
        name = new URL(source.ref).hostname.replace(/^www\./, '')
      } catch { /* keep the ref */ }
    }
    const key = String(name).trim().toLowerCase()
    if (!urls.has(key)) urls.set(key, source.ref)
  }
  return names.map((name, i) => ({ n: i + 1, name, ...(urls.has(name.toLowerCase()) ? { url: urls.get(name.toLowerCase()) } : {}) }))
}

// The engine's link badge (slateboxjs Node.linkBadgeRoom): a linked note 140 wide or more gives its words 28 on each
// side; a narrower one gives none, and its badge (radius 12, 4 in from the top right) sits over the end of its words.
const BADGE_ROOM = 28
const BADGE_WIDE = 140
const BADGE_CLEAR = 32
// How much wider than measured a linked citation's words are given room for (a browser's face can set them wider).
const CITE_SLACK = 1.08
// How far a row under a linked note tucks into it: little enough that the badge (4 to 28 down from the note's top)
// clears the words of the row above, and the words below clear that row's badge.
const BADGE_TUCK = 4
/**
 * How much wider a linked note is drawn than its words need (width: the note's width without a link): past the badge
 * on a narrow note, or the room the engine takes on both sides of a wide one. always: a note whose words reach its
 * right edge (right aligned) always takes the room, widened to the engine's wide size when it has to be.
 */
export function linkRoom(width, { always = false } = {}) {
  if (!always && width + BADGE_CLEAR < BADGE_WIDE) return BADGE_CLEAR
  return Math.max(BADGE_WIDE - width, 2 * BADGE_ROOM + 4)
}

export const footer = defineKind('footer', {
  minW: 200,
  draw(data, box, ctx) {
    const parts = []
    const cap = typeOf(ctx, 'caption', { weight: 600 })
    const muted = typeOf(ctx, 'caption')
    const { line, unsourced } = sourceLine(ctx.facts, ctx.usedFacts || [])
    const credit = data.credit !== false ? CREDIT_TEXT : ''
    const creditW = credit ? Math.ceil(measure(ctx, credit, muted, 2000).width) + 8 : 0
    // a linked credit also keeps its link badge's room (linkRoom), so the sources beside it stop short of it
    const creditRoom = credit && ctx.creditLink ? linkRoom(creditW + 2 * TEXT_PAD, { always: true }) : 0
    const left = box.w - (creditW ? creditW + creditRoom + 24 * ctx.scale : 0)
    let y = box.y
    if (data.note) {
      const n = textPart(ctx, { slot: 'note', index: 0, role: 'footer', text: data.note, style: muted, color: ctx.theme.colors.inkMuted, x: box.x, y, w: left })
      parts.push(n)
      // the citations under it carry link badges at their top right: they keep clear of the note's words
      y += n.h - (data.sources === false ? STACK : BADGE_TUCK)
    }
    // The sources as numbered citation notes ([1] Title), each linked to its source's address, flowing in rows.
    const cites = data.sources === false ? [] : sourceList(ctx.facts, ctx.usedFacts || [])
    if (cites.length && line) {
      const gap = Math.round(10 * ctx.scale)
      const label = `${cites.length === 1 ? 'Source' : 'Sources'}:`
      const items = [{ slot: 'sources', index: 0, text: label }, ...cites.map((c) => ({ slot: 'cite', index: c.n - 1, text: `[${c.n}] ${c.name}`, url: c.url }))]
      let x = box.x
      let rowH = 0
      let rowLinked = false
      for (const item of items) {
        // a linked citation leaves the engine's link badge its room (linkRoom), so its words neither wrap nor sit under
        // it; its words get a little slack (CITE_SLACK), since a browser's face can set them a touch wider than measured
        // (corpus audit 2026-12-08: the last citation was cut off, "...Phase One (202")
        const words = Math.ceil(measure(ctx, item.text, cap, 2000).width * (item.url ? CITE_SLACK : 1)) + 4
        const room = item.url ? linkRoom(words + 2 * TEXT_PAD) : 0
        const w = Math.min(left - room, words)
        // notes sit side by side without touching: each note is its words plus the engine's pad on both sides
        if (x > box.x && x + w + room > box.x + left) {
          x = box.x
          // a row of linked citations is not stacked into the one above: each badge sits at its note's top right, so
          // a tucked row put its badges over the words above (corpus audit 2026-12-08: arrows over the citation text)
          y += rowH - (rowLinked || item.url ? BADGE_TUCK : STACK)
          rowH = 0
          rowLinked = false
        }
        const t = textPart(ctx, { slot: item.slot, index: item.index, role: 'source', text: item.text, style: cap, color: ctx.theme.colors.ink, x, y, w })
        if (item.url) t.note = { ...t.note, width: t.note.width + room, style: { ...t.note.style, link: item.url } }
        parts.push(t)
        rowH = Math.max(rowH, t.h)
        rowLinked = rowLinked || Boolean(item.url)
        x += w + room + 2 * TEXT_PAD + gap
      }
      y += rowH
    }
    const tail = [cites.length ? '' : data.sources === false ? '' : line, unsourced ? '* No source; the author approved these figures.' : ''].filter(Boolean).map((t) => (/[.!?]$/.test(t) ? t : `${t}.`)).join(' ')
    if (tail) {
      const s = textPart(ctx, { slot: 'sources', index: 1, role: 'source', text: tail, style: cap, color: ctx.theme.colors.ink, x: box.x, y, w: left })
      parts.push(s)
      y += s.h
    }
    if (credit) {
      const c = textPart(ctx, { slot: 'credit', index: 0, role: 'footer', text: credit, style: muted, color: ctx.theme.colors.inkMuted, x: box.x + box.w - creditW, y: Math.max(box.y, y - Math.ceil(muted.size * 1.3 + 14)), w: creditW, align: ctx.creditLink ? 'left' : 'right' })
      // the credit opens the slate: the item's library page on a built-in, the copy's own canvas on a copy. Its words
      // keep clear of the link badge: the note grows to the left by the badge's room, its right edge where it was, and
      // its words start after the engine's room (left aligned: the engine places right-aligned words over the badge).
      if (ctx.creditLink) {
        const room = creditRoom
        c.note = { ...c.note, x: c.note.x - room, width: c.note.width + room, style: { ...c.note.style, link: ctx.creditLink } }
      }
      parts.push(c)
      y = Math.max(y, c.note.y + c.h)
    }
    return { parts, height: Math.max(MIN_NOTE, y - box.y) }
  },
  bindings() {
    return { 'note-0': { path: ['note'] } }
  },
  present(section, parts) {
    return [{ layout: 'finale', parts, build: [] }]
  },
})
