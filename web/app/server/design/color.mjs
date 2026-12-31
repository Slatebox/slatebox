// Colors for a design: read, compared, and made lighter or darker until words read on them. Code changes how light a
// color is, never its hue, and never a color the person gave. Pure.

const HEX = /^#([0-9a-f]{6}|[0-9a-f]{3})$/i
/** "#abc" or "#aabbcc" → "#aabbcc", else null. */
export function hexOf(value) {
  const found = HEX.exec(String(value ?? '').trim())
  if (!found) return null
  const six = found[1].length === 3 ? [...found[1]].map((c) => c + c).join('') : found[1]
  return `#${six.toLowerCase()}`
}
export const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
export const toHex = (rgb) => `#${rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`

const linear = (v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }
const luminanceOf = ([r, g, b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
/** Contrast between two colors ([r, g, b] or hex), 1 to 21. */
export function contrast(a, b) {
  const [x, y] = [a, b].map((c) => luminanceOf(typeof c === 'string' ? rgbOf(c) : c)).sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

export function hslOf(hex) {
  const [r, g, b] = rgbOf(hex).map((v) => v / 255)
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2
  const h = d === 0 ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return { h: h * 60, s: d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1)), l, c: d }
}
export function fromHsl({ h, s, l }) {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x]
  return toHex([r, g, b].map((v) => (v + m) * 255))
}

/** How far apart two colors look (redmean, about 0 to 765). */
export function distance(a, b) {
  const [x, y] = [a, b].map((c) => (typeof c === 'string' ? rgbOf(c) : c))
  const mean = (x[0] + y[0]) / 2, [r, g, u] = x.map((v, i) => v - y[i])
  return Math.sqrt((2 + mean / 256) * r * r + 4 * g * g + (2 + (255 - mean) / 256) * u * u)
}

/**
 * Whether a thing in one color is seen on another at a glance. Two dark colors need to be further apart than two light ones: black
 * on dark green is nearly nothing on a phone and on paper, tan on cream is plain. Not the rule for words (contrast).
 */
export function standsOut(a, b) {
  const [x, y] = [a, b].map((c) => (typeof c === 'string' ? rgbOf(c) : c)), far = distance(x, y), light = contrast(x, y)
  const dark = Math.max(luminanceOf(x), luminanceOf(y)) < 0.16
  return dark ? light >= 2.2 || far >= 190 : light >= 1.5 || far >= 110
}
/** A color this much lighter (or darker), its hue kept: a whole drawing moved together keeps its light and dark sides. */
export const lifted = (hex, by) => { const { h, s, l } = hslOf(hex); return fromHsl({ h, s, l: Math.min(0.97, Math.max(0.03, l + by)) }) }

/**
 * Two colors that can't be words and what is behind them, whatever the numbers say: lilac on teal and red on green shimmer (two strong
 * hues, about as light as each other), brown on brown sinks (one hue twice). A color that is nearly white, gray or black quarrels with none.
 */
export function quarrels(a, b) {
  const [x, y] = [hslOf(a), hslOf(b)], turn = Math.abs(x.h - y.h), apart = Math.min(turn, 360 - turn), light = contrast(a, b)
  const pale = ({ c, l }) => c < 0.16 || l > 0.9 || l < 0.1
  if (pale(x) || pale(y)) return false
  return apart < 40 ? light < 6 : light < 5.5
}

/** The same hue, lighter or darker, a named step: what "main-dark" and "main-light" are. */
export function shade(hex, how) {
  const { h, s, l } = hslOf(hex)
  // (the shadow on a white or a cream thing is a little grayer, never the orange its hue is when it is deep)
  if (how === 'dark' && l > 0.82) return fromHsl({ h, s: s * 0.45, l: l * 0.86 })
  if (how === 'dark') return fromHsl({ h, s: Math.min(1, s * 1.05), l: Math.max(0.05, l > 0.3 ? l * 0.68 : l * 0.55) })
  return fromHsl({ h, s, l: Math.min(0.96, l + (1 - l) * 0.38) })
}

/** `color` at the nearest lightness that reads on every one of `behind` at `least`, its hue kept; null when none does. */
export function readable(color, behind, least = 4.5) {
  const all = Array.isArray(behind) ? behind : [behind]
  const ok = (hex) => all.every((back) => contrast(hex, back) >= least)
  if (ok(color)) return color
  const { h, s, l } = hslOf(color)
  for (let step = 0.02; step <= 1; step += 0.02) {
    const near = [l - step, l + step].filter((value) => value >= 0.02 && value <= 0.99).map((value) => fromHsl({ h, s, l: value })).filter(ok)
    if (near.length) return near[0]
  }
  return null
}
