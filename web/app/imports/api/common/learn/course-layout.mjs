// The geometry of a course slate (course-compile.mjs draws with it): stable ids, the note primitives every course part is
// made of, text measure, board footprints and the grid an era is laid out on. Pure and deterministic: no Meteor, no
// clock, no randomness, the same on the server, in the browser and in the node tests.
//
// A compiled note is the engine's add_nodes operation in one object (course-compile.mjs slateOperations turns a slate
// into the operations the engine's own applier draws): { id, shape?, text?, x, y, width, height, style, media? }. Every
// style key is one the engine's note contract takes (slateboxjs/operations NODE_STYLE_KEYS); every note is locked.
import { quizStageBoard, workshopLayout, workshopToSlate } from 'slateboxjs/workshops/model'
import { measureText } from '../infographics/components/text.mjs'
import { notePos, readMediaValue } from 'slateboxjs/operations'
import { fingerprint } from './opaque-chips.mjs'

// ---- stable ids ----------------------------------------------------------------------------------------------------

export { fingerprint }

const NOTE_ID = /^(?!__free_)[A-Za-z0-9_-]{1,64}$/
/**
 * A note id from the script step it belongs to and the part it is: `<stepId>__<part>`. A step id long enough to push
 * it past 64 characters is cut to its head plus a fingerprint, so the id is still the same every compile.
 */
export function noteId(stepId, part) {
  const tail = '__' + part
  const whole = String(stepId) + tail
  if (whole.length <= 64) return whole
  const head = String(stepId).slice(0, Math.max(1, 64 - tail.length - 8)) + '-' + fingerprint(stepId).padStart(7, '0')
  return (head + tail).slice(0, 64)
}
export const isNoteId = (id) => NOTE_ID.test(String(id))

/** A board's scope on the slate (the engine's 1 to 12 lowercase letters and digits), from its step id. */
export const boardScope = (stepId, salt = '') => ('b' + fingerprint(String(stepId) + salt)).slice(0, 12)

// ---- text ------------------------------------------------------------------------------------------------------------

export const LINE_HEIGHT = 1.3
/** How tall a note must be to hold `text` in `width` (the engine's wrap at its line height, padding included). */
export function textHeight(text, look, width) {
  if (!String(text ?? '').trim()) return 0
  const style = { family: look.family, size: look.size, weight: look.weight || 400, tracking: look.tracking || 0, case: look.upper ? 'uppercase' : undefined }
  return measureText(text, style, width, { lineHeight: look.lineHeight || LINE_HEIGHT }).height
}

/**
 * The size another question is written in where the first one stood (a badge check's later attempt): its own (`look.size`),
 * or as much smaller as it takes to stand in that note's `height` and a little under half a line of the gap under it. A
 * question a line or two longer ran into the board's own title.
 */
export function askedSize(text, look, width, height) {
  const room = height + 0.45 * LINE_HEIGHT * look.size, least = Math.ceil(look.size * 0.6)
  for (let size = look.size; size > least; size -= 1) if (textHeight(text, { ...look, size }, width) <= room) return size
  return least
}

// ---- notes -----------------------------------------------------------------------------------------------------------

const CLEAR = Object.freeze({ opacity: 0, borderOpacity: 0, borderWidth: 0 })
const round = (n) => Math.round(n)
const place = (x, y, w, h) => ({ x: round(x), y: round(y), width: round(w), height: round(Math.max(20, h)) })

/** Words with no fill and no edge: the course's type set straight on the slate. */
export function words(id, x, y, w, h, text, look) {
  const { family, size, color, weight, italic, tracking, upper, align = 'left', valign = 'top', lineHeight } = look
  return {
    id, shape: 'rectangle', text: String(text), ...place(x, y, w, h),
    style: {
      ...CLEAR, fontFamily: family, fontSize: size, foregroundColor: color, textXAlign: align, textYAlign: valign,
      ...(weight && { fontWeight: weight }), ...(italic && { fontStyle: 'italic' }), ...(tracking && { letterSpacing: tracking }),
      ...(upper && { textTransform: 'uppercase' }), ...(lineHeight && { lineHeight }), locked: true,
    },
  }
}

/** A filled shape (a room, a card, a plate), with words in it when `type` is given. */
export function panel(id, x, y, w, h, look = {}) {
  const { fill, gradient, edge, edgeWidth = 0, edgeOpacity = 1, shape = 'roundedrectangle', text, type, link, glow } = look
  return {
    id, shape, ...(text && { text: String(text) }), ...place(x, y, w, h),
    style: {
      opacity: 1, backgroundColor: fill, borderColor: edge || fill, borderWidth: edge ? edgeWidth : 0, borderOpacity: edge ? edgeOpacity : 0,
      ...(gradient && { fillGradient: gradient }),
      ...(type && {
        fontFamily: type.family, fontSize: type.size, foregroundColor: type.color, textXAlign: type.align || 'middle', textYAlign: type.valign || 'middle',
        ...(type.weight && { fontWeight: type.weight }), ...(type.tracking && { letterSpacing: type.tracking }), ...(type.upper && { textTransform: 'uppercase' }),
      }),
      ...(link && { link }), ...(glow && { glow }), locked: true,
    },
  }
}

/** Art baked in as a note: a kit piece (kitArtwork's value) painted in the era's tokens. */
export function artNote(id, x, y, w, h, artwork, fill) {
  return { id, shape: 'roundedrectangle', ...place(x, y, w, h), style: { opacity: fill ? 1 : 0, backgroundColor: fill || '#000000', borderWidth: 0, borderOpacity: 0, artwork, locked: true } }
}

/**
 * Where this app serves a YouTube video's picture (server/media/course-poster.mjs: fetched once from YouTube's picture
 * server and kept), so a course's video stop shows the lecture's picture at once and a learner's browser asks nothing of
 * the video host until they press play. Other hosts have no such copy: their stop shows the dark card and the button.
 */
export const coursePosterPath = (media) => (media?.provider === 'youtube' && /^[A-Za-z0-9_-]{11}$/.test(media.id || '') ? `/sbimages/media-posters/youtube/${media.id}.jpg` : undefined)

// The engine's applier takes a clip's end since the lite embed (slateboxjs fix/video-facade); an older one refuses
// the field, so the end goes on the note only when the engine takes it.
const TAKES_END = readMediaValue({ url: 'https://www.youtube.com/watch?v=aaaaaaaaaaa', end: 2 }).ok === true

/**
 * What a course adds to a video note's media value (parseMediaUrl's): the app's copy of the poster, and a lecture
 * segment's end (the script's media.end, after its start), so the button and caption name the clip's times and the
 * player stops there.
 */
export function courseVideoExtras(parsed, scriptMedia) {
  const poster = coursePosterPath(parsed)
  const end = scriptMedia?.end
  const clip = TAKES_END && Number.isSafeInteger(end) && end > (parsed?.start || 0) && end <= 86400
  return { ...(poster && { poster, posterWidth: 1280, posterHeight: 720 }), ...(clip && { end }) }
}

/** A video note: the official player's address, title and publisher (the engine's media value; a media note has no shape). */
export function videoNote(id, x, y, w, h, media) {
  return { id, ...place(x, y, w, h), media, style: { locked: true } }
}

/** The largest note the engine's applier takes, on each side (slateboxjs/operations: 20 to 5000). */
export const NOTE_MAX = 5000
const TILE = 4800

const mix = (a, b, t) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('')

/** Cut points from 0 to `size` at the given cuts (each band split further so none is longer than a tile). */
function bands(size, cuts = []) {
  const at = [0, ...cuts.filter((c) => c > 0 && c < size).sort((a, b) => a - b), size]
  const out = []
  for (let i = 0; i < at.length - 1; i++) {
    const n = Math.max(1, Math.ceil((at[i + 1] - at[i]) / TILE))
    for (let k = 0; k < n; k++) out.push([at[i] + ((at[i + 1] - at[i]) * k) / n, at[i] + ((at[i + 1] - at[i]) * (k + 1)) / n])
  }
  return out
}

/**
 * An era's backdrop, bigger than one note may be: tiles of at most TILE a side, cut along the gutters of its grid so
 * every tile wholly holds the notes inside it (the engine's frame layer then paints each tile behind what it holds,
 * and a note never straddles two tiles). `strips`: [{ x0, x1, cuts }] in the frame's own units, left to right, cuts
 * being where a strip may be cut across. One gradient from `from` to `to` runs left to right through every tile, each
 * carrying its slice of it, so no seam shows. The first tile is called `id`, the rest `id-2`, `id-3`... → notes.
 */
export function backdrop(id, x, y, w, h, from, to, strips = [{ x0: 0, x1: w, cuts: [] }]) {
  const out = []
  for (const strip of strips) {
    for (const [sx0, sx1] of bands(strip.x1 - strip.x0).map(([a, b]) => [strip.x0 + a, strip.x0 + b])) {
      for (const [y0, y1] of bands(h, strip.cuts)) {
        const a = mix(from, to, sx0 / w), b = mix(from, to, sx1 / w)
        const n = out.length
        // each tile reaches 4 units under its right and lower neighbours (into the gutter), so no hairline shows
        const X0 = Math.round(x + sx0), X1 = Math.min(Math.round(x + w), Math.round(x + sx1) + 4)
        const Y0 = Math.round(y + y0), Y1 = Math.min(Math.round(y + h), Math.round(y + y1) + 4)
        out.push(panel(n ? `${id}-${n + 1}` : id, X0, Y0, X1 - X0, Y1 - Y0, { fill: a, gradient: { type: 'linear', angle: 0, stops: [{ offset: 0, color: a }, { offset: 1, color: b }] }, shape: 'rectangle' }))
      }
    }
  }
  return out
}

export const gradient = (a, b, angle = 120) => ({ type: 'linear', angle, stops: [{ offset: 0, color: a }, { offset: 1, color: b }] })

// ---- boxes -----------------------------------------------------------------------------------------------------------

/** The box that holds every box given (notes or plain boxes), or null. */
export function unionBox(items) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const b of items) {
    if (!b) continue
    x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.width); y1 = Math.max(y1, b.y + b.height)
  }
  return Number.isFinite(x0) ? { x: round(x0), y: round(y0), width: round(x1 - x0), height: round(y1 - y0) } : null
}
export const padBox = (b, pad) => ({ x: b.x - pad, y: b.y - pad, width: b.width + 2 * pad, height: b.height + 2 * pad })
export const boxOf = ({ x, y, width, height }) => ({ x, y, width, height })
export const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
/** Every note moved by (dx, dy), in place. */
export function shift(items, dx, dy) {
  for (const item of items) { item.x = round(item.x + dx); item.y = round(item.y + dy) }
  return items
}

// ---- boards ----------------------------------------------------------------------------------------------------------

/** The most columns the engine on hand draws on one board (slateboxjs/workshops/model). */
export const ENGINE_MAX_LANES = 5

function drawnSize(model, style, layout) {
  const { behaviour: _rules, ...shape } = model
  const drawn = workshopToSlate(shape, { native: true, origin: { x: 0, y: 0 }, style, ...(layout && { layout }) })
  // rules never change a board's shape but one: a write rule's card drawn roomy (layout.writeCardHeight) grows its
  // column by what it adds over a card's slot (measured here without the rulebook, so the compiler never needs it)
  const writes = new Set((model.behaviour?.rules || []).filter((r) => r.kind === 'write' && r.on).map((r) => r.card))
  const grow = layout?.writeCardHeight && (model.cards || []).some((c) => writes.has(c.id)) ? Math.max(0, layout.writeCardHeight - workshopLayout.height) : 0
  let w = 0, h = 0
  for (const node of drawn.nodes || []) {
    const o = node.options || {}
    const at = notePos(o, 0)
    w = Math.max(w, at.x + (o.width || 0))
    h = Math.max(h, at.y + (o.height || 0))
  }
  return { width: Math.ceil(w), height: Math.ceil(h + grow), notes: (drawn.nodes || []).length }
}

/**
 * How much of the slate a board covers once the engine draws it (columns, captions, cards), measured with the engine's
 * own drawing (workshopToSlate, native) at the host style the course gives it. Rules never change a board's shape, so
 * they are left out of the measure (a rule kind newer than the engine on hand is never in the way). A board with more
 * columns than the engine on hand draws (a five-point scale beside its tray: E1 lets a quiz keep its tray beside five)
 * is measured on its first ENGINE_MAX_LANES columns and widened by the engine's own column pitch; a one-column board
 * (E1's card to write in) is measured beside a second column and halved.
 * → { width, height, notes } in world units from the board's origin; notes: how many notes the engine draws for it.
 */
export function boardFootprint(model, style, layout = null) {
  const lanes = model.lanes || []
  const questions = model.quiz?.questions || []
  if (questions.length > 1) {
    // a check of several questions is shown one question at a time (check-taking.mjs checkStageView, on every course
    // board): its footprint is its largest question's, and it draws as many notes as that one question does
    const stages = questions.map((q) => boardFootprint(quizStageBoard(model, q.qid), style, layout))
    return { width: Math.max(...stages.map((s) => s.width)), height: Math.max(...stages.map((s) => s.height)), notes: Math.max(...stages.map((s) => s.notes)) }
  }
  if (lanes.length === 1) {
    // a one-column board (a card to write in, E1): measured beside a second column, less that column's pitch
    const two = drawnSize({ ...model, lanes: [...lanes, { id: 'measure-only', label: 'Measure' }] }, style, layout)
    const per = Math.round((two.notes - (model.cards || []).length) / 2)
    return { width: Math.ceil(two.width / 2), height: two.height, notes: two.notes - per }
  }
  if (lanes.length <= ENGINE_MAX_LANES) return drawnSize(model, style, layout)
  const kept = new Set(lanes.slice(0, ENGINE_MAX_LANES).map((lane) => lane.id))
  const trimmed = {
    ...model, lanes: lanes.filter((lane) => kept.has(lane.id)),
    ...(model.quiz && { quiz: { ...model.quiz, questions: model.quiz.questions.map((q) => ({ ...q, lanes: q.lanes.filter((id) => kept.has(id)) })) } }),
  }
  const five = drawnSize(trimmed, style, layout)
  const extra = lanes.length - ENGINE_MAX_LANES
  const perRow = layout?.lanesPerRow
  if (perRow) {
    // columns wrapped into rows (a phone): the extra columns go on the rows, never on the width (a finale's six
    // ratings measured 612 wide for three 170 columns, and its plate ran off a phone's screen for it)
    const rows = Math.ceil(lanes.length / perRow), fiveRows = Math.ceil(ENGINE_MAX_LANES / perRow)
    const perLane = Math.round((five.notes - (model.cards || []).length) / ENGINE_MAX_LANES)
    return { width: five.width, height: Math.ceil(five.height * rows / fiveRows), notes: five.notes + extra * perLane }
  }
  const pitch = five.width / ENGINE_MAX_LANES
  const perLane = Math.round((five.notes - (model.cards || []).length) / ENGINE_MAX_LANES)
  return { width: Math.ceil(five.width + extra * pitch), height: five.height, notes: five.notes + extra * perLane }
}

/** Room above a board's columns for the title the engine draws over them. */
export const BOARD_TITLE_ROOM = 64

// ---- the grid ----------------------------------------------------------------------------------------------------------

/** How many columns an era's cells take: close to a wide screen's shape, at most four. */
export function gridColumns(count) {
  if (count <= 1) return 1
  return Math.min(count, 4, Math.max(2, Math.ceil(Math.sqrt(count * 1.3))))
}

/**
 * Cells ({ width, height }) placed row by row in `cols` columns from (x, y): each column as wide as its widest cell,
 * each row as tall as its tallest. → { places: [{ x, y }], width, height, colX, colW, rowY, rowH }
 */
export function placeGrid(cells, { x, y, cols, gapX, gapY }) {
  const colW = Array.from({ length: cols }, (_, c) => Math.max(0, ...cells.filter((_, i) => i % cols === c).map((cell) => cell.width)))
  const rows = Math.ceil(cells.length / cols)
  const rowH = Array.from({ length: rows }, (_, r) => Math.max(0, ...cells.slice(r * cols, r * cols + cols).map((cell) => cell.height)))
  const colX = colW.map((_, c) => x + colW.slice(0, c).reduce((a, b) => a + b + gapX, 0))
  const rowY = rowH.map((_, r) => y + rowH.slice(0, r).reduce((a, b) => a + b + gapY, 0))
  const places = cells.map((_, i) => ({ x: colX[i % cols], y: rowY[Math.floor(i / cols)] }))
  const width = colW.reduce((a, b) => a + b, 0) + gapX * Math.max(0, cols - 1)
  const height = rowH.reduce((a, b) => a + b, 0) + gapY * Math.max(0, rows - 1)
  return { places, width, height, colX, colW, rowY, rowH }
}

// ---- paint order -------------------------------------------------------------------------------------------------------

/** Whether `outer` wholly holds `inner` and is larger (the engine's frame rule, core/frameLayer.ts holdsBox). */
export const holdsNote = (outer, inner) =>
  outer !== inner && outer.width * outer.height > inner.width * inner.height &&
  outer.x <= inner.x && outer.y <= inner.y && outer.x + outer.width >= inner.x + inner.width && outer.y + outer.height >= inner.y + inner.height

/**
 * The notes in the order the engine paints them so a slate line stays visible. The engine paints, back to front,
 * frames → lines → notes, and a frame is only a note in the leading run of notes that each hold a note drawn after
 * them (core/lineLayer.ts firstNoteOverLines). A course nests its holders (backdrop tile → room → sources tray →
 * source card), so in script order a backdrop tile or a room came after the first plain note and painted over every
 * line drawn on it (the before → after arrows vanished). Here every note that holds another comes first, larger
 * before smaller (so each still paints under what it holds), then everything else in its own order. Stable and pure.
 */
export function paintOrder(nodes) {
  const byX = nodes.map((n, i) => ({ n, i })).sort((a, b) => a.n.x - b.n.x || a.i - b.i)
  const holder = new Array(nodes.length).fill(false)
  for (const { n: outer, i } of byX) {
    // only a note starting at or right of outer.x can be held by it
    let lo = 0, hi = byX.length
    while (lo < hi) { const mid = (lo + hi) >> 1; if (byX[mid].n.x < outer.x) lo = mid + 1; else hi = mid }
    for (let b = lo; b < byX.length && byX[b].n.x <= outer.x + outer.width; b++) {
      if (holdsNote(outer, byX[b].n)) { holder[i] = true; break }
    }
  }
  const area = (n) => n.width * n.height
  const holders = nodes.map((n, i) => ({ n, i })).filter(({ i }) => holder[i]).sort((a, b) => area(b.n) - area(a.n) || a.i - b.i).map(({ n }) => n)
  return [...holders, ...nodes.filter((_, i) => !holder[i])]
}
