// Makes a film of a presentation, picture by picture, in the page of the person who asked for it: nothing is sent anywhere. The
// presenter is mounted out of sight at the film's shape, put at each picture's second by its clock (timed/drive.mjs), painted
// (paint.mjs), and handed to the browser's own H.264 encoder; the sound is worked out beside it. It goes as fast as the machine
// can and waits for no screen, so it goes on while the page is not looked at, and a slow machine takes longer and leaves nothing out.
import { Slatebox } from 'slateboxjs'
import '../../../../api/client/stickyShape'
import { solidsHere } from '../../../../api/common/solids/flag.mjs'
import { loadLift } from '../liftLoader.mjs'
import { mountLiveDeck } from '../livePresenter.mjs'
import { createDrive } from '../timed/drive.mjs'
import { readFilm } from '../timed/film.mjs'
import { loadScore } from '../sound/scores/index.mjs'
import { closeOver, facesReady, markOver, saidOn, writeSaid } from './closing.mjs'
import { creditsToPost, writeCredit } from './credit.mjs'
import { mp4Of } from './mp4.mjs'
import { createPainter } from './paint.mjs'
import { CLOSING, FPS, calledBy, inPicture, layoutOf, planOf, planOwn, shorten, sizeOf, sooner, steadied } from './plan.mjs'
import { laidFor } from './room.mjs'
import { soundOf, soundTrack, turn } from './sound.mjs'
import { pictureAs, videoAs, whatItMakes } from './support.mjs'

export class Stopped extends Error { constructor() { super('stopped'); this.name = 'Stopped' } }
/** A picture that stands by itself, for a player that jumps: one in so many, and one as the camera lands, for the ground to be clean from there on. */
const KEYS = 2 * FPS
/** How many pictures wait for the encoder at the most: each is 8 MB. */
const WAITING = 4
/** The page has its turn at least this often, in ms, so that it still answers. */
const SLICE = 24
const OPENS = 45000
/** Once this tab is on screen: a browser draws no 3D for one that is not, and that says nothing of what it can do. */
const onScreen = (signal) => (document.hidden && !signal?.aborted ? new Promise((done) => {
  const look = () => { if (document.hidden && !signal?.aborted) return; document.removeEventListener('visibilitychange', look); signal?.removeEventListener('abort', look); done() }
  document.addEventListener('visibilitychange', look); signal?.addEventListener('abort', look)
}) : Promise.resolve())
/**
 * film: { deck, slateJSON, name, told (what is said of each step, or null), timetable (its own, or null), score, say (room.mjs), shorter, loop (plan.mjs) }
 * shape: 'wide' | 'tall' | 'square' | 'phone' (plan.mjs layoutOf)
 * → { canvas, plan, shape, flat, seconds, show(second): paints that moment, ready(second): the same once all it needs is there, close() }
 *   layout: what it was asked for; shape: 'tall' for 'phone' too
 *   from: which of the presentation's steps each of the film's is of
 *   flat: true where the presentation has steps in 3D and this browser shows them flat; small, out: the presentation's steps whose words are too
 *   small to read there, and those in 3D with something that doesn't fit into the picture; missing: what that is, by its step: { step: [names] }
 */
export async function openFilm({ deck: written, slateJSON, name = '', told: spoken = null, timetable = null, score = 'first-light', say = {}, shorter = false, loop = false }, shape, { closing: ends = true, signal = null } = {}) {
  const [piece] = await Promise.all([loadScore(score), facesReady()]) // (the faces are measured first)
  const notes = (typeof slateJSON === 'string' ? JSON.parse(slateJSON) : slateJSON)?.nodes ?? [], solid = solidsHere(), lay = laidFor({ deck: written, notes, told: spoken, timetable, solid, pen: document.createElement('canvas').getContext('2d'), say, loop }, shape)
  const { page, by, narrow, lines, reads, large, footOf, room, lifts } = lay, steps = lay.steps.map((step, k) => ({ ...step, lift: lifts[k] }))
  const plan = timetable ? planOwn(timetable) : planOf({ steps, said: reads.map(({ said }) => said), looks: reads.map(({ look }) => look), score, piece, narrow, shorter, loop, closing: ends })
  if (plan.problem) throw Object.assign(new Error(plan.problem), { said: plan.problem, fits: plan.fits })
  let closing = ends
  const film = readFilm(plan.timetable)
  const host = document.createElement('div')
  host.style.cssText = `position:fixed;left:-20000px;top:0;width:${page.w}px;height:${page.h}px;overflow:hidden;pointer-events:none;contain:strict`
  host.setAttribute('aria-hidden', 'true'); host.inert = true
  document.body.append(host)
  let mounted = null, painter = null, view = null, cam = null
  const close = () => { painter?.close(); mounted?.timed?.destroy(); mounted?.destroy(); host.remove(); painter = mounted = view = null }
  const live = () => { if (signal?.aborted) throw new Stopped() }
  try {
    // (its own pixels, whatever screen this is on, and as good on a slow machine as on a quick one)
    const load = async () => { const all = await loadLift(); return { ...all, mountView: (el, options) => { const { presenting } = options; Object.defineProperties(presenting, { film: { value: by, enumerable: true } }); view = all.mountView(el, options); return view } } }
    const timed = (stage) => { const { camera } = stage, was = camera.apply; camera.apply = (to) => { cam = to; return was.call(camera, to) }; return createDrive({ film })(stage) }
    // (reduced: false. Less motion is a wish about one's own screen; a film is for others, and nothing here is on this one.)
    mounted = await mountLiveDeck({ host, Slatebox, slateJSON, deck: lay.deck, name, reduced: false, timed, shape: lay.framed, lift: solid ? { load, onLift: () => {} } : null })
    live()
    mounted.setLifts?.(lay.steps.map(({ lift }) => lift))
    if (lay.inset) mounted.setInset(lay.inset)
    if (lay.covers) mounted.setCovers(lay.covers)
    if (lay.words) mounted.setWords(lay.words)
    const lifted = steps.map(({ lift }, k) => (lift ? k : -1)).filter((k) => k >= 0)
    mounted.timed.show(0)
    let up = false
    if (lifted.length) {
      let away = document.hidden
      const left = () => { away ||= document.hidden }
      document.addEventListener('visibilitychange', left)
      try {
        await onScreen(signal); live(); away = false
        up = await mounted.timed.open(OPENS)
        // (somebody who looked at another tab meanwhile: asked again once they are back)
        if (!up && away) { await onScreen(signal); live(); up = await mounted.timed.open(OPENS) }
      } finally { document.removeEventListener('visibilitychange', left) }
    }
    live()
    // (each picture in 3D is made ready first: one that comes late would be left flat)
    if (up) for (const k of lifted) { await mounted.timed.warm(k); live() }
    // (a scene set by hand, from one in 3D: what it is about is soon in the picture, unless a person chose how the camera goes there)
    if (up && lay.framed?.narrow && !timetable) for (const move of plan.moves) {
      const { step: k } = move, step = film.steps[k]
      if (!lifts[k]?.set || lifts[k].glide || !lifts[k - 1]) continue
      // (the camera is where the last picture drawn has it)
      const there = (second) => { mounted.timed.show(second + 1e-6); view.frame(); return inPicture(mounted.timed.stands(k, null), page) }, all = there(step.to)
      const way = all > 0 ? sooner(move, (second) => there(second) >= 0.9 * all) : null
      if (way) shorten(plan, move, way)
      live()
    }
    if (!timetable) for (const [k, step] of film.steps.entries()) {
      if (step.drift) step.drift = steadied(step.drift, (film.steps[k + 1]?.from ?? plan.seconds) - step.to, (sway) => mounted.timed.stands(k, sway), page)
      if (k % 8 === 7) { await turn(); live() }
    }
    const root = host.querySelector('.sbp-host'), engine = root.sbpSlate
    painter = await createPainter({ root, engine, size: page, scale: by, camera: () => cam, solid: () => view?.frame() ?? null })
    live()
    const { width, height } = sizeOf(layoutOf(shape)), ink = painter.canvas.getContext('2d')
    // (whose pictures a step shows, over a narrow picture as high as every step that shows some leaves its top free)
    const named = steps.flatMap(({ credits }, k) => (credits?.length ? [lay.words?.[k] || layoutOf(shape).clear.top] : [])), colors = { color: getComputedStyle(root.querySelector('.sbp-credit') ?? root).color, ground: getComputedStyle(root).backgroundColor }
    const whose = { page, scale: by, below: room, above: narrow && named.length ? Math.min(layoutOf(shape).clear.top, ...named) : 0, ...colors }
    const put = (second) => mounted.timed.show(Math.min(second, plan.timetable.seconds) + 1e-6)
    const draw = (second) => {
      painter.paint()
      const now = film.at(second), text = timetable?.captions ? now.caption : lines[now.step].written ? lines[now.step].said : ''
      writeCredit(ink, steps[now.step].credits, whose)
      if (text) writeSaid(ink, text, { page, scale: by, foot: footOf(text), large, on: timetable?.captions ? 1 : saidOn(second, { to: film.steps[now.step].to, next: film.steps[now.step + 1]?.from, first: !now.step }) })
      if (closing) { if (plan.again) markOver(ink, { page, scale: by, top: layoutOf(shape).clear.top }); else closeOver(ink, second - plan.closes, { width, height }) }
      return painter.canvas
    }
    const missing = {}
    if (up && narrow) for (const k of lifted) { const names = calledBy(notes, mounted.timed.out(k)); if (names.length) missing[lay.from[k]] = [...new Set([...(missing[lay.from[k]] ?? []), ...names])] }
    return {
      canvas: painter.canvas, plan, shape: shape === 'phone' ? 'tall' : shape, layout: shape, flat: lifted.length > 0 && !up, small: lay.small, from: lay.from, credits: creditsToPost(written.steps), out: Object.keys(missing).map(Number), missing, speaks: steps.some((_, k) => lines[k].written) || Boolean(timetable?.captions?.length),
      /** Where each step stands still enough to be looked at, in seconds. */
      stops: film.steps.map(({ to }, k) => Math.max(k ? to : 0, Math.min(to + 0.5, (film.steps[k + 1]?.from ?? plan.closes) - 0.05) * Math.sign(k))),
      /** (one with a timetable of its own ends with it; any other lets the last chord ring, over the closing picture or the last step) */
      get seconds() { return timetable && !closing ? Math.ceil(plan.closes * FPS - 1e-6) / FPS : plan.seconds },
      setClosing(on) { closing = on },
      /** What the step of that second is about, and where it stands on the picture, in shares of it (without painting it): [{ id, box, left, top, right, bottom }]. to: a step in 3D the camera is on its way to, instead. */
      stands(second, to = null, of = undefined) { put(second); return (to === null ? mounted.timed.stands(undefined, undefined, of) : mounted.timed.stands(to, null)).map((one) => ({ ...one, left: one.left / page.w, right: one.right / page.w, top: one.top / page.h, bottom: one.bottom / page.h })) },
      show(second) { put(second); return draw(second) },
      async ready(second) { put(second); await painter.ready(); return draw(second) },
      close,
    }
  } catch (error) { close(); throw error }
}

/**
 * open: openFilm's; sound: an AudioBuffer (soundOf), or null for a film without one; can: whatItMakes's
 * tell(share): how far it is, 0 to 1
 * → a Blob, an MP4 that plays everywhere
 */
export async function makeFilm(open, { sound = null, can, tell = () => {}, signal = null }) {
  const size = { width: open.canvas.width, height: open.canvas.height }, frames = Math.round(open.seconds * FPS), clock = FPS * 1000, samples = []
  const lands = new Set((open.plan?.timetable.steps ?? []).map(({ to }) => Math.ceil(to * FPS - 1e-6)))
  let config = null, failed = null, wake = null, last = -KEYS
  const encoder = new window.VideoEncoder({
    output: (chunk, meta) => { if (meta?.decoderConfig?.description) config = bytesOf(meta.decoderConfig.description); const data = new Uint8Array(chunk.byteLength); chunk.copyTo(data); samples.push({ data, pts: Math.round((chunk.timestamp * FPS) / 1e6) * 1000, long: 1000, key: chunk.type === 'key' }) },
    error: (error) => { failed = error; wake?.() },
  })
  const live = () => { if (signal?.aborted) throw new Stopped(); if (failed) throw failed }
  const stop = () => wake?.()
  signal?.addEventListener('abort', stop)
  encoder.addEventListener('dequeue', stop)
  try {
    encoder.configure(videoAs(can, size, FPS))
    let since = performance.now()
    for (let n = 0; n < frames; n += 1) {
      live()
      const canvas = await open.ready(n / FPS), picture = new window.VideoFrame(canvas, { timestamp: Math.round((n * 1e6) / FPS), duration: Math.round(1e6 / FPS) })
      const key = n - last >= KEYS || lands.has(n)
      if (key) last = n
      encoder.encode(picture, pictureAs(can, key)); picture.close()
      while (encoder.encodeQueueSize > WAITING && !failed && !signal?.aborted) await new Promise((done) => { wake = done })
      wake = null
      if (performance.now() - since > SLICE) { tell(n / frames); await turn(); since = performance.now() }
    }
    await encoder.flush()
    live()
    if (samples.length !== frames || !config) throw new Error('pictures')
    const tracks = [{ kind: 'video', clock, ...size, config, samples, long: frames * 1000 }]
    if (sound) tracks.push(await soundTrack(sound))
    live()
    tell(1)
    return new Blob(mp4Of(tracks), { type: 'video/mp4' })
  } finally {
    signal?.removeEventListener('abort', stop); encoder.removeEventListener('dequeue', stop)
    if (encoder.state !== 'closed') encoder.close()
  }
}

/** So many steps are weighed at the most, and so many pictures of each: as it is on its way, and as it stands. */
const WEIGHED = 7, RUN = 3
/**
 * How many bytes a second the pictures of a film take: some of it is given to the encoder, a few pictures of a move, where it is as quick as it is all
 * in all, and a few of the step that stands then, and the rest is taken to be like them. open, can: as in makeFilm → a number, or null: this
 * encoder can't do what it says it can (then can.even is not to be used), or there is nothing to weigh
 */
export async function weighed(open, can, { signal = null } = {}) {
  if (!can.even) return null
  const size = { width: open.canvas.width, height: open.canvas.height }, { steps } = open.plan.timetable, out = [], runs = []
  const all = steps.map(({ from, to }, k) => ({ from, to, until: steps[k + 1]?.from ?? open.plan.closes })).filter(({ from, until }) => until > from + 0.2), every = Math.max(1, all.length / WEIGHED)
  for (let n = 0; n < all.length; n += every) { const { from, to, until } = all[Math.floor(n)]; if (to > from) runs.push({ at: from + (to - from) * 0.35, long: to - from }); if (until > to) runs.push({ at: (to + until) / 2, long: until - to, lands: true }) }
  let failed = null
  const encoder = new window.VideoEncoder({ output: (chunk) => out.push(chunk.byteLength), error: (error) => { failed = error } })
  try {
    encoder.configure(videoAs(can, size, FPS))
    for (const [n, { at }] of runs.entries()) for (let k = 0; k < RUN; k += 1) {
      if (signal?.aborted) return null
      const picture = new window.VideoFrame(await open.ready(at + k / FPS), { timestamp: Math.round(((n * RUN + k) * 1e6) / FPS), duration: Math.round(1e6 / FPS) })
      encoder.encode(picture, pictureAs(can, k === 0)); picture.close()
      if (k === RUN - 1) await turn()
    }
    await encoder.flush()
  } catch (error) { failed ??= error } finally { if (encoder.state !== 'closed') encoder.close() }
  if (failed || out.length !== runs.length * RUN || !runs.length) return null
  const long = runs.reduce((sum, run) => sum + run.long, 0)
  return runs.reduce((sum, run, n) => { const [key, ...rest] = out.slice(n * RUN, (n + 1) * RUN); return sum + key * (run.lands ? Math.ceil((run.long * FPS) / KEYS) : (run.long * FPS) / KEYS) + run.long * ((rest.reduce((a, b) => a + b, 0) / rest.length) * (FPS - FPS / KEYS)) }, 0) / long
}
const bytesOf = (from) => (ArrayBuffer.isView(from) ? new Uint8Array(from.buffer, from.byteOffset, from.byteLength).slice() : new Uint8Array(from).slice())
export { CLOSING, soundOf, whatItMakes }
