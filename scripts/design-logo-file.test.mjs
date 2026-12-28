// The file somebody picks for their logo, read in the page before it is sent (web/app/imports/api/client/logoFile.js): cut to what is painted, and
// on a plate where the design has its colors, as the logo of a brand kit is. The page's canvas is a small stand-in.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { boxOf, readPages } from '../web/app/imports/api/common/design/pages.mjs'
import { loadStarter, pagedPlans, startersFit, wordStarter } from '../web/app/imports/api/common/make/starters.mjs'
import { pageWords } from './design-starters-still.mjs'

// (as the build finds them, without their endings; and the login token from Meteor's accounts)
registerHooks({ resolve: (specifier, context, next) => (specifier === 'meteor/accounts-base' ? { url: 'data:text/javascript,export const Accounts={_storedLoginToken:()=>"token"}', shortCircuit: true } : next(/^\.\/(?:uploadPhoto|uploadHeaders)$/.test(specifier) ? `${specifier}.js` : specifier, context)) })
await pageWords()
const { logosNeeded, logoToSend, readLogo } = await import('../web/app/imports/api/client/logoFile.js')

// ---- a page that draws one picture: letters in one color, 400 by 100 of a 1000 by 500 file, from 100, 200
let color = [255, 255, 255], letters = (x, y) => x >= 100 && x < 500 && y >= 200 && y < 300 && x % 40 < 12
const made = []
class Canvas {
  constructor() { this.width = 0; this.height = 0; this.drew = []; made.push(this) }
  getContext() {
    const canvas = this
    return {
      set fillStyle(fill) { canvas.fill = fill }, beginPath() {}, roundRect() {}, fill() {}, drawImage: (...how) => canvas.drew.push(how.slice(1)),
      getImageData: (_x, _y, width, height) => ({ width, height, data: Uint8ClampedArray.from(Array.from({ length: width * height }, (_, i) => (letters((i % width) * (1000 / width), Math.floor(i / width) * (1000 / width)) ? [...color, 255] : [0, 0, 0, 0])).flat()) }),
    }
  }
  toBlob(done) { done(new Blob([`${this.width} x ${this.height} ${this.fill ?? 'see-through'}`], { type: 'image/png' })) }
}
globalThis.document = { createElement: () => new Canvas() }
globalThis.Image = class { decode = async () => {}; naturalWidth = 1000; naturalHeight = 500 }
const PICKED = new File(['a'], 'logo.png', { type: 'image/png' })

const TEXT = 'Spring sale at Fern & Fig, March 6, 10 am to 4 pm, 20% off all plants, 210 Main Street'
async function design() {
  const one = wordStarter(await loadStarter('big-words'), 'flyer', startersFit('flyer', TEXT, new Date('2026-12-26T12:00:00Z')).said)
  let slate = { options: { id: 's' }, nodes: [] }
  for (const plan of pagedPlans(one.starter, { first: one.page }).plans) slate = applyPlanToJSON(slate, plan).slate
  return { nodes: slate.nodes, page: `${one.page}_page` }
}

test('a picked logo is cut to what is painted, and one that is all paint is sent as it is', async () => {
  const read = await readLogo(PICKED), own = await read.own(), plate = await read.onPlate()
  // (read at 320 pixels: within one of those of the true edge)
  assert.ok(Math.abs(read.width - 372) < 8 && Math.abs(read.height - 100) < 8, `${read.width} x ${read.height}`)
  assert.deepEqual(read.inks, [{ color: '#ffffff', least: 4.5 }])
  assert.equal(await own.text(), `${read.width} x ${read.height} see-through`)
  assert.equal(await plate.text(), `${read.plated.width} x ${read.plated.height} #16181d`)
  // the same room on all four sides
  const [, , , , left, top, width, height] = made.at(-1).drew[0]
  assert.deepEqual([read.plated.width - left - width, read.plated.height - top - height], [left, top])
  assert.deepEqual([own.name, own.type], ['logo.png', 'image/png'])
  const was = letters
  letters = () => true
  assert.equal(await (await readLogo(PICKED)).own(), PICKED)
  letters = was
})

test('what goes up is what its pages need: itself, its plate, or both, and it lands as one photo', async () => {
  const { nodes, page } = await design(), need = (inks) => logosNeeded(nodes, { width: 400, height: 100, inks, plated: { width: 460, height: 160 } }, { logoOn: page })
  assert.deepEqual(need([{ color: '#ffffff', least: 4.5 }]), ['own'])
  // (painted in the color of each of its fields)
  assert.deepEqual(need([{ color: '#ffffff', least: 4.5 }, { color: '#111111', least: 4.5 }]), ['onPlate'])
  assert.deepEqual(need([]), ['own'])
  const { files, photo } = await logoToSend(PICKED, nodes, { logoOn: page })
  assert.equal(files.length, 1)
  assert.deepEqual(photo([{ url: 'u', width: 390, height: 100, file: files[0] }]).inks, [{ color: '#ffffff', least: 4.5 }])
  // one gray no field here is far enough from
  color = [120, 110, 90]
  const gray = await logoToSend(PICKED, nodes, { logoOn: page }), landed = gray.photo([{ url: 'p', width: 450, height: 160, file: gray.files[0] }])
  color = [255, 255, 255]
  assert.deepEqual([gray.files.length, landed.plate, landed.inks], [1, true, []])
})

test('a file that is see-through all over is not sent', async () => {
  const was = letters
  letters = () => false
  try { assert.deepEqual(await logoToSend(PICKED, (await design()).nodes, { logoOn: 'x' }), { nothing: true }) } finally { letters = was }
  const layer = readFileSync(new URL('../web/app/imports/ui/components/photos/PhotoLayer.jsx', import.meta.url), 'utf8')
  assert.match(layer, /if \(logoFiles\?\.nothing\) \{[^}]*setSaid\([^]*?return\n/)
})
test('the place a design keeps for a logo gets the one that is seen there', async () => {
  const { nodes, page } = await design(), { box } = readPages(nodes).find((one) => one.id === page)
  for (const [down, which] of [[0.85, 'own'], [0.02, 'onPlate']]) {
    const place = { options: { id: 'logo_place', slot: 'logo', pageId: page, text: '', opacity: 0, xPos: box.x + box.width * 0.6, yPos: box.y + box.height * down, width: box.width * 0.25, height: box.width * 0.1 } }
    assert.ok(boxOf(place.options).width > 0)
    assert.deepEqual(logosNeeded([...nodes, place], { width: 400, height: 100, inks: [{ color: '#ffffff', least: 4.5 }], plated: { width: 460, height: 160 } }, { noteId: 'logo_place' }), [which])
  }
})

test('a picture put in the place of another, dropped or pasted is never changed', () => {
  const layer = readFileSync(new URL('../web/app/imports/ui/components/photos/PhotoLayer.jsx', import.meta.url), 'utf8')
  assert.match(layer, /const forLogo = logoOn \|\| \(note\?\.options\?\.slot === 'logo' && !note\.options\.image\)/)
  assert.match(layer, /const logoFiles = forLogo \? await import\('\.\.\/\.\.\/\.\.\/api\/client\/logoFile'\)/)
})
