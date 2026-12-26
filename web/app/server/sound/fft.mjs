// The one Fourier transform the measuring of music uses. Pure.
const TABLES = new Map()
function table(size) {
  if (!TABLES.has(size)) {
    const cos = new Float64Array(size / 2), sin = new Float64Array(size / 2), window = new Float64Array(size), order = new Uint32Array(size)
    for (let i = 0; i < size / 2; i += 1) { cos[i] = Math.cos((2 * Math.PI * i) / size); sin[i] = -Math.sin((2 * Math.PI * i) / size) }
    for (let i = 0; i < size; i += 1) window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size)
    for (let i = 1, j = 0; i < size; i += 1) { let bit = size >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; order[i] = j }
    TABLES.set(size, { cos, sin, window, order, re: new Float64Array(size), im: new Float64Array(size) })
  }
  return TABLES.get(size)
}
/** How strong each frequency is in `size` samples of `wave` from `from` on, into `out` (size / 2 numbers; line k is k * rate / size Hz). */
export function spectrum(wave, from, size, out) {
  const { cos, sin, window, order, re, im } = table(size)
  for (let i = 0; i < size; i += 1) { re[order[i]] = (wave[from + i] ?? 0) * window[i]; im[i] = 0 }
  for (let long = 2; long <= size; long <<= 1) {
    const half = long >> 1, step = size / long
    for (let i = 0; i < size; i += long) for (let k = 0; k < half; k += 1) {
      const c = cos[k * step], s = sin[k * step], a = i + k, b = a + half, x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c
      re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y
    }
  }
  for (let k = 0; k < size / 2; k += 1) out[k] = (Math.hypot(re[k], im[k]) * 4) / size
  return out
}
