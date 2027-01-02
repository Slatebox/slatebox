// Shared builders for section kinds (owner AppA, A1): text, shapes, cards, pills, icon badges and
// the fact helpers every kind uses. A Part is one note a section owns:
//   { slot, index, role, layer, note: { text?, preset?, shape?, x, y, width, height, style }, geom? }
// note.style holds engine note keys only (docs/infographics-engine-contract.md); compile.mjs drops
// the keys the running engine does not have yet. geom is never sent to the engine: it is the exact
// numbers behind a mark (a bar's length, a ring's sweep), for tests and the bbox check.
import { MIN_NOTE, outlineFits, roundedRectPath } from './geometry.mjs'
import { TEXT_PAD, measureText } from './text.mjs'

/**
 * How far a text note overlaps the one above it: their 7-unit paddings meet, the words keep a small
 * gap. Text notes are transparent, so only the words show.
 */
export const STACK = 2 * TEXT_PAD - 2

/** Paint order: lower layers are drawn first (the slate's note list is its z-order). */
export const LAYER = Object.freeze({ frame: 0, glow: 1, art: 2, card: 3, track: 4, mark: 5, badge: 6, icon: 7, text: 8, chip: 9, chipText: 10 })

// ─── colors ──────────────────────────────────────────────────────────

const hex = (c) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(c || ''))
  if (!m) return null
  const n = parseInt(m[1], 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
const toHex = (rgb) => `#${rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('').toUpperCase()}`

/** a mixed toward b by t (0 = a, 1 = b). */
export function mix(a, b, t) {
  const A = hex(a)
  const B = hex(b)
  if (!A || !B) return a
  return toHex(A.map((v, i) => v + (B[i] - v) * t))
}

/** Relative luminance (WCAG). */
export function luminance(c) {
  const rgb = hex(c)
  if (!rgb) return 1
  const [r, g, b] = rgb.map((v) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}
/** The theme's ink or paper, whichever reads on `fill`. */
export const inkOn = (fill, theme) => (contrast(theme.colors.ink, fill) >= contrast(theme.colors.paper, fill) ? theme.colors.ink : theme.colors.paper)

/** The accent for the section or item at index i. */
export const accentAt = (theme, i) => theme.colors.accents[((i % theme.colors.accents.length) + theme.colors.accents.length) % theme.colors.accents.length]
export const seriesAt = (theme, i) => theme.colors.series[((i % theme.colors.series.length) + theme.colors.series.length) % theme.colors.series.length]

/** A color that reads on the card: the given one, else ink. */
export const readable = (color, fill, theme, min = 3) => (contrast(color, fill) >= min ? color : inkOn(fill, theme))

// ─── facts ───────────────────────────────────────────────────────────

/** The fact a FACT_REF names, or null. */
export const factOf = (ctx, ref) => (ref && typeof ref.fact === 'string' ? ctx.facts.get(ref.fact) || null : null)
/** What is printed for a FACT_REF: the fact's display exactly, or '' when it names no fact. */
export const displayOf = (ctx, ref) => factOf(ctx, ref)?.display ?? ''
/** The number a FACT_REF stands for, or null. */
export const valueOf = (ctx, ref) => {
  const v = factOf(ctx, ref)?.value
  return Number.isFinite(v) ? v : null
}
/** Whether a fact needs the person's OK before it may be trusted (unsourced, not approved). */
export const needsOk = (fact) => Boolean(fact && fact.status === 'unsourced' && fact.approved !== true)

// ─── type ────────────────────────────────────────────────────────────

/**
 * A theme type style at the compile scale: { family, size, weight, tracking, lineHeight, case,
 * numeric }. key: display, h2, kicker, item, body, caption, stat.
 */
export function typeOf(ctx, key, { scale = 1, size = null, weight = null } = {}) {
  const t = ctx.theme.type[key] || ctx.theme.type.body
  // Big numbers and the title shrink first (statScale) when a page is full; words never go under
  // the smallest size (CONFIG_DEFAULTS.minTextSize).
  const big = key === 'stat' || key === 'display' ? ctx.statScale ?? 1 : 1
  const scaled = size ?? Math.max(ctx.minText ?? 11, t.size * ctx.scale * scale * big)
  return {
    family: t.family,
    size: Math.round(scaled * 10) / 10,
    weight: weight ?? t.weight ?? 400,
    tracking: t.tracking ?? 0,
    lineHeight: t.lineHeight ?? 1.3,
    case: t.case ?? 'none',
    numeric: t.numeric ?? 'proportional',
  }
}

/** The line height the engine will draw `style` with (its own 1.3 until E3 lands). */
export const lineHeightOf = (ctx, style) => (ctx.support.lineHeight ? style.lineHeight : 1.3)

/** Measure text in a type style the way the engine will draw it. */
export const measure = (ctx, text, style, maxWidth) =>
  measureText(text, drawnStyle(ctx, style), maxWidth, { lineHeight: lineHeightOf(ctx, style), measure: ctx.measureLine })

/** The style as the running engine draws it: without the typography keys it has not got yet. */
export const drawnStyle = (ctx, style) => ({
  ...style,
  case: ctx.support.textTransform ? style.case : 'none',
  tracking: ctx.support.letterSpacing ? style.tracking : 0,
})

/** Text note style keys from a type style. */
export function textStyle(style, color, { align = 'left', valign = 'top' } = {}) {
  return {
    fontFamily: style.family,
    fontSize: style.size,
    fontWeight: style.weight,
    letterSpacing: style.tracking,
    lineHeight: style.lineHeight,
    textTransform: style.case,
    numeric: style.numeric,
    foregroundColor: color,
    textXAlign: align === 'center' ? 'middle' : align,
    textYAlign: valign === 'center' ? 'middle' : valign,
  }
}

// ─── parts ───────────────────────────────────────────────────────────

/**
 * A text part whose words sit in the column x..x+w (the engine pads a note by 7, so the note is
 * 7 wider on each side). → the part, with `h` (the note's height) for the caller's flow.
 */
export function textPart(ctx, { slot, index = 0, role, text, style, color, x, y, w, align = 'left', valign = 'top', h = null }) {
  const { style: drawn, measured: m } = fitText(ctx, text, style, w)
  const height = Math.max(MIN_NOTE, h ?? m.height)
  const note = {
    preset: 'text',
    text: String(text ?? ''),
    x: x - TEXT_PAD,
    y,
    width: Math.max(MIN_NOTE, w + 2 * TEXT_PAD),
    height,
    style: textStyle(drawn, color, { align, valign }),
  }
  return { slot, index, role, layer: LAYER.text, note, h: height, measured: m, ...(drawn.size !== style.size && { fitted: drawn.size }) }
}

/** The smallest a text part's words shrink to (a share of their size, and never under 11). */
export const FIT_FLOOR = 0.6

/**
 * The style a text part is drawn at so no word is wider than its column (G1 run 2: "$11.0k total" in a heading was
 * clipped to "1.0k total" when one word ran past the note). Words wrap between words; a word wider than the column
 * shrinks the text, step by step, to FIT_FLOOR of its size (and 11 at least). → { style, measured }
 */
export function fitText(ctx, text, style, w) {
  let measured = measure(ctx, text, style, w + 2 * TEXT_PAD)
  if (measured.fits) return { style, measured }
  const floor = Math.max(11, style.size * FIT_FLOOR)
  let size = style.size
  while (!measured.fits && size * 0.94 >= floor) {
    size = Math.round(size * 0.94 * 10) / 10
    measured = measure(ctx, text, { ...style, size }, w + 2 * TEXT_PAD)
  }
  return { style: { ...style, size }, measured }
}

/** The height a text part takes in a column of width w. */
export const textHeight = (ctx, text, style, w) => (String(text ?? '').trim() ? Math.max(MIN_NOTE, measure(ctx, text, style, w + 2 * TEXT_PAD).height) : 0)

/** A shape part. shape: an engine shape name or { name, d, fillRule }. */
/**
 * Joins parts in order with real connectors (connect_nodes, compiled in assemble): each part but the last gets
 * `connectTo` the next one's slot and index. line: connector style keys (lineColor, lineWidth, showChildArrow ...).
 */
export function connectSteps(list, line) {
  const marks = list.filter(Boolean)
  for (let i = 0; i < marks.length - 1; i += 1) marks[i].connectTo = { slot: marks[i + 1].slot, index: marks[i + 1].index ?? 0, line: { lineType: 'straight', showParentArrow: false, ...line } }
  return marks
}

export function shapePart({ slot, index = 0, role, layer = LAYER.mark, x, y, w, h, shape, style, text = '', geom = null }) {
  const note = { shape, text, x, y, width: Math.max(MIN_NOTE, w), height: Math.max(MIN_NOTE, h), style: { borderWidth: 0, ...style } }
  return { slot, index, role, layer, note, ...(geom ? { geom } : {}) }
}

/**
 * A rounded box: a custom outline at exactly w x h when the engine takes its proportions, else the
 * engine's rounded rectangle (radius 10, a pill at 20 high).
 */
export function roundedShape(w, h, r, name = 'ig-round', corners) {
  if (outlineFits(w, h) && r > 0) return { name, d: roundedRectPath(w, h, r, corners), fillRule: 'nonzero' }
  return r > 0 ? 'roundedrectangle' : 'rectangle'
}

/** A pill (track, bar, chip): fully round ends. */
export const pillShape = (w, h) => (Math.min(w, h) === MIN_NOTE ? 'roundedrectangle' : roundedShape(w, h, Math.min(w, h) / 2, 'ig-pill'))

/** The theme's card as a part. */
export function cardPart(ctx, { slot = 'card', index = 0, x, y, w, h, fill = null, elevation = null, radius = null, role = 'card' }) {
  const card = ctx.theme.card
  const f = fill || card.fill
  const r = (radius ?? card.radius) * Math.min(1.2, ctx.scale)
  return shapePart({
    slot, index, role, layer: LAYER.card, x, y, w, h,
    shape: roundedShape(w, h, r, 'ig-card'),
    style: {
      backgroundColor: f,
      borderWidth: card.border?.width ?? 0,
      ...(card.border ? { borderColor: card.border.color } : {}),
      elevation: elevation ?? card.elevation ?? 'e0',
    },
  })
}

/**
 * An icon badge: a tinted disc with the kit icon in it (AppB ICONS, pinned Noun Project outlines;
 * never drawn by hand). No icon in the kit → no badge (an empty disc says nothing). → parts.
 */
export function iconBadge(ctx, { slot = 'icon', index = 0, icon, x, y, size, color, on }) {
  const key = icon && (Object.hasOwn(ctx.icons || {}, icon) ? icon : ctx.iconKey?.(icon))
  const kit = key ? ctx.icons?.[key] : null
  if (!kit || !kit.d) return []
  const style = ctx.theme.icon || { style: 'line-in-tint', badge: 'circle', tint: 0.16 }
  const disc = Math.max(MIN_NOTE, size)
  const tinted = style.style === 'filled' ? color : mix(on, color, Math.max(0.08, style.tint ?? 0.16))
  const glyph = style.style === 'filled' ? inkOn(color, ctx.theme) : color
  const parts = []
  if (style.badge !== 'none') {
    parts.push(shapePart({
      slot: slot === 'icon' ? 'iconbg' : `${slot}bg`, index, role: 'badge', layer: LAYER.badge, x, y, w: disc, h: disc,
      shape: style.badge === 'rounded' ? roundedShape(disc, disc, disc * 0.28, 'ig-badge') : 'circle',
      style: { backgroundColor: tinted },
    }))
  }
  const aspect = kit.aspect || 1
  const inner = disc * 0.56
  const iw = Math.max(MIN_NOTE, aspect >= 1 ? inner : inner * aspect)
  const ih = Math.max(MIN_NOTE, aspect >= 1 ? inner / aspect : inner)
  parts.push(shapePart({
    slot, index, role: 'icon', layer: LAYER.icon, x: x + (disc - iw) / 2, y: y + (disc - ih) / 2, w: iw, h: ih,
    shape: { name: kit.name || icon, d: kit.d, fillRule: kit.fillRule === 'evenodd' ? 'evenodd' : 'nonzero' },
    style: { backgroundColor: glyph, borderColor: glyph },
  }))
  return parts
}

/** A number with no source that the person said yes to: marked on the page, keyed to the footer's note. */
export const approvedUnsourced = (fact) => Boolean(fact && fact.status === 'unsourced' && fact.approved === true)
export const APPROVED_MARK = '*'

/** The mark beside such a number (an asterisk in the number's color, keyed to the footer). → parts */
export function approvedMark(ctx, { index = 0, x, y, size, color }) {
  const style = { ...typeOf(ctx, 'caption', { weight: 800 }), size: Math.max(ctx.minText ?? 11, Math.round(size * 0.55)) }
  return [textPart(ctx, { slot: 'mark', index, role: 'source', text: APPROVED_MARK, style, color, x, y, w: Math.max(12, style.size) })]
}

/**
 * What the chip says beside a number whose fact has no source and no yes from the person, in the page's language (content.lang):
 * one: beside it. all: once for n of them. In a sentence it stands in brackets (proseFlag).
 */
export const MARK_WORDS = Object.freeze({
  en: { one: 'No source yet', all: (n) => `No source yet for these ${n} numbers` },
  es: { one: 'Aún sin fuente', all: (n) => `Aún sin fuente para estos ${n} números` },
  de: { one: 'Noch keine Quelle', all: (n) => `Noch keine Quelle für diese ${n} Zahlen` },
  fr: { one: 'Pas encore de source', all: (n) => `Pas encore de source pour ces ${n} chiffres` },
  pt: { one: 'Ainda sem fonte', all: (n) => `Ainda sem fonte para estes ${n} números` },
})
const markWords = (ctx) => MARK_WORDS[String(ctx?.content?.lang ?? '').slice(0, 2).toLowerCase()] ?? MARK_WORDS.en
export const flagWords = (ctx) => markWords(ctx).one
/** The space between a number's words and its chip, and above and under a chip that stands on a row of its own. */
const FLAG_GAP = 8
const FLAG_RISE = 4
/** The room between a chip and the words under it. */
const FLAG_CLEAR = 4
/** The share of a pill's width that its words have (the engine's box inside the outline). */
const PILL_ROOM = 0.87
const FLAG_STYLE = { weight: 700, scale: 0.92 }

/** Whether the number a FACT_REF names wears the chip here (flags false: one chip speaks for the whole section, kind.mjs). */
export const flagged = (ctx, ref) => ctx.flags !== false && needsOk(factOf(ctx, ref))

/** The chip's size on this page: one line, or two where maxW holds no more. */
export function flagSize(ctx, maxW = Infinity, words = flagWords(ctx)) {
  const style = typeOf(ctx, 'caption', FLAG_STYLE)
  const line = Math.max(style.size * 1.3, ctx.support?.lineHeight ? style.size * style.lineHeight : 0)
  // (the words have PILL_ROOM of a pill, and the engine keeps 14 of that free beside them: with less they break in two and shrink)
  const wideFor = (width) => Math.ceil((width + 15) / PILL_ROOM), highFor = (lines) => Math.max(MIN_NOTE, Math.ceil(line * lines) + 10)
  const wide = wideFor(measure(ctx, words, style, 4000).width)
  if (wide <= maxW) return { w: wide, h: highFor(1) }
  const most = Math.max(MIN_NOTE * 2, maxW)
  const m = measure(ctx, words, style, most * PILL_ROOM - 15 + 2 * TEXT_PAD)
  return { w: Math.min(most, wideFor(m.width)), h: highFor(m.lines) }
}

/**
 * The chip beside a number whose fact the person has not said yes to. Never hidden: every number carries its source or
 * this chip until the person decides. maxW: the room it has (flagSize).
 */
export function flagChip(ctx, { index = 0, x, y, sectionFill, maxW = Infinity, words = flagWords(ctx), slot = 'flag' }) {
  const style = typeOf(ctx, 'caption', FLAG_STYLE)
  const { w, h } = flagSize(ctx, maxW, words)
  return [shapePart({
    slot, index, role: 'badge', layer: LAYER.chip, x, y, w, h, text: words,
    shape: pillShape(w, h),
    style: { ...textStyle(style, '#6B4A00', { align: 'center', valign: 'center' }), backgroundColor: '#FFF1C2', borderColor: mix('#E0A800', sectionFill || '#FFFFFF', 0.2), borderWidth: 1 },
  })]
}

/** How much lower what stands under a number begins when its chip has a row of its own there. */
export const flagRow = (ctx, maxW) => flagSize(ctx, maxW).h + 6

/**
 * The chip of the number printed in `part` (a text part: its words start at x and have w). Beside the words when the
 * line has room for it, else on a row of its own under them, where it covers nothing. under: always under.
 * → { parts, below }: below is how much lower what follows begins
 */
export function flagFor(ctx, ref, part, { index = part.index ?? 0, x, w, style, align = 'left', under = false }) {
  if (!flagged(ctx, ref)) return { parts: [], below: 0 }
  const { note } = part
  const size = flagSize(ctx, w)
  const beside = x + measure(ctx, note.text, style, w + 2 * TEXT_PAD).width + FLAG_GAP
  if (!under && align === 'left' && beside + size.w <= x + w) {
    // (letters are drawn a little higher than their line: the chip's middle is the number's, and what follows begins clear of it)
    const y = note.y + (note.height - size.h) / 2 - FLAG_RISE
    return { parts: flagChip(ctx, { index, x: beside, y, sectionFill: ctx.cardFill, maxW: w }), below: Math.max(0, Math.ceil(y + size.h + FLAG_CLEAR - (note.y + note.height - STACK + TEXT_PAD))) }
  }
  const left = align === 'center' ? x + (w - size.w) / 2 : align === 'right' ? x + w - size.w : x
  return { parts: flagChip(ctx, { index, x: left, y: note.y + note.height - TEXT_PAD + 2, sectionFill: ctx.cardFill, maxW: w }), below: flagRow(ctx, w) + FLAG_CLEAR + 2 }
}

/** The chip that speaks for n numbers at once, where the page has no room for one each (compile.mjs flagOnce). */
export const flagWordsFor = (ctx, n) => markWords(ctx).all(n)

/**
 * Whether a sentence prints a number that has no source and no yes: every number of some such fact's display stands in
 * it. A lone digit is never taken for one ("4 steps"), unless it stands there with its unit ("4%").
 */
export function saysUnsourced(text, facts) {
  const words = String(text ?? '')
  if (!/\d/.test(words)) return false
  const there = new Set(words.match(/\d+(?:[.,]\d+)*/g) || [])
  const all = [...facts.values()], numbersOf = (display) => String(display ?? '').match(/\d+(?:[.,]\d+)*/g) || []
  // (the same number with a source, or a yes, is that one)
  const backed = new Set(all.filter((fact) => !needsOk(fact)).map(({ display }) => numbersOf(display).join(' ')))
  return all.filter((fact) => needsOk(fact) && !backed.has(numbersOf(fact.display).join(' '))).some(({ display }) => {
    const shown = String(display ?? '').trim()
    const numbers = numbersOf(shown)
    if (!numbers.length || !numbers.every((n) => there.has(n))) return false
    return numbers.join('').length > 1 || (shown.length > 1 && words.includes(shown))
  })
}
/** What such a sentence says of it, in the line itself. */
const inBrackets = (words) => `(${words[0].toLowerCase()}${words.slice(1)})`
export const proseFlag = (ctx) => inBrackets(flagWords(ctx))
const PROSE_FLAGS = Object.values(MARK_WORDS).map(({ one }) => inBrackets(one))
/** A sentence as its writer wrote it: without the brackets the page put behind it, in whatever language. */
export const withoutProseFlag = (text) => PROSE_FLAGS.reduce((left, flag) => left.replaceAll(` ${flag}`, ''), String(text))
