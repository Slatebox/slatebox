// A small QR reader for tests: reads a clean, upright QR picture (as server/rooms/join-card.mjs draws it) back
// into its text, independently of the encoder that drew it. Byte mode, versions 1 to 10, any error correction
// level and mask, read from the format bits. Error correction is not run (the picture is exact): the data
// codewords are de-interleaved and parsed. Test-only (scripts/rooms-join-card.test.mjs).
import { createRequire } from 'node:module'

// sharp is the app's (web/app/node_modules), as photo-clean.mjs uses it.
const sharp = createRequire(new URL('../web/app/package.json', import.meta.url))('sharp')

// Data codewords per block, by version (1-10) and level [L, M, Q, H]: [blocks in group 1, size 1, blocks in group 2, size 2].
const BLOCKS = {
  1: [[1, 19, 0, 0], [1, 16, 0, 0], [1, 13, 0, 0], [1, 9, 0, 0]],
  2: [[1, 34, 0, 0], [1, 28, 0, 0], [1, 22, 0, 0], [1, 16, 0, 0]],
  3: [[1, 55, 0, 0], [1, 44, 0, 0], [2, 17, 0, 0], [2, 13, 0, 0]],
  4: [[1, 80, 0, 0], [2, 32, 0, 0], [2, 24, 0, 0], [4, 9, 0, 0]],
  5: [[1, 108, 0, 0], [2, 43, 0, 0], [2, 15, 2, 16], [2, 11, 2, 12]],
  6: [[2, 68, 0, 0], [4, 27, 0, 0], [4, 19, 0, 0], [4, 15, 0, 0]],
  7: [[2, 78, 0, 0], [4, 31, 0, 0], [2, 14, 4, 15], [4, 13, 1, 14]],
  8: [[2, 97, 0, 0], [2, 38, 2, 39], [4, 18, 2, 19], [4, 14, 2, 15]],
  9: [[2, 116, 0, 0], [3, 36, 2, 37], [4, 16, 4, 17], [4, 12, 4, 13]],
  10: [[2, 68, 2, 69], [4, 43, 1, 44], [6, 19, 2, 20], [6, 15, 2, 16]],
}
// Error correction codewords per block, same indexing.
const EC = { 1: [7, 10, 13, 17], 2: [10, 16, 22, 28], 3: [15, 26, 18, 22], 4: [20, 18, 26, 16], 5: [26, 24, 18, 22], 6: [18, 16, 24, 28], 7: [20, 18, 18, 26], 8: [24, 22, 22, 26], 9: [30, 22, 20, 24], 10: [18, 26, 24, 28] }
const ALIGN = { 1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50] }
const MASKS = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (_r, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
]
// Format bits (after the 101010000010010 mask) → [level index L/M/Q/H, mask].
const LEVEL_BITS = { 1: 0, 0: 1, 3: 2, 2: 3 } // 01 L, 00 M, 11 Q, 10 H

/** The module grid of a picture: dark modules true. Finds the symbol's edges and the module size from the finder. */
export async function readModules(bytes) {
  const { data, info } = await sharp(bytes).greyscale().raw().toBuffer({ resolveWithObject: true })
  const w = info.width
  const dark = (x, y) => data[y * w + x] < 128
  let top = -1
  let left = -1
  for (let y = 0; y < info.height && top < 0; y += 1) for (let x = 0; x < w; x += 1) if (dark(x, y)) { top = y; left = x; break }
  let run = 0
  while (dark(left + run, top)) run += 1
  const scale = run / 7
  let right = w - 1
  while (!dark(right, top)) right -= 1
  const size = Math.round((right - left + 1) / scale)
  const grid = []
  for (let r = 0; r < size; r += 1) {
    grid.push([])
    for (let c = 0; c < size; c += 1) grid[r].push(dark(Math.floor(left + (c + 0.5) * scale), Math.floor(top + (r + 0.5) * scale)))
  }
  return grid
}

function reserved(size, version) {
  const taken = Array.from({ length: size }, () => Array(size).fill(false))
  const mark = (r, c) => { if (r >= 0 && c >= 0 && r < size && c < size) taken[r][c] = true }
  for (const [r0, c0] of [[0, 0], [0, size - 7], [size - 7, 0]]) for (let r = -1; r <= 7; r += 1) for (let c = -1; c <= 7; c += 1) mark(r0 + r, c0 + c)
  for (let i = 0; i < size; i += 1) { mark(6, i); mark(i, 6) }
  for (let i = 0; i <= 8; i += 1) { mark(8, i); mark(i, 8) }
  for (let i = 0; i <= 7; i += 1) { mark(8, size - 1 - i); mark(size - 1 - i, 8) }
  const centers = ALIGN[version]
  for (const r of centers) for (const c of centers) {
    if ((r === 6 && c === 6) || (r === 6 && c === size - 7) || (r === size - 7 && c === 6)) continue
    for (let dr = -2; dr <= 2; dr += 1) for (let dc = -2; dc <= 2; dc += 1) mark(r + dr, c + dc)
  }
  if (version >= 7) for (let i = 0; i < 6; i += 1) for (let j = 0; j < 3; j += 1) { mark(i, size - 11 + j); mark(size - 11 + j, i) }
  return taken
}

/** The text a module grid holds (byte mode). */
export function decodeModules(grid) {
  const size = grid.length
  const version = (size - 17) / 4
  if (!BLOCKS[version]) throw new Error(`qr-read: version ${version} is not read here`)
  // Format: row 8, columns 0-5, 7, 8, then column 8 rows 7, 5..0.
  const cells = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]]
  let format = 0
  for (const [r, c] of cells) format = (format << 1) | (grid[r][c] ? 1 : 0)
  format ^= 0b101010000010010
  const level = LEVEL_BITS[(format >> 13) & 3]
  const mask = MASKS[(format >> 10) & 7]
  const taken = reserved(size, version)
  const bits = []
  let upward = true
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col -= 1
    for (let i = 0; i < size; i += 1) {
      const r = upward ? size - 1 - i : i
      for (const c of [col, col - 1]) if (!taken[r][c]) bits.push(grid[r][c] !== mask(r, c) ? 1 : 0)
    }
    upward = !upward
  }
  const codewords = []
  for (let i = 0; i + 8 <= bits.length; i += 8) codewords.push(bits.slice(i, i + 8).reduce((v, b) => (v << 1) | b, 0))
  const [n1, s1, n2, s2] = BLOCKS[version][level]
  const sizes = [...Array(n1).fill(s1), ...Array(n2).fill(s2)]
  const blocks = sizes.map(() => [])
  let k = 0
  for (let i = 0; i < Math.max(...sizes); i += 1) for (let b = 0; b < sizes.length; b += 1) if (i < sizes[b]) blocks[b].push(codewords[k++])
  void EC
  const data = blocks.flat()
  const stream = data.flatMap((byte) => [7, 6, 5, 4, 3, 2, 1, 0].map((s) => (byte >> s) & 1))
  let p = 0
  const take = (n) => { let v = 0; for (let i = 0; i < n; i += 1) v = (v << 1) | stream[p++]; return v }
  const modeBits = take(4)
  if (modeBits !== 0b0100) throw new Error(`qr-read: mode ${modeBits} is not byte mode`)
  const length = take(version <= 9 ? 8 : 16)
  const out = []
  for (let i = 0; i < length; i += 1) out.push(take(8))
  return Buffer.from(out).toString('utf8')
}

/** The text in a QR picture (PNG bytes). */
export async function readQr(bytes) {
  return decodeModules(await readModules(bytes))
}
