// Downloads small enough to send that look the same (2026-12-24: a slate with paper grain was a PNG of 62 MB and a
// PowerPoint file of 53 MB). web/app/imports/ui/common/smallPictures.mjs, and what uses it: slatePicture.mjs, slatePdf.js.
// Bytes and pixels are measured, never time. The browser's canvas is stood in for by one of bare pixels, with sharp to
// open and write files.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/small-pictures.test.mjs
import assert from 'node:assert/strict'
import { resolveObjectURL } from 'node:buffer'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { deflateSync } from 'node:zlib'
import { crc32, readZip } from '../web/app/server/diagram-import/zip.mjs'
import { closeJpeg } from '../web/app/imports/ui/common/closeJpeg.mjs'
import { GRAIN_MOST, grainSide, LIGHT, lightPicture, packedPng, pngRows, repeatedGrain } from '../web/app/imports/ui/common/smallPictures.mjs'
import { drawPng, slatePng } from '../web/app/imports/ui/common/slatePicture.mjs'
import { deckPdfBytes, deckPptxBytes, deckSlideImages, PNG_MAIL_BYTES, presentationSteps, smallerPngWords } from '../web/app/imports/ui/components/slate/slatePdf.js'
import { takeOffStyle, wearStyle } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'

const require = createRequire(new URL('../web/app/package.json', import.meta.url))
const sharp = require('sharp')
const { decodePDFRawStream, PDFDocument, PDFName, PDFRawStream } = require('pdf-lib')
const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

// ─── A browser's canvas, of bare pixels ────────────────────────────────────────────────────────────

const bare = async (bytes) => {
  const { data, info } = await sharp(bytes, { limitInputPixels: false }).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  return { data, width: info.width, height: info.height }
}
function pngOf({ data, width, height }) {
  const rows = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y += 1) Buffer.from(data.buffer, data.byteOffset + y * width * 4, width * 4).copy(rows, y * (width * 4 + 1) + 1)
  const piece = (type, body) => {
    const named = Buffer.concat([Buffer.from(type), body]), out = Buffer.alloc(named.length + 8)
    out.writeUInt32BE(body.length, 0); named.copy(out, 4); out.writeUInt32BE(crc32(named), named.length + 4)
    return out
  }
  const head = Buffer.alloc(13); head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head.set([8, 6, 0, 0, 0], 8)
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), piece('IHDR', head), piece('IDAT', deflateSync(rows)), piece('IEND', Buffer.alloc(0))])
}

function browser(t) {
  const canvas = () => {
    let width = 300, height = 150, pixels = null, middle = [0, 0], turn = 0
    const own = () => (pixels ??= new Uint8ClampedArray(width * height * 4))
    const over = (x, y, r, g, b, a) => {
      const to = own(), i = (y * width + x) * 4, under = to[i + 3] / 255, on = a / 255, all = on + under * (1 - on)
      if (!all) return
      ;[r, g, b].forEach((v, k) => { to[i + k] = (v * on + to[i + k] * under * (1 - on)) / all })
      to[i + 3] = all * 255
    }
    const ink = {
      fillStyle: '#000000',
      translate(x, y) { middle = [x, y] },
      rotate(by) { turn = by },
      fillRect(x, y, w, h) { const n = parseInt(this.fillStyle.slice(1), 16); for (let j = 0; j < Math.min(h, height); j += 1) for (let i = 0; i < Math.min(w, width); i += 1) over(i, j, n >> 16, (n >> 8) & 255, n & 255, 255) },
      drawImage(from, x, y, w = from.width, h = from.height) {
        const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
        for (let j = 0; j < height; j += 1) for (let i = 0; i < width; i += 1) {
          const [across, down] = [i + 0.5 - middle[0], j + 0.5 - middle[1]]
          const [u, v] = [(across * cos + down * sin - x) / w, (down * cos - across * sin - y) / h]
          if (u < 0 || v < 0 || u >= 1 || v >= 1) continue
          const at = (Math.floor(v * from.height) * from.width + Math.floor(u * from.width)) * 4
          // (a turned picture covers the pixels along its own edge only in part)
          const edge = turn && Math.min(u * w, v * h, (1 - u) * w, (1 - v) * h) < 1
          over(i, j, from.data[at], from.data[at + 1], from.data[at + 2], edge ? from.data[at + 3] / 2 : from.data[at + 3])
        }
      },
      getImageData: (x, y, w, h) => (assert.deepEqual([x, w], [0, width], 'whole rows'), { data: own().slice(y * width * 4, (y + h) * width * 4), width, height: h }),
      putImageData(image) { pixels = image.data.slice() },
    }
    return {
      get width() { return width }, set width(v) { width = Math.floor(v); pixels = null },
      get height() { return height }, set height(v) { height = Math.floor(v); pixels = null },
      getContext: () => ink,
      toDataURL: () => `data:image/png;base64,${pngOf({ data: own(), width, height }).toString('base64')}`,
      toBlob(done, type, quality) {
        const made = sharp(Buffer.from(own()), { raw: { width, height, channels: 4 } })
        ;(type === 'image/jpeg' ? made.flatten({ background: '#000000' }).jpeg({ quality: Math.round(quality * 100) }) : made.png()).toBuffer().then((b) => done(new Blob([b], { type })))
      },
    }
  }
  class Image {
    set src(address) {
      const opened = async () => {
        if (address.startsWith('blob:')) return Buffer.from(await resolveObjectURL(address).arrayBuffer())
        const [, base64, body] = /^data:[^,]*?(;base64)?,(.*)$/s.exec(address)
        return base64 ? Buffer.from(body, 'base64') : Buffer.from(decodeURIComponent(body))
      }
      opened().then(bare).then((it) => { Object.assign(this, it); this.onload() }, (e) => this.onerror(e))
    }
  }
  const before = {}
  const own = { document: { createElement: canvas, querySelector: () => null, querySelectorAll: () => [], styleSheets: [], baseURI: 'https://app.test/' }, Image, createImageBitmap: async (blob) => ({ ...(await bare(Buffer.from(await blob.arrayBuffer()))), close() {} }) }
  for (const [name, value] of Object.entries(own)) { before[name] = globalThis[name]; globalThis[name] = value }
  t.after(() => { for (const [name, value] of Object.entries(before)) { if (value === undefined) delete globalThis[name]; else globalThis[name] = value } })
}

// ─── The pictures ──────────────────────────────────────────────────────────────────────────────────

/** A slate as the engine's svg() writes it, `width` × `height` from (-140, -40), with paper grain or without. */
const slateSvg = (width, height, { grain = true, body = '', ground = '#1f1b2e' } = {}) => {
  const box = `x="-140" y="-40" width="${width}" height="${height}"`
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="-140 -40 ${width} ${height}"><rect ${box} data-background="" fill="${ground}"/>`
    + (grain ? `<defs><filter id="sb-export-grain" filterUnits="userSpaceOnUse" ${box}><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="1" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter></defs><rect ${box} data-background-grain="" filter="url(#sb-export-grain)" opacity="0.05" pointer-events="none"/>` : '')
    + `${body}</svg>`
}
/** A photo: soft shapes with a sensor's noise on them, the same every time. */
async function photo(width, height) {
  const data = Buffer.alloc(width * height * 3)
  let n = 7
  for (let y = 0, i = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) for (let c = 0; c < 3; c += 1, i += 1) {
    n = (Math.imul(n, 1103515245) + 12345) >>> 0
    data[i] = 120 + 60 * Math.sin(x / (40 + c * 9) + y / 70) + 40 * Math.cos(y / (30 + c * 5)) + ((n >>> 16) % 9) - 4
  }
  return sharp(data, { raw: { width, height, channels: 3 } }).png().toBuffer()
}
const words = (width, height) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="60" y="${height - 60}" fill="#fff"/><text x="20" y="${height - 20}" font-size="30" font-family="sans-serif" fill="#b91c1c">Crimson words under a photo</text><path d="M10 10L${width - 10} 90" stroke="#fff" stroke-width="2"/></svg>`)
const slide = async (width, height) => new Uint8Array(await sharp(await photo(width, height)).composite([{ input: words(width, height) }]).png().toBuffer())
const small = { ...LIGHT, bytes: 10_000 }

/** The most any red, green or blue of the two differs, of 255. */
const farthest = (a, b) => { let most = 0; for (let i = 0; i < a.length; i += 1) if (i % 4 < 3) most = Math.max(most, Math.abs(a[i] - b[i])); return most }
/** The most a slide's picture may be from what was drawn, anywhere: more than this can be seen. */
const SEEN = 14

test('grain is one tile, repeated to the pixel: the PNG is a fraction of the size, and as grained as before', async (t) => {
  browser(t)
  for (const scale of [0.8, 2]) {
    const side = grainSide(scale), width = side * 8, height = 300
    const svg = slateSvg(width / scale, height / scale)
    const was = await sharp(Buffer.from(svg), { density: 72 * scale }).png().toBuffer()
    const is = Buffer.from(await (await drawPng(svg, { scale, asBinary: true })).arrayBuffer())
    assert.ok(is.length < was.length / 4, `${scale}x: ${is.length} bytes, before ${was.length}`)
    const [noise, now] = await Promise.all([was, is].map(async (b) => (await sharp(b).stats()).channels[1].stdev))
    assert.ok(now > noise * 0.8 && now < noise * 1.25, `${scale}x: the grain varies by ${now}, before ${noise}`)
    assert.equal((await sharp(is).metadata()).hasAlpha, false, 'written here, not by the browser')
    const { data } = await bare(is)
    for (let i = 0; i < data.length; i += 4) if ((i / 4) % width >= side && data[i] !== data[i - side * 4]) assert.fail(`${scale}x: not the same as ${side} pixels before at ${i / 4}`)
  }
})

test('drawPng draws the repeated grain, and a slate without grain is drawn from the very SVG the engine wrote', async (t) => {
  browser(t)
  const drawn = await drawPng(slateSvg(1000, 700), { scale: 1, asBinary: true })
  const plain = await sharp(Buffer.from(slateSvg(1000, 700))).png().toBuffer()
  assert.ok(drawn.size < plain.length / 2, `${drawn.size} bytes, the SVG as it is ${plain.length}`)
  const without = slateSvg(1000, 700, { grain: false })
  assert.equal(await repeatedGrain(without, 2), without)
  assert.equal(await repeatedGrain(slateSvg(1000, 700), 2, { tile: async () => { throw new Error('not drawn') } }), slateSvg(1000, 700), 'a tile that cannot be drawn: the grain as it was')
})

// Firefox opens an SVG the more slowly the more text it holds: 53 s for one of 18 MB, which a step on one small note made
// (2026-12-24). The time itself is not measured here, what makes it is.
test('a talk that comes close to a small note gives the browser no larger an SVG than one that does not, and every slide keeps its grain', async (t) => {
  browser(t)
  const opened = [], real = URL.createObjectURL
  URL.createObjectURL = (blob) => { opened.push(blob.size); return real.call(URL, blob) }
  t.after(() => { URL.createObjectURL = real })
  const drawn = []
  const engine = { nodes: { allNodes: [] }, options: { containerStyle: { backgroundColor: '#fbf7ec' } }, svg: ({ frame } = {}) => {
    const { x, y, width, height } = frame ?? { x: -140, y: -40, width: 4000, height: 2250 }
    if (frame) drawn.push(2667 / width)
    return slateSvg(width, height, { ground: '#fbf7ec' }).replaceAll('x="-140" y="-40"', `x="${x}" y="${y}"`).replace('viewBox="-140 -40', `viewBox="${x} ${y}`)
  } }
  const wide = [1000, 600, 300, 60, 10]
  const making = deckSlideImages(engine, wide.map((width) => ({ box: { x: 200, y: 200, width, height: width / 2 }, camera: { fill: 0.6 }, deep: width === 10, hide: [] })))
  await making.catch(() => {})
  opened.forEach((size, i) => assert.ok(size < 2e6, `the step on ${wide[i]} units: an SVG of ${(size / 1e6).toFixed(1)} MB`))
  const slides = await making
  assert.equal(opened.length, wide.length)
  assert.ok(drawn[0] < 2.5 && drawn[3] > 10 && drawn[4] > 50, `drawn at ${drawn.map((s) => s.toFixed(1))} pixels a unit`)
  for (const [i, { image }] of slides.entries()) assert.ok((await sharp(Buffer.from(image.split(',')[1], 'base64')).stats()).channels[1].stdev > 0.3, `slide ${i + 1} has its grain`)
})

test('past 4x a PNG is the engine\'s own drawing, written by the browser; 4x still has its tile', async (t) => {
  browser(t)
  const svg = slateSvg(200, 120)
  assert.deepEqual([0.5, 1, 2, 3, 4].map(grainSide), [240, 240, 480, 720, 720], '4x is the largest size in Export')
  // (counted: repeatedGrain takes a tile that fails for one that cannot be drawn, and a tile of no size is a slide without grain)
  let tiles = 0
  for (const scale of [GRAIN_MOST.scale + 0.01, 8, 16.07, 400]) assert.equal(await repeatedGrain(svg, scale, { tile: async () => { tiles += 1; return 'data:,' } }), svg, `${scale}x`)
  assert.equal(tiles, 0)
  assert.notEqual(await repeatedGrain(svg, 4), svg)
  const [four, five] = await Promise.all([4, 5].map(async (scale) => sharp(Buffer.from(await (await drawPng(svg, { scale, asBinary: true })).arrayBuffer())).metadata()))
  assert.deepEqual([four.width, four.hasAlpha, five.width, five.hasAlpha], [800, false, 1000, true], 'written here at 4x, by the browser (with its see-through part) at 5x')
})

test('a PNG written here holds the very pixels drawn, repeated or not; one that is see-through is left to the browser', async (t) => {
  browser(t)
  const [width, height] = [700, 130] // (not a whole number of strips, nor of repeats)
  const drawn = await bare(await photo(width, height))
  for (let y = 70; y < height; y += 1) for (let i = (y * width + 240) * 4; i < (y + 1) * width * 4; i += 1) drawn.data[i] = drawn.data[i - 960]
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  canvas.getContext('2d').putImageData({ data: new Uint8ClampedArray(drawn.data) })
  const made = Buffer.from(await (await packedPng(canvas, 240)).arrayBuffer())
  assert.ok((await bare(made)).data.equals(drawn.data), 'every pixel')
  const rows = pngRows(drawn.data, width, height, 240)
  assert.deepEqual([0, 69, 70, 129].map((y) => rows[y * (width * 3 + 1)]), [1, 1, 0, 0], 'rows that repeat are left as they are, for the packer to find')
  assert.equal((await sharp(made).metadata()).hasAlpha, false)
  drawn.data[3] = 254
  canvas.getContext('2d').putImageData({ data: new Uint8ClampedArray(drawn.data) })
  await assert.rejects(packedPng(canvas, 240), /see-through/)
  const clear = await drawPng(slateSvg(400, 300), { scale: 1, asBinary: true, background: '#00000000', alpha: true })
  assert.ok(clear.size)
})

test('a slide with a photo is one JPEG, close to the drawing at its words and lines too, where a browser\'s own is not', async (t) => {
  browser(t)
  const png = await slide(1200, 675)
  const light = await lightPicture(png, small)
  assert.deepEqual([...light.subarray(0, 3)], [0xff, 0xd8, 0xff])
  assert.ok(light.length < png.length / 2, `${light.length} bytes, before ${png.length}`)
  const [was, is, plain] = [await bare(png), await bare(light), await bare(await sharp(png).jpeg({ quality: LIGHT.quality }).toBuffer())]
  assert.ok(farthest(was.data, is.data) <= SEEN, `off by ${farthest(was.data, is.data)}`)
  assert.ok(farthest(was.data, plain.data) > SEEN * 3, 'an ordinary JPEG would show it at the words')
})

test('the JPEG opens at any size and stays close to any picture: the hardest colors, one color, one pixel', async () => {
  let n = 11
  const any = () => { n = (Math.imul(n, 1103515245) + 12345) >>> 0; return (n >>> 16) & 255 }
  const pictures = {
    'every pixel red, green, blue, black or white': [203, 77, () => [[255, 0, 0], [0, 255, 0], [0, 0, 255], [0, 0, 0], [255, 255, 255]][any() % 5]],
    noise: [64, 200, () => [any(), any(), any()]],
    'thin blue lines on yellow': [131, 90, (x, y) => (x % 7 && y % 11 ? [255, 255, 0] : [0, 0, 255])],
    'one color': [300, 41, () => [247, 240, 230]],
    'one pixel': [1, 1, () => [12, 200, 99]],
    'nine by one': [9, 1, (x) => [x * 28, 0, 255 - x * 28]],
  }
  for (const [name, [width, height, color]] of Object.entries(pictures)) {
    const drawn = new Uint8ClampedArray(width * height * 4)
    for (let i = 0; i < width * height; i += 1) drawn.set([...color(i % width, Math.floor(i / width)), 255], i * 4)
    const jpeg = Buffer.from(closeJpeg(drawn, width, height, LIGHT))
    const opened = await sharp(jpeg, { failOn: 'warning' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    assert.deepEqual([opened.info.width, opened.info.height], [width, height], name)
    assert.ok(farthest(drawn, opened.data) <= SEEN, `${name}: off by ${farthest(drawn, opened.data)}`)
    const { chromaSubsampling, isProgressive } = await sharp(jpeg).metadata()
    assert.deepEqual([chromaSubsampling, isProgressive], ['4:4:4', false], 'every pixel\'s own color, and the kind every viewer opens')
  }
})

test('a slide that is small already, or see-through, stays the PNG it was', async (t) => {
  browser(t)
  const png = await slide(400, 225)
  const kept = await lightPicture(png, { ...small, bytes: png.length })
  assert.ok(kept === png, 'small: as it was')
  const clear = new Uint8Array(await sharp(await photo(400, 225)).ensureAlpha(0.5).png().toBuffer())
  const left = await lightPicture(clear, small)
  assert.ok(left === clear, 'see-through: as it was')
})

/** An engine whose slate holds a photo over its whole width, and words. */
const engineOf = async (width, height) => {
  const picture = `data:image/png;base64,${(await photo(width, height)).toString('base64')}`
  const body = `<image href="${picture}" x="-140" y="-40" width="${width}" height="${height}"/><rect x="-100" y="0" width="300" height="60" fill="#ffffff"/><text x="-90" y="40" font-size="30" fill="#b91c1c">Crimson words</text>`
  return { nodes: { allNodes: [] }, options: { containerStyle: { backgroundColor: '#ffffff' } }, svg: () => slateSvg(width, height, { grain: false, body }) }
}

test('a PNG past the size asked for has fewer pixels, and says how many; one that asks for no such size keeps every pixel', async (t) => {
  browser(t)
  const engine = await engineOf(640, 400)
  const heard = []
  const whole = await slatePng(engine, { scale: 1, asBinary: true }, (_, said) => heard.push(said))
  const most = Math.round(whole.size / 3)
  const sent = await slatePng(engine, { scale: 1, asBinary: true, maxBytes: most }, (_, said) => heard.push(said))
  assert.ok(whole.size > most && sent.size <= most, `${sent.size} of ${most}`)
  assert.ok(sent.size > most / 3, `not smaller than it has to be: ${sent.size} of ${most}`)
  const { width, height } = await sharp(Buffer.from(await sent.arrayBuffer())).metadata()
  assert.deepEqual(heard, [{ missing: 0 }, { missing: 0, smaller: { width, height, bytes: sent.size, full: whole.size } }])
  assert.equal((await sharp(Buffer.from(await whole.arrayBuffer())).metadata()).width, 640)
})

test('the dialog: 1x and 2x stay small enough to email and say what was saved; 4x is every pixel; the other pictures ask for no such size', () => {
  assert.equal(PNG_MAIL_BYTES, 15e6)
  assert.equal(smallerPngWords({ width: 4100, height: 3350, bytes: 14_200_000, full: 38_400_000 }), 'At this size the PNG is 38 MB, too large to email. Saved it at 4,100 × 3,350 pixels (14 MB). Choose 4x to save it however large it is.')
  const dialog = read('web/app/imports/ui/components/slate/SlateExport.jsx')
  assert.match(dialog, /onExport\('png', \{ scale, .*\.\.\.\(pngScale < 4 && \{ maxBytes: PNG_MAIL_BYTES \}\)/)
  assert.match(dialog, /if \(said\?\.smaller\) msg\(smallerPngWords\(said\.smaller\), gray\)/)
  assert.match(dialog, /if \(said\?\.smaller\) dl\.download = fileName\('png'\)/, 'the file is named for a size only when it has it')
  assert.equal(dialog.match(/maxBytes/g).length, 1)
})

test('PowerPoint and the presentation PDF hold the light slides; the pictures a tool gets are whole PNGs', async (t) => {
  browser(t)
  const engine = await engineOf(1600, 900)
  const steps = [{ box: { x: -140, y: -40, width: 1600, height: 900 }, camera: { fill: 1 }, hide: [], kicker: 'Site visit', caption: 'What we saw', speakerNotes: '' }]
  const [tool] = await deckSlideImages(engine, steps)
  const whole = Buffer.from(tool.image.split(',')[1], 'base64')
  assert.equal((await sharp(whole).metadata()).format, 'png')
  assert.ok(whole.length > LIGHT.bytes)
  const made = await deckPptxBytes(engine, steps, { title: 'Visit' })
  const parts = new Map([...readZip(Buffer.from(made.bytes))].map(([name, open]) => [name, open()]))
  assert.deepEqual([...parts.keys()].filter((name) => name.includes('media')), ['ppt/media/image1.jpeg'])
  assert.ok(made.bytes.length < whole.length / 2, `${made.bytes.length} bytes, its picture alone ${whole.length}`)
  const [was, is] = [await bare(whole), await bare(parts.get('ppt/media/image1.jpeg'))]
  assert.ok(farthest(was.data, is.data) <= SEEN)
  const pdf = Buffer.from((await deckPdfBytes(engine, steps, { title: 'Visit' })).bytes)
  assert.ok(pdf.length < whole.length / 2)
  assert.equal(pdf.toString('latin1').match(/\/Subtype \/Image/g).length, 1, 'one picture on the page')
})

// ─── The finished slide, as a viewer draws it: never at its own size ───────────────────────────────

/** The pictures of a presentation PDF's first page, in the order they are drawn: { color (RGB), clear (one value a pixel, or null) }. */
async function picturesOnPage(bytes) {
  const pdf = await PDFDocument.load(bytes), page = pdf.getPage(0)
  const stream = page.node.normalizedEntries().Contents.asArray().map((ref) => { const it = pdf.context.lookup(ref); return Buffer.from(it instanceof PDFRawStream ? decodePDFRawStream(it).decode() : it.getUnencodedContents()).toString('latin1') }).join('\n')
  const held = page.node.Resources().lookup(PDFName.of('XObject'))
  const open = async (it) => {
    const [width, height] = ['Width', 'Height'].map((name) => it.dict.lookup(PDFName.of(name)).asNumber())
    if (it.dict.lookup(PDFName.of('Filter')) === PDFName.of('DCTDecode')) return sharp(Buffer.from(it.contents)).raw().toBuffer({ resolveWithObject: true })
    const data = Buffer.from(decodePDFRawStream(it).decode())
    return { data, info: { width, height, channels: data.length / width / height } }
  }
  return Promise.all([...stream.matchAll(/\/(\S+) Do/g)].map(async ([, name]) => {
    const it = held.lookup(PDFName.of(name)), clear = it.dict.lookup(PDFName.of('SMask'))
    return { color: await open(it), clear: clear ? await open(clear) : null }
  }))
}
/** And a PowerPoint file's first slide's. */
async function picturesOnSlide(bytes) {
  const parts = readZip(Buffer.from(bytes)), text = (name) => parts.get(name)().toString('utf8')
  const files = new Map([...text('ppt/slides/_rels/slide1.xml.rels').matchAll(/<Relationship [^>]*>/g)].map(([it]) => [/ Id="([^"]*)"/.exec(it)[1], / Target="\.\.\/([^"]*)"/.exec(it)?.[1]]))
  return Promise.all([...text('ppt/slides/slide1.xml').matchAll(/<a:blip r:embed="(\w+)"/g)].map(async ([, id]) => {
    const file = parts.get(`ppt/${files.get(id)}`)(), raw = (it) => it.raw().toBuffer({ resolveWithObject: true })
    const { hasAlpha } = await sharp(file).metadata()
    return { color: await raw(sharp(file).removeAlpha()), clear: hasAlpha ? await raw(sharp(file).extractChannel('alpha')) : null }
  }))
}
/** The pictures over one another at another size. As PDF viewers do it: a picture's colors are scaled on their own, what is see-through on its own. */
async function drawnAt(pictures, width, height) {
  const scaled = async ({ data, info }) => sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } }).resize(width, height, { fit: 'fill', kernel: 'linear' }).raw().toBuffer()
  const page = new Float64Array(width * height * 3).fill(255)
  for (const { color, clear } of pictures) {
    const [colors, shown] = [await scaled(color), clear && await scaled(clear)]
    const each = shown ? shown.length / width / height : 0
    for (let i = 0; i < page.length; i += 1) { const on = shown ? shown[Math.floor(i / 3) * each] / 255 : 1; page[i] = colors[i] * on + page[i] * (1 - on) }
  }
  return page
}

test('a pale slide drawn at another size, from the PDF or the PowerPoint file, is the slide: no lines around its words', async (t) => {
  browser(t)
  const [width, height] = [1600, 900], ground = '#f6efe4'
  const picture = `data:image/png;base64,${(await photo(640, height)).toString('base64')}`
  const said = [40, 28, 20, 16, 13].map((size, i) => `<text x="-90" y="${60 + i * 150}" font-size="${size}" font-family="sans-serif" fill="${i % 2 ? '#1f2937' : '#e2552b'}">Walk the timeline: facts in order, what people saw and knew</text>`).join('')
  const body = `<image href="${picture}" x="820" y="-40" width="640" height="${height}"/><rect x="-100" y="640" width="700" height="120" fill="#ffffff" stroke="#e2552b"/><text x="-80" y="710" font-size="26" fill="#1f2937">Set the frame</text>${said}`
  const engine = { nodes: { allNodes: [] }, options: { containerStyle: { backgroundColor: ground } }, svg: () => slateSvg(width, height, { body, ground }) }
  const steps = [{ box: { x: -140, y: -40, width, height }, camera: { fill: 1 }, hide: [] }]
  const whole = Buffer.from((await deckSlideImages(engine, steps))[0].image.split(',')[1], 'base64')
  assert.ok(whole.length > LIGHT.bytes, 'large enough to be made lighter')
  const drawn = [{ color: await sharp(whole).removeAlpha().raw().toBuffer({ resolveWithObject: true }), clear: null }]
  const files = { PDF: await picturesOnPage((await deckPdfBytes(engine, steps, {})).bytes), PowerPoint: await picturesOnSlide((await deckPptxBytes(engine, steps, {})).bytes) }
  for (const [file, pictures] of Object.entries(files)) {
    for (const [w, h] of [[960, 540], [1467, 825], [640, 360]]) {
      const [was, is] = [await drawnAt(drawn, w, h), await drawnAt(pictures, w, h)]
      let past = 0, most = 0
      for (let i = 0; i < was.length; i += 1) { const off = Math.abs(was[i] - is[i]); if (off > SEEN) past += 1; if (off > most) most = off }
      assert.equal(past, 0, `${file} at ${w} × ${h}: ${past} values are off, by up to ${Math.round(most)}`)
    }
    assert.ok(pictures.length === 1 && !pictures[0].clear, `${file}: one picture, nothing of it see-through (a viewer may scale that in a way of its own)`)
  }
})

test('a slide whose camera is turned is as light, and nothing of it is see-through', async (t) => {
  browser(t)
  const engine = await engineOf(1600, 900)
  engine.options.containerStyle.backgroundColor = '#1f1b2e'
  const { bytes } = await deckPptxBytes(engine, [{ box: { x: -140, y: -40, width: 1600, height: 900 }, camera: { fill: 1, roll: 4 }, hide: [] }], { title: 'Turned' })
  const names = [...readZip(Buffer.from(bytes)).keys()].filter((name) => name.includes('media'))
  assert.deepEqual(names, ['ppt/media/image1.jpeg'])
})

test('after "Remove style" a talk of large slides keeps every step, on its notes, and every caption as text', async (t) => {
  browser(t)
  const note = (id, xPos, text) => ({ options: { id, xPos, yPos: 100, width: 180, height: 90, text, fontSize: 18, shape: 'rectangle', backgroundColor: '#eeeeee', fontColor: '#222222' }, relationships: { associations: [] } })
  const slate = { _id: 's1', shareId: 'abc', options: { name: 'Bees', containerStyle: { backgroundColor: '#ffffff' } }, nodes: [note('a', 100, 'Why bees matter'), note('b', 400, 'Two hives by the pond'), note('c', 700, 'Plant wildflowers')] }
  const { slate: worn, deck: made } = wearStyle(slate, { id: 'neon' }, { name: 'Bees' })
  const deck = { ...made, steps: made.steps.map((step, i) => ({ ...step, narrative: `Our words ${i}` })) }
  const row = { _id: 'p', userId: 'u', name: 'Bees', style: { id: 'neon' }, deck, viewpoints: deck.steps }
  const steps = await presentationSteps({ shareId: 'abc', slateJSON: { ...takeOffStyle(worn), _id: 's1', shareId: 'abc' }, call: async () => ({ presentations: [row] }) })
  assert.equal(steps.length, deck.steps.length)
  // Each frame is drawn as asked for, with a photo in it, so every slide is a large one.
  const picture = `data:image/png;base64,${(await photo(1600, 900)).toString('base64')}`, asked = []
  const engine = { nodes: { allNodes: [] }, options: { containerStyle: { backgroundColor: '#ffffff' } }, svg: ({ frame }) => {
    const { x, y, width, height } = frame ?? { x: 80, y: 80, width: 820, height: 130 }
    if (frame) asked.push(frame)
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${width} ${height}"><image href="${picture}" x="${x}" y="${y}" width="${width}" height="${height}" preserveAspectRatio="none"/></svg>`
  } }
  const { bytes, pages } = await deckPptxBytes(engine, steps, { title: 'Bees' })
  assert.equal(pages, steps.length, 'no step is lost')
  const parts = readZip(Buffer.from(bytes))
  steps.forEach((step, i) => {
    assert.ok(parts.has(`ppt/media/image${i + 1}.jpeg`), `slide ${i + 1} is a light picture`)
    const words = [...parts.get(`ppt/slides/slide${i + 1}.xml`)().toString('utf8').matchAll(/<a:t>([^<]*)/g)].map((m) => m[1]).join(' ')
    assert.ok(words.includes(`Our words ${i}`), `slide ${i + 1} has its caption as text: ${words}`)
    const f = asked[i]
    assert.ok(slate.nodes.some(({ options: o }) => o.xPos < f.x + f.width && o.xPos + o.width > f.x && o.yPos < f.y + f.height && o.yPos + o.height > f.y), `slide ${i + 1} shows a note`)
  })
})
