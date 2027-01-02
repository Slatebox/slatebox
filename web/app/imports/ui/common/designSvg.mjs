// A slate as an SVG for design tools: Export > SVG > For design tools,
// Copy for design tools, and the infographic card's design SVG. Loaded only when one is asked for.
//
// The engine's designTools mode does most of it: no CSS, shadows as plain shapes, arrowheads as plain paths.
// What it leaves, this finishes, on the copy it wrote (never the live canvas):
//   photos    a photo fills its note through a <pattern>, which some tools drop. Here it is an <image>, clipped by
//             a copy of the note's outline, with the note's border drawn over it. Its file is written in, read the way
//             every export reads one (exportPictures.mjs); one that cannot be read is a gray box, and is said.
//   layers    the notes and lines carry no names in that mode, so a tool lists them as "Group 12". Here a
//             note's layer is named by its words, and a line and its arrowheads are one group named by the
//             notes it joins ("Plan to Build").
//   words     a text's place was written with dominant-baseline, which design tools ignore (the words sit
//             too high). Here it is the plain baseline. Letter spacing is written in units, not em.
//   outlines  a note's outline is a small drawing stretched to the note, which some tools place wrong and whose
//             border stretches with it. Here it is written at its real size, its border as wide as the person set.
//   artwork   a drawing on a note is a drawing in a drawing, sized as a share of it (100%). Here it is a plain group
//             of the same size, in the same place, clipped where the note crops it, with what the drawing set on itself
//             (its own clip, mask, filter, turn, opacity). A drawing inside it is the same. The engine's mode leaves
//             every filter out; artwork's own are set aside from it and put back, since the drawing is made with them.
//   shadows   the engine draws one as filled copies of the outline, right behind the note. They stay only behind a note
//             that covers them: a clear or see-through color, a logo on nothing or a photo that leaves part of its note
//             empty would show them as a gray box, so that note's shadow or glow is left out, and it is said.
//             A pencil edge is drawn smooth: the engine takes it for paper grain and would leave the outline out.
//   clutter   boxes nobody can see and empty texts are taken out, so a layer holds what the note shows.
//   fonts     named, never written in: a <style> is what the mode exists to leave out.
// What a design tool cannot keep is said (notes), in plain words, for the card to show.
// Only plain colors, transforms and url(#id) are written, with ids in ASCII wherever one is pointed at.
import { plainXml } from '../../api/common/plain-xml.mjs'
import { plainColor } from '../../api/common/svg-values.mjs'
import { hiddenWords } from './hiddenNotes.mjs'
import { withoutOriginals } from '../../api/common/design/cutout-address.mjs'
import { exportModesReady, forExport, missingPicturesWords, notesOnly, slatePictures, withPictures } from './slatePicture.mjs'

const SVG_NS = 'http://www.w3.org/2000/svg'
const XLINK_NS = 'http://www.w3.org/1999/xlink'
// Plain attribute names (not data-*), so the engine's clean-up of editor attributes leaves them for us.
const LAYER = 'sb-layer'
const LINE = 'sb-line'
const HEADS = 'sb-heads'
const EFFECT = 'sb-effect'
const SHADOWED = 'sb-shadowed' // an outline with a shadow or a glow, and each flat copy of it
const SHADOW = 'sb-shadow' // the copies behind a photo, and on the photo itself: kept if nothing shows through it
const COVERS = 'sb-covers' // on that photo: the box it must fill
const NAME_CHARS = 60

/** What every design SVG loses, whatever is on it. */
export const LINES_NOTE = 'Lines are drawn as paths. They do not follow a note when you move it.'

// ─── Names ─────────────────────────────────────────────────────────────────────────────────────────

/** A layer's name from words: letters, marks, digits and spaces of any language, short, on one line. */
export function layerName(words, fallback = 'Note') {
  const plain = String(words ?? '').replace(/[^\p{L}\p{M}\p{N}.,'_-]+/gu, ' ').trim()
  const cut = [...plain].slice(0, NAME_CHARS).join('').trim()
  return cut || fallback
}

const engineOf = (slate) => slate?.v2 ?? slate
const elementOf = (thing) => {
  const el = thing?.node ?? thing
  return el && typeof el.setAttribute === 'function' ? el : null
}
// (a note given a drawing keeps its old words, which the canvas shows no more: they name nothing)
const wordsOf = (node) => (node?.options?.svgContent ? 'Drawing' : layerName(node?.options?.text, node?.options?.image ? 'Photo' : 'Note'))

/**
 * Mark the live notes and lines with their names, for the moment of the copy. Returns the function that
 * takes every mark off again.
 */
export function markLayers(engine) {
  const marked = []
  const mark = (thing, attrs) => {
    const el = elementOf(thing)
    if (!el) return
    for (const [name, value] of Object.entries(attrs)) {
      el.setAttribute(name, value)
      marked.push([el, name])
    }
  }
  const nodes = engine?.nodes?.allNodes ?? []
  for (const node of nodes) {
    mark(node?.svgGroup, { [LAYER]: wordsOf(node) })
    for (const connection of node?.connector?.getConnections?.() ?? []) {
      const line = connection?.connectable
      const path = elementOf(line?.connector)
      if (!path) continue
      const heads = ['marker-start', 'marker-end'].filter((which) => /^url\(/.test(path.getAttribute(which) || '')).length
      mark(path, { [LINE]: `${wordsOf(connection.source ?? node)} to ${wordsOf(connection.target)}`, [HEADS]: String(heads) })
      mark(line.label, { [LAYER]: `${layerName(line.labelText, 'Line')} label` })
    }
  }
  return () => { for (const [el, name] of marked) el.removeAttribute(name) }
}

/**
 * Artwork's own filters, out of the engine's sight for the moment of the copy (its design mode takes every filter out).
 * Returns { effects, putBack }: the filters by id, for artEffects, and the function that puts the live drawing right again.
 */
export function setEffectsAside(live) {
  const effects = new Map()
  const moved = []
  for (const art of live?.querySelectorAll?.('[data-sb-artwork]') ?? []) {
    for (const el of art.querySelectorAll('[filter]')) {
      const value = el.getAttribute('filter')
      const id = /^url\(\s*["']?#([^"')]+)/.exec(value)?.[1]
      const effect = id && [...art.querySelectorAll('filter')].find((f) => f.getAttribute('id') === id)
      if (!effect) continue
      effects.set(id, effect.cloneNode(true))
      el.setAttribute(EFFECT, id)
      el.removeAttribute('filter')
      moved.push([el, value])
    }
  }
  return { effects, putBack: () => { for (const [el, value] of moved) { el.setAttribute('filter', value); el.removeAttribute(EFFECT) } } }
}

const OUTLINES = 'rect,circle,ellipse,path,polygon,polyline'

/**
 * What the engine's design mode needs told about a note or line, for the moment of the copy:
 *  - a pencil edge is out of its sight: it takes one for paper grain, and takes the outline, line or words it is on away;
 *  - an outline with a shadow or a glow is marked, and so is each flat copy of it the engine draws behind (settleShadows).
 * Returns { pencil, lost, putBack }: whether the picture has a pencil edge (drawn smooth), whether words in it have an
 * effect of their own (left out), and the function that puts the live drawing right again. nodes: the notes in the picture, when not all.
 */
export function setLooksAside(live, nodes = null) {
  const inPicture = nodes && new Set(nodes.map((n) => String(n?.id ?? n)))
  const moved = []
  const marked = []
  let [pencil, lost] = [false, false]
  for (const el of live?.querySelectorAll?.('[filter]') ?? []) {
    if (el.closest('[data-sb-artwork]')) continue
    const value = el.getAttribute('filter')
    const note = el.closest('[data-node-id]')
    const shown = note ? !inPicture || inPicture.has(note.getAttribute('data-node-id')) : !el.hasAttribute('data-export-never')
    if (/^url\(["']?#sb-pencil-filter/.test(value)) {
      moved.push([el, value])
      el.removeAttribute('filter')
      pencil ||= shown
      continue
    }
    // The outline itself, never the small drawing around it: the engine takes one of those out of its copy.
    const outline = el.matches(`${OUTLINES},line`) ? el : el.querySelector(`${OUTLINES},line`)
    if (!outline) lost ||= shown && Boolean(el.textContent.trim())
    else if (!outline.hasAttribute(SHADOWED)) {
      outline.setAttribute(SHADOWED, String(marked.length))
      marked.push(outline)
    }
  }
  return {
    pencil,
    lost,
    putBack: () => {
      for (const [el, value] of moved) el.setAttribute('filter', value)
      for (const el of marked) el.removeAttribute(SHADOWED)
    },
  }
}

/** The filters setEffectsAside kept, back on their artwork, each written once beside the first part it is on. → whether there are any. */
export function artEffects(root, effects) {
  const written = new Set()
  const parts = [...root.querySelectorAll(`[${EFFECT}]`)]
  for (const el of parts) {
    const id = el.getAttribute(EFFECT)
    el.removeAttribute(EFFECT)
    if (!effects?.has(id)) continue
    el.setAttribute('filter', `url(#${id})`)
    if (written.has(id)) continue
    written.add(id)
    const defs = root.ownerDocument.createElementNS(SVG_NS, 'defs')
    defs.appendChild(root.ownerDocument.importNode(effects.get(id), true))
    if (el.localName === 'svg') el.insertBefore(defs, el.firstChild)
    else el.parentNode.insertBefore(defs, el)
  }
  return written.size > 0
}

const uniqueNames = (root) => {
  const taken = new Set([...root.querySelectorAll('[id]')].map((el) => el.getAttribute('id')))
  return (base) => {
    let name = base
    for (let n = 2; taken.has(name); n += 1) name = `${base} ${n}`
    taken.add(name)
    return name
  }
}

/** Each marked note's group named by its words; each line and the arrowheads after it one named group. */
export function nameLayers(root) {
  const free = uniqueNames(root)
  for (const el of [...root.querySelectorAll(`[${LAYER}]`)]) {
    el.setAttribute('id', free(el.getAttribute(LAYER)))
    el.removeAttribute(LAYER)
  }
  for (const path of [...root.querySelectorAll(`[${LINE}]`)]) {
    const name = path.getAttribute(LINE)
    const heads = Number(path.getAttribute(HEADS)) || 0
    path.removeAttribute(LINE)
    path.removeAttribute(HEADS)
    const group = root.ownerDocument.createElementNS(SVG_NS, 'g')
    group.setAttribute('id', free(name))
    path.parentNode.insertBefore(group, path)
    group.appendChild(path)
    // The engine puts a line's arrowheads right after it, each a <g transform="translate(…) …">.
    for (let i = 0; i < heads; i += 1) {
      const next = group.nextElementSibling
      if (next?.localName !== 'g' || !/^translate\(/.test(next.getAttribute('transform') || '')) break
      group.appendChild(next)
    }
  }
}

// ─── Photos ────────────────────────────────────────────────────────────────────────────────────────

const round = (n) => Math.round(n * 1000) / 1000
const numbers = (value) => String(value || '').trim().split(/[\s,]+/).map(Number)
const boxOf = (value) => {
  const [x, y, w, h] = numbers(value)
  return [x, y, w, h].every(Number.isFinite) && w > 0 && h > 0 ? { x, y, w, h } : null
}
const attr = (el, name, fallback = 0) => {
  const value = parseFloat(el.getAttribute(name))
  return Number.isFinite(value) ? value : fallback
}

const SIDE = { Min: 0, Mid: 0.5, Max: 1 }
/** How a viewBox lands on a box (SVG's preserveAspectRatio, its alignment too): x' = x * sx + tx, the same for y. */
export function fitBox(from, to, aspect) {
  let sx = to.w / from.w
  let sy = to.h / from.h
  if (!/^\s*none/.test(aspect || '')) sx = sy = /slice/.test(aspect || '') ? Math.max(sx, sy) : Math.min(sx, sy)
  const [, across = 'Mid', down = 'Mid'] = /x(Min|Mid|Max)Y(Min|Mid|Max)/.exec(aspect || '') ?? []
  return { sx, sy, tx: to.x + (to.w - from.w * sx) * SIDE[across] - from.x * sx, ty: to.y + (to.h - from.h * sy) * SIDE[down] - from.y * sy }
}
const same = { sx: 1, sy: 1, tx: 0, ty: 0 }
const after = (outer, inner) => ({ sx: outer.sx * inner.sx, sy: outer.sy * inner.sy, tx: outer.sx * inner.tx + outer.tx, ty: outer.sy * inner.ty + outer.ty })
const place = (m, b) => ({ x: b.x * m.sx + m.tx, y: b.y * m.sy + m.ty, w: b.w * m.sx, h: b.h * m.sy })
// (a share of a large drawing is a small number: its first digits count, not its first decimals)
const fine = (n) => Number(n.toPrecision(7))
const matrixOf = (m) => `matrix(${fine(m.sx)} 0 0 ${fine(m.sy)} ${round(m.tx)} ${round(m.ty)})`

// A shape's own box, and how its units land on its note's: a note's outline is a path in a small <svg> stretched to
// the note (its viewBox is the outline's bounds), or a plain rect, circle or ellipse in the note's own units.
function shapeBox(shape) {
  const parent = shape.parentNode
  const tag = shape.localName
  let inner = null
  if (tag === 'rect') inner = { x: attr(shape, 'x'), y: attr(shape, 'y'), w: attr(shape, 'width'), h: attr(shape, 'height') }
  if (tag === 'circle') inner = { x: attr(shape, 'cx') - attr(shape, 'r'), y: attr(shape, 'cy') - attr(shape, 'r'), w: 2 * attr(shape, 'r'), h: 2 * attr(shape, 'r') }
  if (tag === 'ellipse') inner = { x: attr(shape, 'cx') - attr(shape, 'rx'), y: attr(shape, 'cy') - attr(shape, 'ry'), w: 2 * attr(shape, 'rx'), h: 2 * attr(shape, 'ry') }
  const stretched = parent?.localName === 'svg' ? boxOf(parent.getAttribute('viewBox')) : null
  if (stretched) {
    const outer = { x: attr(parent, 'x'), y: attr(parent, 'y'), w: attr(parent, 'width'), h: attr(parent, 'height') }
    if (!(outer.w > 0 && outer.h > 0)) return null
    return { box: inner ?? stretched, map: fitBox(stretched, outer, parent.getAttribute('preserveAspectRatio')), before: parent }
  }
  return inner && inner.w > 0 && inner.h > 0 ? { box: inner, map: same, before: shape } : null
}

// What a drawing hands down to everything in it, so its group must too.
const INHERITED = new Set(['fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray', 'stroke-dashoffset', 'opacity', 'color', 'visibility', 'display', 'clip-rule', 'mask', 'paint-order'])
// What a drawing does to itself as a whole: its group does it too.
const ITS_OWN = ['transform', 'clip-path', 'filter']

// ─── Outlines at their real size ───────────────────────────────────────────────────────────────────

// What each path letter's numbers are: x, y, or an arc's radii, turn and flags.
const PATH_ARGS = { M: 'xy', L: 'xy', T: 'xy', H: 'x', V: 'y', C: 'xyxyxy', S: 'xyxy', Q: 'xyxy', A: 'whrffxy', Z: '' }
const NUMBER = /[\s,]*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/y
const FLAG = /[\s,]*([01])/y

/** Path data stretched by a fitBox map, or null for one it cannot write again (a turned arc, or words it can't read). */
export function pathAtSize(d, { sx, sy, tx, ty }) {
  const out = []
  let at = 0
  const read = (kind) => {
    kind.lastIndex = at
    const m = kind.exec(d)
    if (!m) return null
    at = kind.lastIndex
    return Number(m[1])
  }
  const even = Math.abs(sx - sy) < 1e-9
  while (/\S/.test(d.slice(at))) {
    const letter = /[\s,]*([a-zA-Z])/y
    letter.lastIndex = at
    const command = letter.exec(d)?.[1]
    const args = PATH_ARGS[command?.toUpperCase()]
    if (args === undefined || (!out.length && command.toUpperCase() !== 'M')) return null
    at = letter.lastIndex
    if (!args) { out.push(command); continue }
    // A small letter's numbers are steps from the last point (the path's first is a place all the same).
    let steps = command !== command.toUpperCase() && out.length > 0
    let first = true
    do {
      const numbers = []
      for (const kind of args) {
        const n = read(kind === 'f' ? FLAG : NUMBER)
        if (n === null) return null
        if (kind === 'r' && n % 180 !== 0 && !even) return null
        if (kind === 'x') numbers.push(round(n * sx + (steps ? 0 : tx)))
        else if (kind === 'y') numbers.push(round(n * sy + (steps ? 0 : ty)))
        else numbers.push(kind === 'w' ? round(n * sx) : kind === 'h' ? round(n * sy) : n)
      }
      out.push(`${first ? command : ''}${numbers.join(' ')}`)
      first = false
      steps = command !== command.toUpperCase()
      NUMBER.lastIndex = at
    } while (NUMBER.test(d))
  }
  return out.length ? out.join(' ') : null
}

/** A shape written again at a fitBox map's size, its border's width left alone. False when it is a kind that can't be. */
function atSize(shape, map) {
  if (shape.hasAttribute('transform')) return false
  const number = (name, value) => shape.setAttribute(name, String(round(value)))
  if (shape.localName === 'path') {
    const d = pathAtSize(shape.getAttribute('d') || '', map)
    if (!d) return false
    shape.setAttribute('d', d)
    return true
  }
  if (shape.localName === 'rect') {
    const at = place(map, { x: attr(shape, 'x'), y: attr(shape, 'y'), w: attr(shape, 'width'), h: attr(shape, 'height') })
    const [rx, ry] = [attr(shape, 'rx', attr(shape, 'ry')), attr(shape, 'ry', attr(shape, 'rx'))]
    for (const [name, value] of [['x', at.x], ['y', at.y], ['width', at.w], ['height', at.h]]) number(name, value)
    if (rx || ry) { number('rx', rx * map.sx); number('ry', ry * map.sy) }
    return true
  }
  if (shape.localName === 'circle' && Math.abs(map.sx - map.sy) < 1e-9) {
    for (const [name, value] of [['cx', attr(shape, 'cx') * map.sx + map.tx], ['cy', attr(shape, 'cy') * map.sy + map.ty], ['r', attr(shape, 'r') * map.sx]]) number(name, value)
    return true
  }
  if (shape.localName === 'ellipse') {
    for (const [name, value] of [['cx', attr(shape, 'cx') * map.sx + map.tx], ['cy', attr(shape, 'cy') * map.sy + map.ty], ['rx', attr(shape, 'rx') * map.sx], ['ry', attr(shape, 'ry') * map.sy]]) number(name, value)
    return true
  }
  return false
}

// ─── Artwork ───────────────────────────────────────────────────────────────────────────────────────

const ACROSS = new Set(['x', 'width', 'cx', 'rx', 'fx', 'x1', 'x2'])
const DOWN = new Set(['y', 'height', 'cy', 'ry', 'fy', 'y1', 'y2'])
const BOTH = new Set(['r', 'fr'])
const LINE_SIZES = ['stroke-width', 'stroke-dasharray', 'stroke-dashoffset']
const SHARE = /(-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)%/gi
// What measures itself against the shape it paints unless it says otherwise: its shares are not of the drawing.
const OWN_UNITS = { linearGradient: 'gradientUnits', radialGradient: 'gradientUnits', pattern: 'patternUnits', mask: 'maskUnits', filter: 'filterUnits' }

// A line's width as a share is of the drawing the line is in: for one set on a drawing itself, of that drawing's own units.
function plainLines(el, view) {
  if (!view) return
  for (const name of LINE_SIZES) {
    const value = el.getAttribute(name)
    if (value?.includes('%')) el.setAttribute(name, value.replace(SHARE, (_, share) => String(fine((Number(share) / 100) * Math.hypot(view.w, view.h) / Math.SQRT2))))
  }
}

const viewOf = (svg) => boxOf(svg.getAttribute('viewBox')) ?? boxOf(['x', 'y', 'width', 'height'].map((name) => (/%/.test(svg.getAttribute(name) || '') ? NaN : attr(svg, name))).join(' '))

function plainShare(el, view) {
  const units = OWN_UNITS[el.localName]
  if (units && el.getAttribute(units) !== 'userSpaceOnUse') return false
  let found = false
  for (const { name, value } of [...el.attributes]) {
    if (!value.includes('%')) continue
    const whole = ACROSS.has(name) ? view.w : DOWN.has(name) ? view.h : BOTH.has(name) ? Math.hypot(view.w, view.h) / Math.SQRT2 : null
    if (whole === null) continue
    el.setAttribute(name, value.replace(SHARE, (_, share) => String(round((Number(share) / 100) * whole))))
    found = true
  }
  return found
}

/**
 * Every size a drawing inside the drawing gives as a share (100%), in plain units of the drawing it is a share of: once
 * it is a group, a share would be of the whole slate. Returns the inner drawings sized that way (a note's artwork),
 * which their note crops. One in a drawing of no known size is left as it is.
 */
export function plainShares(root) {
  const cropped = new Set()
  const walk = (el, view, inside) => {
    for (const child of el.children) {
      let at = view
      if (child.localName === 'svg') {
        for (const name of ['width', 'height']) if (!child.hasAttribute(name)) child.setAttribute(name, '100%')
        if (view && plainShare(child, view)) cropped.add(child)
        at = viewOf(child)
        plainLines(child, at)
        walk(child, at, true)
        continue
      }
      if (inside && view) { plainShare(child, view); plainLines(child, view) }
      if (child.localName === 'pattern' && child.hasAttribute('viewBox')) at = boxOf(child.getAttribute('viewBox')) ?? view
      // (what a clip, a mask or a pattern holds may be in shares of the shape too, as numbers from 0 to 1: left alone)
      walk(child, at, inside)
    }
  }
  walk(root, viewOf(root), false)
  return cropped
}

/** Each drawing inside the drawing in place: a lone outline at its real size, artwork cropped as its note crops it, anything else in a plain moved and sized group. */
export function plainOutlines(root) {
  const doc = root.ownerDocument
  const cropped = plainShares(root)
  for (const art of [...cropped]) {
    // A drawing inside the art shows nothing past its own edge either, and nothing of art that is turned or blurred
    // lies past its note's.
    for (const inner of art.querySelectorAll('svg')) cropped.add(inner)
    if (art.parentNode?.localName === 'svg' && art.parentNode !== root && (art.hasAttribute('transform') || art.hasAttribute('filter'))) cropped.add(art.parentNode)
  }
  let defs = null
  let crops = 0
  for (const inner of [...root.querySelectorAll('svg')].reverse()) {
    const sizes = ['x', 'y', 'width', 'height'].map((name) => inner.getAttribute(name) || '')
    if (sizes.some((size) => size.includes('%'))) continue
    const from = boxOf(inner.getAttribute('viewBox'))
    const to = { x: attr(inner, 'x'), y: attr(inner, 'y'), w: attr(inner, 'width'), h: attr(inner, 'height') }
    if (from && !(to.w > 0 && to.h > 0)) continue
    const map = from ? fitBox(from, to, inner.getAttribute('preserveAspectRatio')) : { ...same, tx: to.x, ty: to.y }
    const [only] = inner.children
    // (a line in artwork grows with the artwork; a note's border keeps the width the person set)
    if (!cropped.has(inner) && inner.children.length === 1 && !['mask', ...ITS_OWN].some((name) => inner.hasAttribute(name)) && atSize(only, map)) {
      only.removeAttribute('vector-effect')
      for (const { name, value } of [...inner.attributes]) {
        if (name === 'opacity') only.setAttribute(name, String(round(Number(value) * attr(only, name, 1))))
        else if (INHERITED.has(name) && !only.hasAttribute(name)) only.setAttribute(name, value)
      }
      inner.parentNode.replaceChild(only, inner)
      continue
    }
    const group = doc.createElementNS(SVG_NS, 'g')
    for (const { name, value } of [...inner.attributes]) if (INHERITED.has(name) || ITS_OWN.includes(name)) group.setAttribute(name, value)
    const placed = [inner.getAttribute('transform'), matrixOf(map) === matrixOf(same) ? '' : matrixOf(map)].filter(Boolean).join(' ')
    if (placed) group.setAttribute('transform', placed)
    if (!cropped.has(inner)) {
      group.append(...inner.childNodes)
      inner.parentNode.replaceChild(group, inner)
      continue
    }
    // The crop comes before the drawing's own clip and filter (a blur softens the edge it cut), all in the drawing's units.
    let held = group
    if (group.hasAttribute('clip-path') || group.hasAttribute('filter')) {
      held = doc.createElementNS(SVG_NS, 'g')
      group.appendChild(held)
    }
    held.append(...inner.childNodes)
    crops += 1
    const id = `sb-crop-${crops}`
    const clip = doc.createElementNS(SVG_NS, 'clipPath')
    clip.setAttribute('id', id)
    const edge = doc.createElementNS(SVG_NS, 'rect')
    for (const [name, value] of [['x', (to.x - map.tx) / map.sx], ['y', (to.y - map.ty) / map.sy], ['width', to.w / map.sx], ['height', to.h / map.sy]]) edge.setAttribute(name, String(fine(value)))
    clip.appendChild(edge)
    if (!defs) {
      defs = doc.createElementNS(SVG_NS, 'defs')
      root.insertBefore(defs, root.firstChild)
    }
    defs.appendChild(clip)
    held.setAttribute('clip-path', `url(#${id})`)
    inner.parentNode.replaceChild(group, inner)
  }
}

const GEOMETRY = ['d', 'x', 'y', 'width', 'height', 'rx', 'ry', 'r', 'cx', 'cy', 'points']
const hrefOf = (image) => image.getAttribute('href') || image.getAttributeNS(XLINK_NS, 'href') || image.getAttribute('xlink:href') || ''

// A pattern a design tool drops, as one color: the first one painted in it.
const flatColor = (pattern) => {
  for (const el of pattern.querySelectorAll('*')) for (const name of ['fill', 'stroke']) {
    const color = el.getAttribute(name)
    if (color && color.trim() !== 'none' && plainColor(color)) return color
  }
  return 'none'
}

/**
 * Every photo a note is filled with, as an <image> clipped to the note's outline; a pattern drawn in artwork as one plain
 * color. Returns { missed, flat, photos }: how many photos could not be placed, how many patterns are flat now, and each
 * placed photo by its outline: { image, box }, box being the outline's own in the image's units.
 */
export function photosAsImages(root) {
  const doc = root.ownerDocument
  const byId = new Map([...root.querySelectorAll('pattern')].map((p) => [p.getAttribute('id'), p]))
  const photos = new Map()
  let missed = 0
  let flat = 0
  let count = 0
  let defs = null
  for (const shape of [...root.querySelectorAll('[fill]')]) {
    const pattern = byId.get(/^url\(\s*["']?#([^"')]+)/.exec(shape.getAttribute('fill'))?.[1])
    if (!pattern) continue
    const picture = pattern.querySelector('image')
    if (!picture) {
      flat += 1
      shape.setAttribute('fill', plainColor(flatColor(pattern), 'none'))
      continue
    }
    const href = picture && hrefOf(picture)
    const units = boxOf(pattern.getAttribute('viewBox'))
    const at = shapeBox(shape)
    shape.setAttribute('fill', 'none')
    if (!href || !units || !at) {
      missed += 1
      continue
    }
    const map = after(at.map, fitBox(units, at.box, pattern.getAttribute('preserveAspectRatio')))
    const drawn = { x: attr(picture, 'x'), y: attr(picture, 'y'), w: attr(picture, 'width', units.w), h: attr(picture, 'height', units.h) }
    const image = doc.createElementNS(SVG_NS, 'image')
    const even = Math.abs(map.sx - map.sy) <= Math.max(map.sx, map.sy) * 0.002
    const to = even ? place(map, drawn) : drawn
    for (const [name, value] of [['x', to.x], ['y', to.y], ['width', to.w], ['height', to.h]]) image.setAttribute(name, String(round(value)))
    if (!even) image.setAttribute('transform', matrixOf(map))
    image.setAttribute('preserveAspectRatio', picture.getAttribute('preserveAspectRatio') || 'xMidYMid meet')
    image.setAttribute('href', href)
    const box = place(at.map, at.box)
    photos.set(shape, { image, box: even ? box : { x: (box.x - map.tx) / map.sx, y: (box.y - map.ty) / map.sy, w: box.w / map.sx, h: box.h / map.sy } })
    if (shape.hasAttribute('opacity')) image.setAttribute('opacity', shape.getAttribute('opacity'))
    count += 1
    const id = `sb-photo-${count}`
    const clip = doc.createElementNS(SVG_NS, 'clipPath')
    clip.setAttribute('id', id)
    const outline = doc.createElementNS(SVG_NS, shape.localName)
    for (const name of GEOMETRY) if (shape.hasAttribute(name)) outline.setAttribute(name, shape.getAttribute(name))
    if (shape.hasAttribute('fill-rule')) outline.setAttribute('clip-rule', shape.getAttribute('fill-rule'))
    if (at.map !== same && !atSize(outline, at.map)) outline.setAttribute('transform', matrixOf(at.map))
    clip.appendChild(outline)
    if (!defs) {
      defs = doc.createElementNS(SVG_NS, 'defs')
      root.insertBefore(defs, root.firstChild)
    }
    defs.appendChild(clip)
    const holder = doc.createElementNS(SVG_NS, 'g')
    holder.setAttribute('clip-path', `url(#${id})`)
    holder.appendChild(image)
    // Under the outline, whose border stays whole on top of the photo.
    at.before.parentNode.insertBefore(holder, at.before)
  }
  root.querySelectorAll('pattern').forEach((p) => p.remove())
  return { missed, flat, photos }
}

// ─── Words ─────────────────────────────────────────────────────────────────────────────────────────

const inherited = (el, name) => {
  for (let at = el; at?.getAttribute; at = at.parentNode) if (at.hasAttribute(name)) return at.getAttribute(name)
  return null
}

// A font's height above and below its baseline at a size, as the browser measures it (its dominant-baseline is worked
// out from the same two numbers); a common font's where nothing can be measured.
function measurer() {
  let ink = null
  try { ink = globalThis.document?.createElement?.('canvas')?.getContext?.('2d') ?? null } catch { ink = null }
  return ({ family, size, weight, style }) => {
    if (ink) {
      ink.font = `${style || 'normal'} ${weight || 400} ${size}px ${family || 'sans-serif'}`
      const m = ink.measureText('Hg')
      if (m?.fontBoundingBoxAscent > 0) return { ascent: m.fontBoundingBoxAscent, descent: m.fontBoundingBoxDescent || 0 }
    }
    return { ascent: size * 0.93, descent: size * 0.24 }
  }
}

/** How far below the written y a text's baseline is, for the dominant-baseline it was drawn with. */
export const baselineDrop = (kind, { ascent, descent }) => {
  if (kind === 'central' || kind === 'middle') return (ascent - descent) / 2
  if (kind === 'hanging' || kind === 'text-before-edge') return kind === 'hanging' ? ascent * 0.8 : ascent
  return 0
}

/**
 * Each text's y as its plain baseline, and its letter spacing in units: nothing left for a tool to work out. An empty
 * line's <tspan> goes: the canvas moves nothing for it, so its step down is not left for a tool to count.
 */
export function plainText(root, measure = measurer()) {
  for (const text of root.querySelectorAll('text')) {
    for (const line of [...text.querySelectorAll('tspan')].reverse()) if (!line.textContent) line.remove()
    const size = parseFloat(inherited(text, 'font-size') ?? text.querySelector('[font-size]')?.getAttribute('font-size')) || 16
    const kind = inherited(text, 'dominant-baseline')
    if (kind) {
      const dropOf = (el) => baselineDrop(kind, measure({ family: inherited(el, 'font-family'), size: parseFloat(inherited(el, 'font-size')) || size, weight: inherited(el, 'font-weight'), style: inherited(el, 'font-style') }))
      let last = dropOf(text)
      text.setAttribute('y', String(round(attr(text, 'y') + last)))
      // Each line sits by its own font: a small line under a large one is not as far below its y.
      for (const line of text.querySelectorAll('tspan')) {
        const drop = dropOf(line)
        if (line.hasAttribute('y')) line.setAttribute('y', String(round(attr(line, 'y') + drop)))
        else if (Math.abs(drop - last) > 0.001) line.setAttribute('dy', String(round(attr(line, 'dy') + drop - last)))
        last = drop
      }
    }
    for (const el of [text, ...text.querySelectorAll('tspan')]) {
      const em = /^(-?[\d.]+)em$/.exec(el.getAttribute('letter-spacing') || '')
      if (em) el.setAttribute('letter-spacing', String(round(Number(em[1]) * size)))
    }
  }
  root.querySelectorAll('[dominant-baseline]').forEach((el) => el.removeAttribute('dominant-baseline'))
}

// ─── Shadows ───────────────────────────────────────────────────────────────────────────────────────

/** How much of what is behind a color it covers, from 0 (nothing) to 1 (all): its own see-through part. */
export function alphaOf(color) {
  const text = String(color ?? '').trim().toLowerCase()
  if (!text || text === 'none' || text === 'transparent') return 0
  const hex = /^#(?:[0-9a-f]{3}([0-9a-f])|[0-9a-f]{6}([0-9a-f]{2}))$/.exec(text)
  if (hex) return parseInt(hex[1] ? hex[1] + hex[1] : hex[2], 16) / 255
  const parts = /^[a-z]+\(([^)]*)\)/.exec(text)?.[1].split(/[\s,/]+/).filter(Boolean) ?? []
  if (parts.length < 4 || !/^(rgb|hsl)a?\(/.test(text)) return 1
  const last = parseFloat(parts.at(-1)) / (parts.at(-1).endsWith('%') ? 100 : 1)
  return Number.isFinite(last) ? Math.min(1, Math.max(0, last)) : 1
}

const styled = (el, name) => el.getAttribute(name) ?? (new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`, 'i').exec(el.getAttribute('style') || '')?.[1].trim() || null)

// The least and the most a fill or a stroke covers anywhere: [0, 0] is not painted, [1, 1] hides all that is behind it.
function coverOf(root, el, name) {
  const paint = inherited(el, name) ?? (name === 'fill' ? '#000' : 'none')
  const more = parseFloat(inherited(el, `${name}-opacity`) ?? 1)
  const own = Number.isFinite(more) ? Math.min(1, Math.max(0, more)) : 1
  const id = /^\s*url\(\s*["']?#([^"')]+)/.exec(paint)?.[1]
  if (!id) return [alphaOf(paint) * own, alphaOf(paint) * own]
  const stops = [...([...root.querySelectorAll('linearGradient,radialGradient')].find((g) => g.getAttribute('id') === id)?.querySelectorAll('stop') ?? [])]
    .map((stop) => alphaOf(styled(stop, 'stop-color') ?? '#000') * (parseFloat(styled(stop, 'stop-opacity') ?? 1)) * own)
  // (a gradient that is not here to be read may be see-through)
  return stops.length ? [Math.min(...stops), Math.max(...stops)] : [0, own]
}

/**
 * The engine draws a shadow or a glow as filled copies of the outline, right behind it. They look right only where nothing
 * shows through the note: behind a clear or see-through one they are a gray box. So a note keeps them when what it draws
 * covers its whole outline, and loses them when it does not. What a photo covers is known once its file is here
 * (photoShadows), so its copies are marked for then. photos: photosAsImages's. Returns { bare, lost }: whether a note that
 * can be seen lost its shadow, and whether one has another effect, which the engine leaves out.
 */
export function settleShadows(root, photos = new Map()) {
  const parts = new Map()
  for (const el of root.querySelectorAll(`[${SHADOWED}]`)) {
    const of = el.getAttribute(SHADOWED)
    el.removeAttribute(SHADOWED)
    parts.set(of, [...(parts.get(of) ?? []), el])
  }
  let [bare, lost] = [false, false]
  // An outline stands alone in a small drawing stretched to its note, or by itself.
  const whole = (outline) => (outline.parentNode.localName === 'svg' && outline.parentNode !== root && outline.parentNode.children.length === 1 ? whole(outline.parentNode) : outline)
  for (const [of, all] of parts) {
    const outline = all.pop() // (each copy is drawn before it)
    const end = whole(outline).parentNode
    let opacity = 1
    for (let at = outline; at !== end; at = at.parentNode) opacity *= attr(at, 'opacity', 1)
    const photo = photos.get(outline)
    const fill = coverOf(root, outline, 'fill')
    const border = attr(outline, 'stroke-width', 1) > 0 ? coverOf(root, outline, 'stroke')[1] : 0
    const seen = opacity > 0 && Boolean(photo || fill[1] > 0 || border > 0)
    if (!all.length) { lost ||= seen; continue }
    // A layer of a shadow is a copy in a moved group; a glow is a copy alone.
    const copies = all.map(whole).map((copy) => (/^translate\(/.test(copy.parentNode.getAttribute('transform') || '') && copy.parentNode.children.length === 1 ? copy.parentNode : copy))
    if (photo && opacity >= 1) {
      for (const copy of copies) {
        const group = root.ownerDocument.createElementNS(SVG_NS, 'g')
        group.setAttribute(SHADOW, of)
        copy.parentNode.insertBefore(group, copy)
        group.appendChild(copy)
      }
      photo.image.setAttribute(SHADOW, of)
      photo.image.setAttribute(COVERS, [photo.box.x, photo.box.y, photo.box.w, photo.box.h].map(round).join(' '))
    } else if (fill[0] < 1 || opacity < 1) {
      copies.forEach((copy) => copy.remove())
      bare ||= seen
    }
  }
  return { bare, lost }
}

/** A picture's size, and whether nothing in it is see-through. */
async function lookAt(href) {
  const image = new globalThis.Image()
  image.src = href
  await image.decode()
  const { naturalWidth: width, naturalHeight: height } = image
  if (/^data:image\/jpe?g/i.test(href)) return { width, height, solid: true }
  const scale = Math.min(1, 1024 / Math.max(width, height))
  const canvas = globalThis.document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const ink = canvas.getContext('2d')
  ink.drawImage(image, 0, 0, canvas.width, canvas.height)
  const { data } = ink.getImageData(0, 0, canvas.width, canvas.height)
  for (let i = 3; i < data.length; i += 4) if (data[i] < 250) return { width, height, solid: false }
  return { width, height, solid: true }
}

/** Whether a photo fills the box it is marked with: a whole photo in a note of another shape leaves two sides empty. */
function covers(image, { width, height }) {
  const [x, y, w, h] = numbers(image.getAttribute(COVERS))
  const drawn = { x: attr(image, 'x'), y: attr(image, 'y'), w: attr(image, 'width'), h: attr(image, 'height') }
  const aspect = image.getAttribute('preserveAspectRatio')
  const at = /slice|none/.test(aspect || '') ? drawn : place(fitBox({ x: 0, y: 0, w: width, h: height }, drawn, aspect), { x: 0, y: 0, w: width, h: height })
  const near = Math.max(w, h) / 200
  return at.x <= x + near && at.y <= y + near && at.x + at.w >= x + w - near && at.y + at.h >= y + h - near
}

/** The shadows behind photos, now that the photos are in the file: → { svg, bare, shadows } (shadows: any that are drawn). */
export async function photoShadows(svg, { look = lookAt, Parser = globalThis.DOMParser, Serializer = globalThis.XMLSerializer } = {}) {
  const root = new Parser().parseFromString(svg.replace(/^<\?xml[^>]*>\s*/, ''), 'image/svg+xml').documentElement
  const looked = new Map()
  let bare = false
  for (const image of root.querySelectorAll(`image[${SHADOW}]`)) {
    const href = hrefOf(image)
    if (!looked.has(href)) looked.set(href, await look(href).catch(() => null))
    const photo = looked.get(href)
    const kept = photo?.solid && photo.width > 0 && photo.height > 0 && covers(image, photo)
    bare ||= !kept
    for (const group of root.querySelectorAll(`g[${SHADOW}="${image.getAttribute(SHADOW)}"]`)) {
      if (kept) group.replaceWith(...group.childNodes)
      else group.remove()
    }
    image.removeAttribute(SHADOW)
    image.removeAttribute(COVERS)
  }
  return { svg: `<?xml version="1.0" encoding="UTF-8"?>\n${new Serializer().serializeToString(root)}`, bare, shadows: hasShadows(root) }
}

// The engine's flat copies of an outline, one for each layer of its shadow.
const hasShadows = (root) => Boolean(root.querySelector('[stroke-linejoin="round"][stroke-opacity][fill-opacity]'))

// ─── Leftovers ─────────────────────────────────────────────────────────────────────────────────────

/** What nobody can see: a note's empty hit box, a photo's empty text, a group with nothing in it; and the editor's own attributes. */
export function dropUnseen(root) {
  for (const box of [...root.querySelectorAll('rect[fill-opacity="0"]')]) {
    if (!box.closest('defs') && (!box.hasAttribute('stroke') || attr(box, 'stroke-width', 1) === 0)) box.remove()
  }
  for (const text of [...root.querySelectorAll('text')]) if (!text.textContent.trim()) text.remove()
  for (const group of [...root.querySelectorAll('g')].reverse()) if (!group.children.length) group.remove()
  for (const el of root.querySelectorAll('*')) for (const name of ['connectortype', 'rel', 'pointer-events']) el.removeAttribute(name)
}

/** Definitions nothing points at (the colors of notes that were not selected) are taken out, and the ids SVG.js made up. */
export function dropUnused(root) {
  for (let round = 0; round < 4; round += 1) {
    const used = new Set()
    for (const el of [root, ...root.querySelectorAll('*')]) {
      for (const { name, value } of el.attributes) {
        for (const m of value.matchAll(/url\(\s*["']?#([^"')]+)/g)) used.add(m[1])
        if ((name === 'href' || name === 'xlink:href') && value[0] === '#') used.add(value.slice(1))
      }
    }
    const spare = [...root.querySelectorAll('defs > *')].filter((el) => !el.hasAttribute('id') || !used.has(el.getAttribute('id')))
    if (!spare.length) {
      root.querySelectorAll('[id^="Svgjs"]').forEach((el) => { if (!used.has(el.getAttribute('id'))) el.removeAttribute('id') })
      break
    }
    spare.forEach((el) => el.remove())
  }
  root.querySelectorAll('defs').forEach((el) => { if (!el.children.length) el.remove() })
}

// ─── Photos every tool reads ───────────────────────────────────────────────────────────────────────

const DATA_PICTURE = /^data:([^;,]*)([^,]*),/i
const MOST_SIDE = 3000

/** A JPEG's turn from its EXIF (1 is upright): a phone stores a photo sideways and says so there; not every tool looks. */
export function jpegTurn(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  try {
    for (let at = 2; view.getUint8(at) === 0xff && view.getUint8(at + 1) !== 0xda; at += 2 + view.getUint16(at + 2)) {
      if (view.getUint8(at + 1) !== 0xe1 || view.getUint32(at + 4) !== 0x45786966) continue
      const tiff = at + 10
      const little = view.getUint16(tiff) === 0x4949
      const dir = tiff + view.getUint32(tiff + 4, little)
      for (let i = 0; i < view.getUint16(dir, little); i += 1) {
        if (view.getUint16(dir + 2 + i * 12, little) === 0x0112) return view.getUint16(dir + 10 + i * 12, little)
      }
    }
  } catch { /* cut short: as it is */ }
  return 1
}

// PNG and upright JPEG are read by every design tool; WebP, GIF and SVG pictures are not.
function readEverywhere(href) {
  const [head, type, how] = DATA_PICTURE.exec(href)
  if (/^image\/png$/i.test(type)) return true
  if (!/^image\/jpe?g$/i.test(type) || !/base64/i.test(how)) return false
  try {
    // (EXIF comes first in the file)
    const code = href.slice(head.length, head.length + 174764).replace(/[^A-Za-z0-9+/]/g, '')
    const start = atob(code.slice(0, code.length - (code.length % 4)))
    return jpegTurn(Uint8Array.from(start, (c) => c.charCodeAt(0))) <= 1
  } catch {
    return true
  }
}

/** A picture drawn again as the browser shows it: a JPEG for a photo with nothing see-through, else a PNG. */
async function redrawPicture(href, { width, height }) {
  const image = new globalThis.Image()
  image.src = href
  await image.decode()
  const drawing = /^data:image\/svg/i.test(href)
  const [w, h] = [image.naturalWidth || width, image.naturalHeight || height]
  // An SVG is drawn for the size it is shown at, twice as sharp.
  const scale = Math.min(MOST_SIDE / Math.max(w, h), drawing ? Math.max(1, (2 * Math.max(width / w, height / h)) || 1) : 1)
  const canvas = globalThis.document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(w * scale))
  canvas.height = Math.max(1, Math.round(h * scale))
  const ink = canvas.getContext('2d')
  ink.drawImage(image, 0, 0, canvas.width, canvas.height)
  if (!drawing && !/^data:image\/gif/i.test(href)) {
    const { data } = ink.getImageData(0, 0, canvas.width, canvas.height)
    let solid = true
    for (let i = 3; solid && i < data.length; i += 4) solid = data[i] === 255
    if (solid) return canvas.toDataURL('image/jpeg', 0.92)
  }
  return canvas.toDataURL('image/png')
}

/** The SVG with each picture inside it in a format every tool reads → { svg, odd }: odd, how many stayed as they were. */
export async function picturesForAll(svg, { redraw = redrawPicture, Parser = globalThis.DOMParser, Serializer = globalThis.XMLSerializer } = {}) {
  if (!/data:image\/(?!png)/i.test(svg)) return { svg, odd: 0 }
  const root = new Parser().parseFromString(svg.replace(/^<\?xml[^>]*>\s*/, ''), 'image/svg+xml').documentElement
  const wanted = [...root.querySelectorAll('image')].filter((el) => DATA_PICTURE.test(hrefOf(el)) && !readEverywhere(hrefOf(el)))
  if (!wanted.length) return { svg, odd: 0 }
  const made = new Map()
  let odd = 0
  for (const el of wanted) {
    const href = hrefOf(el)
    // One photo on many notes is drawn once; one at a time, so a slate of large photos never holds them all.
    if (!made.has(href)) made.set(href, await redraw(href, { width: attr(el, 'width'), height: attr(el, 'height') }).catch(() => null))
    const next = made.get(href)
    if (!next || !/^data:image\/(png|jpeg)/.test(next)) { odd += 1; continue }
    el.removeAttributeNS(XLINK_NS, 'href')
    el.removeAttribute('xlink:href')
    el.setAttribute('href', next)
  }
  return { svg: `<?xml version="1.0" encoding="UTF-8"?>\n${new Serializer().serializeToString(root)}`, odd }
}

// ─── The file ──────────────────────────────────────────────────────────────────────────────────────

/** The engine's notes about the file in words for the card: which fonts it names and what changed shape. */
export function plainNotes(warnings = [], { missed = 0, flat: patterns = 0, gray = 0, odd = 0, lines = false, shadows = false, bare = false, lost = false, pencil = false, effects = false } = {}) {
  const out = []
  const flat = 'Shadows and glows are drawn as plain see-through shapes.'
  for (const said of warnings) {
    const fonts = /the tool needs: (.+)\.$/.exec(said)
    if (fonts) {
      const names = [...new Set(fonts[1].split(', ').map((face) => face.replace(/ \d{3}( italic)?$/, '')))]
      out.push(`Fonts are named, not included: ${names.join(', ')}. A tool without ${names.length === 1 ? 'it' : 'one of them'} uses another.`)
    } else if (/drawn as flat shapes/.test(said)) out.push(flat)
    else if (/grain/i.test(said)) out.push('Paper grain is left out.')
    else if (/^Tabular figures/.test(said)) out.push('Lined-up numbers are left to the font.')
    else if (/web page part/.test(said)) out.push('Embedded web pages are left out.')
    else if (/line end/.test(said)) out.push('Some arrowheads could not be drawn and are left out.')
    else if (/^Blend modes/.test(said)) out.push('Blending between layers is left out.')
  }
  if (shadows) out.push(flat)
  if (bare) out.push('Notes you can see through, even in part, have no shadow or glow.')
  if (lost) out.push('Some effects on notes and words are left out.')
  if (pencil) out.push('Pencil edges are drawn smooth.')
  if (effects) out.push('Blurs and other effects in artwork are included. Some tools leave them out.')
  if (patterns) out.push('Patterned fills are drawn in one color.')
  if (missed) out.push(missed === 1 ? 'One photo could not be placed and is left out.' : `${missed} photos could not be placed and are left out.`)
  if (gray) out.push(missingPicturesWords(gray))
  if (odd) out.push(odd === 1 ? 'One picture is of a kind that some tools leave out.' : `${odd} pictures are of a kind that some tools leave out.`)
  if (lines) out.push(LINES_NOTE)
  return [...new Set(out)]
}

/** The engine's design SVG text, finished: → { svg, missed, flat, lines, shadows, bare, lost, waiting, effects }. waiting:
 * there are shadows behind photos (photoShadows). effects: the artwork's own, set aside. */
export function finishDesignSvg(svg, { Parser = globalThis.DOMParser, Serializer = globalThis.XMLSerializer, measure, effects: aside } = {}) {
  const root = new Parser().parseFromString(plainXml(svg).replace(/^<\?xml[^>]*>\s*/, ''), 'image/svg+xml').documentElement
  if (root?.localName !== 'svg') throw new Error('The SVG could not be drawn.')
  const lines = Boolean(root.querySelector(`[${LINE}]`))
  nameLayers(root)
  const effects = artEffects(root, aside)
  const { missed, flat, photos } = photosAsImages(root)
  const { bare, lost } = settleShadows(root, photos)
  const shadows = hasShadows(root)
  plainOutlines(root)
  plainText(root, measure)
  dropUnseen(root)
  dropUnused(root)
  return { svg: `<?xml version="1.0" encoding="UTF-8"?>\n${new Serializer().serializeToString(root)}`, missed, flat, lines, shadows, bare, lost, waiting: Boolean(root.querySelector(`[${SHADOW}]`)), effects }
}

// A photo is written in with this many of its pixels for each unit of its note: sharp when the design is made larger.
const PHOTO_SCALE = 4

/**
 * The slate as an SVG a design tool can edit. opts are the engine's Slate.svg options (nodes, frame,
 * noBackground); wait: slatePictures's, for who waits for it. → { svg, notes }: notes say what the file changes or leaves out.
 */
export async function designSvg(slate, { wait = null, ...opts } = {}, { engineModule, redraw, look, pictures = slatePictures({ wait }) } = {}) {
  const engine = engineOf(slate)
  // (first, and said in plain words where they do not come: slatePicture.mjs)
  await exportModesReady({ mode: 'designTools' }, engineModule && { load: () => engineModule.loadExportModes })
  const module = engineModule ?? await import('slateboxjs').then((m) => m.ExportModule ?? m)
  let effects = null
  let looks = null
  // The marks go on and off inside the one synchronous copy.
  const report = forExport(() => {
    const unmark = markLayers(engine)
    const aside = setEffectsAside(engine.canvas?.node)
    looks = setLooksAside(engine.canvas?.node, opts.nodes)
    effects = aside.effects
    try {
      return module.exportSVGReport(engine, { ...opts, mode: 'designTools' })
    } finally {
      looks.putBack()
      aside.putBack()
      unmark()
    }
  }, { slate: engine, nodes: notesOnly(opts), shown: { clear: opts.noBackground } })
  if (!report?.svg) throw new Error('This slate has nothing to export yet.')
  const made = finishDesignSvg(report.svg, { effects })
  const whole = await withPictures(withoutOriginals(made.svg), engine, { scale: PHOTO_SCALE, pictures })
  const { svg, odd } = await picturesForAll(whole, { ...(redraw && { redraw }) })
  const behind = made.waiting ? await photoShadows(svg, { ...(look && { look }) }) : { svg, bare: false, shadows: made.shadows }
  // (what the engine says of shadows and other effects is of all it drew: said here of what is left)
  const said = report.warnings.filter((words) => !/drawn as flat shapes/.test(words))
  return {
    svg: behind.svg,
    notes: [plainNotes(said, { missed: made.missed, flat: made.flat, gray: pictures.missing, odd, lines: made.lines, shadows: behind.shadows, bare: made.bare || behind.bare, lost: made.lost || looks.lost, pencil: looks.pencil, effects: made.effects }), hiddenWords(engine, opts.nodes)].flat().filter(Boolean),
  }
}
