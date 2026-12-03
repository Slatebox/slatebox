// Drawing helpers for the illustration kit (owner AppB, A3). Scenes and spot items are built from
// these at module load into plain SVG strings that pass the engine's artwork sanitizer as written:
// only ARTWORK_ELEMENTS, no style or class attributes, no text, references only as #id and
// url(#id). Recolorable parts carry data-sb-token-fill, -stroke or -stop slots (kit/tokens.mjs),
// with the token's default color written beside the slot so the markup reads right on its own.
//
// The bake-off recipe: a 3-stop sky, a radial glow behind the light, layered gradient hills,
// contact shadows under every object, a glare stroke on glossy parts, and about 40 shapes a scene.
import { KIT_DEFAULTS } from './tokens.mjs'

const round = (n) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10))
const isToken = (name) => Object.hasOwn(KIT_DEFAULTS, name)

/** A token's default color, or the literal color itself. */
export const colorOf = (ref) => (isToken(ref) ? KIT_DEFAULTS[ref] : ref)

const attrs = (map) => Object.entries(map)
  .filter(([, v]) => v !== undefined && v !== null && v !== false)
  .map(([k, v]) => ` ${k}="${typeof v === 'number' ? round(v) : v}"`)
  .join('')

/** One element. children: a string, an array of strings, or nothing (self-closing). */
export function el(tag, map = {}, children) {
  const inner = Array.isArray(children) ? children.flat(Infinity).join('') : children
  return inner ? `<${tag}${attrs(map)}>${inner}</${tag}>` : `<${tag}${attrs(map)}/>`
}

/** Fill attributes for a token (recolorable) or a literal color. */
export const fill = (ref, opacity) => ({ fill: colorOf(ref), 'data-sb-token-fill': isToken(ref) ? ref : null, 'fill-opacity': opacity })
/** Stroke attributes for a token or a literal color. */
export const stroke = (ref, width, extra = {}) => ({ fill: 'none', stroke: colorOf(ref), 'data-sb-token-stroke': isToken(ref) ? ref : null, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...extra })

const stopEl = ([offset, ref, opacity]) => el('stop', { offset, 'stop-color': colorOf(ref), 'stop-opacity': opacity, 'data-sb-token-stop': isToken(ref) ? ref : null })

/** A linear gradient; stops: [offset, token or color, opacity?]; dir: [x1, y1, x2, y2] in the box. */
export const linear = (id, stops, dir = [0, 0, 0, 1]) => el('linearGradient', { id, x1: dir[0], y1: dir[1], x2: dir[2], y2: dir[3] }, stops.map(stopEl))
/** A radial gradient in the box (cx, cy, r as fractions). */
export const radial = (id, stops, cx = 0.5, cy = 0.5, r = 0.5) => el('radialGradient', { id, cx, cy, r }, stops.map(stopEl))
/** A blur filter (soft glows and contact shadows). */
export const blur = (id, deviation) => el('filter', { id, x: '-50%', y: '-50%', width: '200%', height: '200%' }, el('feGaussianBlur', { stdDeviation: deviation }))

export const rect = (x, y, w, h, map = {}) => el('rect', { x, y, width: w, height: h, ...map })
export const circle = (cx, cy, r, map = {}) => el('circle', { cx, cy, r, ...map })
export const ellipse = (cx, cy, rx, ry, map = {}) => el('ellipse', { cx, cy, rx, ry, ...map })
export const path = (d, map = {}) => el('path', { d, ...map })
export const line = (x1, y1, x2, y2, map = {}) => el('line', { x1, y1, x2, y2, ...map })
export const group = (map, children) => el('g', map, children)

/**
 * The one fixed dark the kit shades with (contact shadows, the deep side of a body). Never a
 * token: a piece may use at most 16 tokens (engine ARTWORK_LIMITS.maxTokens), so depth comes from
 * this dark under or over a token color rather than from a second "deep" token per color.
 */
export const SHADE = '#141833'

/** A soft contact shadow under an object resting at (cx, y). */
export const contactShadow = (cx, y, rx, ry = rx * 0.16, opacity = 0.22, filterId = 'soft') =>
  ellipse(cx, y, rx, ry, { fill: SHADE, 'fill-opacity': opacity, filter: `url(#${filterId})` })

/** A body gradient: the token, fading toward dir's end so the dark copy under it shows (toned). */
export const tone = (id, token, dir = [0, 0, 0, 1], depth = 0.72) => linear(id, [[0, token], [1, token, depth]], dir)

/** A shape with depth: make(attrs) drawn in SHADE, then in the gradient gradId over it. */
export const toned = (make, gradId) => make({ fill: SHADE }) + make({ fill: `url(#${gradId})` })

/** A shape in a token, darkened by k (the token, then SHADE at k over it). */
export const deep = (make, token, k = 0.3) => make(fill(token)) + make({ fill: SHADE, 'fill-opacity': k })

/** A glare streak: a thin, rounded white highlight along a glossy edge. */
export const glare = (d, width = 4, opacity = 0.45) => path(d, { fill: 'none', stroke: '#FFFFFF', 'stroke-opacity': opacity, 'stroke-width': width, 'stroke-linecap': 'round' })

/** A rounded-rectangle path. */
export function roundRect(x, y, w, h, r) {
  const q = Math.min(r, w / 2, h / 2)
  return `M${round(x + q)} ${round(y)}H${round(x + w - q)}A${round(q)} ${round(q)} 0 0 1 ${round(x + w)} ${round(y + q)}V${round(y + h - q)}A${round(q)} ${round(q)} 0 0 1 ${round(x + w - q)} ${round(y + h)}H${round(x + q)}A${round(q)} ${round(q)} 0 0 1 ${round(x)} ${round(y + h - q)}V${round(y + q)}A${round(q)} ${round(q)} 0 0 1 ${round(x + q)} ${round(y)}Z`
}

/** A pie slice from angle a0 to a1 (degrees, 0 = up, clockwise). */
export function slice(cx, cy, r, a0, a1) {
  const pt = (a) => [cx + r * Math.sin((a * Math.PI) / 180), cy - r * Math.cos((a * Math.PI) / 180)]
  const [x0, y0] = pt(a0)
  const [x1, y1] = pt(a1)
  return `M${round(cx)} ${round(cy)}L${round(x0)} ${round(y0)}A${round(r)} ${round(r)} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${round(x1)} ${round(y1)}Z`
}

/** A gear outline with n teeth (outer radius ro, root radius ri) and a hole of radius rh. */
export function gear(cx, cy, ro, ri, n, rh) {
  const pts = []
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * Math.PI * 2
    const step = (Math.PI * 2) / n
    for (const [t, r] of [[0, ri], [0.12, ro], [0.38, ro], [0.5, ri]]) {
      const ang = a + t * step * 2 - step * 0.25
      pts.push(`${round(cx + r * Math.cos(ang))} ${round(cy + r * Math.sin(ang))}`)
    }
  }
  const hole = `M${round(cx + rh)} ${round(cy)}A${round(rh)} ${round(rh)} 0 1 0 ${round(cx - rh)} ${round(cy)}A${round(rh)} ${round(rh)} 0 1 0 ${round(cx + rh)} ${round(cy)}Z`
  return `M${pts.join('L')}Z${hole}`
}

/** A five-point star. */
export function star(cx, cy, ro, ri) {
  const pts = []
  for (let i = 0; i < 10; i += 1) {
    const r = i % 2 ? ri : ro
    const a = (i * Math.PI) / 5 - Math.PI / 2
    pts.push(`${round(cx + r * Math.cos(a))} ${round(cy + r * Math.sin(a))}`)
  }
  return `M${pts.join('L')}Z`
}

/** A puffy cloud resting on a baseline: x, y = left end of the base, w = width. */
export function cloud(x, y, w) {
  const h = w * 0.34
  return `M${round(x)} ${round(y)}H${round(x + w)}A${round(h * 0.42)} ${round(h * 0.42)} 0 0 0 ${round(x + w * 0.82)} ${round(y - h * 0.5)}A${round(h * 0.62)} ${round(h * 0.62)} 0 0 0 ${round(x + w * 0.5)} ${round(y - h * 0.78)}A${round(h * 0.5)} ${round(h * 0.5)} 0 0 0 ${round(x + w * 0.24)} ${round(y - h * 0.5)}A${round(h * 0.4)} ${round(h * 0.4)} 0 0 0 ${round(x)} ${round(y)}Z`
}

/** A person's head and shoulders (a video tile, a meeting): skin and hair are their own colors. */
export function bust(cx, top, size, { skin, hair, shirt, hairStyle = 'short' }) {
  const head = size * 0.22
  const hy = top + head + size * 0.06
  const parts = []
  parts.push(path(`M${round(cx - size * 0.36)} ${round(top + size)}C${round(cx - size * 0.36)} ${round(top + size * 0.62)} ${round(cx - size * 0.2)} ${round(top + size * 0.52)} ${round(cx)} ${round(top + size * 0.52)}C${round(cx + size * 0.2)} ${round(top + size * 0.52)} ${round(cx + size * 0.36)} ${round(top + size * 0.62)} ${round(cx + size * 0.36)} ${round(top + size)}Z`, fill(shirt)))
  if (hairStyle === 'long') parts.push(path(`M${round(cx - head * 1.15)} ${round(hy + head * 1.5)}C${round(cx - head * 1.3)} ${round(hy - head * 1.4)} ${round(cx + head * 1.3)} ${round(hy - head * 1.4)} ${round(cx + head * 1.15)} ${round(hy + head * 1.5)}Z`, { fill: hair }))
  parts.push(circle(cx, hy, head, { fill: skin }))
  if (hairStyle === 'short' || hairStyle === 'long') parts.push(path(`M${round(cx - head)} ${round(hy - head * 0.05)}A${round(head)} ${round(head)} 0 0 1 ${round(cx + head)} ${round(hy - head * 0.05)}C${round(cx + head * 0.4)} ${round(hy - head * 0.45)} ${round(cx - head * 0.4)} ${round(hy - head * 0.45)} ${round(cx - head)} ${round(hy - head * 0.05)}Z`, { fill: hair }))
  if (hairStyle === 'bun') {
    parts.push(circle(cx, hy - head * 1.05, head * 0.42, { fill: hair }))
    parts.push(path(`M${round(cx - head)} ${round(hy - head * 0.1)}A${round(head)} ${round(head)} 0 0 1 ${round(cx + head)} ${round(hy - head * 0.1)}Z`, { fill: hair }))
  }
  return parts.join('')
}

/** People keep their own tones whatever the theme (never tokens). */
export const SKIN = Object.freeze(['#F2C7A5', '#C68B62', '#8D5A3B', '#E8B48F', '#5E3A26'])
export const HAIR = Object.freeze(['#2B2118', '#4A3426', '#1C1A1E', '#7A4B2A', '#C9A26B'])

/** The root element: viewBox only (the note sizes it). */
export const svg = (w, h, title, defs, body) => el('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: `0 0 ${w} ${h}` }, [el('title', {}, title), el('defs', {}, defs), body])
