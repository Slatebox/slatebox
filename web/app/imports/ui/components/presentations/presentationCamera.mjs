// Where the live player's camera comes to rest on a step, as numbers: the one place the player
// (livePresenter.mjs) and the exports (a presentation's PDF and PowerPoint file, in the browser and
// for agents) both take it from, so a slide is the frame people see once the camera has landed.
//   stepTarget: what the player asks the engine's camera to frame for a step (its box, how much of
//   the screen it fills, the room kept clear for the caption and the controls, its roll, its zoom cap).
//   settledView: the part of the slate on screen when the camera rests there, through the engine's
//   own camera sums (cameraFor and viewboxFor, slateboxjs core/Camera.ts), never sums of our own.
// No flight, no pan, no zoom: the frame the step arrives at.
import { cameraFor, viewboxFor } from 'slateboxjs'
import { rotatedBounds } from './presentationFraming.mjs'
import { DECK_ASPECT, deckPage, validBox } from '../../../api/common/export-layout.mjs'

/** The stage a slide stands for: a full-screen presenter this many pixels high (1080p at 16:9). */
export const DECK_STAGE_HEIGHT = 1080

/**
 * What the player's camera frames for `step` (a version 5 deck step): the engine camera's target.
 * inset: the pixels the host's own controls cover along the bottom. calm: reduced motion (no roll).
 */
export function stepTarget(step, { inset = 0, calm = false } = {}) {
  const cam = step?.camera || {}
  const box = step?.box || { x: 0, y: 0, width: 1, height: 1 }
  return {
    bbox: { x: box.x, y: box.y, width: box.width, height: box.height },
    fill: cam.fill ?? 0.86,
    cover: Boolean(cam.cover),
    roll: calm ? 0 : cam.roll || 0,
    bottom: cam.cover ? inset : 70 + inset,
    top: cam.cover ? 0 : 64,
    maxScale: step?.deep ? 60 : 8,
  }
}

/** A screen narrower than this, and taller than it is wide, is a phone: it frames a step's phone box. */
export const PHONE_SCREEN = Object.freeze({ maxWidth: 600, maxAspect: 0.8 })

/** `frame` grown to hold every note `step` names (step.nodeIds, less step.hide) whose box `boxes` gives. */
function holdNotes(frame, step, boxes) {
  if (!boxes || typeof boxes.get !== 'function') return frame
  const hidden = new Set((Array.isArray(step?.hide) ? step.hide : []).map(String))
  const held = [step?.nodeIds ?? []].flat().map(String).filter((id) => !hidden.has(id)).map((id) => boxes.get(id)).filter(validBox)
  const out = held.filter((b) => b.x < frame.x || b.y < frame.y || b.x + b.width > frame.x + frame.width || b.y + b.height > frame.y + frame.height)
  if (!out.length) return frame
  const x = Math.min(frame.x, ...out.map((b) => b.x))
  const y = Math.min(frame.y, ...out.map((b) => b.y))
  return {
    x, y,
    width: Math.max(frame.x + frame.width, ...out.map((b) => b.x + b.width)) - x,
    height: Math.max(frame.y + frame.height, ...out.map((b) => b.y + b.height)) - y,
  }
}

/** Whether a screen of `w` by `h` pixels is a phone (PHONE_SCREEN). */
export const isPhoneScreen = ({ w, h } = {}) => w > 0 && h > 0 && w < PHONE_SCREEN.maxWidth && w / h <= PHONE_SCREEN.maxAspect
const isPhone = isPhoneScreen

/**
 * The step a screen of `w` by `h` pixels frames: on a phone (PHONE_SCREEN) a step that names a phone frame
 * (step.phone: { box, fill? }, what a narrow screen can read) frames that, as the deck wrote it, instead of its wide
 * box; anything else frames the step as it is. Exports never pass a screen, so a slide stays the wide frame.
 * A step with no phone frame never cuts a note it is about on a phone: its box grows to hold the step's notes
 * (`boxes`: each note's box on the slate, by id; a note hidden on the step is not framed). A hand-written phone frame
 * is kept as written (a title or an overview stays big); the notes it leaves out are not lit there (litOnScreen).
 */
export function stepForScreen(step, screen = {}, { boxes = null } = {}) {
  if (!isPhone(screen)) return step
  const phone = step?.phone && validBox(step.phone.box) ? step.phone : null
  if (phone) return { ...step, box: phone.box, camera: { ...(step.camera || {}), fill: phone.fill ?? 0.94, roll: 0 } }
  if (!validBox(step?.box)) return step
  const fitted = holdNotes(step.box, step, boxes)
  if (fitted === step.box) return step
  return { ...step, box: fitted, camera: { ...(step.camera || {}), fill: 0.94, roll: 0 } }
}

/**
 * The step as a phone lights it: on a phone (PHONE_SCREEN) a lit note that the landed camera does not show whole
 * (between the caption band and the controls) is dimmed like any neighbor, so a hand-written phone frame never shows a
 * half-lit note at its edge. `lit: 'all'` becomes the notes on screen; `cut` lists every note the phone does not show
 * whole (a label there is not lit with its row). Wide screens and exports keep the step's lit.
 * boxes: each note's box on the slate, by id. inset: the pixels the host's controls cover along the bottom.
 */
export function litOnScreen(step, screen = {}, boxes = null, { inset = 0 } = {}) {
  if (!isPhone(screen) || !step || !boxes || typeof boxes.get !== 'function') return step
  const every = step.lit === 'all' || step.lit == null
  if (!every && !Array.isArray(step.lit)) return step
  const lit = every ? [...boxes.keys()] : step.lit
  const target = stepTarget(stepForScreen(step, screen, { boxes }), { inset })
  const cam = cameraFor(target.bbox, screen, target)
  const turn = ((cam.roll || 0) * Math.PI) / 180
  const onScreen = (x, y) => {
    const dx = (x - cam.cx) * cam.scale
    const dy = (y - cam.cy) * cam.scale
    const sx = dx * Math.cos(turn) - dy * Math.sin(turn) + screen.w / 2
    const sy = dx * Math.sin(turn) + dy * Math.cos(turn) + screen.h / 2 + (cam.dy || 0)
    return sx >= -1 && sx <= screen.w + 1 && sy >= target.top - 1 && sy <= screen.h - target.bottom + 1
  }
  const whole = (id) => {
    const b = boxes.get(String(id))
    if (!validBox(b)) return true
    return onScreen(b.x, b.y) && onScreen(b.x + b.width, b.y) && onScreen(b.x, b.y + b.height) && onScreen(b.x + b.width, b.y + b.height)
  }
  const kept = lit.filter(whole)
  // every note the phone cuts, so a cut label in a lit row is not lit with it (presentationDim litWithGround `off`)
  const cut = [...boxes.keys()].map(String).filter((id) => !whole(id))
  if (!every && kept.length === lit.length && !cut.length) return step
  return { ...step, lit: kept, cut }
}

/** The stage for an aspect ratio (width / height), DECK_STAGE_HEIGHT pixels high. */
export function deckStage(aspect = 16 / 9, height = DECK_STAGE_HEIGHT) {
  const a = Number.isFinite(aspect) && aspect > 0 ? aspect : 16 / 9
  return { w: Math.round(height * a), h: height }
}

/**
 * The part of the slate on screen once the camera has landed on `step`, in canvas units: the
 * screen's rectangle { x, y, width, height } (the screen is level; with roll the slate under it is
 * turned by `roll` degrees about its centre, as the player turns it), and `bounds`, the level box
 * that holds all of it (the rectangle itself when there is no roll). The stage is `aspect` wide and
 * no controls cover it (inset 0), as in a full-screen presenter whose controls have faded.
 */
export function settledView(step, { aspect = 16 / 9, height = DECK_STAGE_HEIGHT, inset = 0, calm = false } = {}) {
  const view = deckStage(aspect, height)
  const target = stepTarget(step, { inset, calm })
  // The engine's Camera.resolve: cameraFor(the box, the viewport, the target with its roll).
  const cam = cameraFor(target.bbox, view, { ...target, roll: target.roll })
  // The engine's Camera.apply, on a canvas the size of the screen: the viewbox is what shows.
  const rect = viewboxFor(cam, view)
  const roll = cam.roll || 0
  return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, roll, bounds: rotatedBounds(rect, roll), stage: view }
}

/**
 * A presentation step's page (a PDF page, a PowerPoint slide): its settled view on a 16:9 stage. A
 * step that frames nothing on the slate as it is now (its notes are gone) shows the whole slate,
 * `content`. Null when there is nothing to show. step: { box, camera?: { fill, cover, roll }, deep? }.
 */
export function slidePage(step, content = null) {
  const box = validBox(step?.box) ? step.box : validBox(content) ? content : null
  if (!box) return null
  return deckPage(settledView({ ...step, box }, { aspect: DECK_ASPECT }))
}
