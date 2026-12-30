// The sound of a presentation with a timetable: our own score (sound/score.mjs) and a few small sounds, worked out here and never
// fetched. It can begin at any second and is there what it would have been, had it played up to it. A chunk of its own: it comes after the
// picture, and one that comes late, or not at all, holds nothing up.
import { FIRST_LIGHT, SCORES, drawPart } from '../sound/score.mjs'
import { brush, dice, gainOf, glass, grain, hertz, keys, low } from '../sound/voices.mjs'
import { heardAt } from './clock.mjs'

const FADE = 0.05
/** How long the card has to get ready before the first sound, in seconds. */
const SOON = 0.06
/** How far the picture may have gone on while the card woke, in seconds: it waits that long for its sound (clock.mjs). */
const SLOW = 0.15
/** First light in its darker chords, bar for bar. The other scores stay as they are. */
const DUSK = Object.freeze({ ...FIRST_LIGHT, seed: 4128, chords: [
  { bass: 29, fifth: 36, hand: [41, 53, 60, 64, 67], pad: [41, 57, 60, 64, 67] }, { bass: 36, fifth: 43, hand: [48, 55, 62, 64, 67], pad: [48, 55, 60, 64, 67] },
  { bass: 33, fifth: 40, hand: [45, 52, 60, 64, 71], pad: [45, 52, 60, 64, 67] }, { bass: 38, fifth: 33, hand: [50, 57, 60, 65, 69], pad: [50, 57, 60, 65, 69] },
] })
/** A breath of noise, `hz` the middle of what is heard of it; `to`: where that goes. shape(u): how loud, 0 to 1 of its time. */
function puff(rate, random, out, at, { hz, to = hz, seconds, level, q = 1, shape = (u) => Math.min(1, u * seconds / 0.003) * (1 - u) ** 2 }) {
  const n = Math.floor(seconds * rate), from = Math.floor(at * rate), gain = gainOf(level)
  let low = 0, band = 0
  for (let i = 0; i < n && from + i < out.length; i += 1) {
    const u = i / n, f = 2 * Math.sin(Math.min(0.24, (hz * (to / hz) ** u) / rate) * Math.PI)
    low += f * band; band += f * (random() * 2 - 1 - low - band / q)
    if (from + i >= 0) out[from + i] += band * shape(u) * gain
  }
}
/** One tone that may slide, soft at both ends. */
function tone(rate, out, { hz, to = hz, seconds, level, attack = 0.004, corners = false }) {
  const n = Math.floor(seconds * rate), gain = gainOf(level)
  for (let i = 0, turn = 0; i < n && i < out.length; i += 1) { const u = i / n; turn += (hz * (to / hz) ** u) / rate; const at = turn % 1; out[i] += (corners ? 1 - 4 * Math.abs(at - 0.5) : Math.sin(2 * Math.PI * turn)) * Math.min(1, u * seconds / attack) * (1 - u) ** 2 * gain }
}
const over = (rate, seconds, draw) => { const out = new Float32Array(Math.ceil(seconds * rate)); draw(out); return out }
const VOICE = {
  // a knock on wood, letters on a keyboard, a pencil's strokes, the air of a camera on its way, a lamp that goes out
  wood: (rate, random, pitch = 81) => over(rate, 0.1, (out) => { const hz = hertz(pitch); puff(rate, random, out, 0, { hz, seconds: 0.05, level: -4, q: 1.6 }); tone(rate, out, { hz: hz * 0.52, to: hz * 0.44, seconds: 0.09, level: -17, attack: 0.001, corners: true }) }),
  type: (rate, random, pitch = 100) => over(rate, 0.04, (out) => puff(rate, random, out, 0, { hz: hertz(pitch), seconds: 0.03, level: -14, q: 1.2 })),
  pencil: (rate, random) => over(rate, 0.3, (out) => { for (let i = 0; i < 4; i += 1) puff(rate, random, out, i * 0.05, { hz: 2400 + 500 * (i % 2), seconds: 0.08, level: -17, q: 0.8, shape: (u) => Math.sin(Math.PI * u) }) }),
  air: (rate, random, pitch = 53) => over(rate, 1.6, (out) => { for (const [up, level] of [[1, -13], [8, -24]]) puff(rate, random, out, 0, { hz: hertz(pitch) * up, to: hertz(pitch) * up * 2.6, seconds: 1.6, level, q: 0.75, shape: (u) => Math.min(1, 1.9 * 16 * u * u * (1 - u) ** 2 * (1.2 - u)) }) }),
  fall: (rate, _random, pitch = 57) => over(rate, 1.6, (out) => tone(rate, out, { hz: hertz(pitch), to: hertz(pitch - 24), seconds: 1.6, level: -12 })),
  bell: (rate, random, pitch = 84) => glass(rate, random, pitch, 0.8), key: (rate, random, pitch = 69) => keys(rate, random, pitch, 0.6, 2.2), low: (rate, random, pitch = 33) => low(rate, random, pitch, 1.2, 0.8),
  knock: (rate, random, pitch = 45) => keys(rate, random, pitch, 0.8, 1.6), paper: (rate, random) => brush(rate, random, 0.6), grain: (rate, random) => grain(rate, random, 0.8),
}

/** How loud a part is at a second. spans: [[from, to, dB]], in order; two that touch go over into one another. Pure, so any second can be begun at. */
export function levelAt(spans, t) {
  return Math.max(0, ...spans.map(([from, to, db], k) => {
    const on = Math.min(1, (t - from + FADE) / FADE), end = spans[k + 1]?.[0] <= to ? to + FADE : to
    return t < from - FADE || t >= end ? 0 : gainOf(db) * Math.max(0, Math.min(on, (end - t) / FADE))
  }))
}
/** Every moment a part's loudness bends, after `second`. */
const bends = (spans, second) => [...new Set(spans.flatMap(([from, to]) => [from - FADE, from, to - FADE, to, to + FADE]))].filter((t) => t > second).sort((a, b) => a - b)

/** What of the sound there is to work out, what is heard first first (music.piece: its notes, where it is none of SCORES): name → a generator that ends with { left, right }. */
export function piecesOf({ music, hits = [] }) {
  const score = music?.piece ?? SCORES[music?.score] ?? FIRST_LIGHT, dusk = score === FIRST_LIGHT ? DUSK : score, out = new Map(), first = new Map()
  for (const [name, from] of music?.parts ?? []) first.set(name, Math.min(from, first.get(name) ?? from))
  for (const name of first.keys()) out.set(name, (rate) => (name.startsWith('dusk-') ? drawPart(dusk, name.slice(5), rate) : drawPart(score, name, rate)))
  for (const [voice, at, , pitch] of [...hits].sort((a, b) => a[1] - b[1])) {
    const name = `${voice} ${pitch ?? ''}`
    if (out.has(name)) continue
    first.set(name, at)
    out.set(name, VOICE[voice] ? function* one(rate) { const v = Float32Array.from(VOICE[voice](rate, dice(733 + (pitch ?? 0)), pitch)); return { left: v, right: v } } : (rate) => drawPart(score, voice, rate))
  }
  return new Map([...out].sort(([a], [b]) => first.get(a) - first.get(b)))
}

/**
 * Everything from `second` on, on its way to `out` from the card's time `when`. → the sources, to stop
 * only: the one piece that has just got ready while the others play: it comes in softly, and what of it had begun by now is left out.
 */
export function schedule(ctx, out, { music, hits = [] }, buffers, second, when, only = null) {
  const here = (name) => buffers.has(name) && (only === null || name === only)
  const all = []
  const plug = (name) => { const source = ctx.createBufferSource(), gain = ctx.createGain(); source.buffer = buffers.get(name); source.connect(gain).connect(out); all.push(source); return { source, gain: gain.gain } }
  for (const name of new Set((music?.parts ?? []).map(([part]) => part).filter(here))) {
    const spans = music.parts.filter(([part]) => part === name).map(([, ...span]) => span).sort((a, b) => a[0] - b[0]), { source, gain } = plug(name)
    source.loop = true
    source.start(when, second % source.buffer.duration)
    gain.setValueAtTime(only === null ? levelAt(spans, second) : 0, when)
    if (only !== null) gain.linearRampToValueAtTime(levelAt(spans, second + FADE), when + FADE)
    for (const t of bends(spans, only === null ? second : second + FADE)) gain.linearRampToValueAtTime(levelAt(spans, t), when + t - second)
  }
  for (const [voice, at, db, pitch] of hits) {
    const name = `${voice} ${pitch ?? ''}`
    if (!here(name) || (only === null ? at + buffers.get(name).duration <= second : at < second)) continue
    const { source, gain } = plug(name)
    gain.value = gainOf(db)
    if (at >= second) source.start(when + at - second); else source.start(when, second - at)
  }
  return all
}

/** Whatever the card's own rate is, it takes sound of this one. */
const RATE = 48000
/**
 * All of a timetable's sounds, worked out before anybody presses anything, in pieces, so the page has its turn between them.
 * What is ready plays: a slow machine has its music after a second or two, and the rest joins in time.
 * → { buffers: name → AudioBuffer, as they come, each(fn): told each name that has come from now on, done: a promise of all of them, or of null when closed() first }
 */
export function makeSounds(timetable, { closed = () => false } = {}) {
  const buffers = new Map(), told = new Set()
  return { buffers, each: (fn) => { told.add(fn) }, done: work(timetable, { closed, buffers, tell: (name) => told.forEach((fn) => fn(name)) }) }
}
async function work(timetable, { closed, buffers, tell }) {
  const turn = (ms) => new Promise((next) => { setTimeout(next, ms) })
  for (const [name, draw] of piecesOf(timetable)) {
    const piece = draw(RATE)
    for (let until = performance.now() + 6; ;) {
      const { done, value } = piece.next()
      if (done) { const buffer = new AudioBuffer({ numberOfChannels: 2, length: value.left.length, sampleRate: RATE }); buffer.copyToChannel(value.left, 0); buffer.copyToChannel(value.right, 1); buffers.set(name, buffer); tell(name); break }
      if (performance.now() > until) { await turn(0); if (closed()) return null; until = performance.now() + 6 }
    }
    await turn(0)
    if (closed()) return null
  }
  return buffers
}

/**
 * ctx: an AudioContext made in the press that began it. sounds: what makeSounds gave. second(): where the clock is, for sounds that
 * are ready in the middle.
 */
export function createSound({ timetable, sounds, ctx, second }) {
  const out = ctx.createGain(), edge = ctx.createDynamicsCompressor()
  edge.threshold.value = -3; edge.ratio.value = 20; edge.knee.value = 0; edge.attack.value = 0.002; edge.release.value = 0.12
  out.connect(edge).connect(ctx.destination)
  let sources = [], leaving = [], wanted = false, asked = 0 /* the turn that waits for the card */, on = true, closed = false, began = null /* the card's time of the presentation's second 0 */, turn = 0
  const end = (all) => all.forEach((source) => { try { source.stop() } catch { /* it was over */ } source.disconnect() })
  const stop = () => { end(sources); end(leaving); sources = []; leaving = []; began = null }
  const unheard = (error) => { console.warn('The sound of this presentation could not be played:', error?.message || error) }
  const { buffers } = sounds, begin = (at) => { from(at).catch(unheard) }
  async function from(at) {
    const mine = ++turn
    stop()
    if (!buffers.size || !on || !wanted || closed) return
    if (ctx.state !== 'running') { asked = mine; await ctx.resume().catch(() => {}); if (asked === mine) asked = 0 }
    if (mine !== turn || !wanted || closed || ctx.state !== 'running') return
    // (a card that was slow to wake begins where the picture is by then, or the picture had to go back to it; else nothing is left out)
    const here = second(), start = at === null || here - at > SLOW ? here : at, when = ctx.currentTime + SOON
    out.gain.cancelScheduledValues(0); out.gain.setValueAtTime(0, ctx.currentTime); out.gain.setValueAtTime(0, when); out.gain.linearRampToValueAtTime(1, when + 0.02)
    // (what is heard first is a little further on: the picture has gone on meanwhile, and is not asked to wait)
    sources = schedule(ctx, out, timetable, buffers, start + SOON, when)
    began = when - start - SOON
  }
  sounds.each((name) => {
    if (closed || !wanted || !on || asked) return // (whoever waits for the card takes all there is by then)
    if (began === null) { begin(null); return }
    const when = ctx.currentTime + SOON
    sources.push(...schedule(ctx, out, timetable, buffers, when - began, when, name))
  })
  sounds.done.catch(unheard)
  return {
    /** From this second on; at once if it is ready, else from wherever the clock is by then. */
    play(at) { wanted = true; begin(at) },
    hold() {
      wanted = false; turn += 1
      if (!sources.length) return
      out.gain.cancelScheduledValues(0); out.gain.setTargetAtTime(0, ctx.currentTime, 0.008)
      const old = leaving = sources; sources = []; began = null
      setTimeout(() => { if (leaving === old) { end(old); leaving = [] } }, 60)
    },
    turn(to) { on = to; if (!on) { turn += 1; stop() } else if (wanted) begin(null) },
    get on() { return on },
    /** For the clock: the second that is heard at a page time, or null. */
    heard(ms) { if (began === null) return null; const at = heardAt(ctx, ms); return at === null || at < began ? null : at - began },
    destroy() { closed = true; turn += 1; stop(); void ctx.close().catch(() => {}) },
  }
}
