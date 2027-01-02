// A course on a phone (player side): the same slate, its stations moved to the phone column the compiler laid out
// (course-phone.mjs, each board record's `phone`). Pure: the slate's JSON and its board specs in, the same notes moved
// and resized (their ids, words, art and links unchanged), each board's origin and narrow learn arrangement, and the
// box every station's stop frames on a phone. Nothing is saved: a learner's slate is view-only, and a desktop, present
// mode or any other slate never calls it.

/** The widest screen (CSS px) the course plays its phone stations on. */
export const PHONE_MAX_WIDTH = 600

/** Whether a screen this wide plays the course's phone stations. */
export const playsPhone = (width) => Number.isFinite(width) && width > 0 && width < PHONE_MAX_WIDTH

/**
 * A flow's lanes where a phone stands them (`stations`, a board's phone.stations). Another question asked on the same board
 * (a badge check's later attempt) names its slots itself: they take the same places in order, the pieces first.
 */
export function restation(model, stations) {
  if (!stations || !model?.lanes) return model
  const across = 1 + Math.max(...Object.values(stations).map((at) => at.column))
  const tray = model.quiz?.tray
  const order = [...model.lanes.filter((l) => l.id === tray), ...model.lanes.filter((l) => l.id !== tray)]
  // (the places as they were given, the pieces' first; a question with more steps goes on as the rows do: every second one back)
  const given = Object.values(stations)
  const place = (i) => given[i] ?? { column: Math.floor(i / across) % 2 ? across - 1 - (i % across) : i % across, row: Math.floor(i / across) }
  const at = model.lanes.every((l) => stations[l.id]) ? stations : Object.fromEntries(order.map((l, i) => [l.id, place(i)]))
  const stands = (lane) => !at[lane.id] || !lane.station || (lane.station.column === at[lane.id].column && lane.station.row === at[lane.id].row)
  if (model.lanes.every(stands)) return model
  return { ...model, lanes: model.lanes.map((lane) => (stands(lane) ? lane : { ...lane, station: { ...lane.station, ...at[lane.id] } })) }
}

/**
 * → { json, specs, stops }: the slate JSON with every phone station's notes where the phone column puts them, the board
 * specs drawn there (origin, layout, style, a flow's slots two across), and { [stopId]: box } for the tour's stops.
 * A slate compiled before phone stations (no `phone` on its boards) comes back as it was.
 */
export function phoneSlate(json, specs) {
  const stops = {}
  const moves = new Map()
  const out = (specs || []).map((spec) => {
    const phone = spec?.phone
    if (!phone?.origin) return spec
    for (const [id, g] of Object.entries(phone.notes || {})) moves.set(id, g)
    Object.assign(stops, phone.stops || {})
    // what the slate's reading stops need (a lesson's pages, a chapter, a video), kept by the first board
    for (const [id, g] of Object.entries(phone.reading?.notes || {})) moves.set(id, g)
    Object.assign(stops, phone.reading?.stops || {})
    const next = {
      ...spec, origin: { ...phone.origin }, ...(phone.layout && { layout: { ...phone.layout } }), ...(phone.style && { style: { ...spec.style, ...phone.style } }),
      ...(Number.isFinite(phone.chrome) && { chromeMaxScale: phone.chrome }),
    }
    if (phone.stations) {
      next.stations = phone.stations
      next.model = restation(spec.model, phone.stations)
      if (spec.shown) next.shown = restation(spec.shown, phone.stations)
    }
    return next
  })
  if (!moves.size) return { json, specs: out, stops }
  const nodes = (json?.nodes || []).map((node) => {
    const g = moves.get(String(node?.options?.id))
    if (!g) return node
    const options = { ...node.options, xPos: g.x, yPos: g.y, width: g.width, height: g.height, ...(g.size && { fontSize: g.size }) }
    return { ...node, options }
  })
  return { json: { ...json, nodes }, specs: out, stops }
}

/**
 * The tour on a phone: each stop a phone station frames gets its phone box (a copy; the course's tour is unchanged). A
 * camera journey's rest beat that names its own box (a check group's first question) rests there too: the station's
 * notes have moved to the phone column, and the desktop box would frame the empty room they left (course train c11).
 */
export function phoneTour(tour, stops) {
  if (!stops || !Object.keys(stops).length) return tour
  return { ...tour, steps: tour.steps.map((step) => (stops[step.id] ? phoneStep(step, stops[step.id]) : step)) }
}

/**
 * One stop on a phone: its phone box, marked `phone` (so a camera-polish `narrow`, a desktop box, never wins over it:
 * learnMode stopBox), and every rest beat that names a box resting there too. The player (CourseSlatePlayer) and
 * phoneTour both use it.
 */
export function phoneStep(step, box) {
  const { pages = [], ...at } = box
  const { explore: _desktop, ...rest } = step
  // a lesson told in pages rests on its first; Next turns the others, and the paper it rests on is the last of them (the
  // desktop's moves after the rest frame parts that now stand in these pages)
  const beats = pages.length
    ? [{ id: 'rest', move: 'zoom', reason: 'arrive', rest: true, box: { ...at } }, ...pages.map((page, i) => ({ id: `page-${i + 2}`, move: 'pan', reason: 'detail', box: { ...page }, page: true, after: true }))]
    : Array.isArray(step.beats) ? step.beats.map((beat) => (beat?.rest && beat.box ? { ...beat, box: { ...at } } : beat)) : null
  return { ...rest, box: at, phone: true, ...(beats && { beats }) }
}

/** One slate of a course as a phone plays it: { json, boards } moved to its phone column, and its stops among `steps` (the deck's own) framed there. */
export function layOnPhone({ json, boards }, steps) {
  const laid = phoneSlate(json, boards)
  for (const step of steps) if (laid.stops[step.id]) Object.assign(step, phoneStep(step, laid.stops[step.id]))
  return { json: laid.json, boards: laid.specs }
}
