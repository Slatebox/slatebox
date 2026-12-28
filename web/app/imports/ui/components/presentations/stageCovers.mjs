// What of the page's own lies over a presentation's stage: the bar, the logo, the badge, the button that closes. Measured
// on screen and handed to the stage as rectangles on it, so that no words of the slate lie half under one
// (presentationCamera.mjs clearOf). Something new over the stage says so with data-over-stage.
export const OVER_STAGE = '.sb-presentation-controls, .sb-presentation-logo, .sb-presenter-bar-immersive, [data-made-with-chip], [data-over-stage]'
/** The air around one of them, in pixels. */
const AIR = 4

/** `box` (a DOMRect) as a rectangle on `stage` (another), or null when it isn't over it. */
export function rectOn(stage, box) {
  if (!stage || !(box?.width > 0) || !(box.height > 0)) return null
  const at = { left: box.left - stage.left - AIR, top: box.top - stage.top - AIR, right: box.right - stage.left + AIR, bottom: box.bottom - stage.top + AIR }
  if (at.left >= stage.width || at.top >= stage.height || at.right <= 0 || at.bottom <= 0) return null
  return Object.fromEntries(Object.entries(at).map(([key, v]) => [key, Math.round(v)]))
}

/** Every one of them over `stage` (an element) now. */
export function coversOver(stage) {
  const own = stage?.getBoundingClientRect()
  if (!own?.width) return []
  return [...stage.ownerDocument.querySelectorAll(OVER_STAGE)].map((el) => rectOn(own, el.getBoundingClientRect())).filter(Boolean)
}

/** How wide the step's words are at most, over a stage `w` wide (presenterBar.mjs captionPlaceSx). */
const wordsWide = (w) => Math.min(900, w - 24)
/** How far up from the stage's foot the step's words begin: over the controls (`bar` high) and over whatever else stands in the lower half where they would. */
export function footOver(covers, { w, h }, bar = 0) {
  const left = (w - wordsWide(w)) / 2, right = w - left
  return (covers || []).filter((one) => one.top > h / 2 && one.left < right && one.right > left).sort((a, b) => b.top - a.top)
    .reduce((foot, one) => (one.bottom >= h - foot - 24 ? Math.max(foot, h - one.top) : foot), bar)
}
