// The hand on a scene (SceneEditor.jsx): on the slate, on a dial, a slider or a key. While it is down the 3D view hears of
// every move and nothing else on the page does but the dials, which listen here; when it lets go the scene goes to its
// place and one change is told, to be shown and saved. No page of its own: tested without one.
import { liftedStep, patchedLift } from '../../../api/common/presentation-lift.mjs'
import { LEAN_FLAT, STOPS, caught } from './sceneStops.mjs'

/** After the last key or turn of a wheel, in milliseconds. */
export const QUIET_MS = 600
const TRY_MS = 40
const AT_MOST = 100
const round = (n, k = 10) => Math.round(n * k) / k + 0
const ANGLE = ['turn', 'tilt']

/**
 * scene(): the stage's own (livePresenter.mjs scene), or null. index(): the step on screen. lift(): what it keeps, off or not.
 * start(): the lift a flat step rises with, or null where it stays flat (it says why itself).
 * done({ step, set, unset }): the hand let go. rest(): the angle a step in 3D comes to, for the dials until it is there.
 */
export function sceneHands({ scene, index, lift, start, done, rest = null, wait = (ms) => new Promise((go) => { setTimeout(go, ms) }) }) {
  let now = { held: false, turning: false, stop: null, turn: 0, tilt: 0, lens: 0, near: 1, x: 0, y: 0, light: null, up: false }
  const listeners = new Set()
  const show = (part) => { now = { ...now, ...part }; listeners.forEach((listener) => listener()) }
  let grip = null
  let timer = null

  async function open(mine) {
    const stage = scene()
    if (!stage) return null
    const own = liftedStep({ lift: lift() })
    const by = own || await start()
    if (!by || grip !== mine) return null
    mine.raised = !own
    mine.by = by
    let at = own ? await stage.hold(by) : null
    if (!at) {
      if (!(await stage.standUp(by))) return null
      // (up once the flat picture is covered)
      for (let k = 0; !at && k < AT_MOST && index() === mine.step; k += 1) { await wait(TRY_MS); at = await stage.hold(by) }
    }
    return at ? { near: by.near ?? 1, x: by.x ?? 0, y: by.y ?? 0, ...at } : null
  }
  /** keys: the hold of a key or a wheel, which ends by itself once it is quiet. A hand that takes over has what they did behind it. */
  function hold(keys) {
    clearTimeout(timer)
    if (grip) {
      if (grip.keys && !keys) { grip.keys = false; if (grip.base) grip.before = { at: grip.at, touched: new Set(grip.touched), stop: grip.stop } }
      return grip
    }
    const mine = { step: index(), queue: [], touched: new Set(), stop: null, keys }
    grip = mine
    mine.ready = open(mine).catch(() => null).then((at) => {
      if (!at) { if (grip === mine) { grip = null; show({ held: false, stop: null }) } return false }
      mine.base = at
      mine.at = at
      mine.asked = { x: at.x, y: at.y }
      mine.queue.splice(0).forEach((each) => each())
      return true
    })
    return mine
  }
  const take = () => hold(false)
  /** to(from, at): the fields that change, from how it was when the hand went down (`from`) or is now (`at`). free: no stops. */
  function move(to, { free = false } = {}) {
    const mine = grip
    if (!mine) return
    if (!mine.base) { mine.queue.push(() => move(to, { free })); return }
    const part = { ...to(mine.base, { ...mine.at, ...mine.asked }) }
    // (a tall or a square picture shows another share of the scene's own wide one: what is dragged stays under the hand)
    if (mine.base.across) for (const name of ['x', 'y']) if (part[name] !== undefined) { mine.asked[name] = part[name]; part[name] = Math.min(1, Math.max(-1, mine.base[name] + (part[name] - mine.base[name]) * mine.base.across[name])) }
    if (part.turn !== undefined || part.tilt !== undefined) {
      const { stop, ...angle } = caught({ turn: part.turn ?? mine.at.turn, tilt: part.tilt ?? mine.at.tilt }, { free })
      Object.assign(part, angle)
      mine.stop = stop
      ANGLE.forEach((name) => mine.touched.add(name))
    }
    for (const name of ['near', 'x', 'y', 'space']) if (part[name] !== undefined) mine.touched.add(name)
    for (const name of Object.keys(part.light || {})) mine.touched.add(`light.${name}`)
    mine.at = { ...mine.at, ...part, light: { ...mine.at.light, ...part.light } }
    scene()?.hand(part)
    show({ ...mine.at, stop: mine.stop, held: true, turning: mine.touched.has('turn'), up: true })
  }
  /** What the step keeps of it: → { set, unset }, or null where nothing changed. */
  function kept({ at, touched, stop, raised, by }) {
    if (!touched.size) return null
    if (touched.has('tilt') && at.tilt <= LEAN_FLAT) return raised ? null : { set: { off: true }, unset: [] }
    const set = raised ? { ...by } : {}, unset = ['off']
    if (touched.has('tilt')) {
      Object.assign(set, { turn: round(at.turn), tilt: round(at.tilt) })
      const named = STOPS.find(({ id }) => id === stop)
      if (named?.lens) set.lens = named.lens
      else if (named) { delete set.lens; unset.push('lens') }
    }
    for (const [name, usual] of [['near', 1], ['x', 0], ['y', 0]]) {
      // (the first hand on a camera Slatebox chose, in a tall or a square picture: the scene stands where that was)
      if (!touched.has(name) && !at.first) continue
      if (Math.abs(at[name] - usual) < 0.01) { delete set[name]; unset.push(name) } else set[name] = round(at[name], 100)
    }
    const light = Object.fromEntries([...touched].filter((name) => name.startsWith('light.')).map((name) => [name.slice(6), round(at.light[name.slice(6)], 100)]))
    if (Object.keys(light).length) set.light = light
    if (touched.has('space')) set.space = at.space
    return { set, unset }
  }
  /** The hand lets go: at once (null), or, while the scene is still on its way to it, a promise of that. */
  function letGo() {
    clearTimeout(timer)
    const mine = grip
    if (!mine) return null
    // (a move that is still waiting for the scene counts; a new take waits its turn behind it)
    if (!mine.over) mine.over = mine.base ? null : mine.ready.then((got) => { if (grip === mine) grip = null; if (got) keep(mine) })
    if (mine.over) return mine.over
    grip = null
    keep(mine)
    return null
  }
  function keep(mine) {
    show({ held: false, stop: null })
    const change = kept(mine)
    const here = index() === mine.step
    const next = change ? patchedLift(mine.raised ? null : lift(), change) : lift()
    if (here) scene()?.rest(liftedStep({ lift: next }))
    if (change) done({ step: mine.step, ...change })
  }
  /** As it was before the hand went down. */
  async function cancel() {
    const mine = grip
    if (!mine) return false
    clearTimeout(timer)
    if (mine.before) { Object.assign(mine, mine.before); await letGo(); return true }
    grip = null
    if (await mine.ready) { show({ held: false, stop: null }); if (index() === mine.step) scene()?.rest(liftedStep({ lift: lift() })) }
    return true
  }
  return {
    get: () => now,
    listen(listener) { listeners.add(listener); return () => listeners.delete(listener) },
    held: () => Boolean(grip),
    take, move, letGo,
    /** One turn of a key or a wheel: kept once it has been quiet, or, with a hand down too, when that lets go. */
    nudge(to, { free = true, quiet = QUIET_MS } = {}) {
      if (hold(!grip || grip.keys).keys) timer = setTimeout(letGo, quiet)
      move(to, { free })
    },
    /** Escape: → whether a hand was down, which is then taken back. What keys did is kept, however short ago it was. */
    async leave() {
      if (!grip || grip.keys) { await letGo(); return false }
      return cancel()
    },
    cancel,
    /** Asked each frame while the dials are on screen: they follow the talk's own moves. */
    follow() {
      if (grip) return
      const seen = scene()?.seen()
      const own = lift() || {}
      const place = { near: own.near ?? 1, x: own.x ?? 0, y: own.y ?? 0 }
      if (!seen) {
        const to = liftedStep({ lift: lift() }) ? rest?.() : null
        if (now.up || (to && (to.turn !== now.turn || to.tilt !== now.tilt))) show({ ...(to && { turn: to.turn, tilt: to.tilt, lens: to.lens, ...place }), up: false })
        return
      }
      const same = now.up && ['turn', 'tilt', 'lens'].every((name) => Math.abs(seen[name] - now[name]) < 0.05) && ['near', 'x', 'y'].every((name) => place[name] === now[name])
        && now.light && ['from', 'high', 'strength', 'warmth'].every((name) => Math.abs(seen.light[name] - now.light[name]) < 0.01)
      if (!same) show({ turn: seen.turn, tilt: seen.tilt, lens: seen.lens, light: seen.light, ...place, up: true })
    },
  }
}
