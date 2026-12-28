// A course stop on a phone (compile side): the same slate, its stations laid out again for a narrow screen. A station's
// desktop plate is 1200 to 1800 wide, so a phone framing it edge to edge drew its words at 4 to 6px. On a phone the player
// moves each station's own notes (its plate, callout, prompt and reveal slot: the same notes, the same ids) into a column
// of phone stations beside the slate, attaches the same smart component board there in the engine's narrow learn
// arrangement (an axis strip with its tray in the spread's room, an outline for a tree, columns one or two to a row, a
// flow's slots two across), and frames each stop there. Nothing here is a second player or a copy of a board: the
// board's model is the one the server grades; only where it is drawn, and how, changes.
//
// The compiler works it out once (deterministic, measured with the engine's own layouts) and keeps it on each board
// record as `phone`: { origin, layout, style?, stations?, notes: { [noteId]: { x, y, width, height, size? } }, stops:
// { [stopId]: box } }, in world units; the slate's first such record also keeps `reading`, the same two for the stops that
// have no board (a lesson's pages, a chapter, a video). course-phone-play.mjs applies it in the player under PHONE_MAX_WIDTH; present mode,
// the builder's slate and every other slate never read it.
import { axisLayout } from 'slateboxjs/boards/axis'
import { nestLayout } from 'slateboxjs/boards/nest'
import { boardChromeBox, validateWorkshop } from 'slateboxjs/workshops/model'
import { boardFootprint, textHeight } from './course-layout.mjs'

/**
 * A phone station: 580 wide (a 390 screen frames it at about 0.66, a 360 one at about 0.6), its board 548 wide. Its
 * words: the callout 20, the prompt 26 in the display face, the reveal 22; a board's own words at least 18 (the engine's
 * narrow learn type), so every word reads at 11 to 12px or more on a phone.
 */
export const PHONE = Object.freeze({ width: 580, pad: 16, gap: 18, board: 548, callout: { width: 220, height: 48, size: 20 }, prompt: 26, reveal: { height: 140, size: 25 }, widest: 820, write: 200, column: 1600, between: 700 })
/**
 * The most a phone grows a board's instruction line (attachWorkshop's chromeMaxScale): none. A phone frames its station
 * close (about 0.6), where the chrome's own growth (max(1, 0.75 / zoom)) would run the line past the board's edge.
 */
export const PHONE_CHROME = 1
/** The callout sits centred over the prompt, its slate line a short arrow straight down into the gap. */
const CALLOUT_GAP = 34
/**
 * A callout's width on a phone: its words on one line (the mono face's capitals, tracked 0.14, run about 0.74 of their
 * size each, with the pill's own padding), never under PHONE.callout.width: "Question 2 of 3" wrapped to two lines in 220.
 */
export const calloutWidth = (words) => Math.min(PHONE.width - 2 * PHONE.pad, Math.max(PHONE.callout.width, Math.ceil(String(words || '').length * 0.74 * PHONE.callout.size + 48)))
/**
 * A board of columns on a phone: its cards' words a size down from a ranking's 26 (a phone frames it closer than a
 * desktop does), its column names at 20 and their counters at 18 (a desktop's 16 drew a counter at 10px on a phone).
 */
const phoneStyle = (style) => ({ ...style, fontSize: Math.min(22, style.fontSize), laneFontSize: Math.min(22, Math.max(20, style.laneFontSize || 20)), captionFontSize: 18 })
/**
 * A board of columns' counters on a phone (not a flow's, whose captions are its reveal's words): 20, as its names. At 18
 * a check framed under the guest's one-row ask at 390 drew them at 10.4 px (r9 TEST walk E1, 2026-12-14).
 */
export const PHONE_COUNTER = 20
const columnStyle = (style) => ({ ...phoneStyle(style), captionFontSize: PHONE_COUNTER })
/**
 * How many columns a board of columns draws to a row on a phone: two for two (a ranking: tray and order side by side)
 * or four, three for three (a true or false check: its answer chip and both columns in one row) or more, or
 * two when a column's name holds a word too long to wrap in a third of the row (a check's answer "CISA, at
 * report@cisa.gov" was fitted down to 8px there). The names a column shows: a check question's labels, else the lanes'.
 */
const LONG_WORD = 11
const shownNames = (model) => [...(model.quiz?.questions || []).flatMap((q) => q.labels || []), ...(model.lanes || []).map((l) => l.label)]
const perRowOf = (model) => {
  const n = model.lanes.length
  if (n <= 1) return 1
  if (n === 2 || n === 4) return 2
  return shownNames(model).some((name) => String(name || '').split(/\s+/).some((word) => word.length > LONG_WORD)) ? 2 : 3
}

/** An axis board placed whole (each chip at its own spot along the line), for its tallest learn-mode arrangement. */
function axisAnswered(model) {
  const { axis } = model
  const answers = model.cards.filter((c) => c.laneId === 'tray')
  const at = (f) => (axis.scale === 'log' ? 10 ** (Math.log10(axis.min) + f * (Math.log10(axis.max) - Math.log10(axis.min))) : axis.min + f * (axis.max - axis.min))
  return {
    ...model,
    cards: model.cards.map((c) => {
      const i = answers.indexOf(c)
      if (i < 0) return c
      const f = (i + 1) / (answers.length + 1)
      return { ...c, laneId: 'line', at: at(f), ...(axis.range && { range: [at(Math.max(0, f - 0.1)), at(Math.min(1, f + 0.1))] }) }
    }),
  }
}

/** The tallest an axis board is drawn in learn mode with this layout: waiting for its chips, or answered. */
export function axisLessonSize(model, layout = {}) {
  const start = axisLayout(model, { ...layout, lesson: true })
  let done = start
  try { done = axisLayout(axisAnswered(model), { ...layout, lesson: true }) } catch { done = start }
  return { width: Math.max(start.width, done.width), height: Math.max(start.height, done.height) }
}

/**
 * A flow on a phone: three across (the engine's map grid is three rows deep), the pieces first, then each slot in
 * reading order, so a flow of five slots is two rows a phone frames close instead of three tall ones. A second row runs
 * back under the first, so each arrow is level or goes straight down, never slanting across the board.
 */
export const FLOW_ACROSS = 3
function phoneStations(model) {
  const tray = model.quiz?.tray
  const order = [model.lanes.find((l) => l.id === tray), ...model.lanes.filter((l) => l.id !== tray)].filter(Boolean)
  if (order.length > FLOW_ACROSS * 3) return null
  return Object.fromEntries(order.map((lane, i) => [lane.id, { column: Math.floor(i / FLOW_ACROSS) % 2 ? FLOW_ACROSS - 1 - (i % FLOW_ACROSS) : i % FLOW_ACROSS, row: Math.floor(i / FLOW_ACROSS) }]))
}
export const withStations = (model, stations) => (stations ? { ...model, lanes: model.lanes.map((l) => (stations[l.id] ? { ...l, station: { ...l.station, ...stations[l.id] } } : l)) } : model)

/** A tree with every card out of its tray (under its root): as many outline rows as any answer draws. */
function nestAnswered(model) {
  const root = model.cards.find((c) => c.role === 'root')
  if (!root) return model
  const tray = model.quiz?.tray || 'tray'
  return validateWorkshop({ ...model, cards: model.cards.map((c) => (c.laneId === tray ? { ...c, laneId: root.laneId, parentId: root.id } : c)) })
}

/** How a board is drawn on a phone and what it covers there: { layout, style?, stations?, footprint }. */
export function phoneBoard(model, style) {
  const W = PHONE.board
  if (model.kind === 'axis') {
    const layout = { narrow: true, width: W }
    return { layout, footprint: axisLessonSize(model, layout) }
  }
  if (model.kind === 'nest') {
    const layout = { narrow: true, width: W }
    const g = nestLayout(model, { ...layout, lesson: true })
    // at its tallest: answered, every card a row of the outline (an outline gives a card a row at any depth) and the tray
    // folded. Measured at the start only, the outline grew past its plate as cards left a tray two to a row, and the
    // tray's last cards went off the stop under the controls.
    let done = g
    try { done = nestLayout(nestAnswered(model), { ...layout, lesson: true }) } catch { done = g }
    return { layout, footprint: { width: Math.max(g.width, done.width), height: Math.max(g.height, done.height) } }
  }
  const small = phoneStyle(style)
  if (model.lanes.some((l) => l.station)) {
    const stations = phoneStations(model)
    const layout = { laneWidth: Math.floor((W - 24) / FLOW_ACROSS) }
    const fp = boardFootprint(withStations(model, stations), small, layout)
    return { layout, style: small, ...(stations && { stations }), footprint: fp }
  }
  // a card to write in (a reflection: one column) is the board's whole width, roomy enough to write in
  const columns = columnStyle(style)
  if (model.lanes.length === 1) {
    const layout = { laneWidth: W, writeCardHeight: PHONE.write }
    return { layout, style: columns, footprint: boardFootprint(model, columns, layout) }
  }
  const perRow = perRowOf(model)
  const layout = { lanesPerRow: perRow, laneWidth: perRow === 1 ? W : Math.floor((W - 12 * perRow) / perRow) }
  const fp = boardFootprint(model, columns, layout)
  return { layout, style: columns, footprint: fp }
}

/**
 * A station as a phone draws it, from its top left: { notes, board: { origin, layout, style?, stations?, footprint },
 * width, height }. ids: { plate, callout? (a walked version's only), prompt, reveal? }; looks: the station's prompt and callout faces.
 */
export function phoneStation(spec) {
  const plain = stationAt(spec, PHONE.width, 1)
  // a station wider than a phone's column (a flow) is framed from further out, which draws its question smaller: its
  // words take that width and are set larger by as much
  if (spec.ids.callout || plain.width <= PHONE.width) return plain
  const by = Math.min(PHONE.widest / PHONE.width, plain.width / PHONE.width)
  return stationAt(spec, Math.round(PHONE.width * by), by)
}
function stationAt({ ids, prompt, promptLook, model, style, callout: words = '' }, width, by) {
  const { pad, gap, callout } = PHONE
  const size = Math.round(PHONE.prompt * by)
  const reveal = { height: PHONE.reveal.height, size: Math.round(PHONE.reveal.size * by) }
  const notes = {}
  // a walked version's callout pill over the prompt; every other station has none: its question leads (no-callouts)
  const cw = calloutWidth(words)
  if (ids.callout) notes[ids.callout] = { x: (width - cw) / 2, y: pad, width: cw, height: callout.height, size: callout.size }
  const look = { ...promptLook, size }
  const ph = textHeight(prompt, look, width - 2 * pad)
  let y = pad + (ids.callout ? callout.height + CALLOUT_GAP : 0)
  notes[ids.prompt] = { x: pad, y, width: width - 2 * pad, height: ph, size }
  y += ph + gap
  const board = phoneBoard(model, style)
  const fp = board.footprint
  const chrome = Math.ceil(-boardChromeBox(withStations(model, board.stations), fp, { room: fp.width, lesson: true, narrow: true, scale: PHONE_CHROME }).y) + 8
  y += chrome
  board.origin = { x: Math.max(8, Math.round((width - fp.width) / 2)), y }
  board.chrome = PHONE_CHROME
  y += fp.height + gap
  if (ids.reveal) {
    notes[ids.reveal] = { x: pad, y, width: width - 2 * pad, height: reveal.height, size: reveal.size }
    y += reveal.height + gap
  }
  const height = y + pad - gap
  notes[ids.plate] = { x: 0, y: 0, width: Math.max(width, fp.width + 16), height }
  return { notes, board, width: Math.max(width, fp.width + 16), height }
}

/** A check group's own plate on a phone (how many questions; a walked version's callout over it), from its top left. */
export function phoneHead({ ids, prompt, promptLook, callout: words = '' }) {
  const { width, pad, callout } = PHONE
  const look = { ...promptLook, size: PHONE.prompt }
  const ph = textHeight(prompt, look, width - 2 * pad)
  const cw = calloutWidth(words)
  // (a walked version's callout leads; every other plate leads with its words)
  const lead = ids.callout ? callout.height + CALLOUT_GAP : 0
  const notes = {
    ...(ids.callout && { [ids.callout]: { x: (width - cw) / 2, y: pad, width: cw, height: callout.height, size: callout.size } }),
    [ids.prompt]: { x: pad, y: pad + lead, width: width - 2 * pad, height: ph, size: PHONE.prompt },
  }
  const height = pad + lead + ph + pad
  notes[ids.plate] = { x: 0, y: 0, width, height }
  return { notes, width, height }
}

const moved = (rel, dx, dy) => Object.fromEntries(Object.entries(rel).map(([id, g]) => [id, { ...g, x: Math.round(g.x + dx), y: Math.round(g.y + dy) }]))

/**
 * The phone column of one slate: each unit (a station, a check group's head with its first question, a finale) stacked
 * in tour order to the right of everything the slate holds, written onto its boards' records as `phone`.
 * A stop's box may carry `pages`: the pages after its first (a room's story, course-compile.mjs phoneReading).
 *   units  [{ boards: [{ id, rel (phoneStation's board) , dy }], notes (relative), stops: { [stopId]: relative box }, width, height }]
 */
export function placePhoneColumn(slate, units) {
  if (!units.length) return
  let right = 0, top = Infinity
  for (const n of slate.nodes) { right = Math.max(right, n.x + n.width); top = Math.min(top, n.y) }
  const x0 = Math.round(right + PHONE.column)
  let y = Number.isFinite(top) ? top : 0
  const byId = new Map(slate.boards.map((b) => [b.id, b]))
  // a unit with no board of its own (a room's reading pages, a chapter, a video): its notes and stops travel with the
  // slate's first board on the column (`reading`), the only record a slate keeps of its phone layout
  const loose = { notes: {}, stops: {} }
  for (const unit of units) {
    const notes = moved(unit.notes, x0, y)
    const at = (box) => ({ x: Math.round(box.x + x0), y: Math.round(box.y + y), width: Math.round(box.width), height: Math.round(box.height) })
    const stops = Object.fromEntries(Object.entries(unit.stops).map(([id, box]) => [id, { ...at(box), ...(box.pages?.length && { pages: box.pages.map(at) }) }]))
    if (!unit.boards.length) { Object.assign(loose.notes, notes); Object.assign(loose.stops, stops) }
    unit.boards.forEach((b, i) => {
      const record = byId.get(b.id)
      if (!record) return
      const { footprint: _f, origin, ...rest } = b.rel
      record.phone = {
        ...rest, origin: { x: Math.round(origin.x + x0), y: Math.round(origin.y + y) },
        // the unit's notes and stops travel with its first board
        ...(i === 0 ? { notes, stops } : { notes: {}, stops: {} }),
      }
    })
    y += unit.height + PHONE.between
  }
  const carrier = slate.boards.find((b) => b.phone)
  if (carrier && Object.keys(loose.stops).length) carrier.phone.reading = loose
}
