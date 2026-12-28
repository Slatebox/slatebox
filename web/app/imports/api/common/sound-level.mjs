// How loud sound is to people, and a film's sound brought to what the places that show films play at. Pure: numbers in, numbers out.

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

/** How loud a film is, in LUFS, and the most a peak may have, in dB: what the places that show films play at. */
export const FILM = Object.freeze({ loud: -16, peak: -1.5 })
/** Held under that by this much, in dB: encoding adds a little. */
const SPARE = 1.2
/** A generator to its end, at one go. */
export const finish = (work) => { let step = work.next(); while (!step.done) step = work.next(); return step.value }

/** To its loudness, and no peak over the limit: held back for the few thousandths of a second it lasts, beginning a little before it. */
export const mastered = (sound, limits) => finish(mastering(sound, limits))
/** The same in turns, for a page that has others to answer: each `yield` is a moment to do so. */
export function* mastering({ left, right, rate }, { loud = FILM.loud, peak = FILM.peak - SPARE } = {}) {
  const most = 10 ** (peak / 20), ahead = Math.round(0.004 * rate), back = 1 - Math.exp(-1 / (0.08 * rate))
  let gain = loud - (yield* loudnessOf({ left, right, rate })).loud, out = null
  // holding peaks back makes it a little softer: once more with that much added
  for (let turn = 0; turn < 3; turn += 1) {
    const much = 10 ** (gain / 20), size = left.length, need = new Float32Array(size)
    for (let i = 0; i < size; i += 1) need[i] = Math.min(1, most / (much * Math.max(Math.abs(left[i]), Math.abs(right[i]), 1e-9)))
    yield
    // the least that is needed in the next few thousandths of a second, let go slowly; its mean over as long a time is down when the peak comes
    const held = new Float32Array(size), line = []
    for (let i = size - 1; i >= 0; i -= 1) { while (line.length && need[line.at(-1)] >= need[i]) line.pop(); line.push(i); while (line[0] > i + ahead) line.shift(); held[i] = need[line[0]] }
    yield
    for (let i = 1; i < size; i += 1) held[i] = Math.min(held[i], held[i - 1] + (1 - held[i - 1]) * back)
    out = { left: new Float32Array(size), right: new Float32Array(size), rate }
    let sum = held[0] * (ahead + 1)
    for (let i = 0; i < size; i += 1) { if (i) sum += held[i] - held[Math.max(0, i - ahead - 1)]; const g = much * Math.min(need[i], sum / (ahead + 1)); out.left[i] = left[i] * g; out.right[i] = right[i] * g }
    yield
    const got = yield* loudnessOf(out); if (Math.abs(got.loud - loud) < 0.1) break
    gain += loud - got.loud
  }
  return out
}
