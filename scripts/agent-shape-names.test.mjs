// An agent's edit that asks for a shape by name, for every shape of the shape menu: a new note and a note that is there,
// from an agent with a token and from Ask Slatebox, saved by the server and drawn by the engine's own canvas (jsdom).
// Before: a cross, a cloud, a speech bubble and the two-way arrow were refused, or in Ask Slatebox taken out without a
// word, so "make it a cloud" changed nothing and a new cloud was a box; rect, roundedRect and rhombus were refused too.
//   node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/agent-shape-names.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'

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
// (after the window: the engine's drawing library takes the document it finds when it loads)
const { Slatebox } = await import('slateboxjs')
const { flattenShape, parseShapePath } = await import('slateboxjs/shapes')
const { makeExecWorld } = await import('./exec-test-world.mjs')
const { shapeSaid } = await import('../web/app/server/actions/shape-words.mjs')
const { default: menuShapes } = await import('../web/app/imports/ui/components/node/defaultShapes.js')

const TOKEN = { kind: 'agent', userId: 'owner', tokenId: 'tok1', tokenName: 'A token', scopes: ['slates:read', 'slates:write'] }
const ASK = { ...TOKEN, tokenId: 'session:c1', tokenName: 'Slatebox conversation', modelPlans: true }

/** The edit, saved: one new note of the shape and the note "second" changed to it. → the two notes as they are kept. */
async function edited(shape, who) {
  const w = makeExecWorld()
  try {
    await w.registry.run(who, 'slates.applyOperations', {
      shareId: 'demo', mode: 'save', expectedRevision: w.slate('demo').revision ?? 0, userMessage: `Add a ${shape} and make the second note one`,
      plan: { message: 'Shapes', operations: [
        { kind: 'add_nodes', count: 1, ids: ['new'], shape, text: 'New', x: 900, y: 900 },
        { kind: 'update_nodes', target: { ids: ['second'] }, changes: { shape } },
      ] },
    }, { idempotencyKey: `shape-names-${who.tokenId.length}-0001` })
    return ['new', 'second'].map((id) => structuredClone(w.slate('demo').nodes.find((note) => note.options.id === id)))
  } finally { w.close?.() }
}

/** The outline the canvas draws for a note, as path data (its nested svg's path). */
async function drawnBy(notes) {
  const container = document.body.appendChild(document.createElement('div'))
  container.id = `canvas${Math.random().toString(36).slice(2)}`
  const slate = await new Slatebox.slate({ container: container.id, id: 's', viewPort: { allowDrag: true } }, {}).init()
  try {
    await slate.loadJSON(JSON.stringify({ options: { id: 's', name: 'Plan', containerStyle: { backgroundColor: '#ffffff' } }, nodes: notes }))
    await new Promise((done) => { setTimeout(done, 40) })
    return notes.map(({ options }) => {
      const group = slate.v2.nodes.one(options.id).svgGroup.node
      const outline = [...group.querySelectorAll('path, rect, ellipse, circle')].find((el) => el.getAttribute('fill') && el.getAttribute('fill') !== 'none')
      if (outline.tagName !== 'path') return { tag: outline.tagName }
      return { tag: 'path', d: outline.getAttribute('d') }
    })
  } finally { slate.destroy?.(); container.remove() }
}

/** How much of its box an outline fills, and how much of each quarter: what tells one shape from another at any size. */
function look(d) {
  const parts = flattenShape(parseShapePath(d))
  const all = parts.flat(); const xs = all.map(([x]) => x); const ys = all.map(([, y]) => y)
  const [left, top] = [Math.min(...xs), Math.min(...ys)]; const [wide, high] = [Math.max(...xs) - left, Math.max(...ys) - top]
  assert.ok(wide > 0 && high > 0, `it has an area: ${d}`)
  const inside = (x, y) => parts.reduce((odd, ring) => ring.reduce((is, [ax, ay], i) => {
    const [bx, by] = ring[(i + 1) % ring.length]
    return (ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !is : is
  }, odd), false)
  const fill = Array(16).fill(0)
  for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) if (inside(left + ((i + 0.5) / 40) * wide, top + ((j + 0.5) / 40) * high)) fill[Math.floor(i / 10) * 4 + Math.floor(j / 10)] += 0.01
  return fill
}
const apart = (a, b) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / 16
const BOX = 'M0 0H100V60H0Z'

for (const shape of menuShapes.filter(({ key }) => key !== 'line')) {
  test(`${shape.name}: said by an agent, by its key or its name, it is drawn as the shape menu's`, async () => {
    const want = look(shape.path)
    for (const who of [TOKEN, ASK]) for (const said of [shape.key, shape.name]) {
      const notes = await edited(said, who)
      for (const [i, drawn] of (await drawnBy(notes)).entries()) {
        const label = `${said}, ${who === ASK ? 'Ask Slatebox' : 'a token'}, ${i ? 'a note that was there' : 'a new note'}: ${JSON.stringify(drawn).slice(0, 160)}`
        if (drawn.tag !== 'path') { assert.ok(shape.key === 'rect' ? drawn.tag === 'rect' : shape.key === 'circle' && drawn.tag !== 'rect', label); continue }
        const got = look(drawn.d)
        assert.ok(apart(got, want) < 0.12, `${label} (${apart(got, want).toFixed(3)} off)`)
        if (!['rect', 'roundedRect', 'stickyNote'].includes(shape.key)) assert.ok(apart(got, look(BOX)) > 0.05, `${label} is no box`)
      }
    }
  })
}

test('the menu\'s Line is no note\'s shape: refused with what to write, never a box', async () => {
  assert.equal(shapeSaid('line'), null)
  await assert.rejects(edited('line', TOKEN), (error) => error.code === 'invalid_operation_plan' && /shape/.test(error.message))
})

test('a word the canvas does not know stays as written, and names of Object\'s own are no shapes', () => {
  for (const word of ['cylinder', 'constructor', 'toString', '', '  ', 5, null, undefined]) assert.equal(shapeSaid(word), null, String(word))
  assert.equal(shapeSaid('Rounded Rectangle'), 'roundedrectangle')
  assert.equal(shapeSaid('speech bubble').name, 'Speech')
})
