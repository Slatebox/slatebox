// The 3D of a presentation that plays by a clock: a step as it stands, or a move between two at any moment of it. The picture, the
// words over it and what each step looks like are the 3D layer's own (liftStage.mjs parts()); only when they change is told here,
// so nothing in this file waits and nothing has a timer: the same moment is the same picture however it is come to.
import { plainBackground } from '../../../../api/common/svg-values.mjs'

const clamp = (v) => Math.min(1, Math.max(0, v))
/** The flat slate and its picture in 3D are alike, not the same to the last pixel: one goes over into the other while nothing moves yet, and back once nothing does any more. In ms. */
export const COVER = 80, LEAVE = 160
const show = (el, on) => { const to = on ? '' : 'hidden'; if (el.style.visibility !== to) el.style.visibility = to }
const strength = (el, to) => { const text = String(Math.round(clamp(to) * 1000) / 1000); if (el.style.opacity !== text) el.style.opacity = text }

/**
 * layer: liftStage's; roll: the flat canvas; liftOf(index): a step's lift, or null; sway(): what is laid on the camera now; clock(): ms the move is on its way
 * said(index): how strong a step's own words are at this moment, or null: as its move has them
 * drawn(at, top, canvas): each picture in 3D as it is drawn, or null where nobody asks
 * own: what the page itself has of a step, or null: { cast, muted, shade (liftStage.mjs parts()), lights() for the engine }
 */
export function createLift({ layer, roll, liftOf, clock, sway, said: saidOf = () => null, own = null, drawn = null }) {
  const { view, wrap, speech, foot, footOf, planOf, flatShot, say, keyOf, atOf, GROUNDED } = layer.parts(own)
  for (const el of [wrap, foot]) el.style.transition = 'none'
  let shots = new Map(), said = [], over = null, tells = false
  const shotOf = (index) => { if (!shots.has(index)) shots.set(index, planOf(index).shot()); return shots.get(index) }
  const quiet = () => { said.forEach(({ el }) => el?.remove()); said = [] }
  /** Words as strong as the move says, or as their own times do. */
  const tell = ({ el, index }, to) => { if (el) strength(el, saidOf(index) ?? to) }
  /** The words of a step over the picture, once: { el, key, at }. */
  const wordsOf = (index, edged) => {
    const el = say(index, edged)
    if (el) { el.style.transition = 'none'; el.style.opacity = '0'; speech.append(el) }
    return { el, foots: Boolean(el?.foots), key: edged ? keyOf(index) : `flat ${atOf(index)}`, at: atOf(index), index, back: footOf(edged && planOf(index).space, el) }
  }
  /** by: the step's own clock where it is on; without one all that comes in it has come. */
  const pose = (index, by) => { view.cast(planOf(index).cast); void view.shot(shotOf(index), { ms: 0, sway, clock: by }) }
  const cover = (on, flat) => { show(wrap, on > 0); strength(wrap, on); show(roll, flat); if (!on) view.root?.style.removeProperty('visibility') }

  return {
    /** Everything a later second needs, fetched and built out of sight; → whether 3D can be shown. */
    async open(first) {
      if (!await layer.warm(first)) return false
      await layer.free()
      if (drawn) {
        const timed = await view.scenes().then((scenes) => scenes?.timed?.()).catch(() => null)
        tells = Boolean(timed)
        if (own) timed?.lights(own.lights)
        timed?.onFrame(() => drawn((x, y, z) => timed.at(x, y, z), (id) => timed.top(id), wrap.querySelector('canvas')))
      }
      return true
    },
    /** Whether the page is told of each picture, to draw over it. */
    tells: () => tells,
    /** One more step's pictures, while there is a moment. */
    warm: (index) => layer.warm(index),
    out: (index) => layer.out(index),
    stands: (index, by, of) => layer.stands(index, by, of),
    /** A step in 3D as it stands. */
    rest(index) {
      pose(index, clock); quiet(); over = null
      const words = wordsOf(index, true)
      said = [words]; tell(words, 1)
      foot.style.background = plainBackground(words.back, 'transparent'); strength(foot, words.foots ? 1 : 0)
      cover(1, false)
    },
    /** A move sets out: from a step as it stands, flat or in 3D, to another, at least one of them in 3D. here: the first is on screen already. */
    leg(from, to, { ms, here = false }) {
      const plan = planOf(to), was = planOf(from), up = Boolean(liftOf(to)), wasUp = Boolean(liftOf(from))
      if (!wasUp) {
        const { look, shadow } = plan, { light, space } = shotOf(to)
        view.cast({ ...was.cast, ...GROUNDED }); void view.shot({ ...flatShot(was.rest), look, shadow, ...(light && { light }), ...(space && { space }) }, { ms: 0, sway })
      } else if (!here) pose(from)
      view.cast(up ? plan.cast : { ...plan.cast, ...GROUNDED })
      void view.shot(up ? shotOf(to) : flatShot(plan.rest), { ms, feel: up ? over?.feel : undefined, clock, sway })
      const old = here && said.length === 1 && said[0].index === from ? said[0] : (quiet(), wordsOf(from, wasUp))
      const next = old.key === (up ? keyOf(to) : `flat ${atOf(to)}`) && old.el ? null : wordsOf(to, true)
      said = next ? [old, next] : [old]
      over = { ms, up, wasUp, to, again: Boolean(next && old.el && old.at === next.at), foot: [old, next ?? old] }
    },
    feel(feel) { over = { ...over, feel } },
    /** The move under way, `ms` after it set out: how strong the words are, and which of the two pictures is on top. */
    at(ms) {
      if (!over) return
      over.done = over.up && ms >= over.ms // (from then on its words go by their own times alone)
      const u = over.ms ? ms / over.ms : 1, [old, next] = said, after = ms - over.ms
      if (next) {
        // (the same words in another light: the new ones come over the old, so they are never gone)
        if (over.again) { const all = saidOf(over.to) ?? 1; if (old.el) strength(old.el, u < 0.4 ? all : 0); if (next.el) strength(next.el, all * clamp((u - 0.1) / 0.25)) } else { tell(old, 1 - u / 0.16); tell(next, (u - 0.4) / 0.25) }
      } else tell(old, 1)
      const [a, b] = over.foot, w = clamp((u - 0.1) / 0.5)
      foot.style.background = plainBackground((w < 0.5 ? a : b).back, 'transparent')
      strength(foot, over.wasUp || over.up ? (a.foots && over.wasUp ? 1 - w : 0) + (b.foots && over.up ? w : 0) : 0)
      if (over.up) cover(over.wasUp ? 1 : ms / COVER, !over.wasUp && ms < COVER)
      else cover(after < 0 ? 1 : 1 - after / LEAVE, after >= 0)
      // (what is left over the flat slate is its own step's words, never those of the step before)
      if (!over.up && after > 0) said.forEach(({ el }, i) => { if (el) strength(el, i === said.length - 1 ? (saidOf(over.to) ?? 1) * (1 - after / LEAVE) : 0) })
    },
    /** The next frame, please. */
    draw() { if (said.length && (!over || over.done)) tell(said.at(-1), 1); view.invalidate() },
    /** The flat slate alone. */
    hide() { quiet(); over = null; strength(foot, 0); cover(0, true) },
    /** What stands over the picture in 3D: its words, and the shade under them. */
    speech: () => speech,
    /** The words out of the way of a hand, and back: 0 to 1. */
    hush(to) { said.forEach(({ el }) => { if (el) el.style.opacity = String(Math.min(Number(el.style.opacity), to)) }); foot.style.opacity = String(Math.min(Number(foot.style.opacity), to)) },
    hands: () => view.scenes().catch(() => null),
    /** Another size of screen, other places: everything is measured again. */
    forget() { shots = new Map(); layer.changed(); quiet(); over = null },
  }
}
