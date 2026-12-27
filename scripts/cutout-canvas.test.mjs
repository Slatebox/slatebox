// "Remove the background from this photo", said about a photo on a page of a design, all the way: the sentence opens the
// cut-out on that photo, what the card keeps lands on a real slate in Chromium, and one Undo brings the photo back as it was,
// with its crop, its words and its credit. (The cut-out itself: cutout.test.mjs, and a browser with the model, cutout.spec.mjs.)
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import express from 'express'
import * as parts from '../web/app/imports/api/common/design/parts.mjs'
import { cutOutPackages, originalOf, originalPackages, pictureOnly } from '../web/app/imports/api/common/design/cutout.mjs'
import { citeWithPicture, pictureCreditOf } from '../web/app/imports/api/common/picture-credit.mjs'
import { story } from './fixtures/design-page.mjs'
import { world } from './fixtures/design-world.mjs'
import { askCutOut, setCutOutHost } from '../web/app/imports/ui/components/design/cutout/cutoutBus.mjs'

const app = fileURLToPath(new URL('../web/app/', import.meta.url)), engine = fileURLToPath(new URL('../web/app/node_modules/slateboxjs/', import.meta.url))
const imports = Object.fromEntries(Object.entries(JSON.parse(readFileSync(engine + 'package.json', 'utf8')).exports).map(([name, entry]) => [`slateboxjs${name.slice(1)}`, entry?.import?.default ?? entry?.import ?? entry])
  .filter(([, file]) => typeof file === 'string' && /\.m?js$/.test(file)).map(([name, file]) => [name, '/engine' + file.slice(1)]))
let chromium = null
try { ({ chromium } = createRequire(import.meta.url)('playwright')) } catch { /* said below */ }

const ASKED = 'Remove the background from this photo'
const CUT = '/files/2026/12/26/u_abcdefghijklmnopq_QRSTUVWXYZabcdefg.png'

/** The studio on, and the files of the cut-out on this server: what the page is told. */
function setUp(t, design) {
  const was = globalThis.Meteor
  globalThis.Meteor = { ...was, settings: { public: { design } } }
  t.after(() => { globalThis.Meteor = was })
  return { cutOut: parts.cutOutHere?.() === true }
}

test('the sentence opens the cut-out on the photo it is about', async (t) => {
  const opened = []
  const w = world({ host: { can: setUp(t, { on: true, cutOut: true }), cutOut: askCutOut } })
  t.after(setCutOutHost({ notes: () => w.nodes().map(({ options }) => options), selected: () => [], open: (id) => opened.push(id) }))
  const out = await w.ask(ASKED, ['sto-photo'])
  assert.doesNotMatch(out?.reply ?? '', /not on this Slatebox yet/)
  assert.deepEqual(opened, ['sto-photo'])
  assert.match(out.reply, /press Cut out/i)
  assert.equal(w.calls.length, 0, 'no agent was asked')
})

test('where it is not set up, the sentence says so and offers what there is', async (t) => {
  for (const design of [{ on: true, cutOut: false }, { on: true }, { on: false, cutOut: true }]) {
    const w = world({ host: { can: setUp(t, design), cutOut: () => assert.fail('opened') } })
    assert.match((await w.ask(ASKED, ['sto-photo'])).reply, /not on this Slatebox yet\. Crop it closer/)
  }
})

test('the cut-out lands on the photo, and one Undo brings the photo back', { timeout: 120000, skip: !chromium && 'playwright is not installed' }, async (t) => {
  const PHOTO = '/files/2026/12/26/u_abcdefghijklmnopq_ABCDEFGHIJKLMNOPQ.jpg'
  const credit = { title: 'A dog', by: 'Somebody', date: '1900', source: 'A museum', license: 'CC0 1.0', page: 'https://example.com/dog' }
  const nodes = story().map((node) => (node.options.id === 'sto-photo' ? { ...node, options: { ...node.options, image: PHOTO, photo: { url: PHOTO, width: 1600, height: 1200, alt: 'A dog on a beach' }, cite: citeWithPicture(null, PHOTO, credit) } } : node))
  const server = express(), dot = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
  server.get('/', (_req, res) => res.type('html').send(`<!doctype html><script type="importmap">${JSON.stringify({ imports })}</script><div id="slateCanvas" style="position:fixed;inset:0"></div>`))
  server.use('/files', (_req, res) => res.type('png').send(dot))
  server.use('/engine', express.static(engine))
  const listener = server.listen(0, '127.0.0.1')
  await new Promise((resolve) => listener.once('listening', resolve))
  t.after(() => { listener.close(); listener.closeAllConnections() })
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage(), broke = []
  page.on('pageerror', (error) => broke.push(error.message))
  await page.goto(`http://127.0.0.1:${listener.address().port}/`)
  await page.evaluate(async (stored) => {
    const { Slate } = await import('slateboxjs')
    window.slate = new Slate(document.getElementById('slateCanvas'), {})
    await window.slate.loadJSON(JSON.stringify({ options: {}, nodes: stored }))
    await window.slate.pagesReady
  }, nodes)
  const now = () => page.evaluate(() => { const { image, imageCrop, photo, cite, width, height } = JSON.parse(window.slate.exportJSON()).nodes.map(({ options }) => options).find(({ id }) => id === 'sto-photo'); return { image, imageCrop, photo, cite, width, height } })
  // as the canvas sends a change of a note (Canvas.jsx updateNode): one list, one step
  const change = async (packages) => { await page.evaluate(async (list) => { window.slate.collab.invoke(list); await window.slate.pagesReady; await new Promise((done) => { setTimeout(done, 400) }) }, packages.map((one) => ({ ...one, data: { ...one.data, id: 'sto-photo' } }))) }
  const undo = () => page.evaluate(async () => { window.slate.undo(); await window.slate.pagesReady; await new Promise((done) => { setTimeout(done, 400) }) })

  const before = await now()
  assert.equal(before.image, PHOTO)
  assert.ok(before.imageCrop, 'the photo is cropped to its place')
  await change(cutOutPackages({ address: CUT, picture: before.image, width: 1600, height: 1200, options: before }))
  const cut = await now()
  assert.equal(pictureOnly(cut.image), CUT)
  assert.equal(originalOf(cut.image), PHOTO)
  assert.deepEqual(cut.imageCrop, before.imageCrop, 'cropped as the photo was')
  assert.equal(cut.photo?.alt, 'A dog on a beach')
  assert.deepEqual(pictureCreditOf(cut), pictureCreditOf(before), 'its maker is still named')
  assert.deepEqual([cut.width, cut.height], [before.width, before.height])

  await undo()
  assert.deepEqual(await now(), before, 'one Undo')

  await change(cutOutPackages({ address: CUT, picture: before.image, width: 1600, height: 1200, options: before }))
  const again = await now()
  await change(originalPackages({ picture: again.image, width: 1600, height: 1200, options: again }))
  const back = await now()
  assert.deepEqual([back.image, back.imageCrop, back.photo?.alt, pictureCreditOf(back)], [before.image, before.imageCrop, before.photo.alt, pictureCreditOf(before)], 'Put the original back')
  assert.deepEqual(broke, [])
})
