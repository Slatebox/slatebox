// The region registry of a course slate (course-compile.mjs, script `camera: 2`): named areas of the slate the camera
// journeys aim at, so a beat (course-journey.mjs) is always written as "the moment", "the era's rail", "the paper",
// never as coordinates. Pure: the compiler records a region as it draws the part, moves it with its cell, and the slate
// carries the list (slate.regions: geometry only, never an answer, so forClient may hold it).
//
//   { id, kind, box: { x, y, width, height }, era?, of? }
//
// Ids are semantic and stable:
//   course | spine | cover | map | finale
//   era:<eraId> (the era's first frame) | section:<headStepId> (every frame) | plaque:<eraId> | rail:<headStepId>
//   pin:<exhibitId> (on the era's rail) | mark:<exhibitId> (on the spine) | moment:<exhibitId> (its room)
//   specimen:<exhibitId> | quote:<exhibitId> | beforeAfter:<exhibitId> | video:<stepId> | artifact:<stepId>
//   station:<stepId> | check:<stepId> | chapter:<stepId> | thread:<fromExhibitId>><toExhibitId>
// `of` names the exhibit a part belongs to (a station under its room, a video, a paper card), `era` the era.

export const REGION_KINDS = Object.freeze([
  'course', 'spine', 'cover', 'map', 'finale', 'era', 'section', 'plaque', 'rail', 'pin', 'mark', 'moment', 'specimen', 'quote',
  'beforeAfter', 'video', 'artifact', 'station', 'check', 'chapter', 'thread',
])

const round = (b) => ({ x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) })

/**
 * A stop id as a region names it: a check group's later questions ('<stepId>~q2') are written '<stepId>.q2' there, so
 * a region id is never taken for a stop or a learn.respond stepId (those end in ~q<n>).
 */
export const regionKey = (id) => String(id).replace(/~/g, '.')

/** A region: its id, kind and box (rounded), with `era` and `of` when given. */
export function region(id, kind, box, { era = null, of = null } = {}) {
  if (!REGION_KINDS.includes(kind)) throw new Error(`course-regions: ${kind} is not a region kind.`)
  return { id: String(id), kind, box: round(box), ...(era && { era: String(era) }), ...(of && { of: String(of) }) }
}

/** Every region moved by (dx, dy), in place. */
export function shiftRegions(list, dx, dy) {
  for (const r of list || []) r.box = { ...r.box, x: Math.round(r.box.x + dx), y: Math.round(r.box.y + dy) }
  return list
}

/** The regions by id. */
export const regionMap = (list) => new Map((list || []).map((r) => [r.id, r]))

/** The box holding every box given (null when none). */
export function unionOf(boxes) {
  const list = (boxes || []).filter((b) => b && b.width > 0 && b.height > 0)
  if (!list.length) return null
  const x = Math.min(...list.map((b) => b.x))
  const y = Math.min(...list.map((b) => b.y))
  return { x, y, width: Math.max(...list.map((b) => b.x + b.width)) - x, height: Math.max(...list.map((b) => b.y + b.height)) - y }
}

/** How much two boxes overlap: their intersection over their union (0 to 1). */
export function iou(a, b) {
  if (!a || !b) return 0
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
  if (w <= 0 || h <= 0) return 0
  const inter = w * h
  return inter / (a.width * a.height + b.width * b.height - inter)
}

/** Whether `outer` holds the middle of `inner`. */
export const holdsMiddle = (outer, inner) => Boolean(outer && inner) && inner.x + inner.width / 2 >= outer.x && inner.x + inner.width / 2 <= outer.x + outer.width
  && inner.y + inner.height / 2 >= outer.y && inner.y + inner.height / 2 <= outer.y + outer.height

/** A box grown by `pad` on every side. */
export const grown = (b, pad) => ({ x: b.x - pad, y: b.y - pad, width: b.width + 2 * pad, height: b.height + 2 * pad })

/**
 * A box grown around its middle to the screen's shape (aspect, width over height) and at least `min` across, so a
 * small target (a pin on a rail) is framed with what lies around it.
 */
export function framed(b, { aspect = 16 / 9, min = 0 } = {}) {
  let w = Math.max(b.width, min), h = Math.max(b.height, w / aspect)
  w = Math.max(w, h * aspect)
  return { x: b.x + b.width / 2 - w / 2, y: b.y + b.height / 2 - h / 2, width: w, height: h }
}
