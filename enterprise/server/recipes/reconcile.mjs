// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// What a run wants a slate to hold, turned into the canvas operations that get it there without
// losing what people did. The rules (catalog R1–R9):
//   R1 ids     every recipe note and line id comes from its key (noteId, connectorId), so a run
//              finds its notes again however they moved; recipeNotes maps an id back to its key.
//   R2 places  a note the recipe already placed is never moved or resized; new notes are laid out
//              beside the notes they belong with, clear of every note on the slate. A new member of
//              one of the recipe's frames lands inside that frame (the frame is not in its way), and
//              the frame grows to hold it (only ever grows, and only a frame the recipe still keeps).
//              Frames are added before their members, so a frame is always drawn behind its notes.
//              Two exceptions, where the recipe's own notes move to their places in its layout and its
//              frames are redrawn around them: the status slate (layout 'fixed', laid out by the
//              runtime whole) every run, and any other slate once when its notes no longer read at
//              fit-to-screen and the layout would read clearly better (a slate drawn before rows
//              wrapped). Never a person's note, a locked one, a suggestion, or one a person moved
//              (each row keeps where the recipe last put its note, `at`).
//              A grid in frames that asks for it (graph.keepGrid: an API surface) is laid out whole
//              every run, as the status slate is: each note in its frame's rows, each frame drawn round its notes
//              and clear of the next, the same places for the same source. The recipe's notes there
//              are locked to people while it keeps them (owner 2026-12-03: a dragged frame covered
//              its routes), so one found moved goes back; a frame left holding none of the recipe's
//              notes goes. Stop updating gives a note to its person, and the grid leaves it be.
//   R3 edits   a note a person changed (text, shape, colors, link) or deleted is theirs from then
//              on (ownership.mjs); the recipe never changes or deletes it again.
//   R4 locks   a locked note is pinned: never changed (counted as kept by a person).
//   R5 gone    an item the source dropped: the recipe's own note is deleted; a person's note is
//              left and gets one comment saying so (marked gone).
//   R6 scope   notes people added are invisible to the recipe: every selector is a list of ids
//              from recipeNotes, never text or "all".
//   R7         conflicts are the runner's (expectedRevision, one re-read and retry).
//   R8, R9     receipts and approvals are the runner's.
// A graph note may carry an icon (an outline, roles.mjs): a second note, `icon:<key>`, placed on its
// note when either is new, in the same group (groupId), so the two move as one. An icon is never
// added to a note a person has made theirs; a person who deletes an icon keeps it deleted.
// Pure: no Meteor, no engine. Plans keep to the public limit of 50 operations each.
import { createHash } from 'node:crypto'
import { boardItemRowId, flipTouched } from './ownership.mjs'
import { boardText } from '../../common/recipes/board-text.mjs'
import { iconBox } from '/imports/api/common/architecture/roles.mjs'
import { BADGE, DEFAULT_FONT, fixedWidth, iconSpot, noteRoom, TEXT, wordsOffset, wrapLines } from '/imports/api/common/architecture/geometry.mjs'
import { c4Layout } from '/imports/api/common/architecture/layout-c4.mjs'
import { ARCH_LABEL_SIZE, lineTypeFor, placeLabels } from '/imports/api/common/architecture/routes.mjs'
import { titleBandOf } from '/imports/api/common/architecture/ortho-route.mjs'

// Where a note's words, icon and link badge go (geometry.mjs, MIT): a new note is tall enough for its
// words, a full-size icon above them and, when it links somewhere, the engine's link badge clear of
// both; an icon goes above the words and left of the badge.
export { iconSpot }
// A new note's least size: its role's size, wide enough for its words, tall enough for its icon above
// them and clear of the link badge when it has a link.
// linkSoon: a link to a slate the run has not made yet (runner.mjs): the note gets it next run.
const linkedNote = (n) => Boolean(n.link || n.linkSoon)
// fixed: the architecture views' boxes keep their role's width (layout 'c4'), their words wrapped in it,
// wider only where a word would not fit its shape's text box (the engine would shrink all its words)
const roomFor = (n, fixed = false) => noteRoom({
  text: n.text, minSize: n.minSize, width: fixed ? fixedWidth({ minSize: n.minSize, shape: shapeOf(n.shape), text: n.text }) : noteWidth(n.text),
  icon: Boolean(n.icon), linked: linkedNote(n), role: n.role, shape: shapeOf(n.shape), aspect: Number(n.icon?.aspect) || 1,
})
// The line types an edge may ask for (the engine's connector keys); the architecture views draw orthogonal lines.
// A view that asks for it (graph.sameSizePerRole, How it ships) draws every box of one role and shape at one size: the
// largest its words need (owner 2026-12-17: "consistent node sizes per role"; a row of triggers was ovals of four sizes).
export function sameSizePerRole(graph, nodes) {
  if (!graph?.sameSizePerRole || graph.layout !== 'c4') return nodes
  const most = new Map()
  const groupOf = (n) => `${n.role || ''}|${JSON.stringify(shapeOf(n.shape))}`
  for (const n of nodes) {
    if (!n.size) continue
    const was = most.get(groupOf(n)) || { width: 0, height: 0 }
    most.set(groupOf(n), { width: Math.max(was.width, n.size.width), height: Math.max(was.height, n.size.height) })
  }
  return nodes.map((n) => (n.size && most.has(groupOf(n)) ? { ...n, size: { ...most.get(groupOf(n)) }, minSize: { ...most.get(groupOf(n)) } } : n))
}
const LINE_TYPES = new Set(['bezier', 'orthogonal', 'straight', 'curved'])

export const OPS_PER_PLAN = 50
export const NOTE_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/
export const FRAME_STYLE = Object.freeze({ backgroundColor: '#f3f6fa', borderColor: '#9aa8ba', borderWidth: 1, borderStyle: 'dashed', foregroundColor: '#2c3a4b', textXAlign: 'left', textYAlign: 'top', fontSize: 16 })
export const LEGEND_STYLE = Object.freeze({ backgroundColor: '#fff8db', borderColor: '#e0c35a', foregroundColor: '#3d3418', fontSize: 13 })
export const NOTE_STYLE = Object.freeze({ backgroundColor: '#23aad6', foregroundColor: '#000000' })
// A legend note's role (the engine's `role` key, stored as options.sbRole on both engine shapes): about the
// diagram, not in it, so no export writes it as a node (mermaid/export.mjs isDecoration) and screen readers
// hear it as the legend (data-sb-role). B21, 2026-12-12.
export const LEGEND_ROLE = 'legend'

/**
 * The architecture views' legend (layout 'c4'): ONE note beside the diagram at its top left (owner
 * 2026-12-01: "one tidy legend/info card" instead of a column of small yellow notes; 2026-12-02: "why
 * isn't this just one node?", its rows were each a note, with their own connect dots and badges). A white
 * card (card:box) whose words are the legend's lines, each paragraph in its own size and color (the
 * engine's textLines): the title, the commit the diagram is as of, what the view is, what is not drawn,
 * the icons' credit in smaller words and, on a view below the top, "Up: <the view above> ›" last. Its
 * one link: that Up (its last line opens it, ui drill-links; the rest of the card selects it), else the
 * commit. The rest of the breadcrumb is the canvas's slate trail (options.up).
 */
export const CARD = Object.freeze({ width: 460, pad: 16, gap: 4, margin: 90 })
const CARD_LOOK = Object.freeze({ backgroundColor: '#ffffff', borderColor: '#cbd5e1', borderWidth: 1, foregroundColor: '#1e293b' })
const CARD_ROWS = Object.freeze({
  title: { fontSize: 28, foregroundColor: '#0f172a', weight: 'bold' },
  crumb: { fontSize: 18, foregroundColor: '#1d4ed8' },
  synced: { fontSize: 15, foregroundColor: '#475569' },
  about: { fontSize: 16, foregroundColor: '#1e293b' },
  lines: { fontSize: 15, foregroundColor: '#475569' },
  icons: { fontSize: 12, foregroundColor: '#64748b' },
})
const CARD_ORDER = Object.keys(CARD_ROWS)
const rowKind = (key) => (String(key).startsWith('crumb:') ? 'crumb' : CARD_ROWS[key] ? key : 'about')
// The card's words start this far in from its top left (the engine starts left, top words 5 points in).
const CARD_INSET = Object.freeze({ x: 7, y: 7 })

/**
 * The card: notes [{ key, text, link?, linkSoon? }] → { width, height, text, link, linkSoon, style }:
 * one paragraph per legend note, top to bottom (title, as of, about, not drawn, credits), its style a
 * paragraph style each (style.textLines); tall enough for every wrapped line at its own size, with the
 * engine's spacing between them (top text: a line hangs 1.2 x the size above + 0.1 x its own below the last).
 */
export function legendCard(notes) {
  const crumbs = notes.filter((n) => rowKind(n.key) === 'crumb')
  const up = crumbs[crumbs.length - 1] || null
  const sorted = [...notes].map((n, i) => ({ n, i })).filter(({ n }) => rowKind(n.key) !== 'crumb')
    .sort((a, b) => CARD_ORDER.indexOf(rowKind(a.n.key)) - CARD_ORDER.indexOf(rowKind(b.n.key)) || a.i - b.i).map(({ n }) => n)
  if (up) sorted.push(up)
  const paragraphs = []
  const textLines = []
  const sizes = []
  // the engine wraps the words to the card's width (less its padding: wrapLines); estimated a little
  // narrower here, for the words' own inset, so the card is never shorter than its words
  const width = CARD.width
  for (const n of sorted) {
    const look = CARD_ROWS[rowKind(n.key)]
    for (const para of String(n.text ?? '').split('\n').map((t) => t.trim()).filter(Boolean)) {
      paragraphs.push(para)
      textLines.push({ fontSize: look.fontSize, color: look.foregroundColor, ...(look.weight && { weight: look.weight }) })
      const { lines } = wrapLines(para, width - CARD_INSET.x, look.fontSize)
      for (let k = 0; k < lines; k++) sizes.push(look.fontSize)
    }
  }
  // one link: Up (the last line), else the commit; the badge sits in the card's top-right corner
  const synced = sorted.find((n) => rowKind(n.key) === 'synced' && (n.link || n.linkSoon))
  const linked = up && (up.link || up.linkSoon) ? up : synced
  const link = linked?.link || null
  const linkSoon = Boolean(linked?.linkSoon)
  // a title reaching under the badge starts below it
  const badge = 2 * (BADGE.r + BADGE.inset)
  const title = sorted.find((n) => rowKind(n.key) === 'title')
  const titleWide = title ? wrapLines(String(title.text).split('\n')[0], width - CARD_INSET.x, CARD_ROWS.title.fontSize).widest : 0
  const under = (link || linkSoon) && CARD_INSET.x + TEXT.pad + titleWide > CARD.width - badge - 4
  const offset = { x: CARD_INSET.x, y: CARD_INSET.y + (under ? badge : 0) }
  // top-aligned words hang each line from its top: a line is 1.2 x the one above plus 0.1 x its own
  // below it (the engine's step for top text), and the last line is 1.2 x its size tall
  let words = 0
  for (let k = 1; k < sizes.length; k++) words += 1.2 * sizes[k - 1] + 0.1 * sizes[k]
  if (sizes.length) words += 1.2 * sizes[sizes.length - 1]
  const height = Math.ceil(TEXT.pad + offset.y + words + CARD.pad)
  return {
    width: CARD.width, height, text: paragraphs.join('\n'), link, linkSoon,
    style: { ...CARD_LOOK, fontSize: CARD_ROWS.about.fontSize, textXAlign: 'left', textYAlign: 'top', textOffset: offset, textLines },
  }
}
const LAYOUT = Object.freeze({ gapX: 70, gapY: 90, noteHeight: 70, minWidth: 140, maxWidth: 320, charWidth: 7.5, margin: 40, frameTitle: 36 })
const STYLE_KEYS = ['backgroundColor', 'foregroundColor', 'borderColor', 'borderWidth', 'borderStyle', 'fontSize', 'opacity', 'textXAlign', 'textYAlign', 'textOffset', 'textLines', 'groupId']
// What a run changes on a note of its own when its look moves on (never its place or size).
// (role: a legend drawn before its role was written gains it on the next run)
const RESTYLE_KEYS = ['backgroundColor', 'foregroundColor', 'borderColor', 'borderWidth', 'borderStyle', 'fontSize', 'textXAlign', 'textYAlign', 'textOffset', 'textLines', 'groupId', 'role']
// Two values of a look key the same (no offset is { x: 0, y: 0 }; no paragraph styles is []; lists and
// points by value), so a look already as wanted is never sent again.
function sameLook(key, a, b) {
  const plain = (v) => {
    if (key === 'textOffset') return v && (Number(v.x) || Number(v.y)) ? { x: Number(v.x) || 0, y: Number(v.y) || 0 } : null
    if (key === 'textLines') return Array.isArray(v) && v.length ? v : null
    return v ?? null
  }
  return JSON.stringify(plain(a)) === JSON.stringify(plain(b))
}
// The engine's named shapes (slateboxjs ShapeRegistry). Anything else is a rectangle, unless it is an
// outline { name, d, fillRule } the engine checks and stores on the note (read back as custom:<name>).
const SHAPES = new Set(['rectangle', 'roundedrectangle', 'ellipse', 'circle', 'diamond', 'hexagon', 'octagon', 'pentagon', 'parallelogram', 'triangle', 'star', 'trapezium', 'rarrow', 'larrow', 'stickynote'])
const OUTLINE_NAME = /^[\w .:-]{1,60}$/

/** A desired shape as an operation takes it: a named shape, an outline { name, d, fillRule }, or rectangle. */
export function shapeOf(shape) {
  if (typeof shape === 'string') return SHAPES.has(shape) ? shape : 'rectangle'
  if (shape && typeof shape === 'object' && typeof shape.d === 'string' && shape.d.length <= 8000 && OUTLINE_NAME.test(String(shape.name ?? '')))
    return { name: String(shape.name), d: shape.d, fillRule: shape.fillRule === 'evenodd' ? 'evenodd' : 'nonzero' }
  return 'rectangle'
}
/**
 * A vendor icon's picture (roles look.mjs: an Azure or Kubernetes icon, the official art) as an
 * add_nodes photo takes it, or null: only the files the app serves at /sbimages/icons/.
 */
export function photoOf(icon) {
  const p = icon?.photo
  if (!p || typeof p.url !== 'string' || !/^\/sbimages\/icons\/[a-z0-9-]+\/[a-z0-9-]+\.(svg|png)$/.test(p.url)) return null
  const size = (v) => (Number.isFinite(v) && v >= 1 && v <= 10000 ? Math.round(v) : null)
  if (!size(p.width) || !size(p.height)) return null
  return { url: p.url, width: size(p.width), height: size(p.height), ...(typeof p.alt === 'string' && p.alt ? { alt: p.alt.slice(0, 300) } : {}) }
}
/** A shape as a note reads back: its name, or custom:<name> for an outline. */
/**
 * The color an outline icon is drawn in: its note's border color, or its words' color where the border
 * is the fill (a System box, filled and bordered dark blue: its globe drawn in the border color vanished
 * into the box; review of the public Overview, 2026-12-06).
 */
export function iconColor(colors = {}) {
  const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.trim().toLowerCase() === b.trim().toLowerCase()
  if (colors?.borderColor && !same(colors.borderColor, colors.backgroundColor)) return colors.borderColor
  return colors?.foregroundColor || colors?.borderColor || NOTE_STYLE.foregroundColor
}

export const shapeName = (shape) => (typeof shape === 'string' ? shape : `custom:${shape.name}`)

const BASE32 = 'abcdefghijklmnopqrstuvwxyz234567'
function base32(buffer) {
  let bits = 0
  let value = 0
  let out = ''
  for (const byte of buffer) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  return out
}

/** A note's id from its key: `${prefix}_` and 12 base32 characters of sha1(key). */
export const noteId = (prefix, key) => `${prefix}_${base32(createHash('sha1').update(String(key)).digest()).slice(0, 12)}`
/** A line's id from its two notes. */
export const connectorId = (fromId, toId) => `${fromId}->${toId}`
export const contentHash = (value) => createHash('sha1').update(JSON.stringify(value)).digest('hex').slice(0, 16)

const optionOf = (node, key) => node?.options?.[key] ?? node?.[key]
const idOf = (node) => optionOf(node, 'id')

/** The slate as reconcile reads it: notes by id (with geometry) and lines by id. */
export function readSlate(slate) {
  const notes = new Map()
  const lines = new Map()
  for (const node of slate?.nodes || []) {
    const id = idOf(node)
    if (!id) continue
    notes.set(id, {
      id, text: String(optionOf(node, 'text') ?? ''), shape: storedShape(node),
      x: Number(optionOf(node, 'xPos') ?? optionOf(node, 'x') ?? 0), y: Number(optionOf(node, 'yPos') ?? optionOf(node, 'y') ?? 0),
      width: Number(optionOf(node, 'width') ?? 120), height: Number(optionOf(node, 'height') ?? 80),
      locked: Boolean(optionOf(node, 'locked') || optionOf(node, 'isLocked')),
      style: {
        ...Object.fromEntries(STYLE_KEYS.map((k) => [k, optionOf(node, k)]).filter(([, v]) => v !== undefined)),
        // (the engine's role key is stored as sbRole)
        ...(typeof node?.options?.sbRole === 'string' && { role: node.options.sbRole }),
      },
      link: optionOf(node, 'link') ?? null,
    })
    for (const association of node?.relationships?.associations || []) {
      const from = association.parentId || id
      const to = association.childId
      if (!to) continue
      const lineId = association.id || connectorId(from, to)
      lines.set(lineId, { id: lineId, from, to, label: association.label || '', ...(association.lineType && { lineType: association.lineType }), ...(Number.isFinite(association.labelPosition) && { labelPosition: association.labelPosition }), ...(Number.isFinite(association.labelFontSize) && { labelFontSize: association.labelFontSize }) })
    }
  }
  return { notes, lines }
}

/**
 * What a slate holds, the way people read it: its notes (an icon drawn with a note is part of that note,
 * as the run's own counts have it: an icon is grouped under its note's id), its lines, and the cards of
 * the boards it will hold (desired.boards: a preview draws no board). The wizard's Preview captions each
 * slate with these (PreviewShown.jsx, recipesModel previewSummary). → { notes, connectors, cards }
 */
export function slateCounts(slate, desired = null) {
  const nodes = (slate?.nodes || []).filter((node) => idOf(node))
  const ids = new Set(nodes.map(idOf))
  const iconOfNote = (node) => {
    const group = optionOf(node, 'groupId')
    return Boolean(group) && group !== idOf(node) && ids.has(group)
  }
  return {
    notes: nodes.filter((node) => !iconOfNote(node)).length,
    connectors: readSlate(slate).lines.size,
    cards: (desired?.boards || []).reduce((n, board) => n + (Array.isArray(board?.cards) ? board.cards.length : 0), 0),
  }
}

// A stored outline reads as custom:<name> (the engine's own read of a note's shape), never its path.
function storedShape(node) {
  const raw = String(optionOf(node, 'shape') || optionOf(node, 'shapeHint') || optionOf(node, 'vectorPath') || 'rectangle')
  if (raw === 'custom' || /^[Mm]/.test(raw.trim())) {
    const name = optionOf(node, 'shapeRef')?.name
    return typeof name === 'string' && name ? `custom:${name}` : 'custom'
  }
  return raw
}

export const noteWidth = (text) => Math.round(Math.max(LAYOUT.minWidth, Math.min(LAYOUT.maxWidth, String(text || '').split('\n').reduce((m, l) => Math.max(m, l.length), 0) * LAYOUT.charWidth + 40)))
const noteHeight = (text) => Math.max(LAYOUT.noteHeight, Math.min(220, Math.ceil(String(text || '').length / 38) * 22 + 36))

/**
 * The guard every recipe slate's layout keeps (owner 2026-11-30: a status slate drew 31 notes in one
 * row 11,600 points wide, unreadable at fit-to-screen): a row (a column, in a mind map) wraps before it
 * runs past MAX_ROW, and grids take as many columns as keep the whole near a 16:10 screen.
 * VIEWPORT is the laptop screen the slate must read on at fit-to-screen, READABLE_ZOOM the smallest
 * zoom at which a note's words still read there.
 */
export const VIEWPORT = Object.freeze({ width: 1440, height: 900, aspect: 16 / 10 })
export const READABLE_ZOOM = 0.5
export const MIN_NOTE = Object.freeze({ width: 120, height: 40 })
// A note more than this far from where the recipe last put it was moved by a person.
const MOVED_BY = 4
const MAX_ROW = 2000
// A note is at most 5,000 points wide or tall; where it sits is never capped (prod 2026-12-07: an API
// surface's frames past y 5,000 were pinned there, on top of each other, and sent back every run).
const MAX_NOTE = 5000
const capSize = (k, v) => Math.round(k === 'width' || k === 'height' ? Math.min(MAX_NOTE, v) : v)
// the longest a row may run (a column's height, in a mind map: aspect turned over), for these notes
const rowLimit = (sizes, aspect = VIEWPORT.aspect) => {
  const area = sizes.reduce((sum, s) => sum + (s.width + LAYOUT.gapX) * (s.height + LAYOUT.gapY), 0)
  return Math.max(Math.round(MAX_ROW * Math.min(1, aspect)), Math.round(Math.sqrt(area * aspect) * 1.05))
}

/** The box around places (a Map or list of { x, y, width, height }) → { x, y, width, height } or null. */
export const boundsOf = (places) => boxOf([...(places instanceof Map ? places.values() : places)])

/** The zoom at which a box fits the viewport whole (fit-to-screen). */
export const fitZoom = (box, viewport = VIEWPORT) => (box ? Math.min(viewport.width / Math.max(1, box.width), viewport.height / Math.max(1, box.height)) : 1)

/**
 * Positions for a graph's notes, relative to (0, 0): layered (and tree, mindmap) by longest path
 * from the roots, wrapped past the row limit; grid in columns toward 16:10, a frame's members
 * together; fixed where the graph's own notes say (node.at), for slates the runtime lays out itself
 * (the status slate). Deterministic: same graph, same places.
 */
export function layoutGraph(graph) {
  const keys = graph.nodes.map((n) => n.key)
  const known = new Set(keys)
  // minSize: a role's note is at least its role's size (an icon above its words), wider for long words.
  const size = new Map(graph.nodes.map((n) => [n.key, {
    width: n.size?.width || Math.max(n.minSize?.width || 0, noteWidth(n.text)),
    height: n.size?.height || Math.max(n.minSize?.height || 0, noteHeight(n.text)),
  }]))
  const places = new Map()
  // the architecture views: tier bands top to bottom, frames as blocks, fewest crossings (layout-c4.mjs)
  if (graph.layout === 'c4') return c4Layout(graph, size)
  if (graph.layout === 'fixed') {
    const loose = []
    for (const n of graph.nodes) {
      if (Number.isFinite(n.at?.x) && Number.isFinite(n.at?.y)) places.set(n.key, { x: Math.round(n.at.x), y: Math.round(n.at.y), ...size.get(n.key) })
      else loose.push(n)
    }
    if (loose.length) {
      const box = boundsOf(places)
      const rest = layoutGraph({ nodes: loose, edges: [], frames: [], layout: 'grid' })
      for (const [key, at] of rest) places.set(key, { ...at, y: at.y + (box ? box.y + box.height + LAYOUT.gapY : 0) })
    }
    return places
  }
  // positioned: where the source drew each note (a Visio or draw.io file, at.x/at.y), from the
  // top-left of the drawing; notes with no place go in a row below it.
  if (graph.layout === 'positioned') {
    const at = (n) => Number.isFinite(n.at?.x) && Number.isFinite(n.at?.y)
    const drawn = graph.nodes.filter(at)
    const minX = drawn.length ? Math.min(...drawn.map((n) => n.at.x)) : 0
    const minY = drawn.length ? Math.min(...drawn.map((n) => n.at.y)) : 0
    let bottom = 0
    for (const n of drawn) {
      const place = { x: Math.round(n.at.x - minX), y: Math.round(n.at.y - minY), ...size.get(n.key) }
      places.set(n.key, place)
      bottom = Math.max(bottom, place.y + place.height)
    }
    let along = 0
    for (const n of graph.nodes) {
      if (at(n)) continue
      const s = size.get(n.key)
      places.set(n.key, { x: along, y: bottom + (drawn.length ? LAYOUT.gapY : 0), ...s })
      along += s.width + LAYOUT.gapX
    }
    return places
  }
  if (graph.layout === 'grid') {
    // a frame's members together, each frame from a new row (frames otherwise overlap)
    const groups = []
    const taken = new Set()
    for (const f of graph.frames || []) {
      const members = (f.members || []).filter((m) => known.has(m) && !taken.has(m))
      members.forEach((m) => taken.add(m))
      if (members.length) groups.push(members)
    }
    const rest = keys.filter((k) => !taken.has(k))
    if (rest.length) groups.unshift(rest)
    const width = Math.max(...[...size.values()].map((s) => s.width), LAYOUT.minWidth)
    const height = Math.max(...[...size.values()].map((s) => s.height), LAYOUT.noteHeight)
    const cellW = width + LAYOUT.gapX
    const cellH = height + LAYOUT.gapY
    // a grid kept whole (keepGrid: the API surface) packs its frames: each its own small grid, the
    // frames in rows that wrap toward 16:10 (prod 2026-12-07: 30 frames one under the other drew a
    // column 8,200 points tall, a plain list at fit-to-screen)
    if (graph.keepGrid && graph.frames?.length) {
      const pad = { left: 24, top: LAYOUT.frameTitle + 16, width: 48, height: LAYOUT.frameTitle + 40 }
      const blocks = groups.map((group) => {
        const columns = Math.max(1, Math.min(group.length, Math.ceil(Math.sqrt((group.length * cellH * VIEWPORT.aspect) / cellW))))
        const rows = Math.ceil(group.length / columns)
        return { group, columns, width: columns * cellW - LAYOUT.gapX + pad.width, height: rows * cellH - LAYOUT.gapY + pad.height }
      })
      const limit = rowLimit(blocks)
      let x = 0
      let y = 0
      let tallest = 0
      for (const b of blocks) {
        if (x > 0 && x + b.width > limit) {
          x = 0
          y += tallest + LAYOUT.gapY
          tallest = 0
        }
        b.group.forEach((key, k) => places.set(key, { x: x + pad.left + (k % b.columns) * cellW, y: y + pad.top + Math.floor(k / b.columns) * cellH, ...size.get(key) }))
        x += b.width + LAYOUT.gapX
        tallest = Math.max(tallest, b.height)
      }
      return places
    }
    const columns = Math.max(1, Math.min(keys.length, Math.ceil(Math.sqrt((keys.length * cellH * VIEWPORT.aspect) / cellW))))
    let y = 0
    for (const group of groups) {
      group.forEach((key, k) => places.set(key, { x: (k % columns) * cellW, y: y + Math.floor(k / columns) * cellH, ...size.get(key) }))
      y += Math.ceil(group.length / columns) * cellH + (graph.frames?.length ? LAYOUT.frameTitle + 40 : 0)
    }
    return places
  }
  const children = new Map(keys.map((k) => [k, []]))
  const indegree = new Map(keys.map((k) => [k, 0]))
  for (const e of graph.edges) {
    if (!known.has(e.from) || !known.has(e.to) || e.from === e.to) continue
    children.get(e.from).push(e.to)
    indegree.set(e.to, indegree.get(e.to) + 1)
  }
  // longest-path layers (cycles broken by visiting order)
  const layer = new Map()
  const queue = keys.filter((k) => indegree.get(k) === 0)
  if (!queue.length && keys.length) queue.push(keys[0])
  for (const k of queue) layer.set(k, 0)
  const seen = new Set()
  while (queue.length) {
    const k = queue.shift()
    if (seen.has(k)) continue
    seen.add(k)
    for (const c of children.get(k)) {
      if (seen.has(c)) continue
      layer.set(c, Math.max(layer.get(c) ?? 0, layer.get(k) + 1))
      queue.push(c)
    }
  }
  for (const k of keys) if (!layer.has(k)) layer.set(k, 0)
  const layers = new Map()
  for (const k of keys) {
    const l = layer.get(k)
    if (!layers.has(l)) layers.set(l, [])
    layers.get(l).push(k)
  }
  const horizontal = graph.layout === 'mindmap'
  // a layer longer than the limit wraps into more rows (columns, in a mind map)
  const limit = horizontal ? rowLimit([...size.values()], 1 / VIEWPORT.aspect) : rowLimit([...size.values()])
  const rows = new Map() // row index → keys, after wrapping
  let offset = 0
  let index = 0
  for (const l of [...layers.keys()].sort((a, b) => a - b)) {
    let along = 0
    let thickness = 0
    for (const k of layers.get(l)) {
      const s = size.get(k)
      const length = horizontal ? s.height : s.width
      if (along > 0 && along + length > limit) {
        offset += thickness + (horizontal ? LAYOUT.gapX : LAYOUT.gapY)
        along = 0
        thickness = 0
        index += 1
      }
      if (!rows.has(index)) rows.set(index, [])
      rows.get(index).push(k)
      if (horizontal) {
        places.set(k, { x: offset, y: along, ...s })
        along += s.height + LAYOUT.gapY / 2
        thickness = Math.max(thickness, s.width)
      } else {
        places.set(k, { x: along, y: offset, ...s })
        along += s.width + LAYOUT.gapX
        thickness = Math.max(thickness, s.height)
      }
    }
    offset += thickness + (horizontal ? LAYOUT.gapX : LAYOUT.gapY)
    index += 1
  }
  if (!horizontal) clearLabels(graph, places, [...rows.keys()].sort((x, y) => x - y).map((i) => rows.get(i)), limit)
  return places
}

// A line's label is drawn at the line's middle: a line that spans rows has its middle on a row, often
// on a note there. Each note under a label moves right (with the notes after it in its row) until no
// label sits on a note other than its own line's ends, as long as its row stays within the row limit
// (past it, the label stays where it is: a slate stretched past fit-to-screen to clear a label reads
// worse than a label on a note). Deterministic, and a few passes at most.
export const labelBox = (a, b, label) => {
  const cx = (a.x + a.width / 2 + b.x + b.width / 2) / 2
  const cy = (a.y + a.height / 2 + b.y + b.height / 2) / 2
  const width = Math.max(28, String(label).length * LAYOUT.charWidth + 16)
  return { x: cx - width / 2, y: cy - 13, width, height: 26 }
}
function clearLabels(graph, places, rows, limit) {
  const labeled = graph.edges.filter((e) => e.label && places.has(e.from) && places.has(e.to) && e.from !== e.to)
  if (!labeled.length) return
  const rowOf = new Map()
  for (const row of rows) for (const k of row) rowOf.set(k, row)
  const blocked = new Set() // label|note pairs left as they are (clearing them would run past the limit)
  for (let pass = 0; pass < 6; pass += 1) {
    let moved = false
    for (const e of labeled) {
      const box = labelBox(places.get(e.from), places.get(e.to), e.label)
      for (const [key, at] of places) {
        if (key === e.from || key === e.to || !overlaps(box, at, 8) || blocked.has(`${e.from}>${e.to}|${key}`)) continue
        const row = rowOf.get(key)
        const by = Math.ceil(box.x + box.width + LAYOUT.gapX / 2 - at.x)
        const last = places.get(row[row.length - 1])
        if (last.x + last.width + by > limit) {
          blocked.add(`${e.from}>${e.to}|${key}`)
          continue
        }
        for (const k of row.slice(row.indexOf(key))) places.set(k, { ...places.get(k), x: places.get(k).x + by })
        moved = true
      }
    }
    if (!moved) return
  }
}

const overlaps = (a, b, pad = 20) => a.x < b.x + b.width + pad && b.x < a.x + a.width + pad && a.y < b.y + b.height + pad && b.y < a.y + a.height + pad
const boxOf = (items) => {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const i of items) {
    minX = Math.min(minX, i.x)
    minY = Math.min(minY, i.y)
    maxX = Math.max(maxX, i.x + i.width)
    maxY = Math.max(maxY, i.y + i.height)
  }
  return Number.isFinite(minX) ? { x: minX, y: minY, width: maxX - minX, height: maxY - minY } : null
}

/** The nearest free spot to `want` (a spiral of steps), clear of every obstacle. */
function freeSpot(want, obstacles) {
  if (!obstacles.some((o) => overlaps(want, o))) return want
  const step = 60
  for (let ring = 1; ring < 60; ring += 1) {
    for (let k = 0; k < ring * 8; k += 1) {
      const angle = (k / (ring * 8)) * Math.PI * 2
      const candidate = { ...want, x: Math.round(want.x + Math.cos(angle) * ring * step), y: Math.round(want.y + Math.sin(angle) * ring * step) }
      if (!obstacles.some((o) => overlaps(candidate, o))) return candidate
    }
  }
  return { ...want, y: Math.round(boxOf(obstacles).y + boxOf(obstacles).height + LAYOUT.gapY) }
}

/**
 * A free spot for a new member inside its frame: row by row from the top inside corner, within the
 * frame's width, and below its bottom when it is full, so the frame only grows downward (never up or
 * to the left, over a neighbor).
 */
function frameSpot(want, frame, obstacles) {
  const left = frame.x + 24
  const right = Math.max(left, frame.x + frame.width - 24 - want.width)
  const top = frame.y + LAYOUT.frameTitle + 16
  const inside = want.x >= left && want.x <= right && want.y >= top
  const first = inside ? want : { ...want, x: Math.round(left), y: Math.round(top) }
  if (!obstacles.some((o) => overlaps(first, o))) return first
  for (let row = 0; row < 200; row += 1) {
    const y = Math.round(top + row * 30)
    for (let x = left; x <= right; x += 30) {
      const candidate = { ...want, x: Math.round(x), y }
      if (!obstacles.some((o) => overlaps(candidate, o))) return candidate
    }
  }
  const below = boxOf(obstacles.filter((o) => o.x < frame.x + frame.width && o.x + o.width > frame.x))
  return { ...want, x: Math.round(left), y: Math.round(Math.max(top, below ? below.y + below.height + LAYOUT.gapY : top)) }
}

/** The geometry changes that grow a frame (never shrink it) to hold these boxes with its margins, or {}. */
export function growFrame(frame, members) {
  const around = boxOf(members)
  if (!around) return {}
  const want = { x: around.x - 24, y: around.y - LAYOUT.frameTitle - 16, right: around.x + around.width + 24, bottom: around.y + around.height + 24 }
  const x = Math.min(frame.x, want.x)
  const y = Math.min(frame.y, want.y)
  const width = Math.max(frame.x + frame.width, want.right) - x
  const height = Math.max(frame.y + frame.height, want.bottom) - y
  const out = {}
  if (x !== frame.x) out.x = Math.round(x)
  if (y !== frame.y) out.y = Math.round(y)
  if (width !== frame.width) out.width = Math.round(Math.min(5000, width))
  if (height !== frame.height) out.height = Math.round(Math.min(5000, height))
  return out
}

const cleanText = (text) => String(text ?? '').replace(/\u0000/g, '').slice(0, 10000)
const styleOf = (node) => {
  const style = { ...NOTE_STYLE }
  for (const key of STYLE_KEYS) if (key !== 'groupId' && node.colors?.[key] !== undefined) style[key] = node.colors[key]
  return style
}

/**
 * One slate's plans.
 *   desired   a DesiredSet slate entry { role, key, name, graph?, notes? }
 *   current   the slate (JSON) as saved
 *   owned     Map<noteId, RecipeNote> for this instance and slate
 *   touched   Map<noteId, Set<prop>> people's changes since the last run (ownership.touchedSince)
 *   waiting   Set<noteId> the recipe's own suggestions still waiting on the slate
 *   boards    the room each board on the slate keeps ({ x, y, width, height }): no new note goes there
 *   gone      keys the source removed this run (incremental runs); without it, the desired set is
 *             the whole truth and any recipe note not in it is removed
 *   prefix    the recipe's id prefix (R1)
 *   source    a short "where from" for the removal comment ("acme/api @ abc1234")
 *   allowRelayout  false: a slate that no longer reads is not laid out again this run (the runner's
 *             budget has no room for the moves; the next run does it)
 * → { plans, ownedUpdates, ownedRemovals, comments: [{ noteId, text }], stats, relayout }
 */
// restyle: how many operations may go to new looks of the recipe's own notes already there (their
// shape and colors, and an icon added to one): all by default. The runner gives fewer when a run's
// whole restyle would not fit its budget; the rest wait for a later run (a note and its new icon go
// together). What the source changed is always done; a note whose look waits keeps its old hash, so
// the next run restyles it.
export function reconcileSlate({ desired, current, owned = new Map(), touched = new Map(), waiting = new Set(), ghosts = [], boards = [], gone = null, prefix, instanceId, slateId, source = '', now = new Date(), restyle = Infinity, allowRelayout = true }) {
  let restyleLeft = restyle === true ? Infinity : restyle === false ? 0 : Math.max(0, Number(restyle) || 0)
  const restyleGo = new Set() // notes restyled now whose new icon goes with them
  const restyleWaits = new Set() // notes whose new look waits: their new icon waits too
  const { notes: onSlate, lines: linesOnSlate } = readSlate(current)
  const present = new Set(onSlate.keys())
  // what is on the slate, lines too: a line of the recipe's that is still there is still its own
  // (only a line a person removed is theirs from then on)
  const { changed: flipped, dropped } = flipTouched(owned, touched, new Set([...present, ...linesOnSlate.keys()]), now, waiting)
  const ops = { add: [], update: [], connect: [], relabel: [], disconnect: [], remove: [] }
  const ownedUpdates = [...flipped]
  const ownedRemovals = [...dropped]
  const comments = []
  const stats = { added: 0, updated: 0, removed: 0, keptByPerson: 0, unchanged: 0, restyled: 0, restyleDeferred: 0 }
  const row = (id, key, kind, hash, extra = {}) => ({ _id: `${instanceId}:${slateId}:${id}`, instanceId, slateId, noteId: id, key, kind, owner: 'recipe', personProps: [], hash, gone: false, pending: false, updated: now, ...extra })
  const isPersons = (id) => owned.get(id)?.owner === 'person'
  const exists = (id) => present.has(id) || waiting.has(id)

  // Desired items, keyed. Frames are notes too (`frame:` keys), and so are legend notes (`note:`).
  const graph = desired.graph || { nodes: [], edges: [], frames: [], layout: 'layered' }
  const items = new Map()
  const idFor = (key) => noteId(prefix, key)
  // Places for new notes (below), and so the size a new note will have: a note drawn with an icon is
  // tall enough for the icon above its words.
  const c4 = graph.layout === 'c4'
  const layout = layoutGraph({ ...graph, nodes: sameSizePerRole(graph, graph.nodes.map((n) => (n.icon || linkedNote(n) || c4 ? { ...n, ...(c4 && { size: roomFor(n, true) }), minSize: roomFor(n, c4) } : n))) })
  // A note gets its icon where the icon fits above its words: a new note has its role's size; one
  // already there keeps its size (an earlier run's smaller note with two lines gets no icon, and its
  // words go back to the middle; an icon a run put over its words goes).
  const withIcon = new Map() // key → how far its words move down below its icon (textOffset.y)
  for (const n of graph.nodes) {
    if (!n.icon || (!photoOf(n.icon) && shapeOf(n.icon) === 'rectangle')) continue
    const there = onSlate.get(idFor(`node:${n.key}`))
    const box = there || layout.get(n.key)
    const at = box && { x: 0, y: 0, width: box.width, height: box.height }
    const spot = iconSpot(n.role, at, cleanText(n.text), Number(n.icon.aspect) || 1, Number(there?.style?.fontSize) || DEFAULT_FONT, { linked: linkedNote(n), shape: shapeOf(n.shape) })
    if (spot) withIcon.set(n.key, wordsOffset(spot.height))
  }
  for (const n of graph.nodes) {
    const style = styleOf(n)
    // Words are centred (owner 2026-12-02); a note with an icon centres the icon and its words as one
    // group, the words moved down by half the icon's band, and is grouped with its icon (the group is
    // named by the note's id). The link badge sits in the note's corner, clear of them.
    if (withIcon.has(n.key)) Object.assign(style, { groupId: idFor(`node:${n.key}`), textYAlign: 'middle', textOffset: { x: 0, y: withIcon.get(n.key) } })
    else if (n.icon) Object.assign(style, { textYAlign: 'middle', textOffset: { x: 0, y: 0 }, groupId: null })
    // (a note linked before 2026-12-02 has its words at its bottom, under the old badge: back to the middle)
    else if (linkedNote(n) && n.colors?.textYAlign === undefined) Object.assign(style, { textYAlign: 'middle', textOffset: { x: 0, y: 0 } })
    items.set(`node:${n.key}`, { kind: 'note', key: `node:${n.key}`, graphKey: n.key, text: cleanText(n.text), shape: shapeOf(n.shape), style, link: n.link || null })
  }
  // Icons after every note, so each is drawn in front of its own.
  for (const n of graph.nodes) {
    if (!withIcon.has(n.key)) continue
    const color = iconColor(n.colors)
    const photo = photoOf(n.icon)
    // A vendor icon is the vendor's picture on a note of its own, with no fill or border of ours.
    if (photo) {
      items.set(`icon:${n.key}`, {
        kind: 'note', icon: true, key: `icon:${n.key}`, of: `node:${n.key}`, role: n.role || null, noteShape: shapeOf(n.shape), aspect: Number(n.icon.aspect) || 1, words: cleanText(n.text), linked: linkedNote(n),
        text: '', shape: 'rectangle', photo, style: { borderWidth: 0, groupId: idFor(`node:${n.key}`) }, link: null,
      })
      continue
    }
    items.set(`icon:${n.key}`, {
      kind: 'note', icon: true, key: `icon:${n.key}`, of: `node:${n.key}`, role: n.role || null, noteShape: shapeOf(n.shape), aspect: Number(n.icon.aspect) || 1, words: cleanText(n.text), linked: linkedNote(n),
      text: '', shape: shapeOf(n.icon), style: { backgroundColor: color, borderColor: color, borderWidth: 0, groupId: idFor(`node:${n.key}`) }, link: null,
    })
  }
  // a frame may sit in another (parent: its key, two deep at most): the outer one is drawn around the inner
  const frameKeys = new Set((graph.frames || []).map((f) => f.key))
  for (const f of graph.frames || []) items.set(`frame:${f.key}`, { kind: 'note', frame: true, key: `frame:${f.key}`, text: cleanText(f.text), shape: 'rectangle', style: { ...FRAME_STYLE }, members: f.members, inner: (graph.frames || []).filter((g) => g.parent === f.key && g.key !== f.key && frameKeys.has(g.key)).map((g) => `frame:${g.key}`), depth: f.parent && frameKeys.has(f.parent) ? 1 : 0, link: null })
  // the icons' credit (look.mjs iconCredits) only on a slate that shows an icon
  const legendNotes = (desired.notes || []).filter((n) => !(n.key === 'icons' && !withIcon.size))
  // the architecture views: one card, one note (a card drawn before 2026-12-02 as a box and a note per
  // row: the rows are no longer wanted, so the run removes them, R5, and the box takes their words)
  const card = c4 && legendNotes.length ? legendCard(legendNotes.map((n) => ({ ...n, text: cleanText(n.text) }))) : null
  if (card) {
    items.set('card:box', { kind: 'note', legend: true, card: { dx: 0, dy: 0, width: card.width, height: card.height }, key: 'card:box', text: card.text, shape: 'rectangle', style: { ...card.style, groupId: null, role: LEGEND_ROLE }, link: card.link, linkSoon: card.linkSoon })
  } else for (const n of legendNotes) items.set(`note:${n.key}`, { kind: 'note', legend: true, key: `note:${n.key}`, text: cleanText(n.text), shape: 'rectangle', style: { ...LEGEND_STYLE, textYAlign: 'middle', role: LEGEND_ROLE }, link: n.link || null, linkSoon: Boolean(n.linkSoon), anchor: n.anchor || 'legend' })

  // Places for new notes: the layout, moved to sit with the recipe's notes already on the slate
  // (the median shift of the ones placed), else to the right of everything on the slate.
  // Other agents' suggestions still waiting on this slate are in the way too: each is kept where it
  // was shown, so a note placed over one would land on it (two recipes' "Synced from" notes did).
  const obstacles = [...onSlate.values(), ...(ghosts || []).filter((g) => [g?.x, g?.y, g?.width, g?.height].every(Number.isFinite))]
  // The boards are drawn from their own model, not from notes: a new note goes clear of their room too.
  const rooms = (boards || []).filter((b) => [b?.x, b?.y, b?.width, b?.height].every(Number.isFinite)).map(({ x, y, width, height }) => ({ x, y, width, height }))
  // Where the recipe last put each of its notes (row.at): a note that is somewhere else now was moved
  // by a person, and stays where they put it.
  // A grid in frames that asks for it (graph.keepGrid) is laid out whole every run (R2): nothing of the
  // recipe's there counts as moved.
  const frozenGrid = graph.layout === 'grid' && Boolean(graph.keepGrid) && (graph.frames || []).length > 0
  const movedByPerson = (id) => {
    if (frozenGrid) return false
    const at = owned.get(id)?.at
    const note = onSlate.get(id)
    return Boolean(at && note && (Math.abs(note.x - at.x) > MOVED_BY || Math.abs(note.y - at.y) > MOVED_BY))
  }
  // A note the recipe may move: its own, on the slate, not locked, not a suggestion, not moved by a person.
  const movable = (id) => owned.get(id)?.owner === 'recipe' && !owned.get(id).pending && present.has(id) && !onSlate.get(id).locked && !movedByPerson(id)
  const frameBox = (b) => ({ x: b.x - 24, y: b.y - LAYOUT.frameTitle - 16, width: b.width + 48, height: b.height + LAYOUT.frameTitle + 40 })
  const want = boxOf([...layout.values(), ...(graph.frames || []).map((f) => boxOf((f.members || []).map((m) => layout.get(m)).filter(Boolean))).filter(Boolean).map(frameBox)])
  // Laying out again (R2): the status slate (layout 'fixed') every run, its notes to their places;
  // any other slate once, when the recipe's own notes on it no longer read at fit-to-screen and its
  // layout now would read clearly better (a slate drawn before rows wrapped, 12,000 points wide). Only
  // the recipe's own movable notes move; a person's notes, locked notes, suggestions and notes a
  // person moved stay where they are, and the recipe's notes are laid out clear of them.
  const fixed = graph.layout === 'fixed'
  let relayout = false
  let shift
  const graphIds = [...items.values()].filter((i) => (i.graphKey || i.frame) && !i.icon).map((i) => idFor(i.key)).filter(movable)
  // c4: a box of the recipe's own a person has not resized (its size is the one the recipe last gave it)
  const ownSize = (id) => {
    const size = owned.get(id)?.size
    const note = onSlate.get(id)
    return Boolean(note) && (!size || (Math.round(size.width) === Math.round(note.width) && Math.round(size.height) === Math.round(note.height)))
  }
  // c4: boxes drawn at an older look's size (before the 2026-12-01 polish) are laid out again once, at
  // their sizes now, so a view already drawn gets the new look
  const resized = c4 && graph.nodes.some((n) => {
    const id = idFor(`node:${n.key}`)
    const p = layout.get(n.key)
    const note = onSlate.get(id)
    return p && note && movable(id) && ownSize(id) && (Math.abs(note.width - p.width) > 1 || Math.abs(note.height - p.height) > 1)
  })
  if (fixed && want) {
    relayout = true
    shift = { dx: LAYOUT.margin - want.x, dy: LAYOUT.margin - want.y }
  } else if (allowRelayout && want) {
    const now = boxOf(graphIds.map((id) => onSlate.get(id)))
    // a grid in frames: every run, from the top left corner of the recipe's notes already there
    if (now && frozenGrid) {
      relayout = true
      shift = { dx: now.x - want.x, dy: now.y - want.y }
    } else if (now && ((graphIds.length >= 2 && fitZoom(now) < READABLE_ZOOM && fitZoom(want) >= fitZoom(now) * 1.25) || resized)) {
      relayout = true
      shift = { dx: now.x - want.x, dy: now.y - want.y }
    }
  }
  if (relayout) {
    // clear of the notes people added and other agents' suggestions (the recipe's own notes it keeps
    // where they are, a person's edit or move, stay inside the layout, as they were)
    const others = obstacles.filter((o) => !o.id || !owned.has(o.id))
    const target = { x: want.x + shift.dx, y: want.y + shift.dy, width: want.width, height: want.height }
    if (others.some((o) => overlaps(target, o))) {
      const around = boxOf(others)
      shift = { dx: around.x + around.width + LAYOUT.gapX * 2 - want.x, dy: shift.dy }
    }
  } else {
    const shifts = []
    for (const [key, place] of layout) {
      const at = onSlate.get(idFor(`node:${key}`))
      if (at && owned.has(at.id)) shifts.push({ dx: at.x - place.x, dy: at.y - place.y })
    }
    if (shifts.length) {
      const median = (list) => list.sort((a, b) => a - b)[Math.floor(list.length / 2)]
      shift = { dx: median(shifts.map((s) => s.dx)), dy: median(shifts.map((s) => s.dy)) }
    } else {
      const box = boxOf([...obstacles, ...rooms])
      shift = box ? { dx: box.x + box.width + LAYOUT.gapX * 2, dy: box.y + LAYOUT.frameTitle + 60 } : { dx: LAYOUT.margin, dy: LAYOUT.margin + LAYOUT.frameTitle + 60 }
    }
  }
  const placed = new Map() // key → box of new notes this run
  const finalAt = new Map() // key → box of the recipe's notes already there that this run moves or resizes
  const moved = new Map() // key → box of the recipe's notes a new layout moves this run
  // Where a frame's member is after this run, for the frame drawn around it: only members the recipe
  // places or keeps (a person's note, a locked one or one a person moved is not the frame's to hold).
  const memberBox = (key) => placed.get(key) || moved.get(key) || (movable(idFor(key)) ? onSlate.get(idFor(key)) : null)
  // The recipe's frame (already on the slate) a graph note belongs in: never an obstacle to its own
  // members, so a new member lands inside it rather than beside it.
  const frameOf = new Map()
  for (const f of graph.frames || []) for (const m of f.members || []) if (!frameOf.has(m)) frameOf.set(m, idFor(`frame:${f.key}`))
  // The legend card's top-left corner: where it is (its box on the slate), else beside the diagram at
  // its top left, clear of everything on the slate but the recipe's own notes this run removes.
  let cardAt = null
  // The diagram's boxes as they will stand: the recipe's frames and graph notes on the slate, and the ones placed this
  // run with the room a frame takes round them (its title above, its margin round), so the card never sits on a group's
  // label (owner 2026-12-17, PROD "How it ships": the "Synced from …" card lay over the first workflow's title).
  const diagramBoxes = () => {
    const out = []
    for (const item of items.values()) {
      if (!(item.graphKey || item.frame) || item.icon) continue
      const id = idFor(item.key)
      const box = placed.get(item.key) || moved.get(item.key) || onSlate.get(id)
      if (!box) continue
      out.push(item.frame || !frameOf.has(item.graphKey) ? box : frameBox(box))
    }
    return out
  }
  const cardAnchor = () => {
    if (cardAt) return cardAt
    const boxId = idFor('card:box')
    const there = onSlate.get(boxId)
    const size = items.get('card:box').card
    // where it is stays, unless the recipe may move it and the diagram has grown under it (a person's place is theirs)
    const clashes = (box) => diagramBoxes().some((b) => overlaps(box, b, 0))
    if (there && !(relayout && movable(boxId)) && !(movable(boxId) && clashes({ x: there.x, y: there.y, width: size.width, height: size.height }))) return (cardAt = { x: there.x, y: there.y })
    const around = want ? { x: want.x + shift.dx, y: want.y + shift.dy, width: want.width, height: want.height } : { x: shift.dx, y: shift.dy, width: 0, height: 0 }
    const spot = { x: Math.round(around.x - CARD.margin - size.width), y: Math.round(around.y), width: size.width, height: size.height }
    const leaving = (o) => o.id && owned.get(o.id)?.owner === 'recipe' && !items.has(owned.get(o.id).key)
    const mineCard = (o) => o.id && String(owned.get(o.id)?.key || '').startsWith('card:')
    const others = [...obstacles.filter((o) => !leaving(o) && !mineCard(o)), ...[...placed].filter(([k]) => !k.startsWith('card:')).map(([, b]) => b), ...diagramBoxes()]
    const free = freeSpot(spot, others)
    return (cardAt = { x: free.x, y: free.y })
  }
  const cardBox = (item) => {
    const a = cardAnchor()
    return { x: Math.round(a.x + item.card.dx), y: Math.round(a.y + item.card.dy), width: item.card.width, height: item.card.height }
  }
  const placeNew = (item) => {
    if (item.card) {
      const box = cardBox(item)
      placed.set(item.key, box)
      return box
    }
    if (item.icon) {
      // on its own note, wherever that note is now
      const of = placed.get(item.of) || moved.get(item.of) || onSlate.get(idFor(item.of))
      if (!of) return null
      const spot = iconSpot(item.role, of, item.words, item.aspect, Number(of.style?.fontSize) || DEFAULT_FONT, { linked: item.linked, shape: item.noteShape })
      if (!spot) return null
      placed.set(item.key, spot)
      return spot
    }
    let want
    const home = item.graphKey ? frameOf.get(item.graphKey) : null
    const homeBox = home && present.has(home) ? onSlate.get(home) : null
    if (item.graphKey && layout.has(item.graphKey)) {
      const p = layout.get(item.graphKey)
      want = { x: Math.round(p.x + shift.dx), y: Math.round(p.y + shift.dy), width: p.width, height: p.height }
    } else {
      want = { x: Math.round(shift.dx), y: Math.round(shift.dy - LAYOUT.frameTitle - 60), ...(item.link || item.linkSoon ? roomFor({ text: item.text, minSize: { height: noteHeight(item.text) }, link: true }) : { width: noteWidth(item.text), height: noteHeight(item.text) }) }
    }
    // a new layout's own places are its; elsewhere, clear of everything on the slate and placed so far
    // (inside its frame, below the title; the frame grows downward when it is full)
    if (relayout && item.graphKey && layout.has(item.graphKey)) {
      placed.set(item.key, want)
      return want
    }
    const others = [...obstacles.filter((o) => o.id !== home), ...(homeBox ? [] : rooms), ...placed.values()]
    const spot = homeBox ? frameSpot(want, homeBox, others) : freeSpot(want, others)
    placed.set(item.key, spot)
    return spot
  }

  // Notes: add new ones (frames sized around their members, so placed last, but added first: a frame
  // is drawn behind its notes), update the recipe's own.
  // (an inner frame before the frame around it, which is sized around it)
  const order = [...items.values()].sort((a, b) => Number(Boolean(a.frame)) - Number(Boolean(b.frame)) || (b.depth || 0) - (a.depth || 0))
  const frameAdds = []
  // members already on the slate of a frame added now: brought in front of it after the add (a frame
  // added around notes kept earlier is otherwise drawn over them)
  const frontOf = []
  for (const item of order) {
    const id = idFor(item.key)
    const hash = contentHash([item.text, item.shape, item.style, item.link, ...(item.photo ? [item.photo.url] : [])])
    const mine = owned.get(id)
    const ofId = item.icon ? idFor(item.of) : null
    if (isPersons(id)) {
      stats.keptByPerson += 1
      continue
    }
    if (!exists(id)) {
      if (mine && !mine.pending && !waiting.has(id)) continue // deleted by a person: flipped above
      // an icon is added only to a note of the recipe's own, there or added now
      if (item.icon && (isPersons(ofId) || onSlate.get(ofId)?.locked || !(placed.has(item.of) || (present.has(ofId) && owned.has(ofId))))) continue
      // an icon for a note already there is part of its restyle
      if (item.icon && !placed.has(item.of) && !restyleGo.has(item.of)) {
        if (restyleLeft < 1 || restyleWaits.has(item.of)) {
          stats.restyleDeferred += 1
          continue
        }
        restyleLeft -= 1
      }
      let box
      if (item.frame) {
        const around = boxOf([...(item.members || []).map((m) => memberBox(`node:${m}`)), ...(item.inner || []).map((k) => placed.get(k) || moved.get(k) || onSlate.get(idFor(k)))].filter(Boolean))
        if (!around) continue
        box = frameBox(around)
        placed.set(item.key, box)
        for (const m of item.members || []) {
          const memberId = idFor(`node:${m}`)
          if (!placed.has(`node:${m}`) && present.has(memberId) && !onSlate.get(memberId)?.locked) {
            frontOf.push(memberId)
            // its icon stays in front of it
            const iconId = idFor(`icon:${m}`)
            if (items.has(`icon:${m}`) && present.has(iconId) && !onSlate.get(iconId)?.locked) frontOf.push(iconId)
          }
        }
      } else box = placeNew(item)
      if (!box) continue
      ;(item.frame ? frameAdds : ops.add).push({
        // (a photo note takes its picture, and no shape or words of its own)
        kind: 'add_nodes', count: 1, ids: [id], ...(item.photo ? { photo: item.photo } : { shape: item.shape, text: item.text }),
        x: box.x, y: box.y, width: Math.round(Math.min(5000, box.width)), height: Math.round(Math.min(5000, box.height)),
        style: { ...item.style, ...(item.link && { link: item.link }) },
      })
      ownedUpdates.push(row(id, item.key, 'note', hash, { at: { x: Math.round(box.x), y: Math.round(box.y) }, ...(c4 && item.graphKey && { size: { width: Math.round(Math.min(5000, box.width)), height: Math.round(Math.min(5000, box.height)) } }) }))
      // an icon goes with its note: the counts people read name notes, not their icons
      if (!item.icon) stats.added += 1
      continue
    }
    if (waiting.has(id) && !present.has(id)) continue // its suggestion still waits
    // an icon whose note is gone goes too (below), not restyled first
    if (item.icon && !present.has(ofId) && !placed.has(item.of)) continue
    const note = onSlate.get(id)
    if (!mine) {
      // a note with the recipe's id the recipe has no record of: someone else's, left alone
      stats.keptByPerson += 1
      continue
    }
    if (note.locked) {
      stats.keptByPerson += 1
      continue
    }
    // where a new layout puts it (a frame: around its members' places; the status slate's notes keep
    // their sizes too, a graph's notes only move)
    const geometry = {}
    if (relayout && movable(id)) {
      let to = null
      if (item.frame) {
        const around = boxOf([...(item.members || []).map((m) => memberBox(`node:${m}`)), ...(item.inner || []).map((k) => moved.get(k) || placed.get(k) || onSlate.get(idFor(k)))].filter(Boolean))
        if (around) to = frameBox(around)
        else if (frozenGrid) {
          // a grid's frame that holds none of the recipe's notes now: an empty box, so it goes (a later
          // run draws it again round the first note of its own it holds)
          ops.remove.push({ kind: 'delete_nodes', target: { ids: [id] } })
          ownedRemovals.push(id)
          continue
        }
      } else if (item.icon) {
        // an icon goes with its note
        if (moved.has(item.of)) to = iconSpot(item.role, moved.get(item.of), item.words, item.aspect, Number(onSlate.get(ofId)?.style?.fontSize) || DEFAULT_FONT, { linked: item.linked, shape: item.noteShape }) || iconBox(item.role, moved.get(item.of), item.aspect)
      } else if (item.graphKey && layout.has(item.graphKey)) {
        const p = layout.get(item.graphKey)
        const sized = fixed || (c4 && ownSize(id))
        to = { x: p.x + shift.dx, y: p.y + shift.dy, width: sized ? p.width : note.width, height: sized ? p.height : note.height }
      }
      if (to) {
        for (const k of ['x', 'y', 'width', 'height']) if (Math.round(note[k]) !== Math.round(to[k])) geometry[k] = capSize(k, to[k])
        moved.set(item.key, { ...to, id })
      }
    }
    // a card row (or its box) goes to its place on the card; an icon to its band on its note (a view
    // drawn with an older look's geometry); never one a person moved
    // (moves wait, as a layout does, when the run's budget has no room: allowRelayout)
    if (allowRelayout && !Object.keys(geometry).length && !movedByPerson(id)) {
      let to = null
      if (item.card && (relayout || !movedByPerson(idFor('card:box')))) to = cardBox(item)
      else if (item.icon && present.has(ofId) && !isPersons(ofId) && !onSlate.get(ofId)?.locked && !movedByPerson(ofId)) {
        const of = onSlate.get(ofId)
        to = iconSpot(item.role, of, item.words, item.aspect, Number(of.style?.fontSize) || DEFAULT_FONT, { linked: item.linked, shape: item.noteShape })
      }
      // a line about a slate that is not the recipe's own ("Synced with …"), drawn when a board's room was not known
      else if (item.legend && !item.card && !desired.graph && !desired.boards && rooms.some((b) => overlaps(note, b, 0))) {
        const spot = freeSpot({ x: shift.dx, y: shift.dy - LAYOUT.frameTitle - 60, width: note.width, height: note.height }, [...obstacles.filter((o) => o.id !== id), ...rooms, ...placed.values(), ...moved.values()])
        moved.set(item.key, { ...spot, id })
        to = spot
      }
      if (to) for (const k of ['x', 'y', 'width', 'height']) if (Math.abs(Math.round(note[k]) - Math.round(to[k])) > 1) geometry[k] = capSize(k, to[k])
    }
    // where the recipe put it, to tell a person's move from its own later (R2)
    const placedAt = { x: Math.round(geometry.x ?? note.x), y: Math.round(geometry.y ?? note.y) }
    const stamp = !movedByPerson(id) && (mine.at?.x !== placedAt.x || mine.at?.y !== placedAt.y) ? { at: placedAt } : {}
    if (c4 && item.graphKey && (geometry.width !== undefined || geometry.height !== undefined)) stamp.size = { width: Math.round(geometry.width ?? note.width), height: Math.round(geometry.height ?? note.height) }
    if (mine.hash === hash && !Object.keys(geometry).length && !(item.frame && (item.members || []).some((m) => placed.has(`node:${m}`)))) {
      stats.unchanged += 1
      if (stamp.at) ownedUpdates.push({ ...mine, ...stamp, updated: now })
      continue
    }
    const changes = { ...geometry }
    if (item.frame && !note.locked && !relayout) Object.assign(changes, growFrame(note, [...(item.members || []).map((m) => placed.get(`node:${m}`)), ...(item.inner || []).map((k) => placed.get(k))].filter(Boolean)))
    // a frame grown (never a person's move) is where the recipe put it now
    if (!movedByPerson(id) && (changes.x !== undefined || changes.y !== undefined)) stamp.at = { x: Math.round(changes.x ?? note.x), y: Math.round(changes.y ?? note.y) }
    const grown = Object.keys(changes).length > 0
    if (note.text !== item.text) changes.text = item.text
    // a link the recipe moved on (a box that now drills one level deeper): the note's own link follows
    // (a note a person changed is theirs: R3 has already left it out)
    const linkNow = typeof note.link === 'string' ? note.link : note.link?.data ?? note.link?.url ?? null
    if (!item.icon && !item.frame && (item.link ?? null) !== linkNow && (item.link || linkNow)) changes.link = item.link ?? null
    const looks = {}
    // (a vendor icon's picture is set when its note is added; a note already there keeps its art)
    if (!item.frame && !item.photo && note.shape !== shapeName(item.shape)) {
      looks.shape = item.shape
      if (item.icon) {
        // a new icon is placed afresh on its note, in its own proportions
        const of = moved.get(item.of) || onSlate.get(ofId)
        const spot = of && (iconSpot(item.role, of, item.words, item.aspect, Number(of.style?.fontSize) || DEFAULT_FONT, { linked: item.linked, shape: item.noteShape }) || iconBox(item.role, of, item.aspect))
        if (spot) Object.assign(looks, spot)
      } else if (typeof item.shape === 'object') Object.assign(looks, { width: geometry.width ?? Math.round(note.width), height: geometry.height ?? Math.round(note.height) })
      // (an outline keeps the note's own size: the engine would otherwise keep the outline's proportions)
    }
    for (const key of RESTYLE_KEYS) if (item.style[key] !== undefined && !sameLook(key, note.style[key], item.style[key])) looks[key] = item.style[key]
    // a restyle costs its update, and the add of its new icon (it goes with it)
    const newIcon = item.graphKey && items.has(`icon:${item.graphKey}`) && !exists(idFor(`icon:${item.graphKey}`)) && !(owned.get(idFor(`icon:${item.graphKey}`)) && !owned.get(idFor(`icon:${item.graphKey}`)).pending)
    const cost = 1 + (newIcon ? 1 : 0)
    const deferred = Object.keys(looks).length > 0 && restyleLeft < cost
    if (deferred) {
      stats.restyleDeferred += 1
      restyleWaits.add(item.key)
    } else if (Object.keys(looks).length) {
      stats.restyled += 1
      restyleLeft -= cost
      if (newIcon) restyleGo.add(item.key)
      Object.assign(changes, looks)
    }
    if (['x', 'y', 'width', 'height'].some((k) => changes[k] !== undefined)) finalAt.set(item.key, { x: changes.x ?? note.x, y: changes.y ?? note.y, width: changes.width ?? note.width, height: changes.height ?? note.height })
    if (Object.keys(changes).length) {
      ops.update.push({ kind: 'update_nodes', target: { ids: [id] }, changes })
      if (!grown || Object.keys(changes).some((k) => !['x', 'y', 'width', 'height'].includes(k))) stats.updated += 1
      else stats.unchanged += 1
    } else stats.unchanged += 1
    // a look left for a later run keeps the old hash, so that run sees the change
    ownedUpdates.push({ ...mine, hash: deferred ? mine.hash : hash, ...stamp, updated: now })
  }
  ops.add = [...frameAdds, ...ops.add]
  if (frontOf.length) ops.update.unshift({ kind: 'update_nodes', target: { ids: [...new Set(frontOf)] }, changes: { order: 'front' } })

  // Lines between the recipe's notes.
  const wantedLines = new Map()
  // an end is a note, or a frame (a container's own line to its database starts at its frame)
  const endOf = (k) => (items.has(`node:${k}`) ? `node:${k}` : items.has(`frame:${k}`) ? `frame:${k}` : null)
  for (const e of graph.edges) {
    const a = endOf(e.from)
    const b = endOf(e.to)
    if (!a || !b) continue
    const from = idFor(a)
    const to = idFor(b)
    if (from === to) continue
    const lineType = LINE_TYPES.has(e.lineType) ? e.lineType : c4 ? 'orthogonal' : null
    wantedLines.set(connectorId(from, to), { from, to, ends: [a, b], label: String(e.label || '').slice(0, 500), style: e.style || null, ...(lineType && { lineType }), ...(e.both && { both: true }) })
  }
  const endsReady = (id) => exists(id) || ops.add.some((op) => op.ids[0] === id)
  // c4: each label where it is clear of every box and every other label (routes.mjs), from where the
  // notes are after this run
  const labelAt = new Map()
  if (c4) {
    const boxes = new Map()
    for (const [key, item] of items) {
      const id = idFor(key)
      const b = placed.get(key) || finalAt.get(key) || moved.get(key) || onSlate.get(id)
      if (!b) continue
      // a frame is in the way only with its title
      boxes.set(id, item.frame ? { x: b.x, y: b.y, width: Math.min(b.width, item.text.length * 9 + 24), height: LAYOUT.frameTitle } : { x: b.x, y: b.y, width: b.width, height: b.height })
    }
    for (const [id, note] of onSlate) if (!boxes.has(id) && !(owned.get(id)?.owner === 'recipe' && !items.has(owned.get(id).key))) boxes.set(id, note)
    const ends = new Map([...wantedLines].map(([lineId, line]) => [lineId, line]))
    // a line's ends are its notes' whole boxes (a frame end too)
    const endBox = (key) => { const b = placed.get(key) || finalAt.get(key) || moved.get(key) || onSlate.get(idFor(key)); return b && { x: b.x, y: b.y, width: b.width, height: b.height } }
    const withEnds = new Map(boxes)
    for (const line of ends.values()) for (const k of line.ends) if (endBox(k)) withEnds.set(`end:${k}`, endBox(k))
    // the boxes the engine routes an orthogonal line around (ortho-route.mjs): every note but frames
    // (lines cross them), a box's own icon (inside the box) and the legend card's rows (inside the card)
    const itemOfId = new Map([...items].map(([k, it]) => [idFor(k), it]))
    const keyOfId = new Map([...items.keys()].map((k) => [idFor(k), k]))
    const solid = [...boxes].filter(([id]) => !itemOfId.get(id)?.frame && !itemOfId.get(id)?.icon && !(itemOfId.get(id)?.card && keyOfId.get(id) !== 'card:box'))
    const othersOf = (line) => {
      const [ia, ib] = [idFor(line.ends[0]), idFor(line.ends[1])]
      return solid.filter(([id]) => id !== ia && id !== ib).map(([, o]) => o)
    }
    // the frames a line crosses, as the engine routes past them (owner 2026-12-06): each frame's whole box
    // with its title's band (titleBandOf, from the words and style the frame is drawn with), so a line goes
    // around "Main app service [Meteor on Node]" and does not run down a frame's border
    const frameBoxes = []
    for (const [key, item] of items) {
      if (!item.frame) continue
      const id = idFor(key)
      const b = placed.get(key) || finalAt.get(key) || moved.get(key) || onSlate.get(id)
      if (!b) continue
      const title = titleBandOf({ x: b.x, y: b.y, width: b.width, height: b.height, text: item.text, fontSize: FRAME_STYLE.fontSize, textXAlign: FRAME_STYLE.textXAlign, textYAlign: FRAME_STYLE.textYAlign })
      frameBoxes.push([id, { x: b.x, y: b.y, width: b.width, height: b.height, ...(title && { title }) }])
    }
    const framesOf = (line) => {
      const [ia, ib] = [idFor(line.ends[0]), idFor(line.ends[1])]
      return frameBoxes.filter(([id]) => id !== ia && id !== ib).map(([, f]) => f)
    }
    // a line that even routed around the boxes runs through one is drawn straight where that is clear
    for (const line of ends.values()) {
      if (line.lineType !== 'orthogonal') continue
      const [a, b] = line.ends.map(endBox)
      if (!a || !b) continue
      line.lineType = lineTypeFor(a, b, othersOf(line), framesOf(line))
    }
    const spots = placeLabels([...ends].map(([lineId, l]) => ({ id: lineId, from: `end:${l.ends[0]}`, to: `end:${l.ends[1]}`, label: l.label, type: l.lineType, obstacles: [...othersOf(l), ...framesOf(l)] })), new Map([...boxes, ...[...withEnds].filter(([k]) => k.startsWith('end:'))].map(([k, v]) => [k, v])))
    for (const [lineId, spot] of spots) {
      labelAt.set(lineId, Math.round(spot.at * 100) / 100)
      // (the words as drawn: shorter where only that fits)
      if (spot.label !== ends.get(lineId).label) ends.get(lineId).label = spot.label
    }
  }
  for (const [lineId, line] of wantedLines) {
    const mine = owned.get(lineId)
    if (mine?.owner === 'person') {
      stats.keptByPerson += 1
      continue
    }
    const there = linesOnSlate.get(lineId)
    // c4: a labelled line's words at the views' size (routes.mjs ARCH_LABEL_SIZE), which the label places were measured at
    const sized = c4 && line.label ? { labelFontSize: ARCH_LABEL_SIZE } : null
    // once, on a line drawn before the views named a size (none on it): a size on the line, a person's or an agent's
    // (labelFontSize is not an ownership prop, so the line stays the recipe's), is kept, never reset every run
    const resize = sized && there && !Number.isFinite(there.labelFontSize) ? sized : null
    const hash = contentHash([line.label, line.style, ...(line.lineType ? [line.lineType] : []), ...(line.both ? ['both'] : [])])
    if (!there) {
      if (mine && !mine.pending) continue // a person removed it
      if (waiting.has(lineId)) continue
      if (!endsReady(line.from) || !endsReady(line.to)) continue
      const style = { showChildArrow: true, ...(line.label && { label: line.label }), ...(line.style === 'dashed' && { lineType: 'dashed' }), ...(line.lineType && { lineType: line.lineType }), ...(line.both && { showParentArrow: true }), ...(labelAt.has(lineId) && labelAt.get(lineId) !== 0.5 && { labelPosition: labelAt.get(lineId) }), ...sized }
      ops.connect.push({ kind: 'connect_nodes', from: { ids: [line.from] }, to: { ids: [line.to] }, ids: [lineId], style })
      ownedUpdates.push(row(lineId, `line:${line.ends[0]}>${line.ends[1]}`, 'connector', hash, { ends: line.ends }))
      continue
    }
    if (mine && mine.hash !== hash && (there.label !== line.label || (line.lineType && there.lineType !== line.lineType))) {
      ops.relabel.push({ kind: 'update_connections', connectionIds: [lineId], changes: { label: line.label, ...(line.lineType && there.lineType !== line.lineType && { lineType: line.lineType }), ...(labelAt.has(lineId) && Math.abs((there.labelPosition ?? 0.5) - labelAt.get(lineId)) > 0.005 && { labelPosition: labelAt.get(lineId) }), ...resize } })
      ownedUpdates.push({ ...mine, hash, updated: now })
    } else if (mine && allowRelayout && line.label && labelAt.has(lineId) && Math.abs((there.labelPosition ?? 0.5) - labelAt.get(lineId)) > 0.005) {
      // a label moved clear of what is around it now (the line itself is unchanged)
      ops.relabel.push({ kind: 'update_connections', connectionIds: [lineId], changes: { labelPosition: labelAt.get(lineId), ...resize } })
    } else if (mine && resize) {
      // a label drawn before the views named their size (the engine's 13 px, 2026-12-17): the line keeps its words and place
      ops.relabel.push({ kind: 'update_connections', connectionIds: [lineId], changes: resize })
    }
  }

  // What the source no longer has.
  const goneKeys = gone ? new Set(gone.map((k) => (String(k).includes(':') ? k : `node:${k}`))) : null
  for (const [id, mine] of owned) {
    if (mine.gone) continue
    const stillWanted = mine.kind === 'connector' ? wantedLines.has(id) : items.has(mine.key)
    // incremental: only what the source said is gone (a line goes with either end, or by its own key)
    // an icon goes with its note: the source dropped the part, or a person deleted the note
    const iconOf = String(mine.key).startsWith('icon:') ? `node:${String(mine.key).slice(5)}` : null
    const orphan = Boolean(iconOf) && !present.has(idFor(iconOf)) && !placed.has(iconOf)
    const removed = orphan || (goneKeys
      ? (mine.kind === 'connector' ? !stillWanted && (goneKeys.has(mine.key) || (mine.ends || []).some((k) => goneKeys.has(k))) : goneKeys.has(mine.key) || (iconOf && goneKeys.has(iconOf)))
      : !stillWanted)
    if (!removed) continue
    if (mine.owner === 'person') {
      // (an icon a person changed stays where they left it, with no comment)
      if (mine.kind === 'note' && present.has(id) && !orphan) {
        comments.push({ noteId: id, text: `Removed from ${source || 'the source'}.` })
        ownedUpdates.push({ ...mine, gone: true, updated: now })
      }
      continue
    }
    if (mine.kind === 'connector') {
      const there = linesOnSlate.get(id)
      if (there && !ops.remove.some((op) => op.target.ids.includes(there.from) || op.target.ids.includes(there.to))) ops.disconnect.push({ kind: 'disconnect_nodes', from: { ids: [there.from] }, to: { ids: [there.to] } })
      ownedRemovals.push(id)
      continue
    }
    if (present.has(id)) {
      const note = onSlate.get(id)
      if (note.locked) {
        stats.keptByPerson += 1
        continue
      }
      ops.remove.push({ kind: 'delete_nodes', target: { ids: [id] } })
      if (!iconOf) stats.removed += 1
    }
    ownedRemovals.push(id)
  }

  const operations = [...ops.add, ...ops.update, ...ops.connect, ...ops.relabel, ...ops.disconnect, ...ops.remove]
  // one delete_nodes for many notes
  const plans = []
  for (let start = 0; start < operations.length; start += OPS_PER_PLAN) {
    plans.push({ message: planMessage(stats, desired.name), operations: operations.slice(start, start + OPS_PER_PLAN) })
  }
  return { plans, ownedUpdates, ownedRemovals: [...new Set(ownedRemovals)], comments, stats, ops: operations.length, relayout: relayout && !fixed }
}

// The most cards a workshop board holds (the engine refuses a card past it: "A workshop can have up to 24 cards").
export const BOARD_CARD_LIMIT = 24

const planMessage = (stats, name) => {
  const parts = []
  if (stats.added) parts.push(`${stats.added} added`)
  if (stats.updated) parts.push(`${stats.updated} updated`)
  if (stats.removed) parts.push(`${stats.removed} removed`)
  return `Kept ${String(name || 'this slate').slice(0, 60)} up to date${parts.length ? ': ' + parts.join(', ') : ''}`
}

/** What a run left on a card, in short: the next run changes nothing while the source says the same. */
export const cardHash = (label, lane) => contentHash([label, lane])

/** The most columns a board holds (the engine refuses a sixth). */
export const BOARD_LANE_LIMIT = 5

// The library's boards that take any columns and come without cards. Every other one keeps the columns it came with and brings
// made-up sample cards, which would stand on the slate as if they were the team's.
const TAKES_ANY_LANES = Object.freeze(['team-board', 'now-next-later', 'retro', 'triage'])

/** The library's board a recipe's cards go on: the one asked for where it can hold the recipe's own columns, else a team board. */
export const boardThatHolds = (component) => (TAKES_ANY_LANES.includes(component) ? component : 'team-board')

/** A recipe's board with no more columns than a board holds: the last ones share "Other" (its own, when it has one). → { board, together: labels in it } */
export function fitLanes(board) {
  const lanes = board.lanes || []
  if (lanes.length <= BOARD_LANE_LIMIT) return { board, together: [] }
  const other = lanes.find((l) => boardText(l.label).toLowerCase() === 'other') || { key: 'other-columns', label: 'Other' }
  const named = lanes.filter((l) => l !== other)
  const rest = named.slice(BOARD_LANE_LIMIT - 1)
  const shared = new Set(rest.map((l) => l.key))
  return {
    board: { ...board, lanes: [...named.slice(0, BOARD_LANE_LIMIT - 1), other], cards: (board.cards || []).map((card) => (shared.has(card.lane) ? { ...card, lane: other.key } : card)) },
    together: rest.map((l) => l.label),
  }
}

/**
 * A board's edits (workshop_edits) toward the cards a run wants.
 *   desired   { key, component, title, lanes: [{ key, label }], cards: [{ key, label, lane, reclaim? }], keepRules? }
 *   current   { lanes: [{ id, label }], cards: [{ id, label, laneId }], rules?: [{ id, kind }] } as the board stands, or null
 *   owned     Map<cardId, RecipeNote> (kind card/lane), keyed by the board item id
 *   touched   Map<itemId, Set<prop>> (a person moved, renamed or removed a card)
 *   strays    Map<cardId, 'recipe' | 'person' | 'before'>: who the cards without a row are (runner.mjs strayCards); 'before': not
 *             known, on a board from before every card had its row. null (Slatebox Live): cards without a row are left alone
 * Cards are found by their recipe key through owned (row.key); new cards are matched back to keys
 * after they are made (the runner reads the board again: matchNewCards).
 * A board the recipe just added drops its component's own working rules (a team board's three-card
 * limit on Doing, its no-skipping path), unless desired.keepRules: the board follows a source outside
 * Slatebox, whose items are where they are; a rule a person adds later is theirs and stays.
 * A card a person only moved (lane, nothing else) is theirs until the source changes that item
 * again: card.reclaim says it did, and the card follows the source once more (the sheet's and
 * Linear's "the source wins" rule).
 * Edits go lanes first, then removed cards, then renames and moves, then new cards: a board holds at
 * most BOARD_CARD_LIMIT cards and refuses the whole batch at the first card past it, so what leaves
 * makes room before what arrives. New cards a full board still has no room for are left out, the
 * last of desired.cards first (a recipe lists its cards first-wanted first: newest first); capped
 * counts them.
 * → { edits, lanesToAdd, stats, ownedUpdates, ownedRemovals, capped }
 */
export function reconcileBoard({ desired, current, owned = new Map(), touched = new Map(), strays = null, instanceId, slateId, now = new Date() }) {
  const cur = current || { lanes: [], cards: [] }
  const present = new Set([...cur.cards.map((c) => c.id), ...cur.lanes.map((l) => l.id)])
  const { changed: flipped, dropped } = flipTouched(owned, touched, present, now)
  const stats = { added: 0, updated: 0, removed: 0, keptByPerson: 0, unchanged: 0 }
  const ownedUpdates = [...flipped]
  const ownedRemovals = [...dropped]
  const edits = []
  const byKey = new Map([...owned.values()].map((r) => [r.key, r]))
  const laneId = new Map()
  // A board the recipe just added holds its component's own empty lanes (a team board's To do,
  // Doing, Review, Done, Won't do), and a board holds at most five: those lanes are renamed to the
  // recipe's, and any left over removed. Only while the board is untouched: no cards, and no lane
  // the recipe already keeps (after that, a lane someone adds is theirs).
  const fresh = cur.cards.length === 0 && ![...owned.values()].some((r) => r.kind === 'lane')
  // On a fresh board the component's lanes are taken in their order (renamed where the words differ),
  // so the board's lanes stand in the recipe's order.
  const spare = fresh ? [...cur.lanes] : []
  const laneEdits = fresh && !desired.keepRules ? (cur.rules || []).filter((r) => typeof r?.id === 'string').map((r) => ({ kind: 'remove_rule', rule: r.id, key: `rule:${r.id}` })) : []
  for (const named of desired.lanes || []) {
    // the words the board takes (a longer or marked-up label is refused): compared and sent as such
    const lane = { ...named, label: boardText(named.label) }
    const rowFor = byKey.get(`lane:${lane.key}`)
    const there = rowFor && cur.lanes.find((l) => l.id === rowFor.noteId)
    const byLabel = cur.lanes.find((l) => l.label.trim().toLowerCase() === lane.label.trim().toLowerCase())
    const found = there || (!fresh && byLabel)
    if (found) {
      laneId.set(lane.key, found.id)
      if (!rowFor) ownedUpdates.push({ _id: boardItemRowId(instanceId, slateId, `board:${desired.key}`, found.id), instanceId, slateId, noteId: found.id, key: `lane:${lane.key}`, kind: 'lane', owner: byLabel && !there ? 'person' : 'recipe', personProps: [], hash: contentHash(lane.label), gone: false, updated: now })
    } else if (spare.length) {
      const reuse = spare.shift()
      if (reuse.label !== lane.label) laneEdits.push({ kind: 'rename_lane', lane: reuse.id, label: lane.label, key: `lane:${lane.key}` })
      laneId.set(lane.key, reuse.id)
      ownedUpdates.push({ _id: boardItemRowId(instanceId, slateId, `board:${desired.key}`, reuse.id), instanceId, slateId, noteId: reuse.id, key: `lane:${lane.key}`, kind: 'lane', owner: 'recipe', personProps: [], hash: contentHash(lane.label), gone: false, updated: now })
    } else {
      laneEdits.push({ kind: 'add_lane', label: lane.label, key: `lane:${lane.key}` })
      laneId.set(lane.key, lane.label)
    }
  }
  if ((desired.lanes || []).length >= 2) for (const left of spare) laneEdits.push({ kind: 'remove_lane', lane: left.id, key: `lane-default:${left.id}` })
  edits.push(...laneEdits)
  // by kind, sent in this order after the lane edits (see above)
  const removes = []
  const changes = []
  const adds = []
  const wanted = new Set()
  // Cards without a row, as the runner read them (strays): one that says what a wanted card says is never drawn beside it. It is the
  // recipe's again when that is known, else a person's; what is known to be the recipe's and wanted no more goes.
  const free = strays ? cur.cards.filter((c) => !owned.has(c.id)) : []
  const strayFor = (label, lane) => {
    const same = free.filter((c) => c.label === label)
    const found = same.find((c) => strays.get(c.id) === 'recipe') || same.find((c) => strays.get(c.id) === 'before' && c.laneId === lane) || same[0]
    if (!found) return null
    free.splice(free.indexOf(found), 1)
    return { id: found.id, ours: strays.get(found.id) === 'recipe' || (strays.get(found.id) === 'before' && found.laneId === lane) }
  }
  for (const asked of desired.cards || []) {
    // the words the board takes: a label past 80 characters (a long pull request title) or with < >
    // is refused, and the run fails; so is one a recipe kept from an earlier run (stored history)
    const card = { ...asked, label: boardText(asked.label) }
    const key = `card:${card.key}`
    wanted.add(key)
    let mine = byKey.get(key)
    const lane = laneId.get(card.lane) || card.lane
    // (a person who takes away one of two keeps the other)
    const takenAway = mine?.owner === 'person' && !cur.cards.some((c) => c.id === mine.noteId)
    const stray = !mine || (takenAway && free.some((c) => c.label === card.label && strays.get(c.id) === 'recipe')) ? strayFor(card.label, lane) : null
    if (stray) {
      if (mine) ownedRemovals.push(mine.noteId)
      mine = { _id: boardItemRowId(instanceId, slateId, `board:${desired.key}`, stray.id), instanceId, slateId, noteId: stray.id, key, kind: 'card', owner: stray.ours ? 'recipe' : 'person', personProps: stray.ours ? [] : ['label'], hash: null, gone: false, pending: false, updated: now }
      ownedUpdates.push(mine)
    }
    if (mine?.owner === 'person') {
      const onlyMoved = (mine.personProps || []).length > 0 && mine.personProps.every((p) => p === 'lane' || p === 'laneId')
      if (!card.reclaim || !onlyMoved) {
        stats.keptByPerson += 1
        continue
      }
      // the source changed this item again: the card is the recipe's once more, and follows it
      mine = { ...mine, owner: 'recipe', personProps: [], hash: null, updated: now }
      byKey.set(key, mine)
      ownedUpdates.push(mine)
    }
    const there = mine && cur.cards.find((c) => c.id === mine.noteId)
    if (!there) {
      if (mine && !mine.pending) continue // a person removed it
      adds.push({ kind: 'add_card', lane, label: card.label, key })
      continue
    }
    const hash = cardHash(card.label, card.lane)
    if (mine.hash === hash) {
      stats.unchanged += 1
      continue
    }
    const editsBefore = changes.length
    if (there.label !== card.label) changes.push({ kind: 'rename_card', card: there.id, label: card.label })
    if (laneId.get(card.lane) && there.laneId !== laneId.get(card.lane)) changes.push({ kind: 'move_card', card: there.id, lane: laneId.get(card.lane) })
    // a card already as wanted (its row's hash was from before) is unchanged: only its hash is recorded
    if (changes.length > editsBefore) stats.updated += 1
    else stats.unchanged += 1
    // wrote: what this run leaves on the card (its lane's words where the lane is new: the runner puts the id)
    ownedUpdates.push({ ...mine, hash, wrote: { label: card.label, lane: laneId.get(card.lane) || there.laneId }, updated: now })
  }
  for (const left of free) {
    if (strays.get(left.id) !== 'recipe') continue
    removes.push({ kind: 'remove_card', card: left.id })
    stats.removed += 1
  }
  for (const mine of owned.values()) {
    if (mine.kind !== 'card' || wanted.has(mine.key) || mine.gone) continue
    if (mine.owner === 'person') continue
    if (cur.cards.some((c) => c.id === mine.noteId)) {
      removes.push({ kind: 'remove_card', card: mine.noteId })
      stats.removed += 1
    }
    ownedRemovals.push(mine.noteId)
  }
  // a full board: the new cards past its limit wait (the last asked for first)
  const room = Math.max(0, BOARD_CARD_LIMIT - (cur.cards.length - removes.length))
  const capped = Math.max(0, adds.length - room)
  const kept = capped ? adds.slice(0, adds.length - capped) : adds
  stats.added += kept.length
  edits.push(...removes, ...changes, ...kept)
  return { edits, stats, ownedUpdates, ownedRemovals, capped }
}

/**
 * The recipe's cards that do not say what it last wrote on them, or stand in another lane: a person's (or a person's own card
 * on the number of one taken away). Read off the board, as the slate's log names the cards of its first board only.
 * A row from before 2.101.1 has no `wrote`: its words are told by its hash, and one with neither is taken as it is this once.
 *   → Map<cardId, Set<'label' | 'lane'>>, as touchedSince
 */
export function changedByPeople(current, owned, desired = {}) {
  const rows = [...owned.values()]
  const lanes = new Set([...rows.filter((r) => r.kind === 'lane').map((r) => r.key.replace(/^lane:/, '')), ...(desired.lanes || []).map((l) => l.key), ...(desired.cards || []).map((c) => c.lane)])
  const out = new Map()
  for (const card of current?.cards || []) {
    const row = owned.get(card.id)
    if (row?.kind !== 'card') continue
    const props = new Set()
    if (row.wrote) {
      if (row.wrote.label !== card.label) props.add('label')
      if (row.wrote.lane && row.wrote.lane !== card.laneId) props.add('lane')
    } else if (row.hash && row.hash !== contentHash(row.key) && ![...lanes].some((lane) => row.hash === cardHash(card.label, lane))) props.add('label')
    if (props.size) out.set(card.id, props)
  }
  return out
}

/**
 * After add_card and add_lane edits: the new items' ids matched back to their keys, by label and lane. A board gives the lowest
 * free number, so an item added where these edits took one away has that one's id.
 */
export function matchNewItems(edits, before, after) {
  const known = new Set([...(before?.cards || []).map((c) => c.id), ...(before?.lanes || []).map((l) => l.id)])
  for (const edit of edits) if (edit.kind === 'remove_card') known.delete(edit.card?.id ?? edit.card)
  for (const edit of edits) if (edit.kind === 'remove_lane') known.delete(edit.lane)
  const out = []
  for (const edit of edits) {
    if (edit.kind === 'add_lane') {
      const lane = after.lanes.find((l) => !known.has(l.id) && l.label === edit.label)
      if (lane) {
        known.add(lane.id)
        out.push({ key: edit.key, id: lane.id, kind: 'lane' })
      }
    } else if (edit.kind === 'add_card') {
      const card = after.cards.find((c) => !known.has(c.id) && c.label === edit.label)
      if (card) {
        known.add(card.id)
        out.push({ key: edit.key, id: card.id, kind: 'card' })
      }
    }
  }
  return out
}
