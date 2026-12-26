// What a finished piece of music is made of, measured from its sound and never taken from what was ordered: how fast it is,
// where its first beat falls, how loud each bar is and which notes are in it, where its parts begin, and how it closes. The
// player and a film are cut at these bars (ui/components/presentations/sound/song.mjs). Pure: numbers in, numbers out. A
// generator, so that a server can answer others in between (service.mjs): each `yield` is a moment to do so.
//
//   measure({ left, right, rate }, { bpm, sections: [{ kind, bars }] }) → { ok: true, track } | { ok: false, why }
//   why: 'silent' | 'length' | 'beat' | 'parts' | 'voice'
//   track: { bpm, beat, first (s), bars, loud (LUFS), peak, sections: [{ kind, from (bar), bars }], levels, chroma, beats (dB, four to a bar), close (bar) }
import { spectrum } from './fft.mjs'

/** A piece shorter or longer than this, in seconds, is not kept. */
export const LENGTHS = Object.freeze([40, 300])
const WINDOW = 1024, HOP = 128
/** A stroke is seen in the spectrum this much, in seconds, before it is in the middle of its window. Measured with clicks. */
const BIAS = 0.0055
/** How much stronger the found beat must be than any moment is, on average. Strokes with no beat at all reach 1.9 at the best guess; the pieces it was made with have 5 and more, and one without any drums 2.3. */
const STEADY = 2.1
/** How far the first beat may be from the start of the sound, in seconds. */
const EARLY = -0.2, LATEST = 0.65

function* onsets(mono) {
  const frames = Math.floor((mono.length - WINDOW) / HOP), rise = new Float64Array(frames), half = WINDOW / 2
  let was = new Float32Array(half), now = new Float32Array(half)
  const lines = new Float32Array(half)
  for (let k = 0; k < frames; k += 1) {
    spectrum(mono, k * HOP, WINDOW, lines)
    let sum = 0
    for (let i = 1; i < half; i += 1) { now[i] = Math.log1p(200 * lines[i]); const d = now[i] - was[i]; if (d > 0 && k) sum += d }
    rise[k] = sum;
    [was, now] = [now, was]
    if (k % 1500 === 1499) yield
  }
  return rise
}

/** The strongest steady beat within 4% of the ordered one: { bpm, first, strength }. */
function* beatOf(rise, rate, bpm, seconds) {
  const at = (t) => { const k = (t * rate - WINDOW / 2) / HOP, i = Math.floor(k), u = k - i; return (rise[i] || 0) * (1 - u) + (rise[i + 1] || 0) * u }
  const [from, to] = [1, seconds - Math.min(6, seconds / 8)]
  const comb = (gap, first) => { let sum = 0, n = 0; for (let t = first + Math.ceil((from - first) / gap) * gap; t < to; t += gap) { sum += at(t); n += 1 } return sum / n }
  let mean = 0, count = 0
  for (let t = from; t < to; t += 0.01) { mean += at(t); count += 1 }
  mean /= count
  if (!(mean > 0)) return { bpm, first: 0, strength: 0 }
  let best = [0, bpm, 0]
  const search = function* search(a, b, step, fine) { for (let q = a; q <= b + 1e-9; q += step) { const gap = 30 / q; for (let first = 0; first < gap; first += fine) { const s = comb(gap, first); if (s > best[0]) best = [s, q, first] } yield } }
  yield* search(bpm * 0.96, bpm * 1.04, 0.1, 0.006)
  const near = best[1]
  yield* search(near - 0.12, near + 0.12, 0.01, 0.002)
  // which of the two eighths is the beat: more is struck on it, and it is the one nearer to the start
  const beat = 60 / best[1], half = beat / 2, gridAt = best[2] + BIAS
  const found = [], strengths = []
  for (let first = gridAt - 2 * half; first <= LATEST; first += half) if (first >= EARLY) { found.push(first); strengths.push(comb(beat, first - BIAS)) }
  let pick = found.reduce((near_, _, k) => (Math.abs(found[k]) < Math.abs(found[near_]) ? k : near_), 0)
  // a start that is not on the beat (somebody plays in) has to be clearly weaker than the other one to be left
  found.forEach((first, k) => { if (strengths[k] > strengths[pick] * 1.6 && Math.abs(first - found[pick]) < beat * 0.75) pick = k })
  return { bpm: best[1], first: found[pick], strength: best[0] / mean }
}

/** Loudness as people hear it (ITU-R BS.1770, the gated whole), and the highest sample in dB. */
export function* loudnessOf({ left, right, rate }) {
  const k = Math.tan((Math.PI * 1681.974450955533) / rate), q = 0.7071752369554196, high = 10 ** (3.999843853973347 / 20), mid = high ** 0.4996667741545416, n = 1 + k / q + k * k
  const shelf = [(high + (mid * k) / q + k * k) / n, (2 * (k * k - high)) / n, (high - (mid * k) / q + k * k) / n, (2 * (k * k - 1)) / n, (1 - k / q + k * k) / n]
  const p = Math.tan((Math.PI * 38.13547087602444) / rate), r = 0.5003270373238773, m = 1 + p / r + p * p, pass = [1, -2, 1, (2 * (p * p - 1)) / m, (1 - p / r + p * p) / m]
  const step = Math.round(rate / 10), sums = new Float64Array(Math.floor(left.length / step))
  let peak = 0
  for (const side of [left, right]) {
    let [x1, x2, y1, y2, z1, z2] = [0, 0, 0, 0, 0, 0]
    for (let i = 0; i < sums.length * step; i += 1) {
      const x = side[i], y = shelf[0] * x + shelf[1] * x1 + shelf[2] * x2 - shelf[3] * y1 - shelf[4] * y2, z = pass[0] * y + pass[1] * y1 + pass[2] * y2 - pass[3] * z1 - pass[4] * z2
      x2 = x1; x1 = x; y2 = y1; y1 = y; z2 = z1; z1 = z
      sums[Math.floor(i / step)] += z * z
      const size = x < 0 ? -x : x
      if (size > peak) peak = size
      if (i % 960000 === 959999) yield
    }
  }
  const blocks = []
  for (let i = 0; i + 4 <= sums.length; i += 1) blocks.push((sums[i] + sums[i + 1] + sums[i + 2] + sums[i + 3]) / (4 * step))
  const lufs = (v) => -0.691 + 10 * Math.log10(v + 1e-12), mean = (list) => list.reduce((a, b) => a + b, 0) / (list.length || 1)
  const loud = blocks.filter((v) => lufs(v) > -70), gate = lufs(mean(loud)) - 10
  return { loud: loud.length ? lufs(mean(loud.filter((v) => lufs(v) > gate))) : -120, peak: 20 * Math.log10(peak + 1e-9) }
}

/** Which of the twelve notes are heard in each bar, and how much of the bar is low (drums and bass), in dB. */
function* barsOf(mono, rate, { first, bar, bars }) {
  const SIZE = 8192, lines = new Float32Array(SIZE / 2), out = []
  for (let b = 0; b < bars; b += 1) {
    const notes = new Float64Array(12), from = Math.round((first + b * bar) * rate), long = Math.round(bar * rate), windows = Math.max(2, Math.floor(long / (SIZE / 2)))
    let low = 0, all = 0
    for (let w = 0; w < windows; w += 1) {
      const start = Math.max(0, from + Math.round((w * Math.max(0, long - SIZE)) / (windows - 1)))
      if (start + SIZE > mono.length) break
      spectrum(mono, start, SIZE, lines)
      for (let i = 2; i < SIZE / 2; i += 1) {
        const hz = (i * rate) / SIZE, power = lines[i] ** 2
        all += power
        if (hz < 160) low += power
        if (hz > 110 && hz < 1800 && lines[i] > lines[i - 1] && lines[i] >= (lines[i + 1] ?? 0)) notes[((Math.round(12 * Math.log2(hz / 440)) + 69) % 12 + 12) % 12] += lines[i]
      }
    }
    const size = Math.hypot(...notes) || 1
    out.push({ level: 10 * Math.log10(all / windows + 1e-12), low: 10 * Math.log10(low / windows + 1e-12), notes: Array.from(notes, (v) => Math.round((100 * v) / size) / 100) })
    if (b % 4 === 3) yield
  }
  return out
}

/** Lines that glide together are how a voice speaks; an electric piano, a pad and drums do not do it. → the share of moments with three or more, in percent. */
export function* glides(mono48, rate) {
  // a third of the samples: a voice is under 3.4 kHz
  const by = Math.max(1, Math.round(rate / 16000)), slow = rate / by, size = Math.floor(mono48.length / by), x = new Float32Array(size), keep = 1 - Math.exp((-2 * Math.PI * 6000) / rate)
  let dull = 0, most = 0
  for (let i = 0, j = 0; j < size; j += 1) { let sum = 0; for (let n = 0; n < by; n += 1, i += 1) { dull += keep * (mono48[i] - dull); sum += dull } x[j] = sum / by; most = Math.max(most, Math.abs(x[j])) }
  const frames = Math.floor((size - WINDOW) / 160), lines = new Float32Array(WINDOW / 2), [a, b] = [250, 3400].map((hz) => Math.round((hz * WINDOW) / slow))
  let before = [], many = 0
  for (let n = 0; n < frames; n += 1) {
    spectrum(x, n * 160, WINDOW, lines)
    let top = 0
    for (let k = a; k < b; k += 1) top = Math.max(top, lines[k])
    const least = Math.max(top * 0.08, most * 0.002), now = [], taken = new Set()
    for (let k = a; k < b; k += 1) {
      const v = lines[k]
      if (v <= least || v <= lines[k - 1] || v < lines[k + 1] || v <= 1.6 * Math.min(lines[k - 2], lines[k + 2])) continue
      const [p, q, r] = [lines[k - 1], v, lines[k + 1]].map((u) => Math.log(u + 1e-9)), pitch = 12 * Math.log2(((k + (0.5 * (p - r)) / (p - 2 * q + r)) * slow) / WINDOW)
      let near = null, gap = 0.9
      for (const one of before) { const d = Math.abs(one.at(-1) - pitch); if (d < gap && !taken.has(one)) { gap = d; near = one } }
      if (near) taken.add(near)
      now.push(near ? [...near.slice(-8), pitch] : [pitch])
    }
    const slides = now.filter((one) => one.length === 9).map((one) => { let way = 0; for (let i = 1; i < 9; i += 1) way += Math.sign(one[i] - one[i - 1]); return { by: one[8] - one[0], way: Math.abs(way) } }).filter(({ by: slid, way }) => Math.abs(slid) > 0.45 && Math.abs(slid) < 6 && way >= 6)
    if (slides.some((one) => slides.filter((other) => Math.abs(other.by - one.by) < 0.25 * Math.abs(one.by) + 0.08).length >= 3)) many += 1
    before = now
    if (n % 1500 === 1499) yield
  }
  return frames ? (100 * many) / frames : 0
}
/**
 * Over this share of moments somebody is speaking. The music it was set with has at most 0.35, a spoken voice at the music's
 * own loudness 8.6 and 12 dB under it 3.3. It hears speech. It does not hear every kind of singing: that the maker says the
 * piece is instrumental, and that voices are never asked for, stands before it (service.mjs, music-wish.mjs).
 */
export const SPOKEN = 1.2

const median = (list) => { const sorted = [...list].sort((a, b) => a - b); return sorted.length ? sorted[sorted.length >> 1] : 0 }

export function* measure({ left, right, rate }, order) {
  const seconds = left.length / rate
  if (seconds < LENGTHS[0] || seconds > LENGTHS[1]) return { ok: false, why: 'length' }
  const mono = new Float32Array(left.length)
  for (let i = 0; i < mono.length; i += 1) mono[i] = (left[i] + right[i]) / 2
  yield
  const { loud, peak } = yield* loudnessOf({ left, right, rate })
  if (loud < -45) return { ok: false, why: 'silent' }
  const spoken = yield* glides(mono, rate)
  if (spoken > SPOKEN) return { ok: false, why: 'voice', spoken }
  const rise = yield* onsets(mono), { bpm, first, strength } = yield* beatOf(rise, rate, order.bpm, seconds)
  if (!(strength >= STEADY) || first === undefined) return { ok: false, why: 'beat', strength }
  const beat = 60 / bpm, bar = 4 * beat, bars = Math.floor((seconds - first) / bar + 0.02)
  const all = yield* barsOf(mono, rate, { first, bar, bars })
  // the parts were ordered; where they begin is where the drums and the bass really change, up to a bar away
  const starts = []
  let line = 0
  for (const { kind, bars: long } of order.sections) {
    let from = line
    if (line > 1 && line < bars - 1) {
      const change = (b) => (b > 0 && b < bars ? Math.abs(all[b].low - all[b - 1].low) + 0.5 * Math.abs(all[b].level - all[b - 1].level) : 0)
      from = [line, line - 1, line + 1].reduce((a, b) => (change(b) > change(a) + 2 ? b : a))
    }
    if (from < bars) starts.push({ kind, from })
    line += long
  }
  const sections = starts.map((one, k) => ({ ...one, bars: (starts[k + 1]?.from ?? bars) - one.from }))
  const has = (kind) => sections.find((one) => one.kind === kind && one.bars >= 2)
  // nothing to go round in, or nothing to close with, is a piece that can't be cut
  if (!has('calm') || !(has('full') || has('lift')) || !has('end')) return { ok: false, why: 'parts', sections }
  // the last chord: the last bar that still begins about as loud as the close does
  const close = sections.at(-1), starting = (b) => { let sum = 0; const from = Math.max(0, Math.round((first + b * bar) * rate)), n = Math.round(beat * rate); for (let i = from; i < from + n; i += 1) sum += (mono[i] ?? 0) ** 2; return 10 * Math.log10(sum / n + 1e-12) }
  const levels = Array.from({ length: close.bars }, (_, k) => starting(close.from + k)), usual = median(levels)
  let last = close.bars - 1
  while (last > 0 && levels[last] < usual - 10) last -= 1
  const round = (v, n = 1) => Math.round(v * 10 ** n) / 10 ** n
  return { ok: true, track: { bpm: round(bpm, 3), first: round(first, 4), bars, seconds: round(seconds, 3), loud: round(loud), peak: round(peak), spoken: round(spoken, 2), strength: round(strength, 2), sections, close: close.from + last, beats: Array.from({ length: bars * 4 }, (_, k) => round(starting(k / 4))), levels: all.map(({ level }) => round(level)), low: all.map(({ low }) => round(low)), chroma: all.map(({ notes }) => notes) } }
}
/** All of it at one go. */
export function measured(sound, order) { const work = measure(sound, order); let step = work.next(); while (!step.done) step = work.next(); return step.value }
