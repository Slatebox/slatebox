// A photo's tools on the open canvas, with the real engine on a stand-in browser: each thing a person does to a photo is one
// Undo and one Redo, however soon after the last, and a shape is worked out from the place the photo is stored at, also
// while the canvas still glides it there.
// Run: node --import ./scripts/one-engine.mjs --test scripts/photo-steps.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { story } from './fixtures/design-page.mjs'

const { JSDOM } = createRequire(new URL('../web/app/package.json', import.meta.url))('jsdom')
const dom = new JSDOM('<!doctype html><body></body>', { pretendToBeVisual: true, url: 'http://localhost/' })
for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'getComputedStyle', 'requestAnimationFrame',
  'cancelAnimationFrame', 'MutationObserver', 'DOMParser', 'Event', 'KeyboardEvent', 'MouseEvent', 'CustomEvent', 'AbortController', 'AbortSignal']) {
  Object.defineProperty(globalThis, key, { value: dom.window[key], configurable: true, writable: true })
}
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
dom.window.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 100, height: 40 })
dom.window.SVGElement.prototype.getScreenCTM = () => null
dom.window.SVGElement.prototype.getComputedTextLength = () => 50
dom.window.HTMLCanvasElement.prototype.getContext = () => ({ font: '', measureText: (text) => ({ width: String(text).length * 7 }) })
Object.assign(meteor.Meteor, { userId: () => 'ada', user: () => null })

const { Slatebox } = await import('slateboxjs')
const { openCrop } = await import('slateboxjs/design/content')
const { nextStep, sendEdit, standing } = await import('../web/app/imports/api/client/photoSteps.mjs')
const { deleteNotes } = await import('../web/app/imports/ui/components/stylebar/deleteNotes.mjs')
const { default: executeSlateOperations } = await import('../web/app/imports/api/client/executeSlateOperations.js')
const { act } = await import('../web/app/imports/api/common/design/act.mjs')
const { cutOutPackages, originalOf } = await import('../web/app/imports/api/common/design/cutout.mjs')
const { replacePackages } = await import('../web/app/imports/api/common/photos/photos.mjs')
const { boxOf, readPages } = await import('../web/app/imports/api/common/design/pages.mjs')
const { shapeOn, shapeTakenBack, shapedFrom, theirsKept } = await import('../web/app/imports/api/common/design/photo-shapes.mjs')
const read = (path) => readFileSync(new URL(`../web/app/imports/${path}`, import.meta.url), 'utf8')
const wait = (ms) => new Promise((done) => { setTimeout(done, ms) })

const ID = 'sto-photo', CUT = '/files/2026/12/27/u_abcdefghijklmnopq_QRSTUVWXYZabcdefg.png', OTHER = { url: 'https://example.com/cat.jpg', width: 900, height: 1500 }

async function open(t, more = {}) {
  const container = document.body.appendChild(document.createElement('div'))
  container.id = `canvas${Math.random().toString(36).slice(2)}`
  const slate = await new Slatebox.slate({ container: container.id, id: 's', viewPort: { allowDrag: true } }, {}).init()
  const nodes = story().map((node) => (node.options.id === ID ? { ...node, options: { ...node.options, ...more } } : node))
  await slate.loadJSON(JSON.stringify({ options: { id: 's', name: 'Post', containerStyle: { backgroundColor: '#ffffff' } }, nodes }))
  await wait(60)
  t.after(() => { slate.destroy?.(); container.remove() })
  const { v2 } = slate, note = () => v2.getNode(ID)
  v2.undoRedo.clear(); v2.undoRedo.snap(true)
  const packages = (list) => list.map((pkg) => ({ ...pkg, data: { ...pkg.data, id: ID } }))
  const photo = () => { const o = JSON.parse(slate.exportJSON()).nodes.find(({ options }) => options.id === ID).options; return { image: o.image, shape: shapeOn(o), crop: o.imageCrop ?? null, box: boxOf(o) } }
  const go = async (way) => { v2[way](); await v2.undoRedo.whenRestored(); await wait(20); return photo() }
  /** A shape as the photo's bar puts it on. */
  const shape = async (id, from) => {
    const stored = v2.getAllNodes().map((node) => ({ options: standing(node) })), pages = readPages(stored)
    const out = act('photoShape', { shape: id, ...(from && { from }) }, { slate: { nodes: stored }, target: { page: 'sto', ids: [ID] }, pages })
    nextStep(slate)
    await executeSlateOperations({ slate, plan: { message: out.say, operations: out.ops }, userMessage: out.say, as: 'own' })
    nextStep(slate)
    return boxOf(out.ops[0].changes)
  }
  const TOOLS = {
    cut: () => sendEdit(slate, packages(cutOutPackages({ address: CUT, picture: note().options.image, width: 1600, height: 1200, options: note().options }))),
    swap: () => sendEdit(slate, packages(replacePackages(OTHER, note().options))),
    circle: () => shape('circle'),
    arch: () => shape('arch'),
    /** The crop itself, opened, mirrored and kept, with the step the bar begins as it opens. */
    async crop() {
      let session = null
      v2.options.events = { ...v2.options.events, onPictureCrop: (now) => { if (now) { nextStep(v2); session = now } } }
      assert.equal(openCrop(note()), true)
      for (let i = 0; i < 100 && !session; i += 1) await wait(5) // eslint-disable-line no-await-in-loop
      session.flip(true); session.keep()
    },
  }
  return { slate, v2, note, photo, go, shape, TOOLS }
}

for (const order of [['cut', 'swap'], ['crop', 'swap'], ['swap', 'crop'], ['cut', 'crop'], ['circle', 'crop'], ['circle', 'arch'], ['circle', 'cut', 'swap'], ['cut', 'arch', 'swap', 'crop']]) {
  test(`${order.join(', then ')}, one right after another: one Undo each, and Redo goes the same way back`, async (t) => {
    const page = await open(t), seen = [page.photo()]
    for (const tool of order) { await page.TOOLS[tool](); seen.push(page.photo()); await wait(30) } // eslint-disable-line no-await-in-loop
    for (let i = 1; i < seen.length; i += 1) assert.notDeepEqual(seen[i], seen[i - 1], `${order[i - 1]} changed the photo`)
    for (let i = seen.length - 2; i >= 0; i -= 1) assert.deepEqual(await page.go('undo'), seen[i], `Undo takes back ${order[i]} alone`) // eslint-disable-line no-await-in-loop
    for (let i = 1; i < seen.length; i += 1) assert.deepEqual(await page.go('redo'), seen[i], `Redo does ${order[i - 1]} again`) // eslint-disable-line no-await-in-loop
    // the same when a person takes their time
    await wait(650)
    for (let i = seen.length - 2; i >= 0; i -= 1) assert.deepEqual(await page.go('undo'), seen[i]) // eslint-disable-line no-await-in-loop
  })
}

test('cut out, then swap: the first Undo gives the cut-out, the second the photo it was made from', async (t) => {
  const page = await open(t), { image } = page.photo()
  page.TOOLS.cut(); await wait(200); page.TOOLS.swap()
  assert.equal(page.photo().image, OTHER.url)
  assert.equal(originalOf((await page.go('undo')).image), image)
  assert.equal((await page.go('undo')).image, image)
})

test('what comes right after a shape, a cut-out or a swap is a step of its own: Delete, or another change to the note', async (t) => {
  for (const tool of ['circle', 'cut', 'swap']) { // eslint-disable-line no-restricted-syntax
    const page = await open(t), first = page.photo() // eslint-disable-line no-await-in-loop
    await page.TOOLS[tool](); const done = page.photo(); await wait(100) // eslint-disable-line no-await-in-loop
    deleteNotes(page.slate, [page.note()]); await wait(20) // eslint-disable-line no-await-in-loop
    assert.equal(page.note(), undefined)
    assert.deepEqual(await page.go('undo'), done, `the photo is back as ${tool} left it`) // eslint-disable-line no-await-in-loop
    sendEdit(page.slate, [{ type: 'onNodeColorChanged', data: { id: ID, opacity: 0.5, color: '#ff0000' } }]); await wait(20) // eslint-disable-line no-await-in-loop
    assert.deepEqual(await page.go('undo'), done) // eslint-disable-line no-await-in-loop
    assert.deepEqual(await page.go('undo'), first) // eslint-disable-line no-await-in-loop
  }
})

const middle = ({ x, y, width, height }) => [x + width / 2, y + height / 2]
const near = (a, b, what) => a.forEach((value, i) => assert.ok(Math.abs(value - b[i]) <= 1, `${what}: ${a} is not ${b}`))
for (const [what, more] of [['a photo', {}], ['a turned photo', { rotate: { rotationAngle: 20 } }], ['a mirrored photo', { imageCrop: { x: 0.125, y: 0, w: 0.75, h: 1, flipX: true } }], ['a wide photo', { height: 500 }], ['a tall photo', { width: 400 }]]) {
  test(`${what} in one shape after another, each while the canvas may still glide it: its middle stays, and what is stored is what the bar said`, async (t) => {
    const page = await open(t, more), first = page.photo().box
    let last = null
    for (const id of ['circle', 'arch', 'heart', 'rounded', 'torn', 'circle', 'plain']) {
      const from = shapedFrom(last, ID, boxOf(standing(page.note())))
      const now = await page.shape(id, from) // eslint-disable-line no-await-in-loop
      last = { id: ID, from, now }
      assert.deepEqual(from, first, 'each from the photo as it was')
      assert.deepEqual(page.photo().box, now)
      near(middle(now), middle(first), id)
      await wait(40) // eslint-disable-line no-await-in-loop
      assert.deepEqual(boxOf(standing(page.note())), now, 'what the bar reads is what is stored')
    }
    assert.deepEqual(page.photo().box, first)
  })
}

test('a photo a teammate moves is put in a shape, and Cancel puts it back, where they move it to, not half way', async (t) => {
  const page = await open(t), was = structuredClone(standing(page.note()))
  page.v2.invoker.onNodesMove({ type: 'onNodesMove', data: { dur: 350, nodes: [{ id: ID, x: was.x + 400, y: was.y + 300 }] } })
  await wait(120)
  const half = page.note().options.x
  assert.ok(half > was.x && half < was.x + 400, 'it is on its way')
  const there = { ...boxOf(was), x: was.x + 400, y: was.y + 300 }
  assert.deepEqual(boxOf(standing(page.note())), there)
  const kept = theirsKept(was, was, standing(page.note()))
  await page.shape('circle')
  const gave = structuredClone(standing(page.note()))
  near(middle(boxOf(gave)), middle(there), 'the circle')
  await wait(450)
  assert.deepEqual(boxOf(page.note().options), page.photo().box, 'the canvas has come to rest where it is stored')
  const back = shapeTakenBack(kept, gave, standing(page.note()))
  if (boxOf(gave).width !== there.width) assert.deepEqual(boxOf(back), there)
  else assert.deepEqual(boxOf(gave), there)
})

test('the bar, the canvas and the swap go this way', () => {
  const bar = read('ui/components/design/ThingBar.jsx'), canvas = read('ui/pages/Canvas.jsx')
  assert.doesNotMatch(bar, /getNode\([^)]*\)\?\.options|options: node\.options/, 'no place is read half way')
  assert.match(bar, /nextStep\(slate\)\n\s+try \{ await executeSlateOperations\([^\n]*\); nextStep\(slate\); /, 'a step of its own, begun and ended')
  assert.match(read('ui/components/design/PageBar.jsx'), /const stored = [^\n]*options: standing\(node\)/)
  assert.match(bar, /if \(session\) \{\n[^\n]*\n\s+nextStep\(v2\)/)
  assert.match(canvas, /const onUpdateNode = [\s\S]{0,300}sendEdit\(slate\.current, packages\)/)
  assert.match(read('ui/components/photos/PhotoLayer.jsx'), /updateNode\(\(node\) => replacePackages\(/)
  assert.match(read('ui/components/design/cutout/CutOutHost.jsx'), /updateNode\(packages, \[node\]\)/)
})
