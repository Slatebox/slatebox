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
import { holedNotes, notePictures, noteWords } from './presentationDim.mjs'
import { DECK_ASPECT, deckPage, validBox } from '../../../api/common/export-layout.mjs'
import { liftedStep, sameLift } from '../../../api/common/presentation-lift.mjs'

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
 * A step a phone has chosen a note for (step.read: phoneSteps) has that note as its title.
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
  const chosen = step?.read != null && !hidden.has(String(step.read)) ? boxes.get(String(step.read)) : null
  if (validBox(chosen) && inside(frame, chosen, slack)) {
    const font = words.get(String(step.read))?.font ?? Infinity // (a photo has no type to keep readable)
    return { title: { id: String(step.read), box: chosen, font }, smallest: font }
  }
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

/**
 * The step as a phone lights it: on a phone (PHONE_SCREEN) a lit note that the landed camera does not show whole
 * (between the caption band and the controls) is dimmed like any neighbor, so a hand-written phone frame never shows a
 * half-lit note at its edge. `lit: 'all'` becomes the notes on screen; `cut` lists every note the phone does not show
 * whole (a label there is not lit with its row). Wide screens and exports keep the step's lit.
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
  // an overview (lit: 'all') with a written phone frame (a cover's title group) lights what that frame holds: the rest
  // of the slate the screen shows around it is dimmed, so the title stands out instead of a speck of the whole board
  const framed = every && step.phone && validBox(step.phone.box) ? step.phone.box : null
  const slack = framed ? 0.01 * Math.max(framed.width, framed.height) : 0
  const kept = lit.filter(whole).filter((id) => !framed || !validBox(boxes.get(String(id))) || inside(framed, boxes.get(String(id)), slack))
  // every note the phone cuts, so a cut label in a lit row is not lit with it (presentationDim litWithGround `off`)
  const cut = [...boxes.keys()].map(String).filter((id) => !whole(id))
  if (!every && kept.length === lit.length && !cut.length) return step
  return { ...step, lit: kept, cut }
}

// Words this much bigger than others are read before them. A style fits the letters to each note, so notes that belong
// together come out up to a third apart, the shorter words bigger.
const CLEARLY_BIGGER = 1.5

/** These notes in the order a person reads them: clearly bigger words first, then row by row, each from the left. */
function readingOrder(ids, boxes, words) {
  const size = (id) => Math.max(1, words?.get(id)?.font ?? 1)
  const biggest = Math.max(...ids.map(size))
  const rank = new Map() // [how much smaller than the biggest, the row it stands in]
  let row = 0
  let first = null
  for (const id of [...ids].sort((a, b) => boxes.get(a).y - boxes.get(b).y)) {
    const box = boxes.get(id)
    if (first && box.y > first.y + first.height / 2) { row += 1; first = null }
    first ??= box // (one that begins in the upper half of the row's first note stands in that row)
    rank.set(id, [Math.floor(Math.log(biggest / size(id)) / Math.log(CLEARLY_BIGGER)), row])
  }
  return [...ids].sort((a, b) => rank.get(a)[0] - rank.get(b)[0] || rank.get(a)[1] - rank.get(b)[1] || boxes.get(a).x - boxes.get(b).x)
}

// How many notes are tried for one step: the first that fits is taken, and nearly always it is the first.
const PHONE_TRIES = 6

/**
 * A talk's steps as a phone shows them. A step often lights more notes than a phone shows large enough to read; it then
 * read the biggest words every time, and Next brought the same picture again. Here such a step reads a note it lights
 * that no step before it has shown (clearly bigger words first, then as one reads: row by row, from the left); when all
 * have been shown, or the step already shows a new one, it reads as it always did. → the steps, each with
 *   onPhone    the notes it shows lit and whole
 *   read       where a note was chosen, its id: stepForScreen frames it, litOnScreen lights it
 *   phoneView  the step whose picture it is: its own, or that of the step before it when it lights nothing new and shows
 *              the very notes that one shows, large enough to read. A little closer is not another picture (repeatsStep).
 * It goes by the talk and the screen alone, so Previous, a turn of the phone and a follower's own phone all come to the
 * same picture. Any other screen: the same `steps`.
 * As written stay: a step with words or a picture of its own (the end's "Open the slate"), one with a phone frame, a
 * poster (fitFrame), a held frame, and one that names something other than the slate's notes (a board) or is about a
 * drawn part (partFrame). A step in 3D reads the note it reads flat: its picture rises out of the flat one, in the same
 * frame, also when 3D is switched on or off while it shows. It is never another step's picture. decor: the ids a style added, never chosen. inset, over: as in stepTarget; over is a list, by step.
 */
export function phoneSteps(steps, screen = {}, boxes = null, { inset = 0, over = [], decor = [] } = {}) {
  if (!isPhone(screen) || !Array.isArray(steps) || !boxes || typeof boxes.get !== 'function') return steps
  const words = noteWords(boxes)
  const pictures = notePictures(boxes)
  const added = new Set([decor ?? []].flat().map(String))
  const seen = new Set()
  const shownOf = (step, at) => { const { lit } = litOnScreen(step, screen, boxes, { inset, over: over[at] }); return Array.isArray(lit) ? lit.map(String) : [...boxes.keys()].map(String) }
  // a note's words are readable once it is framed as a title: a wall of small type is not
  const readable = (id) => pictures?.has(id) || (words?.get(id)?.font ?? 0) * (PHONE_READ.titleMax / boxes.get(id).width) >= PHONE_READ.bodyMin
  let before = null // the step before this one, if a phone may take its picture for this one's
  return steps.map((step, at) => {
    if (!step) return step
    let onPhone = shownOf(step, at)
    let read = null
    const lit = (Array.isArray(step.lit) ? step.lit : step.nodeIds ?? []).map(String)
    const asWritten = (step.phone && validBox(step.phone.box)) || step.camera?.fitFrame || step.move === 'hold' || !validBox(step.box)
      || lit.some((id) => !boxes.has(id)) || Boolean(partFrame(step, holdNotes(step.box, step, boxes), screen, boxes, 0))
    const not = new Set([...(step.hide || []), ...(step.own || [])].map(String))
    const holds = (id) => (words?.has(id) || pictures?.has(id)) && !added.has(id)
    const speaks = (step.own || []).some((id) => holds(String(id))) // (another note's frame would cut its own words off)
    const told = (step.lit === 'all' || !lit.length ? [...boxes.keys()].map(String) : lit).every((id) => seen.has(id) || not.has(id) || !holds(id))
    if (!asWritten && !speaks) {
      const shown = new Set(onPhone)
      const left = lit.filter((id) => !shown.has(id) && !seen.has(id) && !not.has(id) && holds(id) && validBox(boxes.get(id)) && readable(id))
      if (left.length && !onPhone.some((id) => holds(id) && !seen.has(id))) {
        for (const id of readingOrder(left, boxes, words).slice(0, PHONE_TRIES)) {
          const there = shownOf({ ...step, read: id }, at)
          if (there.includes(id)) { read = id; onPhone = there; break }
        }
      }
    }
    const hidden = new Set((step.hide || []).map(String))
    onPhone.forEach((id) => { if (!hidden.has(id)) seen.add(id) })
    const shows = onPhone.filter((id) => holds(id) && !not.has(id))
    const own = asWritten || liftedStep(step) || step.deep || !shows.length || !shows.every(readable) // (a close-up asked for is a picture of its own)
    const phoneView = !own && told && before && listKey(before.onPhone) === listKey(onPhone) ? before.phoneView : at
    before = own ? null : { onPhone, phoneView }
    return { ...step, onPhone, phoneView, ...(read && { read }) }
  })
}

/**
 * The notes a screen reader is told of at step `index`: the ones it lights, and those of the steps after it that show the
 * same here (repeatsStep). Next passes those over, and one of them may light a note too small for this screen.
 */
export function litThrough(steps, index, screen = {}, boxes = null) {
  const step = steps?.[index]
  const ids = Array.isArray(step?.lit) ? step.lit.map(String) : []
  for (let k = index + 1; k < steps.length && repeatsStep(steps[k], step, screen, boxes); k += 1) if (Array.isArray(steps[k].lit)) ids.push(...steps[k].lit.map(String))
  return [...new Set(ids)]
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
// What a step has besides its picture and its place in the talk (a sound, a question ...; a 3D step's heights: sameLift).
const PICTURE = new Set(['id', 'layout', 'nodeIds', 'lit', 'box', 'phone', 'camera', 'duration', 'reveal', 'deep', 'move', 'narrative', 'x', 'y', 'scale', 'rotation', 'read', 'onPhone', 'phoneView', 'own', 'hide', 'kicker', 'lift'])
const besides = (step) => JSON.stringify(Object.keys(step).filter((k) => !PICTURE.has(k) && step[k] != null).sort().map((k) => [k, step[k]]))
const listKey = (list) => (Array.isArray(list) ? [...list].map(String).sort().join('|') : String(list ?? ''))

/**
 * Whether deck step `b` shows on `screen` just what step `a` does: the same frame where the camera lands (a phone's own
 * frame: stepForScreen), the same notes lit and hidden, the same words. A step that only holds the frame to light or
 * reveal something else (a 'hold') is not a repeat. The player skips a repeat (presentationSteps.mjs viewAfter).
 * On a phone, for steps whose notes it has chosen (phoneSteps), what counts is what it shows: the notes lit whole there,
 * not all the step names, nor a narrative or kicker (on the screen only as notes of the step's own); steps with one
 * `phoneView` are one picture, also where the second comes a little closer. Whatever else a step brings makes it another.
 */
export function repeatsStep(a, b, screen = {}, boxes = null) {
  if (!a || !b) return false
  if (a === b) return true
  if (besides(a) !== besides(b)) return false
  // the same frame, one flat and one in 3D (or seen another way), is not a repeat
  if (!sameLift(a, b)) return false
  const shown = a.onPhone && b.onPhone && isPhone(screen)
  if (listKey(shown ? a.onPhone : a.lit) !== listKey(shown ? b.onPhone : b.lit) || listKey(a.hide) !== listKey(b.hide) || listKey(a.own) !== listKey(b.own)) return false
  if (!shown && ((a.narrative || '') !== (b.narrative || '') || (a.kicker || '') !== (b.kicker || ''))) return false
  if (shown && a.phoneView != null && a.phoneView === b.phoneView) return true
  return sameBox(stepForScreen(a, screen, { boxes }).box, stepForScreen(b, screen, { boxes }).box)
}
