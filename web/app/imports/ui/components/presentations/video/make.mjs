// Makes a film of a presentation, picture by picture, in the page of the person who asked for it: nothing is sent anywhere. The
// presenter is mounted out of sight at the film's shape, put at each picture's second by its clock (timed/drive.mjs), painted
// (paint.mjs), and handed to the browser's own H.264 encoder; the sound is worked out beside it. It goes as fast as the machine
// can and waits for no screen, so it goes on while the page is not looked at, and a slow machine takes longer and leaves nothing out.
import { Slatebox } from 'slateboxjs'
import '../../../../api/client/stickyShape'
import { solidsHere } from '../../../../api/common/solids/flag.mjs'
import { liftedStep } from '../../../../api/common/presentation-lift.mjs'
import { loadLift } from '../liftLoader.mjs'
import { mountLiveDeck } from '../livePresenter.mjs'
import { createDrive } from '../timed/drive.mjs'
import { readFilm } from '../timed/film.mjs'
import { linesOf } from '../timed/lines.mjs'
import { composed } from './compose.mjs'
import { closeOver, facesReady, roomForSaid, writeSaid } from './closing.mjs'
import { mp4Of } from './mp4.mjs'
import { createPainter } from './paint.mjs'
import { CLOSING, FPS, SHAPES, planOf, planOwn, sizeOf } from './plan.mjs'
import { soundOf, soundTrack, turn } from './sound.mjs'
import { videoAs, whatItMakes } from './support.mjs'

export class Stopped extends Error { constructor() { super('stopped'); this.name = 'Stopped' } }
/** A picture that stands by itself, for a player that jumps: one in so many. */
const KEYS = 2 * FPS
/** How many pictures wait for the encoder at the most: each is 8 MB. */
const WAITING = 4
/** The page has its turn at least this often, in ms, so that it still answers. */
const SLICE = 24
const OPENS = 45000
/** No bar lies over a film, so a step has all of it, but for some air at its edges. */
const AIR = 0.92
/** What the camera keeps clear at the foot of any step: stepTarget's own. */
const BARS = 70
/** What a tall step with a layout of its own leaves at its top and at its foot. */
const HEAD = 64, OWN_FOOT = 131

/** The film's own edges, and as much inside them as the camera moves while it stands: no words of the slate lie half across them. */
const sidesOf = ({ w, h }) => { const air = w * 0.05; return { all: [{ left: 0, top: 0, right: air, bottom: h }, { left: w - air, top: 0, right: w, bottom: h }], steps: [] } }

/**
 * film: { deck, slateJSON, name, told (what is said of each step, or null), timetable (its own, or null), score }
 * shape: 'wide' | 'tall' | 'square'
 * → { canvas, plan, shape, flat, seconds, show(second): paints that moment, ready(second): the same once all it needs is there, close() }
 *   flat: true where the presentation has steps in 3D and this browser shows them flat
 */
export async function openFilm({ deck: written, slateJSON, name = '', told: spoken = null, timetable = null, score = 'first-light' }, shape, { closing: ends = true, signal = null } = {}) {
  const { page, by, clear } = SHAPES[shape], notes = (typeof slateJSON === 'string' ? JSON.parse(slateJSON) : slateJSON)?.nodes ?? [], solid = solidsHere(), narrow = shape !== 'wide', least = clear.foot
  // (one with a timetable of its own is in step with it: its steps stay)
  const made = narrow && !timetable ? composed(written.steps.map((step) => ({ ...step, lift: solid ? liftedStep(step) : null })), notes, { page, by, room: { y: clear.top, w: page.w, h: page.h - clear.top - least } }) : { steps: written.steps, from: written.steps.map((_, k) => k) }
  const deck = { ...written, steps: made.steps }, told = spoken ? made.from.map((k, i) => (made.from[i - 1] === k ? '' : spoken[k])) : null
  const lines = linesOf(deck.steps, told, notes), steps = deck.steps.map((step) => ({ ...step, lift: solid ? liftedStep(step) : null }))
  const plan = timetable ? planOwn(timetable) : planOf({ steps, said: lines.map(({ said }) => said), score, narrow })
  if (plan.problem) throw Object.assign(new Error(plan.problem), { said: plan.problem })
  let closing = ends
  const film = readFilm(plan.timetable), over = timetable?.captions?.map(({ text }) => text) ?? lines.filter(({ written }) => written).map(({ said }) => said)
  const host = document.createElement('div')
  host.style.cssText = `position:fixed;left:-20000px;top:0;width:${page.w}px;height:${page.h}px;overflow:hidden;pointer-events:none;contain:strict`
  host.setAttribute('aria-hidden', 'true'); host.inert = true
  document.body.append(host)
  let mounted = null, painter = null, view = null, cam = null
  const close = () => { painter?.close(); mounted?.timed?.destroy(); mounted?.destroy(); host.remove(); painter = mounted = view = null }
  const live = () => { if (signal?.aborted) throw new Stopped() }
  try {
    await facesReady(); live()
    const foot = least, pen = document.createElement('canvas').getContext('2d'), room = roomForSaid(pen, over, page, foot), shown = (k) => Boolean(timetable?.captions) || lines[k].written
    // (a flat step that says where its words stand on a tall screen has that air in its own layout: it is as wide as ever, and its foot lies lower)
    const laid = (step) => shape === 'tall' && !step.lift && Object.keys(step.phone?.place ?? {}).length > 0, own = (step) => ({ ...step, camera: { ...step.camera, whole: true }, phone: { ...step.phone, box: { ...step.phone.box, height: (step.phone.box.height * (page.h - HEAD)) / (page.h - HEAD - OWN_FOOT) } } })
    const seen = { ...deck, steps: deck.steps.map((step, k) => laid(step) ? own(step) : (shown(k) || narrow || step.camera?.cover ? step : { ...step, camera: { ...step.camera, whole: true, fill: (step.camera?.fill ?? 0.94) * AIR } })) }
    // (its own pixels, whatever screen this is on, and as good on a slow machine as on a quick one)
    const load = async () => { const all = await loadLift(); return { ...all, mountView: (el, options) => { const { presenting } = options; Object.defineProperties(presenting, { film: { value: by, enumerable: true } }); view = all.mountView(el, options); return view } } }
    const timed = (stage) => { const { camera } = stage, was = camera.apply; camera.apply = (to) => { cam = to; return was.call(camera, to) }; return createDrive({ film })(stage) }
    // (reduced: false. Less motion is a wish about one's own screen; a film is for others, and nothing here is on this one.)
    mounted = await mountLiveDeck({ host, Slatebox, slateJSON, deck: seen, name, reduced: false, timed, lift: solid ? { load, onLift: () => {} } : null })
    live()
    mounted.setLifts?.(deck.steps.map(({ lift }) => lift))
    // (the camera keeps 70 clear by itself, for a bar that is not here)
    const keep = Math.max(room, narrow ? foot - BARS : 0)
    if (keep > 0) mounted.setInset(Math.round(keep))
    // (in 3D a number beside the subject can lie across the edge of a narrow film: half a word is worse than none, so it steps aside)
    if (narrow) { mounted.setCovers(sidesOf(page)); mounted.setWords(deck.steps.map((step) => (laid(step) ? HEAD : clear.top))) }
    const lifted = steps.map(({ lift }, k) => (lift ? k : -1)).filter((k) => k >= 0)
    mounted.timed.show(0)
    let up = lifted.length > 0 && await mounted.timed.open(OPENS)
    live()
    // (each picture in 3D is made ready first: one that comes late would be left flat)
    if (up) for (const k of lifted) { await mounted.timed.warm(k); live() }
    const root = host.querySelector('.sbp-host'), engine = root.sbpSlate
    painter = await createPainter({ root, engine, size: page, scale: by, below: room, camera: () => cam, solid: () => view?.frame() ?? null })
    live()
    const { width, height } = sizeOf(SHAPES[shape]), ink = painter.canvas.getContext('2d')
    const put = (second) => mounted.timed.show(Math.min(second, plan.timetable.seconds) + 1e-6)
    const draw = (second) => {
      painter.paint()
      const now = film.at(second), text = timetable?.captions ? now.caption : lines[now.step].written ? lines[now.step].said : ''
      if (text) { const { to } = film.steps[now.step], next = film.steps[now.step + 1]?.from ?? Infinity, strength = timetable?.captions ? 1 : Math.min(1, (second - to + 0.35) / 0.3, (next - second + 0.05) / 0.2); writeSaid(ink, text, { page, scale: by, strength, foot }) }
      if (closing) closeOver(ink, second - plan.closes, { width, height })
      return painter.canvas
    }
    return {
      canvas: painter.canvas, plan, shape, flat: lifted.length > 0 && !up,
      /** Where each step stands still enough to be looked at, in seconds. */
      stops: film.steps.map(({ to }, k) => Math.min(k ? to + 0.5 : 0, (film.steps[k + 1]?.from ?? plan.closes) - 0.05)),
      /** (one with a timetable of its own ends with it; any other lets the last chord ring, over the closing picture or the last step) */
      get seconds() { return timetable && !closing ? Math.ceil(plan.closes * FPS - 1e-6) / FPS : plan.seconds },
      setClosing(on) { closing = on },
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
  let config = null, failed = null, wake = null
  const encoder = new window.VideoEncoder({
    output: (chunk, meta) => { if (meta?.decoderConfig?.description) config = bytesOf(meta.decoderConfig.description); const data = new Uint8Array(chunk.byteLength); chunk.copyTo(data); samples.push({ data, pts: Math.round((chunk.timestamp * FPS) / 1e6) * 1000, long: 1000, key: chunk.type === 'key' }) },
    error: (error) => { failed = error; wake?.() },
  })
  const live = () => { if (signal?.aborted) throw new Stopped(); if (failed) throw failed }
  const stop = () => wake?.()
  signal?.addEventListener('abort', stop)
  encoder.addEventListener('dequeue', stop)
  try {
    encoder.configure(videoAs(can.codec, size, FPS))
    let since = performance.now()
    for (let n = 0; n < frames; n += 1) {
      live()
      const canvas = await open.ready(n / FPS), picture = new window.VideoFrame(canvas, { timestamp: Math.round((n * 1e6) / FPS), duration: Math.round(1e6 / FPS) })
      encoder.encode(picture, { keyFrame: n % KEYS === 0 }); picture.close()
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
const bytesOf = (from) => (ArrayBuffer.isView(from) ? new Uint8Array(from.buffer, from.byteOffset, from.byteLength).slice() : new Uint8Array(from).slice())
export { CLOSING, soundOf, whatItMakes }
