// What a picture's first bytes say about it, read by hand before any decoder sees it: its kind, its size in pixels and how
// it is stored. A picture is decoded only when this can be read, and is refused or left out by what it says.
// MIT, runs without Meteor (scripts/picture-worker.test.mjs).

const PNG_CHANNELS = { 0: 1, 2: 3, 3: 4, 4: 2, 6: 4 }

function png(b) {
  if (b.length < 33 || b.toString('latin1', 12, 16) !== 'IHDR' || !PNG_CHANNELS[b[25]]) return null
  return { kind: 'png', width: b.readUInt32BE(16), height: b.readUInt32BE(20), channels: PNG_CHANNELS[b[25]], bytesEach: b[24] === 16 ? 2 : 1, inOrder: b[28] === 0 }
}

// A GIF's pictures may be larger than the screen it names, so the largest any of them reaches counts.
function gif(b) {
  if (b.length < 14) return null
  let [width, height, at, pictures] = [b.readUInt16LE(6), b.readUInt16LE(8), 13 + (b[10] & 0x80 ? 3 * 2 ** ((b[10] & 7) + 1) : 0), 0]
  const pastBlocks = () => { while (at < b.length && b[at] !== 0) at += b[at] + 1; at += 1 }
  while (at < b.length && b[at] !== 0x3b) {
    if (b[at] === 0x21) { at += 2; pastBlocks() } else if (b[at] === 0x2c && at + 10 < b.length) {
      width = Math.max(width, b.readUInt16LE(at + 1) + b.readUInt16LE(at + 5)); height = Math.max(height, b.readUInt16LE(at + 3) + b.readUInt16LE(at + 7)); pictures += 1
      at += 11 + (b[at + 9] & 0x80 ? 3 * 2 ** ((b[at + 9] & 7) + 1) : 0); pastBlocks()
    } else break
  }
  return pictures ? { kind: 'gif', width, height, channels: 4, bytesEach: 1, inOrder: false } : null
}

function webp(b) {
  let [width, height] = [0, 0]
  const larger = (w, h) => { width = Math.max(width, w); height = Math.max(height, h) }
  for (let at = 12, chunks = 0; at + 18 <= b.length && chunks < 2000; chunks += 1) {
    const [name, size, body] = [b.toString('latin1', at, at + 4), b.readUInt32LE(at + 4), at + 8]
    if (name === 'VP8X') larger(b.readUIntLE(body + 4, 3) + 1, b.readUIntLE(body + 7, 3) + 1)
    else if (name === 'VP8L') { const bits = b.readUInt32LE(body + 1); larger((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1) } else if (name === 'VP8 ') larger(b.readUInt16LE(body + 6) & 0x3fff, b.readUInt16LE(body + 8) & 0x3fff)
    else if (name === 'ANMF' && body + 12 <= b.length) larger(b.readUIntLE(body, 3) * 2 + b.readUIntLE(body + 6, 3) + 1, b.readUIntLE(body + 3, 3) * 2 + b.readUIntLE(body + 9, 3) + 1)
    at = body + size + (size & 1)
  }
  return width ? { kind: 'webp', width, height, channels: 4, bytesEach: 1, inOrder: false } : null
}

// The way up a photo was taken, from its EXIF note: 3 to 8 are turned or mirrored, so it cannot be read in order.
function turned(b, at, end) {
  if (b.toString('latin1', at, at + 6) !== 'Exif\0\0') return false
  const start = at + 6, little = b[start] === 0x49
  if (start + 8 > end) return false
  const two = (i) => (i + 2 <= end ? (little ? b.readUInt16LE(i) : b.readUInt16BE(i)) : 0)
  const list = start + (little ? b.readUInt32LE(start + 4) : b.readUInt32BE(start + 4))
  for (let i = 0, n = Math.min(two(list), 500); i < n; i += 1) if (two(list + 2 + i * 12) === 0x0112) return two(list + 10 + i * 12) > 2
  return false
}

function jpeg(b) {
  let found = null
  let isTurned = false
  for (let at = 2; at + 9 < b.length;) {
    if (b[at] !== 0xff) return null
    const mark = b[at + 1]
    if (mark === 0xff) { at += 1; continue }
    if (mark === 0x01 || (mark >= 0xd0 && mark <= 0xd8)) { at += 2; continue }
    const size = b.readUInt16BE(at + 2)
    if (size < 2) return null
    if (mark === 0xe1) isTurned = isTurned || turned(b, at + 4, Math.min(at + 2 + size, b.length))
    else if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark)) {
      if (found) return null
      found = { kind: 'jpeg', width: b.readUInt16BE(at + 7), height: b.readUInt16BE(at + 5), channels: b[at + 9], bytesEach: 1, inOrder: mark === 0xc0 || mark === 0xc1 }
    } else if (mark === 0xda) {
      // (one that stores each color by itself is held whole too, as one in passes is)
      return found && { ...found, inOrder: found.inOrder && b[at + 4] === found.channels, turned: isTurned }
    } else if (mark === 0xd9) return null
    at += 2 + size
  }
  return null
}

/**
 * { kind, width, height, channels, bytesEach, inOrder, turned } of a PNG, JPEG, WebP or GIF, or null when the bytes are
 * none of these or do not say. inOrder: it can be read a few rows at a time, never held whole.
 */
export function pictureHeader(bytes) {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length)
  try {
    let said = null
    if (b.length > 32 && b.readUInt32BE(0) === 0x89504e47 && b.readUInt32BE(4) === 0x0d0a1a0a) said = png(b)
    else if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) said = jpeg(b)
    else if (/^GIF8[79]a$/.test(b.toString('latin1', 0, 6))) said = gif(b)
    else if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') said = webp(b)
    return said && said.width > 0 && said.height > 0 ? said : null
  } catch (error) {
    if (error instanceof RangeError) return null // (it ends before it says)
    throw error
  }
}

/** The most bytes a decoder holds of a picture: about none when it is read in order. */
export function heldBytes({ kind, width, height, channels, bytesEach, inOrder, turned: isTurned }, { upright = false } = {}) {
  const pixels = width * height
  const whole = pixels * channels * bytesEach
  const passes = inOrder ? 0 : kind === 'jpeg' ? whole * 2 : kind === 'webp' ? whole * 2 : whole
  return passes + (upright && isTurned ? whole : 0)
}
