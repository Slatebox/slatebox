// The instruments of our own score, worked out sample by sample: soft keys, a warm chord, a bass, a small kit and a glass
// bell, and the room they stand in. Plain arithmetic on arrays, so a score sounds the same on every machine, needs no
// file, and can be checked without a browser. Each `yield` is a place to stop: the page gets its turn between two notes.
// More of them, for the scores that are fetched by themselves, are in scores/instruments.mjs.

export const hertz = (midi) => 440 * 2 ** ((midi - 69) / 12)
export const gainOf = (db) => 10 ** (db / 20)
/** Seconds of near silence between something that rises and the landing it leads to. */
export const HUSH = 0.06
/** The same numbers every time for the same seed, 0 to 1. */
export function dice(seed = 1) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296 } }

/**
 * What the instruments write on: left and right, and what of each goes into the room. A loop wraps round: what rings
 * past its end is there at its beginning, so it can go round without a seam.
 */
export function sheet(rate, seconds, { loop = false } = {}) {
  const size = Math.round(rate * seconds)
  const [left, right, sendLeft, sendRight] = [0, 0, 0, 0].map(() => new Float32Array(size))
  return {
    rate, size, loop, left, right, sendLeft, sendRight,
    /** A mono voice from second `at`, `pan` -1 to 1, `room` of it to the room. */
    put(voice, at, pan = 0, room = 0.25) {
      const turn = ((pan + 1) * Math.PI) / 4, l = Math.cos(turn) * Math.SQRT2 * 0.8, r = Math.sin(turn) * Math.SQRT2 * 0.8
      let i = Math.round(at * rate)
      if (loop) i = ((i % size) + size) % size
      for (let n = 0; n < voice.length; n += 1, i += 1) {
        if (i >= size) { if (!loop) return; i = 0 }
        if (i < 0) continue
        const v = voice[n]
        left[i] += v * l; right[i] += v * r
        sendLeft[i] += v * l * room; sendRight[i] += v * r * room
      }
    },
  }
}

/** A sine that dies away, added to a voice: two products a sample. `fall`: seconds until it is 60 dB down. */
export function ring(voice, rate, hz, level, fall, phase = 0) {
  if (hz > rate * 0.45) return
  const w = (2 * Math.PI * hz) / rate, r = 10 ** (-3 / (fall * rate)), a = 2 * r * Math.cos(w), b = r * r
  let y1 = level * Math.sin(phase - w) / r, y2 = level * Math.sin(phase - 2 * w) / b
  for (let n = 0; n < voice.length; n += 1) { const y = a * y1 - b * y2; voice[n] += y; y2 = y1; y1 = y }
}
/** In and out without a click. */
export function edges(voice, rate, rise, fall) {
  const a = Math.min(voice.length, Math.round(rise * rate)), b = Math.min(voice.length, Math.round(fall * rate))
  for (let n = 0; n < a; n += 1) voice[n] *= 0.5 - 0.5 * Math.cos((Math.PI * n) / a)
  for (let n = 0; n < b; n += 1) voice[voice.length - 1 - n] *= 0.5 - 0.5 * Math.cos((Math.PI * n) / b)
  return voice
}
/** Noise through one resonant filter: 'low', 'band' or 'high'. */
export function hiss(voice, rate, random, { hz, q = 0.7, type = 'band', level, fall }) {
  const w = (2 * Math.PI * Math.min(hz, rate * 0.45)) / rate, s = Math.sin(w) / (2 * q), c = Math.cos(w), a0 = 1 + s
  const [b0, b1, b2] = (type === 'low' ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : type === 'high' ? [(1 + c) / 2, -1 - c, (1 + c) / 2] : [s, 0, -s]).map((v) => v / a0)
  const a1 = (-2 * c) / a0, a2 = (1 - s) / a0, r = 10 ** (-3 / (fall * rate))
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0, e = level
  for (let n = 0; n < voice.length; n += 1) {
    const x = random() * 2 - 1, y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
    x2 = x1; x1 = x; y2 = y1; y1 = y
    voice[n] += y * e; e *= r
  }
}

/** Soft keys: a felt hammer on two strings that are not quite the same. `touch` 0 to 1: harder is brighter, not only louder. */
export function keys(rate, random, midi, touch, seconds) {
  const hz = hertz(midi), voice = new Float32Array(Math.round(seconds * rate)), body = 4.2 * Math.sqrt(220 / Math.max(110, hz)), dull = 2.5 - 1.1 * touch
  for (let n = 1; n <= 9; n += 1) {
    const at = hz * n * Math.sqrt(1 + 0.00035 * n * n), level = (0.5 * touch ** 0.8 * (n === 2 ? 0.8 : 1)) / n ** dull, fall = body / (1 + 0.42 * (n - 1))
    ring(voice, rate, at * 0.99982, level * 0.6, fall, random() * 6.28)
    ring(voice, rate, at * 1.00021, level * 0.4, fall * 1.3, random() * 6.28)
  }
  hiss(voice.subarray(0, Math.round(0.05 * rate)), rate, random, { hz: 420 + 500 * touch, q: 0.6, level: 0.09 * touch, fall: 0.05 })
  return edges(voice, rate, 0.007, Math.min(0.35, seconds * 0.4))
}

/** One voice of a warm chord that is held: a few partials, each breathing on its own. */
export function warmth(rate, random, midi, seconds, { rise = 0.7, fall = 0.9, bright = 0.5 } = {}) {
  const hz = hertz(midi), size = Math.round(seconds * rate), voice = new Float32Array(size)
  for (let n = 1; n <= 7; n += 1) {
    const at = hz * n * (1 + (random() - 0.5) * 0.004)
    if (at > 5000) break
    const w = (2 * Math.PI * at) / rate, a = 2 * Math.cos(w), level = 0.3 / n ** (2.3 - bright), slow = (2 * Math.PI * (0.11 + 0.23 * random())) / rate, start = random() * 6.28, from = random() * 6.28
    let y1 = Math.sin(from - w), y2 = Math.sin(from - 2 * w)
    // the breathing is slow: worked out every 64 samples and drawn straight between
    let depth = 1 + 0.3 * Math.sin(start), step = 0
    for (let k = 0; k < size; k += 1) {
      if (k % 64 === 0) { const to = 1 + 0.3 * Math.sin(start + slow * (k + 64)); step = (to - depth) / 64 }
      depth += step
      const y = a * y1 - y2
      voice[k] += y * level * depth; y2 = y1; y1 = y
    }
  }
  return edges(voice, rate, rise, fall)
}

/** A round bass, with enough above it for a laptop to play. */
export function low(rate, random, midi, seconds, touch = 1) {
  const hz = hertz(midi), voice = new Float32Array(Math.round(seconds * rate))
  ;[[1, 0.62, 2.4], [2, 0.3, 1.3], [3, 0.14, 0.8], [4, 0.05, 0.45], [5, 0.03, 0.3]].forEach(([n, level, fall]) => ring(voice, rate, hz * n, level * touch, fall))
  for (let n = 0; n < voice.length; n += 1) voice[n] = Math.tanh(voice[n] * 1.5) / 1.5
  return edges(voice, rate, 0.006, 0.07)
}

/** A soft low drum: it falls to its note at once, with a knock that says when. */
export function thud(rate, random, { hz = 49, from = 128, seconds = 0.42, knock = 1, level = 0.9 } = {}) {
  const voice = new Float32Array(Math.round(seconds * rate))
  let turn = 0
  for (let n = 0; n < voice.length; n += 1) {
    const t = n / rate
    turn += (2 * Math.PI * (hz + (from - hz) * Math.exp(-t / 0.028))) / rate
    voice[n] = Math.sin(turn) * level * Math.exp((-t * 6.2) / seconds)
  }
  hiss(voice.subarray(0, Math.round(0.03 * rate)), rate, random, { hz: 1500, q: 0.7, level: 0.42 * knock, fall: 0.022 })
  return edges(voice, rate, 0.0012, 0.05)
}
/** Three quick brushes that make one: soft, on two and four. */
export function brush(rate, random, touch = 1) {
  const voice = new Float32Array(Math.round(0.26 * rate))
  ;[[0, 0.5], [0.011, 0.6], [0.023, 1]].forEach(([at, much], k) => hiss(voice.subarray(Math.round(at * rate)), rate, random, { hz: 1750, q: 0.9, level: 0.5 * touch * much, fall: k < 2 ? 0.03 : 0.17 }))
  ring(voice, rate, 196, 0.12 * touch, 0.12)
  return edges(voice, rate, 0.001, 0.05)
}
/** A grain of a shaker. */
export function grain(rate, random, touch = 1) {
  const voice = new Float32Array(Math.round(0.075 * rate))
  hiss(voice, rate, random, { hz: 6800, q: 0.75, level: 0.3 * touch, fall: 0.075 })
  return edges(voice, rate, 0.007, 0.02)
}
/** Glass and wood: a small bar, struck softly. */
export function glass(rate, random, midi, touch = 1) {
  const hz = hertz(midi), voice = new Float32Array(Math.round(1.5 * rate))
  ;[[1, 0.42, 1.5], [2.003, 0.1, 0.9], [3.93, 0.075, 0.32], [9.2, 0.02, 0.09]].forEach(([n, level, fall]) => ring(voice, rate, hz * n, level * touch, fall * Math.sqrt(880 / hz)))
  return edges(voice, rate, 0.003, 0.2)
}
/** A chord that comes toward you: quiet and dark at first, bright at its last moment, and then it is over. */
export function swell(rate, random, midi, seconds) {
  const hz = hertz(midi), size = Math.round(seconds * rate), voice = new Float32Array(size)
  for (let n = 1; n <= 6; n += 1) {
    const w = (2 * Math.PI * hz * n * (1 + (random() - 0.5) * 0.003)) / rate, a = 2 * Math.cos(w), from = random() * 6.28
    let y1 = Math.sin(from - w), y2 = Math.sin(from - 2 * w), e = (0.34 / n ** 1.5) * 10 ** (-(1.5 + 0.35 * n))
    const up = 10 ** ((1.5 + 0.35 * n) / size)
    for (let k = 0; k < size; k += 1) { const y = a * y1 - y2; voice[k] += y * e; e *= up; y2 = y1; y1 = y }
  }
  return edges(voice, rate, 0.05, 0.02)
}
/** Air that opens the same way. */
export function draft(rate, random, seconds, level = 0.1) {
  const size = Math.round(seconds * rate), voice = new Float32Array(size)
  let one = 0, two = 0, last = 0
  for (let k = 0; k < size; k += 1) {
    const u = k / size, wide = 0.05 + 0.4 * u * u
    one += (random() * 2 - 1 - one) * wide; two += (one - two) * wide
    // its low part is taken away: it is breath, not wind
    const y = two - last; last += y * 0.03
    voice[k] = y * level * 10 ** (-1.9 * (1 - u))
  }
  return edges(voice, rate, 0.1, 0.02)
}

const LINES = [1433, 1601, 1867, 2053, 2251, 2399, 2617, 2797]
/**
 * The room: eight echoes that feed each other, duller each time round. Adds what it makes of the sheet's sends to left
 * and right. `long`: seconds until 60 dB down.
 */
export function* room(page, { long = 2.2, level = 0.5, dull = 0.35, wait = 0.018 } = {}) {
  const { rate, size, loop, left, right, sendLeft, sendRight } = page, k = rate / 44100
  const lines = LINES.map((n) => new Float32Array(Math.round(n * k))), at = lines.map(() => 0), keep = lines.map(() => 0), hold = lines.map((line) => 10 ** ((-3 * line.length) / (long * rate)))
  const early = Math.round(wait * rate), out = new Float64Array(8)
  // a loop is gone through twice: the second time round its own end is still in the room
  for (let pass = loop ? 0 : 1; pass < 2; pass += 1) for (let i = 0; i < size; i += 1) {
    if (i % 16384 === 16383) yield
    const j = i - early, from = j >= 0 ? j : loop ? j + size : -1, l = from < 0 ? 0 : sendLeft[from], r = from < 0 ? 0 : sendRight[from]
    let sum = 0
    for (let n = 0; n < 8; n += 1) { const v = lines[n][at[n]]; keep[n] += (v - keep[n]) * (1 - dull); out[n] = keep[n] * hold[n]; sum += out[n] }
    sum *= 0.25
    for (let n = 0; n < 8; n += 1) { lines[n][at[n]] = out[n] - sum + (n % 2 ? r : l) * 0.5; if (++at[n] === lines[n].length) at[n] = 0 }
    if (pass) { left[i] += (out[0] + out[2] - out[4] + out[6]) * level; right[i] += (out[1] - out[3] + out[5] + out[7]) * level }
  }
}
