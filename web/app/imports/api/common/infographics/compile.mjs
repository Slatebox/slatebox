// Infographics compiler (owner AppA, A1): content + style + frame → engine operations, the same
// "agent gives content, code places it" pattern as architecture-look dressPlan, ported from the
// bake-off generators (gen-b.py, gen-c.py). Deterministic: the same input and seed give the same
// operations. See docs/infographics-contract.md §3.
//
// What lands is ordinary notes: a locked page frame, the style's background glows, then each
// section's card, tracks, marks, badges, icons and words, every note in its section's group and
// tagged with its role and part. The record (update_slate infographic) keeps the content, the
// variant and where each section is, so a data edit recompiles and reflows (recompileSection).
//
// Engine features are detected, never assumed (engineSupport): until the paint, typography and
// artwork keys land on engine main, the compiler leaves them out and draws with what the engine
// has (solid fills, the engine's own text) so a plan is never refused for a key it does not know.
import { NODE_KEYS, SLATE_KEYS, validatePlan } from 'slateboxjs/operations'
import { CONFIG_DEFAULTS, DEFAULT_FRAME, DEFAULT_VARIANT_THEMES, FRAME_PRESETS, LAYOUTS, RECORD_VERSION, SLATE_KEY, VARIANT_COUNT } from './contract.mjs'
import { KINDS } from './components/index.mjs'
import { FALLBACK_STYLES } from './components/fallback-styles.mjs'
import { LAYER, accentAt, cardPart, contrast, inkOn, mix, readable, textPart, typeOf, shapePart, pillShape, textStyle } from './components/parts.mjs'
import { calloutChip } from './components/chrome.mjs'
import { overlaps, MIN_NOTE } from './components/geometry.mjs'
import { timelineAcross } from './components/timeline.mjs'
import { lineWidth } from './components/text.mjs'
import { checkContent, factMap, factsOf } from './model.mjs'
import { themeById } from './themes.mjs'
import { ICONS, SCENES, findScenes, iconKey } from './kit/index.mjs'

/**
 * @typedef {Object} CompileOptions
 * @property {string} styleId       the style (THEME_IDS)
 * @property {string} layout        LAYOUTS
 * @property {string} frame         FRAME_IDS
 * @property {{x:number,y:number}} [origin]  where the frame's top left goes on the slate
 * @property {number} [seed]
 * @property {Array<Fix>} [fixes]   from the check loop (AppC)
 * @property {Object} [engine]      engineSupport() result (default: the installed engine)
 * @property {string} [prefix]      note id prefix (default from the seed)
 * @property {boolean} [background] also set the slate background to the theme's (default false: the
 *                                 engine applies that only when the person's own words ask for a
 *                                 background, so the caller passes their message as userMessage)
 * @property {Function} [measureLine]  (line, style) → width: real text widths where fonts can be measured
 *
 * @typedef {Object} Fix
 * @property {string} sectionId
 * @property {'shrinkText'|'reflow'|'swapLayout'|'dropMinor'|'growHero'|'moreSpace'} action
 * @property {number} [amount]
 *
 * @typedef {Object} Compiled
 * @property {Array<Object>} operations   engine plan operations (add_nodes, connect_nodes, update_slate)
 * @property {Array<{message:string, operations:Array<Object>}>} plans   the operations in plans the engine takes (50 each)
 * @property {Object} record              RECORD_SCHEMA (what update_slate stores under `infographic`)
 * @property {Array<{ noteRef: string, role: string, sectionId?: string, box: {x:number,y:number,w:number,h:number}, text?: string, fontSize?: number }>} boxes
 *                                        every placed note's box, for the bbox check
 * @property {Array<{ sectionId?: string, message: string }>} problems   what the compiler could not fit
 * @property {Array<string>} degraded     engine features left out because the engine lacks them
 */

// ─── engine features ─────────────────────────────────────────────────

const GATED_KEYS = ['fillGradient', 'elevation', 'shadowColor', 'glow', 'fontWeight', 'fontStyle', 'letterSpacing', 'lineHeight', 'textTransform', 'numeric', 'artwork', 'role', 'part']

/** Every infographic engine feature on: for previews and tests against the contract. */
export const FULL_SUPPORT = Object.freeze({
  ...Object.fromEntries(GATED_KEYS.map((key) => [key, true])),
  slateRecord: true, backgroundStops: true, backgroundGlows: true, backgroundGrain: true,
})
/** Only today's keys: what engine main had when the infographics work began. */
export const BASE_SUPPORT = Object.freeze(Object.fromEntries(Object.keys(FULL_SUPPORT).map((key) => [key, false])))

/**
 * Which infographic features an engine has, from its operations module ({ NODE_KEYS, SLATE_KEYS,
 * validatePlan }): note keys by name, the slate's record key, and the background fields by asking
 * the engine's own validator.
 */
export function engineSupport(ops = { NODE_KEYS, SLATE_KEYS, validatePlan }) {
  const keys = ops?.NODE_KEYS || {}
  const out = Object.fromEntries(GATED_KEYS.map((key) => [key, Object.prototype.hasOwnProperty.call(keys, key)]))
  out.slateRecord = Boolean(ops?.SLATE_KEYS && Object.prototype.hasOwnProperty.call(ops.SLATE_KEYS, SLATE_KEY))
  const takes = (background) => {
    try {
      // The engine takes a background change only when the person asked for one, so the probe asks in words.
      return ops.validatePlan({ message: 'Check', operations: [{ kind: 'update_slate', changes: { background } }] }, { userMessage: 'Set the background' }).valid === true
    } catch {
      return false
    }
  }
  out.backgroundStops = takes({ color: '#ffffff', gradient: { type: 'linear', colors: ['#ffffff', '#000000'], stops: [{ offset: 0, color: '#ffffff' }, { offset: 1, color: '#000000' }] } })
  out.backgroundGlows = takes({ color: '#ffffff', glows: [{ x: 0, y: 0, radius: 100, color: '#ffffff', opacity: 0.5 }] })
  out.backgroundGrain = takes({ color: '#ffffff', grain: { opacity: 0.05 } })
  return Object.freeze(out)
}

let installed = null
/** The installed engine's features (detected once). */
export const installedSupport = () => (installed ||= engineSupport())

/** A note's style with the keys the engine lacks left out. → { style, dropped } */
export function forEngine(style, support) {
  const out = {}
  const dropped = []
  for (const [key, value] of Object.entries(style || {})) {
    if (value === undefined || value === null) continue
    if (GATED_KEYS.includes(key) && !support[key]) {
      dropped.push(key)
      continue
    }
    if (key === 'textTransform' && value === 'none') continue
    if (key === 'numeric' && value === 'proportional') continue
    if (key === 'letterSpacing' && !value) continue
    if (key === 'elevation' && value === 'e0') continue
    out[key] = value
  }
  return { style: out, dropped }
}

// ─── themes and frames ───────────────────────────────────────────────

/** The theme for an id: AppB's (themes.mjs) when it has it, else the stand-in. */
export function styleFor(id) {
  return themeById(id) || FALLBACK_STYLES[id] || FALLBACK_STYLES.editorial
}

/** The frame scale: type sizes are written for the 1080-wide portrait page. */
export const frameScale = (frame) => Math.min(frame.w / 1080, (1.25 * frame.h) / 1350)

const r2 = (n) => Math.round(n * 100) / 100
const seed36 = (seed) => (Math.abs(Math.trunc(seed || 0)) % 2147483647).toString(36)

/** A short stable hash (ids that must stay within 64 characters). */
function hash(text) {
  let h = 2166136261
  for (const ch of String(text)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  return (h >>> 0).toString(36)
}

/** A section's group id within the engine's 64 characters, leaving room for --slot-index. */
export function groupIdFor(prefix, sectionId) {
  const id = `${prefix}-${sectionId}`
  return id.length <= 46 ? id : `${id.slice(0, 38)}-${hash(id).slice(0, 7)}`
}

// ─── sections ────────────────────────────────────────────────────────

const DATA = new Set(['stat', 'bar', 'ring', 'segmented', 'process', 'timeline', 'comparison', 'funnel'])

/** The content's sections in placing order, with the title and footer made when content has none. */
export function sectionsOf(content, fixes = []) {
  const drop = new Set(fixes.filter((f) => f.action === 'dropMinor').map((f) => f.sectionId))
  const list = (content.sections || []).filter((s) => s && KINDS[s.kind] && !(s.emphasis === 'minor' && (drop.has(s.id) || drop.has('*'))))
  const title = list.find((s) => s.kind === 'title') || { id: 'title', kind: 'title', data: {} }
  const titleData = { title: content.title, ...(content.subtitle ? { subtitle: content.subtitle } : {}), ...(content.kicker ? { kicker: content.kicker } : {}), ...(title.data || {}) }
  const footer = list.find((s) => s.kind === 'footer') || { id: 'footer', kind: 'footer', data: { sources: true, credit: true } }
  return {
    title: { ...title, data: titleData },
    hero: list.find((s) => s.kind === 'hero' && (s.data?.mode || 'vector') !== 'none') || null,
    callouts: list.filter((s) => s.kind === 'callout'),
    legend: list.find((s) => s.kind === 'legend') || null,
    footer,
    data: list.filter((s) => DATA.has(s.kind)),
  }
}

/** Which data sections take a whole row in a grid. */
function wide(section, w, ctx) {
  const d = section.data || {}
  if (section.emphasis === 'hero') return true
  if (section.kind === 'comparison') return true
  if (section.kind === 'timeline') return timelineAcross(d, w, ctx)
  if (section.kind === 'process') return (d.steps || []).length >= 4
  if (section.kind === 'bar') return (d.items || []).length > 6 || d.orientation === 'vertical'
  if (section.kind === 'funnel') return true
  return false
}

/** The rows of a body: [{ sections: [...], cols }] by layout family. */
function rowsOf(sections, layout, w, ctx, fixes) {
  const swap = new Set(fixes.filter((f) => f.action === 'swapLayout').map((f) => f.sectionId))
  if (layout !== 'grid') return sections.map((s) => ({ sections: [s] }))
  const cols = w >= 1600 ? 3 : 2
  const rows = []
  let row = []
  for (const s of sections) {
    if (wide(s, w, ctx) || swap.has(s.id)) {
      if (row.length) rows.push({ sections: row })
      rows.push({ sections: [s] })
      row = []
      continue
    }
    row.push(s)
    if (row.length === cols) {
      rows.push({ sections: row })
      row = []
    }
  }
  if (row.length) rows.push({ sections: row })
  return rows
}

// ─── the compiler ────────────────────────────────────────────────────

/** A section's drawing context. */
function sectionContext(base, { section, index, cardFill, scale = 1, statScale = 1, orientation = null }) {
  const theme = base.theme
  const ink = readable(theme.colors.ink, cardFill, theme, 4.5)
  const inkMuted = contrast(theme.colors.inkMuted, cardFill) >= 4.5 ? theme.colors.inkMuted : mix(ink, cardFill, 0.25)
  const anchorOnCard = readable(theme.colors.anchor, cardFill, theme, 3)
  const accentText = (color) => {
    let c = color
    for (let k = 0; k < 10 && contrast(c, cardFill) < 4.5; k += 1) c = mix(c, ink, 0.18)
    return c
  }
  return {
    ...base,
    scale: base.scale * scale,
    statScale,
    section,
    sectionIndex: index,
    emphasis: section.emphasis || 'normal',
    orientation,
    cardFill,
    ink,
    inkMuted,
    anchorOnCard,
    onAnchorCard: contrast(theme.colors.onAnchor, anchorOnCard) >= 3 ? theme.colors.onAnchor : inkOn(anchorOnCard, theme),
    accent: accentAt(theme, index),
    accentText,
    track: mix(ink, cardFill, 0.9),
  }
}

/** The shell around a data section: its card and heading. → { parts, inner, headH } */
function shell(ctx, section, box, { band = false, pad }) {
  const parts = []
  if (!band || ctx.cardFill !== ctx.theme.colors.paper) {
    const card = cardPart(ctx, { x: box.x, y: box.y, w: box.w, h: box.h, fill: ctx.cardFill, ...(band ? { elevation: 'e0', radius: 0 } : {}) })
    parts.push(card)
  }
  let y = box.y + pad
  if (section.heading) {
    const style = headingStyle(ctx)
    const h = textPart(ctx, { slot: 'heading', index: 0, role: 'kicker', text: section.heading, style, color: ctx.accentText(ctx.accent), x: box.x + pad, y, w: box.w - 2 * pad })
    parts.push(h)
    y += h.h - 8
  }
  return { parts, inner: { x: box.x + pad, y, w: box.w - 2 * pad, h: box.y + box.h - pad - y } }
}

const headHeight = (ctx, section, w) => (section.heading ? textPart(ctx, { slot: 'heading', role: 'kicker', text: section.heading, style: headingStyle(ctx), color: '#000000', x: 0, y: 0, w }).h - 8 : 0)

/**
 * A section heading: the theme's tracked capital kicker; drawn larger while the engine cannot track
 * or capitalize (E3), so it still reads as a heading.
 */
const headingStyle = (ctx) => (ctx.support.textTransform && ctx.support.letterSpacing ? typeOf(ctx, 'kicker') : typeOf(ctx, 'item', { weight: 700 }))

/**
 * One variant. → Compiled. options: CompileOptions.
 */
export function compile(content, options = {}) {
  // A page whose sections still overflow after every shrink step gives back title room: the title band is drawn
  // smaller (85%, then 72%) before the page is reported full. Real theme display sizes can wrap a long title to a
  // second line on a wide frame, which costs the body a whole row.
  const titleScale = Number(options.titleScale) || 1
  const compiled = compileAt(content, options, titleScale)
  if (titleScale > 0.75 && compiled.problems.some((p) => p.message.startsWith(OVERFLOW))) {
    const smaller = compile(content, { ...options, titleScale: Math.round(titleScale * 0.85 * 100) / 100 })
    if (!smaller.problems.some((p) => p.message.startsWith(OVERFLOW)) || smaller.problems.length < compiled.problems.length) return smaller
  }
  return compiled
}

const OVERFLOW = 'The sections need '

function compileAt(content, options, titleScale) {
  const support = options.engine || installedSupport()
  const styleId = options.styleId || 'editorial'
  const theme = styleFor(styleId)
  const layout = LAYOUTS.includes(options.layout) ? options.layout : 'stack'
  const preset = FRAME_PRESETS[options.frame] ? options.frame : DEFAULT_FRAME
  const frame = FRAME_PRESETS[preset]
  const origin = { x: Number(options.origin?.x) || 0, y: Number(options.origin?.y) || 0 }
  const seed = Number.isInteger(options.seed) ? options.seed : 1
  const prefix = options.prefix || `ig-${seed36(seed)}`
  const fixes = Array.isArray(options.fixes) ? options.fixes : []
  const fixOf = (id, action) => fixes.filter((f) => f.action === action && (f.sectionId === id || f.sectionId === '*'))
  const problems = []
  const check = checkContent(content)
  for (const e of check.errors) problems.push({ message: `${e.path} ${e.message}` })
  const facts = factMap(content)
  const W = frame.w
  const H = frame.h
  const s = frameScale(frame)
  const wideFrame = W / H > 1.3
  const base = {
    theme, facts, frame, support, scale: s, content,
    measureLine: options.measureLine || lineWidth,
    icons: ICONS, scenes: SCENES,
    // AppB's lookups: a vector hero with no sceneId takes the scene that best matches its concept, and an item's icon
    // may be a kit key or one of its aliases.
    sceneFor: (concept) => findScenes(concept, 1)[0] || null,
    iconKey,
    minText: CONFIG_DEFAULTS.minTextSize,
  }
  const sections = sectionsOf(content, fixes)
  const used = []
  for (const sec of [...sections.data, ...sections.callouts]) used.push(...factsOf(sec))
  base.usedFacts = [...new Set(used)]

  const M = Math.round((wideFrame ? 64 : 60) * s)
  const more = fixes.some((f) => f.action === 'moreSpace') ? 1.4 : 1
  const G = Math.round(24 * s * more)
  const pad = Math.round(24 * s)
  const all = [] // { section, parts, box }
  const place = (section, parts, box) => all.push({ section, parts, box })

  // 1. Title.
  const tctx = sectionContext(base, { section: sections.title, index: 0, cardFill: theme.colors.paper })
  tctx.titleScale = titleScale
  const titleKind = KINDS.title
  const titleW = W - 2 * M
  const titleH = titleKind.measure(sections.title.data, tctx).heightFor(titleW)
  const titleBox = { x: M, y: M, w: titleW, h: titleH }
  place(sections.title, titleKind.layout(sections.title.data, titleBox, tctx), titleBox)
  let top = M + titleH + G

  // 2. Footer, from the bottom.
  const fctx = sectionContext(base, { section: sections.footer, index: 0, cardFill: theme.colors.paper })
  const footerH = KINDS.footer.measure(sections.footer.data || {}, fctx).heightFor(W - 2 * M)
  const footerBox = { x: M, y: H - M * 0.75 - footerH, w: W - 2 * M, h: footerH }
  let bottom = footerBox.y - G

  // 3. Hero: a band 35 to 45% of the page tall (portrait), or a column beside the body (wide).
  let body = { x: M, y: top, w: W - 2 * M, h: bottom - top }
  let heroBox = null
  if (sections.hero) {
    const grow = fixOf(sections.hero.id, 'growHero').reduce((a, f) => a + (f.amount ?? 0.05), 0)
    const share = Math.min(0.45, Math.max(0.35, 0.35 + grow))
    if (wideFrame) {
      const hw = Math.round((W - 2 * M) * 0.4)
      heroBox = { x: M, y: top, w: hw, h: bottom - top }
      body = { x: M + hw + G, y: top, w: W - 2 * M - hw - G, h: bottom - top }
    } else {
      heroBox = { x: M, y: top, w: W - 2 * M, h: Math.round(H * share) }
      top += heroBox.h + G
      body = { x: M, y: top, w: W - 2 * M, h: bottom - top }
    }
  }
  const placeHero = () => {
    if (!heroBox) return
    const hctx = sectionContext(base, { section: sections.hero, index: 0, cardFill: theme.colors.paper })
    hctx.heroHeight = heroBox.h
    place(sections.hero, KINDS.hero.layout(sections.hero.data || {}, heroBox, hctx), heroBox)
  }

  // 4. Callouts: chips over the hero's corners when there is a hero, else rows in the body.
  const bodySections = [...sections.data]
  if (sections.legend) bodySections.push(sections.legend)
  const chips = []
  sections.callouts.forEach((callout, i) => {
    const onHero = heroBox && (!callout.data?.target || callout.data.target === sections.hero.id)
    if (!onHero) {
      bodySections.push(callout)
      return
    }
    chips.push({ callout, n: i + 1 })
  })
  const placeChips = () => {
    if (!chips.length || !heroBox) return
    const inset = Math.round(22 * s)
    chips.forEach(({ callout, n }, k) => {
      const cctx = sectionContext(base, { section: callout, index: k, cardFill: theme.card.fill })
      const probe = calloutChip(callout.data, { x: 0, y: 0, w: heroBox.w * 0.42 }, cctx, callout.data?.number || n)
      const corner = k % 4
      const x = corner === 0 || corner === 3 ? heroBox.x + inset : heroBox.x + heroBox.w - inset - probe.width
      const y = corner < 2 ? heroBox.y + inset : heroBox.y + heroBox.h - inset - probe.height - (corner === 2 ? heroBox.h * 0.18 : 0)
      const box = { x, y, w: probe.width, h: probe.height }
      place(callout, calloutChip(callout.data, { x, y, w: heroBox.w * 0.42 }, cctx, callout.data?.number || n).parts, box)
    })
  }

  // 5. Body: rows of section cards, shrunk until they fit, then grown into the room left.
  const road = layout === 'road'
  const roadW = road ? Math.round(76 * s) : 0
  const area = { x: body.x + roadW, y: body.y, w: body.w - roadW, h: body.h }
  const bandsAlt = (i) => (layout === 'bands' ? (i % 2 === 0 ? theme.card.fill : theme.colors.neutrals[1] || theme.card.fill) : theme.card.fill)
  const indexOf = new Map(sections.data.map((sec, i) => [sec.id, i]))
  // How a full page shrinks: the big numbers first, then the words a little, then the padding.
  const STEPS = [[1, 1], [0.9, 1], [0.8, 1], [0.72, 0.95], [0.66, 0.9], [0.6, 0.86], [0.56, 0.82]]
  let step = STEPS[0]
  const padFor = (sc) => Math.round(pad * Math.max(0.7, sc))
  const ctxFor = (section, [statScale, sectionScale]) => {
    const shrink = fixOf(section.id, 'shrinkText').reduce((a, f) => a * (1 - (f.amount ?? 0.1)), 1)
    const reflow = fixOf(section.id, 'reflow').length ? 'column' : null
    const i = indexOf.get(section.id) ?? 0
    return sectionContext(base, { section, index: i, cardFill: bandsAlt(i), scale: sectionScale * shrink, statScale: statScale * shrink, orientation: reflow })
  }
  const heightOf = (section, w, st) => {
    const ctx = ctxFor(section, st)
    const kind = KINDS[section.kind]
    const p = padFor(st[1])
    if (section.kind === 'callout') return calloutChip(section.data, { x: 0, y: 0, w }, ctx, section.data?.number || 1).height
    if (section.kind === 'legend') return kind.measure(section.data, ctx).heightFor(w)
    return p * 2 + headHeight(ctx, section, w - 2 * p) + kind.measure(section.data, ctx).heightFor(w - 2 * p)
  }
  // A sparse page grows its numbers and words instead (the largest that still fits).
  const GROW = [[1.45, 1.15], [1.3, 1.1], [1.15, 1.05]]
  let rows = []
  let total = 0
  let packing = layout
  const measureRows = (candidate) => {
    const list = rowsOf(bodySections, packing, area.w, ctxFor(bodySections[0] || sections.title, candidate), fixes).map((row) => {
      const n = row.sections.length
      const colW = (area.w - G * (n - 1)) / n
      return { ...row, colW, h: Math.max(...row.sections.map((sec) => heightOf(sec, colW, candidate))) }
    })
    return { list, total: list.reduce((a, r) => a + r.h, 0) + G * Math.max(0, list.length - 1) }
  }
  for (const candidate of [...GROW, ...STEPS]) {
    step = candidate
    const m = measureRows(candidate)
    rows = m.list
    total = m.total
    // Grown only with room to spare (a quarter of the body), so a full page keeps its rhythm.
    if (candidate[0] > 1 ? total <= area.h * 0.8 : total <= area.h) break
  }
  // A one-per-row layout that cannot fit puts the narrow sections side by side before it overflows.
  if (total > area.h && packing !== 'grid') {
    packing = 'grid'
    for (const candidate of STEPS) {
      const m = measureRows(candidate)
      if (m.total < total) {
        step = candidate
        rows = m.list
        total = m.total
      }
      if (m.total <= area.h) break
    }
  }
  // Still too tall: the hero gives back up to a twentieth of the page before anything overflows.
  if (total > area.h && heroBox && !wideFrame) {
    const give = Math.min(total - area.h, heroBox.h - Math.round(H * 0.3))
    if (give > 0) {
      heroBox.h -= give
      area.y -= give
      area.h += give
      body.y -= give
      body.h += give
    }
  }
  placeHero()
  placeChips()
  if (total > area.h + 0.5) problems.push({ message: `${OVERFLOW}${Math.round(total)} of height and the page has ${Math.round(area.h)}: drop a minor section, shorten words, or pick a taller frame.` })
  // Room left: rows grow (up to a third), then the gaps open up (up to twice), then it stays below.
  let room = Math.max(0, area.h - total)
  if (room > 0 && rows.length) {
    const grow = Math.min(room, rows.reduce((a, r) => a + r.h * 0.33, 0))
    const sum = rows.reduce((a, r) => a + r.h, 0)
    rows.forEach((r) => { r.h += grow * (r.h / sum) })
    room -= grow
  }
  const gap = rows.length > 1 ? G + Math.min(G, room / (rows.length - 1)) : G
  let y = area.y
  rows.forEach((row, r) => {
    row.sections.forEach((section, c) => {
      const box = { x: area.x + c * (row.colW + G), y, w: row.colW, h: row.h }
      const ctx = ctxFor(section, step)
      if (section.kind === 'callout') {
        const chip = calloutChip(section.data, box, ctx, section.data?.number || 1)
        place(section, chip.parts, { ...box, h: chip.height, w: chip.width })
        return
      }
      if (section.kind === 'legend') {
        place(section, KINDS.legend.layout(section.data, box, ctx), box)
        return
      }
      const { parts, inner } = shell(ctx, section, box, { band: layout === 'bands', pad: padFor(step[1]) })
      parts.push(...KINDS[section.kind].layout(section.data, inner, ctx))
      place(section, parts, box)
      if (road && c === 0) {
        // A milestone on the road for each section, the road behind them.
        const D = Math.max(MIN_NOTE, Math.round(52 * s))
        const fill = theme.colors.anchor === theme.colors.paper ? theme.colors.ink : theme.colors.anchor
        const num = typeOf(ctx, 'h2', { size: Math.round(D * 0.42) })
        parts.push(shapePart({
          slot: 'milestone', index: 0, role: 'badge', layer: LAYER.badge, x: body.x + (roadW - D) / 2, y: box.y + pad, w: D, h: D, shape: 'circle', text: String(r + 1),
          style: { backgroundColor: fill, borderColor: theme.colors.paper, borderWidth: Math.round(4 * s), ...textStyle({ ...num, case: 'none', tracking: 0 }, inkOn(fill, theme), { align: 'center', valign: 'center' }) },
        }))
      }
    })
    y += row.h + gap
  })
  if (road && rows.length > 1) {
    const first = all.find((p) => p.section.id === rows[0].sections[0].id)
    const last = all.find((p) => p.section.id === rows[rows.length - 1].sections[0].id)
    if (first && last) {
      const x = body.x + (roadW - MIN_NOTE) / 2
      const y0 = first.box.y + pad + 26 * s
      const h = Math.max(MIN_NOTE, last.box.y + pad + 26 * s - y0)
      first.parts.push(shapePart({ slot: 'road', index: 0, role: 'divider', layer: LAYER.track, x, y: y0, w: MIN_NOTE, h, shape: pillShape(MIN_NOTE, h), style: { backgroundColor: mix(theme.colors.ink, theme.colors.paper, 0.82) } }))
    }
  }

  // 6. Footer.
  place(sections.footer, KINDS.footer.layout(sections.footer.data || {}, footerBox, fctx), footerBox)

  return assemble({ content, theme, styleId, layout, preset, frame, origin, seed, prefix, support, all, problems, options })
}

/** Placed sections → operations, record, boxes and problems. */
function assemble({ content, theme, styleId, layout, preset, frame, origin, seed, prefix, support, all, problems, options }) {
  const W = frame.w
  const H = frame.h
  const degraded = new Set()
  const notes = []
  const ids = new Set()
  const recordSections = {}
  const frameId = `${prefix}-frame`
  const shift = (v, o) => r2(v + o)
  const part = (section, slot, index, manual = false) => ({ section, slot, index, ...(manual ? { manual } : {}) })

  // The page: a locked frame note with the theme's background.
  const bg = theme.background || { color: theme.colors.paper }
  const gradient = bg.gradient?.stops?.length >= 2 ? { type: bg.gradient.type || 'linear', ...(bg.gradient.type === 'radial' ? {} : { angle: bg.gradient.angle ?? 90 }), stops: bg.gradient.stops } : null
  notes.push({
    id: frameId, sectionId: null, slot: 'frame', index: 0, role: 'frame', layer: LAYER.frame, order: -1,
    note: { shape: 'rectangle', x: 0, y: 0, width: W, height: H, style: { backgroundColor: bg.color || theme.colors.paper, borderWidth: 0, ...(gradient ? { fillGradient: gradient } : {}), locked: true } },
  })
  // Glows: each a frame-sized note with a radial gradient fading to nothing (paint only: without
  // gradients a glow would be a solid sheet over the page).
  if (support.fillGradient) {
    ;(bg.glows || []).slice(0, 4).forEach((glow, i) => {
      notes.push({
        id: `${frameId}--glow-${i}`, sectionId: null, slot: 'glow', index: i, role: 'background', layer: LAYER.glow, order: -1,
        note: { shape: 'rectangle', x: 0, y: 0, width: W, height: H, style: { backgroundColor: bg.color || theme.colors.paper, borderWidth: 0, fillGradient: { type: 'radial', center: { x: glow.x, y: glow.y }, radius: Math.min(1.5, Math.max(0.05, glow.radius)), stops: [{ offset: 0, color: glow.color, opacity: glow.opacity }, { offset: 1, color: glow.color, opacity: 0 }] }, locked: true } },
      })
    })
  } else if ((bg.glows || []).length) degraded.add('fillGradient')

  all.forEach(({ section, parts, box }, order) => {
    const groupId = groupIdFor(prefix, section.id)
    recordSections[section.id] = { groupId, box: { x: shift(box.x, origin.x), y: shift(box.y, origin.y), w: r2(Math.max(1, box.w)), h: r2(Math.max(1, box.h)) } }
    for (const p of parts) {
      let id = `${groupId}--${p.slot}-${p.index ?? 0}`
      if (ids.has(id)) {
        problems.push({ sectionId: section.id, message: `Two notes would share the id ${id}.` })
        continue
      }
      ids.add(id)
      notes.push({ id, sectionId: section.id, groupId, slot: p.slot, index: p.index ?? 0, role: p.role, layer: p.layer ?? LAYER.mark, order, note: p.note, geom: p.geom })
    }
  })
  notes.forEach((n) => ids.add(n.id))
  // Paint order: layer, then section, then as made.
  const ordered = notes.map((n, k) => ({ ...n, k })).sort((a, b) => a.layer - b.layer || a.order - b.order || a.k - b.k)

  const operations = []
  const boxes = []
  for (const n of ordered) {
    const style = {
      ...n.note.style,
      ...(n.groupId ? { groupId: n.groupId } : {}),
      role: n.role,
      part: n.sectionId ? part(n.sectionId, n.slot, n.index) : { section: 'frame', slot: n.slot, index: n.index },
    }
    const { style: kept, dropped } = forEngine(style, support)
    dropped.forEach((key) => degraded.add(key))
    const x = shift(n.note.x, origin.x)
    const y = shift(n.note.y, origin.y)
    const width = r2(Math.max(MIN_NOTE, n.note.width))
    const height = r2(Math.max(MIN_NOTE, n.note.height))
    const op = { kind: 'add_nodes', count: 1, ids: [n.id] }
    if (n.note.preset) op.preset = n.note.preset
    if (n.note.shape) op.shape = n.note.shape
    if (n.note.text) op.text = n.note.text
    Object.assign(op, { x, y, width, height, style: kept })
    operations.push(op)
    boxes.push({ noteRef: n.id, role: n.role, ...(n.sectionId ? { sectionId: n.sectionId } : {}), slot: n.slot, index: n.index, box: { x, y, w: width, h: height }, ...(n.note.text ? { text: n.note.text, fontSize: n.note.style.fontSize } : {}), ...(n.geom ? { geom: n.geom } : {}) })
  }

  // The bbox check: words inside their section and the page, no two words on top of each other,
  // nothing below the smallest size.
  const pageBox = { x: origin.x, y: origin.y, w: W, h: H }
  const minText = CONFIG_DEFAULTS.minTextSize
  // Flag chips sit beside their number on purpose: they are left out of the overlap check.
  const texts = boxes.filter((b) => b.text && b.slot !== 'flag')
  for (const b of boxes) {
    if (b.role === 'frame' || b.role === 'background') continue
    if (b.box.x < pageBox.x - 0.5 || b.box.y < pageBox.y - 0.5 || b.box.x + b.box.w > pageBox.x + W + 0.5 || b.box.y + b.box.h > pageBox.y + H + 0.5) {
      problems.push({ sectionId: b.sectionId, message: `${b.noteRef} reaches outside the page.` })
    }
    if (b.text && b.fontSize < minText) problems.push({ sectionId: b.sectionId, message: `${b.noteRef} is set at ${b.fontSize}, under the smallest size ${minText}.` })
    if (b.geom?.short) problems.push({ sectionId: b.sectionId, message: `${b.noteRef} is too short to draw exactly (the engine's smallest note is ${MIN_NOTE}).` })
  }
  for (let i = 0; i < texts.length; i += 1) {
    for (let j = i + 1; j < texts.length; j += 1) {
      // Text notes are padded by 7 on each side: their words overlap only past the padding.
      const a = inner(texts[i].box)
      const b = inner(texts[j].box)
      if (overlaps(a, b, 1)) problems.push({ sectionId: texts[i].sectionId, message: `${texts[i].noteRef} and ${texts[j].noteRef} overlap.` })
    }
  }

  const record = {
    v: RECORD_VERSION,
    content,
    styleId,
    layout,
    seed,
    frame: { preset, box: { x: origin.x, y: origin.y, w: W, h: H }, noteId: frameId },
    sections: recordSections,
  }
  const heroPlaced = all.find((p) => p.section.kind === 'hero')
  if (heroPlaced) {
    const panel = ordered.find((n) => n.sectionId === heroPlaced.section.id && n.slot === 'panel')
    if (panel) record.hero = { noteId: panel.id, mode: heroPlaced.section.data?.mode || 'vector' }
  }
  if (Array.isArray(options.prompts)) record.prompts = options.prompts.slice(0, 8)

  const slateChanges = {}
  if (options.background === true) slateChanges.background = backgroundFor(theme, { x: origin.x, y: origin.y, w: W, h: H }, support, degraded)
  if (support.slateRecord) slateChanges[SLATE_KEY] = record
  else degraded.add('slateRecord')
  if (Object.keys(slateChanges).length) operations.push({ kind: 'update_slate', changes: slateChanges })

  const message = `Infographic: ${String(content.title || 'untitled').slice(0, 80)}`
  return { operations, plans: plansOf(operations, message), record, boxes, problems: dedupe(problems), degraded: [...degraded].sort(), theme, frame: { ...frame, x: origin.x, y: origin.y } }
}

const inner = (box) => ({ x: box.x + 7, y: box.y + 7, w: Math.max(0, box.w - 14), h: Math.max(0, box.h - 14) })
const dedupe = (problems) => {
  const seen = new Set()
  return problems.filter((p) => {
    const key = `${p.sectionId || ''}|${p.message}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/** The slate background for a theme: color and gradient colors today; stops, glows, grain once the engine has them. */
export function backgroundFor(theme, page, support, degraded = new Set()) {
  const bg = theme.background || { color: theme.colors.paper }
  const out = { color: bg.color || theme.colors.paper }
  const stops = bg.gradient?.stops || []
  if (stops.length >= 2) {
    out.gradient = { type: bg.gradient.type || 'linear', colors: stops.map((st) => st.color), ...(bg.gradient.type === 'radial' ? {} : { angle: bg.gradient.angle ?? 90 }) }
    if (support.backgroundStops) out.gradient.stops = stops.map((st) => ({ offset: st.offset, color: st.color }))
  }
  if ((bg.glows || []).length) {
    if (support.backgroundGlows) out.glows = bg.glows.slice(0, 4).map((g) => ({ x: r2(page.x + g.x * page.w), y: r2(page.y + g.y * page.h), radius: r2(Math.max(20, g.radius * Math.max(page.w, page.h))), color: g.color, opacity: g.opacity }))
    else degraded.add('backgroundGlows')
  }
  if (bg.grain) {
    if (support.backgroundGrain) out.grain = { opacity: bg.grain.opacity, ...(bg.grain.frequency ? { frequency: bg.grain.frequency } : {}), ...(Number.isInteger(bg.grain.seed) ? { seed: bg.grain.seed } : {}) }
    else degraded.add('backgroundGrain')
  }
  return out
}

/** Operations in plans of at most `per` (the engine's operationsPerPlan). */
export function plansOf(operations, message, per = 50) {
  const plans = []
  for (let i = 0; i < operations.length; i += per) plans.push({ message: i === 0 ? message : `${message} (part ${plans.length + 1})`, operations: operations.slice(i, i + per) })
  return plans
}

/** The default variants: a theme and a layout each. */
const DEFAULT_LAYOUTS = ['grid', 'stack', 'bands']

/** The three variants from one content (DEFAULT_VARIANT_THEMES unless content.variants says). @returns {Array<Compiled & { variantId: string, styleId: string, layout: string }>} */
export function compileVariants(content, options = {}) {
  const asked = Array.isArray(content?.variants) ? content.variants.slice(0, VARIANT_COUNT) : []
  const variants = []
  for (let i = 0; i < VARIANT_COUNT; i += 1) {
    const v = asked[i] || {}
    variants.push({ styleId: v.styleId || DEFAULT_VARIANT_THEMES[i], layout: v.layout || DEFAULT_LAYOUTS[i], why: v.why })
  }
  const seed = Number.isInteger(options.seed) ? options.seed : 1
  return variants.map((v, i) => ({
    ...compile(content, { ...options, styleId: v.styleId, layout: v.layout, seed: seed + i }),
    variantId: String.fromCharCode(65 + i),
    styleId: v.styleId,
    layout: v.layout,
    ...(v.why ? { why: v.why } : {}),
  }))
}

// ─── recompile and reflow ────────────────────────────────────────────

const noteOptions = (node) => node?.options || node || {}
const near = (a, b, tol = 0.6) => Math.abs((Number(a) || 0) - (Number(b) || 0)) <= tol

/** The compile options a record was made with. */
export function optionsOfRecord(record, extra = {}) {
  const prefix = String(record.frame?.noteId || '').replace(/-frame$/, '') || undefined
  return { styleId: record.styleId, layout: record.layout, frame: record.frame?.preset, origin: { x: record.frame?.box?.x || 0, y: record.frame?.box?.y || 0 }, seed: record.seed, prefix, ...extra }
}

/**
 * The operations that bring the slate's infographic notes to `compiled`: new notes added, gone
 * ones deleted, changed ones updated. Hand-placed notes keep where they are: a note whose part says
 * manual, a note in `manual` (ids the canvas saw moved by hand), and a section the person moved
 * as a whole (record.sections[id].offset) moves with its offset.
 */
export function reconcile(compiled, slate, { manual = new Set(), record = null, support = null } = {}) {
  const engine = support || installedSupport()
  const nodes = (slate?.nodes || []).map(noteOptions)
  const byId = new Map(nodes.map((o) => [String(o.id), o]))
  const sections = record?.sections || {}
  const ours = new Set(Object.values(compiled.record.sections).map((s) => s.groupId))
  const frameId = compiled.record.frame.noteId
  const wanted = new Set()
  const operations = []
  for (const op of compiled.operations) {
    if (op.kind !== 'add_nodes') continue
    const id = op.ids[0]
    wanted.add(id)
    // The page and its glows are locked: the engine refuses changes to them, and they never move.
    if (op.style?.locked && byId.has(id)) continue
    const offset = sectionOffset(op, sections, compiled)
    const x = r2(op.x + offset.x)
    const y = r2(op.y + offset.y)
    const have = byId.get(id)
    if (!have) {
      operations.push({ ...op, x, y })
      continue
    }
    const isManual = manual.has(id) || have.sbPart?.manual === true
    const changes = {}
    if (!isManual) {
      if (!near(have.xPos ?? have.x, x)) changes.x = x
      if (!near(have.yPos ?? have.y, y)) changes.y = y
      if (!near(have.width, op.width)) changes.width = op.width
      if (!near(have.height, op.height)) changes.height = op.height
    }
    if ((op.text ?? '') !== String(have.text ?? '')) changes.text = op.text ?? ''
    // A mark's outline is its value: send it whenever its size changed.
    if (op.shape && typeof op.shape === 'object' && (changes.width !== undefined || changes.height !== undefined)) changes.shape = op.shape
    for (const key of ['backgroundColor', 'foregroundColor', 'fontSize', 'fontFamily', 'borderColor']) {
      if (op.style?.[key] !== undefined && String(op.style[key]) !== String(key === 'foregroundColor' ? have.fontColor ?? have.foregroundColor : have[key])) changes[key] = op.style[key]
    }
    for (const key of ['fillGradient', 'elevation', 'fontWeight', 'letterSpacing', 'textTransform']) {
      if (engine[key] && op.style?.[key] !== undefined && JSON.stringify(op.style[key]) !== JSON.stringify(have[key])) changes[key] = op.style[key]
    }
    if (Object.keys(changes).length) operations.push({ kind: 'update_nodes', target: { ids: [id] }, changes })
  }
  // Notes the infographic no longer draws (a bar taken out, a section dropped).
  const gone = nodes.filter((o) => {
    const id = String(o.id)
    if (wanted.has(id) || id === frameId) return false
    const group = /^(.+)--[a-z]+-\d+$/.exec(id)?.[1]
    return group && (ours.has(group) || Object.values(sections).some((sec) => sec.groupId === group))
  }).map((o) => String(o.id))
  if (gone.length) operations.push({ kind: 'delete_nodes', target: { ids: gone } })
  const record2 = { ...compiled.record, sections: Object.fromEntries(Object.entries(compiled.record.sections).map(([id, sec]) => [id, { ...sec, ...(sections[id]?.manual ? { manual: true } : {}), ...(sections[id]?.offset ? { offset: sections[id].offset } : {}) }])) }
  if (engine.slateRecord) operations.push({ kind: 'update_slate', changes: { [SLATE_KEY]: record2 } })
  return { operations, record: record2 }
}

function sectionOffset(op, sections, compiled) {
  const group = op.style?.groupId || /^(.+)--[a-z]+-\d+$/.exec(op.ids[0])?.[1]
  const id = Object.entries(compiled.record.sections).find(([, s]) => s.groupId === group)?.[0]
  const off = id ? sections[id]?.offset : null
  return off ? { x: Number(off.x) || 0, y: Number(off.y) || 0 } : { x: 0, y: 0 }
}

/**
 * Recompile one section after a data change, keeping hand-placed notes (manual) where they are.
 * The whole page is laid out again (a longer label can push the sections below it down: reflow),
 * and only what changed is sent. → operations. options: { manual: Set of note ids, engine }.
 */
export function recompileSection(record, sectionId, slate, options = {}) {
  if (!record?.content) throw new Error('infographics: recompileSection needs the slate\'s record')
  if (sectionId && !record.sections?.[sectionId] && !(record.content.sections || []).some((sec) => sec.id === sectionId)) {
    throw new Error(`infographics: ${sectionId} is not a section of this infographic`)
  }
  const compiled = compile(record.content, optionsOfRecord(record, { engine: options.engine, background: false, prompts: record.prompts }))
  return reconcile(compiled, slate, { manual: options.manual, record, support: options.engine }).operations
}

