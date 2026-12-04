// The zoom between a note and the slate it opens (owner 2026-12-03: "it would be cool if the slates stacked on
// each other, and we kept using the zoom effect for drilling in and out between the stacks"). MIT; pure: the
// canvas (ui/pages/Canvas.jsx) reads the page and the engine's camera (Camera.drill) flies.
//
// Going in, the slate you leave dives until the note covers the view, a veil the note's color holds the place
// while the next slate loads (ui/common/drillVeil.js), and that slate grows out of the box the note had on
// screen. Going out is the same in reverse. What the step in remembers for the step out (the note's box, its
// color, the camera the slate above was at) lives in the tab's sessionStorage, as the trail does.

/** How long a remembered step stays good (ms): a reload much later starts plain. */
export const DRILL_FRESH_MS = 20_000

/** A note's box on screen, relative to the canvas element (both getBoundingClientRect). */
export function screenBoxIn(canvasRect, noteRect) {
  if (!canvasRect || !noteRect || !(noteRect.width > 0) || !(noteRect.height > 0)) return null
  return { x: noteRect.left - canvasRect.left, y: noteRect.top - canvasRect.top, width: noteRect.width, height: noteRect.height }
}

/**
 * Where `box` (canvas units) shows on the canvas element (px) under the camera `cam` in a `view` (w, h) viewport:
 * the note's own box, without its pile or badge.
 */
export function screenBoxOf(box, cam, view) {
  if (!box || !cam || !view || !(cam.scale > 0)) return null
  return {
    x: (box.x - cam.cx) * cam.scale + view.w / 2,
    y: (box.y - cam.cy) * cam.scale + view.h / 2 + (cam.dy || 0),
    width: box.width * cam.scale,
    height: box.height * cam.scale,
  }
}

/** A solid color the veil may take ("#fde68a"), or null for none, a gradient or a see-through note. */
export function solidColor(value) {
  const v = String(value ?? '').trim()
  if (!v || v === 'none' || v === 'transparent' || v.includes('-') || /^rgba?\(.*,\s*0\s*\)$/.test(v)) return null
  return /^(#[0-9a-f]{3,8}|rgba?\([^)]*\)|hsla?\([^)]*\)|[a-z]+)$/i.test(v) ? v : null
}

/**
 * The step remembered for the slate open now (`here`): a step in to it (`to === here`) from the slate above it
 * (`from`, when given), taken within `maxAge` ms (DRILL_FRESH_MS; Infinity for any). Anything else is null.
 */
export function drillFor(memory, { here, from = null, now = Date.now(), maxAge = DRILL_FRESH_MS } = {}) {
  if (!memory || typeof memory !== 'object' || memory.to !== here) return null
  if (from && memory.from !== from) return null
  if (!(now - Number(memory.at) <= (maxAge ?? DRILL_FRESH_MS))) return null
  return memory
}

/**
 * Which way a step to `to` goes from the trail (top first, the slate open now last): 'up' to a slate above,
 * 'in' to one of `links` (the slates this one opens), else 'fresh' (no zoom: a slate with no tie to this one).
 */
export function drillDirection(trail, links, to) {
  const list = Array.isArray(trail) ? trail : []
  const at = list.findIndex((e) => e?.shareId === to)
  if (at >= 0 && at < list.length - 1) return 'up'
  if ((Array.isArray(links) ? links : []).some((l) => l?.shareId === to)) return 'in'
  return 'fresh'
}

/**
 * Whether the browser's Back or Forward from the slate the trail last showed (`from`: { here, trail, links }) to
 * `to` is a step of the trail, so the veil goes up for it: back up to a slate above, or in again to one this slate
 * links to. A pop to the slate itself, or to one off the trail, is a fresh open (the loading screen).
 */
export function backVeilFor(from, to) {
  if (!from || !to || to === from.here) return false
  return drillDirection(from.trail, from.links, to) !== 'fresh'
}

/** The ids of a slate's notes (the engine's), for the camera's box of all of them. */
export function noteIdsOf(v2) {
  try {
    return (v2?.nodes?.allNodes ?? []).map((n) => n?.options?.id).filter(Boolean)
  } catch {
    return []
  }
}
