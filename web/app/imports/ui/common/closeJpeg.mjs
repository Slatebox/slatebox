// A JPEG that stays close to what was drawn, everywhere: for slides, whose words and lines a browser's own JPEG smears.
//
// A browser's writer gives every part of a picture the same quality, and most keep only a quarter of its color. Here grain
// and photos get an ordinary quality, and the 8 by 8 parts it would change enough to see (words, lines) a finer one. It is
// one ordinary picture (baseline, full color), with nothing see-through, so a viewer can draw it at any size: a see-through
// picture of the words over a JPEG left thin boxes around them in PDF viewers and in Apple's preview (2026-12-24).

// The standard's own tables (Annex K), and the order a part's 64 values are written in.
const LUMA = [16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99]
const CHROMA = [17, 18, 24, 47, 99, 99, 99, 99, 18, 21, 26, 66, 99, 99, 99, 99, 24, 26, 56, 99, 99, 99, 99, 99, 47, 66, 99, 99, 99, 99, 99, 99, ...Array(32).fill(99)]
const ZIGZAG = [0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63]

const [K1, K2, K3, K4, K5, K6, K7] = [1, 2, 3, 4, 5, 6, 7].map((k) => Math.cos((k * Math.PI) / 16) / 2)

/** A part's 64 values as waves (the DCT), in place: rows, then columns. */
function toWaves(v, at) {
  for (let pass = 0; pass < 2; pass += 1) {
    const s = pass ? 8 : 1, next = pass ? 1 : 8
    for (let n = 0, i = at; n < 8; n += 1, i += next) {
      const a0 = v[i] + v[i + 7 * s], b0 = v[i] - v[i + 7 * s], a1 = v[i + s] + v[i + 6 * s], b1 = v[i + s] - v[i + 6 * s]
      const a2 = v[i + 2 * s] + v[i + 5 * s], b2 = v[i + 2 * s] - v[i + 5 * s], a3 = v[i + 3 * s] + v[i + 4 * s], b3 = v[i + 3 * s] - v[i + 4 * s]
      const c0 = a0 + a3, c1 = a1 + a2, d0 = a0 - a3, d1 = a1 - a2
      v[i] = (c0 + c1) * K4; v[i + 4 * s] = (c0 - c1) * K4
      v[i + 2 * s] = d0 * K2 + d1 * K6; v[i + 6 * s] = d0 * K6 - d1 * K2
      v[i + s] = b0 * K1 + b1 * K3 + b2 * K5 + b3 * K7
      v[i + 3 * s] = b0 * K3 - b1 * K7 - b2 * K1 - b3 * K5
      v[i + 5 * s] = b0 * K5 - b1 * K1 + b2 * K7 + b3 * K3
      v[i + 7 * s] = b0 * K7 - b1 * K5 + b2 * K3 - b3 * K1
    }
  }
}

/** And back, as whoever opens the file does it. */
function fromWaves(v, at) {
  for (let pass = 0; pass < 2; pass += 1) {
    const s = pass ? 1 : 8, next = pass ? 8 : 1
    for (let n = 0, i = at; n < 8; n += 1, i += next) {
      const x1 = v[i + s], x2 = v[i + 2 * s], x3 = v[i + 3 * s], x5 = v[i + 5 * s], x6 = v[i + 6 * s], x7 = v[i + 7 * s]
      const e0 = (v[i] + v[i + 4 * s]) * K4, e1 = (v[i] - v[i + 4 * s]) * K4, f0 = x2 * K2 + x6 * K6, f1 = x2 * K6 - x6 * K2
      const t0 = e0 + f0, t1 = e1 + f1, t2 = e1 - f1, t3 = e0 - f0
      const o0 = x1 * K1 + x3 * K3 + x5 * K5 + x7 * K7, o1 = x1 * K3 - x3 * K7 - x5 * K1 - x7 * K5
      const o2 = x1 * K5 - x3 * K1 + x5 * K7 + x7 * K3, o3 = x1 * K7 - x3 * K5 + x5 * K3 - x7 * K1
      v[i] = t0 + o0; v[i + 7 * s] = t0 - o0; v[i + s] = t1 + o1; v[i + 6 * s] = t1 - o1
      v[i + 2 * s] = t2 + o2; v[i + 5 * s] = t2 - o2; v[i + 3 * s] = t3 + o3; v[i + 4 * s] = t3 - o3
    }
  }
}

/** The shortest codes for symbols counted `counts` times, none longer than 16 bits nor all ones (the standard's Annex K.2). */
function codesFor(counts) {
  const freq = [...counts, 1], size = new Array(257).fill(0), other = new Array(257).fill(-1)
  for (;;) {
    let a = -1, b = -1
    for (let i = 0; i < 257; i += 1) {
      if (!freq[i]) continue
      if (a < 0 || freq[i] <= freq[a]) { b = a; a = i } else if (b < 0 || freq[i] <= freq[b]) b = i
    }
    if (b < 0) break
    freq[a] += freq[b]
    freq[b] = 0
    for (size[a] += 1; other[a] >= 0; size[a] += 1) a = other[a]
    other[a] = b
    for (size[b] += 1; other[b] >= 0; size[b] += 1) b = other[b]
  }
  const bits = new Array(258).fill(0)
  size.forEach((n) => { if (n) bits[n] += 1 })
  for (let n = 257; n > 16; n -= 1) {
    while (bits[n]) {
      let m = n - 2
      while (!bits[m]) m -= 1
      bits[n] -= 2; bits[n - 1] += 1; bits[m + 1] += 2; bits[m] -= 1
    }
  }
  let longest = 16
  while (!bits[longest]) longest -= 1
  bits[longest] -= 1 // (the one that stood in for all ones)
  const symbols = [...Array(256).keys()].filter((s) => counts[s]).sort((s, r) => size[s] - size[r] || s - r)
  const code = new Uint16Array(256), long = new Uint8Array(256)
  for (let n = 1, k = 0, next = 0; n <= 16; n += 1, next <<= 1) for (let m = 0; m < bits[n]; m += 1, k += 1, next += 1) { code[symbols[k]] = next; long[symbols[k]] = n }
  return { bits: bits.slice(1, 17), symbols, code, long }
}

// How much finer than its quality a part can be written, from not at all.
const FINER = [1, 2, 4]

/**
 * Bare pixels (RGBA, nothing see-through) as a JPEG's bytes. Each part is written at `quality` (50 to 100, as others count
 * it) where that leaves every red, green and blue within `differs` of the drawing, and two or four times finer where not.
 */
export function closeJpeg(pixels, width, height, { differs, quality }) {
  // The file holds one table, of the finest steps: a part written coarser uses only every second of them, or third, and so on.
  const wanted = [LUMA, CHROMA].map((from) => from.map((q) => Math.max(1, (q * (200 - quality * 2)) / 100)))
  const tables = wanted.map((steps) => Uint8Array.from(steps, (q) => Math.max(1, Math.round(q / FINER.at(-1)))))
  const every = FINER.map((finer) => wanted.map((steps, k) => Uint8Array.from(steps, (q, i) => Math.max(1, Math.round(q / finer / tables[k][i])))))
  const across = Math.ceil(width / 8), down = Math.ceil(height / 8), parts = across * down
  const kept = new Int16Array(parts * 192)
  const waves = new Float32Array(192), back = new Float32Array(192), red = new Uint8Array(64), green = new Uint8Array(64), blue = new Uint8Array(64)
  const dc = [new Uint32Array(256), new Uint32Array(256)], ac = [new Uint32Array(256), new Uint32Array(256)], last = [0, 0, 0]
  const lengthOf = (v) => 32 - Math.clz32(v < 0 ? -v : v)
  for (let part = 0; part < parts; part += 1) {
    const left = (part % across) * 8, top = Math.floor(part / across) * 8
    for (let i = 0; i < 64; i += 1) {
      const p = (Math.min(height - 1, top + (i >> 3)) * width + Math.min(width - 1, left + (i & 7))) * 4
      const r = pixels[p], g = pixels[p + 1], b = pixels[p + 2]
      red[i] = r; green[i] = g; blue[i] = b
      waves[i] = 0.299 * r + 0.587 * g + 0.114 * b - 128
      waves[64 + i] = -0.168735892 * r - 0.331264108 * g + 0.5 * b
      waves[128 + i] = 0.5 * r - 0.418687589 * g - 0.081312411 * b
    }
    for (let c = 0; c < 3; c += 1) toWaves(waves, c * 64)
    const at = part * 192
    for (let k = 0; k < FINER.length; k += 1) {
      for (let c = 0; c < 3; c += 1) {
        const q = tables[c ? 1 : 0], some = every[k][c ? 1 : 0]
        for (let i = 0, o = c * 64; i < 64; i += 1, o += 1) {
          const v = Math.round(waves[o] / (q[i] * some[i])) * some[i]
          kept[at + o] = v
          back[o] = v * q[i]
        }
      }
      if (k === FINER.length - 1) break
      for (let c = 0; c < 3; c += 1) fromWaves(back, c * 64)
      let far = false
      for (let i = 0; i < 64 && !far; i += 1) {
        const y = back[i] + 128, cb = back[64 + i], cr = back[128 + i]
        far = Math.abs(Math.min(255, Math.max(0, y + 1.402 * cr)) - red[i]) > differs
          || Math.abs(Math.min(255, Math.max(0, y - 0.344136286 * cb - 0.714136286 * cr)) - green[i]) > differs
          || Math.abs(Math.min(255, Math.max(0, y + 1.772 * cb)) - blue[i]) > differs
      }
      if (!far) break
    }
  }
  // Twice over the values: once to count what is written, for the shortest codes, and once to write it.
  let out = new Uint8Array(1 << 20), size = 0, held = 0, holds = 0
  const put = (value, bits) => {
    held = (held << bits) | value
    holds += bits
    while (holds >= 8) {
      const byte = (held >>> (holds - 8)) & 255
      out[size++] = byte
      if (byte === 255) out[size++] = 0
      holds -= 8
    }
    held &= (1 << holds) - 1
  }
  const walk = (dcSaid, acSaid) => {
    last.fill(0)
    for (let at = 0; at < kept.length; at += 64) {
      const c = (at / 64) % 3, k = c ? 1 : 0, step = kept[at] - last[c]
      last[c] = kept[at]
      dcSaid(k, lengthOf(step), step)
      let zeros = 0
      for (let i = 1; i < 64; i += 1) {
        const v = kept[at + ZIGZAG[i]]
        if (!v) { zeros += 1; continue }
        for (; zeros > 15; zeros -= 16) acSaid(k, 0xf0, 0)
        acSaid(k, (zeros << 4) | lengthOf(v), v)
        zeros = 0
      }
      if (zeros) acSaid(k, 0, 0)
    }
  }
  walk((k, s) => { dc[k][s] += 1 }, (k, s) => { ac[k][s] += 1 })
  const dcCodes = dc.map(codesFor), acCodes = ac.map(codesFor)
  const bytes = (...some) => { for (const b of some) out[size++] = b }
  const head = (mark, body) => bytes(0xff, mark, (body.length + 2) >> 8, (body.length + 2) & 255, ...body)
  bytes(0xff, 0xd8)
  head(0xe0, [0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0])
  tables.forEach((q, n) => head(0xdb, [n, ...ZIGZAG.map((i) => q[i])]))
  head(0xc0, [8, height >> 8, height & 255, width >> 8, width & 255, 3, 1, 0x11, 0, 2, 0x11, 1, 3, 0x11, 1])
  dcCodes.forEach((c, n) => head(0xc4, [n, ...c.bits, ...c.symbols]))
  acCodes.forEach((c, n) => head(0xc4, [16 + n, ...c.bits, ...c.symbols]))
  head(0xda, [3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0])
  const say = (codes) => (k, s, v) => {
    if (size + 16 > out.length) { const more = new Uint8Array(out.length * 2); more.set(out); out = more }
    put(codes[k].code[s], codes[k].long[s])
    const n = s & 15
    if (n) put(v < 0 ? v + (1 << n) - 1 : v, n)
  }
  walk(say(dcCodes), say(acCodes))
  if (holds) put((1 << (8 - holds)) - 1, 8 - holds)
  bytes(0xff, 0xd9)
  return out.slice(0, size)
}
