// The note a drawing began with, taken back when nothing was drawn (ui/components/ai/drawing.mjs), on the real engine: the
// change reaches the room and the save (onSlateChanged), and neither Undo nor Redo brings the note back.
// Run: node --import ./scripts/one-engine.mjs --test scripts/first-note-taken-back.test.mjs
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { noteLook } from '../web/app/imports/api/common/first-note-words.mjs'
import { takeNoteBack } from '../web/app/imports/ui/components/ai/drawing.mjs'

const { JSDOM } = createRequire(new URL('../web/app/package.json', import.meta.url))('jsdom')
const dom = new JSDOM('<!doctype html><body><div id="slate"></div></body>', { pretendToBeVisual: true, url: 'http://localhost/' })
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

const text = 'Order\nPack\nShip Flow'
async function withNote() {
  document.body.innerHTML = '<div id="slate"></div>'
  const sent = []
  const slate = await new Slatebox.slate({ container: 'slate', id: 's' }, { onSlateChanged: (pkg) => sent.push(...[pkg].flat().map((one) => one?.type)) }).init()
  await wait(300)
  const here = () => slate.nodes.allNodes.map((note) => note.options.id), node = new Slatebox.node({ id: 'n1', name: 'n1', text, xPos: 10000, yPos: 10000, width: 200, height: 70, vectorPath: 'M0,0h200v70h-200z', backgroundColor: '#fff', fontSize: 34 })
  slate.nodes.add(node)
  await node.v2.ready
  const look = noteLook(node) // as initAIConversation keeps it
  await wait(900)
  assert.deepEqual(here(), ['n1'])
  sent.length = 0
  return { slate, sent, here, drawing: { firstNote: { id: 'n1', text, look } } }
}

test('the note goes for everyone and from the save, and no Undo or Redo brings it back', async () => {
  const { slate, sent, here, drawing } = await withNote()
  await takeNoteBack(drawing, slate)
  await wait(900)
  assert.deepEqual(here(), [])
  assert.deepEqual(sent.filter((type) => type === 'onNodeDeleted'), ['onNodeDeleted'], 'told once to the room and the save')
  for (const step of ['undo', 'undo', 'redo', 'redo']) { slate[step](); await wait(300); assert.deepEqual(here(), [], step) }
})

test('a note a teammate wrote in, moved or colored meanwhile stays', async () => {
  for (const change of [
    { type: 'onNodeTextChanged', data: { id: 'n1', text: 'Order, by Friday' } },
    { type: 'onNodesMove', data: { nodeOptions: [{ id: 'n1', xPos: 10090, yPos: 10040 }] } },
    { type: 'onNodeColorChanged', data: { id: 'n1', color: '#ffdd00', opacity: 1 } },
  ]) {
    const { slate, sent, here, drawing } = await withNote()
    await slate.v2.othersChange(() => slate.collab.exe(change))
    await wait(900)
    await takeNoteBack(drawing, slate)
    await wait(300)
    assert.deepEqual([here(), sent.includes('onNodeDeleted')], [['n1'], false], change.type)
  }
})

test('a height the engine gives the note later, when its font arrives, is nobody\'s change; a person\'s own size is', async () => {
  const later = await withNote(), note = later.slate.nodes.allNodes[0].v2
  assert.ok(note._fitted?.includes(note.options.height), 'the engine says which heights are its own')
  // (noteSettle.ts refitText: the words measured again in their own font)
  note.options.height += 41
  note._fitted.push(note.options.height)
  await takeNoteBack(later.drawing, later.slate)
  assert.deepEqual(later.here(), [])
  const sized = await withNote(), { width, height } = sized.slate.nodes.allNodes[0].v2.options
  await sized.slate.v2.othersChange(() => sized.slate.collab.exe({ type: 'onNodeResized', data: { id: 'n1', width, height: height + 60 } }))
  await wait(600)
  await takeNoteBack(sized.drawing, sized.slate)
  assert.deepEqual(sized.here(), ['n1'])
})
