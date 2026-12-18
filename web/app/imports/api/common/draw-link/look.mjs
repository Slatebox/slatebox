// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// How a diagram opened from a link looks (/draw, draw-link/slate.mjs). Mermaid says what is joined to what; this says
// what each part is, so no part is a plain rectangle:
//   - a step with a role (`db[Orders]:::database`, any key of architecture/roles.mjs ROLE_LOOKS), a cylinder, a C4 or
//     architecture-beta element: that role's shape, colors and icon, as Living architecture draws it
//   - a box naming a product Slatebox carries a mark for (Stripe, MongoDB) or a cloud service (Amazon S3, Cloud Run):
//     that product's own mark in place of the role's icon
//   - any other flowchart step by its Mermaid shape: a decision, a start or an end, a step, each with its own color
//   - a mind map's ideas in their branch's color; a table or class in blue with its name in bold; a state in blue
// The diagram's own classDef and style always win. Plain data in, plain data out: the model is changed before it is
// laid out (so the layout has room for the icons), and the icons are added where the notes landed.
import { ROLE_LOOKS, roleIcon, roleShape } from '../architecture/roles.mjs'
import { fixedWidth, iconSpot, noteRoom, wordsOffset } from '../architecture/geometry.mjs'
import { cloudServiceOf } from '../architecture-look.mjs'
import { vendorIcon, vendorPhoto } from '../vendor-icons/index.mjs'
import { creditLegend, creditOperations } from '../vendor-icons/legend.mjs'
import { cardEdge, DARK_TEXT } from '../note-look.mjs'
import { MARKS } from './marks.mjs'

const FONT = 20
const TABLES = new Set(['er', 'class'])
const TABLE = { backgroundColor: '#eef4fe', borderColor: '#3b6fb6', foregroundColor: DARK_TEXT, borderWidth: 2 }
const STATE = '#dcebfd'
const DRAWN = new Set(['flowchart', 'c4', 'architecture'])

// A flowchart's steps with no role, by their Mermaid shape. First and last: a start or an end by where it sits.
const PLAIN = {
  first: { shape: 'ellipse', fill: '#d3f0dc' },
  last: { shape: 'ellipse', fill: '#e6e0fa' },
  decision: { shape: 'diamond', fill: '#fdeaa8' },
  data: { shape: 'parallelogram', fill: '#ffe3c9' },
  prepare: { shape: 'hexagon', fill: '#d5f1f0' },
  step: { shape: 'roundedrectangle', fill: '#dcebfd' },
}
const PLAIN_OF_SHAPE = { diamond: 'decision', lean_right: 'data', lean_left: 'data', trapezoid: 'data', inv_trapezoid: 'data', hexagon: 'prepare' }
const ROUND_ENDS = new Set(['stadium', 'circle', 'doublecircle'])

// A mind map's middle, then its branches, each idea lighter the further out it is.
const ROOT_LOOK = { fill: '#1e3a8a', color: '#ffffff' }
const BRANCHES = ['#bfe0ff', '#c5ecc9', '#ffd9b3', '#e0d3fb', '#fbd0e3', '#fdeaa8', '#bdebe8', '#ffd0cb']
const lighter = (hex, by) => `#${hex.slice(1).match(/../g).map((h) => Math.round(parseInt(h, 16) + (255 - parseInt(h, 16)) * by).toString(16).padStart(2, '0')).join('')}`

const words = (text) => ` ${`${text ?? ''}`.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `
const MARK_WORDS = Object.entries(MARKS).map(([slug, mark]) => [slug, words(mark.name)]).sort((a, b) => b[1].length - a[1].length)
/** The product a box names in its words ("Stripe webhooks"), one Slatebox carries a mark for, or null. */
export function markNamed(text) {
  const said = words(text)
  return MARK_WORDS.find(([, name]) => said.includes(name))?.[0] ?? null
}

/** The role a step's classes name (the last one wins, as Mermaid's classes do), or null. */
const classRole = (classes = []) => [...classes].reverse().find((name) => Object.hasOwn(ROLE_LOOKS, name)) ?? null

// Shapes whose own lines would run through the words of a note with an icon (a rack's shelves, a card's stripe), or whose
// edge stands well inside its box, where a square line ends (a gateway's arrow): drawn as a rounded box, its role told by
// its color and icon.
const PLAINER = new Set(['rack', 'card', 'gateway', 'relay'])
// Shapes with a line across their top (a window's bar, a drum's lid): this much taller, the icon and words under it.
const LIDS = { window: 28, cylinder: 44, bucket: 32, disk: 64 }
const lidOf = (shape) => LIDS[outlineOf(shape)] ?? 0
const outlineOf = (shape) => (typeof shape === 'object' ? shape?.name : null)

function dressPart(node, role, { product, service }) {
  const look = ROLE_LOOKS[role]
  const vendor = service?.icon ? vendorIcon(service.icon) : null
  const mark = !vendor && product ? MARKS[product] : null
  const icon = vendor ?? mark ?? roleIcon(role)
  const own = node.slateShape && node.role === role ? node.slateShape : roleShape(role)
  const shape = PLAINER.has(outlineOf(own)) ? 'roundedrectangle' : own
  const width = fixedWidth({ minSize: look.size, shape, text: node.text, fontSize: FONT })
  const aspect = icon?.aspect || 1
  const size = noteRoom({ text: node.text, minSize: look.size, width, icon: Boolean(icon), fontSize: FONT, role, shape, aspect })
  if (icon) size.height += lidOf(shape)
  node.slateShape = shape
  node.size = size
  node.slateStyle = { ...look.colors, ...(look.dashed && { borderStyle: 'dashed' }), ...node.slateStyle, ...ownLook(node.style), borderWidth: 2, textYAlign: 'middle' }
  return { name: node.id, role, shape, text: node.text, vendor, mark, outline: !vendor && !mark ? icon : null, aspect, edge: node.slateStyle.borderColor }
}

// The diagram's own classDef or style, as a note's colors (hex only: a fill that is not hex is left to the look).
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i
const ownLook = (style) => ({
  ...(HEX.test(style?.fill ?? '') && { backgroundColor: style.fill }),
  ...(HEX.test(style?.stroke ?? '') && { borderColor: style.stroke }),
  ...(HEX.test(style?.color ?? '') && { foregroundColor: style.color }),
})

function dressPlain(node, at) {
  const kind = PLAIN_OF_SHAPE[node.shape] ?? (ROUND_ENDS.has(node.shape) ? (at.out ? 'first' : 'last') : 'step')
  const look = PLAIN[kind]
  if (!ROUND_ENDS.has(node.shape) || node.shape === 'stadium') node.slateShape = look.shape
  node.slateStyle = { backgroundColor: look.fill, borderColor: cardEdge(look.fill), foregroundColor: DARK_TEXT, ...ownLook(node.style) }
}

/**
 * A parsed diagram (mermaid/parse.mjs) with its look: { model, parts }. The model is a copy. parts: the notes an icon
 * goes on, for iconsOf once the drawing's places are known.
 */
export function dressModel(source) {
  const model = structuredClone(source)
  const parts = []
  if (model.type === 'mindmap') {
    model.root.style = ROOT_LOOK
    const paint = (item, fill, depth) => {
      item.style = { fill: lighter(fill, Math.min(0.6, depth * 0.35)), color: DARK_TEXT }
      item.children.forEach((child) => paint(child, fill, depth + 1))
    }
    model.root.children.forEach((branch, k) => paint(branch, BRANCHES[k % BRANCHES.length], 0))
    return { model, parts }
  }
  if (TABLES.has(model.type)) {
    for (const node of model.nodes) node.slateShape = 'roundedrectangle'
    for (const node of model.nodes) node.slateStyle = { ...TABLE, textLines: [{ weight: 'bold' }], ...node.slateStyle, ...ownLook(node.style) }
    return { model, parts }
  }
  if (model.type === 'state') {
    for (const node of model.nodes) {
      if (`${node.text ?? ''}`.trim() && !node.slateStyle?.backgroundColor && !['diamond', 'circle'].includes(node.shape)) node.slateStyle = { backgroundColor: STATE, borderColor: cardEdge(STATE), foregroundColor: DARK_TEXT, ...node.slateStyle, ...ownLook(node.style) }
    }
    return { model, parts }
  }
  if (!DRAWN.has(model.type)) return { model, parts }
  const out = new Set(model.edges.map((edge) => edge.from))
  for (const node of model.nodes) {
    if (!`${node.text ?? ''}`.trim()) continue
    const product = markNamed(node.text)
    const cloud = cloudServiceOf(node.text)
    const service = cloud && !cloud.generic ? cloud.service : null
    const role = classRole(node.classes) ?? node.role ?? (node.shape === 'cylinder' ? 'database' : null)
      // a plain box that names a product; a decision or an end that mentions one stays what it is
      ?? (['square', 'round'].includes(node.shape) ? service?.role ?? (product && MARKS[product].role) : null) ?? null
    if (role && ROLE_LOOKS[role]) parts.push(dressPart(node, role, { product, service }))
    else if (model.type === 'flowchart') dressPlain(node, { out: out.has(node.id) })
  }
  return { model, parts }
}

const SMALL_PRINT = { backgroundColor: 'transparent', borderColor: 'transparent', foregroundColor: '#5b5b5b', borderWidth: 0 }

const iconId = (id) => `${id.slice(0, 59)}-icon`

/**
 * The operations that put each part's icon on its note (grouped with it, so the two move as one) and the icon sets'
 * credit where their licenses ask for one. nodes: the slate's notes after the diagram is drawn, in the order of
 * `created` (mermaid/plan.mjs); idOf: a part's name → its note's id.
 */
export function iconsOf(parts, nodes, idOf) {
  const at = new Map(nodes.map(({ options: o }) => [o.id, { x: Number(o.xPos), y: Number(o.yPos), width: Number(o.width), height: Number(o.height) }]))
  const icons = []
  const moved = []
  const packs = new Set()
  for (const part of parts) {
    const id = idOf(part.name)
    const note = at.get(id)
    const spot = note && iconSpot(part.role, note, part.text, part.aspect, FONT, { shape: part.shape })
    if (!spot || at.has(iconId(id))) continue
    const { x, width, height } = spot
    const under = lidOf(part.shape) / 2
    const y = spot.y + under
    const base = { kind: 'add_nodes', count: 1, ids: [iconId(id)], x, y, width, height }
    if (part.vendor) {
      packs.add(part.vendor.pack)
      icons.push({ ...base, photo: vendorPhoto(part.vendor), style: { borderWidth: 0, groupId: id } })
    } else {
      const { name, d, fillRule } = part.mark ?? part.outline
      const color = part.mark?.color ?? part.edge
      icons.push({ ...base, text: '', shape: { name, d, fillRule: fillRule === 'evenodd' ? 'evenodd' : 'nonzero' }, style: { backgroundColor: color, borderColor: color, borderWidth: 0, groupId: id } })
    }
    moved.push({ kind: 'update_nodes', target: { ids: [id] }, changes: { groupId: id, textOffset: { x: 0, y: wordsOffset(height) + under } } })
  }
  const legend = packs.size ? creditLegend({ nodes, add: [...packs] }) : null
  // the credit whole, as its license asks, but as small print on the page, not a yellow card beside a drawing of three boxes
  const credit = (legend ? creditOperations(legend) : []).map((operation) => (operation.style ? { ...operation, style: { ...operation.style, ...SMALL_PRINT } } : operation))
  return [...moved, ...icons, ...credit]
}
