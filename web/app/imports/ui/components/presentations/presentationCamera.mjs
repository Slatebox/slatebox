// Where the live player's camera comes to rest on a step, as numbers: the one place the player
// (livePresenter.mjs) and the exports (a presentation's PDF and PowerPoint file, in the browser and
// for agents) both take it from, so a slide is the frame people see once the camera has landed.
//   stepTarget: what the player asks the engine's camera to frame for a step (its box, how much of
//   the screen it fills, the room kept clear for the caption and the controls, its roll, its zoom cap).
//   settledView: the part of the slate on screen when the camera rests there, through the engine's
//   own camera sums (cameraFor and viewboxFor, slateboxjs core/Camera.ts), never sums of our own.
// No flight, no pan, no zoom: the frame the step arrives at.
import { cameraFor, viewboxFor } from 'slateboxjs'
import { fitFrame, rotatedBounds, unionFrame } from './presentationFraming.mjs'
import { holedNotes, noteWords, pictureNotes, withWords, wordsIn } from './presentationDim.mjs'
import { DECK_ASPECT, deckPage, validBox } from '../../../api/common/export-layout.mjs'
import { sameLift } from '../../../api/common/presentation-lift.mjs'

/** The stage a slide stands for: a full-screen presenter this many pixels high (1080p at 16:9). */
export const DECK_STAGE_HEIGHT = 1080

/**
 * What the player's camera frames for `step` (a version 5 deck step): the engine camera's target.
 * inset: the pixels the host's own controls cover along the bottom. over: those the page's own words for the step cover
 * along the top (BasePresent `captions`). calm: reduced motion (no roll).
 * camera.whole: nothing covers the picture on this step, so its box has the whole screen, by its fill (a presentation that plays by a clock).
 */
export function stepTarget(step, { inset = 0, over = 0, foot = 0, calm = false } = {}) {
  const cam = step?.camera || {}
  const box = step?.box || { x: 0, y: 0, width: 1, height: 1 }
  return {
    bbox: { x: box.x, y: box.y, width: box.width, height: box.height },
    fill: cam.fill ?? 0.86,
    cover: Boolean(cam.cover),
    roll: calm ? 0 : cam.roll || 0,
    bottom: cam.whole ? (foot && inset + foot) : inset + (cam.cover ? foot : Math.max(70, foot)),
    top: Math.max(cam.cover || cam.whole ? 0 : 64, over),
    maxScale: step?.deep ? 60 : 8,
  }
}

/** How much further back a step may stand so that what is around it is clear of what lies over the stage. */
export const STAND_BACK = 1.35
/** Whether a rectangle on the screen is under `cover`; `edge`: that is the foot of the screen, which cuts only what is in full light. */
const under = (at, { left, top, right, bottom, edge }, lit) => at.left < right - 1 && at.right > left + 1 && at.top < bottom - 1 && at.bottom > top + 1 && (!edge || (Boolean(lit) && at.top < top - 1))
/**
 * No words of the slate lie half under something of ours. The camera keeps the notes a step is about clear of the caption,
 * the bar, the logo and the badge (`covers`: rectangles on the screen, in pixels). What else of the slate lands under one
 * of them is taken into the frame, while the step stands at most STAND_BACK further back; else it steps aside on that step.
 *   others: [{ id, box, lit?, stays? }], the other notes with words that show there. `stays`: a plate the step's own notes
 *   stand on (its box is where its words are): it never goes.
 *   fit(taken) → { far, at(note) → { left, top, right, bottom } }: the camera with those notes held too, how far back it
 *   stands, and where a note is on the screen then.
 *   grows: false where the size its words are read at decides (a phone held upright): the camera stays where it is.
 * → { fit: the camera's answer, taken: [note], aside: [id] }
 */
export function clearOf({ others, covers, fit, grows = true }) {
  const hits = (seen, taken) => others.filter((note) => !taken.includes(note) && covers.some((cover) => under(seen.at(note), cover, note.lit)))
  const look = (taken) => { const seen = fit(taken); return { fit: seen, taken, hits: hits(seen, taken) } }
  const first = look([]), tried = [first]
  const kept = (at) => at.hits.filter(({ stays }) => stays).length
  if (grows) for (const which of [() => true, ({ stays }) => stays]) {
    let now = first
    for (let round = 0; round < 3; round += 1) {
      const more = now.hits.filter(which)
      if (!more.length) break
      now = look([...now.taken, ...more])
      if (!(now.fit.far <= first.fit.far * STAND_BACK)) break
      if (!now.hits.length) return { fit: now.fit, taken: now.taken, aside: [] }
      tried.push(now)
    }
  }
  // none leaves all of it clear: the nearest one that covers the fewest plates
  const best = tried.reduce((a, b) => (kept(b) < kept(a) ? b : a))
  return { fit: best.fit, taken: best.taken, aside: best.hits.filter(({ stays }) => !stays).map(({ id }) => id) }
}

/** The covers of a step, when the page only says how high its words (`over`) and its controls (`inset`) are: from side to side. */
export const bandsOver = ({ w, h }, { over = 0, inset: bar = 0, foot = 0 } = {}, inset = bar + foot) => [...(over > 0 ? [{ left: 0, top: 0, right: w, bottom: over }] : []), ...(inset > 0 ? [{ left: 0, top: h - inset, right: w, bottom: h }] : [])]

/** Where a note is on the screen under a camera (cameraFor's answer), in pixels. */
export function rectUnder(cam, { w, h }, { x, y, width, height }) {
  const turn = ((cam.roll || 0) * Math.PI) / 180, cos = Math.cos(turn), sin = Math.sin(turn)
  const at = [[x, y], [x + width, y], [x, y + height], [x + width, y + height]].map(([px, py]) => { const dx = (px - cam.cx) * cam.scale, dy = (py - cam.cy) * cam.scale; return [dx * cos - dy * sin + w / 2, dx * sin + dy * cos + h / 2 + (cam.dy || 0)] })
  return { left: Math.min(...at.map((p) => p[0])), top: Math.min(...at.map((p) => p[1])), right: Math.max(...at.map((p) => p[0])), bottom: Math.max(...at.map((p) => p[1])) }
}

/**
 * clearOf for a step as the flat camera frames it: `step` is what this screen frames (stepForScreen), the rest as in
 * stepTarget and clearOf. → { step: with the box it frames then, aside }. A step that fills the screen, and one that
 * nothing covers, is as it was.
 */
export function clearStep(step, screen, { others = [], covers = [], inset = 0, over = 0, foot = 0, calm = false } = {}) {
  const cam = step?.camera || {}
  if (!covers.length || !others.length || cam.whole || cam.cover || !validBox(step?.box)) return { step, aside: [] }
  const boxed = (taken) => (taken.length ? unionOf([step.box, ...taken.map(({ box }) => box)]) : step.box)
  const found = clearOf({
    others, covers, grows: !isPhoneScreen(screen),
    fit(taken) {
      const target = stepTarget({ ...step, box: boxed(taken) }, { inset, over, foot, calm }), at = cameraFor(target.bbox, screen, target)
      return { far: 1 / at.scale, at: ({ box }) => rectUnder(at, screen, box) }
    },
  })
  return { step: found.taken.length ? { ...step, box: boxed(found.taken) } : step, aside: found.aside }
}
/**
 * clearOf for a step played over the slate's drawing (BasePresent.jsx, presentationFraming.mjs fitFrame): the frame, with
 * what would lie under a cover taken in. What can't come in stays as faint as it is there. boxes: id -> box in the drawing;
 * said: the ids of the notes with words; room: the presenter's, as fitFrame takes it.
 */
export function clearFrame(frame, room, { boxes, said, about, covers, how }) {
  const own = new Set((about || []).map(String))
  if (!frame || frame.rotation || !own.size || !covers?.length) return frame
  const others = [...boxes].filter(([id, box]) => said.has(id) && !own.has(id) && validBox(box)).map(([id, box]) => ({ id, box }))
  const found = clearOf({
    others, covers, grows: !isPhoneScreen({ w: room.width, h: room.height }),
    fit(taken) {
      const held = taken.length ? unionFrame(frame, ...taken.map(({ box }) => box)) : frame, { scale, x, y } = fitFrame(held, room, how)
      return { far: 1 / scale, frame: held, at: ({ box }) => { const left = x + (box.x - held.centerX) * scale, top = y + (box.y - held.centerY) * scale; return { left, top, right: left + box.width * scale, bottom: top + box.height * scale } } }
    },
  })
  return found.fit.frame
}
const unionOf = (list) => { const x = Math.min(...list.map((b) => b.x)), y = Math.min(...list.map((b) => b.y)); return { x, y, width: Math.max(...list.map((b) => b.x + b.width)) - x, height: Math.max(...list.map((b) => b.y + b.height)) - y } }

/**
 * The notes with words that show beside the ones a step is about (clearOf `others`). about: ids that are never moved out of
 * the way; levels: what each note shows at; nodes: id -> options; boxes: id -> box.
 */
export function besideStep({ about, levels, nodes, boxes, skip = [] }) {
  const own = new Set(about.map(String)), left = new Set(skip.map(String)), held = [...own].map((id) => boxes.get(id)).filter(validBox)
  return [...levels].flatMap(([id, level]) => {
    const box = boxes.get(id), options = nodes.get(id)
    if (!(level > 0) || own.has(id) || left.has(id) || !options || !validBox(box) || !withWords(options)) return []
    const stays = held.some((b) => { const [x, y] = [b.x + b.width / 2, b.y + b.height / 2]; return b.width * b.height < box.width * box.height && x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height })
    return [{ id, box: stays ? wordsIn(options, box) : box, lit: level === 1, ...(stays && { stays }) }]
  })
}

/** A screen narrower than this, and taller than it is wide, is a phone: it frames a step's phone box. */
export const PHONE_SCREEN = Object.freeze({ maxWidth: 600, maxAspect: 0.8 })

/**
 * The notes no frame of a step is made for: those it hides, and those it names and leaves in the dark (a closer look at one
 * number of a note lights that number, not the note). Held by a phone's frame, such a note put what is lit off the screen.
 */
function asideOn(step) {
  const lit = Array.isArray(step?.lit) ? new Set(step.lit.map(String)) : null
  return new Set([...(Array.isArray(step?.hide) ? step.hide : []), ...(lit ? [step?.nodeIds ?? []].flat().filter((id) => !lit.has(String(id))) : [])].map(String))
}
/** `frame` grown to hold every note `step` names (step.nodeIds, less asideOn) whose box `boxes` gives. */
function holdNotes(frame, step, boxes) {
  if (!boxes || typeof boxes.get !== 'function') return frame
  const hidden = asideOn(step)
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
 * What a phone reads in `frame` on `step`: the notes with words the frame holds whole (less asideOn), its title (the
 * biggest words with at least four letters: a number or a code is not a title; ties go to the wider, then the higher
 * note) and the smallest type among them. → { title: { id, box, font } | null, smallest } or null without words.
 * boxes: each note's box by id, as slateNoteBoxes measures them (noteWords holds their words).
 */
export function phoneReading(step, frame, boxes) {
  const words = noteWords(boxes)
  if (!words || !validBox(frame)) return null
  const hidden = asideOn(step)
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
  const hidden = asideOn(step)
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
  // (a frame no deck wrote is fitted by its height too: of two notes one over the other, one would lie under the controls or the logo)
  let scale = Math.max(middle ? Math.min(room.w / frame.width, room.h / frame.height) : room.w / frame.width, PHONE_READ.bodyMin / reading.smallest)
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

// The words' margins at the sides, their distance from the drawing under them, the room over and under both, and how much
// wider than the words the frame may be: past that nobody could read them. (Parts of the frame's width; kit.mjs PHONE.) letters: the
// smallest the drawing's own words may be on the screen, in CSS px.
const OVER = Object.freeze({ side: 0.07, gap: 0.09, rim: 0.05, most: 2.4, letters: 9 })
/**
 * A step a deck laid out for a phone in 3D has its words alone in its phone frame: the camera finds the drawing under them.
 * Played flat (turned to 2D by hand, or where 3D does not run) that frame is a title on an empty screen. Then its words go
 * over the drawing, and the frame holds both, nothing cut off. A drawing too wide for that, whose letters or whose step's words
 * nobody could read then, is framed from its left end as near as they need, and `phone.across` is how far the camera goes along
 * it to its right end (livePresenter glide). A step whose phone frame has all of its drawing already, or that was laid out
 * flat, is as it was written.
 * boxes: each note's box on the slate, by id. width: the screen's. still: nothing moves here (reduced motion, a video): the whole drawing.
 */
export function flatOnPhone(step, boxes, { width: screen = 390, still = false } = {}) {
  const { box, place } = step?.phone || {}
  if (!place || !validBox(box) || typeof boxes?.get !== 'function') return step
  const away = new Set([...(step.hide || []), ...(step.own || []), ...Object.keys(place)].map(String))
  const drawn = [step.nodeIds ?? []].flat().map(String).filter((id) => !away.has(id)).map((id) => boxes.get(id)).filter(validBox)
  const spoken = Object.entries(place).flatMap(([id, at]) => { const b = boxes.get(id); return validBox(b) ? [{ ...b, x: at.x, y: at.y }] : [] })
  // (a thirtieth of a note over the edge is no cut anyone sees)
  const within = (at, size, from, length) => Math.max(from - at, at + size - from - length) <= size * 0.03, whole = (b) => within(b.x, b.width, box.x, box.width) && within(b.y, b.height, box.y, box.height)
  if (!step.lift || !drawn.length || !spoken.length || drawn.every(whole)) return step
  const see = unionOf(drawn), words = unionOf(spoken), least = words.width / (1 - 2 * OVER.side)
  const lit = Array.isArray(step.lit) ? new Set(step.lit.map(String)) : null, holds = (b) => validBox(b) && b.x + b.width / 2 >= see.x && b.x + b.width / 2 <= see.x + see.width && b.y + b.height / 2 >= see.y && b.y + b.height / 2 <= see.y + see.height
  const smallest = Math.min(...[...(noteWords(boxes) || [])].filter(([id]) => !away.has(id) && (!lit || lit.has(id)) && holds(boxes.get(id))).map(([, { font }]) => font))
  // (more than half of its parts are on the screen before it moves)
  const middles = drawn.map((b) => b.x + b.width / 2 - see.x).sort((a, b) => a - b), most = middles[Math.floor(middles.length / 2)] / (1 - OVER.rim) + 1
  const all = see.width / (1 - 2 * OVER.rim), width = Math.max(least, still ? all : Math.min(all, least * OVER.most, Math.max(most, (smallest * screen) / OVER.letters))), rim = width * OVER.rim, gap = width * OVER.gap
  const more = see.width + rim * 2 - width, across = more > width * 0.02 ? more : 0, x = across ? see.x - rim : see.x + see.width / 2 - width / 2, y = see.y - gap - words.height - rim
  const [right, down] = [x + width * OVER.side - words.x, y + rim - words.y]
  return {
    ...step, phone: {
      ...step.phone, fill: 1, box: { x, y, width, height: rim * 2 + words.height + gap + see.height }, ...(across && { across }),
      place: Object.fromEntries(Object.entries(place).map(([id, at]) => [id, { x: at.x + right, y: at.y + down }])),
    },
  }
}

/** What lies round all of these notes, or null. boxes: id -> box. */
export const aroundNotes = (ids, boxes) => { const all = ids.map((id) => boxes.get(String(id))).filter((b) => b?.width > 0 && b.height > 0); return all.length ? unionOf(all) : null }

/**
 * A step made for 3D may have a frame that only says where its words go, beside the slate: the 3D camera follows its notes. Played flat
 * in a presentation with a timetable, its words keep the place they have on the screen (heldStill), and its notes stand in the largest
 * part of the screen they leave free: a fifth of it each way at the least, or the words get smaller. cam: the camera of the step's own frame; levels: what each note shows at.
 * → the camera then, `from`: the one its words are held by. null: its own frame shows its notes.
 */
export function besideWords(step, { boxes, levels, frame, cam, screen: { w, h } }) {
  const own = (step.own ?? []).map(String), off = new Set([...own, ...(step.hide ?? []).map(String)])
  const box = aroundNotes((step.nodeIds ?? []).filter((id) => !off.has(String(id))), boxes), said = aroundNotes(own.filter((id) => levels.get(id) > 0), boxes)
  if (!box) return null
  const wide = Math.min(box.x + box.width, frame.x + frame.width) - Math.max(box.x, frame.x), high = Math.min(box.y + box.height, frame.y + frame.height) - Math.max(box.y, frame.y)
  // (a phone's frame that cuts them has its words over them: there they have to be whole)
  if (wide > 0 && high > 0 && wide * high > box.width * box.height * (said && h > w ? 0.97 : 0.2)) return null
  // (over the foot of the screen: what the page says while it stands lies there. The gap under the words: a box to ask in is higher than they are.)
  let from = { ...cam, roll: 0 }, at = said && rectUnder(from, { w, h }, said)
  const foot = h * 0.72, free = () => (at ? [[0, at.bottom + h * 0.03, w, foot], [0, 0, w, at.top], [at.right, 0, w, foot], [0, 0, at.left, foot]] : [[0, 0, w, h]]).filter(([left, top, right, bottom]) => right - left >= w / 5 && bottom - top >= h / 5)
  if (!free().length) {
    const scale = Math.min(cam.scale, (w * 0.9) / said.width, (h * 0.4) / said.height)
    from = { ...from, scale, cx: said.x + said.width / 2, cy: said.y + (h * 0.46 + (cam.dy || 0)) / scale }
    at = rectUnder(from, { w, h }, said)
  }
  return free().map(([left, top, right, bottom]) => {
    const scale = Math.min(cam.scale, ((right - left) * 0.9) / box.width, ((bottom - top) * 0.9) / box.height)
    return { ...from, from, scale, cx: box.x + box.width / 2 + (w - left - right) / 2 / scale, cy: box.y + box.height / 2 + ((h - top - bottom) / 2 + (cam.dy || 0)) / scale }
  }).reduce((a, b) => (b.scale > a.scale ? b : a))
}
/** The style that holds a note of the slate where camera `from` has it on the screen, while `cam` shows the slate; without `from`, where it is. */
export const heldStill = (from, cam) => { const k = from && from.scale / cam.scale; return from ? { scale: k, translate: `${cam.cx - from.cx * k}px ${cam.cy - from.cy * k + ((from.dy || 0) - (cam.dy || 0)) / cam.scale}px` } : { scale: '', translate: '' } }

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
 * whole (a label there is not lit with its row), with those the step names itself (video/compose.mjs). The step's own picture is lit also where the screen cuts its edge off,
 * while at least half of it shows: it has no words to end halfway, and dimmed it was hardly seen. Wide screens and
 * exports keep the step's lit.
 * boxes: each note's box on the slate, by id. inset, over: as in stepTarget. spoken: ids that are never cut (a note's box may be
 * wider than its words, and a sentence that is read is no neighbor).
 */
export function litOnScreen(step, screen = {}, boxes = null, { inset = 0, over = 0, foot = 0, spoken = null } = {}) {
  if (!isPhone(screen) || !step || !boxes || typeof boxes.get !== 'function') return step
  const every = step.lit === 'all' || step.lit == null
  if (!every && !Array.isArray(step.lit)) return step
  const lit = every ? [...boxes.keys()] : step.lit
  const target = stepTarget(stepForScreen(step, screen, { boxes }), { inset, over, foot })
  const cam = cameraFor(target.bbox, screen, target)
  const turn = ((cam.roll || 0) * Math.PI) / 180
  const across = (step.phone?.across || 0) * cam.scale // what the camera comes to on its way along a wide drawing is on the screen too (flatOnPhone)
  const onScreen = (x, y) => {
    const dx = (x - cam.cx) * cam.scale
    const dy = (y - cam.cy) * cam.scale
    const sx = dx * Math.cos(turn) - dy * Math.sin(turn) + screen.w / 2
    const sy = dx * Math.sin(turn) + dy * Math.cos(turn) + screen.h / 2 + (cam.dy || 0)
    return sx >= -1 && sx <= screen.w + 1 + across && sy >= target.top - 1 && sy <= screen.h - target.bottom + 1
  }
  const read = new Set((spoken ?? []).map(String))
  const whole = (id) => {
    if (read.has(String(id))) return true
    const b = boxes.get(String(id))
    if (!validBox(b)) return true
    return onScreen(b.x, b.y) && onScreen(b.x + b.width, b.y) && onScreen(b.x, b.y + b.height) && onScreen(b.x + b.width, b.y + b.height)
  }
  const own = new Set((Array.isArray(step.own) ? step.own : []).map(String)), pictures = pictureNotes(boxes)
  const shows = (id) => whole(id) || (own.has(String(id)) && pictures.has(String(id)) && shareOn(boxes.get(String(id)), onScreen) >= PICTURE_SHOWS)
  // an overview (lit: 'all') with a written phone frame (a cover's title group) lights what that frame holds: the rest
  // of the slate the screen shows around it is dimmed, so the title stands out instead of a speck of the whole board
  const framed = every && step.phone && validBox(step.phone.box) ? { ...step.phone.box, width: step.phone.box.width + (step.phone.across || 0) } : null
  const slack = framed ? 0.01 * Math.max(framed.width, framed.height) : 0
  const kept = lit.filter(shows).filter((id) => !framed || read.has(String(id)) || !validBox(boxes.get(String(id))) || inside(framed, boxes.get(String(id)), slack))
  // every note the phone cuts, so a cut label in a lit row is not lit with it (presentationDim litWithGround `off`)
  const cut = [...new Set([...(step.cut ?? []), ...[...boxes.keys()].map(String).filter((id) => !shows(id))])]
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
export function settledView(step, { aspect = 16 / 9, height = DECK_STAGE_HEIGHT, inset = 0, over = 0, calm = false } = {}) {
  const view = deckStage(aspect, height)
  const target = stepTarget(step, { inset, over, calm })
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
 * `content`. Null when there is nothing to show. step: { box, camera?: { fill, cover, roll }, deep? }. over: the pixels a strip
 * with the step's words takes from the page's top (export-words.mjs): the picture stands below it, all that the screen shows
 * from top to bottom, and a little more at both sides, so it is as wide as the page.
 */
export function slidePage(step, content = null, { over = 0 } = {}) {
  const box = validBox(step?.box) ? step.box : validBox(content) ? content : null
  if (!box) return null
  const view = settledView({ ...step, box }, { aspect: DECK_ASPECT })
  if (!(over > 0)) return deckPage(view)
  const left = 1 - over / view.stage.h, width = view.width / left, wider = { ...view, x: view.x - (width - view.width) / 2, width }
  const page = deckPage({ ...wider, bounds: rotatedBounds(wider, view.roll) }), [pw, ph] = page.size
  return { ...page, place: { x: 0, y: ph * (1 - left), width: pw, height: ph * left } }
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
