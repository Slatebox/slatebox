// The name a board gave its slate, through Undo (web/app/imports/api/client/nameSlate.mjs), on the real engine and with what a
// save sends. A board that landed is a step the server takes back; when it says no, the board stays, and so does its name.
// Run: node --import ./scripts/one-engine.mjs --test scripts/slate-name-undo.test.mjs
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { boardStep } from '../web/app/imports/api/common/landed.mjs'
import { nameSlate } from '../web/app/imports/api/client/nameSlate.mjs'

const { JSDOM } = createRequire(new URL('../web/app/package.json', import.meta.url))('jsdom')
const dom = new JSDOM('<!doctype html><body></body>', { pretendToBeVisual: true, url: 'http://localhost/' })
for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'getComputedStyle', 'requestAnimationFrame',
  'cancelAnimationFrame', 'MutationObserver', 'DOMParser', 'Event', 'KeyboardEvent', 'MouseEvent', 'CustomEvent']) {
  Object.defineProperty(globalThis, key, { value: dom.window[key], configurable: true, writable: true })
}
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
dom.window.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 100, height: 40 })
dom.window.SVGElement.prototype.getComputedTextLength = () => 50
dom.window.HTMLCanvasElement.prototype.getContext = () => ({ font: '', measureText: (text) => ({ width: String(text).length * 7 }) })
const { Slatebox } = await import('slateboxjs')

const wait = (ms) => new Promise((done) => { setTimeout(done, ms) })
const note = (id, y) => ({ options: { id, text: id, xPos: 0, yPos: y, width: 200, height: 80 }, relationships: { associations: [] } })

/** An untitled slate on which a board has just landed and named it. call: what the server answers. */
async function open(t, call) {
  const container = document.body.appendChild(document.createElement('div'))
  container.id = `canvas${Math.random().toString(36).slice(2)}`
  const slate = await new Slatebox.slate({ container: container.id, id: 's', viewPort: { allowDrag: true } }, {}).init()
  await slate.loadJSON(JSON.stringify({ options: { id: 's', name: 'Untitled slate' }, nodes: [] }))
  await wait(60)
  t.after(() => { slate.destroy?.(); container.remove() })
  const { v2 } = slate, sent = []
  const broadcast = v2.broadcast
  v2.broadcast = function (type, ...rest) { sent.push(type); return broadcast?.call(this, type, ...rest) }
  nameSlate(slate, 'Now · Next · Later')
  v2.recordHostStep(boardStep({ id: 'b' }, { call, off: ({ name }) => nameSlate(slate, name), on: ({ name }) => nameSlate(slate, name) }))
  return {
    v2, sent,
    saved: () => { const { options, nodes } = JSON.parse(slate.exportJSON()); return [options.name, nodes.length] },
    async draw() {
      await v2.nodes.add(note('one', 0).options)
      v2.undoRedo.snap()
      await wait(700)
    },
    async step(kind) { slate[kind](); await v2.undoRedo.whenRestored(); await wait(20) },
  }
}

test('a landed board, a drawing after it, both undone, and the server keeps the board: its name stays', async (t) => {
  const page = await open(t, async () => { throw Object.assign(new Error('no'), { reason: 'Somebody changed this board, so it stays.' }) })
  await page.draw()
  assert.deepEqual(page.saved(), ['Now · Next · Later', 1])
  await page.step('undo')
  assert.deepEqual(page.saved(), ['Now · Next · Later', 0], 'the drawing goes, the name stays')
  page.sent.length = 0
  await page.step('undo')
  assert.deepEqual(page.saved(), ['Now · Next · Later', 0], 'refused: nothing of the slate changed')
  assert.ok(!page.sent.includes('onSlateReplaced'), 'and nobody else on it is told that something did')
})

test('taken off and put back, the slate has the name that goes with it each time', async (t) => {
  const page = await open(t, async (method) => (method === 'nativeCanvas.takeBack' ? { name: 'Untitled slate' } : { landed: { name: 'Now · Next · Later' } }))
  await page.draw()
  await page.step('undo')
  for (let i = 0; i < 2; i += 1) {
    await page.step('undo')
    assert.deepEqual(page.saved(), ['Untitled slate', 0])
    await page.step('redo')
    assert.deepEqual(page.saved(), ['Now · Next · Later', 0])
  }
  await page.step('redo')
  assert.deepEqual(page.saved(), ['Now · Next · Later', 1], 'the drawing after it comes back too')
})
