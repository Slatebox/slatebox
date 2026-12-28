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
import { holedNotes, noteWords, pictureNotes } from './presentationDim.mjs'
import { DECK_ASPECT, deckPage, validBox } from '../../../api/common/export-layout.mjs'
import { sameLift } from '../../../api/common/presentation-lift.mjs'

/** The stage a slide stands for: a full-screen presenter this many pixels high (1080p at 16:9). */
export const DECK_STAGE_HEIGHT = 1080

/**
 * What the player's camera frames for `step` (a version 5 deck step): the engine camera's target.
 * inset: the pixels the host's own controls cover along the bottom. over: those the page's own words for the step cover
 * along the top (BasePresent `captions`). calm: reduced motion (no roll).
 */
export function stepTarget(step, { inset = 0, over = 0, calm = false } = {}) {
  const cam = step?.camera || {}
  const box = step?.box || { x: 0, y: 0, width: 1, height: 1 }
  return {
    bbox: { x: box.x, y: box.y, width: box.width, height: box.height },
    fill: cam.fill ?? 0.86,
    cover: Boolean(cam.cover),
    roll: calm ? 0 : cam.roll || 0,
    bottom: cam.cover ? inset : 70 + inset,
    top: Math.max(cam.cover ? 0 : 64, over),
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
/** A phone, or any other screen clearly taller than it is wide (a tablet held upright): where a step that says where its words go stands as on a phone. */
export const isTall = ({ w, h } = {}) => w > 0 && h > 0 && w / h <= 0.85

/**
 * How a phone held upright reads a step (stepForScreen): the step's title (its biggest words) between `titleMin` and
 * `titleMax` pixels wide, so it is never a speck nor cut at the screen's sides, and, as far as that allows, no words
 * under `bodyMin` pixels high. `top`, `bottom`: the caption band and the controls the camera keeps clear (stepTarget's
 * top, and its bottom with the phone's control bar), so the frame is fitted by its width, never squeezed by its height.
 */
export const PHONE_READ = Object.freeze({ titleMin: 280, titleMax: 374, bodyMin: 12, top: 64, bottom: 70 + 64 })

const TITLE_LETTERS = 4
const inside = (outer, inner, slack) => inner.x >= outer.x - slack && inner.y >= outer.y - slack
  && inner.x + inner.width <= outer.x + outer.width + slack && inner.y + inner.height <= outer.y + outer.height + slack

/**
 * What a phone reads in `frame` on `step`: the notes with words the frame holds whole (less step.hide), its title (the
 * biggest words with at least four letters: a number or a code is not a title; ties go to the wider, then the higher
 * note) and the smallest type among them. → { title: { id, box, font } | null, smallest } or null without words.
 * boxes: each note's box by id, as slateNoteBoxes measures them (noteWords holds their words).
 */
export function phoneReading(step, frame, boxes) {
  const words = noteWords(boxes)
  if (!words || !validBox(frame)) return null
  const hidden = new Set((Array.isArray(step?.hide) ? step.hide : []).map(String))
  const slack = 0.01 * Math.max(frame.width, frame.height)
  const read = []
  words.forEach((w, id) => {
    const box = boxes.get(id)
    if (hidden.has(id) || !validBox(box) || !inside(frame, box, slack)) return
    read.push({ id, box, font: w.font, letters: (w.text.match(/\p{L}/gu) || []).length })
  })
  if (!read.length) return null
  const titled = read.filter((r) => r.letters >= TITLE_LETTERS)
    .sort((a, b) => b.font - a.font || b.box.width - a.box.width || a.box.y - b.box.y)
  const title = titled[0] ? { id: titled[0].id, box: titled[0].box, font: titled[0].font } : null
  return { title, smallest: Math.min(...read.map((r) => r.font)) }
}

/** Whether a note the step is about, or one with words, is whole in the frame `from` and not in `to`. */
function cutsNote(step, boxes, from, to) {
  const hidden = new Set((Array.isArray(step?.hide) ? step.hide : []).map(String))
  const ids = new Set([...[step?.nodeIds ?? []].flat().map(String), ...(noteWords(boxes)?.keys() ?? [])])
  return [...ids].some((id) => {
    const box = boxes.get(id)
    return !hidden.has(id) && validBox(box) && inside(from, box, 0.5) && !inside(to, box, 0.5)
  })
}

/** On a phone, the words around a drawn part may be this small (pixels) before it is shown without them; and how much of the frame a part takes, one way or the other, for the step to be about it. */
const PART = { wordsMin: 8, share: 0.4 }

/**
 * What a phone shows of a step about a drawn part (a note with holes in it): all of the frame while its words can still
 * be read, else the part alone. Never a corner of it, with a label in the middle. Null when the step is about no part.
 */
function partFrame(step, frame, room, boxes, smallest) {
  const hidden = new Set((Array.isArray(step?.hide) ? step.hide : []).map(String))
  const parts = [...holedNotes(boxes)].filter((id) => !hidden.has(id)).map((id) => boxes.get(id)).filter((b) => validBox(b) && inside(frame, b, 0.01 * Math.max(frame.width, frame.height)))
  if (!parts.length) return null
  const [x, y] = [Math.min(...parts.map((b) => b.x)), Math.min(...parts.map((b) => b.y))]
  const part = { x, y, width: Math.max(...parts.map((b) => b.x + b.width)) - x, height: Math.max(...parts.map((b) => b.y + b.height)) - y }
  if (part.width < PART.share * frame.width && part.height < PART.share * frame.height) return null
  return smallest * Math.min(room.w / frame.width, room.h / frame.height) >= PART.wordsMin ? { ...frame } : part
}

/**
 * The frame a phone held upright (`screen`) reads `frame` by (PHONE_READ): fitted by its width at `fill`, then zoomed
 * in until its smallest words are bodyMin pixels high, never past the point its title would be wider than titleMax,
 * and never so far out that its title is narrower than titleMin. A closer frame stays on the title: it keeps the title
 * whole and starts at its top. A frame taller than the screen's room is cut to the room, from the title down. The
 * same frame when there is nothing to read. `middle` (a step whose deck writes no phone frame): the title stands in the
 * middle of the screen, also at the frame's side, unless that would cut a note the phone shows whole. `fits`: the title
 * is never wider than the screen, also on a phone narrower than titleMax.
 */
export function readingFrame(step, frame, screen, boxes, fill = 0.94, { middle = false, fits = false } = {}) {
  const reading = phoneReading(step, frame, boxes)
  if (!reading) return frame
  const room = { w: screen.w * fill, h: Math.max(1, screen.h - PHONE_READ.top - PHONE_READ.bottom) * fill }
  const drawn = partFrame(step, frame, room, boxes, reading.smallest)
  if (drawn) return drawn
  let scale = Math.max(room.w / frame.width, PHONE_READ.bodyMin / reading.smallest)
  const title = reading.title?.box
  if (title) scale = Math.min(Math.max(scale, PHONE_READ.titleMin / title.width), (fits ? Math.min(PHONE_READ.titleMax, room.w) : PHONE_READ.titleMax) / title.width)
  const width = room.w / scale
  const height = Math.min(Math.max(frame.height, title ? title.height : 0), room.h / scale)
  const clampTo = (start, size, lo, span) => (size >= span ? lo + (span - size) / 2 : Math.min(Math.max(start, lo), lo + span - size))
  // across: centred on the frame when it is wider than the frame, else on the title, kept inside the frame
  const across = title ? title.x + title.width / 2 - width / 2 : frame.x + (frame.width - width) / 2
  const kept = clampTo(across, width, frame.x, frame.width)
  // down: the whole frame when it fits, else from just above the title
  const down = height >= frame.height ? frame.y + (frame.height - height) / 2 : (title ? title.y - 0.04 * height : frame.y)
  const y = height >= frame.height ? down : clampTo(down, height, frame.y, frame.height)
  const x = middle && title && width < frame.width && !cutsNote(step, boxes, { x: kept, y, width, height }, { x: across, y, width, height }) ? across : kept
  const out = { x, y, width, height }
  const same = ['x', 'y', 'width', 'height'].every((k) => Math.abs(out[k] - frame[k]) < 0.5)
  return same ? frame : out
}

/**
 * The step a screen of `w` by `h` pixels frames: on a phone (PHONE_SCREEN) a step that names a phone frame
 * (step.phone: { box, fill? }, what a narrow screen can read) frames that, as the deck wrote it, instead of its wide
 * box; anything else frames the step as it is. Exports never pass a screen, so a slide stays the wide frame.
 * A step with no phone frame never cuts a note it is about on a phone: its box grows to hold the step's notes
 * (`boxes`: each note's box on the slate, by id; a note hidden on the step is not framed). A hand-written phone frame
 * is kept as written (a title or an overview stays big); the notes it leaves out are not lit there (litOnScreen).
 * A step that fills the screen (camera.cover: a style's full-bleed opening and end) is fitted on a screen taller than it
 * is wide, when its frame is wider than that: filling it would cut its sides off, and with them its title and the button.
 */
export function stepForScreen(written, screen = {}, { boxes = null } = {}) {
  const cut = written?.camera?.cover && isTall(screen) && validBox(written.box) && written.box.width / written.box.height > screen.w / screen.h
  const step = cut ? { ...written, camera: { ...written.camera, cover: false, fill: 0.94 } } : written
  if (!isPhone(screen) && !(step?.phone?.place && isTall(screen))) return step
  const phone = step?.phone && validBox(step.phone.box) ? step.phone : null
  if (phone) {
    const fill = phone.fill ?? 0.94
    // a step that also says where its words go on a phone was laid out for one: its frame is right as written
    if (phone.place) return { ...step, box: phone.box, camera: { ...(step.camera || {}), fill, roll: 0 } }
    return { ...step, box: readingFrame(step, phone.box, screen, boxes, fill), camera: { ...(step.camera || {}), fill, roll: 0 } }
  }
  if (!validBox(step?.box)) return step
  const held = holdNotes(step.box, step, boxes)
  // A poster labels its illustration in-place. Zooming a short heading to
  // the phone's title width can cut off the longer caption directly under it.
  if (step.camera?.fitFrame) return { ...step, box: held, camera: { ...step.camera, fill: 0.94, roll: 0 } }
  const fitted = readingFrame(step, held, screen, boxes, 0.94, { middle: true, fits: cut })
  if (fitted === step.box) return step
  return { ...step, box: fitted, camera: { ...(step.camera || {}), fill: 0.94, roll: 0 } }
}

/**
 * Where a step's own notes stand on a phone or a tablet held upright, when the deck says so (step.phone.place: { id: { x, y } }):
 * words that are beside a drawing on a wide screen go over it on a tall one. Note id -> { x, y }; none on other screens.
 */
export function placesOn(deck, screen = {}) {
  const places = new Map()
  if (!isTall(screen)) return places
  for (const step of deck?.steps || []) for (const [id, at] of Object.entries(step?.phone?.place || {})) if (Number.isFinite(at?.x) && Number.isFinite(at?.y)) places.set(id, { x: at.x, y: at.y })
  return places
}

/** How much of a step's own picture a phone shows, at least, for it to be lit (litOnScreen). */
const PICTURE_SHOWS = 0.5
/** How much of `b` is on the screen, 0 to 1: of 400 points spread evenly over it, how many `onScreen` has. */
const shareOn = (b, onScreen) => Array.from({ length: 400 }, (_, i) => onScreen(b.x + (((i % 20) + 0.5) / 20) * b.width, b.y + ((Math.floor(i / 20) + 0.5) / 20) * b.height)).filter(Boolean).length / 400

/**
 * The step as a phone lights it: on a phone (PHONE_SCREEN) a lit note that the landed camera does not show whole
 * (between the caption band and the controls) is dimmed like any neighbor, so a hand-written phone frame never shows a
 * half-lit note at its edge. `lit: 'all'` becomes the notes on screen; `cut` lists every note the phone does not show
 * whole (a label there is not lit with its row). The step's own picture is lit also where the screen cuts its edge off,
 * while at least half of it shows: it has no words to end halfway, and dimmed it was hardly seen. Wide screens and
 * exports keep the step's lit.
 * boxes: each note's box on the slate, by id. inset, over: as in stepTarget.
 */
export function litOnScreen(step, screen = {}, boxes = null, { inset = 0, over = 0 } = {}) {
  if (!isPhone(screen) || !step || !boxes || typeof boxes.get !== 'function') return step
  const every = step.lit === 'all' || step.lit == null
  if (!every && !Array.isArray(step.lit)) return step
  const lit = every ? [...boxes.keys()] : step.lit
  const target = stepTarget(stepForScreen(step, screen, { boxes }), { inset, over })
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
  const own = new Set((Array.isArray(step.own) ? step.own : []).map(String)), pictures = pictureNotes(boxes)
  const shows = (id) => whole(id) || (own.has(String(id)) && pictures.has(String(id)) && shareOn(boxes.get(String(id)), onScreen) >= PICTURE_SHOWS)
  // an overview (lit: 'all') with a written phone frame (a cover's title group) lights what that frame holds: the rest
  // of the slate the screen shows around it is dimmed, so the title stands out instead of a speck of the whole board
  const framed = every && step.phone && validBox(step.phone.box) ? step.phone.box : null
  const slack = framed ? 0.01 * Math.max(framed.width, framed.height) : 0
  const kept = lit.filter(shows).filter((id) => !framed || !validBox(boxes.get(String(id))) || inside(framed, boxes.get(String(id)), slack))
  // every note the phone cuts, so a cut label in a lit row is not lit with it (presentationDim litWithGround `off`)
  const cut = [...boxes.keys()].map(String).filter((id) => !shows(id))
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

const sameBox = (a, b) => validBox(a) && validBox(b) && ['x', 'y', 'width', 'height'].every((k) => Math.abs(a[k] - b[k]) < 0.5)
const listKey = (list) => (Array.isArray(list) ? [...list].map(String).sort().join('|') : String(list ?? ''))

/**
 * Whether deck step `b` shows on `screen` just what step `a` does: the same frame where the camera lands (a phone's own
 * frame: stepForScreen), the same notes lit and hidden, the same words. A step that only holds the frame to light or
 * reveal something else (a 'hold') is not a repeat. The player skips a repeat (presentationSteps.mjs viewAfter).
 */
export function repeatsStep(a, b, screen = {}, boxes = null) {
  if (!a || !b) return false
  if (a === b) return true
  if (listKey(a.lit) !== listKey(b.lit) || listKey(a.hide) !== listKey(b.hide) || listKey(a.own) !== listKey(b.own)) return false
  // the same frame, one flat and one in 3D (or seen another way), is not a repeat
  if (!sameLift(a, b)) return false
  if ((a.narrative || '') !== (b.narrative || '') || (a.kicker || '') !== (b.kicker || '')) return false
  return sameBox(stepForScreen(a, screen, { boxes }).box, stepForScreen(b, screen, { boxes }).box)
}
