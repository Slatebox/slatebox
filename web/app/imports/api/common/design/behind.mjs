// What a drawing paints at a spot: the shape on top there, by the name of its color where it has one. For words that lie on a
// drawing, so new colors keep them readable on what is really behind them and not on a guess. Pure.
import { IDENTITY, matrixOf, numbers, pathRings, times } from './svg-points.mjs'

const PAINTED = new Set(['path', 'rect', 'circle', 'ellipse', 'polygon', 'polyline'])
const GROUPS = new Set(['svg', 'g'])
const ALIGN = { Min: 0, Mid: 0.5, Max: 1 }
/** The spot itself is not known: a gradient, a picture, something cut out. */
export const UNKNOWN = Symbol('unknown')

function ringsOf(name, a) {
  const n = (key) => Number(a[key] ?? 0)
  if (name === 'path') return pathRings(a.d ?? '')
  if (name === 'rect') return [[[n('x'), n('y')], [n('x') + n('width'), n('y')], [n('x') + n('width'), n('y') + n('height')], [n('x'), n('y') + n('height')]]]
  if (name === 'circle' || name === 'ellipse') {
    const rx = name === 'circle' ? n('r') : n('rx'), ry = name === 'circle' ? n('r') : n('ry')
    return [Array.from({ length: 32 }, (_, i) => [n('cx') + Math.cos((i * Math.PI) / 16) * rx, n('cy') + Math.sin((i * Math.PI) / 16) * ry])]
  }
  const all = numbers(a.points)
  return [Array.from({ length: Math.floor(all.length / 2) }, (_, i) => [all[i * 2], all[i * 2 + 1]])]
}
const spans = new WeakMap() // rings → [x0, y0, x1, y1], what they lie within
function spanOf(rings) {
  let span = spans.get(rings)
  if (!span) { span = [Infinity, Infinity, -Infinity, -Infinity]; for (const ring of rings) for (const [x, y] of ring) { if (x < span[0]) span[0] = x; if (y < span[1]) span[1] = y; if (x > span[2]) span[2] = x; if (y > span[3]) span[3] = y } spans.set(rings, span) }
  return span
}
/** Whether a point is inside rings, by the rule the shape fills by. */
function inside(rings, [x, y], evenOdd) {
  const [x0, y0, x1, y1] = spanOf(rings)
  if (x < x0 || x > x1 || y < y0 || y > y1) return false
  let turns = 0, crossed = 0
  for (const ring of rings) for (let i = 0; i < ring.length; i += 1) {
    const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % ring.length]
    if ((ay > y) === (by > y) || x >= ((bx - ax) * (y - ay)) / (by - ay) + ax) continue
    crossed += 1
    turns += by > ay ? 1 : -1
  }
  return evenOdd ? crossed % 2 === 1 : turns !== 0
}
/** A color as the drawing says it: { name, hex } of a color that can change, { hex } of one that stays, or UNKNOWN. */
function paintOf(value, token) {
  if (token) return { name: token, hex: value }
  const named = /^var\(\s*--(?:sb-)?([\w-]+)\s*(?:,([^()]*))?\)$/.exec(value)
  if (named) return { name: named[1], hex: named[2]?.trim() }
  return /^#[0-9a-f]{6}$/i.test(value) ? { hex: value.toLowerCase() } : UNKNOWN
}

/** The shapes of a drawing, the last drawn last: [{ rings, matrix, evenOdd, paint }], or null when it cannot be read. */
export function shapesOf(drawing) {
  const svg = unfaded(drawing)
  const out = [], lines = [], tints = [], stack = [{ at: IDENTITY, fill: '#000000', token: null, rule: null, faint: 1, cut: false, stroke: 'none', pen: null, thick: 1 }]
  let hidden = 0, view = null
  try {
    for (const [, closing, name, rest, own] of String(svg ?? '').matchAll(/<(\/?)([a-zA-Z]+)((?:\s+[\w:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g)) {
      const holds = GROUPS.has(name) || (!PAINTED.has(name) && !own)
      if (closing) { if (GROUPS.has(name)) stack.pop(); else if (hidden && !PAINTED.has(name)) hidden -= 1; continue }
      if (!GROUPS.has(name) && !PAINTED.has(name)) { if (holds) hidden += 1; if (/^(use|image|foreignObject|text)$/i.test(name) && !hidden) return null; continue }
      const a = Object.fromEntries([...rest.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(([, key, one, two]) => [key, one ?? two]))
      if (a.style) for (const [, key, value] of a.style.matchAll(/(?<![\w-])([\w-]+)\s*:\s*([^;]+)/g)) a[key] = value.trim()
      if (name === 'svg' && !view) view = numbers(a.viewBox).length === 4 ? numbers(a.viewBox) : [0, 0, Number(a.width), Number(a.height)]
      const over = stack.at(-1)
      const here = {
        at: a.transform ? times(over.at, matrixOf(a.transform)) : over.at, fill: a.fill ?? over.fill, token: a.fill ? a['data-sb-token-fill'] ?? null : over.token,
        rule: a['fill-rule'] ?? over.rule, faint: over.faint * Number(a.opacity ?? 1) * (a['fill-opacity'] ? Number(a['fill-opacity']) : 1), cut: over.cut || Boolean(a['clip-path'] && a['clip-path'] !== 'none') || Boolean(a.mask), stroke: a.stroke ?? over.stroke, pen: a.stroke ? a['data-sb-token-stroke'] ?? null : over.pen, thick: a['stroke-width'] ? Number(a['stroke-width']) : over.thick,
      }
      if (GROUPS.has(name)) { if (!own) stack.push(here); continue }
      if (!hidden && here.stroke !== 'none' && here.faint >= 0.2) lines.push({ rings: ringsOf(name, a), matrix: here.at, thick: here.thick, color: paintOf(here.stroke, here.pen), closed: !['path', 'polyline'].includes(name) || /z\s*$/i.test(a.d ?? '') })
      if (hidden || here.fill === 'none' || here.faint < 0.05) continue
      // (a breath of color hides nothing and is no ground of its own, but it ends in a line where it is cut)
      if (here.faint < 0.2) { tints.push({ rings: ringsOf(name, a), matrix: here.at, evenOdd: here.rule === 'evenodd', paint: UNKNOWN }); continue }
      out.push({ rings: ringsOf(name, a), matrix: here.at, evenOdd: here.rule === 'evenodd', paint: here.cut || here.faint < 0.85 ? UNKNOWN : paintOf(here.fill, here.token) })
    }
  } catch { return null }
  return view?.every(Number.isFinite) && view[2] > 0 && view[3] > 0 ? { view, shapes: out, lines, tints } : null
}

const read = new Map()
export function drawingOf(svg) {
  if (!read.has(svg)) { if (read.size > 24) read.clear(); read.set(svg, shapesOf(svg)) }
  return read.get(svg)
}
/** Where a drawing's own box lies in the note's: { sx, sy, left, top }. */
export function fitted({ view: [, , vw, vh] }, fit, align, { width, height }) {
  const each = [width / vw, height / vh], same = fit === 'fill' || fit === 'none' || fit === 'stretch' ? null : (fit === 'meet' || fit === 'contain' ? Math.min : Math.max)(...each)
  const [sx, sy] = same ? [same, same] : each
  const [, ax = 'Mid', ay = 'Mid'] = /x(Min|Mid|Max)Y(Min|Mid|Max)/.exec(align) ?? []
  return { sx, sy, left: (width - vw * sx) * ALIGN[ax], top: (height - vh * sy) * ALIGN[ay] }
}
/** Whether a line of a drawing goes through a part of its box ({ x, y, width, height } from the box's own corner). Null when it cannot be read. */
export function linesThrough({ svg, fit = 'meet', align = 'xMidYMid' }, box, at) {
  const drawing = drawingOf(svg)
  if (!drawing || !(box.width > 0) || !(box.height > 0)) return null
  const { sx, sy, left, top } = fitted(drawing, fit, align, box), [vx, vy] = drawing.view
  return drawing.lines.some(({ rings, matrix: [a, b, c, d, e, f], thick, closed }) => {
    const wide = (thick * Math.sqrt(Math.abs(a * d - b * c)) * Math.min(sx, sy)) / 2, [x0, y0, x1, y1] = [at.x - wide, at.y - wide, at.x + at.width + wide, at.y + at.height + wide]
    return rings.some((ring) => {
      const points = ring.map(([x, y]) => [(a * x + c * y + e - vx) * sx + left, (b * x + d * y + f - vy) * sy + top])
      return points.some(([x, y], i) => {
        const [px, py] = i ? points[i - 1] : closed ? points.at(-1) : [x, y], n = Math.max(1, Math.ceil(Math.hypot(x - px, y - py) / Math.max(4, at.height / 3)))
        for (let k = 0; k <= n; k += 1) { const [qx, qy] = [px + ((x - px) * k) / n, py + ((y - py) * k) / n]; if (qx > x0 && qx < x1 && qy > y0 && qy < y1) return true }
        return false
      })
    })
  })
}
/** What a drawing paints at spots of its box ([x, y] from 0 to 1): a paint, UNKNOWN, or null where nothing is drawn. Null when it cannot be read. tints: faint washes of color count, too. */
export function paintsAt({ svg, fit = 'meet', align = 'xMidYMid' }, { width, height }, spots, { tints = false } = {}) {
  const drawing = drawingOf(svg)
  if (!drawing || !(width > 0) || !(height > 0)) return null
  const { view: [vx, vy, vw, vh] } = drawing, shapes = tints ? [...drawing.tints, ...drawing.shapes] : drawing.shapes, { sx, sy, left, top } = fitted(drawing, fit, align, { width, height })
  return spots.map(([px, py]) => {
    const x = (px * width - left) / sx + vx, y = (py * height - top) / sy + vy
    if (x < vx || y < vy || x > vx + vw || y > vy + vh) return null
    for (let i = shapes.length - 1; i >= 0; i -= 1) {
      const { rings, matrix: [a, b, c, d, e, f], evenOdd, paint } = shapes[i], det = a * d - b * c
      if (!det) continue
      if (inside(rings, [(d * (x - e) - c * (y - f)) / det, (a * (y - f) - b * (x - e)) / det], evenOdd)) return paint
    }
    return null
  })
}

/** A drawing cut to a part of its box ([x, y, width, height] of 1): the same drawing, seen through a smaller window. Null when it cannot be read. */
export function cutTo({ svg, fit = 'meet', align = 'xMidYMid' }, { width, height }, [x, y, w, h]) {
  const view = shapesOf(svg)?.view ?? null, all = /<svg\b[^>]*>/.exec(svg)?.[0]
  if (!view || !all || !/\sviewBox="[^"]*"/.test(all) || !/^(?:meet|contain)$/.test(fit)) return null
  const by = Math.min(width / view[2], height / view[3]), [, ax = 'Mid', ay = 'Mid'] = /x(Min|Mid|Max)Y(Min|Mid|Max)/.exec(align) ?? []
  const left = (width - view[2] * by) * ALIGN[ax], top = (height - view[3] * by) * ALIGN[ay]
  const box = [view[0] + (x * width - left) / by, view[1] + (y * height - top) / by, (w * width) / by, (h * height) / by].map((n) => Math.round(n * 100) / 100)
  return svg.replace(all, all.replace(/\sviewBox="[^"]*"/, ` viewBox="${box.join(' ')}"`))
}
const SOFT = /<defs>\s*<linearGradient id="soft-(left|right|top|bottom)-[\w-]+"[\s\S]*?<\/mask>\s*<\/defs>\s*<g mask="url\(#soft-[\w-]+\)">/
/** The sides a drawing was made to grow faint at. */
export const fadedSides = (svg) => [...String(svg ?? '').matchAll(new RegExp(SOFT, 'g'))].map(([, side]) => side)
/** The drawing as it was before it grew faint at a side: whoever sets it anew decides anew. */
export function unfaded(svg) {
  let out = String(svg ?? '')
  while (SOFT.test(out)) out = out.replace(SOFT, '').replace(/<\/g>\s*<\/svg>\s*$/, '</svg>')
  return out
}
/** A drawing that grows faint towards some of its sides ({ right: 0.2 }: over the last fifth), on whatever ground it stands on. Null when it cannot be read. */
export function fadedTo(svg, sides) {
  const all = /<svg\b[^>]*>/.exec(svg)?.[0], [vx, vy, vw, vh] = shapesOf(svg)?.view ?? [], round = (n) => Math.round(n * 100) / 100
  if (!all || !/\sviewBox="[^"]*"/.test(all) || !(vw > 0)) return null
  // (names of their own: a slate may hold the same drawing twice)
  let out = unfaded(svg)
  for (const [side, share] of Object.entries(sides)) {
    const id = `soft-${side}-${[vx, vy, vw, vh].map((n) => Math.abs(Math.round(n * 10)).toString(36)).join('')}-${(svg.match(/<mask id="soft-/g) ?? []).length}`, down = side === 'top' || side === 'bottom', first = side === 'left' || side === 'top'
    const from = first ? share : 1 - share, [x1, x2, y1, y2] = down ? [0, 0, from, first ? 0 : 1] : [from, first ? 0 : 1, 0, 0], at = (x, y) => [round(vx + vw * x), round(vy + vh * y)], [[ax, ay], [bx, by]] = [at(x1, y1), at(x2, y2)]
    const defs = `<defs><linearGradient id="${id}-g" gradientUnits="userSpaceOnUse" x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}"><stop offset="0" stop-color="white"/><stop offset="0.5" stop-color="white" stop-opacity="0.55"/><stop offset="1" stop-color="white" stop-opacity="0"/></linearGradient><mask id="${id}" maskUnits="userSpaceOnUse" x="${round(vx)}" y="${round(vy)}" width="${round(vw)}" height="${round(vh)}"><rect x="${round(vx)}" y="${round(vy)}" width="${round(vw)}" height="${round(vh)}" fill="url(#${id}-g)"/></mask></defs>`
    out = out.replace(all, `${all}${defs}<g mask="url(#${id})">`).replace(/<\/svg>\s*$/, '</g></svg>')
  }
  return out
}
