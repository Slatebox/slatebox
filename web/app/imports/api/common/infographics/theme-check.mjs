// Infographic theme check (owner AppB, A2; docs/infographics-contract.md §4).
//
// checkTheme(theme) answers every way a theme could make an infographic unreadable or
// unexportable, as { path, message } problems (empty when it passes):
//   - WCAG AA for every text and background pair the compiler draws (TEXT_PAIRS below): 4.5:1,
//     or 3:1 for large text (24px and over, or weight 700 and over at 18.66px and over);
//   - 2 to 4 accents;
//   - fonts from THEME_FONTS only, at a weight public/fonts serves (FONT_FACES), so the canvas
//     never fakes a weight and the export subsetter has a file for every face it embeds.
//
// TEXT_PAIRS is the compiler's side of the deal (AppA): it draws text only in these colors on
// these fills. A new pairing goes here first, so the check covers it before any theme ships it.
//
// Pure: no Meteor, no engine import. Shared by the browser, the server and the node tests.
import { THEME_FONTS } from './contract.mjs'

/**
 * The faces public/fonts/fonts.css serves, per family (scripts/infographic-themes.test.mjs keeps
 * this equal to the stylesheet). Manrope is one variable face, 200 to 800.
 */
export const FONT_FACES = Object.freeze({
  Inter: Object.freeze([400, 500, 600, 700, 800, 900]),
  Manrope: Object.freeze([200, 300, 400, 500, 600, 700, 800]),
  Fraunces: Object.freeze([400, 600, 700, 800]),
  'Space Grotesk': Object.freeze([400, 500, 700]),
  Lora: Object.freeze([400, 500, 600, 700]),
  Anton: Object.freeze([400]),
  'IBM Plex Mono': Object.freeze([400, 700]),
})

// ─── Color math (WCAG 2.2 relative luminance) ────────────────────────

const HEX = /^#[0-9a-fA-F]{6}$/

export function hexToRgb(hex) {
  if (!HEX.test(String(hex || ''))) return null
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

const rgbToHex = (rgb) => `#${rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`

const channel = (v) => {
  const c = v / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

export function luminance(hex) {
  const rgb = hexToRgb(hex)
  if (!rgb) return null
  return 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2])
}

/** WCAG contrast ratio of two #rrggbb colors (1 to 21), or null when either is not a color. */
export function contrastRatio(a, b) {
  const la = luminance(a)
  const lb = luminance(b)
  if (la === null || lb === null) return null
  const [hi, lo] = la > lb ? [la, lb] : [lb, la]
  return (hi + 0.05) / (lo + 0.05)
}

/** color laid over base at opacity (0 to 1). */
export function blend(color, base, opacity) {
  const c = hexToRgb(color)
  const b = hexToRgb(base)
  if (!c || !b) return null
  return rgbToHex(c.map((v, i) => v * opacity + b[i] * (1 - opacity)))
}

/** WCAG large text: 24px and over, or bold (700+) at 18.66px (14pt) and over. */
export const isLargeText = (style) => Number(style?.size) >= 24 || (Number(style?.weight) >= 700 && Number(style?.size) >= 18.66)

/** The AA minimum for a type style: 3 for large text, 4.5 otherwise. */
export const minimumContrast = (style) => (isLargeText(style) ? 3 : 4.5)

/**
 * The text color the compiler draws on a filled mark (an icon badge digit, a step number, a pill):
 * whichever of the theme's ink, onAnchor and paper reads best on it.
 */
export function textOnFill(theme, fill) {
  const candidates = [theme?.colors?.ink, theme?.colors?.onAnchor, theme?.colors?.paper].filter((c) => HEX.test(String(c || '')))
  let best = null
  let bestRatio = 0
  for (const color of candidates) {
    const ratio = contrastRatio(color, fill) || 0
    if (ratio > bestRatio) [best, bestRatio] = [color, ratio]
  }
  return best
}

/**
 * Every background text may sit on outside a card: the paper, the background color, each gradient
 * stop, and each glow at its center (its color laid over the background at its opacity).
 */
export function textSurfaces(theme) {
  const colors = theme?.colors || {}
  const background = theme?.background || {}
  const base = background.color || colors.paper
  const out = []
  const add = (path, color) => { if (HEX.test(String(color || ''))) out.push({ path, color }) }
  add('colors.paper', colors.paper)
  add('background.color', background.color)
  ;(background.gradient?.stops || []).forEach((stop, i) => add(`background.gradient.stops.${i}`, stop?.color))
  ;(background.glows || []).forEach((glow, i) => add(`background.glows.${i}`, blend(glow?.color, base, Number(glow?.opacity) || 0)))
  return out
}

/**
 * The text/background pairs the compiler draws: [type style, text color, where].
 *   text color: a colors key, 'accents' (each accent), or 'onFill' (textOnFill on each fill).
 *   where: 'surfaces' (textSurfaces), 'card' (card.fill), 'anchor' (colors.anchor), 'accents'.
 */
export const TEXT_PAIRS = Object.freeze([
  ['display', 'ink', 'surfaces'],
  ['h2', 'ink', 'surfaces'],
  ['h2', 'ink', 'card'],
  ['body', 'inkMuted', 'surfaces'],
  ['body', 'inkMuted', 'card'],
  ['caption', 'inkMuted', 'surfaces'],
  ['caption', 'inkMuted', 'card'],
  ['item', 'ink', 'card'],
  ['item', 'ink', 'surfaces'],
  ['stat', 'ink', 'card'],
  ['stat', 'ink', 'surfaces'],
  // Section kickers take the section's accent ("WORK MODEL" in coral).
  ['kicker', 'accents', 'card'],
  ['kicker', 'accents', 'surfaces'],
  // The kicker pill, callout band and footer band.
  ['kicker', 'onAnchor', 'anchor'],
  ['h2', 'onAnchor', 'anchor'],
  ['body', 'onAnchor', 'anchor'],
  // Step numbers and badge digits on an accent fill.
  ['item', 'onFill', 'accents'],
  ['item', 'onFill', 'anchor'],
])

const TYPE_KEYS = ['display', 'h2', 'kicker', 'item', 'body', 'caption', 'stat']

/** → Array<{ path: string, message: string }> (empty when the theme passes). */
export function checkTheme(theme) {
  const problems = []
  const fail = (path, message) => problems.push({ path, message })
  if (!theme || typeof theme !== 'object') return [{ path: '', message: 'A theme is an object.' }]
  const colors = theme.colors || {}
  const type = theme.type || {}

  // Structure the rest relies on.
  for (const key of ['paper', 'ink', 'inkMuted', 'anchor', 'onAnchor']) {
    if (!HEX.test(String(colors[key] || ''))) fail(`colors.${key}`, `colors.${key} must be a #rrggbb color.`)
  }
  if (!HEX.test(String(theme.card?.fill || ''))) fail('card.fill', 'card.fill must be a #rrggbb color.')
  const accents = Array.isArray(colors.accents) ? colors.accents : []
  if (accents.length < 2 || accents.length > 4) fail('colors.accents', `A theme has 2 to 4 accents (this one has ${accents.length}).`)
  accents.forEach((c, i) => { if (!HEX.test(String(c || ''))) fail(`colors.accents.${i}`, 'Each accent must be a #rrggbb color.') })
  const series = Array.isArray(colors.series) ? colors.series : []
  if (series.length < 3 || series.length > 8) fail('colors.series', `A theme has 3 to 8 series colors (this one has ${series.length}).`)

  // Fonts: a THEME_FONTS family, at a weight that is served.
  for (const key of TYPE_KEYS) {
    const style = type[key]
    if (!style) { fail(`type.${key}`, `The type scale needs a ${key} style.`); continue }
    if (!Object.hasOwn(THEME_FONTS, style.family)) {
      fail(`type.${key}.family`, `${style.family} is not a theme font (${Object.keys(THEME_FONTS).join(', ')}).`)
      continue
    }
    const faces = FONT_FACES[style.family] || []
    if (!faces.includes(Number(style.weight))) fail(`type.${key}.weight`, `${style.family} is served at ${faces.join(', ')}, not ${style.weight}.`)
  }
  if (problems.length) return problems

  // Contrast.
  const surfaces = textSurfaces(theme)
  const wheres = {
    surfaces: () => surfaces,
    card: () => [{ path: 'card.fill', color: theme.card.fill }],
    anchor: () => [{ path: 'colors.anchor', color: colors.anchor }],
    accents: () => accents.map((color, i) => ({ path: `colors.accents.${i}`, color })),
  }
  for (const [styleKey, ink, where] of TEXT_PAIRS) {
    const style = type[styleKey]
    const need = minimumContrast(style)
    for (const bg of wheres[where]()) {
      const inks = ink === 'accents'
        ? accents.map((color, i) => ({ path: `colors.accents.${i}`, color }))
        : ink === 'onFill'
          ? [{ path: 'text on the fill', color: textOnFill(theme, bg.color) }]
          : [{ path: `colors.${ink}`, color: colors[ink] }]
      for (const fg of inks) {
        const ratio = contrastRatio(fg.color, bg.color)
        if (ratio === null || ratio + 1e-9 < need) {
          fail(`${fg.path} on ${bg.path}`, `${styleKey} text ${fg.color} on ${bg.color} is ${ratio === null ? 'not a color pair' : `${ratio.toFixed(2)}:1`}; it needs ${need}:1.`)
        }
      }
    }
  }
  return problems
}
