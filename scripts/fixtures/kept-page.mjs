// A page of the engine in a simulated browser that shows a preview from Ask Slatebox and then draws what was kept of it, as the
// page does (useConversationPreview shows it, SlateOperationListener draws the stored run). A program of its own: the engine
// takes the browser it finds when it is loaded.
// in (JSON on stdin): { nodes, canvas, plans }: the slate before, the preview's drawing, the plans of the stored runs, in order
// out: { down: previews taken down before each plan was drawn, order: the page's note ids, back first }
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const { nodes, canvas, plans } = JSON.parse(readFileSync(0, 'utf8'))
const { JSDOM } = createRequire(new URL('../../web/app/package.json', import.meta.url))('jsdom')
const { window } = new JSDOM('<!doctype html><div id="slateCanvas" style="width:800px;height:600px"></div>', { pretendToBeVisual: true })
for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MutationObserver', 'DOMParser', 'Event', 'KeyboardEvent', 'MouseEvent', 'CustomEvent'])
  Object.defineProperty(globalThis, key, { value: window[key], configurable: true, writable: true })
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
// a line of text about as high as a page's words are, so no note's box grows over what it stands beside
window.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 50, height: 16 })
window.SVGElement.prototype.getComputedTextLength = () => 50
window.HTMLCanvasElement.prototype.getContext = () => ({ font: '', measureText: (text) => ({ width: String(text).length * 7 }) })
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
const say = process.stdout.write.bind(process.stdout)
for (const name of ['log', 'info', 'warn', 'debug']) console[name] = () => {}

const { compat, SlateOperations, Slatebox } = await import('slateboxjs')
const { previewArtwork, previewCaption, showingPreview, takeDownPreviewsOf } = await import('../../web/app/imports/api/common/conversation-preview.mjs')
const page = await new Slatebox.slate({ container: 'slateCanvas', id: 's1', viewPort: { allowDrag: true } }, {}).init()
const engine = page.v2
await page.loadJSON(JSON.stringify({ options: { name: 'Board' }, nodes }))

const art = previewArtwork(canvas)
const notes = [...art.notes, previewCaption(art.bounds, {})]
const wanted = new Set(notes.map(({ options }) => options.id))
engine.setDragPolicy({ governs: (node) => (wanted.has(node?.id) ? { canMove: false, canSelect: false, persist: false, exportable: false } : null), onEnd: () => ({ accept: false }), onNotesReplaced() {} })
engine.withPolicyAuthority(() => { for (const { options } of notes) engine.nodes.add(compat.v1NodeToV2(options)) })
const takeDown = () => engine.withPolicyAuthority(() => { for (const id of wanted) engine.nodes.remove(id) })
showingPreview(engine, [...wanted], takeDown)

const down = []
for (const plan of plans) {
  down.push(takeDownPreviewsOf(engine, plan))
  await SlateOperations.applySlateOperations(page, plan, { as: 'own', userMessage: '', replay: true, send: false }).applied
}
await new Promise((resolve) => setTimeout(resolve, 200))
// one nobody took down goes when the conversation is told of the Keep
takeDown()
say(JSON.stringify({ down, order: engine.nodes.allNodes.map(({ id }) => id) }))
process.exit(0)
