// Music kept small, with no codec and no file: 32,000 samples a second, the middle and the difference of the two sides, four
// bits each (IMA ADPCM, a public method from 1992). 96 seconds are 3 MB instead of 18. Packed on the server once, unpacked in
// the browser in a few hundredths of a second. Every sample stays where it was, which a compressed file does not promise:
// bars are cut here. Pure.
//
//   packSound({ left, right, rate: 48000 }) → generator → { data: Uint8Array, frames, rate: 32000 }      sound of 32,000 stays as it is
//   unpackSound(data, frames)               → { left, right, rate: 32000 }
export const PACK_RATE = 32000
const STEPS = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767]
const NEXT = [-1, -1, -1, -1, 2, 4, 6, 8]
/** How many bytes so many samples of two sides take. */
export const packedSize = (frames) => 2 * Math.ceil(frames / 2)

/** One value in, the four bits for it out; or four bits in, the value out. Both sides of it walk the same way. */
class Line {
  value = 0
  index = 0
  put(sample) {
    const step = STEPS[this.index]
    let gap = sample - this.value, bits = 0
    if (gap < 0) { bits = 8; gap = -gap }
    let part = step
    if (gap >= part) { bits |= 4; gap -= part }
    part >>= 1
    if (gap >= part) { bits |= 2; gap -= part }
    part >>= 1
    if (gap >= part) bits |= 1
    this.take(bits)
    return bits
  }
  take(bits) {
    const step = STEPS[this.index]
    let by = step >> 3
    if (bits & 4) by += step
    if (bits & 2) by += step >> 1
    if (bits & 1) by += step >> 2
    this.value = Math.max(-32768, Math.min(32767, this.value + (bits & 8 ? -by : by)))
    this.index = Math.max(0, Math.min(88, this.index + NEXT[bits & 7]))
    return this.value
  }
}

/** Two thirds of the samples: a low pass at 14.5 kHz, and then every place that falls on the slower clock. */
const TAPS = 48, UP = 2, DOWN = 3
const FILTER = (() => {
  const all = Float64Array.from({ length: TAPS * UP }, (_, i) => { const t = i - (TAPS * UP - 1) / 2, x = (2 * Math.PI * 14500 * t) / 96000; return (Math.sin(x) / x) * (0.42 + 0.5 * Math.cos((2 * Math.PI * t) / (TAPS * UP)) + 0.08 * Math.cos((4 * Math.PI * t) / (TAPS * UP))) })
  const sum = all.reduce((a, b) => a + b, 0)
  return all.map((v) => (v * UP) / sum)
})()
const LATE = (TAPS * UP - 1) / 2
/** The sample of the slower clock at place n; what the filter is late by is taken back, to within a hundred-thousandth of a second. */
function slower(read, n) {
  const at = n * DOWN + Math.round(LATE), top = Math.floor(at / UP), from = at - top * UP
  let sum = 0
  for (let k = 0; k < TAPS; k += 1) sum += FILTER[from + k * UP] * read(top - k)
  return sum
}

export function* packSound({ left, right, rate }) {
  if (rate !== 48000 && rate !== PACK_RATE) throw new TypeError('packSound takes 48,000 samples a second, or 32,000.')
  const there = rate === PACK_RATE, frames = there ? left.length : Math.floor((left.length * UP) / DOWN), half = Math.ceil(frames / 2), data = new Uint8Array(half * 2), lines = [new Line(), new Line()]
  // it is as loud as it can be without being cut off; the player knows how loud it is meant to be
  const reads = [(i) => ((left[i] ?? 0) + (right[i] ?? 0)) / 2, (i) => ((left[i] ?? 0) - (right[i] ?? 0)) / 2]
  for (let n = 0; n < frames; n += 1) {
    for (let k = 0; k < 2; k += 1) { const bits = lines[k].put(Math.round(Math.max(-1, Math.min(1, there ? reads[k](n) : slower(reads[k], n))) * 32767)); data[k * half + (n >> 1)] |= n & 1 ? bits << 4 : bits }
    if (n % 64000 === 63999) yield
  }
  return { data, frames, rate: PACK_RATE }
}

export function unpackSound(data, frames) {
  const half = Math.ceil(frames / 2)
  if (!(frames > 0) || data.length < half * 2) throw new RangeError('This music is not all here.')
  const left = new Float32Array(frames), right = new Float32Array(frames), mid = new Line(), side = new Line()
  for (let n = 0; n < frames; n += 1) {
    const by = n & 1 ? 4 : 0, m = mid.take((data[n >> 1] >> by) & 15), s = side.take((data[half + (n >> 1)] >> by) & 15)
    left[n] = (m + s) / 32768; right[n] = (m - s) / 32768
  }
  return { left, right, rate: PACK_RATE }
}
