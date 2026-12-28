// More instruments, for the scores in this folder: strings that are plucked, bars and tongues that are struck, a small organ, a
// double bass, and a few things to tap. As in voices.mjs they are worked out sample by sample from sines and noise: nothing is
// recorded and nothing is fetched but this code, and that only together with a score that plays them.
//
// A player of notes is (rate, random, midi, touch, seconds) → a mono voice, one of a held chord (rate, random, midi, seconds, { rise,
// fall, bright }), and one of the beat (rate, random, touch). All are soft to begin with: nothing here is ever hard.
import { edges, hertz, hiss, ring, warmth } from '../voices.mjs'

const empty = (rate, seconds) => new Float32Array(Math.round(seconds * rate))
/** Its loudest moments are rounded off, as a string and a hall do: the note is heard, not the blow. */
const soft = (voice, much) => { for (let n = 0; n < voice.length; n += 1) voice[n] = Math.tanh(voice[n] * much) / much; return voice }
/** A string: every partial dies the sooner the higher it is, and those that have a rest where it is plucked are missing. */
function string(rate, random, midi, touch, seconds, { fall, tone, place, thumb }) {
  const hz = hertz(midi), voice = empty(rate, seconds), long = fall * Math.sqrt(196 / Math.max(98, hz))
  for (let n = 1; n <= 12; n += 1) {
    const level = (0.62 * touch ** 0.9 * Math.abs(Math.sin(Math.PI * n * place))) / n ** (tone - 0.5 * touch)
    ring(voice, rate, hz * n * Math.sqrt(1 + 0.00006 * n * n) * (1 + (random() - 0.5) * 0.0006), level, long / (1 + 0.32 * (n - 1)), 1.9 * n * n)
  }
  hiss(voice.subarray(0, Math.round(0.03 * rate)), rate, random, { hz: thumb, q: 0.8, level: 0.1 * touch, fall: 0.022 })
  return edges(soft(voice, 1.6), rate, 0.0035, Math.min(0.3, seconds * 0.35))
}
/** A small plucked string, close and round. */
export const pluck = (rate, random, midi, touch, seconds = 1.6) => string(rate, random, midi, touch, seconds, { fall: 1.5, tone: 1.75, place: 0.27, thumb: 900 })
/** A guitar with nylon strings: darker, and it sings longer. */
export const nylon = (rate, random, midi, touch, seconds = 1.9) => string(rate, random, midi, touch, seconds, { fall: 2.5, tone: 2.05, place: 0.19, thumb: 520 })

/** A bar or a tongue that is struck: [how many times its note, level, seconds]. */
function struck(rate, random, midi, seconds, touch, partials, knock) {
  const hz = hertz(midi), voice = empty(rate, seconds), long = Math.sqrt(262 / Math.max(110, hz))
  for (const [n, level, fall] of partials) ring(voice, rate, hz * n, level * touch, fall * long, 0.4)
  if (knock) hiss(voice.subarray(0, Math.round(0.025 * rate)), rate, random, { hz: knock, q: 0.9, level: 0.16 * touch, fall: 0.018 })
  return edges(soft(voice, 2), rate, 0.0025, Math.min(0.25, seconds * 0.35))
}
/** Wooden bars and soft mallets. */
export const marimba = (rate, random, midi, touch, seconds = 1.3) => struck(rate, random, midi, seconds, touch, [[1, 0.62, 1.05], [3.94, 0.1 * touch, 0.3], [9.6, 0.03 * touch, 0.08]], 780)
/** Thin metal tongues over a box, with a little buzz as each is let go. */
export function kalimba(rate, random, midi, touch, seconds = 1.7) {
  const voice = struck(rate, random, midi, seconds, touch, [[1, 0.56, 1.5], [2.01, 0.07, 0.7], [5.42, 0.06 * touch, 0.22], [11.1, 0.012 * touch, 0.07]], 1500)
  hiss(voice.subarray(0, Math.round(0.09 * rate)), rate, random, { hz: hertz(midi) * 7.2, q: 5, level: 0.05 * touch, fall: 0.08 })
  return voice
}
/** Metal bars that go round slowly in the air: they ring long, and come and go a little. */
export function vibes(rate, random, midi, touch, seconds = 2.5) {
  const voice = struck(rate, random, midi, seconds, touch, [[1, 0.52, 3.4], [4.0, 0.08 * touch, 1.1], [10.2, 0.014 * touch, 0.12]], 0), turn = (2 * Math.PI * 3.6) / rate, from = random() * 6.28
  for (let n = 0; n < voice.length; n += 1) voice[n] *= 0.86 + 0.14 * Math.cos(from + turn * n)
  return voice
}

/** A small organ, breathed more than pressed: it swells as slowly as it is told, and two reeds of it are never quite together. */
export function reed(rate, random, midi, seconds, { rise = 1, fall = 0.9, bright = 0.4 } = {}) {
  const hz = hertz(midi), voice = empty(rate, seconds)
  for (let n = 1; n <= 8; n += 1) {
    if (hz * n > 4200) break
    const level = ((n % 2 ? 0.2 : 0.09) * (n === 1 ? 1.1 : 1)) / n ** (1.7 - bright)
    // (1e9 seconds: it does not die away by itself)
    ring(voice, rate, hz * n * (1 + (random() - 0.5) * 0.0012), level, 1e9, random() * 6.28)
    ring(voice, rate, hz * n * 1.0023, level * 0.6, 1e9, random() * 6.28)
  }
  return edges(voice, rate, rise, fall)
}
/** The organ over a warm chord. */
export function choir(rate, random, midi, seconds, how) {
  const one = reed(rate, random, midi, seconds, how), two = warmth(rate, random, midi, seconds, how)
  for (let n = 0; n < one.length; n += 1) one[n] = 0.6 * one[n] + 0.75 * two[n]
  return one
}
/** A short round tone, like a small machine that means well: on for a moment, and off without an edge. */
export function blip(rate, random, midi, touch, seconds = 0.5) {
  const hz = hertz(midi), voice = empty(rate, Math.min(seconds, 0.5)), on = 0.08
  for (const [n, level] of [[1, 0.5], [2, 0.05], [3, 0.12], [5, 0.035 * touch]]) if (hz * n < 5200) ring(voice, rate, hz * n, level * touch, 1e9, 0)
  for (let n = 0; n < voice.length; n += 1) { const t = n / rate; if (t > on) voice[n] *= Math.exp(-(t - on) / 0.05) }
  return edges(voice, rate, 0.006, 0.1)
}

/** A double bass that is plucked: the finger, then the note, which opens and is soon gone. */
export function upright(rate, random, midi, seconds, touch = 1) {
  const hz = hertz(midi), voice = empty(rate, seconds), body = 0.9 + 0.5 * Math.sqrt(41 / hz)
  ;[[1, 0.6, 1.5], [2, 0.36, 0.95], [3, 0.2, 0.62], [4, 0.1, 0.42], [5, 0.055, 0.3], [7, 0.025, 0.18]].forEach(([n, level, fall]) => ring(voice, rate, hz * n * (1 + 0.0002 * n), level * touch, fall * body, n % 2 ? 0 : 0.7))
  hiss(voice.subarray(0, Math.round(0.05 * rate)), rate, random, { hz: 620, q: 1.1, level: 0.13 * touch, fall: 0.035 })
  return edges(soft(voice, 2.4), rate, 0.004, 0.09)
}

/** A stick laid on the rim: small, dry and wooden. */
export function rim(rate, random, touch = 1) {
  const voice = empty(rate, 0.16)
  for (const [hz, level, fall] of [[430, 0.3, 0.09], [815, 0.24, 0.06], [1720, 0.12, 0.035]]) ring(voice, rate, hz, level * touch, fall)
  hiss(voice.subarray(0, Math.round(0.012 * rate)), rate, random, { hz: 2300, q: 0.8, level: 0.3 * touch, fall: 0.01 })
  return edges(voice, rate, 0.0012, 0.04)
}
/** A small drum under the flat of a hand. */
export function hand(rate, random, touch = 1) {
  const voice = empty(rate, 0.4)
  let turn = 0
  for (let n = 0; n < voice.length; n += 1) { const t = n / rate; turn += (2 * Math.PI * (112 + 46 * Math.exp(-t / 0.03))) / rate; voice[n] = Math.sin(turn) * 0.62 * touch * Math.exp(-t / 0.085) }
  ring(voice, rate, 236, 0.13 * touch, 0.16)
  hiss(voice.subarray(0, Math.round(0.04 * rate)), rate, random, { hz: 780, q: 0.6, level: 0.24 * touch, fall: 0.03 })
  return edges(voice, rate, 0.0016, 0.08)
}
/** One dry tick, as a relay makes it. */
export function tick(rate, random, touch = 1) {
  const voice = empty(rate, 0.04)
  hiss(voice, rate, random, { hz: 3900, q: 1.6, level: 0.36 * touch, fall: 0.02 })
  ring(voice, rate, 2150, 0.05 * touch, 0.018)
  return edges(voice, rate, 0.001, 0.012)
}
/** A big soft drum far below, more felt than struck. */
export const deep = (hz) => (rate, random, touch = 1) => {
  const voice = empty(rate, 0.9)
  let turn = 0
  for (let n = 0; n < voice.length; n += 1) { const t = n / rate; turn += (2 * Math.PI * (hz + 34 * Math.exp(-t / 0.05))) / rate; voice[n] = Math.sin(turn) * 0.85 * touch * Math.exp(-t / 0.2) }
  hiss(voice.subarray(0, Math.round(0.05 * rate)), rate, random, { hz: 420, q: 0.7, level: 0.16 * touch, fall: 0.04 })
  return edges(voice, rate, 0.006, 0.15)
}
/** Somebody's player for the tune, which is told no length: `seconds` is what it rings for. */
export const rung = (voice, seconds) => (rate, random, midi, touch) => voice(rate, random, midi, touch, seconds)
