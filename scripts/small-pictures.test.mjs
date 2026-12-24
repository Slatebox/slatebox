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
import { clearWhatIsRight, grainSide, LIGHT, lightPicture, packedPng, pngRows, repeatedGrain } from '../web/app/imports/ui/common/smallPictures.mjs'
import { drawPng, slatePng } from '../web/app/imports/ui/common/slatePicture.mjs'
import { deckPdfBytes, deckPptxBytes, deckSlideImages, PNG_MAIL_BYTES, smallerPngWords } from '../web/app/imports/ui/components/slate/slatePdf.js'

const sharp = createRequire(new URL('../web/app/package.json', import.meta.url))('sharp')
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
const slateSvg = (width, height, { grain = true, body = '' } = {}) => {
  const box = `x="-140" y="-40" width="${width}" height="${height}"`
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="-140 -40 ${width} ${height}"><rect ${box} data-background="" fill="#1f1b2e"/>`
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
const together = async ({ png, over }) => bare(over ? await sharp(png).composite([{ input: over }]).png().toBuffer() : png)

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

test('a slide with a photo is a JPEG with its words and lines put back over it: smaller, and no pixel is off by more than can be seen', async (t) => {
  browser(t)
  const png = await slide(1200, 675)
  const light = await lightPicture(png, small)
  assert.ok(light.over, 'two pictures')
  assert.deepEqual([...light.png.subarray(0, 3)], [0xff, 0xd8, 0xff])
  const bytes = light.png.length + light.over.length
  assert.ok(bytes < png.length / 2, `${bytes} bytes, before ${png.length}`)
  const [was, is, alone] = [await bare(png), await together(light), await bare(light.png)]
  assert.ok(farthest(was.data, is.data) <= LIGHT.differs, `off by ${farthest(was.data, is.data)}`)
  assert.ok(farthest(was.data, alone.data) > LIGHT.differs * 3, 'the JPEG alone would show it at the words')
})

test('a slide that is small already, or see-through, stays the PNG it was', async (t) => {
  browser(t)
  const png = await slide(400, 225)
  const kept = await lightPicture(png, { ...small, bytes: png.length })
  assert.ok(kept.png === png && !kept.over, 'small: as it was')
  const clear = new Uint8Array(await sharp(await photo(400, 225)).ensureAlpha(0.5).png().toBuffer())
  const left = await lightPicture(clear, small)
  assert.ok(left.png === clear && !left.over, 'see-through: as it was')
})

test('only the parts the JPEG shows wrong are kept, whole', () => {
  const drawn = new Uint8ClampedArray(20 * 10 * 4).fill(255), packed = drawn.slice()
  packed[(3 * 20 + 9) * 4 + 2] = 255 - LIGHT.differs - 1 // one pixel, in the second part of the first row
  packed[0] = 255 - LIGHT.differs // as far as may be
  assert.deepEqual(clearWhatIsRight(drawn, packed, 20, 10), { kept: 1, parts: 6 })
  const left = Array.from({ length: 200 }, (_, i) => drawn[i * 4 + 3])
  assert.equal(clearWhatIsRight(drawn, packed, 20, 10), null, 'one with see-through parts is left alone')
  assert.ok(left.every((alpha, i) => alpha === (i % 20 >= 8 && i % 20 < 16 && i < 160 ? 255 : 0)))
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
  assert.deepEqual([...parts.keys()].filter((name) => name.includes('media')), ['ppt/media/image1.jpeg', 'ppt/media/over1.png'])
  assert.ok(made.bytes.length < whole.length / 2, `${made.bytes.length} bytes, its picture alone ${whole.length}`)
  const [was, is] = [await bare(whole), await together({ png: parts.get('ppt/media/image1.jpeg'), over: parts.get('ppt/media/over1.png') })]
  assert.ok(farthest(was.data, is.data) <= LIGHT.differs)
  const pdf = Buffer.from((await deckPdfBytes(engine, steps, { title: 'Visit' })).bytes)
  assert.ok(pdf.length < whole.length / 2)
  assert.equal(pdf.toString('latin1').match(/\/Subtype \/Image/g).length, 3, 'the JPEG, the PNG over it and what is see-through of that')
})

test('a slide whose camera is turned is as light, and nothing of it is see-through', async (t) => {
  browser(t)
  const engine = await engineOf(1600, 900)
  engine.options.containerStyle.backgroundColor = '#1f1b2e'
  const { bytes } = await deckPptxBytes(engine, [{ box: { x: -140, y: -40, width: 1600, height: 900 }, camera: { fill: 1, roll: 4 }, hide: [] }], { title: 'Turned' })
  const names = [...readZip(Buffer.from(bytes)).keys()].filter((name) => name.includes('media'))
  assert.deepEqual(names, ['ppt/media/image1.jpeg', 'ppt/media/over1.png'])
})
