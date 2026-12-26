// Reads the cut-out model's file (scripts/cutout-model/export.py pack()): the graph, then its number tables. Most tables
// are 8 bits a number with one scale for each output, which halves the download; here they become the half or full
// precision numbers the runtime wants. Pure: runs in the worker and in Node (scripts/cutout.test.mjs).

const toHalf = (() => {
  const f = new Float32Array(1)
  const u = new Uint32Array(f.buffer)
  return (x) => {
    f[0] = x
    const b = u[0]
    const sign = (b >>> 16) & 0x8000
    const exp = ((b >>> 23) & 0xff) - 112
    let m = b & 0x7fffff
    if (exp >= 31) return sign | 0x7c00
    if (exp <= 0) {
      if (exp < -10) return sign
      m |= 0x800000
      const shift = 14 - exp
      const half = m >>> shift
      const rest = m & ((1 << shift) - 1)
      const mid = 1 << (shift - 1)
      return sign | (half + (rest > mid || (rest === mid && half & 1) ? 1 : 0))
    }
    const half = (exp << 10) | (m >>> 13)
    const rest = m & 0x1fff
    return sign | (half + (rest > 0x1000 || (rest === 0x1000 && half & 1) ? 1 : 0))
  }
})()

/** The nearest half precision number, as its 16 bits. */
export const halfBits = toHalf

/** bytes: the whole file (Uint8Array). → { graph: Uint8Array, weights: Uint8Array } for the runtime. */
export function unpack(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (bytes.byteLength < 12 || String.fromCharCode(...bytes.subarray(0, 4)) !== 'SBCO') throw new Error('Not a cut-out model file.')
  const headBytes = view.getUint32(4, true)
  const head = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + headBytes)))
  if (head.v !== 1) throw new Error('A newer cut-out model file than this page can read.')
  const graphAt = 8 + headBytes
  const start = graphAt + Math.ceil(head.graph / 4) * 4
  const half = head.type === 'f16'
  const weights = new Uint8Array(head.bytes)
  const lut = half ? new Uint16Array(256) : new Float32Array(256)
  for (const t of head.tables) {
    const at = start + t.at
    if (!t.q) {
      weights.set(bytes.subarray(at, at + t.n * (half ? 2 : 4)), t.to)
      continue
    }
    const out = half ? new Uint16Array(weights.buffer, t.to, t.n) : new Float32Array(weights.buffer, t.to, t.n)
    const q = new Int8Array(bytes.buffer, bytes.byteOffset + at + t.q * 4, t.n)
    const each = t.n / t.q
    for (let s = 0; s < t.q; s++) {
      const scale = view.getFloat32(at + s * 4, true)
      for (let v = -127; v <= 127; v++) lut[v & 255] = half ? toHalf(v * scale) : v * scale
      if (t.last) for (let i = s; i < t.n; i += t.q) out[i] = lut[q[i] & 255]
      else for (let i = s * each, end = i + each; i < end; i++) out[i] = lut[q[i] & 255]
    }
  }
  return { graph: bytes.slice(graphAt, graphAt + head.graph), weights }
}
