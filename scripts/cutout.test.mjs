// Cutting out a photo, apart from the browser: the model file's reading, what is done to the pixels, where the original
// is kept, which messages ask for it, what an agent is told, and the files' route.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { chmod, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { brotliCompressSync, brotliDecompressSync } from 'node:zlib'
import express from 'express'
import { halfBits, unpack } from '../web/app/public/cutout/pack.mjs'
import { PART_STEP, cleanEdges, findParts, keepClear, nearColors, share, toAlpha, toInput } from '../web/app/public/cutout/pixels.mjs'
import {
  CUT_BYTES, canCutOut, cutOutOpened, cutOutReply, everyAddress, problemWords, cutOutPackages, cutOutPath, cutOutValue, cutSize, downloadBytes, matchCutOut, originalOf, originalPackages, pickPhotos, pictureOnly, withOriginal, withoutOriginals,
} from '../web/app/imports/api/common/design/cutout.mjs'
import { CUTOUT_FILES, CUTOUT_NOTICES, CUTOUT_PACKAGE } from '../web/app/imports/api/common/design/cutout-files.mjs'
import { matchChatIntent, intentReply } from '../web/app/imports/api/common/chat-intents/index.mjs'
import '../web/app/imports/api/common/chat-intents/studio-rows.mjs'
import { moreRows } from '../web/app/imports/api/common/note-style.mjs'
import { uploadKeysIn } from '../web/app/server/common/upload-removal.mjs'
import { createCutoutFiles } from '../web/app/server/cutout/files.mjs'
import { CUT_OUT_OFF, cutOutHere, cutOutOn, cutoutFolder, publishedDesign } from '../web/app/imports/api/common/design/parts.mjs'
import { publishedPicture } from '../web/app/imports/api/common/published-photos.mjs'
import { creditLine, pictureCreditOf, citeWithPicture } from '../web/app/imports/api/common/picture-credit.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { picturesCutOut } from '../web/app/server/actions/picture-cutout.mjs'
import { partName } from '../web/app/imports/ui/components/design/cutout/partNames.mjs'
import { fill } from './cutout-files.mjs'

const root = new URL('..', import.meta.url)
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')

// ── The model file ───────────────────────────────────────────────────────────────────────────

/** A file as export.py writes one: head, graph, then tables. */
function packed({ type, tables, graph = Buffer.from('graph') }) {
  const width = type === 'f16' ? 2 : 4
  let at = 0
  let to = 0
  const rows = []
  const blobs = []
  for (const t of tables) {
    const body = t.q ? Buffer.concat([Buffer.from(Float32Array.from(t.scales).buffer), Buffer.from(Int8Array.from(t.values).buffer)]) : Buffer.from(t.raw)
    const whole = Buffer.concat([body, Buffer.alloc((4 - (body.length % 4)) % 4)])
    const n = t.q ? t.values.length : t.raw.length / width
    rows.push({ n, to, at, q: t.q || 0, ...(t.q && { last: Boolean(t.last) }) })
    blobs.push(whole)
    at += whole.length
    to += n * width + ((64 - ((n * width) % 64)) % 64)
  }
  let head = JSON.stringify({ v: 1, type, graph: graph.length, bytes: to, tables: rows })
  head += ' '.repeat((4 - ((8 + head.length) % 4)) % 4)
  const size = Buffer.alloc(4)
  size.writeUInt32LE(head.length)
  return new Uint8Array(Buffer.concat([Buffer.from('SBCO'), size, Buffer.from(head), graph, Buffer.alloc((4 - (graph.length % 4)) % 4), ...blobs]))
}

test('half precision numbers are the nearest ones', () => {
  const cases = [[0, 0], [1, 0x3c00], [-2, 0xc000], [0.5, 0x3800], [65504, 0x7bff], [1e6, 0x7c00], [6e-8, 1], [1 / 3, 0x3555], [-0.1, 0xae66]]
  for (const [number, bits] of cases) assert.equal(halfBits(number), bits, String(number))
})

test('the 8-bit tables come back as numbers, by first output or by last', () => {
  const raw = Buffer.from(Float32Array.from([7, 8]).buffer)
  const { graph, weights } = unpack(packed({ type: 'f32', tables: [
    { q: 2, scales: [0.5, 2], values: [1, -2, 3, 4, 5, -6] },
    { q: 2, last: true, scales: [0.5, 2], values: [1, -2, 3, 4, 5, -6] },
    { raw },
  ] }))
  assert.equal(Buffer.from(graph).toString(), 'graph')
  const floats = (from, n) => [...new Float32Array(weights.buffer, from, n)]
  assert.deepEqual(floats(0, 6), [0.5, -1, 1.5, 8, 10, -12])
  assert.deepEqual(floats(64, 6), [0.5, -4, 1.5, 8, 2.5, -12])
  assert.deepEqual(floats(128, 2), [7, 8])
  const halves = unpack(packed({ type: 'f16', tables: [{ q: 1, scales: [0.25], values: [4, -8, 127] }] })).weights
  assert.deepEqual([...new Uint16Array(halves.buffer, 0, 3)], [0x3c00, 0xc000, halfBits(31.75)])
  assert.throws(() => unpack(new Uint8Array(40)), /Not a cut-out model file/)
})

// ── The pixels ───────────────────────────────────────────────────────────────────────────────

test('the model sees each color on its own plane, about zero', () => {
  const out = toInput(new Uint8Array([255, 0, 128, 255]), 1)
  assert.deepEqual([...out].map((v) => Number(v.toFixed(3))), [2.249, -2.036, 0.426])
})

test('the map grows to the photo smoothly, and almost nothing is nothing', () => {
  const alpha = toAlpha(Float32Array.from([0, 1, 0, 1]), 2, 8, 4)
  const row = [...alpha.slice(0, 8)]
  assert.equal(row[0], 0)
  assert.equal(row[7], 255)
  for (let i = 1; i < 8; i++) assert.ok(row[i] >= row[i - 1])
  assert.ok([...toAlpha(new Float32Array(4).fill(0.015), 2, 4, 4)].every((v) => v === 0))
  assert.ok([...toAlpha(new Float32Array(4).fill(0.99), 2, 4, 4)].every((v) => v === 255))
})

test('what was clear in the photo already stays clear, never a black patch', () => {
  const rgba = new Uint8ClampedArray([9, 9, 9, 255, 0, 0, 0, 0, 9, 9, 9, 100, 9, 9, 9, 255])
  assert.deepEqual([...keepClear(new Uint8ClampedArray([255, 255, 200, 30]), rgba)], [255, 0, 100, 30])
})

test('a cut-out is never too large for an export to carry: it is drawn smaller until it fits', async () => {
  const { under } = await import('../web/app/imports/ui/components/design/cutout/editor.mjs')
  const tried = []
  const fileAt = async (scale) => { tried.push(scale); return { size: 20e6 * scale ** 1.5 } }
  assert.ok((await under(CUT_BYTES, fileAt)).size <= CUT_BYTES)
  assert.ok(tried[0] === 1 && tried.length < 6, `${tried}`)
  assert.deepEqual(await under(CUT_BYTES, async () => ({ size: 5 })), { size: 5 })
  assert.ok(CUT_BYTES < 8 * 1024 * 1024, 'the engine leaves pictures over 8 MB out of a PNG or PDF')
  const card = await readFile(new URL('web/app/imports/ui/components/design/cutout/CutOutDialog.jsx', root), 'utf8')
  assert.match(card, /\.blob\(\{ most: CUT_BYTES \}\)/)
})

test('a soft edge gives up the old background\'s color', () => {
  // Red hair over a green wall, mixed at the edge.
  const n = 512
  const map = new Float32Array(n * n)
  const rgba = new Uint8ClampedArray(n * n * 4)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x
    const a = Math.min(1, Math.max(0, (x - 250) / 12))
    map[i] = a
    rgba.set([200 * a + 20 * (1 - a), 30 * a + 180 * (1 - a), 30 * a + 40 * (1 - a), 255], i * 4)
  }
  const before = rgba.slice()
  const alpha = toAlpha(map, n, n, n)
  cleanEdges(rgba, alpha, n, n, nearColors(before, map, n), n)
  const greenAt = (pixels) => { let sum = 0; let count = 0; for (let i = 0; i < n * n; i++) if (alpha[i] > 60 && alpha[i] < 200) { sum += pixels[i * 4 + 1]; count++ } return sum / count }
  assert.ok(greenAt(before) > 90, 'the edge was green')
  assert.ok(greenAt(rgba) < 60, `the edge is still green: ${greenAt(rgba)}`)
  assert.deepEqual([...rgba.slice(400 * 4, 400 * 4 + 3)], [...before.slice(400 * 4, 400 * 4 + 3)], 'the subject itself is left alone')
})

test('two things are two parts, crumbs are none, and a soft rim belongs to the nearer', () => {
  const n = 256
  const map = new Float32Array(n * n)
  const box = (x0, y0, x1, y1, v) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) map[y * n + x] = v }
  box(16, 60, 88, 200, 0.2)
  box(20, 64, 84, 196, 1)
  box(160, 100, 240, 220, 1)
  box(120, 8, 124, 12, 1)
  const { side, labels, parts } = findParts(map, n)
  assert.equal(side, n / PART_STEP)
  assert.equal(parts.length, 2)
  assert.deepEqual(parts.map((p) => partName(p, parts)), ['Right', 'Left'], 'the larger one first, named by where it is')
  const at = (x, y) => labels[Math.floor(y / PART_STEP) * side + Math.floor(x / PART_STEP)]
  assert.equal(at(17, 100), at(50, 100), 'the rim')
  assert.notEqual(at(50, 100), at(200, 150))
  assert.equal(at(140, 240), 0, 'the background is no part')
  assert.ok(Math.abs(share(new Float32Array(100).fill(0.25)) - 0.25) < 1e-6)
})

// ── The original ─────────────────────────────────────────────────────────────────────────────

const PHOTO = 'https://files.example.test/2026/12/21/u_abcdefghijklmnopq_ABCDEFGHIJKLMNOPQ.jpg'
const CUT = 'https://files.example.test/2026/12/21/u_abcdefghijklmnopq_QRSTUVWXYZabcdefg.png'

test('the original goes with the cut-out, through a second cut and back', () => {
  const [pkg, ...more] = cutOutPackages({ address: CUT, picture: PHOTO, width: 1200, height: 800 })
  assert.equal(more.length, 0, 'one change, so one undo')
  assert.equal(pkg.type, 'onNodeImageChanged')
  assert.deepEqual([pkg.data.w, pkg.data.h], [1200, 800])
  assert.equal(pictureOnly(pkg.data.img), CUT)
  assert.equal(originalOf(pkg.data.img), PHOTO)
  const again = withOriginal('/files/2026/12/21/u_abcdefghijklmnopq_zzzzzzzzzzzzzzzzz.png', pkg.data.img)
  assert.equal(originalOf(again), PHOTO, 'a cut-out cut again keeps the photo, not the first cut-out')
  assert.equal(originalPackages({ picture: again, width: 1, height: 1 })[0].data.img, PHOTO)
  assert.deepEqual(originalPackages({ picture: PHOTO }), [])
  // The unused-file clean-up reads both, so the original is never removed while the note holds the cut-out.
  assert.deepEqual([...uploadKeysIn({ image: pkg.data.img })].sort(), [CUT, PHOTO].map((u) => u.split('.test/')[1]).sort())
})

test('only a web address or one of ours is ever an original', () => {
  for (const bad of ['javascript:alert(1)', 'data:text/html,x', '//evil.example/x.png', '/\\evil.example/x.png', 'x y', '']) assert.equal(originalOf(`${CUT}#cut-from=${encodeURIComponent(bad)}`), null, bad)
  assert.equal(originalOf(`${CUT}#cut-from=%E0%A4%A`), null)
  assert.equal(withOriginal(CUT, `https://x.test/${'a'.repeat(2500)}`), null, 'an address too long to keep is refused, never cut short')
  assert.deepEqual(cutOutPackages({ address: CUT, picture: `https://x.test/${'a'.repeat(2500)}` }), [])
})

test('a photo can be cut out; a drawing, video, animated picture or locked note cannot', () => {
  const yes = [{ image: PHOTO }, { image: '/files/a.webp' }, { image: withOriginal(CUT, PHOTO) }]
  const no = [null, {}, { image: '' }, { image: '/x.svg' }, { image: '/x.gif?y=1' }, { image: PHOTO, isLocked: true }, { image: PHOTO, media: {} }, { image: PHOTO, artwork: {} }, { image: '/sbimages/icons/aws/s3.png' }, { image: 'data:image/svg+xml,x' }]
  for (const o of yes) assert.equal(canCutOut(o), true, JSON.stringify(o))
  for (const o of no) assert.equal(canCutOut(o), false, JSON.stringify(o))
  assert.deepEqual(cutSize(4000, 3000), { width: 2560, height: 1920 })
  assert.deepEqual(cutSize(800, 600), { width: 800, height: 600 })
})

test('a photo whose address could not be gone back to is never offered: its original would be lost', () => {
  assert.equal(canCutOut({ image: 'data:image/png;base64,iVBORw0KGgo=' }), false, 'written into the note')
  assert.equal(canCutOut({ image: `https://x.test/${'a'.repeat(2500)}.jpg` }), false, 'too long to keep, found out only after the work')
  assert.equal(canCutOut({ image: '//x.test/a.jpg' }), false)
  const spaced = "https://x.test/My photo (1) of Ana's.jpg"
  assert.equal(canCutOut({ image: spaced }), true)
  assert.equal(originalOf(withOriginal(CUT, spaced)), spaced)
})

test('a large picture written into a note costs its bar nothing: it is looked at on every drawing of it', () => {
  const big = { image: `data:image/png;base64,${'A'.repeat(20e6)}` }
  const from = performance.now()
  for (let i = 0; i < 20; i++) assert.equal(canCutOut(big), false)
  assert.ok(performance.now() - from < 100, `${Math.round(performance.now() - from)} ms`)
})

test('a press beside the card, or Escape, never throws a finished cut-out away', async () => {
  const { closesEasily } = await import('../web/app/imports/api/common/design/cutout.mjs')
  assert.equal(closesEasily({ busy: false, strokes: false, fresh: false }), true)
  for (const one of ['busy', 'strokes', 'fresh']) assert.equal(closesEasily({ busy: false, strokes: false, fresh: false, [one]: true }), false, one)
})

test('a file sent on does not name the original', () => {
  for (const from of [PHOTO, "https://x.test/My photo (1) of Ana's.jpg"]) {
    const svg = `<svg><image href="${withOriginal(CUT, from)}" width="1"/><image href="/a.png"/><text>#cut</text></svg>`
    assert.equal(withoutOriginals(svg), `<svg><image href="${CUT}" width="1"/><image href="/a.png"/><text>#cut</text></svg>`)
  }
  assert.equal(withoutOriginals(undefined), '')
})

test('an agent cannot name an outside address as a cut-out\'s original', () => {
  const stored = (url) => url === CUT || url === PHOTO
  assert.equal(everyAddress(PHOTO, stored), true)
  assert.equal(everyAddress(withOriginal(CUT, PHOTO), stored), true)
  assert.equal(everyAddress(withOriginal(CUT, 'https://evil.example/track.png'), stored), false)
  assert.equal(everyAddress(`${CUT}#cut-from=javascript%3Aalert(1)`, stored), false)
  assert.equal(everyAddress(`${CUT}#anything`, stored), false)
  assert.equal(everyAddress(undefined, () => false), false)
})

test('More has the row on one photo note, with what is so of it', () => {
  const rows = (nodes, more) => moreRows(nodes, more).filter((r) => r.key === 'cut-out')
  const cut = { image: withOriginal(CUT, PHOTO) }
  assert.equal(rows([{ image: PHOTO }], { cutOut: cutOutValue({ image: PHOTO }) })[0].value, 'Remove the background')
  assert.equal(rows([cut], { cutOut: cutOutValue(cut) })[0].value, 'Done, change it')
  assert.equal(rows([{ image: PHOTO }], {}).length, 0)
  assert.equal(rows([{ image: PHOTO }, { image: PHOTO }], { cutOut: 'Remove the background' }).length, 0)
  assert.equal(cutOutValue({ text: 'words' }), null)
  assert.equal(cutOutValue({ image: PHOTO, isLocked: true }), null)
})

test('the words, the crop and the credit of a photo stay with it: cut out and back', () => {
  const credit = { title: 'A dog', by: 'Somebody', date: '1900', source: 'A museum', license: 'CC0 1.0', page: 'https://example.com/dog' }
  const own = { id: 'own', display: '12%', status: 'sourced', text: 'its own fact' }
  const note = { image: PHOTO, photo: { url: PHOTO, alt: 'A dog' }, imageCrop: { x: 0, y: 0.1, w: 1, h: 0.8 }, cite: citeWithPicture({ facts: [own] }, PHOTO, credit) }
  const made = (options, list) => { const next = { ...options, image: list[0].data.img, photo: { url: list[0].data.img, alt: list[0].data.alt }, imageCrop: undefined }; return { ...next, ...list[1].data.options } }
  const cut = made(note, cutOutPackages({ address: CUT, picture: PHOTO, width: 1200, height: 800, options: note }))
  assert.deepEqual([cut.photo.alt, cut.imageCrop], ['A dog', note.imageCrop])
  assert.equal(pictureCreditOf(cut)?.line, creditLine(credit))
  assert.ok(!JSON.stringify(cut.cite).includes('cut-from'), 'the credit names the file, not the original')
  assert.deepEqual(cut.cite.facts.find(({ id }) => id === 'own'), own)
  const back = made(cut, originalPackages({ picture: cut.image, width: 1200, height: 800, options: cut }))
  assert.deepEqual([back.image, back.photo.alt, back.imageCrop, back.cite], [PHOTO, 'A dog', note.imageCrop, note.cite])
  // a note with none of them gets one change and nothing it did not have
  assert.deepEqual(cutOutPackages({ address: CUT, picture: PHOTO, width: 1, height: 1, options: { image: PHOTO } }).map(({ data }) => Object.keys(data)), [['img', 'w', 'h']])
})

test('a visitor to a published presentation gets the cut-out and never the address of the original', () => {
  assert.equal(publishedPicture({ image: withOriginal(CUT, PHOTO) }, { own: true }), CUT)
  assert.equal(publishedPicture({ image: PHOTO }, { own: true }), PHOTO)
  assert.equal(publishedPicture({ image: withOriginal(CUT, PHOTO) }), null)
  assert.equal(publishedPicture({}, { own: true }), null)
})

test('a picture or PDF of the slate reads a cut-out by its own address, through this app where files are kept elsewhere', async () => {
  const { createPictures, pictureSizes } = await import('../web/app/imports/ui/common/exportPictures.mjs')
  const kept = 'https://bucket.example/2026/12/21/u_abcdefghijklmnopq_QRSTUVWXYZabcdefg.png', base = 'https://app.example/canvas/x', asked = []
  const fetcher = async (address) => { asked.push(address); return new Response(new Blob(['png'], { type: 'image/png' }), { status: 200, headers: { 'content-type': 'image/png' } }) }
  const pictures = createPictures({ base, fetcher, shrink: async (file) => file, inline: async () => async (svg, read) => { const [, href] = /href="(https:[^"]*)"/.exec(svg); assert.ok((await read(href)).ok); return svg.replace(href, 'data:image/png;base64,AA') } })
  const image = withOriginal(kept, PHOTO)
  const sizes = pictureSizes({ nodes: { allNodes: [{ options: { image, x: 0, y: 0, width: 100, height: 100 } }] } }, null, base)
  assert.deepEqual([...sizes.keys()], [kept])
  assert.equal(await pictures.write(`<svg><image href="${image}" width="100" height="100"/></svg>`, { sizes }), '<svg><image href="data:image/png;base64,AA" width="100" height="100"/></svg>')
  assert.deepEqual([asked, pictures.missing], [[`https://app.example/stored-photo?of=${encodeURIComponent(kept)}`], 0])
})

test('every way out of the page leaves the original\'s address behind', async () => {
  const text = async (path) => readFile(new URL(path, root), 'utf8')
  assert.match(await text('web/app/imports/ui/common/slatePicture.mjs'), /return embedFonts\(withoutOriginals\(svg\)/, 'Download SVG')
  assert.match(await text('web/app/imports/ui/components/stylebar/NoteBar.jsx'), /writeText\(withoutOriginals\(/, 'Copy as SVG')
  assert.equal((await text('web/app/imports/ui/components/presentations/prepareSlateSurface.js')).match(/withoutOriginals\(/g)?.length, 2, 'the drawing a published presentation plays over')
})

// ── By words ─────────────────────────────────────────────────────────────────────────────────

test('the ways people ask for it open the card', () => {
  const pictures = { count: 2, selected: 0 }
  const asked = {
    'Cut out the dog': 'dog', 'please cut the dog out of the photo': 'dog', 'cut out my red bike from this picture': 'red bike', 'Remove the background from this photo': '',
    'can you remove the background of the picture?': '', "remove the photo's background": '', 'take away the background from the image': '', 'background removal for me please': null,
    'make the background of this picture transparent': '', 'cut out this photo': '', 'isolate the shoe in the photo': 'shoe', 'make a cutout of the cat': 'cat', 'erase the background behind the dog': 'dog', 'remove the bg from this photo': '',
  }
  for (const [words, what] of Object.entries(asked)) {
    const found = matchChatIntent(words, { pictures })
    if (what === null) continue
    assert.equal(found?.intent, 'picture.cutOut', words)
    assert.equal(found.args.what, what, words)
    assert.equal(found.actionId, 'pictures.cutOut')
    assert.equal(found.card, 'cut-out')
  }
  assert.match(intentReply(matchChatIntent('cut out the dog', { pictures })), /what stands out.*can't tell by name/s)
  assert.equal(matchChatIntent('remove the background', { pictures: { count: 1, selected: 1 } })?.intent, 'picture.cutOut', 'with a photo selected')
})

test('what else a sentence asks for is not dropped without a word', () => {
  const pictures = { count: 2, selected: 0 }
  const args = (words) => { const found = matchChatIntent(words, { pictures }); return found?.intent === 'picture.cutOut' ? found.args : null }
  assert.deepEqual(args('cut out the dog and make it bigger'), { what: 'dog', left: 'rest' })
  assert.deepEqual(args('Remove the background from this photo and put a beach behind it'), { what: '', left: 'rest' })
  assert.deepEqual(args('cut out the dog, then move it left'), { what: 'dog', left: 'rest' })
  assert.deepEqual(args('remove the background of all the photos'), { what: '', left: 'photos' })
  assert.deepEqual(args('cut out the dog and the cat'), { what: 'dog and the cat' })
  assert.deepEqual(args('Cut out the dog'), { what: 'dog' })
  assert.match(cutOutReply('dog', 'rest'), /Only the cut-out is done now\. Ask for the rest once you have used it\./)
  assert.match(cutOutReply('', 'photos'), /One photo at a time/)
  assert.doesNotMatch(cutOutReply('dog'), /the rest|at a time/)
  assert.match(cutOutOpened({ image: PHOTO }, 'dog', 'rest'), /Ask for the rest/)
  assert.match(intentReply(matchChatIntent('cut out the dog and make it bigger', { pictures })), /it is the dog:.*Ask for the rest/)
})

test('a person is not called "the me"', () => {
  for (const words of ['cut me out of this photo', 'cut them out of the picture']) assert.equal(matchChatIntent(words, { pictures: { count: 1, selected: 0 } })?.args.what, '', words)
})

test('other messages are left to the agent', () => {
  const pictures = { count: 2, selected: 0 }
  for (const words of ['cut out the intro', 'cut the third row out', 'cut out the middleman', 'remove the background of this slate', 'remove the slate background', 'change the background to blue',
    'cut out all the jargon', 'cut out the note about pricing', 'make the background dark', 'remove the background', 'cut costs', 'delete the photo', 'cut out the risks section',
    'isolate the root cause', 'isolate the churned accounts', 'cut out the competition', 'cut the budget out', 'cut out sugar', 'cut out early'])
    assert.notEqual(matchChatIntent(words, { pictures: { ...pictures } })?.intent, 'picture.cutOut', words)
  assert.equal(matchChatIntent('cut out the dog', { pictures: { count: 0, selected: 0 } }), null, 'no photo here: it may be about words')
  assert.equal(matchChatIntent('cut out the dog', { pictures: null }), null, 'cutting out is off')
  assert.equal(matchCutOut('cut out the dog', undefined), null)
  assert.equal(matchCutOut('isolate the shoe', { count: 1, selected: 1 })?.what, 'shoe', 'with a photo selected it is about the photo')
  const from = performance.now()
  for (const words of [`make ${' '.repeat(30000)}x`, `remove ${"x's ".repeat(20000)}`, `isolate ${'a'.repeat(50000)}`]) matchCutOut(words, pictures)
  assert.ok(performance.now() - from < 500, 'a pasted page does not hold the browser')
})

test('the photo meant: the selected one, else the one its words name, else every photo', () => {
  const notes = [{ id: 'a', image: PHOTO, photo: { alt: 'A dog on a beach' } }, { id: 'b', image: PHOTO }, { id: 'c', text: 'dog' }]
  assert.deepEqual(pickPhotos(notes, { selected: ['b'], what: 'dog' }).map((o) => o.id), ['b'])
  assert.deepEqual(pickPhotos(notes, { what: 'the dog' }).map((o) => o.id), ['a'])
  assert.deepEqual(pickPhotos(notes, { what: 'cat' }).map((o) => o.id), ['a', 'b'])
})

test('one photo it can mean: its card opens at once. More than one: the person chooses in the chat', async (t) => {
  const { askCutOut, cutOutNow, onCutOutHost, picturesHere, setCutOutHost } = await import('../web/app/imports/ui/components/design/cutout/cutoutBus.mjs')
  const found = (what) => ({ intent: 'picture.cutOut', args: { what } })
  assert.equal(picturesHere(), null, 'nobody edits a slate here')
  assert.match(askCutOut('dog'), /Choose Edit/)
  assert.equal(cutOutNow(found('dog')), null)
  const opened = [], heard = []
  const notes = [{ id: 'dog', image: PHOTO, photo: { alt: 'A dog' } }, { id: 'cat', image: withOriginal(CUT, PHOTO), photo: { alt: 'A cat' } }, { id: 'art', image: '/a.svg' }]
  t.after(onCutOutHost(() => heard.push(1)))
  t.after(setCutOutHost({ notes: () => notes, selected: () => [], open: (id, { what }) => opened.push([id, what]) }))
  assert.equal(heard.length, 1)
  assert.deepEqual(picturesHere(), { count: 2, selected: 0 })
  assert.match(cutOutNow(found('dog')), /The photo is open\. Press Cut out.*Check that it is the dog.*One undo brings the photo back/)
  assert.match(cutOutNow(found('cat')), /cut out already.*Put the original back/)
  assert.equal(cutOutNow(found('')), null, 'two photos: the card with both')
  assert.equal(cutOutNow({ intent: 'pictures.find', args: { query: 'dog' } }), null)
  assert.equal(cutOutNow(null), null)
  assert.match(askCutOut('art'), /cannot be cut out/)
  assert.match(askCutOut('kept by a board'), /cannot be cut out/, 'a note this person may not change by hand')
  assert.match(cutOutNow({ intent: 'picture.cutOut', args: { what: 'dog', left: 'rest' } }), /Ask for the rest/)
  assert.deepEqual(opened, [['dog', 'dog'], ['cat', 'cat'], ['dog', 'dog']])
})

// ── An agent ─────────────────────────────────────────────────────────────────────────────────

const slate = { shareId: 'share1', nodes: [{ options: { id: 'n1', image: PHOTO, photo: { alt: 'A dog' } } }, { options: { id: 'n2', image: withOriginal(CUT, PHOTO) } }, { options: { id: 'n3', text: 'words' } }] }
const run = (input, more = {}) => picturesCutOut.handler({ kind: 'agent' }, { shareId: 'share1', ...input }, { deps: { appOrigin: () => 'https://app.example.test/' }, resource: slate, access: { canEdit: true }, ...more })

test('an agent is told the truth and handed the link', async () => {
  const all = await run({})
  assert.equal(all.done, false)
  assert.match(all.reason, /Nothing was cut out yet/)
  assert.deepEqual(all.photos, [
    { nodeId: 'n1', shows: 'A dog', cutOut: false, url: 'https://app.example.test/canvas/share1?cutout=n1' },
    { nodeId: 'n2', cutOut: true, url: 'https://app.example.test/canvas/share1?cutout=n2' },
  ])
  assert.equal(all.canEdit, true)
  assert.equal((await run({ nodeId: 'n1' })).photos.length, 1)
  assert.equal((await run({}, { access: { canEdit: false } })).canEdit, false)
  await assert.rejects(run({ nodeId: 'n3' }), (e) => e.status === 422 && e.code === 'no_photo')
  await assert.rejects(run({ nodeId: 'gone' }), (e) => e.status === 404)
  const many = { ...slate, nodes: Array.from({ length: 23 }, (_, i) => ({ options: { id: `p${i}`, image: PHOTO } })) }
  const some = await run({}, { resource: many })
  assert.equal(some.photos.length, 20)
  assert.match(some.reason, /first 20 of 23 photos/, 'an agent is told of the ones it was not given')
  assert.doesNotMatch(all.reason, /first/)
  assert.equal(cutOutPath('a/b', 'x&y'), '/canvas/a%2Fb?cutout=x%26y')
})

test('it is on where the studio is on and the files have a folder: refused by name elsewhere, in no list', async (t) => {
  const DIR = { SLATEBOX_CUTOUT_DIR: '/srv/cutout' }, on = { design: { on: true } }
  for (const [env, settings, want] of [
    [{}, {}, false], [{}, on, false], [DIR, {}, false], [DIR, on, true], [{ ...DIR, SLATEBOX_DESIGN: '1' }, {}, true],
    [{}, { design: { on: true, cutout: { dir: '/srv/cutout' } } }, true], [DIR, { design: { on: true, cutout: { on: false } } }, false],
  ]) {
    assert.equal(cutOutOn(env, settings), want, JSON.stringify([env, settings]))
    assert.equal(publishedDesign(env, settings).cutOut, want)
  }
  const was = globalThis.Meteor
  t.after(() => { globalThis.Meteor = was })
  for (const [design, want] of [[{ on: true }, false], [{ on: true, cutOut: true }, true], [{ on: false, cutOut: true }, false]]) {
    globalThis.Meteor = { settings: { public: { design } } }
    assert.equal(cutOutHere(), want, 'what the server published')
  }
  globalThis.Meteor = was
  const has = (registry) => registry.available().some((a) => a.id === 'pictures.cutOut')
  assert.equal(has(createAppRegistry()), false)
  assert.equal(has(createAppRegistry({ design: true })), true)
  assert.match(CUT_OUT_OFF, /not set up/)
})

// ── The files ────────────────────────────────────────────────────────────────────────────────

test('every file has its size, checksum, source and license, and each way of running has its four', () => {
  for (const row of CUTOUT_FILES.files) {
    assert.ok(row.bytes > 10000, row.name)
    assert.match(row.sha256, /^[0-9a-f]{64}$/, row.name)
    assert.match(row.license, /^MIT \(c\)/)
    assert.ok(row.from)
  }
  for (const set of Object.values(CUTOUT_FILES.sets)) for (const key of ['model', 'wasm', 'runtime', 'glue']) assert.ok(CUTOUT_FILES.files.some((f) => f.name === set[key]))
  assert.match(CUTOUT_PACKAGE.sha512, /^[A-Za-z0-9+/]{86}==$/)
  assert.equal(CUTOUT_NOTICES.length, 3)
})

async function served(t, options) {
  const folder = await mkdtemp(join(tmpdir(), 'cutout-test-'))
  t.after(() => rm(folder, { recursive: true, force: true }))
  const body = Buffer.alloc(5000, 7)
  const code = Buffer.from('export const a = 1\n'.repeat(400))
  const manifest = { version: 1, sets: { cpu: { model: 'm.bin', wasm: 'w.wasm', runtime: 'r.mjs', glue: 'r.mjs', size: 512 } }, files: [['m.bin', body], ['r.mjs', code]].map(([name, bytes]) => ({ name, bytes: bytes.length, sha256: sha(bytes), from: 'here', license: 'MIT' })) }
  await writeFile(join(folder, 'm.bin'), body)
  await writeFile(join(folder, 'r.mjs'), code)
  await writeFile(join(folder, 'r.mjs.br'), brotliCompressSync(code))
  await writeFile(join(folder, 'secret.txt'), 'no')
  const files = createCutoutFiles({ on: () => true, folder: () => folder, manifest, log: { warn() {}, error() {} }, ...options })
  const app = express()
  app.get('/cutout/files.json', (req, res, next) => { files.list(req, res).catch(next) })
  app.get('/cutout/files/:name', (req, res, next) => { files.file(req, res).catch(next) })
  const server = createServer(app).listen(0, '127.0.0.1')
  await new Promise((done) => server.once('listening', done))
  t.after(() => new Promise((done) => server.close(done)))
  return { at: `http://127.0.0.1:${server.address().port}`, folder, manifest, code, body }
}

test('the files come from this server, whole, and only the listed ones', async (t) => {
  const { at, manifest, code, body, folder } = await served(t)
  const list = await (await fetch(`${at}/cutout/files.json`, { headers: { 'accept-encoding': 'br' } })).json()
  assert.equal(list.ready, true)
  assert.ok(list.files[1].travels < code.length, 'the size said is the size that travels')
  assert.equal(downloadBytes({ ...list, sets: { cpu: { model: 'm.bin', wasm: 'none', runtime: 'r.mjs', glue: 'none' } } }, 'cpu'), body.length + list.files[1].travels)
  const v = manifest.files[1].sha256.slice(0, 12)
  const script = await fetch(`${at}/cutout/files/r.mjs?v=${v}`, { headers: { 'accept-encoding': 'br' } })
  assert.match(script.headers.get('content-type'), /javascript/)
  assert.match(script.headers.get('cache-control'), /immutable/)
  assert.equal(script.headers.get('content-encoding'), 'br')
  const got = Buffer.from(await script.arrayBuffer())
  assert.ok(got.equals(code) || brotliDecompressSync(got).equals(code))
  const plain = await fetch(`${at}/cutout/files/m.bin`, { headers: { 'accept-encoding': 'identity' } })
  assert.equal(plain.headers.get('cache-control'), 'no-cache')
  assert.ok(Buffer.from(await plain.arrayBuffer()).equals(body))
  const same = await fetch(`${at}/cutout/files/m.bin`, { headers: { 'accept-encoding': 'identity', 'if-none-match': plain.headers.get('etag') } })
  assert.equal(same.status, 304)
  for (const name of ['secret.txt', '..%2Fpackage.json', 'r.mjs.br']) assert.equal((await fetch(`${at}/cutout/files/${name}`)).status, 404, name)
  await writeFile(join(folder, 'm.bin'), 'half')
  assert.equal((await fetch(`${at}/cutout/files/m.bin`)).status, 404, 'a file that is not whole is not served')
  assert.equal((await (await fetch(`${at}/cutout/files.json`)).json()).ready, false)
})

test('a file this server may not read counts as missing: the page is told, the log names it and why, and it is never served', async (t) => {
  if (process.getuid?.() === 0) return t.skip('root reads every file: run as a normal user')
  const warned = []
  const { at, folder, code } = await served(t, { log: { warn: (line) => warned.push(line), error() {} } })
  await chmod(join(folder, 'm.bin'), 0o000)
  await chmod(join(folder, 'r.mjs.br'), 0o000)
  t.after(async () => { await chmod(join(folder, 'm.bin'), 0o644).catch(() => {}); await chmod(join(folder, 'r.mjs.br'), 0o644).catch(() => {}) })
  const list = await (await fetch(`${at}/cutout/files.json`, { headers: { 'accept-encoding': 'br' } })).json()
  assert.equal(list.ready, false)
  assert.deepEqual(list.files.map((f) => [f.name, f.here]), [['m.bin', false], ['r.mjs', true]])
  assert.equal(list.files[1].travels, code.length, 'a packed copy it may not read is not offered: the file itself travels')
  assert.equal(warned.length, 1)
  assert.match(warned[0], /m\.bin \(not readable by this server\)/)
  assert.equal((await fetch(`${at}/cutout/files/m.bin`)).status, 404)
  const script = await fetch(`${at}/cutout/files/r.mjs`, { headers: { 'accept-encoding': 'br' } })
  assert.equal(script.status, 200)
  assert.equal(script.headers.get('content-encoding'), null)
  assert.ok(Buffer.from(await script.arrayBuffer()).equals(code))
  // a folder it may not enter: every file is named as not readable, never as missing
  await chmod(join(folder, 'm.bin'), 0o644)
  await chmod(folder, 0o000)
  t.after(() => chmod(folder, 0o755).catch(() => {}))
  warned.length = 0
  const closed = await (await fetch(`${at}/cutout/files.json`)).json()
  await chmod(folder, 0o755)
  assert.equal(closed.ready, false)
  assert.equal(warned.length, 1)
  assert.match(warned[0], /m\.bin \(not readable by this server\), r\.mjs \(not readable by this server\)/)
})

test('with it off, or with no folder, nothing is served and the page is told', async (t) => {
  const off = await served(t, { on: () => false })
  assert.equal((await fetch(`${off.at}/cutout/files.json`)).status, 404)
  assert.equal((await fetch(`${off.at}/cutout/files/m.bin`)).status, 404)
  const none = await served(t, { folder: () => cutoutFolder({}, {}) })
  const list = await (await fetch(`${none.at}/cutout/files.json`)).json()
  assert.equal(list.ready, false)
  assert.equal(cutoutFolder({ SLATEBOX_CUTOUT_DIR: '/a' }, { design: { cutout: { dir: '/b' } } }), '/a')
  assert.equal(cutoutFolder({}, { design: { cutout: { dir: '/b' } } }), '/b')
})

test('the fetch script puts down only what is whole and what it should be', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'cutout-fill-'))
  const models = await mkdtemp(join(tmpdir(), 'cutout-models-'))
  t.after(async () => { await rm(folder, { recursive: true, force: true }); await rm(models, { recursive: true, force: true }) })
  const bytes = Buffer.from('a model')
  const license = Buffer.from('MIT')
  const manifest = { files: [{ name: 'm.bin', bytes: bytes.length, sha256: sha(bytes), from: 'here', license: 'MIT' }] }
  const how = { models, manifest, notices: [{ name: 'L.txt', url: 'https://x.test/L', sha256: sha(license) }], fetcher: async () => new Response(license), log() {} }
  await writeFile(join(models, 'm.bin'), 'another model')
  await assert.rejects(fill(folder, how), /not the file it should be/)
  assert.deepEqual(await readdir(folder), [])
  await writeFile(join(models, 'm.bin'), bytes)
  assert.deepEqual(await fill(folder, how), ['m.bin'])
  assert.deepEqual((await readdir(folder)).sort(), ['L.txt', 'm.bin'])
  assert.deepEqual(await fill(folder, { ...how, models: '' }), [], 'nothing is fetched twice')
  await fill(folder, { ...how, check: true })
  await writeFile(join(folder, 'm.bin'), 'a mode1')
  await assert.rejects(fill(folder, { ...how, check: true }), /not whole/)
  await assert.rejects(fill(folder, { ...how, models: '' }), /--models/)
})

// ── What ships ───────────────────────────────────────────────────────────────────────────────

test('nothing but the click loads it: the card, the editor and the worker are out of the canvas\'s own code', async () => {
  const text = async (path) => readFile(new URL(path, root), 'utf8')
  for (const path of ['web/app/imports/ui/pages/Canvas.jsx', 'web/app/imports/ui/components/stylebar/NoteBar.jsx', 'web/app/imports/ui/components/NativeCanvasConversation.jsx', 'web/app/imports/ui/components/design/cutout/cutoutBus.mjs'])
    assert.doesNotMatch(await text(path), /CutOutDialog|cutout\/(engine|editor)\.mjs/, path)
  const host = await text('web/app/imports/ui/components/design/cutout/CutOutHost.jsx')
  assert.match(await text('web/app/imports/ui/pages/Canvas.jsx'), /cutOutHere\(\) && boardLoaded && [^\n]*<CutOutHost /, 'nothing of it before the slate is drawn')
  assert.match(host, /const CutOutDialog = lazy\(\(\) => import\('\.\/CutOutDialog'\)\)/)
  assert.doesNotMatch(host, /engine\.mjs|editor\.mjs/)
  assert.match(await text('web/app/server/common/fileStore.js'), /url\.slice\(prefix\.length\)\.split\('#'\)\[0\]/, 'a cut-out\'s file is still found by its address')
})

test('the downloaded files outlive the offline worker: it clears every store named slatebox-… when it is replaced or someone signs out', async () => {
  const text = async (path) => readFile(new URL(path, root), 'utf8')
  assert.match(await text('web/app/public/sw.js'), /name\.startsWith\('slatebox-'\)/)
  const names = await Promise.all(['web/app/public/cutout/worker.mjs', 'web/app/imports/ui/components/design/cutout/engine.mjs'].map(async (path) => /const KEEP = '([^']+)'/.exec(await text(path))[1]))
  assert.equal(names[0], names[1], 'the page and the worker look in one place')
  assert.doesNotMatch(names[0], /^slatebox-/)
})

test('a card that gave out is not tried again: on this page even where nothing can be kept, on this device for two weeks', async (t) => {
  const { createCutter } = await import('../web/app/imports/ui/components/design/cutout/engine.mjs')
  const kept = new Map()
  let refuses = true
  const put = (name, value) => { const was = Object.getOwnPropertyDescriptor(globalThis, name); Object.defineProperty(globalThis, name, { configurable: true, writable: true, value }); t.after(() => (was ? Object.defineProperty(globalThis, name, was) : delete globalThis[name])) }
  put('caches', { open: async () => { if (refuses) throw new Error('private window'); return { match: async (key) => kept.get(key)?.clone(), put: async (key, value) => { kept.set(key, value) } } } })
  put('navigator', { gpu: { requestAdapter: async () => ({ features: new Set(['shader-f16']), limits: { maxStorageBufferBindingSize: 2 ** 30, maxStorageBuffersPerShaderStage: 10 } }) } })
  put('fetch', async () => Response.json({ ready: true, files: [{ name: 'g', sha256: 'x' }, { name: 'c', sha256: 'y' }], sets: { gpu: { model: 'g' }, cpu: { model: 'c' } } }))
  put('Worker', class { postMessage({ id }) { queueMicrotask(() => this.onmessage({ data: { type: 'error', id, code: 'card' } })) } terminate() {} })
  const lost = async () => { const one = createCutter(); assert.equal((await one.look()).use, 'gpu'); await assert.rejects(one.load(), { code: 'card' }); return one }
  assert.equal((await (await lost()).look()).use, 'cpu', 'nothing could be kept, and still not the card again')
  refuses = false
  await lost()
  assert.equal((await createCutter().look()).use, 'cpu', 'kept for the next photo')
  kept.set('/cutout/files/no-card', new Response(String(Date.now() - 15 * 24 * 60 * 60 * 1000)))
  assert.equal((await createCutter().look()).use, 'gpu', 'two weeks on, the card gets another try')
})

test('Cancel during the download, then Cut out again: the new start knows its files', async (t) => {
  const { createCutter } = await import('../web/app/imports/ui/components/design/cutout/engine.mjs')
  const put = (name, value) => { const was = Object.getOwnPropertyDescriptor(globalThis, name); Object.defineProperty(globalThis, name, { configurable: true, writable: true, value }); t.after(() => (was ? Object.defineProperty(globalThis, name, was) : delete globalThis[name])) }
  const manifest = { ready: true, files: [{ name: 'c', sha256: 'y' }], sets: { gpu: { model: 'c' }, cpu: { model: 'c' } } }
  put('navigator', {})
  put('fetch', async () => Response.json(manifest))
  const sent = []
  put('Worker', class { postMessage(m) { sent.push(m); queueMicrotask(() => this.onmessage({ data: { type: 'ready', id: m.id, use: 'cpu' } })) } terminate() {} })
  assert.equal(await createCutter().load(), 'cpu')
  assert.deepEqual(sent[0].files, manifest)
})

test('the picture keeps its height on a phone held sideways: the card scrolls, the picture is not squeezed away', async () => {
  const card = await readFile(new URL('web/app/imports/ui/components/design/cutout/CutOutDialog.jsx', root), 'utf8')
  assert.match(card, /<DialogContent sx=\{\{[^}]*gridAutoRows: 'max-content'/)
})

test('a damaged file is called damaged, not kept on another site', async (t) => {
  const { canvasOf } = await import('../web/app/imports/ui/components/design/cutout/engine.mjs')
  globalThis.createImageBitmap = async () => { throw new Error('The source image could not be decoded.') }
  t.after(() => { delete globalThis.createImageBitmap })
  await assert.rejects(canvasOf(new Blob(['not a picture'])), { code: 'unread' })
  assert.match(problemWords('unread'), /damaged/)
})

test('the photo is never sent to be cut out: the worker and the editor send nothing anywhere', async () => {
  const text = async (path) => readFile(new URL(path, root), 'utf8')
  const worker = await text('web/app/public/cutout/worker.mjs')
  assert.equal(worker.match(/\bfetch\(/g).length, 1, 'one fetch: the files')
  for (const path of ['web/app/public/cutout/worker.mjs', 'web/app/public/cutout/pixels.mjs', 'web/app/imports/ui/components/design/cutout/editor.mjs', 'web/app/imports/ui/components/design/cutout/engine.mjs'])
    assert.doesNotMatch(await text(path), /XMLHttpRequest|sendBeacon|WebSocket|method:\s*'(?:POST|PUT)'|https?:\/\/(?!127)[a-z]/i, path)
})

