// The editable PowerPoint file shows what the canvas shows (review of 2026-12-21): a slate drawn smaller to fit
// PowerPoint's largest slide keeps every size in proportion; a note's words sit where the canvas puts them, each
// paragraph in its own look, a long word whole; a photo of any kind arrives, upright and in its note's outline, from the
// note, this install's storage or a public address; one that cannot be had keeps its note and is said.
// The files are opened again here and read back (pptx-native.mjs, server/infographics/{export,photos,pptx-text}.mjs).
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/editable-pptx-faithful.test.mjs
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'
import { readZip } from '../web/app/server/diagram-import/zip.mjs'
import { editablePptxOf } from '../web/app/server/actions/slate-editable.mjs'
import { pptxLinesOf } from '../web/app/server/infographics/export.mjs'
import { fittedWords, measureWords, pacer, rulerOf, unfittedWarnings, wrapWords } from '../web/app/server/infographics/pptx-text.mjs'
import { editablePptxSteps } from '../web/app/imports/api/common/infographics/pptx-native.mjs'
import { photoPng } from './editable-files/hard-slate.mjs'
import { drawPicture } from '../web/app/server/common/picture-worker.mjs'
import { pictureTurn } from '../web/app/server/common/picture-turns.mjs'
import { EXPORT_PIXELS, photoBook, photoFrom } from '../web/app/server/infographics/photos.mjs'

const sharp = createRequire(new URL('../web/app/package.json', import.meta.url))('sharp')
const { window } = new JSDOM('')
const A = 'http://schemas.openxmlformats.org/drawingml/2006/main'
const P = 'http://schemas.openxmlformats.org/presentationml/2006/main'
const tags = (el, ns, name) => [...el.getElementsByTagNameNS(ns, name)]
const PX = 9525
const note = (id, text, x, y, width, height, more = {}) => ({
  options: { id, text, xPos: x, yPos: y, width, height, vectorPath: 'rectangle', backgroundColor: '#ffffff', borderColor: '#334155', borderWidth: 1, fontFamily: 'Inter', fontSize: 16, fontColor: '#0f172a', textXAlign: 'center', textYAlign: 'middle', opacity: 1, ...more },
  relationships: { associations: [] },
})
const slateOf = (...nodes) => ({ _id: 's', shareId: 's', userId: 'owner', revision: 1, options: { name: 'Faithful', containerStyle: { backgroundColor: '#ffffff' } }, nodes })
async function read(slate, deps = {}) {
  const { made } = await editablePptxOf(slate, deps)
  const files = new Map([...readZip(Buffer.from(made.bytes))].map(([name, open]) => [name, open()]))
  const slide = new window.DOMParser().parseFromString(files.get('ppt/slides/slide1.xml').toString('utf8'), 'application/xml')
  assert.equal(slide.getElementsByTagName('parsererror').length, 0, 'well-formed XML')
  const shapes = tags(slide, P, 'sp')
  const saying = (words) => shapes.find((s) => tags(s, A, 't').map((t) => t.textContent).join('\n') === words)
  return { made, files, slide, shapes, saying, pictures: tags(slide, P, 'pic'), media: [...files.keys()].filter((name) => name.startsWith('ppt/media/')), size: tags(new window.DOMParser().parseFromString(files.get('ppt/presentation.xml').toString('utf8'), 'application/xml'), P, 'sldSz')[0] }
}
const attr = (el, ns, name, key) => Number(tags(el, ns, name)[0].getAttribute(key))
const boxOf = (el) => ({ x: attr(el, A, 'off', 'x') / PX, y: attr(el, A, 'off', 'y') / PX, w: Number(tags(el, A, 'ext').find((e) => e.hasAttribute('cx')).getAttribute('cx')) / PX, h: Number(tags(el, A, 'ext').find((e) => e.hasAttribute('cy')).getAttribute('cy')) / PX })
const near = (got, want, by, what) => assert.ok(Math.abs(got - want) <= by, `${what}: ${got}, not ${want}`)

test('a slate larger than the largest slide is drawn smaller all together: words, insets, borders, corners, shadows, glows, labels', async () => {
  const look = { borderWidth: 4, elevation: 'e3', vectorPath: 'roundedrectangle', textXAlign: 'left', glow: { color: '#22c55e', radius: 14, opacity: 0.7 } }
  const build = (far) => {
    const slate = slateOf(note('a', 'Left note', 0, 0, 220, 110, look), note('b', 'Right note', far, 0, 220, 110))
    slate.nodes[0].relationships.associations.push({ id: 'l', parentId: 'a', childId: 'b', showChildArrow: true, lineColor: '#475569', lineWidth: 6, label: 'a label' })
    return read(slate)
  }
  const [small, large] = [await build(600), await build(10780)]
  const fit = 5376 / 11080
  const shape = (r) => r.saying('Left note')
  const measures = {
    'the words': (r) => attr(shape(r), A, 'rPr', 'sz'),
    'the left inset': (r) => attr(shape(r), A, 'bodyPr', 'lIns'),
    'the top inset': (r) => attr(shape(r), A, 'bodyPr', 'tIns'),
    'the border': (r) => attr(shape(r), A, 'ln', 'w'),
    'the corner': (r) => Number(tags(shape(r), A, 'gd')[0].getAttribute('fmla').replace('val ', '')) * boxOf(shape(r)).h,
    'the shadow\'s blur': (r) => attr(shape(r), A, 'outerShdw', 'blurRad'),
    'the shadow\'s distance': (r) => attr(shape(r), A, 'outerShdw', 'dist'),
    'the glow': (r) => attr(shape(r), A, 'glow', 'rad'),
    'the note': (r) => boxOf(shape(r)).w,
    'the label\'s words': (r) => attr(r.saying('a label'), A, 'rPr', 'sz'),
    'the label\'s chip': (r) => boxOf(r.saying('a label')).h,
  }
  for (const [what, of] of Object.entries(measures)) near(of(large) / of(small), fit, 0.01, what)
  assert.equal(large.size.getAttribute('cx'), '51206400')
  near(Number(large.size.getAttribute('cy')) / PX, Math.max(96, 190 * fit), 1, 'the slide is as tall as the slate drawn smaller, not taller')
  assert.ok(large.made.warnings.some((w) => /largest slide/.test(w)))
})

test('each paragraph keeps its own size, color and weight', async () => {
  const { saying } = await read(slateOf(note('n', 'Title here\nsmaller\nplain', 0, 0, 260, 110, { fontSize: 24, fontWeight: 'bold', textLines: [null, { fontSize: 12, color: '#dc2626', weight: 'normal' }, { fontSize: 14 }] })))
  const runs = tags(saying('Title here\nsmaller\nplain'), A, 'rPr').map((r) => [r.getAttribute('sz'), r.getAttribute('b'), attrColor(r)])
  assert.deepEqual(runs, [['1800', '1', '0F172A'], ['900', '0', 'DC2626'], ['1050', '1', '0F172A']])
})
const attrColor = (r) => tags(r, A, 'srgbClr')[0].getAttribute('val')

test('the words sit where the canvas puts them: a note\'s own insets, a nudge, a shape\'s calm part, room for its link', async () => {
  const at = async (more) => {
    const { shapes } = await read(slateOf(note('n', 'Some words', 0, 0, 260, 100, more)))
    const el = tags(shapes[0], A, 'bodyPr')[0]
    return ['lIns', 'rIns', 'tIns', 'bIns'].map((k) => Math.round(Number(el.getAttribute(k)) / PX))
  }
  assert.deepEqual(await at({}), [6, 6, 5, 5])
  assert.deepEqual(await at({ textInset: { left: 0.4, right: 0, top: 0, bottom: 0 } }), [110, 6, 5, 5], 'the words start 0.4 of the way in')
  assert.deepEqual(await at({ textInset: { left: 0.1, right: 0.2, top: 0.3, bottom: 0.1 }, textXAlign: 'left', textYAlign: 'top' }), [31, 59, 35, 5])
  assert.deepEqual(await at({ textXAlign: 'right', textYAlign: 'bottom', textInset: { right: 0.1, bottom: 0.2 } }), [7, 31, 5, 25])
  assert.deepEqual(await at({ textXAlign: 'left', textOffset: { x: 20, y: 0 } }), [25, 0, 5, 5])
  assert.deepEqual(await at({ textOffset: { x: 0, y: 50, width: 40, height: 20 } }), [6, 6, 5, 5], 'an old note\'s measurement is no nudge')
  const diamond = await at({ vectorPath: 'diamond' })
  assert.deepEqual(diamond.slice(0, 2), [58, 58], 'a diamond\'s words keep to its middle')
  assert.deepEqual((await at({ link: { show: true, data: 'https://x.example' } })).slice(0, 2), [34, 34])
  // a drawn outline with a calm part of its own
  assert.deepEqual((await at({ vectorPath: 'M0 0H100V60H0Z', shape: 'custom', textBox: { x: 0.5, y: 0, w: 0.5, h: 1 } })).slice(0, 2), [136, 6])
})

test('a word the canvas shrinks to keep whole is written that small, so PowerPoint does not cut it; a web address still breaks', async () => {
  const size = async (text, more = {}) => {
    const { saying } = await read(slateOf(note('n', text, 0, 0, 180, 90, { fontSize: 20, ...more })))
    return attr(saying(text), A, 'rPr', 'sz') / 75
  }
  assert.equal(await size('Two short words'), 20)
  const shrunk = await size('Betriebswerkbauunterbeamte')
  assert.ok(shrunk < 14 && shrunk > 9, `${shrunk} px`)
  assert.equal(await size('https://slatebox.com/a/long/path/that/goes/on/and/on'), 20)
  assert.ok(await size('Categories of work', { width: 90, vectorPath: 'diamond' }) < 12, 'a diamond\'s words fit its middle')
  // letters of any script count
  assert.equal(await size('来週の計画'), 20)
})

test('a circle on a wide note stays round', async () => {
  const { shapes } = await read(slateOf(note('n', 'Wide', 0, 0, 300, 140, { vectorPath: 'circle' })))
  const xs = tags(tags(shapes[0], A, 'custGeom')[0], A, 'pt').map((p) => Number(p.getAttribute('x')) / PX)
  assert.deepEqual([Math.min(...xs), Math.max(...xs)].map(Math.round), [80, 220])
})

const DATA = (type, bytes) => `data:image/${type};base64,${bytes.toString('base64')}`
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 120"><rect width="240" height="120" fill="#7dd3fc"/><circle cx="170" cy="45" r="24" fill="#f97316"/></svg>'
const photo = (id, x, more = {}) => note(id, '', x, 0, 200, 100, { imageFit: 'cover', ...more })
async function shownAs(files, slide, i = 0) {
  const rel = tags(tags(slide, P, 'pic')[i], A, 'blip')[0].getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed')
  const target = new RegExp(`Id="${rel}"[^>]*Target="\\.\\./([^"]+)"`).exec(files.get('ppt/slides/_rels/slide1.xml.rels').toString('utf8'))[1]
  const bytes = files.get(`ppt/${target}`)
  const { data, info } = await sharp(bytes).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const at = (fx, fy) => { const k = (Math.floor(fy * info.height) * info.width + Math.floor(fx * info.width)) * info.channels; return [...data.subarray(k, k + 3)] }
  return { target, bytes, at, width: info.width, height: info.height, format: (await sharp(bytes).metadata()).format }
}

test('a WebP, a GIF, an SVG and a sideways phone photo arrive as pictures PowerPoint draws, from the note or from an address', async () => {
  const png = photoPng(480, 240)
  const kinds = {
    webp: [await sharp(png).webp().toBuffer(), 'webp'],
    gif: [await sharp(png).gif().toBuffer(), 'gif'],
    'svg+xml': [Buffer.from(SVG), 'svg'],
    jpeg: [await sharp(png).jpeg().toBuffer(), 'jpg'],
    turned: [await sharp(png).rotate(-90).jpeg().withMetadata({ orientation: 6 }).toBuffer(), 'jpg'],
  }
  for (const [kind, [bytes, ext]] of Object.entries(kinds)) {
    for (const from of ['the note', 'an address']) {
      const image = from === 'the note' ? DATA(kind === 'turned' ? 'jpeg' : kind, bytes) : `https://cdn.example/a.${ext}`
      const { files, slide, pictures, made } = await read(slateOf(photo('p', 0, { image })), { fetchInfographicImage: async () => bytes })
      assert.equal(pictures.length, 1, `${kind} from ${from}: ${made.warnings.join(' ')}`)
      const shown = await shownAs(files, slide)
      assert.ok(['png', 'jpeg'].includes(shown.format), shown.format)
      near(shown.width / shown.height, 2, 0.01, `${kind}: the photo stands as the canvas shows it`)
      const [r, , b] = shown.at(0.72, 0.35)
      assert.ok(r > 220 && b < 110, `${kind}: the sun is where it was (${shown.at(0.72, 0.35)})`)
    }
  }
  // an SVG written in the address itself, not as base64
  const plain = await read(slateOf(photo('p', 0, { image: `data:image/svg+xml,${encodeURIComponent(SVG)}` })))
  assert.equal(plain.pictures.length, 1, plain.made.warnings.join(' '))
  assert.ok((await shownAs(plain.files, plain.slide)).width >= 400, 'drawn for the size of its note')
})

test('the same photo on many notes is in the file once, and read once', async () => {
  let asked = 0
  const image = 'https://cdn.example/a.png'
  const { pictures, media } = await read(slateOf(...[0, 1, 2, 3, 4].map((i) => photo(`p${i}`, i * 220, { image })), photo('same', 1100, { image: DATA('png', photoPng()) })), { fetchInfographicImage: async () => { asked += 1; return photoPng() } })
  assert.equal(pictures.length, 6)
  assert.equal(media.length, 1)
  assert.equal(asked, 1)
})

test('a photo this install stores is read from its storage; no public fetch is asked, and any other address still goes there', async () => {
  const read1 = []
  const deps = { readStoredPicture: async (url) => { read1.push(url); return /\/files\//.test(url) ? photoPng() : null } }
  for (const image of ['/files/2026/12/21/u_a_b.png', 'http://localhost:3000/files/2026/12/21/u_a_b.png', 'http://slates.lan/files/2026/12/21/u_a_b.png']) {
    const { pictures, made } = await read(slateOf(photo('p', 0, { image })), deps)
    assert.equal(pictures.length, 1, `${image}: ${made.warnings.join(' ')}`)
  }
  assert.equal(read1.length, 3)
  // the guard is as strict as it was: an address on this machine that is not a stored photo is refused, and said
  for (const image of ['http://localhost:3000/admin.png', 'https://127.0.0.1/a.png', 'https://metadata.internal/a.png']) {
    const { pictures, made } = await read(slateOf(photo('p', 0, { image })), deps)
    assert.equal(pictures.length, 0)
    assert.match(made.warnings.join(' '), /is left out: its address (is not public|does not start with https)\. Its note is kept\./)
  }
})

test('photos as large as an upload may be are in the file, made as large as their notes need, and many of them still fit one file', async () => {
  // noise does not compress: more than 10 MB, as a phone's own photo would be
  const [w, h] = [3600, 2700]
  const pixels = randomBytes(w * h * 3)
  // (each with its own band of color: the same photo twice is in the file once)
  const taken = (i) => sharp(pixels.fill(i * 20, 0, w * 3 * 200), { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 97 }).toBuffer()
  const large = await taken(0)
  assert.ok(large.length > 9.5 * 1024 * 1024 && large.length < 20 * 1024 * 1024, `${large.length}`)
  const limits = []
  const photos = new Map()
  for (let i = 0; i < 12; i += 1) photos.set(`/files/${i}.jpg`, await taken(i))
  const readStoredPicture = async (url, most) => { limits.push(most); return photos.get(url) ?? large }
  const one = await read(slateOf(photo('p', 0, { image: '/files/a.jpg', width: 400, height: 300 })), { readStoredPicture })
  assert.equal(one.pictures.length, 1, one.made.warnings.join(' '))
  assert.equal(limits[0], 20 * 1024 * 1024)
  assert.deepEqual(one.made.warnings.filter((w2) => /photo/i.test(w2)), [])
  const shown = await sharp(one.files.get(one.media[0])).metadata()
  assert.deepEqual([shown.width, shown.height], [1200, 900], 'three pixels for each unit of the note')
  const many = await read(slateOf(...Array.from({ length: 12 }, (_, i) => photo(`p${i}`, i * 1020, { image: `/files/${i}.jpg`, width: 1000, height: 750 }))), { readStoredPicture })
  assert.equal(many.pictures.length, 12, many.made.warnings.join(' '))
  assert.equal(many.media.length, 12)
  assert.ok(many.made.bytes.length < 12 * 1024 * 1024)
})

// Pictures whose files are small and whose pixels are many, stored in every way.
const large = (side) => sharp({ create: { width: side, height: side, channels: 3, background: '#2858c8' }, limitInputPixels: false })

test('a photo of too many pixels is left out and named, whatever its kind; the others and its note are kept', async () => {
  const kinds = {
    webp: await large(6400).webp({ lossless: true, effort: 0 }).toBuffer(), gif: await large(6400).gif({ effort: 1 }).toBuffer(),
    jpeg: await large(6400).jpeg({ progressive: true, quality: 40 }).toBuffer(), png: await large(6400).png({ progressive: true, compressionLevel: 1 }).toBuffer(),
    turned: await large(6400).jpeg({ quality: 40 }).withMetadata({ orientation: 6 }).toBuffer(),
  }
  const files = new Map(Object.entries(kinds).map(([kind, bytes]) => [`/files/${kind}.bin`, bytes]))
  // (one read a few rows at a time and not drawn again may have more)
  files.set('/files/in-order.jpg', await large(6400).jpeg({ quality: 40 }).toBuffer())
  const { pictures, saying, made } = await read(slateOf(...[...files.keys()].map((image, i) => note(`p${i}`, image.slice(7), i * 220, 0, 200, 100, { image }))), { readStoredPicture: async (url) => files.get(url) })
  assert.equal(pictures.length, 1, made.warnings.join(' '))
  assert.deepEqual(made.warnings.filter((words) => /left out/.test(words)).sort(), Object.keys(kinds).map((kind) => `The photo on "${kind}.bin" is left out: it has too many pixels. Its note is kept.`).sort())
  for (const kind of Object.keys(kinds)) assert.ok(saying(`${kind}.bin`))
})

test('one picture on several addresses is decoded once, for the largest note it is on', async () => {
  const bytes = await sharp(photoPng(1600, 800)).webp().toBuffer()
  const slate = slateOf(...[200, 500, 300, 250].map((width, i) => photo(`p${i}`, i * 600, { image: `/files/${i}.webp`, width, height: width / 2 })))
  const { pictures, media, files } = await read(slate, { readStoredPicture: async () => Buffer.from(bytes) })
  assert.equal(pictures.length, 4)
  assert.equal(media.length, 1)
  assert.equal((await sharp(files.get(media[0])).metadata()).width, 1600)
  const book = photoBook()
  const [a, b] = await Promise.all([photoFrom(Buffer.from(bytes), { book }), photoFrom(Buffer.from(bytes), { book })])
  assert.equal(a, b)
  assert.equal(EXPORT_PIXELS - book.left, 1600 * 800, 'its pixels are counted once')
})

test('the photos of one file have so many pixels together, counted before any is decoded', async () => {
  const [one, two] = [photoPng(400, 200), await sharp(photoPng(400, 200)).webp().toBuffer()]
  const book = photoBook(100_000)
  assert.ok((await photoFrom(one, { book })).png)
  await assert.rejects(photoFrom(two, { book }), { reason: 'the photos on this slate have too many pixels together' })
  assert.equal(book.left, 20_000)
  assert.ok((await photoFrom(photoPng(100, 50), { book })).png, 'a small one still fits')
  assert.ok(EXPORT_PIXELS >= 80 * 12_000_000, '80 photos from a phone')
})

test('photos this install keeps are read one at a time, each made ready before the next; a slow address holds up nobody', async () => {
  const bytes = await Promise.all([0, 1, 2, 3, 4].map((i) => sharp(photoPng(600 + i, 300)).webp().toBuffer()))
  let reading = 0
  let most = 0
  let ready = 0
  const readStoredPicture = async (url) => {
    const at = /^\/files\/(\d)/.exec(url)?.[1]
    if (!at) return null
    // the ones before it are in the file by now
    assert.equal(ready, Number(at))
    ready += 1
    reading += 1
    most = Math.max(most, reading)
    await new Promise((next) => { setTimeout(next, 20) })
    reading -= 1
    return bytes[at]
  }
  const asked = []
  let release
  const held = new Promise((done) => { release = done })
  const fetchImage = async (url) => { asked.push(url); if (/slow/.test(url)) await held; return bytes[4] }
  const { picturesOf } = await import('../web/app/server/infographics/export.mjs')
  const slate = slateOf(...[0, 1, 2].map((i) => photo(`own${i}`, i * 300, { image: `/files/${i}.webp` })), ...[0, 1, 2].map((i) => photo(`slow${i}`, i * 300, { image: `https://cdn.example/slow-${i}.webp` })), photo('quick', 0, { image: 'https://cdn.example/quick.webp' }))
  const making = picturesOf(slate, { x: 0, y: 0, width: 2000, height: 400 }, { readOwn: readStoredPicture, fetchImage })
  for (let i = 0; i < 200 && !asked.includes('https://cdn.example/quick.webp'); i += 1) await new Promise((next) => { setTimeout(next, 10) })
  assert.ok(asked.includes('https://cdn.example/quick.webp'), 'asked for while three others wait')
  release()
  const made = await making
  assert.deepEqual(Object.keys(made.pictures).sort(), ['own0', 'own1', 'own2', 'quick', 'slow0', 'slow1', 'slow2'])
  assert.equal(most, 1)
})

test('a photo whose turn comes after the export has stopped waiting is not decoded', async () => {
  const book = photoBook()
  const bytes = await sharp(photoPng(400, 200)).webp().toBuffer()
  await assert.rejects(photoFrom(bytes, { book, inTime: () => false }), { reason: 'the photos took too long to read' })
  assert.equal(book.left, EXPORT_PIXELS)
})

test('past the export\'s own time the file is made without the photos that are left, and says so; each is read for its person', async () => {
  const [svg, webp] = [Buffer.from(SVG), await sharp(photoPng(400, 200)).webp().toBuffer()]
  const slate = slateOf(photo('p', 0, { image: DATA('webp', webp), text: 'Plan' }))
  const late = await editablePptxOf(slate, {}, { deadline: Date.now() - 1 })
  assert.deepEqual(late.made.warnings, ['The photo on "Plan" is left out: the photos took too long to read. Its note is kept.'])
  // while someone else's picture is read, an export waits no longer than its own time
  let release
  const other = pictureTurn({ who: 'another', pixels: 1, bytes: 1, need: 1 }, () => new Promise((done) => { release = done }))
  const began = Date.now()
  const { made } = await editablePptxOf(slate, {}, { deadline: began + 400, who: 'owner' })
  assert.match(made.warnings.join(), /the photos took too long to read/)
  assert.ok(Date.now() - began < 3000, `${Date.now() - began} ms`)
  // one person's photos past what one may have waiting are refused; another person's are not
  const waiting = Array.from({ length: 200 }, () => pictureTurn({ who: 'owner', pixels: 1, bytes: 1, need: 1 }, async () => {}).catch(() => {}))
  const soon = (work) => Promise.race([work, new Promise((done) => { setTimeout(done, 2000, 'waits') })])
  const busy = 'too many pictures were being read at that moment. Try again shortly'
  assert.equal((await soon(photoFrom(webp, { who: 'owner' }).catch((error) => error))).reason, busy)
  assert.match((await soon(editablePptxOf(slate, {}, { who: 'owner' }))).made?.warnings.join() ?? 'waits', new RegExp(busy))
  const theirs = photoFrom(webp, { who: 'someone' })
  release()
  assert.ok((await theirs).png || (await theirs).jpeg)
  await Promise.all([other, ...waiting])
  const drawnFor = []
  await editablePptxOf(slateOf(photo('s', 0, { image: DATA('svg+xml', svg) })), { renderSvgToPng: async (_svg, options) => { drawnFor.push(options.who); return { png: photoPng() } } }, { who: 'owner' })
  assert.deepEqual(drawnFor, ['owner'])
})

test('a photo stored mirrored or turned is drawn again the way it is seen, however its file says so', async () => {
  const half = await sharp({ create: { width: 60, height: 40, channels: 3, background: '#ff0000' } }).composite([{ input: { create: { width: 30, height: 40, channels: 3, background: '#0000ff' } }, left: 30, top: 0 }]).jpeg({ quality: 95 }).toBuffer()
  for (const orientation of [2, 3]) {
    const made = await photoFrom(await sharp(half).withMetadata({ orientation }).toBuffer())
    const { data, info } = await sharp(Buffer.from(made.jpeg)).raw().toBuffer({ resolveWithObject: true })
    assert.deepEqual([info.width, info.height, data[0] < 60, data[2] > 190], [60, 40, true, true], `orientation ${orientation}: blue is on the left`)
  }
})

test('what a picture drawn again for a file takes is counted before it waits, the bare pixels it is written from with it', async () => {
  // (only its first bytes: it is refused before anything is decoded)
  const header = Buffer.alloc(64)
  header.write('RIFF', 0, 'latin1'); header.writeUInt32LE(56, 4); header.write('WEBPVP8X', 8, 'latin1'); header.writeUInt32LE(10, 16)
  header.writeUIntLE(6299, 24, 3); header.writeUIntLE(6299, 27, 3)
  await assert.rejects(drawPicture(header, { as: 'file', most: 10, side: 4096 }), (error) => error.code === 'too-many-pixels' && error.stored)
  await assert.rejects(photoFrom(header, { most: 10, size: { width: 2000, height: 2000 } }), { reason: 'it is too large for this server to read' })
})

test('every line of a slate of 1,600 notes is in the file', async () => {
  const notes = Array.from({ length: 1600 }, (_, i) => note(`n${i}`, 'a', (i % 40) * 60, Math.floor(i / 40) * 40, 40, 20))
  notes[1598].relationships = { associations: [{ id: 'l', parentId: 'n1598', childId: 'n1599', lineType: 'straight', lineWidth: 2 }] }
  assert.equal(pptxLinesOf(slateOf(...notes)).lines.length, 1)
})

test('a photo that cannot be had keeps its note, words, color and border, and the card says which and why', async () => {
  const slate = slateOf(
    photo('gone', 0, { image: 'https://cdn.example/team-offsite.png', borderColor: '#dc2626', borderWidth: 3 }),
    note('worded', 'Our summer plan', 220, 0, 200, 100, { image: 'https://cdn.example/b.png', backgroundColor: '#fde68a' }),
    photo('broken', 440, { image: DATA('png', photoPng().subarray(0, 20)) }),
    photo('text', 660, { image: DATA('png', Buffer.from('this is not a picture at all')) }),
  )
  const { shapes, saying, pictures, made } = await read(slate, { fetchInfographicImage: async (url) => { if (/b\.png/.test(url)) throw new Error('The address took too long to answer.'); return null } })
  assert.equal(pictures.length, 0)
  assert.equal(shapes.length, 4, 'every note is still there')
  assert.equal(tags(shapes[0], A, 'ln')[0].getElementsByTagNameNS(A, 'srgbClr')[0].getAttribute('val'), 'DC2626')
  assert.equal(attrColor(saying('Our summer plan')), 'FDE68A')
  assert.deepEqual(made.warnings.sort(), [
    'A photo on a note with no words is left out: it is not a PNG, JPEG, WebP, GIF or SVG picture. Its note is kept.',
    'A photo on a note with no words is left out: the file is damaged. Its note is kept.',
    'The photo on "Our summer plan" is left out: its address took too long to answer. Its note is kept.',
    'The photo team-offsite.png is left out: its address did not answer. Its note is kept.',
  ])
  const many = await read(slateOf(...Array.from({ length: 9 }, (_, i) => photo(`p${i}`, i * 220, { image: `https://cdn.example/photo-${i}.png` }))), { fetchInfographicImage: async () => null })
  assert.equal(many.made.warnings.length, 6)
  assert.match(many.made.warnings.at(-1), /^4 more photos are left out\. Their notes are kept\.$/)
})

test('a whole photo in a taller note keeps the note\'s border, shadow and round outline', async () => {
  const image = DATA('png', photoPng())
  const { pictures, saying } = await read(slateOf(note('n', 'On circle', 0, 0, 200, 200, { image, vectorPath: 'circle', borderWidth: 4, borderColor: '#16a34a', elevation: 'e2' })))
  const outline = saying('On circle')
  assert.equal(tags(outline, A, 'prstGeom')[0].getAttribute('prst'), 'ellipse')
  assert.equal(tags(tags(outline, A, 'ln')[0], A, 'srgbClr')[0].getAttribute('val'), '16A34A')
  assert.deepEqual(boxOf(outline), { x: 40, y: 40, w: 200, h: 200 })
  const [pic] = pictures
  assert.deepEqual(boxOf(pic), { x: 40, y: 90, w: 200, h: 100 })
  assert.equal(tags(pic, A, 'outerShdw').length, 1)
  // the photo's corners are cut by the circle: 100 high through the middle of a 200 circle, so its top edge is 173 wide
  const top = tags(tags(pic, A, 'custGeom')[0], A, 'pt').filter((p) => Number(p.getAttribute('y')) <= PX).map((p) => Number(p.getAttribute('x')) / PX)
  near(Math.max(...top) - Math.min(...top), 173.2, 2, 'the top edge')
  // a square-cornered note's photo keeps a plain outline, over it the note's border
  const plain = await read(slateOf(note('n', '', 0, 0, 200, 200, { image, borderWidth: 4, borderColor: '#dc2626' })))
  assert.equal(tags(plain.pictures[0], A, 'prstGeom')[0].getAttribute('prst'), 'rect')
  assert.ok(plain.shapes.some((s) => tags(tags(s, A, 'ln')[0], A, 'srgbClr')[0]?.getAttribute('val') === 'DC2626'))
})

test('a photo in a circle on a wide or tall note fits the circle, not the note', async () => {
  const image = DATA('png', photoPng(480, 240))
  const at = async (width, height, imageFit) => {
    const { pictures: [pic], saying } = await read(slateOf(note('n', 'On circle', 0, 0, width, height, { image, imageFit, vectorPath: 'circle', borderWidth: 4, borderColor: '#16a34a' })))
    if (!imageFit) {
      const xs = tags(tags(saying('On circle'), A, 'custGeom')[0], A, 'pt').map((p) => Number(p.getAttribute('x')) / PX)
      assert.equal(Math.round(Math.max(...xs) - Math.min(...xs)), 160, 'the border stays round')
    }
    const crop = tags(pic, A, 'srcRect')[0]
    return { box: boxOf(pic), crop: crop ? ['l', 't', 'r', 'b'].map((side) => Number(crop.getAttribute(side) || 0)) : null, round: tags(pic, A, 'prstGeom')[0]?.getAttribute('prst') }
  }
  // (the notes start at 40, 40; the circle is the 160 square in the middle)
  assert.deepEqual(await at(320, 160), { box: { x: 120, y: 80, w: 160, h: 80 }, crop: null, round: undefined })
  assert.deepEqual(await at(160, 320), { box: { x: 40, y: 160, w: 160, h: 80 }, crop: null, round: undefined })
  assert.deepEqual(await at(320, 160, 'cover'), { box: { x: 120, y: 40, w: 160, h: 160 }, crop: [25000, 0, 25000, 0], round: 'ellipse' })
})

test('a picture cut short after a good start is found by reading it, left out and named; a whole one still goes in as it is', async () => {
  const png = photoPng(480, 240)
  const jpeg = await sharp(png).jpeg().toBuffer()
  const passes = await sharp(png).jpeg({ progressive: true }).toBuffer()
  const image = (type, bytes) => ({ image: DATA(type, bytes) })
  const slate = slateOf(
    ...[['png', png.subarray(0, 300)], ['jpeg', jpeg.subarray(0, 700)], ['jpeg', passes.subarray(0, passes.length - 40)], ['png', png.subarray(0, png.length - 20)]].map(([type, bytes], i) => note(`d${i}`, `Damaged ${i}`, i * 220, 0, 200, 100, image(type, bytes))),
    ...[['png', png], ['jpeg', jpeg], ['jpeg', passes]].map(([type, bytes], i) => note(`w${i}`, `Whole ${i}`, i * 220, 200, 200, 100, image(type, bytes))),
  )
  const { made, files, media, saying } = await read(slate)
  assert.deepEqual(made.warnings.sort(), [0, 1, 2, 3].map((i) => `The photo on "Damaged ${i}" is left out: the file is damaged. Its note is kept.`))
  for (let i = 0; i < 4; i += 1) assert.ok(saying(`Damaged ${i}`))
  const kept = media.map((name) => files.get(name))
  for (const bytes of [png, jpeg, passes]) assert.ok(kept.some((k) => k.equals(bytes)), 'the same bytes')
  assert.equal(media.length, 3)
})

// ─── Text fitting: the same result, in short turns, with one limit ─────

// The rule as it was first written: every line measured whole, letter by letter. Slow, and what the fast one must equal.
function slowWrap(text, maxWidth, measure) {
  const width = Math.max(1, maxWidth)
  const floor = width / 0.3
  const cut = (word) => {
    const chunks = []
    let chunk = ''
    for (const ch of word) {
      if (chunk && measure(chunk + ch) > width) { chunks.push(chunk); chunk = ch } else chunk += ch
    }
    return chunk ? [...chunks, chunk] : chunks
  }
  const tokens = []
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (measure(word) <= width / 0.5) { tokens.push({ text: word, joined: false }); continue }
    word.split(/(?<=[/.\-_?&=#])(?=.)/u).filter(Boolean).forEach((piece, i) => (measure(piece) <= floor ? [piece] : cut(piece)).forEach((part, j) => tokens.push({ text: part, joined: i > 0 || j > 0 })))
  }
  const widest = Math.max(0, ...tokens.map((token) => measure(token.text)))
  const wrapAt = Math.min(Math.max(width, widest), floor)
  let lines = 0
  let line = ''
  for (const token of tokens) {
    const longer = line ? `${line}${token.joined ? '' : ' '}${token.text}` : token.text
    if (line && measure(longer) > wrapAt) { lines += 1; line = token.text } else line = longer
  }
  return { lines: Math.max(1, lines + (line ? 1 : 0)), widest, scale: Math.max(0.3, Math.min(1, width / wrapAt)) }
}

test('words are fitted just as when every line was measured whole, for every kind of text, face and width', async () => {
  const texts = ['Two short words', 'The quarterly plan needs an owner before Friday afternoon. Every customer interview goes into the shared repository.', 'Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft',
    'https://slatebox.com/a/long/path/that/goes/on/and/on?with=a&query=string see also', '来週の公開計画を確認する office', '🚀 Ship it 👩‍👩‍👧‍👦 now', 'x'.repeat(400), 'AVAST To Wo. Ty-fi office fjord', 'iiii '.repeat(40), '   ', 'a']
  let shrunk = 0
  for (const family of ['Inter', 'IBM Plex Mono', 'Caveat', 'Oswald']) for (const [size, tracking, bold] of [[9, 0, false], [16, 0.05, true], [40, -0.02, false]]) {
    const look = { family, size, tracking, bold }
    for (const width of [1, 37, 90, 180, 333.3, 1200]) for (const text of texts) {
      const want = slowWrap(text, width, (words) => measureWords(words, look))
      assert.deepEqual(await wrapWords(text, width, rulerOf(look)), want, `${family} ${size} ${width} ${text.slice(0, 20)}`)
      if (want.scale < 1) shrunk += 1
    }
  }
  assert.ok(shrunk > 100)
})

test('a very long word is measured in no time, and other requests are answered in between', async () => {
  const words = Array.from({ length: 30000 }, (_, i) => String.fromCharCode(97 + ((i * 7919) % 26))).join('')
  let turns = 0
  const pace = pacer(undefined, { rest: () => { turns += 1; return new Promise((done) => { setImmediate(done) }) } })
  const started = performance.now()
  await fittedWords([note('n', words, 0, 0, 180, 90).options, note('m', 'ab/'.repeat(10000), 0, 0, 180, 90, { vectorPath: 'diamond' }).options], { pace })
  // (a few milliseconds on any machine; it was minutes)
  assert.ok(performance.now() - started < 2000, `${Math.round(performance.now() - started)} ms`)
  // a clock that moves with every look: each turn ends as soon as it may
  let now = 0
  await fittedWords(Array.from({ length: 300 }, (_, i) => note(`n${i}`, `Betriebswerkbauunterbeamte ${i}`, 0, 0, 90, 90).options), { pace: pacer({ workMs: 1e9, turnMs: 12 }, { clock: () => (now += 1), rest: async () => { turns += 1 } }) })
  assert.ok(turns > 60, `${turns} turns`)
  // the file itself is written in turns as well: it can stop after any note
  const many = Array.from({ length: 1500 }, (_, i) => note(`n${i}`, `Note ${i} of the plan`, (i % 40) * 260, Math.floor(i / 40) * 200, 220, 160))
  let steps = 0
  for (const _ of editablePptxSteps(slateOf(...many), { frame: { x: 0, y: 0, width: 10400, height: 7600 } })) steps += 1
  assert.ok(steps > 1500, `${steps} steps`)
  let others = 0
  let done = false
  const count = () => { others += 1; if (!done) setImmediate(count) }
  setImmediate(count)
  await editablePptxOf(slateOf(...many), {})
  done = true
  assert.ok(others >= 3, `${others} others were answered`)
})

test('past one limit for the whole file, in letters or in time, a note keeps its words at their own size and the card names it', async () => {
  const notes = Array.from({ length: 9 }, (_, i) => note(`n${i}`, `Betriebswerkbauunterbeamte ${i}`, 0, 0, 90, 90).options)
  const letters = await fittedWords(notes, { limits: { letters: 60, workMs: 1e9, turnMs: 12 } })
  assert.deepEqual([Object.keys(letters.fitted), letters.unfitted.map((o) => o.id)], [['n0', 'n1'], ['n2', 'n3', 'n4', 'n5', 'n6', 'n7', 'n8']])
  let now = 0
  const time = await fittedWords(notes, { pace: pacer({ workMs: 150, turnMs: 5 }, { clock: () => (now += 5), rest: async () => {} }) })
  assert.ok(time.unfitted.length > 0 && time.unfitted.length < 9, `${time.unfitted.length} left`)
  assert.equal(Object.keys(time.fitted).length + time.unfitted.length, 9)
  const said = unfittedWarnings(letters.unfitted)
  assert.equal(said.length, 6)
  assert.equal(said[0], 'The words on "Betriebswerkbauunterbeamte 2" keep their own size and may run past their note: this slate has more text than one file can fit.')
  assert.equal(said.at(-1), 'The words on 2 more notes keep their own size, too.')
  assert.deepEqual(unfittedWarnings([]), [])
  // a note whose words a drawing took the place of has none to fit: it is neither measured nor named
  const drawn = await fittedWords(notes.slice(0, 3).map((o) => ({ ...o, svgContent: '<svg/>' })), { limits: { letters: 1, workMs: 1e9, turnMs: 12 } })
  assert.deepEqual([drawn.fitted, drawn.unfitted], [{}, []])
  // words past what one note holds are said, not dropped in silence
  const { made } = await read(slateOf(note('n', 'word '.repeat(60_001), 0, 0, 400, 300)))
  assert.deepEqual(made.warnings, ['A note keeps its first 300,000 letters. The rest of its words are left out.'])
})

test('a slate with more text than one file can fit still exports, and its card says which notes were not fitted', async () => {
  const long = (i) => `${i} ${'abcdefghij'.repeat(1999)}`
  const { made } = await editablePptxOf(slateOf(...Array.from({ length: 103 }, (_, i) => note(`n${i}`, long(i), (i % 20) * 260, Math.floor(i / 20) * 200, 220, 160))), {})
  const said = made.warnings.filter((w) => /keep their own size/.test(w))
  assert.ok(said.length >= 1, made.warnings.join(' | '))
  assert.match(said[0], /^The words on "\d+ abcdefghij[^"]*…" keep their own size and may run past their note/)
})

test('an arrowhead is at the end of its line and points along it, wherever the line comes in; at either end, for every kind of line', () => {
  const places = [[400, 0], [400, 60], [400, 195], [400, 300], [0, 300], [60, 300], [200, 300], [-400, 100], [-400, -200], [0, -300], [260, 120]]
  let moved = 0
  for (const lineType of ['orthogonal', 'bezier', 'straight']) for (const vectorPath of ['rectangle', 'roundedrectangle', 'ellipse', 'hexagon', 'triangle', 'diamond']) for (const [dx, dy] of places) {
    const slate = slateOf(note('a', 'A', 1000, 1000, 200, 100, { vectorPath }), note('b', 'B', 1000 + dx, 1000 + dy, 200, 100, { vectorPath }))
    slate.nodes[0].relationships.associations.push({ id: 'l', parentId: 'a', childId: 'b', lineType, showChildArrow: true, showParentArrow: true, lineWidth: 3 })
    const [line] = pptxLinesOf(slate).lines
    const at = line.d.match(/-?[\d.]+/g).map(Number)
    for (const [which, tip, end, before] of [['end', line.end, at.slice(-2), at.slice(-4, -2)], ['start', line.start, at.slice(0, 2), at.slice(2, 4)]]) {
      const said = `${lineType} ${vectorPath} ${dx},${dy} ${which}`
      near(Math.hypot(tip.x - end[0], tip.y - end[1]), tip.size, 1.5, `${said}: one length past the line's end`)
      near(Math.cos(Math.atan2(tip.y - end[1], tip.x - end[0]) - tip.angle), 1, 0.01, `${said}: pointing away from it`)
      if (lineType === 'orthogonal') near(Math.cos(Math.atan2(end[1] - before[1], end[0] - before[0]) - tip.angle), 1, 0.01, `${said}: along its last piece`)
      moved += 1
    }
  }
  assert.equal(moved, 3 * 6 * 11 * 2)
})

test('a line to a hidden note is hidden with it; a control character is dropped, its words kept apart', async () => {
  const slate = slateOf(note('a', 'line one\u000bline two\u0007', 0, 0, 200, 90), note('b', 'SECRET', 400, 0, 200, 90, { hidden: true }))
  slate.nodes[0].relationships.associations.push({ id: 'l', parentId: 'a', childId: 'b', showChildArrow: true, lineColor: '#475569', lineWidth: 3, label: 'to hidden' })
  const { shapes, saying } = await read(slate)
  assert.equal(shapes.length, 1, 'no line, arrowhead or label')
  assert.ok(saying('line one line two'))
})

test('an empty slate is refused in the words of what was asked', async () => {
  await assert.rejects(editablePptxOf(slateOf(), {}), /no notes to download yet/)
  await assert.rejects(editablePptxOf(slateOf(), {}, { empty: 'This slate has no notes to send yet.' }), /no notes to send yet/)
})
