// Pictures small enough to send (Export's PNG, PDF and PowerPoint), that look the same.
//
// A slate with paper grain made a PNG of 62 MB and a PowerPoint file of 53 MB (2026-12-24): grain is noise, another value
// in every pixel, and a PNG cannot pack noise.
//   - repeatedGrain: a PNG's grain is one tile, repeated, as the canvas itself draws it (the engine's 240-pixel tile), so
//     a PNG can say "the same as 240 pixels ago". packedPng writes one that does: a browser's own writer is made to be
//     quick and misses most of it. Every pixel stays as drawn.
//   - lightPicture: a slide that is still large (a photo, a turned slide's grain) is two pictures, one over the other: a JPEG
//     of all of it, and a see-through PNG that puts back every part the JPEG changed enough to see: words and lines.
// Both read and write what the browser drew, and give back what they were given when they cannot make it smaller.

/** The engine's own grain tile, in pixels (utils/grain: GRAIN_TILE). */
export const GRAIN_TILE = 240

/** How many pixels wide the repeated tile is: as much of the slate as the canvas's shows at full size, never fewer than it has. */
export const grainSide = (scale) => GRAIN_TILE * Math.max(1, Math.round(scale))

const GRAIN_FILTER = /<filter id="sb-export-grain"[^>]*>[\s\S]*?<\/filter>/
const GRAIN_RECT = /<rect\b[^>]*\bdata-background-grain\b[^>]*>/
const numberOf = (text, name) => Number(new RegExp(`\\s${name}="(-?[\\d.eE+-]+)"`).exec(text)?.[1])

/** The scale that brings a PNG of `size` bytes, drawn at `scale`, under `most`: its bytes go with its pixels. */
export const scaleWithin = (scale, size, most) => scale * Math.min(0.95, Math.sqrt(most / size) * 0.97)

function sheet(width, height) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return { canvas, ink: canvas.getContext('2d') }
}

/** The noise the engine's grain filter draws at this many pixels per slate unit, as a tile that meets itself on every side. */
export function grainTileSvg({ frequency, seed }, scale, side) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}"><filter id="n" filterUnits="userSpaceOnUse" x="0" y="0" width="${side}" height="${side}"><feTurbulence type="fractalNoise" baseFrequency="${frequency / scale}" numOctaves="2" seed="${seed}" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter><rect width="${side}" height="${side}" filter="url(#n)"/></svg>`
}

async function drawnTile(svg, side) {
  const { canvas, ink } = sheet(side, side)
  const img = new Image()
  await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject; img.src = `data:image/svg+xml,${encodeURIComponent(svg)}` })
  ink.drawImage(img, 0, 0)
  return canvas.toDataURL('image/png')
}

/**
 * The engine's SVG for a picture of `scale` pixels per slate unit, its grain (if any) one repeated tile. The tile is whole
 * pixels wide and starts where the picture does, so every repeat is the same to the pixel. tile: draws it (tests).
 */
export async function repeatedGrain(svg, scale, { tile = drawnTile } = {}) {
  const filter = GRAIN_FILTER.exec(svg)?.[0], rect = GRAIN_RECT.exec(svg)?.[0]
  if (!filter || !rect || !(scale > 0)) return svg
  const [frequency, seed, x, y] = [numberOf(filter, 'baseFrequency'), numberOf(filter, 'seed') || 0, numberOf(rect, 'x'), numberOf(rect, 'y')]
  if (![frequency, x, y].every(Number.isFinite) || !(frequency > 0)) return svg
  const side = grainSide(scale), units = side / scale
  let picture
  try {
    picture = await tile(grainTileSvg({ frequency, seed }, scale, side), side)
  } catch {
    return svg
  }
  const pattern = `<pattern id="sb-export-grain" patternUnits="userSpaceOnUse" x="${x}" y="${y}" width="${units}" height="${units}"><image href="${picture}" width="${units}" height="${units}" preserveAspectRatio="none" style="image-rendering:pixelated"/></pattern>`
  return svg.replace(filter, () => pattern).replace(rect, () => rect.replace(/\sfilter="[^"]*"/, ' fill="url(#sb-export-grain)"'))
}

/** Whether this SVG draws grain (repeatedGrain makes a tile of it, and packedPng packs that). */
export const hasGrain = (svg) => GRAIN_RECT.test(svg)

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c
})
function pngPart(type, body) {
  const out = new Uint8Array(body.length + 12), view = new DataView(out.buffer)
  view.setUint32(0, body.length)
  for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i)
  out.set(body, 8)
  let c = 0xffffffff
  for (let i = 4; i < body.length + 8; i += 1) c = CRC[(c ^ out[i]) & 0xff] ^ (c >>> 8)
  view.setUint32(body.length + 8, (c ^ 0xffffffff) >>> 0)
  return out
}

/**
 * Rows of a picture's bare pixels (RGBA, nothing see-through) as a PNG's rows (RGB). One that mostly repeats itself after
 * `side` pixels is written as it is, so the packer finds the repeats; any other as each pixel's difference from the one before.
 */
export function pngRows(pixels, width, rows, side) {
  const long = width * 3 + 1, out = new Uint8Array(long * rows)
  for (let y = 0; y < rows; y += 1) {
    const start = y * long, from = y * width * 4
    let again = 0
    for (let x = 0, i = from, o = start + 1; x < width; x += 1, i += 4, o += 3) {
      const a = pixels[i], b = pixels[i + 1], c = pixels[i + 2]
      if (pixels[i + 3] !== 255) throw new Error('see-through')
      out[o] = a; out[o + 1] = b; out[o + 2] = c
      const p = o - side * 3
      if (x >= side && out[p] === a && out[p + 1] === b && out[p + 2] === c) again += 1
    }
    if (width > side && again * 2 >= width - side) continue
    out[start] = 1
    for (let o = start + long - 1; o > start + 3; o -= 1) out[o] -= out[o - 3]
  }
  return out
}

/** A drawn canvas with nothing see-through on it, whose grain repeats after `side` pixels, as a PNG. Null where it cannot be written here; fails on a see-through one. */
export async function packedPng(canvas, side) {
  if (typeof CompressionStream !== 'function') return null
  const { width, height } = canvas, ink = canvas.getContext('2d')
  // A few rows at a time: a picture of 64 million pixels is never held a second time.
  const strip = 64
  let y = 0
  const rows = new ReadableStream({
    pull(out) {
      if (y >= height) return out.close()
      const some = Math.min(strip, height - y)
      out.enqueue(pngRows(ink.getImageData(0, y, width, some).data, width, some, side))
      y += some
    },
  })
  const head = new Uint8Array(13), view = new DataView(head.buffer)
  view.setUint32(0, width)
  view.setUint32(4, height)
  head.set([8, 2, 0, 0, 0], 8)
  const packed = new Uint8Array(await new Response(rows.pipeThrough(new CompressionStream('deflate'))).arrayBuffer())
  return new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pngPart('IHDR', head), pngPart('IDAT', packed), pngPart('IEND', new Uint8Array(0))], { type: 'image/png' })
}

export const LIGHT = Object.freeze({
  /** A picture up to this size stays as it is. */
  bytes: 700 * 1024,
  quality: 0.92,
  /** The most a pixel may differ from what was drawn, in any of red, green and blue (of 255); a part past it is put back. */
  differs: 14,
  /** Parts are squares of this many pixels: a JPEG's own. */
  part: 8,
})

/**
 * Clears (makes see-through) every part of `drawn` that `packed` shows well enough, and leaves the others as they are.
 * Both are the bare pixels (RGBA) of the same picture. → { kept, parts }, how many are left; null when it is see-through already.
 */
export function clearWhatIsRight(drawn, packed, width, height, { differs, part } = LIGHT) {
  for (let i = 3; i < drawn.length; i += 4) if (drawn[i] !== 255) return null
  let kept = 0, parts = 0
  for (let top = 0; top < height; top += part) {
    const bottom = Math.min(height, top + part)
    for (let left = 0; left < width; left += part) {
      const right = Math.min(width, left + part)
      let off = false
      for (let y = top; y < bottom && !off; y += 1) {
        for (let i = (y * width + left) * 4, end = (y * width + right) * 4; i < end; i += 4) {
          if (Math.abs(drawn[i] - packed[i]) > differs || Math.abs(drawn[i + 1] - packed[i + 1]) > differs || Math.abs(drawn[i + 2] - packed[i + 2]) > differs) { off = true; break }
        }
      }
      parts += 1
      if (off) { kept += 1; continue }
      for (let y = top; y < bottom; y += 1) drawn.fill(0, (y * width + left) * 4, (y * width + right) * 4)
    }
  }
  return { kept, parts }
}

/**
 * A slide's picture (PNG bytes) as light as it can be with nothing lost that shows: { png } as it was, or { png, over },
 * a JPEG and the see-through PNG that belongs on top of it, in the same place.
 */
export async function lightPicture(png, limits = LIGHT) {
  if (!(png?.length > limits.bytes) || typeof document === 'undefined' || typeof createImageBitmap !== 'function') return { png }
  let canvas
  try {
    const picture = await createImageBitmap(new Blob([png], { type: 'image/png' }))
    const { width, height } = picture
    const made = sheet(width, height), { ink } = made
    canvas = made.canvas
    const written = async (type) => new Uint8Array(await (await new Promise((resolve, reject) => { canvas.toBlob((blob) => (blob?.size ? resolve(blob) : reject(new Error('empty'))), type, limits.quality) })).arrayBuffer())
    ink.drawImage(picture, 0, 0)
    picture.close?.()
    const drawn = ink.getImageData(0, 0, width, height)
    const jpeg = await written('image/jpeg')
    if (jpeg.length > png.length * 0.7) return { png }
    const packed = await createImageBitmap(new Blob([jpeg], { type: 'image/jpeg' }))
    ink.drawImage(packed, 0, 0)
    packed.close?.()
    const left = clearWhatIsRight(drawn.data, ink.getImageData(0, 0, width, height).data, width, height, limits)
    if (!left) return { png }
    if (!left.kept) return { png: jpeg }
    ink.putImageData(drawn, 0, 0)
    const over = await written('image/png')
    return jpeg.length + over.length < png.length * 0.8 ? { png: jpeg, over } : { png }
  } catch {
    return { png }
  } finally {
    // a phone's browser keeps a canvas's memory until it is emptied
    if (canvas) { canvas.width = 0; canvas.height = 0 }
  }
}
