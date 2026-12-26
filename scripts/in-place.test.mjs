// A note shown as it could be, in the real one's place (web/app/imports/ui/common/inPlace.mjs): what the engine is given, what is out
// of sight meanwhile, and that nothing of it is left. The canvas is a stand-in that takes a note's options as the engine's does.
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

const { JSDOM } = await import(pathToFileURL(createRequire(new URL('../web/app/package.json', import.meta.url)).resolve('jsdom')).href)
const win = new JSDOM('<!doctype html><body></body>', { url: 'http://localhost/canvas/x', pretendToBeVisual: true }).window
for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement']) Object.defineProperty(globalThis, key, { value: win[key], configurable: true, writable: true })
const { inPlace } = await import('../web/app/imports/ui/common/inPlace.mjs')

function canvas(notes) {
  const layer = document.createElement('div'), nodes = new Map()
  let policy = null
  const add = (options) => {
    const id = options.id ?? `made-${nodes.size}`, group = document.createElement('i')
    group.id = id
    layer.append(group)
    const node = { id, options, svgGroup: { node: group }, ready: Promise.resolve(), applyGovernance() {} }
    nodes.set(id, node)
    return node
  }
  const engine = { nodes: { add, one: (id) => nodes.get(id), remove(id) { nodes.get(id)?.svgGroup.node.remove(); nodes.delete(id) } }, withPolicyAuthority: (fn) => fn(), notifyNodeChanged() {}, setDragPolicy(one) { policy = one; return () => { policy = null } } }
  notes.forEach(add)
  return { engine, layer, nodes, policy: () => policy, replace() { for (const id of [...nodes.keys()]) engine.nodes.remove(id); notes.forEach(add); policy.onNotesReplaced() } }
}
const pop = { id: 'pop', x: 120, y: 340, width: 400, height: 300, svgContent: '<svg/>' }, other = { id: 'words', x: 0, y: 0, width: 10, height: 10 }
const settled = () => new Promise((resolve) => { setTimeout(resolve, 2) })
const order = ({ layer }) => [...layer.children].map(({ id }) => id.replace(/-[a-z0-9]{1,5}$/, ''))

test('it stands exactly where the real one does, above it and under what lies over it, and the real one is out of sight', async () => {
  const w = canvas([pop, other]), over = inPlace(w.engine)
  over.show({ ...pop, svgContent: '<svg id="new"/>' })
  await settled()
  const shown = [...w.nodes.values()].at(-1).options
  assert.deepEqual([shown.x, shown.y, shown.width, shown.height, shown.svgContent], [120, 340, 400, 300, '<svg id="new"/>'])
  assert.match(shown.id, /^preview-place-pop-/, 'left out of saves as every preview is')
  assert.deepEqual(order(w), ['pop', 'preview-place-pop', 'words'])
  assert.equal(w.nodes.get('pop').svgGroup.node.style.opacity, '0')
  assert.equal(w.policy().governs({ id: shown.id }).persist, false)
  over.show(null)
  assert.deepEqual([order(w), w.nodes.get('pop').svgGroup.node.style.opacity], [['pop', 'words'], ''])
})

test('one choice after another leaves one; the end leaves none; a change by somebody else keeps it on show', async () => {
  const w = canvas([pop, other]), over = inPlace(w.engine)
  over.show({ ...pop, svgContent: 'a' })
  over.show({ ...pop, svgContent: 'b' })
  await settled()
  assert.deepEqual([w.nodes.size, w.nodes.get('pop').svgGroup.node.style.opacity], [3, '0'])
  w.replace()
  await settled()
  assert.deepEqual([w.nodes.size, order(w)[1], [...w.nodes.values()].at(-1).options.svgContent], [3, 'preview-place-pop', 'b'])
  over.end()
  assert.deepEqual([w.nodes.size, w.nodes.get('pop').svgGroup.node.style.opacity, w.policy()], [2, '', null])
})
