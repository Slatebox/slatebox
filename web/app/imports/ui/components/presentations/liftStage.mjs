// The 3D layer of the live presenter (livePresenter.mjs): one engine view (slateboxjs/solid/view) over the flat canvas,
// shown only while a step is in 3D. Fetched when a talk first has a step in 3D, never before. The flat canvas is the
// truth: every move here starts or ends on a frame it draws, and any trouble goes back to it.
//
//   mountLift(stage) → { warm(index), ready(index), why(index), up(), go(index, cut), clear(), resize(), refresh(ids), destroy() }
//     go     to a step in one camera move: up from the flat frame on screen, across, or down to the step's flat frame.
//            `cut` puts the flat canvas on the step; it is called once the canvas is covered. A newer go() takes over
//            from where this one is. → whether it got there (false: a newer one did)
//            { jump: true }: there at once, whatever way the step asks for (the editor, before it plays a move)
//            `alone`: nobody pressed, the step rises by itself
//     clear  the flat canvas at once
//     why    what keeps a step flat for as long as this layer is there: 'slow' (the engine's trial frames took too long, or it
//            stuttered: it does not try again), 'stuck' (one of its pictures may be the reason), or '' (nothing known)
//     hold, hand   for the editor of scenes: the step on screen, turned and lit by hand (SceneEditor.jsx); what ends it is
//            the step's own lift changed, which go() takes to its place
//
// stage.sound (off when absent) is told of each move as it sets out, and may choose how long it takes, never when, and only
// where nobody chose it (`chosen`):
//     timeFor(kind, usual, { alone, chosen, feel, from, to }) → ms      onMove({ kind, ms, feel, at, from, to, hops }), or
//     { kind: 'cut' }: that move is over, or { kind: 'still', up }: the picture changes without one
//
// The words of a step (a worn style's caption notes) are drawn over the 3D view as a second copy of the same SVG, at the
// step's flat frame, so they stay on the same pixels while the slate moves behind them.
import { plainBackground, plainColor } from '../../../api/common/svg-values.mjs'
import { contrast } from '../../common/canvasTheme.mjs'
import { CULLED } from '../../common/viewCull.mjs'
import { besideStep, clearOf, isTall } from './presentationCamera.mjs'
import { holedNotes, withWords, wordsIn as textIn } from './presentationDim.mjs'
import { LEAN_MOST, angleOf, areRows, asksScenes, captionIds, castOf, drawnSlate, drawnToScale, edgeIn, exactHeights, glideOf, groundIn, highIn, inkIn, inkOver, lookFor, moveOf, placed, readsAt, rectIn, roomBeside, slateParts, spaceOf, withoutPlates } from './liftMoves.mjs'
import { BY_HAND, SHOWN, SWINGS, bareIn, bodyIn, busyBehind, clearOfWords, closerFrame, costOf, fitted, isPlace, isRound, lostAt, missedAt, setEdge, placeOf, seatOf, setFrame, setOn, shareIn, stageIn, standsIn, takenIn, thingsOf, topIn, wholeAt } from './sceneFrame.mjs'

/**
 * How long the 3D picture takes to cover the flat one it is drawn over, and to leave it. The two are the same picture, and
 * nothing moves until the flat one is out of sight: two pictures of a slate that differ are never on screen together.
 */
const COVER_MS = 80
const LEAVE_MS = 160
/** Calm motion: out to the plain ground and in again. */
const FADE_MS = 260
const GLIDE_MS = 300
/** A step that is on screen already and is only seen another way: the least, and for each degree it turns or leans. */
const EDIT_MS = 220
const EDIT_DEGREE_MS = 7
const FOOT = 190
/** What the camera keeps free at the foot by itself (stepTarget's own). */
const BARS = 70
/** In a tall picture, under its words, what a scene set by hand is about goes this much of its way from the middle to a side. */
const SIDE = 0.35
/** In a video the camera goes back for a whole floor only while what stands on it keeps this much of its size. */
const FLOOR_BACK = 0.85
/** But for words written on that floor it goes back as far as this, while every word can be read that could be before: so high, of the picture's width, on a phone in the hand. */
const WORDS_BACK = Object.freeze([1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.65, 0.6, 0.55, 0.5]), READS = 0.026
/** After the picture was made coarser: so many frames this slow, and the talk goes on flat. */
const STUTTER = { frames: 24, ms: 34 }

/** Whether a note's words stand on the slate itself, with no fill of their own behind them. */
const isClear = (options) => !options?.backgroundColor || /^(transparent|none)$/i.test(options.backgroundColor) || Number(options.opacity) === 0
const wait = (ms) => new Promise((done) => { setTimeout(done, ms) })
/** A flat picture raises nothing and runs no light. */
const GROUNDED = { up: undefined, low: undefined, hops: undefined, stand: undefined }
/** The notes of a style's that are a step's picture, its frame too. */
const PICTURE_ROLES = new Set(['image', 'polaroid'])
const LAYER = 'position:absolute;inset:0;pointer-events:none;'

export function mountLift(stage) {
  const { root, roll, canvas, slate, deck, notes, size, surface, dark, times, liftOf, saidOf, levelsOf, restOf, homeOf = () => null, shown, insetOf, overOf = () => 0, underOf = () => 0, coversOf = () => [], asideOf = () => [], shapeOf = () => null, reduced, mountView, engine, onFlat, sound } = stage
  const doc = root.ownerDocument
  const layer = (css) => {
    const el = doc.createElement('div')
    el.style.cssText = LAYER + css
    el.setAttribute('aria-hidden', 'true')
    return el
  }
  const wrap = layer('z-index:1;opacity:0;visibility:hidden')
  wrap.setAttribute('data-lift', '')
  const ground = layer('z-index:1;opacity:0;visibility:hidden')
  ground.style.background = plainBackground(surface, 'transparent')
  const speech = layer('z-index:1;overflow:hidden')
  roll.after(wrap, ground, speech)
  const foot = layer('inset:auto 0 0 0;opacity:0')
  foot.style.height = `${FOOT}px`
  foot.style.background = `linear-gradient(to top, ${plainColor(surface, 'transparent')}, transparent)`
  speech.append(foot)

  const parts = slateParts(slate)
  let still = false // whether the move under way is a calm one: the view reads it at each shot
  let dead = false
  let up = false
  let turn = 0
  let covered = Promise.resolve()
  let busy = 0 // moves under way
  const idle = []
  let standing = null // the shot the camera is at, or on its way to
  const trouble = (code) => {
    if (code === 'slow') { coarse = true; return }
    if (code === 'too_many') return
    dead = true
    clear()
    onFlat(code)
  }
  // the notes whose heights are numbers, whether their step is in 3D now or not
  const heightsNow = () => exactHeights(deck.steps.map((step, index) => ({ ...step, lift: saidOf(index) })), notes.boxes, { scaled: drawnToScale(slate) })
  let heights = heightsNow()
  // the page's own rules for type and borders, which the 3D picture starts from
  const rules = (el, name) => (el ? doc.defaultView.getComputedStyle(el).getPropertyValue(name) : '')
  wrap.style.setProperty('-webkit-font-smoothing', rules(canvas.querySelector('svg'), '-webkit-font-smoothing'))
  const view = mountView(wrap, {
    slate: drawnSlate(slate, { covered: rules(canvas.querySelector('svg path'), 'paint-order').startsWith('stroke') }), engine, readOnly: true, phone: stage.phone, presenting: { get calm() { return still }, get exact() { return heights?.notes } },
    onSelect() {}, onEdit() {}, onOpenIn2D() {}, onProblem: trouble,
  })

  // ── what a step asks for ──
  const flatShot = ({ frame, roll: turned }) => ({ frame, turn: turned, tilt: 0, rise: 0, lens: 0, spread: 0 })
  /** The step's place in its run of steps in 3D: every other one is seen from the other side. */
  const placeInRun = (index) => { let k = 0; while (liftOf(index - k - 1)) k += 1; return k }
  const plans = new Map()
  const aparts = new Map()
  /**
   * How far a note goes when the slate's layers come all the way apart: [x, y, up] in slate units. The engine knows, and says it by where
   * its camera would stand for that note alone, straight above it and leaning, with the layers together and apart. (Kept once it knows
   * the note: asked too early, it answers with a frame of its own.)
   */
  function apartOf(id) {
    if (aparts.has(id)) return aparts.get(id)
    const box = notes.boxes.get(id)
    let known = false
    const [flat, leaning] = [0, 45].map((tilt) => {
      const [a, b] = [0, 1].map((spread) => view.frameFor({ turn: 0, tilt, lens: 0, rise: 1, spread }, { lit: [id] }, { top: 0, right: 0, bottom: 0, left: 0 }))
      if (!tilt) known = Math.abs(a.x + a.width / 2 - box.x - box.width / 2) <= box.width / 2 + 1 && Math.abs(a.y + a.height / 2 - box.y - box.height / 2) <= box.height / 2 + 1
      return [b.x + b.width / 2 - a.x - a.width / 2, b.y + b.height / 2 - a.y - a.height / 2, (b.z || 0) - (a.z || 0)]
    })
    const by = [flat[0], flat[1], flat[1] - leaning[1] + leaning[2]].map((v) => (Math.abs(v) < 0.5 || !Number.isFinite(v) ? 0 : v))
    if (known) aparts.set(id, by)
    return by
  }
  /** A page that plays by a clock (timed/lift.mjs): cast(index, cast) says what comes inside a step, muted(index) which of its words the page writes. */
  let own = null
  function planOf(index) {
    const lift = liftOf(index)
    const known = plans.get(index)
    if (known && known.lift === lift) return known
    const step = deck.steps[index]
    const rest = restOf(index)
    const levels = new Map(levelsOf(index))
    const words = captionIds(step, parts.nodes)
    const { frame } = rest
    // (in a video's tall or square picture also what only its wide one has room for: the camera steps back for it)
    const frames = [frame, ...(shapeOf()?.narrow && lift ? [restOf(index, setOn()).frame] : [])]
    const framed = (id) => {
      const b = notes.boxes.get(id)
      return Boolean(b) && frames.some((f) => b.x + b.width > f.x && b.x < f.x + f.width && b.y + b.height > f.y && b.y < f.y + f.height)
    }
    const all = !step.lit || step.lit === 'all'
    const { w, h } = size()
    // a tablet held upright too, where the step says where its words stand on one
    // (a scene set by hand, in a shape that was asked for, is seen as it was set: sceneFrame.mjs)
    const setBy = Boolean(shapeOf() && lift?.set), upright = setBy ? false : (w < 600 && h > w) || (Boolean(step.phone?.place) && isTall({ w, h }))
    // An upright phone cuts a wide step and dims what it cut. Leaning back, the camera gets the notes the step names whole
    // whenever they can still be read that small: then they are all in the light.
    const named = lift && upright && !all ? step.lit.map(String).filter((id) => notes.boxes.get(id) && levels.get(id) !== 0 && !words.includes(id)) : []
    // (and always in a scene somebody set: it is seen that way by everybody, from further back)
    const whole = named.length > 0 && (['turn', 'tilt'].some((key) => lift[key] !== undefined) || readsAt(named.map((id) => ({ ...notes.boxes.get(id), type: parts.nodes.get(id)?.text ? Number(parts.nodes.get(id).fontSize) || 16 : null })), w * 0.9))
    // where the step has a place for its words the camera finds the drawing by what it holds, so what it lights stays lit
    if (whole || step.phone?.place) named.forEach((id) => levels.set(id, 1))
    // (and what a scene set by hand names is in the light in every shape, also what a flat picture of that shape has no room for)
    if (setBy && !all) step.lit.map(String).forEach((id) => { if (notes.boxes.get(id) && levels.get(id) !== 0 && !words.includes(id)) levels.set(id, 1) })
    const exact = Boolean(heights?.on(index))
    const made = castOf({ lift, levels, parts, deck, boxes: notes.boxes, words, framed, all, exact }), cast = own ? own.cast(index, made) : made
    const plan = { lift, rest, cast, words, start: cast }
    if (lift) {
      // what the camera keeps in view: the step's own notes, never a style's stars and rings, which reach far past them
      // (an upright phone cuts and dims a wide step's notes: there, the ones the step names, whole)
      const real = (ids) => ids.map(String).filter((id) => notes.boxes.get(id) && !cast.hidden.includes(id) && !cast.flat.includes(id))
      const every = [...parts.nodes.keys()]
      // a step that lights more than it is about (the whole slate, or a part and what it stands in) is seen from what it is about
      const about = real((step.nodeIds || []).filter((id) => parts.nodes.has(String(id))))
      const inLight = new Set((cast.lit || every).map(String))
      const closer = about.length < real([...inLight]).length && about.every((id) => inLight.has(id)) ? about : []
      const found = [whole ? real(named) : [], setBy ? about : [], closer, real(cast.lit || every).filter(framed), all ? [] : real(step.lit), real(every).filter(framed), real(every)].find((ids) => ids.length) || []
      // the plate they stand on may run far past them, off the sides of a phone
      // (in a video's picture not where such a plate is all the step names: then it is what the step is about)
      const parted = upright ? withoutPlates(found, notes.boxes, holedNotes(notes.boxes)) : found, sole = Boolean(shapeOf()?.narrow) && about.length > 0 && !about.some((id) => parted.includes(id))
      const seen = sole ? found : parted
      // the pictures a style gave the step are what its credit speaks of: whole, and clear of that credit (not one a phone dims)
      const pictures = step.credits?.length ? real(step.own || []).filter((id) => inLight.has(id) && PICTURE_ROLES.has(parts.nodes.get(id)?.styleRole)) : []
      const held = pictures.length ? [...new Set([...seen, ...pictures])] : seen
      const lit = held.map((id) => notes.boxes.get(id))
      const box = step.box || frame
      const angle = angleOf(lift, { rows: areRows(seen.map((id) => notes.boxes.get(id))) || box.width > 2.2 * box.height, place: placeInRun(index), phone: upright })
      if (exact) angle.spread = 0 // a layer pulled up is a height nobody wrote
      if (lift.shadow === false) plan.shadow = false
      // (in a tall or a square picture always: that one is moved to where the engine's plain camera does not go)
      plan.scene = asksScenes(lift, angle) || Boolean(shapeOf()?.narrow)
      const by = { style: deck.style?.id, dark, singled: !all }
      plan.look = lookFor(lift, by)
      plan.ownLook = lookFor({ ...lift, look: undefined }, by)
      plan.space = spaceOf(lift.space)
      plan.ground = groundIn(plan.look, surface, dark)
      // What stands on the slate and can be seen, for how much of a picture is bare ground; own: the notes whose words its edge may not cut
      // (in a scene set by hand: those of all that are whole in the wide picture of it).
      // (in a shape that was asked for, with layers apart: each note where its layer is then)
      const apart = (id) => (shapeOf() && angle.spread ? apartOf(id).map((v) => v * angle.spread) : null)
      const boxOf = (id, box = notes.boxes.get(id)) => { const by = apart(id); return by ? { ...box, x: box.x + by[0], y: box.y + by[1] } : box }
      const fromTo = (id) => { const own = standsIn(parts.nodes.get(id), highIn(cast, id, notes.boxes.get(id)), cast.up?.[id]), up = apart(id)?.[2] ?? 0; return { low: own.low + up, high: own.high + up } }
      const texts = held.filter((id) => withWords(parts.nodes.get(id))), textAt = (shot, screen, id) => topIn(shot, screen, textIn(parts.nodes.get(id), boxOf(id)), fromTo(id).high)
      // (words of its own that the step's words lie on are as good as cut)
      const OUT = { left: -9, right: 9, top: 9, bottom: 18 }, NOWHERE = { left: 0, right: 0, top: 0, bottom: 0 }, liesOn = (a, b) => a.x >= b.x - 1 && a.y >= b.y - 1 && a.x + a.width <= b.x + b.width + 1 && a.y + a.height <= b.y + b.height + 1, meets = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
      const costIn = (screen, flat, own = [], seen = angle, limit = undefined, things = []) => {
        const bodies = every.filter((id) => notes.boxes.get(id) && !cast.hidden.includes(id) && !cast.flat.includes(id)).map((id) => ({ box: boxOf(id), ...fromTo(id) }))
        return (at) => { const shot = { ...seen, ...at }; return costOf(bareIn(shot, screen, bodies, flat), own.map((id) => textAt(shot, screen, id)).map((r) => (!limit && flat.some((w) => meets(r, w)) ? OUT : r)), screen, limit, things.flatMap((one) => SWINGS.map((by) => boxAt({ ...shot, turn: shot.turn + by }, screen, one)))) }
      }
      const boxAt = (shot, screen, { box, ...from }) => bodyIn(shot, screen, box, from), bodyOf = (id) => ({ id, box: boxOf(id), ...fromTo(id), round: isRound(parts.nodes.get(id)) })
      const around = (all) => ({ left: Math.min(...all.map((r) => r.left)), top: Math.min(...all.map((r) => r.top)), right: Math.max(...all.map((r) => r.right)), bottom: Math.max(...all.map((r) => r.bottom)) })
      const thingsNow = (floors) => thingsOf(held.map((id) => ({ id, ...notes.boxes.get(id) })), floors).map(({ id }) => bodyOf(id)), things = setBy || shapeOf()?.narrow ? thingsNow() : []
      // (and the floor or the plate they stand on, which is whole too where the camera need not go far back for it)
      const plates = !setBy && shapeOf()?.narrow ? thingsOf(found.map((id) => ({ id, ...notes.boxes.get(id) })), true).filter(({ id }) => !things.some((one) => one.id === id)).map(({ id }) => bodyOf(id)) : []
      // (words that stand over it in a tall picture take no room beside it there: what the step is about comes nearer to the middle)
      const over = isTall(size()) && words.some((id) => step.phone?.place?.[id])
      /** Where what a scene set by hand is about stands in this shape (sceneFrame.mjs seatOf), by how it is seen in the wide picture; for as far as a video's camera goes on round it. */
      const seatIn = (wide, screen, things) => {
        if (!things.length) return null
        const about = (shot) => around(things.flatMap((one) => SWINGS.map((by) => boxAt({ ...shot, turn: shot.turn + by }, screen, one))))
        const each = (shot) => SWINGS.map((by) => around(things.map((one) => boxAt({ ...shot, turn: shot.turn + by }, screen, one))))
        return seatOf({ screen, about, each, wide, side: over ? SIDE : 1, words: words.map((id) => readIn(id, rest, screen)).filter(Boolean), head: overOf(index), foot: isTall(screen) || !insetOf(index) ? 0 : insetOf(index) + BARS })
      }
      const setBeside = () => { const stage = setOn(), wide = restOf(index, stage); return { screen: size(), edge: roomBeside(wordsIn(words, wide, stage, true).filter((b) => b.right > 0 && b.left < stage.w && b.bottom > 0 && b.top < stage.h), stage, setEdge(), lit), fits: (to, room) => { const frame = view.frameFor({ ...to, rise: 1 }, held.length ? { ...cast, lit: held } : cast, room); return shapeOf()?.narrow && held.length ? fitted({ screen: size(), angle: to, frame, room, body: (shot) => around(held.map((id) => boxAt(shot, size(), bodyOf(id)))) }) : frame } } }
      const written = every.filter((id) => !words.includes(id) && !cast.hidden.includes(id) && notes.boxes.get(id) && withWords(parts.nodes.get(id)))
      const setIn = (to = lift, seen = angle, ease = null) => {
        const by = setBeside(), wide = { ...seen, ...setFrame({ ...by, lift: to, angle: seen, cost: () => 0 }) }, { h } = by.screen, { high } = stageIn(by.screen), [top, foot] = [(h - h / high) / 2, (h + h / high) / 2]
        // (asked now: how far the layers go apart is known only once the engine has the slate, and the first step in 3D is planned before that)
        // (a card with its words, or a board with what is on it, was all in view for whoever set this: then it is what the step is about, and no ground)
        const seenOf = (one) => shareIn(boxAt(wide, by.screen, one), { left: 0, top, right: by.screen.w, bottom: foot }), inView = (one) => seenOf(one) >= SHOWN, own = high > 1.001 ? thingsNow() : []
        const all = high > 1.001 && !own.length ? thingsNow(true) : [], size = ({ box }) => box.width * box.height, ground = all.length ? all.reduce((a, b) => (size(b) > size(a) ? b : a)) : null
        // (not a room, with its walls: that is a place to be in, and the picture may end inside it)
        const isRoom = ground && isPlace(ground, held.map(bodyOf)), things = ground && !isRoom && inView(ground) ? all.filter(inView) : own
        plan.side = over && things.length ? SIDE : 1 // (of a hand's way across, as much as the picture goes)
        const seat = high > 1.001 ? seatIn(wide, by.screen, things) : null, first = seat ? { ...seen, ...setFrame({ ...by, lift: to, angle: seen, seat, cost: () => 0, ease: () => 1 }) } : wide
        const whole = high > 1.001 ? written.filter((id) => { const r = textAt(wide, by.screen, id); return !lostAt(r, by.screen) && r.bottom > top && r.top < foot }) : []
        const kept = high > 1.001 ? things.filter((one) => wholeAt(boxAt(first, by.screen, one), by.screen)) : []
        const shot = setFrame({ ...by, lift: to, angle: seen, seat, cost: costIn(by.screen, wordsIn(words, rest, by.screen), whole, seen, BY_HAND, kept), ease })
        return { ...shot, whole, meant: (isRoom && inView(ground) ? all : things).map((one) => ({ ...one, seen: seenOf(one) })) }
      }
      // In a tall or a square picture (setShape), for the hold below: how a scene in the hand is framed, and where one Slatebox framed stands.
      plan.inHand = (at, turned, ease) => setIn(at, { ...angle, ...turned }, ease)
      plan.lens = angle.lens
      plan.side = over && things.length ? SIDE : 1
      plan.placed = ({ turn, tilt, frame }) => placeOf({ ...setBeside(), frame, angle: { ...angle, turn, tilt }, shotAt: (at) => plan.inHand(at, { turn, tilt }) })
      plan.shot = () => {
        if (!hands) angle.tilt = Math.min(angle.tilt, LEAN_MOST)
        // no words half under the caption, the bar or the badge, and nothing in full light cut by the foot of the screen (clearOf)
        const beside = own || step.camera?.whole || !held.length ? [] : besideStep({ about: held, levels, nodes: parts.nodes, boxes: notes.boxes, skip: [...words, ...cast.hidden, ...cast.flat] })
        const screen = size(), shape = shapeOf()
        // (the foot of a video's picture is no more a place for half a word than its sides, however dim that is)
        const others = shape?.narrow ? beside.map((one) => ({ ...one, lit: true })) : beside
        const typeAt = (shot, id) => { const words = textAt(shot, screen, id), { width } = textIn(parts.nodes.get(id), notes.boxes.get(id)); return { words, type: ((Number(parts.nodes.get(id).fontSize) || 16) * (words.right - words.left)) / Math.max(1, width) } }
        const covers = others.length ? [...coversOf(index), { left: 0, top: screen.h, right: screen.w, bottom: Infinity, edge: true }] : []
        let shot = null
        // (in a video it goes by the words themselves, as high as they stand: the box round them may be wider, and a part of a wheel is missed when it goes)
        const byWords = Boolean(shape?.narrow) && !setBy
        // (words written on what it is about, or that the step lights and its wide picture has: not a neighbor's in the dark)
        const wide = frames.at(-1), about = [...things, ...plates], carried = (id, by = plates) => by.some((one) => one.id !== id && liesOn(boxOf(id), one.box)), has = (id) => carried(id, about) || ((all || step.lit.map(String).includes(id)) && liesOn(notes.boxes.get(id), wide))
        // (any other neighbor comes in only where all of it is in the picture: a card the edge cuts is not there for its words)
        const allIn = (id, frame) => { const r = boxAt({ ...angle, frame }, screen, bodyOf(id)); return r.left >= 0 && r.top >= 0 && r.right <= screen.w && r.bottom <= screen.h }
        // (floors: 'usual', or kept whole with what is written on them: 'near', or from as far back as its words can be read)
        const answer = (floors, back = 1) => clearOf({
          others, covers, grows: !upright && !setBy && !shape?.narrow,
          fit(taken) {
            if (setBy) { const at = shot = setIn(); return { far: at.frame.height, frame: at.frame, at: ({ id, box }) => topIn({ ...angle, ...at }, screen, textIn(parts.nodes.get(id), boxOf(id, box)), fromTo(id).high) } }
            const ids = [...held, ...taken.map(({ id }) => id)]
            const fits = (room) => view.frameFor({ ...angle, rise: 1 }, held.length ? { ...cast, lit: ids } : cast, room), room = margins(index, words, rest, taken.length ? ids.map((id) => notes.boxes.get(id)) : lit), stood = fits(room), set = placed(stood, lift, angle), chosen = shape?.narrow && set === stood
            const over = wordsIn(words, rest, screen), rects = (at) => (cast.lit || held).filter((id) => notes.boxes.get(id)).map((id) => topIn(at, screen, boxOf(id), fromTo(id).high))
            // (each of them as it will stand, off the words; and what is whole from where the camera stood stays whole)
            const clear = (at) => clearOfWords({ screen, angle, words: over, rects, frame: at }), all = (at, more = []) => [...things, ...more].every((one) => wholeAt(boxAt({ ...angle, frame: clear(at) }, screen, one), screen))
            // (the engine's own fit may leave a thing a little out: then from a little further back, where that is enough)
            const backs = chosen ? WORDS_BACK.slice(0, floors === 'far' ? undefined : 5).map((near) => (near < 1 ? placed(set, { near }, angle) : set)) : []
            /** The picture that keeps `more` whole beside the things, and which of them all are whole as the camera first stands. null: not from a place near enough. */
            const keeping = (more) => {
              const as = backs.find((at) => all(at, more)) ?? (more.length ? null : set)
              if (!as || !chosen) return as && { at: as, kept: [] }
              const kept = [...things, ...plates].filter((one) => wholeAt(boxAt({ ...angle, frame: clear(as) }, screen, one), screen)).filter((one) => floors !== 'usual' || things.includes(one) || more.includes(one)), cost = costIn(screen, over, texts, angle, undefined, kept)
              return { at: clear(closerFrame({ screen, frame: as, angle, about: takenIn({ screen, room, stood, fits }), cost: (one) => cost({ ...one, frame: clear(one.frame) }) })), kept }
            }
            // (a floor is kept whole only where that costs the picture little: held against the picture without it, which comes closer)
            const alone = keeping([]), ground = plates.length ? keeping(plates) : null, { at: near, kept } = ground && (sole || floors !== 'usual' || ground.at.height * FLOOR_BACK <= alone.at.height) ? ground : alone, at = back < 1 ? clear(placed(near, { near: back }, angle)) : near
            // (words that lie on a thing that is whole are whole too, however near it is to the edge)
            const whole = chosen ? kept.filter((one) => wholeAt(boxAt({ ...angle, frame: at }, screen, one), screen)).map((one) => one.box) : []
            return { far: stood.height, frame: at, at: ({ id, box }) => (whole.some((b) => liesOn(boxOf(id, box), b)) ? NOWHERE : byWords && (has(id) || allIn(id, at)) ? textAt({ ...angle, frame: at }, screen, id) : rectIn({ ...angle, frame: at }, screen, boxOf(id, box), highIn(cast, id, box) + (apart(id)?.[2] ?? 0))) }
          },
        })
        let best = answer('usual')
        if (shape?.narrow && !setBy && best.aside.length) {
          const first = best, typed = (at, id) => typeAt({ ...angle, frame: at.fit.frame }, id).type, isSeen = (at, id) => !lostAt(at.fit.at(others.find((one) => one.id === id)), screen)
          /** Which of these words another picture saves: none where it loses one this has, or where one that could be read no longer can. (What was out of the picture, and is at its edge now, is nothing lost.) */
          const saves = (next, counts) => {
            const lost = new Set(next.aside), ids = [...texts, ...others.map(({ id }) => id)].filter((id) => !lost.has(id))
            return next.aside.some((id) => !best.aside.includes(id) && isSeen(best, id)) || !ids.every((id) => typed(next, id) >= READS * screen.w || typed(first, id) < READS * screen.w) ? [] : best.aside.filter((id) => counts(id) && !lost.has(id))
          }
          // (a floor with words of its own is no mere floor)
          let floors = 'usual'
          if (plates.length) for (const [which, counts] of [['near', () => true], ['far', (id) => carried(id)]]) { const next = answer(which); if (saves(next, counts).length) { best = next; floors = which } }
          // (and a word the edge just takes is worth a small step back: the smallest that saves as many)
          const backs = WORDS_BACK.filter((back) => back < 1 && back >= FLOOR_BACK), most = saves(answer(floors, backs.at(-1)), has)
          if (most.length) best = backs.map((back) => answer(floors, back)).find((next) => { const some = saves(next, has); return most.every((id) => some.includes(id)) })
        }
        const { fit: { frame }, aside } = best
        // (in a video's tall or square picture its words often have to stand on what the step shows)
        plan.busy = Boolean(shape?.narrow) && busyBehind(words.filter((id) => isClear(parts.nodes.get(id))).map((id) => readIn(id, rest, screen)).filter(Boolean),
          every.filter((id) => notes.boxes.get(id) && !cast.hidden.includes(id) && !cast.flat.includes(id) && !words.includes(id)).map((id) => boxAt({ ...angle, ...shot, frame }, screen, bodyOf(id))))
        const gone = new Set(aside), left = (ids) => ids?.filter((id) => !gone.has(id))
        // (words somebody misses in this shape: whole in the wide picture of a scene set by hand, or of what the step is about)
        plan.out = !shape?.narrow ? [] : (shot?.whole ?? texts).filter((id) => {
          const { words, type } = typeAt({ ...angle, ...shot, frame }, id)
          return missedAt(words, screen, type, gone.has(id))
        })
        // (and what it is about that is cut there, whatever is on it: in a scene set by hand, what less is seen of than in its wide picture)
        if (shape?.narrow) {
          const isCut = (one) => { const r = boxAt({ ...angle, ...shot, frame }, screen, one); return !gone.has(one.id) && !wholeAt(r, screen) && (!setBy || shareIn(r, { left: 0, top: 0, right: screen.w, bottom: screen.h }) < Math.min(0.99, one.seen)) }
          // (and words that stepped aside for its edge, or are past it)
          plan.out = [...new Set([...plan.out, ...others.map(({ id }) => id).filter((id) => { const { words, type } = typeAt({ ...angle, ...shot, frame }, id); return (gone.has(id) || words.right <= 0 || words.left >= screen.w || words.bottom <= 0 || words.top >= screen.h) && type >= READS * screen.w && has(id) }), ...(setBy ? shot.meant : sole ? plates : things).filter(isCut).map(({ id }) => id)])]
        }
        plan.cast = gone.size ? { ...cast, hidden: [...cast.hidden, ...gone], ...(cast.lit && { lit: left(cast.lit) }), ...(cast.low && { low: left(cast.low) }) } : cast
        /** Where what the step is about stands on the screen, the camera gone on by `sway` (the engine's: degrees round, degrees up, nearer): [{ id, box, left, top, right, bottom }]. null: as the camera is this moment, on its way to it. */
        plan.stands = (sway, of = held.filter((id) => !gone.has(id))) => {
          const [round, lean, nearer] = sway ?? [0, 0, 0], now = sway ? null : hands?.now(), seen = now ?? { ...angle, ...shot, turn: angle.turn + round, tilt: Math.max(0, angle.tilt + lean) }
          return of.map((id) => { const body = bodyOf(id); return { id, box: notes.boxes.get(id), ...(gone.has(id) && { gone: true }), ...boxAt(now ? seen : { ...seen, frame: placed(frame, { near: Math.exp(nearer) }, seen) }, screen, body) } })
        }
        return { ...angle, ...(shot && { lens: shot.lens }), rise: 1, look: plan.look, shadow: plan.shadow, frame, ...(hands && lift.light && { light: lift.light }), ...(hands && plan.space && { space: plan.space }) }
      }
    }
    plans.set(index, plan)
    return plan
  }
  /** Where the notes that are a step's words are on a screen, as the step rests there. */
  // (home: where the slate has them, not a tall screen)
  const wordsIn = (words, rest, { h }, home = false) => { const k = h / rest.frame.height; return words.map((id) => { const box = notes.boxes.get(id); return home && box ? { ...box, ...homeOf(id) } : box }).filter(Boolean).map((b) => ({ left: (b.x - rest.frame.x) * k, top: (b.y - rest.frame.y) * k, right: (b.x + b.width - rest.frame.x) * k, bottom: (b.y + b.height - rest.frame.y) * k })) }
  /** Where the letters of such a note are: its box is often much wider than they are. */
  function readIn(id, rest, screen) {
    const box = notes.boxes.get(id), text = box && textIn(parts.nodes.get(id), box)
    if (!text) return null
    const k = screen.h / rest.frame.height
    return { left: (text.x - rest.frame.x) * k, top: (text.y - rest.frame.y) * k, right: (text.x + text.width - rest.frame.x) * k, bottom: (text.y + text.height - rest.frame.y) * k }
  }
  /** Room for the page's controls and for the words, wherever the step has them. `lit`: the boxes of the notes the camera holds. */
  function margins(index, words, rest, lit) {
    const { w, h } = size()
    const side = Math.round(w * 0.05)
    const edge = { top: Math.max(64, overOf(index)), bottom: insetOf(index) + Math.max(70, underOf(index)), left: side, right: side }
    return roomBeside(wordsIn(words, rest, { w, h }).filter((b) => b.right > 0 && b.left < w && b.bottom > 0 && b.top < h), { w, h }, edge, lit, deck.steps[index].credits?.length > 0)
  }

  // ── scenes ──
  let hands = null // the engine's part for them, once a step asks for it; without it a step is only seen from the front, in its look's own light
  const free = async () => { hands ||= await view.scenes?.().catch(() => null) || null; return Boolean(hands) }
  let held = null
  const EASE = 0.2 // of the way still to go, with each move of the hand
  /** How it is seen now, its turn from -180 to 180 as a lift has it. The engine counts on from where it came. */
  const seenNow = () => { const now = hands.now(); return { ...now, turn: now.turn - 360 * Math.round(now.turn / 360) } }
  const drop = () => { held = null; idle.splice(0).forEach((free) => free()) }
  /** The hand goes down: how the step is seen now, or null while it is not in 3D (nothing to hold). `lift`: what it is by. */
  async function hold(lift = null) {
    if (!up || dead || !(await free()) || !up || dead || upOn < 0) return null
    if (busy) { turn += 1; sound?.onMove?.({ kind: 'cut' }); cover(); speak(upOn, 0); foots(true, 0) } // a move under way ends here, where the hand took it
    calmNow = false
    const now = seenNow(), set = lift?.set, plan = shapeOf()?.narrow ? planOf(upOn) : null
    const { near = 1, x = 0, y = 0 } = plan?.placed && !set ? plan.placed(now) : lift ?? {}
    held = { now, near, x, y }
    const { turn: turned, tilt, lens, light } = now
    if (!plan?.placed) return { turn: turned, tilt, lens, light }
    // (there every move is framed as the picture will be; from a camera Slatebox chose the hand comes to that within its first moves)
    const own = set ? plan.lens : angleOf({ ...lift, turn: turned, tilt }).lens, { high } = stageIn(size()), { drawn } = plan.inHand(held, { turn: turned, tilt, lens: own })
    Object.assign(held, { plan, own, drawn, off: set ? 0 : 1 })
    return { turn: turned, tilt, lens, light, near, x, y, first: !set, across: { x: 1 / (drawn * near * plan.side), y: high / (drawn * near) } }
  }
  /** Every move of the hand: { turn, tilt, near?, x?, y?, lens?, light?, space? }. A few numbers, read by the next frame. */
  function hand(part) {
    if (!held || dead) return
    // (one hold may move one thing after another, by keys)
    const to = held.to = { ...held.to, ...part, light: { ...held.to?.light, ...part.light } }
    const { now, near, x, y } = held
    const angle = { turn: to.turn ?? now.turn, tilt: to.tilt ?? now.tilt }
    const { frame } = now
    if (held.plan) {
      const shot = held.plan.inHand({ near: to.near ?? near, x: to.x ?? x, y: to.y ?? y }, { ...angle, lens: to.lens ?? held.own }, (drawn) => (held.drawn += (drawn - held.drawn) * EASE))
      const off = held.off = held.off > 0.02 ? held.off * (1 - EASE) : 0, mix = (a, b) => b + (a - b) * off
      hands.hand({ ...now, ...angle, lens: mix(now.lens, shot.lens), light: { ...now.light, ...to.light }, ...(to.space && { space: spaceOf(to.space) }), frame: off ? Object.fromEntries(['x', 'y', 'width', 'height', 'z'].map((key) => [key, mix(frame[key] || 0, shot.frame[key] || 0)])) : shot.frame })
      return
    }
    const whole = { x: frame.x + frame.width / 2 * (1 - near), y: frame.y + frame.height / 2 * (1 - near), width: frame.width * near, height: frame.height * near, z: frame.z }
    hands.hand({ ...now, ...angle, lens: to.lens ?? now.lens, light: { ...now.light, ...to.light }, ...(to.space && { space: spaceOf(to.space) }), frame: placed(whole, { near: to.near ?? near, x: (to.x ?? x) - x, y: (to.y ?? y) - y }, angle) })
  }

  // ── the words ──
  const veiled = new Set()
  /** The step's words over the 3D view, on the pixels they have on its flat frame. `edged`: words the slate itself has get a soft edge of
   * its own ground, for what may pass behind them, and in a look that darkens that ground a strong one, and another ink where theirs is lost in it. A worn style's stay as they are while they read. */
  function say(index, edged = false) {
    const { words, rest } = planOf(index)
    const { space, ground: lit } = edged ? behindOf(index) : {}
    const svg = canvas.querySelector('svg')
    if (!words.length || !svg) return null
    const layer = roll.cloneNode(false)
    layer.removeAttribute('inert')
    layer.style.visibility = ''
    layer.style.transform = `rotate(${Math.round(rest.roll * 100) / 100}deg)`
    layer.dataset.liftWords = String(index)
    const inner = canvas.cloneNode(false)
    inner.removeAttribute('id')
    inner.style.background = 'none'
    const copy = svg.cloneNode(false)
    copy.removeAttribute('id')
    copy.style.background = 'none'
    copy.setAttribute('viewBox', [rest.wide.x, rest.wide.y, rest.wide.width, rest.wide.height].join(' '))
    const made = new Map([[svg, copy]])
    // each group stands in copies of the groups it stands in, so every transform on the way holds
    const under = (el) => {
      if (!made.has(el)) { const shell = el.cloneNode(false); shell.removeAttribute('id'); under(el.parentNode).append(shell); made.set(el, shell) }
      return made.get(el)
    }
    const soft = edged && planOf(index).busy === true
    let foots = false, edgeColor = null
    // (a page that shades the ground behind them keeps their ink wherever it reads over some of what is there)
    const ends = space ? [space.top, space.low] : lit ? [lit.low, lit.high] : [], kept = (ink) => Boolean(own?.shade) && ends.some((color) => contrast(ink, color) >= 3)
    const levels = levelsOf(index)
    const muted = own?.muted(index)
    for (const id of words) {
      const el = muted?.includes(id) ? null : stage.nodeEl(id)
      if (!el || !svg.contains(el)) continue
      const twin = el.cloneNode(true)
      twin.removeAttribute('id')
      twin.removeAttribute(CULLED) // far from the view until now, so set aside there
      twin.querySelectorAll('[id]').forEach((each) => each.removeAttribute('id'))
      // as strong as on its flat step: a phone dims the words it cuts
      Object.assign(twin.style, { opacity: String(levels.get(id) ?? 1), transition: 'none', visibility: '', translate: '', scale: '' })
      const options = parts.nodes.get(id), clear = edged && isClear(options)
      // over a space of its own, or in a light that leaves little of the slate's ground, the words may need another ink
      let changed = false
      if (clear && (space || lit)) for (const text of twin.querySelectorAll('text, tspan')) {
        const ink = text.getAttribute('fill') || (text.localName === 'text' ? options.foregroundColor : null)
        const seen = ink && !kept(ink) && (space ? inkOver(ink, space) : inkIn(ink, lit, surface, options.styleRole ? 3 : 4.5))
        if (seen) { text.style.fill = plainColor(seen, ''); changed = true }
      }
      // the edge is drawn whole under the words: beside each letter, the next one's would lie over it
      if (clear && !own?.shade && (!options.styleRole || (lit && changed))) for (const text of [...twin.querySelectorAll('text')]) {
        const edge = text.cloneNode(true)
        const color = space ? space.low : lit ? edgeIn(text.style.fill || text.getAttribute('fill') || options.foregroundColor, lit) : plainColor(surface, 'transparent')
        for (const part of [edge, ...edge.querySelectorAll('tspan')]) Object.assign(part.style, { fill: 'none', stroke: color, strokeWidth: lit ? '0.2em' : '0.14em', strokeLinejoin: 'round' })
        edge.style.opacity = lit ? '0.9' : '0.6'
        edge.dataset.liftEdge = ''
        text.before(edge)
        if (lit) edgeColor = color
      }
      if (soft && clear && !own?.shade) under(el.parentNode).prepend(softly(twin, space ? space.low : lit ? edgeIn(options.foregroundColor, lit) : plainColor(surface, 'transparent')))
      under(el.parentNode).append(twin)
      const b = notes.boxes.get(id)
      if (b && b.y + b.height / 2 > rest.frame.y + rest.frame.height * 0.66) foots = true
    }
    if (own?.shade && edged) shadeUnder(copy, words.filter((id) => !muted?.includes(id) && levels.get(id) !== 0).map((id) => notes.boxes.get(id)).filter((b) => b && b.x < rest.frame.x + rest.frame.width && b.x + b.width > rest.frame.x && b.y < rest.frame.y + rest.frame.height && b.y + b.height > rest.frame.y), rest.frame)
    inner.append(copy)
    layer.append(inner)
    layer.foots = foots
    layer.edge = edgeColor
    layer.words = words
    return layer
  }
  /** The same words as a soft ground for themselves: wide, faint strokes of `color`, one in the other, under all the letters. */
  function softly(twin, color) {
    const all = twin.cloneNode(false)
    all.dataset.liftSoft = ''
    for (const [width, strong] of SOFT) {
      const one = twin.cloneNode(true)
      one.querySelectorAll('[data-lift-edge]').forEach((el) => el.remove())
      for (const part of one.querySelectorAll('text, tspan')) Object.assign(part.style, { fill: 'none', stroke: color, strokeWidth: `${width}em`, strokeLinejoin: 'round', strokeLinecap: 'round' })
      const group = twin.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'g')
      group.style.opacity = String(strong)
      group.append(...one.childNodes)
      all.append(group)
    }
    return all
  }
  /** A soft dark behind words, instead of an edge round each letter: `boxes` on the slate, over the view `frame`. */
  function shadeUnder(svg, boxes, frame) {
    if (!boxes.length) return
    const { w, h } = size(), px = frame.height / h, more = (h / 1080) * px, tall = isTall({ w, h })
    const l = Math.min(...boxes.map((b) => b.x)), t = Math.min(...boxes.map((b) => b.y)), wide = Math.max(...boxes.map((b) => b.x + b.width)) - l, high = Math.max(...boxes.map((b) => b.y + b.height)) - t
    const make = (name, all, ...inside) => { const el = svg.ownerDocument.createElementNS('http://www.w3.org/2000/svg', name); for (const [key, value] of Object.entries(all)) el.setAttribute(key, value); el.append(...inside); return el }
    const id = `lift-shade-${shades += 1}`
    svg.prepend(make('radialGradient', { id }, ...[[0, 0.34], [0.55, 0.24], [1, 0]].map(([offset, to]) => make('stop', { offset, 'stop-color': '#04101c', 'stop-opacity': to }))),
      make('ellipse', { fill: `url(#${id})`, cx: tall ? frame.x + frame.width / 2 : l + wide * 0.35, cy: t + high / 2, rx: tall ? w * 0.95 * px : wide * 1.05 + 60 * more, ry: high * (tall ? 1.25 : 1.1) + 90 * more }))
  }
  let shades = 0
  // (from 2.6 letters wide to under half of one, each so faint that what they add up to rises without an edge to be seen)
  const SOFT = Array.from({ length: 14 }, (_, k) => { const thick = (n) => { const u = n / 14; return 0.78 * u * u * (3 - 2 * u) }; return [2.6 - (k * 2.2) / 13, 1 - (1 - thick(k + 1)) / (1 - thick(k))] })
  /** What a step's words stand on in 3D: { space, ground }, one of them or none. */
  const behindOf = (index) => { const { space, ground } = planOf(index); return hands && space ? { space } : { ground } }
  let spoken = null // { index, layer, at: the words and where they are, key: that and how they are drawn }
  const fade = (el, to, ms, delay = 0) => { el.style.transition = ms > 0 ? `opacity ${ms}ms linear ${delay}ms` : 'none'; if (ms > 0) void el.offsetWidth; el.style.opacity = String(to) }
  /** What just changed on the slate, laid out now; done with the next frame drawn (a page out of sight draws none: then a moment later). */
  const laidOut = () => new Promise((done) => {
    void wrap.offsetWidth
    const late = setTimeout(done, 60)
    doc.defaultView.requestAnimationFrame(() => { clearTimeout(late); done() })
  })
  const veil = (ids, on) => ids.forEach((id) => { const el = stage.nodeEl(id); if (!el) return; el.style.visibility = on ? 'hidden' : ''; if (on) veiled.add(id); else veiled.delete(id) })
  const atOf = (index) => { const { words, rest } = planOf(index); return JSON.stringify([words, rest.wide, rest.roll]) }
  const keyOf = (index) => { const { space = null, ground = null } = behindOf(index); return atOf(index) + JSON.stringify([space, ground, planOf(index).busy === true]) }
  /** From the words on screen to a step's: the old leave first, the new come once the slate is on its way. asFlat: as they are on the slate. */
  function speak(index, ms, asFlat = false) {
    const key = asFlat ? `flat ${atOf(index)}` : keyOf(index)
    // the same words on the same pixels stay: a second scene of a step, or the step itself seen another way
    if (spoken?.key === key) { spoken.index = index; return }
    const old = spoken?.layer, at = atOf(index), again = Boolean(old) && spoken.at === at
    // the same words in another light: the new ones come over the old, so they are never gone
    if (old && again && ms > 0) setTimeout(() => old.remove(), ms * 0.4 + 60)
    else if (old) { fade(old, 0, ms * 0.16); if (ms > 0) setTimeout(() => old.remove(), ms * 0.16 + 60); else old.remove() }
    const layer = say(index, !asFlat)
    spoken = { index, layer, at, key }
    if (layer) {
      layer.style.opacity = '0'
      speech.append(layer)
      veil(layer.words, true)
      fade(layer, 1, ms * 0.25, again ? ms * 0.1 : ms * 0.4)
    }
  }
  const footOf = (space, layer) => `linear-gradient(to top, ${space ? plainColor(space.low, 'transparent') : plainColor(layer?.edge ?? surface, 'transparent')}, transparent)`
  const foots = (on, ms) => {
    foot.style.background = footOf(on && spoken ? behindOf(spoken.index).space : null, spoken?.layer)
    fade(foot, on && spoken?.layer?.foots ? 1 : 0, ms * 0.5, ms * 0.1)
  }
  function hush() {
    veil([...veiled], false)
    speech.querySelectorAll('[data-lift-words]').forEach((el) => el.remove())
    fade(foot, 0, 0)
    spoken = null
  }

  // ── on screen and off it ──
  function show(ms) {
    wrap.style.visibility = ''
    fade(wrap, 1, ms)
    under = false
    covered = wait(ms).then(() => { if (up) cover() })
  }
  function cover() {
    if (under) return
    fade(wrap, 1, 0)
    roll.style.visibility = 'hidden'
    under = true
  }
  function clear() {
    if (busy || up) sound?.onMove?.({ kind: 'cut', up: false })
    turn += 1
    drop()
    up = false
    under = false
    hush()
    roll.style.visibility = ''
    fade(wrap, 0, 0)
    fade(ground, 0, 0)
    wrap.style.visibility = 'hidden'
    ground.style.visibility = 'hidden'
  }
  /** The flat canvas again, under the same picture in 3D: what it dims fades in as the 3D picture leaves, and its words take over last. */
  function leave(ms) {
    up = false
    under = false
    roll.style.visibility = ''
    fade(wrap, 0, ms)
    const mine = turn
    if (ms > 0) setTimeout(() => { if (turn === mine && !up) clear() }, ms + 20)
    else { hush(); wrap.style.visibility = 'hidden' }
  }

  // ── is it keeping up ──
  let coarse = false
  let late = 0
  function watch(mine) {
    const win = doc.defaultView
    let last = 0
    const each = (now) => {
      if (turn !== mine || dead) return
      if (last && coarse) late = now - last > STUTTER.ms ? late + 1 : Math.max(0, late - 1)
      last = now
      if (up) win.requestAnimationFrame(each)
    }
    win.requestAnimationFrame(each)
  }

  // ── getting ready, one step at a time, while nothing moves ──
  const done = new Map()
  let queue = Promise.resolve()
  let first = true
  function warm(index) {
    if (dead || !liftOf(index)) return Promise.resolve(false)
    const plan = planOf(index)
    if (done.get(index)?.plan === plan) return done.get(index).promise
    const entry = { plan, ready: false }
    entry.promise = queue = queue.then(async () => {
      while (busy || held) await new Promise((free) => { idle.push(free) })
      if (dead || done.get(index) !== entry) return false
      // its height and place are known only once the slate is built
      if (first) { first = false; await view.prepare(flatShot(plan.rest), { hidden: plan.cast.hidden, flat: plan.cast.flat }) }
      if (plan.scene || deck.steps.some((_step, k) => asksScenes(liftOf(k)))) await free()
      if (dead || done.get(index) !== entry) return false
      entry.shot = plan.shot()
      entry.ready = await view.prepare(entry.shot, plan.cast)
      entry.refused = !entry.ready
      return entry.ready && !dead && done.get(index) === entry
    }).catch(() => false)
    done.set(index, entry)
    return entry.promise
  }
  const ready = (index) => Boolean(!dead && liftOf(index) && done.get(index)?.ready && done.get(index).plan === planOf(index)) && late < STUTTER.frames

  const pictured = (index) => { const { hidden = [] } = planOf(index).cast; return [...parts.nodes].some(([id, options]) => (options.image || options.svgContent) && !hidden.includes(id)) }
  const why = (index) => (dead ? '' : late >= STUTTER.frames ? 'slow' : !done.get(index)?.refused ? '' : pictured(index) ? 'stuck' : 'slow')

  /**
   * A step in 3D that comes before there was a moment to make it ready (Next in the middle of a long glide, or a step
   * that is over as it arrives): it is drawn as the camera turns to it. Waiting for it would show the flat slate between two steps in 3D.
   */
  async function hurry(index) {
    const plan = planOf(index)
    if (plan.scene) await free()
    if (dead || planOf(index) !== plan) return
    const entry = { plan, ready: true, shot: plan.shot() }
    entry.promise = Promise.resolve(true)
    done.set(index, entry)
  }
  const behindHand = (index) => { const entry = done.get(index); return up && Boolean(liftOf(index)) && !ready(index) && late < STUTTER.frames && !(entry?.refused && entry.plan === planOf(index)) }

  /** Whether the picture is still on its way to this step, so that another way to see it is gone to from where it is. */
  const midway = (index) => busy > 0 && !held && upOn === index && spoken?.index === index && behindHand(index)

  let calmNow = false
  let upOn = -1 // the step the 3D picture is on, or on its way to
  let refit = null // on its way to where a new size of screen has it
  let under = false // whether the flat canvas is out of sight
  async function go(index, cut, { jump = false, alone = false } = {}) {
    if (!up) clear()
    else if (busy) sound?.onMove?.({ kind: 'cut' })
    const mine = ++turn
    const mine_ = () => mine === turn && !dead
    if (behindHand(index)) {
      busy += 1
      try { await hurry(index) } finally { busy -= 1 }
      if (!mine_()) { if (!busy && !held) idle.splice(0).forEach((free) => free()); return false }
    }
    const lift = ready(index) ? liftOf(index) : null
    if (!lift && !up) return false
    const plan = planOf(index)
    const cast = lift ? plan.cast : { ...plan.cast, ...GROUNDED }
    const calm = reduced || Boolean(lift?.calm) || (up && calmNow)
    calmNow = calm && Boolean(lift)
    const shot = lift ? done.get(index).shot : flatShot(plan.rest)
    // the step on screen, seen another way: straight there, as after a hand that let go
    const here = up && Boolean(lift) && spoken?.index === index && upOn === index
    const glide = glideOf(lift, up ? times.move : times.lift)
    held = null
    busy += 1
    try {
      if (here || jump || (glide.cut && !calm)) {
        const from = here && hands ? hands.now() : null
        const far = from ? Math.abs(((shot.turn - from.turn + 540) % 360) - 180) + Math.abs(shot.tilt - from.tilt) : 90
        const ms = here && !reduced ? Math.min(times.move, EDIT_MS + EDIT_DEGREE_MS * Math.max(0, far - 10)) : 0
        still = ms === 0
        view.cast(cast)
        await view.shot(shot, { ms })
        if (!mine_()) return false
        standing = shot
        if (!here) sound?.onMove?.({ kind: 'still', up: true })
        if (!up) { up = true; show(0) }
        cover()
        upOn = index
        speak(index, ms)
        foots(true, ms)
        await cut()
        return mine_()
      }
      if (calm) {
        still = true
        ground.style.visibility = ''
        fade(ground, 1, FADE_MS / 2)
        await wait(FADE_MS / 2)
        if (!mine_()) return false
        view.cast(cast)
        await view.shot(shot, { ms: 0 })
        if (!mine_()) return false
        sound?.onMove?.({ kind: 'still', up: Boolean(lift) })
        await cut()
        if (!mine_()) return false
        if (lift) { up = true; show(0); cover(); speak(index, 0); foots(true, 0); upOn = index } else leave(0)
        fade(ground, 0, FADE_MS / 2)
        await wait(FADE_MS / 2)
        if (mine_()) ground.style.visibility = 'hidden'
        return mine_()
      }
      still = false
      const kind = !lift ? 'settle' : up ? 'move' : 'lift'
      const before = !up ? flatShot(shown()) : hands?.now() ?? standing
      if (!up) {
        // the 3D view draws the flat picture on screen, over it; then one move takes it all the way
        const from = shown()
        const at = planOf(from.index)
        // mid-flight the words are not where their step rests: they stay the slate's own
        const words = from.resting ? at.words : []
        // (what stepped aside on the flat step is not there yet either)
        view.cast({ ...at.cast, ...GROUNDED, hidden: [...at.start.hidden.filter((id) => words.includes(id) || !at.words.includes(id)), ...asideOf(from.index)] })
        await view.shot({ ...flatShot(from), look: plan.look, shadow: plan.shadow, ...(shot.light && { light: shot.light }), ...(shot.space && { space: shot.space }) }, { ms: 0 })
        if (!mine_()) return false
        up = true
        const layer = from.resting ? say(from.index) : null
        // (as they are on the slate: a key of their own, so that the step itself draws them as its light needs them)
        spoken = { index: from.resting ? from.index : -1, layer, at: from.resting ? atOf(from.index) : null, key: null }
        if (layer) { speech.append(layer); veil(layer.words, true) }
        // from a frame at rest; in the middle of a flight a stop would show, and the change does not
        show(from.resting ? COVER_MS : 0)
        if (from.resting) { await covered; if (!mine_()) return false }
      }
      cover()
      // on the way down the flat canvas goes to its place first, out of sight, while nothing moves; on the way up, once there
      // (once the caller has taken its new step; then laid out in a frame of its own, so that the move and its sound begin in a light one)
      if (!lift) { await null; await cut(); if (!mine_()) return false; await laidOut(); if (!mine_()) return false }
      // the music may bend it a little, to land on its beat; never a way whose length or feel somebody chose
      const chosen = Boolean(lift?.glide), feel = lift ? glide.feel : undefined, usual = lift ? glide.ms : times.settle
      const ms = sound?.timeFor?.(kind, usual, { alone, chosen, feel, from: before, to: shot }) ?? usual
      speak(index, ms)
      foots(Boolean(lift), ms)
      watch(mine)
      view.cast(cast)
      refit = null
      standing = shot
      upOn = lift ? index : -1
      const landed = view.shot(shot, lift ? { ms, feel: glide.feel } : { ms })
      sound?.onMove?.({ kind, step: deck.steps[index]?.id, ms, feel, at: doc.defaultView.performance.now(), from: before, to: shot, hops: Math.min(4, (lift && cast.hops?.length) || 0) })
      await landed
      await refit // a screen that changed on the way has it going to a new place
      if (!mine_()) return false
      if (lift) { await cut(); return mine_() }
      leave(LEAVE_MS)
      return true
    } finally {
      busy -= 1
      if (!busy && !held) idle.splice(0).forEach((free) => free())
    }
  }

  /** A step's 3D picture on screen at once, with its words, as it stands when its move is over (flat: as it starts). For stills. */
  async function pose(index, { flat = false } = {}) {
    if (!(await warm(index))) return false
    clear()
    const mine = turn
    const plan = planOf(index)
    still = true
    up = true
    view.cast(flat ? { ...plan.cast, ...GROUNDED } : plan.cast)
    await view.shot(flat ? flatShot(plan.rest) : done.get(index).shot, { ms: 0 })
    if (turn !== mine || dead) return false
    speak(index, 0, flat)
    foots(!flat, 0)
    show(0)
    cover()
    upOn = index
    return turn === mine
  }

  /** The screen changed: everything is measured again, and what is up goes to its new place. */
  function resize(index) {
    plans.clear()
    done.clear()
    if (dead || !up) return
    const mine = turn
    doc.defaultView.requestAnimationFrame(() => {
      if (dead || !up || turn !== mine) return
      const plan = planOf(index)
      const entry = { plan, ready: Boolean(plan.lift) }
      if (plan.lift) { entry.shot = plan.shot(); entry.promise = Promise.resolve(true); done.set(index, entry) }
      still = reduced || calmNow
      view.cast(plan.cast)
      refit = view.shot(entry.shot || flatShot(plan.rest), { ms: still ? 0 : GLIDE_MS })
      hush()
      speak(index, 0)
      foots(Boolean(plan.lift), 0)
    })
  }

  return {
    warm, ready, why, midway, go, clear, resize, pose, free, hold, hand,
    /** The angle and the light on screen now, or null while it is flat: { turn, tilt, lens, light }. */
    seen: () => (up && hands && !dead ? seenNow() : null),
    /** auto: the light it has while nobody chooses one */
    look: (index, auto = false) => planOf(index)[auto ? 'ownLook' : 'look'] ?? null,
    /** The inks a step's words have over what is behind them in 3D: Map id → color. For a page the engine draws them on. */
    inks(index) {
      const { space, ground: lit } = behindOf(index)
      return new Map(planOf(index).words.filter((id) => isClear(parts.nodes.get(id))).flatMap((id) => { const { foregroundColor: own, styleRole } = parts.nodes.get(id), ink = space ? inkOver(own, space) : lit && inkIn(own, lit, surface, styleRole ? 3 : 4.5); return ink ? [[id, ink]] : [] }))
    },
    up: () => up,
    /** In a tall or a square picture, once a step is made ready: its notes with words that can't be read there. */
    out: (index) => plans.get(index)?.out ?? [],
    stands: (index, sway = [0, 0, 0], of = undefined) => plans.get(index)?.stands?.(sway, of) ?? [],
    move: (index) => moveOf(liftOf(index)),
    /** Lifts changed: a step's plan follows from its neighbors' too. */
    changed() {
      drop()
      plans.clear(); aparts.clear()
      done.clear()
      const was = heights?.notes.join('\n')
      heights = heightsNow()
      if (was !== heights?.notes.join('\n')) view.refresh() // other bodies
    },
    refresh(ids) { plans.clear(); aparts.clear(); done.clear(); view.refresh(ids) },
    snapshot: (w, h) => view.snapshot(w, h),
    /** What a presentation that plays by a clock moves itself (timed/lift.mjs), in place of go(). */
    parts: (page = null) => (own = page, plans.clear(), { view, wrap, speech, foot, footOf, planOf, flatShot, say, keyOf, atOf, clear, GROUNDED }),
    words: () => spoken?.layer || null,
    destroy() {
      turn += 1
      dead = true
      up = false
      try { view.destroy() } catch { /* gone */ }
      ;[wrap, ground, speech].forEach((el) => el.remove())
      roll.style.visibility = ''
    },
  }
}
