// A presentation with a timetable, playing: one clock (clock.mjs), the picture of any second (drive.mjs) and the sound of it
// (sound.mjs), stopped, gone on with, and looked around in. No page of its own: TimedPlayer.jsx has the controls.
import { createClock } from './clock.mjs'

/** The way back from looking around, in ms. */
export const BACK_MS = 900

/**
 * stage: the drive, open; film: readFilm's; tell(state): whenever something other than the time changed; onTime(t): each picture
 * sound(second): makes the sound (createSound), inside the press that asks for it, or null where there is none
 */
export function createPlayer({ stage, film, win = window, tell = () => {}, onTime = () => {}, sound: makeSound = null }) {
  const doc = win.document
  let sound = null, sounds = Boolean(makeSound), frame = 0, last = 0, each = 16.7, closed = false, coming = null, taking = null
  const state = { playing: false, returning: false, looking: null, ended: false, started: false, sound: sounds }
  const clock = createClock({ now: () => win.performance.now(), heard: (ms) => sound?.heard(ms) ?? null })
  const say = (change) => { if (closed) return; Object.assign(state, change); tell({ ...state }) }
  const draw = (t, play) => { stage.show(t, { play }); onTime(t) }

  function tick(ms) {
    if (!clock.running) return
    // (asked for before the 3D asks for its own, so both show one second)
    frame = win.requestAnimationFrame(tick)
    if (last && ms > last && ms - last < 100) each += (ms - last - each) * 0.1
    last = ms
    // what is drawn now is seen with the next picture
    const t = clock.read(ms + Math.min(34, each))
    if (t >= film.seconds) { halt(film.seconds); say({ playing: false, ended: true }); return }
    draw(t, true)
  }
  function halt(at) {
    win.cancelAnimationFrame(frame); last = 0
    const t = clock.hold(at)
    sound?.hold()
    draw(t, false)
  }
  /** Has to be called in a press for its sound to be heard. */
  function wake() { if (sounds && !sound && makeSound) { sound = makeSound(() => clock.read()); sounds = Boolean(sound); if (!sound) say({ sound: false }) } }
  function run(t) {
    clock.go(t, win.performance.now()); sound?.play(t)
    win.cancelAnimationFrame(frame); last = 0
    frame = win.requestAnimationFrame(tick)
    say({ playing: true, returning: false, looking: null, ended: false, started: true })
  }

  const api = {
    state: () => ({ ...state }), second: () => clock.read(),
    async play() {
      if (closed || clock.running || coming) return
      wake()
      if (state.ended) { stage.look.drop(); run(0); return }
      if (stage.look.on()) {
        say({ returning: true, looking: null })
        const mine = coming = stage.look.back(BACK_MS)
        await mine
        // (gone somewhere else meanwhile)
        if (coming !== mine || closed) return
        coming = null
      }
      run(clock.read())
    },
    pause() { if (clock.running) { halt(); say({ playing: false }) } else if (coming) { coming = null; say({ returning: false }) } },
    toggle() { return clock.running || coming ? api.pause() : api.play() },
    /** To any second: it goes on from there if it was playing, else it stands there. */
    seek(second) {
      const t = Math.min(film.seconds, Math.max(0, second)), goes = clock.running
      coming = null; stage.look.drop()
      if (goes && t < film.seconds) { wake(); clock.go(t, win.performance.now()); sound?.play(t); draw(t, true); say({ ended: false }); return }
      if (goes) halt(t); else { clock.hold(t); draw(t, false) }
      say({ playing: false, returning: false, looking: null, ended: t >= film.seconds, started: true })
    },
    /** The way out of one scene into another. */
    scene(way) { const now = clock.read(), to = way < 0 ? film.before(now) : film.after(now); if (to !== null) api.seek(to) },
    turnSound(on = !sounds) { sounds = Boolean(on && makeSound); if (sounds) { wake(); sound?.turn(true); if (clock.running) sound?.play(null) } else sound?.turn(false); say({ sound: sounds }) },
    /** A hand on the picture: it stops, and from then on the hand has the camera. moves: what stage.look.by takes. */
    async look(moves) {
      if (coming || closed) return
      if (clock.running) api.pause()
      if (!stage.look.on()) {
        const how = await (taking ??= stage.look.take()); taking = null
        if (!how || !stage.look.on()) return
        if (state.looking !== how) say({ looking: how, started: true })
      }
      stage.look.by(moves)
    },
    destroy() { closed = true; win.cancelAnimationFrame(frame); clock.hold(); sound?.destroy(); doc.removeEventListener('visibilitychange', away) },
  }
  // Nobody watches a page that is not on screen: it stops there, and goes on when it is asked to.
  function away() { if (doc.visibilityState === 'hidden') api.pause() }
  doc.addEventListener('visibilitychange', away)
  return api
}
