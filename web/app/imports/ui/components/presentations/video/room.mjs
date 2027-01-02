// How a presentation is laid out for one of a video's shapes: its steps as they are played there, and what of the page is kept clear.
// The video (make.mjs) and the scene editor's preview of a shape (ShapedStage.jsx) both ask here, so they show the same. The 3D of it
// is framed in ../sceneFrame.mjs, for both too. Pure, but for a canvas's pen that measures words.
import { liftedStep } from '../../../../api/common/presentation-lift.mjs'
import { settledView, stepForScreen } from '../presentationCamera.mjs'
import { heldUpright } from '../timed/film.mjs'
import { linesOf, saidBy } from '../timed/lines.mjs'
import { airOfSaid, heightOfSaid, roomForSaid } from './closing.mjs'
import { SMALL, around, composed, cutBy, notesOf } from './compose.mjs'
import { layoutOf } from './plan.mjs'

/** No bar lies over a video, so a step has all of it, but for some air at its edges. */
const AIR = 0.92
/** What the camera keeps clear at the foot of any step: stepTarget's own. */
const BARS = 70
/** What a tall step with a layout of its own leaves at its top and at its foot. */
const HEAD = 64, OWN_FOOT = 131

/** The picture's own edges, and as much inside them as the camera moves while it stands: no words of the slate lie half across them. */
const sidesOf = ({ w, h }) => { const air = w * 0.05; return { all: [{ left: 0, top: 0, right: air, bottom: h }, { left: w - air, top: 0, right: w, bottom: h }], steps: [] } }

/** A flat step narrower than this in a tall picture, its words over it, goes on down, as far as here: only words keep clear of what apps cover. */
const NARROW = 0.85, LOW = 28, SIDES = 0.9
/** A wide video is watched on a computer or a television too: words this high, in its own pixels, are read there. (A phone in the hand asks for more: SMALL.) */
const SMALL_WIDE = 14
/** In 3D in a tall video a step's own words grow until the smallest line of them is this high, or until their frame has the picture's width. */
const LINE = 28

/**
 * deck: as Present plays it; notes: the slate's; told: what is said of each step, or null; solid: whether 3D is shown here
 * timetable: the presentation's own, or null (one that has it is in step with it: its steps stay); pen: a 2D canvas context
 * say: { large, top }: how what is said is written, and whether it stands at the top: in one place all through. In a tall picture that is the
 *   usual one: over what apps cover at the foot they would stand in the middle of it, on what the step shows; loop: the first step comes once more, as the last
 * → { steps, from, lifts, lines, reads, deck, narrow, framed, page, by, footOf, large, inset, room, words, covers, small }
 *   steps: as they are played, `from`: which of the deck's each is of; lifts: each one's scene, or null; lines: timed/lines.mjs linesOf
 *   reads: what can be read of each step in this shape, as planOf asks for it: { said, look }
 *   deck: what the presenter plays; inset, words, covers: its setInset, setWords and setCovers (null: none); room: how much of the foot what is said takes
 *   framed: the presenter's `shape`, or null, where it frames a step as it does on a screen of that size
 *   footOf(text): how far over the picture's foot that ends; small: which of the deck's steps have words too small to read
 */
export function laidFor(given, shape) {
  if (shape === 'wide' || given.timetable) return layOut(given, shape)
  // (whatever goes wrong as the steps are looked at together, each of them by itself is a film too)
  try { return layOut(given, shape) } catch (error) { console.error(`Video, ${shape}: the plain layout, because of an error:`, error); return layOut(given, shape, true) }
}
function layOut({ deck: asWide, notes, told: spoken = null, timetable = null, solid = true, pen, say = {}, loop = false }, shape, plain = false) {
  const { large = false, top = shape === 'tall' } = say, { page, by, clear } = layoutOf(shape), narrow = shape !== 'wide', full = shape === 'phone', { foot } = clear,
    written = timetable && (full || shape === 'tall') ? heldUpright(asWide, timetable) : asWide, scened = (step) => (solid ? liftedStep(step) : null)
  const made = narrow && !timetable ? composed(written.steps.map((step) => ({ ...step, lift: scened(step) })), notes, { page, by, room: { y: clear.top, w: page.w, h: page.h - clear.top - foot }, told: (k) => Boolean(String(spoken?.[k] ?? '').trim()), loop, plain }) : { steps: written.steps, from: written.steps.map((_, k) => k), small: [] }
  const again = loop && !timetable && made.steps.length > 1 ? [{ ...made.steps[0], sid: 'again' }] : [], steps = [...made.steps, ...again], from = [...made.from, ...again.map(() => made.from[0])]
  const told = spoken ? from.map((k, i) => (from[i - 1] === k ? '' : spoken[k])) : null, lines = linesOf(steps, told, notes)
  const hasLine = (k) => Boolean(timetable?.captions) || lines[k].written, textOf = (k) => (!timetable?.captions && lines[k].written ? lines[k].said : ''), highOf = (text) => heightOfSaid(pen, text, page, large), air = airOfSaid(page, large)
  // (a flat step that says where its words stand on a tall screen has that air in its own layout: it is as wide as ever, and its foot lies lower)
  const laid = (step) => shape === 'tall' && !step.lift && Object.keys(step.phone?.place ?? {}).length > 0
  const own = (step) => ({ ...step, camera: { ...step.camera, whole: true }, phone: { ...step.phone, box: { ...step.phone.box, height: (step.phone.box.height * (page.h - HEAD)) / (page.h - HEAD - OWN_FOOT) } } })
  const all = notesOf(notes), headOf = (k) => { const high = Math.max(highOf(textOf(k)), ...(timetable?.captions ?? []).map(({ text }) => highOf(text))); return high ? clear.top + high + air : clear.top }
  const upright = (step, k) => shape === 'tall' && top && !timetable && !step.lift && !laid(step) && step.phone?.box ? overStep(step, headOf(k), foot) : null
  const over = steps.map(upright), room = top ? 0 : roomForSaid(pen, timetable?.captions?.map(({ text }) => text) ?? steps.map((_, k) => textOf(k)).filter(Boolean), page, foot, large)
  /** Such a step as wide as goes, its words over it: it has the picture from under them to its lower edge, and begins at the top of that. */
  function overStep(step, head, taken) {
    const { box } = step.phone, high = page.h - head - taken, below = page.h - head, begins = head + (below * (1 - SIDES)) / 2
    if (Math.min((page.w * SIDES) / box.width, (high * SIDES) / box.height) * box.width >= NARROW * page.w) return null
    const scale = Math.min((page.w * SIDES) / box.width, (page.h - LOW - begins) / box.height), hidden = new Set((step.hide ?? []).map(String)), wide = page.w / scale
    const away = cutBy({ x: box.x + box.width / 2 - wide / 2, y: box.y - begins / scale, width: wide, height: page.h / scale }, box, new Set((step.lit ?? step.nodeIds ?? []).map(String)), hidden, all)
    return { ...step, hide: [...(step.hide ?? []), ...away], aside: [...(step.aside ?? []), ...away], camera: { ...step.camera, whole: true }, phone: { ...step.phone, fill: SIDES, box: { ...box, height: (below * SIDES) / scale } } }
  }
  // (their frame is fitted by its height, for the drawing has its room under them: that alone leaves a source under a title too small to read)
  const larger = (step, k) => {
    const { box, place } = step.phone ?? {}, own = (step.own ?? []).map((id) => all.find((note) => note.id === String(id))).filter((note) => note?.text && place?.[note.id])
    if (!box || !own.length) return step
    const scale = page.h / settledView(stepForScreen(step, page), { aspect: page.w / page.h, height: page.h, inset, over: heads[k], calm: true }).height
    const grows = Math.min(LINE / (Math.min(...own.map(({ font }) => font)) * scale * by), page.w / (box.width * scale))
    return grows > 1.01 ? { ...step, phone: { ...step.phone, box: { x: box.x + (box.width * (1 - 1 / grows)) / 2, y: box.y, width: box.width / grows, height: box.height / grows } } } : step
  }
  const filmed = (step, k) => (over[k] ? over[k] : laid(step) ? own(step) : shape === 'tall' && scened(step) ? larger(step, k) : hasLine(k) || (narrow && !full) || step.camera?.cover ? step : { ...step, setOn: step.camera, camera: { ...step.camera, whole: true, fill: (step.camera?.fill ?? 0.94) * AIR } })
  const heads = steps.map((step, k) => (laid(step) && !(top && hasLine(k)) ? HEAD : top ? headOf(k) : narrow && !full ? clear.top : 0))
  // (the camera keeps 70 clear by itself, for a bar that is not here)
  const inset = Math.max(0, Math.round(Math.max(room, narrow && !full ? foot : 0) - BARS))
  const least = narrow ? SMALL : SMALL_WIDE
  const played = steps.map(filmed), sizes = new Map(all.map((note) => [note.id, note])), seen = played.map((step, k) => (lines[k].written || timetable ? [] : saidBy(steps[k], notes).map((one) => ({ ...one, small: smallOn(step, one.id, k) }))))
  /** Whether a note's words are too small to read at a step. (In 3D as large as they can be there; a step's own words are its title, and laid out to be read.) */
  function smallOn(step, id, k) {
    const { font } = sizes.get(id) ?? {}
    if (!font) return false
    if (!scened(step)) return (font * page.h * by) / settledView(stepForScreen(step, page), { aspect: page.w / page.h, height: page.h, over: heads[k], calm: true }).height < least
    const things = [step.nodeIds ?? []].flat().map((one) => sizes.get(String(one))?.box).filter(Boolean), own = (step.own ?? []).map(String).includes(id)
    if (own || !things.length) return false
    const whole = around(things)
    return font * by * Math.min(page.w / whole.width, page.h / whole.height) * Math.max(1, scened(step).near ?? 1) < least
  }
  const known = new Set(seen.flatMap((some) => some.filter(({ small }) => !small).map(({ id }) => id))), long = (some) => some.reduce((sum, { text }) => sum + text.length, 0)
  const reads = lines.map(({ said, written }, k) => {
    const not = seen[k].filter(({ small }) => small)
    if (written || !not.length) return { said, look: '' }
    // (a title that can just be read over a board that can't is no reason to stay)
    const whole = narrow && 3 * long(not) > 2 * long(seen[k])
    return { said: whole ? '' : seen[k].filter(({ small }) => !small).slice(0, 8).map(({ text }) => text).join('; '), look: 2 * long(not.filter(({ id }) => !known.has(id))) > long(not) ? 'only' : 'seen' }
  })
  return {
    steps, from, lifts: steps.map(scened), lines, reads, narrow, page, by, room, large, small: made.small, deck: { ...written, steps: played },
    footOf: (text) => (top ? page.h - clear.top - highOf(text) : foot),
    inset,
    // (in 3D a number beside the subject can lie across the edge of a narrow picture: half a word is worse than none, so it steps aside)
    covers: narrow && !full ? sidesOf(page) : null, words: (narrow && !full) || top ? heads : null,
    // (on the whole screen of a phone its steps in 3D are framed as Present frames them there)
    framed: full ? null : { narrow },
  }
}
