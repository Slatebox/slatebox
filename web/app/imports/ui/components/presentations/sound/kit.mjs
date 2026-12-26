// The small parts every effect is made of, on the browser's own sound engine: air (noise that follows a curve), a tone, a
// puff, the room they stand in, and a volume that knows where it is. No file is fetched.
import { dice, gainOf } from './voices.mjs'

const curve = (f, n = 64) => Float32Array.from({ length: n }, (_, i) => f(i / (n - 1)))

/**
 * A volume (or any one number of the sound engine) that moves in straight lines and can be asked where it is, at any
 * time. That is what lets a planned change be taken back half way without a click: Firefox has no cancelAndHold.
 */
export class Level {
  constructor(param, value = 0) { this.param = param; this.points = [[0, value]]; param.setValueAtTime(value, 0) }
  at(t) {
    const { points } = this
    let k = points.length - 1
    while (k > 0 && points[k][0] > t) k -= 1
    const [t0, v0] = points[k], after = points[k + 1]
    return after ? v0 + ((after[1] - v0) * (t - t0)) / (after[0] - t0) : v0
  }
  /** Forgets everything planned after `t`, and stays where it is then. */
  hold(t) {
    const value = this.at(t)
    this.param.cancelScheduledValues(t)
    this.points = this.points.filter(([when]) => when < t)
    if (!this.points.length) { this.points.push([t, value]); this.param.setValueAtTime(value, t) } else { this.points.push([t, value]); this.param.linearRampToValueAtTime(value, t) }
    return this
  }
  /** Forgets all but the next thing planned after `t`, which is there by `by`: a sound that is still coming in goes on coming in. */
  keep(t, by) {
    const onward = this.points.find(([when]) => when > t)
    this.hold(t)
    return onward ? this.go(onward[1], t, Math.min(onward[0], by)) : this
  }
  /** Stays as it is until `from`, then goes to `value`, there at `to`. In order of time. */
  go(value, from, to) {
    const [last, was] = this.points.at(-1), start = Math.max(last, from), end = Math.max(start + 0.002, to)
    if (start > last) { this.param.linearRampToValueAtTime(was, start); this.points.push([start, was]) }
    this.param.linearRampToValueAtTime(value, end)
    this.points.push([end, value])
    return this
  }
}

/**
 * Two seconds of soft noise, the two sides not alike, and a small bright room. Made once for a sound engine.
 * short: how long everything lasts against how it was written: under 1, what is struck dies away sooner and air keeps closer
 * to the camera's fastest moment. room: { fall: how fast it dies away, level, dull: 0..1, how much of the top it keeps }
 */
export function makeKit(ctx, seed = 7, { short = 1, room: { fall = 5.2, level = 0.09, dull: keeps = 0.75 } = {} } = {}) {
  const { sampleRate: rate } = ctx, random = dice(seed), noise = ctx.createBuffer(2, rate * 2, rate), echo = ctx.createBuffer(2, Math.round(rate * 1.3), rate)
  for (let side = 0; side < 2; side += 1) {
    const d = noise.getChannelData(side), e = echo.getChannelData(side)
    let [b0, b1, b2] = [0, 0, 0]
    for (let i = 0; i < d.length; i += 1) { const w = random() * 2 - 1; b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.12 }
    let dull = 0
    for (let i = 0; i < e.length; i += 1) { const t = i / rate; dull += (random() * 2 - 1 - dull) * (keeps * Math.exp(-2.2 * t) + 0.08); e[i] = t < 0.009 ? 0 : dull * Math.exp((-fall / short) * t) * level }
  }
  return { ctx, noise, echo, short }
}

/** Noise (or another buffer that goes round, `from`) whose loudness and brightness follow `shape` (0 to 1 over its time), from one side to the other. */
export function air({ ctx, noise, short = 1 }, out, at, seconds, { level, low = 220, octaves = 2, q = 0.8, shape, pan = [0, 0], bend = 1.2, start = 0, from = noise }) {
  const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain(), side = ctx.createStereoPanner()
  source.buffer = from; source.loop = true; filter.type = 'bandpass'; filter.Q.value = q
  filter.frequency.setValueCurveAtTime(curve((u) => low * 2 ** (octaves * shape(u))), at, seconds)
  gain.gain.value = 0; gain.gain.setValueCurveAtTime(curve((u) => gainOf(level) * shape(u) ** (bend / short)), at, seconds)
  side.pan.setValueCurveAtTime(curve((u) => pan[0] + (pan[1] - pan[0]) * u, 8), at, seconds)
  source.connect(filter).connect(gain).connect(side).connect(out)
  source.start(at, start % 1.5); source.stop(at + seconds + 0.02)
}
/**
 * A note of the air itself: it swells with `shape` and glides from one pitch to another. `follows`: it goes to the other pitch
 * where the camera is fastest and comes back, as a tape does. `pan`: one place, or [from, to]. `cut`: how much over the note is heard; `sweep`: so many octaves more at the fastest.
 */
export function voice({ ctx, short = 1 }, out, at, seconds, { from, to, level, shape, bend = 1.4, pan = 0, type = 'triangle', cut = 2.2, follows = false, sweep = 0 }) {
  const source = ctx.createOscillator(), dull = ctx.createBiquadFilter(), gain = ctx.createGain(), side = ctx.createStereoPanner()
  const most = Math.max(from, to) * cut
  source.type = type; dull.type = 'lowpass'; dull.frequency.value = most; dull.Q.value = 0.3
  if (sweep) dull.frequency.setValueCurveAtTime(curve((u) => most * 2 ** (sweep * shape(u))), at, seconds)
  source.frequency.setValueCurveAtTime(curve((u) => from * (to / from) ** (follows ? shape(u) : u * u * (3 - 2 * u))), at, seconds)
  gain.gain.value = 0; gain.gain.setValueCurveAtTime(curve((u) => gainOf(level) * shape(u) ** (bend / short)), at, seconds)
  if (Array.isArray(pan)) side.pan.setValueCurveAtTime(curve((u) => pan[0] + (pan[1] - pan[0]) * u, 8), at, seconds); else side.pan.value = pan
  source.connect(dull).connect(gain).connect(side).connect(out); source.start(at); source.stop(at + seconds + 0.02)
}
/** A note that is struck and dies away. */
export function tone({ ctx, short = 1 }, out, at, { hz, to = hz, seconds: long, level, attack = 0.004, type = 'sine', pan = 0 }) {
  const source = ctx.createOscillator(), gain = ctx.createGain(), side = ctx.createStereoPanner(), seconds = long * short
  source.type = type; source.frequency.setValueAtTime(hz, at); if (to !== hz) source.frequency.exponentialRampToValueAtTime(to, at + seconds * 0.5)
  gain.gain.setValueAtTime(0, at); gain.gain.linearRampToValueAtTime(gainOf(level), at + attack); gain.gain.setTargetAtTime(0, at + attack, seconds / 4.6)
  side.pan.value = pan
  source.connect(gain).connect(side).connect(out); source.start(at); source.stop(at + attack + seconds * 1.7)
}
/** A knock, a tick, a hand on paper: a moment of noise. */
export function puff({ ctx, noise, short = 1 }, out, at, { hz, seconds: long, level, q = 1, type = 'bandpass', pan = 0, start = 0, attack = 0.003 }) {
  const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain(), side = ctx.createStereoPanner(), seconds = long * short
  source.buffer = noise; filter.type = type; filter.frequency.value = hz; filter.Q.value = q
  gain.gain.setValueAtTime(0, at); gain.gain.linearRampToValueAtTime(gainOf(level), at + attack); gain.gain.setTargetAtTime(0, at + attack, seconds / 4.6)
  side.pan.value = pan
  source.connect(filter).connect(gain).connect(side).connect(out); source.start(at, start % 1.5); source.stop(at + attack + seconds * 1.9 + 0.007)
}
