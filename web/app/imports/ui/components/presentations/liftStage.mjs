// The 3D layer of the live presenter (livePresenter.mjs): one engine view (slateboxjs/solid/view) over the flat canvas,
// shown only while a step is in 3D. Fetched when a talk first has a step in 3D, never before. The flat canvas is the
// truth: every move here starts or ends on a frame it draws, and any trouble goes back to it.
//
//   mountLift(stage) → { warm(index), ready(index), why(index), up(), go(index, cut), clear(), resize(), refresh(ids), destroy() }
//     go     to a step in one camera move: up from the flat frame on screen, across, or down to the step's flat frame.
//            `cut` puts the flat canvas on the step; it is called once the canvas is covered. A newer go() takes over
//            from where this one is. → whether it got there (false: a newer one did)
//            `alone`: nobody pressed, the step rises by itself
//     clear  the flat canvas at once
//     why    what keeps a step flat for as long as this layer is there: 'slow' (the engine's trial frames took too long, or it
//            stuttered: it does not try again), 'stuck' (one of its pictures may be the reason), or '' (nothing known)
//
// stage.sound (off when absent) is told of each move as it sets out, and may choose how long it takes, never when:
//     timeFor(kind, usual, { alone, from, to }) → ms      onMove({ kind, ms, at, from, to, hops }), or
//     { kind: 'cut' }: that move is over, or { kind: 'still', up }: the picture changes without one
//
// The words of a step (a worn style's caption notes) are drawn over the 3D view as a second copy of the same SVG, at the
// step's flat frame, so they stay on the same pixels while the slate moves behind them.
import { plainBackground, plainColor } from '../../../api/common/svg-values.mjs'
import { CULLED } from '../../common/viewCull.mjs'
import { isTall } from './presentationCamera.mjs'
import { holedNotes } from './presentationDim.mjs'
import { angleOf, areRows, captionIds, castOf, drawnSlate, exactHeights, lookFor, moveOf, readsAt, roomBeside, slateParts, withoutPlates } from './liftMoves.mjs'

/**
 * How long the 3D picture takes to cover the flat one it is drawn over, and to leave it. The two are the same picture, and
 * nothing moves until the flat one is out of sight: two pictures of a slate that differ are never on screen together.
 */
const COVER_MS = 80
const LEAVE_MS = 160
/** Calm motion: out to the plain ground and in again. */
const FADE_MS = 260
const GLIDE_MS = 300
const FOOT = 190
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
  const { root, roll, canvas, slate, deck, notes, size, surface, dark, times, liftOf, saidOf, levelsOf, restOf, shown, insetOf, overOf = () => 0, reduced, mountView, engine, onFlat, sound } = stage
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
  const heightsNow = () => exactHeights(deck.steps.map((step, index) => ({ ...step, lift: saidOf(index) })), notes.boxes)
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
  function planOf(index) {
    const lift = liftOf(index)
    const known = plans.get(index)
    if (known && known.lift === lift) return known
    const step = deck.steps[index]
    const rest = restOf(index)
    const levels = new Map(levelsOf(index))
    const words = captionIds(step, parts.nodes)
    const { frame } = rest
    const framed = (id) => {
      const b = notes.boxes.get(id)
      return Boolean(b) && b.x + b.width > frame.x && b.x < frame.x + frame.width && b.y + b.height > frame.y && b.y < frame.y + frame.height
    }
    const all = !step.lit || step.lit === 'all'
    const { w, h } = size()
    // a tablet held upright too, where the step says where its words stand on one
    const upright = (w < 600 && h > w) || (Boolean(step.phone?.place) && isTall({ w, h }))
    // An upright phone cuts a wide step and dims what it cut. Leaning back, the camera gets the notes the step names whole
    // whenever they can still be read that small: then they are all in the light.
    const named = lift && upright && !all ? step.lit.map(String).filter((id) => notes.boxes.get(id) && levels.get(id) !== 0 && !words.includes(id)) : []
    const whole = named.length > 0 && readsAt(named.map((id) => ({ ...notes.boxes.get(id), type: parts.nodes.get(id)?.text ? Number(parts.nodes.get(id).fontSize) || 16 : null })), w * 0.9)
    // where the step has a place for its words the camera finds the drawing by what it holds, so what it lights stays lit
    if (whole || step.phone?.place) named.forEach((id) => levels.set(id, 1))
    const exact = Boolean(heights?.on(index))
    const cast = castOf({ lift, levels, parts, deck, boxes: notes.boxes, words, framed, all, exact })
    const plan = { lift, rest, cast, words }
    if (lift) {
      // what the camera keeps in view: the step's own notes, never a style's stars and rings, which reach far past them
      // (an upright phone cuts and dims a wide step's notes: there, the ones the step names, whole)
      const real = (ids) => ids.map(String).filter((id) => notes.boxes.get(id) && !cast.hidden.includes(id) && !cast.flat.includes(id))
      const every = [...parts.nodes.keys()]
      // a step that lights more than it is about (the whole slate, or a part and what it stands in) is seen from what it is about
      const about = real((step.nodeIds || []).filter((id) => parts.nodes.has(String(id))))
      const inLight = new Set((cast.lit || every).map(String))
      const closer = about.length < real([...inLight]).length && about.every((id) => inLight.has(id)) ? about : []
      const found = [whole ? real(named) : [], closer, real(cast.lit || every).filter(framed), all ? [] : real(step.lit), real(every).filter(framed), real(every)].find((ids) => ids.length) || []
      // the plate they stand on may run far past them, off the sides of a phone
      const seen = upright ? withoutPlates(found, notes.boxes, holedNotes(notes.boxes)) : found
      // the pictures a style gave the step are what its credit speaks of: whole, and clear of that credit (not one a phone dims)
      const pictures = step.credits?.length ? real(step.own || []).filter((id) => inLight.has(id) && PICTURE_ROLES.has(parts.nodes.get(id)?.styleRole)) : []
      const held = pictures.length ? [...new Set([...seen, ...pictures])] : seen
      const lit = held.map((id) => notes.boxes.get(id))
      const box = step.box || frame
      const angle = angleOf(lift, { rows: areRows(seen.map((id) => notes.boxes.get(id))) || box.width > 2.2 * box.height, place: placeInRun(index), phone: upright })
      if (exact) angle.spread = 0 // a layer pulled up is a height nobody wrote
      if (lift.shadow === false) plan.shadow = false
      plan.look = lookFor(lift, { style: deck.style?.id, dark, singled: !all })
      plan.shot = () => ({ ...angle, rise: 1, look: plan.look, shadow: plan.shadow, frame: view.frameFor({ ...angle, rise: 1 }, held.length ? { ...cast, lit: held } : cast, margins(index, words, rest, lit)) })
    }
    plans.set(index, plan)
    return plan
  }
  /** Room for the page's controls and for the words, wherever the step has them. `lit`: the boxes of the notes the camera holds. */
  function margins(index, words, rest, lit) {
    const { w, h } = size()
    const side = Math.round(w * 0.05)
    const edge = { top: Math.max(64, overOf(index)), bottom: 70 + insetOf(index), left: side, right: side }
    const k = h / rest.frame.height
    const at = words.map((id) => notes.boxes.get(id)).filter(Boolean).map((b) => ({ left: (b.x - rest.frame.x) * k, top: (b.y - rest.frame.y) * k, right: (b.x + b.width - rest.frame.x) * k, bottom: (b.y + b.height - rest.frame.y) * k }))
    return roomBeside(at.filter((b) => b.right > 0 && b.left < w && b.bottom > 0 && b.top < h), { w, h }, edge, lit, deck.steps[index].credits?.length > 0)
  }

  // ── the words ──
  const veiled = new Set()
  /** The step's words over the 3D view, on the pixels they have on its flat frame. `edged`: words the slate itself has get a soft edge of its own ground, for what may pass behind them; a worn style's stay as they are. */
  function say(index, edged = false) {
    const { words, rest } = planOf(index)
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
    let foots = false
    const levels = levelsOf(index)
    for (const id of words) {
      const el = stage.nodeEl(id)
      if (!el || !svg.contains(el)) continue
      const twin = el.cloneNode(true)
      twin.removeAttribute('id')
      twin.removeAttribute(CULLED) // far from the view until now, so set aside there
      twin.querySelectorAll('[id]').forEach((each) => each.removeAttribute('id'))
      // as strong as on its flat step: a phone dims the words it cuts
      Object.assign(twin.style, { opacity: String(levels.get(id) ?? 1), transition: 'none', visibility: '' })
      if (edged && !parts.nodes.get(id)?.styleRole && isClear(parts.nodes.get(id))) {
        for (const text of twin.querySelectorAll('text')) Object.assign(text.style, { paintOrder: 'stroke', stroke: plainColor(surface, 'transparent'), strokeWidth: '0.14em', strokeOpacity: '0.6', strokeLinejoin: 'round' })
      }
      under(el.parentNode).append(twin)
      const b = notes.boxes.get(id)
      if (b && b.y + b.height / 2 > rest.frame.y + rest.frame.height * 0.66) foots = true
    }
    inner.append(copy)
    layer.append(inner)
    layer.foots = foots
    layer.words = words
    return layer
  }
  let spoken = null // { index, layer }
  const fade = (el, to, ms, delay = 0) => { el.style.transition = ms > 0 ? `opacity ${ms}ms linear ${delay}ms` : 'none'; if (ms > 0) void el.offsetWidth; el.style.opacity = String(to) }
  const veil = (ids, on) => ids.forEach((id) => { const el = stage.nodeEl(id); if (!el) return; el.style.visibility = on ? 'hidden' : ''; if (on) veiled.add(id); else veiled.delete(id) })
  /** From the words on screen to a step's: the old leave first, the new come once the slate is on its way. */
  function speak(index, ms) {
    if (spoken?.index === index) return
    const old = spoken?.layer
    if (old) { fade(old, 0, ms * 0.16); if (ms > 0) setTimeout(() => old.remove(), ms * 0.16 + 60); else old.remove() }
    const layer = say(index, true)
    spoken = { index, layer }
    if (layer) {
      layer.style.opacity = '0'
      speech.append(layer)
      veil(layer.words, true)
      fade(layer, 1, ms * 0.25, ms * 0.4)
    }
  }
  const foots = (on, ms) => fade(foot, on && spoken?.layer?.foots ? 1 : 0, ms * 0.5, ms * 0.1)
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
      while (busy) await new Promise((free) => { idle.push(free) })
      if (dead || done.get(index) !== entry) return false
      // its height and place are known only once the slate is built
      if (first) { first = false; await view.prepare(flatShot(plan.rest), { hidden: plan.cast.hidden, flat: plan.cast.flat }) }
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

  let calmNow = false
  let refit = null // on its way to where a new size of screen has it
  let under = false // whether the flat canvas is out of sight
  async function go(index, cut, { alone = false } = {}) {
    if (!up) clear()
    else if (busy) sound?.onMove?.({ kind: 'cut' })
    const mine = ++turn
    const mine_ = () => mine === turn && !dead
    const lift = ready(index) ? liftOf(index) : null
    if (!lift && !up) return false
    const plan = planOf(index)
    const cast = lift ? plan.cast : { ...plan.cast, ...GROUNDED }
    const calm = reduced || Boolean(lift?.calm) || (up && calmNow)
    calmNow = calm && Boolean(lift)
    const shot = lift ? done.get(index).shot : flatShot(plan.rest)
    busy += 1
    try {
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
        if (lift) { up = true; show(0); cover(); speak(index, 0); foots(true, 0) } else leave(0)
        fade(ground, 0, FADE_MS / 2)
        await wait(FADE_MS / 2)
        if (mine_()) ground.style.visibility = 'hidden'
        return mine_()
      }
      still = false
      const kind = !lift ? 'settle' : up ? 'move' : 'lift'
      const before = !up ? flatShot(shown()) : standing
      if (!up) {
        // the 3D view draws the flat picture on screen, over it; then one move takes it all the way
        const from = shown()
        const at = planOf(from.index)
        // mid-flight the words are not where their step rests: they stay the slate's own
        const words = from.resting ? at.words : []
        view.cast({ ...at.cast, ...GROUNDED, hidden: at.cast.hidden.filter((id) => words.includes(id) || !at.words.includes(id)) })
        await view.shot({ ...flatShot(from), look: plan.look, shadow: plan.shadow }, { ms: 0 })
        if (!mine_()) return false
        up = true
        const layer = from.resting ? say(from.index) : null
        spoken = { index: from.resting ? from.index : -1, layer }
        if (layer) { speech.append(layer); veil(layer.words, true) }
        // from a frame at rest; in the middle of a flight a stop would show, and the change does not
        show(from.resting ? COVER_MS : 0)
        if (from.resting) { await covered; if (!mine_()) return false }
      }
      cover()
      // on the way down the flat canvas goes to its place first, out of sight, while nothing moves; on the way up, once there
      if (!lift) { await null; await cut(); if (!mine_()) return false } // (once the caller has taken its new step)
      // the music may bend it a little, to land on its beat
      const usual = times[kind]
      const ms = sound?.timeFor?.(kind, usual, { alone, from: before, to: shot }) ?? usual
      speak(index, ms)
      foots(Boolean(lift), ms)
      watch(mine)
      view.cast(cast)
      refit = null
      standing = shot
      const landed = view.shot(shot, { ms })
      sound?.onMove?.({ kind, ms, at: doc.defaultView.performance.now(), from: before, to: shot, hops: Math.min(4, (lift && cast.hops?.length) || 0) })
      await landed
      await refit // a screen that changed on the way has it going to a new place
      if (!mine_()) return false
      if (lift) { await cut(); return mine_() }
      leave(LEAVE_MS)
      return true
    } finally {
      busy -= 1
      if (!busy) idle.splice(0).forEach((free) => free())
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
    speak(index, 0)
    foots(!flat, 0)
    show(0)
    cover()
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
    warm, ready, why, go, clear, resize, pose,
    up: () => up,
    move: (index) => moveOf(liftOf(index)),
    /** Lifts changed: a step's plan follows from its neighbors' too. */
    changed() {
      plans.clear()
      done.clear()
      const was = heights?.notes.join('\n')
      heights = heightsNow()
      if (was !== heights?.notes.join('\n')) view.refresh() // other bodies
    },
    refresh(ids) { plans.clear(); done.clear(); view.refresh(ids) },
    snapshot: (w, h) => view.snapshot(w, h),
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
