// Viewport culling for slates that are only looked at (owner LAUNCH-NICE, perf-panzoom 2026-12-05): the engine's
// slate.viewCull leaves the notes far outside the view out of style, layout and paint, so a camera flight, a pan or a
// zoom over a big slate costs what the view shows, not what the slate holds (the AI course, 1,275 notes: 7-8 fps at 4x
// CPU throttling without it). Which slates: a course or deck played by the live presenter, and a view-only canvas (a
// view-only link, the public architecture viewer, a phone in view mode, the library's preview) of CULL_MIN_NOTES notes
// or more. Never an editor: dragging would need the index refreshed, and every note must stay reachable by keyboard.
//
// What it changes for a host, and what the hosts here do about it:
// - A note set aside is display:none, so it measures as nothing (getBBox, getBoundingClientRect, text fits). Hosts turn
//   the cull on only after they measured (fonts ready, every note's words centred); a host that measures later either
//   pins what it measures (`pinBox`, the course player's current stop) or measures through `slate.viewCull.measure(fn)`.
//   The engine lays a set-aside note out for its own text fit (Node.fitTextToNode / fitHeightToText).
// - Notes set aside leave the accessibility tree and find-in-page, as on a map that draws what it shows; what is on
//   screen reads as before. A Tab pressed in the canvas turns the cull off for good (every note can take focus again).
// - Looks the same at rest: everything in the view, plus a margin, is always laid out.
//
// The editor (perf/editor-viewcull-flag, 2026-12-06), behind Meteor.settings.public.editorViewCull (default false) and
// a per-browser override (localStorage EDITOR_CULL_KEY '1' or '0', for testing): the engine's editor mode (core/
// viewCull.ts editor: true) holds the selection and the focused note laid out, refreshes its index every frame while a
// pointer is down (drag, rotate, resize, a connector drawn to a note) and every 250 ms besides (undo, agents,
// collaborators), and measures a set-aside note laid out (connectors, plugs, text fits). keyboard 'hold': a Tab keeps
// the cull on and lays out the note it goes to. Flag off: the editor never culls, exactly as before.

/** The localStorage key that turns the editor's cull on ('1') or off ('0') in this browser, whatever the setting. */
export const EDITOR_CULL_KEY = 'slatebox:editorViewCull'

/** What the engine is asked for in an editor (core/viewCull.ts). */
export const EDITOR_CULL_OPTIONS = Object.freeze({ editor: true, keyboard: 'hold' })

/**
 * Whether an editor culls: this browser's override (EDITOR_CULL_KEY '1'/'0') first, else
 * Meteor.settings.public.editorViewCull === true. Off when unset. Never throws (storage may be blocked).
 */
export function editorCullOn({ settings = null, storage = null } = {}) {
  let local = null
  // `storage` may be a function that returns it: reading window.localStorage itself throws where storage is blocked.
  try { local = (typeof storage === 'function' ? storage() : storage)?.getItem?.(EDITOR_CULL_KEY) ?? null } catch { local = null }
  if (local === '1') return true
  if (local === '0') return false
  return settings?.public?.editorViewCull === true
}

/** Below this many notes a slate is cheap enough as it is: the cull stays off (and is not fetched). */
export const CULL_MIN_NOTES = 150

/** How far around a pinned box (a share of its longer side) is kept laid out too. */
export const PIN_PAD = 0.25

/** The notes a slate holds now. */
export const noteCount = (slate) => slate?.nodes?.allNodes?.length || 0

/**
 * Turn the cull on for `slate` (the engine, `facade.v2`) once it holds `minNotes` notes or more. Resolves true when it
 * runs. Never throws: a slate that cannot cull is drawn whole, as before.
 */
export async function cullView(slate, { minNotes = CULL_MIN_NOTES, count = true, editor = false } = {}) {
  const cull = slate?.viewCull
  if (!cull || typeof cull.enable !== 'function') return false
  if (count && noteCount(slate) < minNotes) return false
  try {
    await cull.enable(editor ? { minNotes, ...EDITOR_CULL_OPTIONS } : { minNotes })
    return Boolean(cull.enabled?.())
  } catch {
    return false
  }
}

/** Turn the cull off: every note laid out again. */
export function uncullView(slate) {
  try { slate?.viewCull?.disable?.() } catch { /* gone */ }
}

/** The box (slate units) to keep laid out around `box`: the box grown by PIN_PAD of its longer side, or null. */
export function pinBox(box, pad = PIN_PAD) {
  if (!box || ![box.x, box.y, box.width, box.height].every(Number.isFinite) || !(box.width > 0) || !(box.height > 0)) return null
  const p = Math.max(box.width, box.height) * pad
  return { x: box.x - p, y: box.y - p, width: box.width + 2 * p, height: box.height + 2 * p }
}

/** Keep `box` laid out (a course stop the player measures on screen), or let go with null. */
export function pinView(slate, box) {
  try { slate?.viewCull?.pin?.(pinBox(box)) } catch { /* gone */ }
}

/** Run `measure` with every note laid out (a host measuring notes while the cull is on), else just run it. */
export function measureView(slate, measure) {
  const cull = slate?.viewCull
  return cull && typeof cull.measure === 'function' ? cull.measure(measure) : measure()
}

/** The attribute the engine's view cull puts on a note it set aside (slateboxjs core/viewCullHandle.ts CULLED). */
export const CULLED = 'data-sb-culled'

/**
 * A note element's screen box, laid out for the measure if the view cull set it aside (only that note: the rest of the
 * slate stays out of layout). null for no element.
 */
export function rectOfNote(el) {
  if (!el?.getBoundingClientRect) return null
  if (!el.hasAttribute?.(CULLED)) return el.getBoundingClientRect()
  el.removeAttribute(CULLED)
  try {
    return el.getBoundingClientRect()
  } finally {
    el.setAttribute(CULLED, '')
  }
}
