// A measured piece of music (measure.mjs), cut into the few parts a presentation goes round in: a calm one for the flat
// drawing, one or two fuller ones for 3D, and its own last bars. Only those are kept. Each part has a moment of what came
// before it and after it, so that parts can run into each other and into themselves without a seam. Pure.
//
//   cutTrack({ left, right, rate }, track) → { left, right, rate, parts, bpm }
//   parts: [{ kind, at (s in the new sound), bars, gain (dB), notes: [12 numbers for each bar] }], and for the close `tail` (s after its last bar)

/** Seconds kept before and after each part. */
export const AROUND = 0.12
/** The most bars of each, and the most seconds the last chord rings on after its bar. */
const MOST = { calm: 8, lift: 8, full: 16 }, END = 4, RINGS = 3
/** How far each part may stay under the fullest one, in dB: a talk goes up gently, it does not jump. And how much is ever added. */
const UNDER = { calm: 6, lift: 2.5, full: 0 }, ADDED = 9

/** How much quieter than usual a beat is, in dB, to be a hole. And how long, in seconds, one bar runs into another that is not its own next. */
const HOLE = 6, LAP = 0.08

const alike = (a, b) => a.reduce((sum, v, k) => sum + v * b[k], 0)
const mean = (list) => 10 * Math.log10(list.reduce((sum, v) => sum + 10 ** (v / 10), 0) / list.length)

/** So much louder or quieter, in dB, may the first bar of a round be than its last: more is heard every time it comes round. */
const EVEN = 3

/**
 * Of a part, the bars that come round best: a multiple of four when there are four, from where the bar after the last is most
 * like the first. And without a step in loudness: a part that begins sparse and has its bass from the fifth bar on goes round
 * in the four bars that are even, not in all eight. `levels`: dB of each bar.
 */
export function roundOf({ from, bars }, most, notes, levels = null) {
  const step = (start, long) => (levels ? Math.abs(levels[start] - levels[start + long - 1]) : 0)
  let least = null
  for (let long = bars >= 4 ? Math.min(most, Math.floor(bars / 4) * 4) : bars; long > 0; long -= 4) {
    let best = null
    for (let start = from; start + long <= from + bars; start += 1) {
      const after = notes[start + long], jump = step(start, long)
      // the bar before the first and the last bar have to be alike too: a loop is heard on both sides of its seam
      const like = (after ? alike(after, notes[start]) : 0.5) + (start > 0 ? alike(notes[start - 1], notes[start + long - 1]) : 0.5) + ((start - from) % 4 ? 0 : 0.05) - Math.max(0, jump - EVEN)
      if (!best || like > best.like + 1e-9) best = { like, jump, from: start, bars: long }
    }
    if (best.jump <= EVEN) return { from: best.from, bars: long }
    if (!least || best.jump < least.jump) least = best
  }
  return { from: least.from, bars: least.bars }
}

/**
 * Music often holds its breath in the bar before something new comes: once, that is lovely; every time a part goes round, it
 * is a hole. For each bar of a fuller part, the bar to take: itself, or, when one of its beats is much quieter than that beat
 * is in the others, the one most like it that has no hole.
 */
export function mended({ from, bars }, { beats, chroma }) {
  const quiet = [0, 1, 2, 3].map((beat) => { const all = Array.from({ length: bars }, (_, k) => beats[(from + k) * 4 + beat]).sort((a, b) => a - b); return all[all.length >> 1] - HOLE })
  const holed = (b) => quiet.some((least, beat) => beats[b * 4 + beat] < least), all = Array.from({ length: bars }, (_, k) => from + k), sound = all.filter((b) => !holed(b))
  return all.map((b) => { if (!holed(b) || !sound.length) return b; const like = (o) => alike(chroma[b], chroma[o]) + ((o - b) % 4 ? 0 : 0.15), best = sound.reduce((a, o) => (like(o) > like(a) ? o : a)); return alike(chroma[b], chroma[best]) > 0.75 ? best : b })
}

export function cutTrack({ left, right, rate }, track) {
  const { bpm, first, sections, chroma, levels, close, bars: whole } = track, bar = 240 / bpm
  const fullest = Math.max(...sections.filter(({ kind }) => kind === 'full' || kind === 'lift').map(({ from, bars }) => mean(levels.slice(from, from + bars))))
  const picked = []
  for (const kind of ['calm', 'lift', 'full']) {
    const one = sections.find((part) => part.kind === kind)
    if (!one) continue
    const cut = roundOf(one, MOST[kind], chroma, levels), is = mean(levels.slice(cut.from, cut.from + cut.bars))
    picked.push({ kind, ...cut, tail: 0, gain: Math.max(-6, Math.min(ADDED, fullest - UNDER[kind] - is)) })
  }
  const end = sections.at(-1), begins = Math.max(end.from, close - END + 1)
  const seconds = left.length / rate, calm = picked.find(({ kind }) => kind === 'calm')
  picked.push({ kind: 'end', from: begins, bars: close - begins + 1, tail: Math.max(0, Math.min(RINGS, seconds - first - (close + 1) * bar)), gain: Math.max(-6, Math.min(ADDED, mean(levels.slice(calm.from, calm.from + calm.bars)) + calm.gain - mean(levels.slice(begins, Math.min(close + 1, whole))))) })
  const size = picked.reduce((sum, { bars, tail }) => sum + Math.ceil((bars * bar + tail + 2 * AROUND) * rate), 0), out = [new Float32Array(size), new Float32Array(size)], parts = []
  let to = 0
  for (const { kind, from, bars, tail, gain } of picked) {
    const long = Math.ceil((bars * bar + tail + 2 * AROUND) * rate), start = Math.round((first + from * bar - AROUND) * rate)
    for (const [k, side] of [left, right].entries()) for (let i = 0; i < long; i += 1) out[k][to + i] = side[start + i] ?? 0
    if (kind === 'lift' || kind === 'full') {
      const lap = Math.round(LAP * rate), size = Math.round(bar * rate)
      mended({ from, bars }, track).forEach((other, n) => {
        const own = from + n
        if (other === own) return
        // from the other bar, both of its lines: it comes in before its first stroke, and leaves before the next bar's
        const here = to + Math.round(AROUND * rate + n * bar * rate), there = Math.round((first + other * bar) * rate)
        for (const [k, side] of [left, right].entries()) for (let i = -lap; i < size; i += 1) {
          const into = i < 0 ? Math.sin(((i + lap) / lap) * (Math.PI / 2)) : i >= size - lap ? Math.cos(((i - size + lap) / lap) * (Math.PI / 2)) : 1, stays = i < 0 ? Math.cos(((i + lap) / lap) * (Math.PI / 2)) : i >= size - lap ? Math.sin(((i - size + lap) / lap) * (Math.PI / 2)) : 0
          out[k][here + i] = out[k][here + i] * stays + (side[there + i] ?? 0) * into
        }
      })
    }
    // where the first beat is in the new sound: what rounding to a sample took is given back
    parts.push({ kind, at: (to + (first + from * bar) * rate - start) / rate, bars, ...(kind === 'end' ? { tail: Math.round(tail * 1000) / 1000 } : {}), gain: Math.round(gain * 10) / 10, notes: (kind === 'lift' || kind === 'full' ? mended({ from, bars }, track) : Array.from({ length: bars }, (_, n) => from + n)).map((b) => chroma[b]) })
    to += long
  }
  return { left: out[0], right: out[1], rate, bpm, parts }
}
