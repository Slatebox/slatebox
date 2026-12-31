// 3D's dialogs and cards as a person meets them, on the real engine: the size question when a size cannot be, the files
// after the size was asked for, "Ready to make?" with and without an account, and the phone's card. The app's own
// components, React and MUI under jsdom.
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { absent, same } from './dom-assert.mjs'
import { readFileSync } from 'node:fs'
import { createRequire, registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'

// What stands between a component and the page: styles, the saved file, and the page's one engine and way to save.
const STAND_INS = { 'here.mjs': 'export const solidEngine = () => globalThis.__solid.engine\nexport const carryOut = (slate, plan) => globalThis.__solid.carryOut(slate, plan)', slatePdf: 'export const saveFile = (...file) => globalThis.__solid.saved.push(file)', noteDownload: 'export default () => {}' }
registerHooks({ resolve: (spec, context, next) => {
  if (spec.endsWith('.css')) return { url: 'css:' + spec, shortCircuit: true }
  const name = spec.split('/').at(-1)
  return STAND_INS[name] && /components\/solid\//.test(context.parentURL ?? '') ? { url: 'stand-in:' + name, shortCircuit: true } : next(spec, context)
}, load: (url, context, next) => (url.startsWith('css:') ? { format: 'module', source: '', shortCircuit: true } : url.startsWith('stand-in:') ? { format: 'module', source: STAND_INS[url.slice(9)], shortCircuit: true } : next(url, context)) })

const { JSDOM } = await import(pathToFileURL(createRequire(new URL('../web/app/package.json', import.meta.url)).resolve('jsdom')).href)
const { window: win } = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/a1?view=3d', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'localStorage', 'HTMLElement', 'Element', 'Node', 'CustomEvent', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.__paySheetTest = { settings: { public: {} }, userId: () => null, user: () => null, watch: () => () => {} }

const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { applyPlanToJSON } = await import('slateboxjs/operations')
const { loadKernel, solidEngine } = await import('slateboxjs/solid')
const wasm = readFileSync(new URL('../web/app/private/solid/manifold.wasm', import.meta.url))
const kernel = () => loadKernel(wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength))
const { cardOf, learn } = await import('../web/app/imports/api/common/solids/page.mjs')
const load = async (name) => (await import(`../web/app/imports/ui/components/solid/${name}.jsx`)).default
const [SolidSize, SolidExport, SolidCheck, SolidCard, SolidOffer] = await Promise.all(['SolidSize', 'SolidExport', 'SolidCheck', 'SolidCard', 'SolidOffer'].map(load))
const { SizeSheet } = await import('../web/app/imports/ui/components/solid/SolidSize.jsx')
const h = React.createElement
const wait = (ms = 30) => act(async () => { await new Promise((resolve) => { setTimeout(resolve, ms) }) })
test.after(() => win.close())

const note = (id, x, y, width, height, more = {}) => ({ options: { id, text: id, xPos: x, yPos: y, width, height, shape: 'rectangle', vectorPath: 'rectangle', backgroundColor: '#336699', opacity: 1, ...more }, relationships: { associations: [] } })
const stored = (nodes, space3d) => ({ options: { id: 's', name: 'Bracket', ...(space3d && { space3d: { v: 1, unit: 'mm', ...space3d } }) }, nodes })

function mount(element) {
  const at = win.document.body.appendChild(win.document.createElement('div')), root = createRoot(at)
  const button = (name) => [...at.querySelectorAll('button')].find((one) => (one.getAttribute('aria-label') ?? one.textContent).trim() === name)
  return {
    at, draw: (what = element) => act(async () => root.render(what)), end: () => act(async () => { root.unmount(); at.remove() }), text: () => at.textContent, button,
    press: async (name) => { assert.ok(button(name), `a button "${name}" in: ${at.textContent}`); await act(async () => { button(name).click() }); await wait() },
    type: async (value, input = at.querySelector('input:not([type=range])')) => {
      await act(async () => { Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value').set.call(input, value); input.dispatchEvent(new win.Event('input', { bubbles: true })) })
      await act(async () => { if (input.form) input.form.requestSubmit(); else input.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
      await wait()
    },
  }
}

test('a size that cannot be is refused in words in the dialog, and every way on from there works', async () => {
  const slate = stored([note('Plate', 0, 0, 600, 400, { solidThickness: 30 })], { mmPerUnit: 0.1 }), plans = []
  let done = 0, refuse = false
  const page = mount(h(SolidSize, { note: slate.nodes[0].options, space: { mmPerUnit: 0.1, unit: 'mm' }, slate, onPlan: async (plan) => { plans.push(plan); return !refuse }, onDone: () => { done++ } }))
  await page.draw()
  await page.type('0.2 mm')
  assert.match(page.text(), /Keep thickness at 3 mm, or scale it/)
  await page.press('Keep 3 mm')
  const said = page.at.querySelector('[role=alert]').textContent
  assert.match(said, /thick/i)
  assert.deepEqual([plans.length, done, page.button('Scale it').disabled, page.button('Keep 3 mm').disabled], [0, 0, false, false])
  // the same answer again says the same, another size is one press away, and the other answer is taken
  await page.press('Keep 3 mm')
  assert.equal(page.at.querySelector('[role=alert]').textContent, said)
  await page.press('Another size')
  absent(page.at, '[role=alert]')
  await page.type('0.2 mm')
  // a save the server refuses leaves it open too
  refuse = true
  await page.press('Scale it')
  assert.match(page.text(), /could not be saved/)
  assert.equal(done, 0)
  refuse = false
  await page.press('Scale it')
  assert.deepEqual([plans.length, done], [2, 1])
  await page.end()
})

test('on a phone the sheet\'s title is what is asked, also once the size is given', async () => {
  const slate = stored([note('Plate', 0, 0, 600, 400, { solidThickness: 30 })], { mmPerUnit: 0.1 })
  let closed = 0
  const page = mount(h(SizeSheet, { note: slate.nodes[0].options, space: { mmPerUnit: 0.1, unit: 'mm' }, slate, onPlan: async () => true, onDone: () => {}, onClose: () => { closed++ } }))
  await page.draw()
  const sheet = () => win.document.querySelector('.sb-sheet'), title = () => sheet().querySelector('.sb-sheet-head h2').textContent
  const press = async (name) => { await act(async () => { [...sheet().querySelectorAll('button')].find((one) => (one.getAttribute('aria-label') ?? one.textContent) === name).click() }); await wait() }
  assert.equal(title(), 'How wide is this in real life?')
  await page.type('0.2 mm', sheet().querySelector('input'))
  assert.equal(title(), 'Keep thickness at 3 mm, or scale it with the drawing?')
  assert.equal(sheet().getAttribute('aria-label'), title(), 'a screen reader hears the same')
  // refused: the question stays, and another size asks the first one again
  await press('Keep 3 mm')
  assert.equal(title(), 'Keep thickness at 3 mm, or scale it with the drawing?')
  await press('Another size')
  assert.equal(title(), 'How wide is this in real life?')
  await press('Close')
  assert.equal(closed, 1)
  await page.end()
})

/** The page's slate and engine, for the dialogs that find them for themselves. */
function world(slate) {
  const at = { slate }, real = solidEngine({ kernel }), v2 = {
    options: slate.options, element: null, exportJSON: (nodes) => structuredClone({ options: at.slate.options, nodes: nodes ?? at.slate.nodes }),
    nodes: { get allNodes() { return at.slate.nodes } }, getNode: (id) => at.slate.nodes.find((one) => one.options.id === id),
  }
  globalThis.__solid = {
    saved: [], engine: { build: (asked) => real.build(asked), check: (asked) => real.check(asked), write: (asked) => real.write(asked) },
    carryOut: async (_slate, plan) => { at.slate = applyPlanToJSON(at.slate, plan, { userMessage: '' }).slate },
  }
  return { at, v2, saved: globalThis.__solid.saved }
}
const L = [note('Foot', 0, 300, 600, 120, { solidThickness: 30, groupId: 'g' }), note('Arm', 0, 0, 120, 400, { solidThickness: 30, groupId: 'g' })]

test('a STEP that asked for the real size is made once the size is there', async () => {
  const { v2, saved, at } = world(stored(structuredClone(L)))
  const page = mount(h(SolidExport, { slate: { v2, shareId: 'abc123' }, alone: true }))
  await page.draw(); await wait(80)
  await page.press('Download CAD solid (STEP)')
  assert.match(page.text(), /How wide is this in real life/)
  assert.equal(saved.length, 0)
  await page.type('60 mm')
  if (/or scale it with the drawing/.test(page.text())) await page.press([...page.at.querySelectorAll('button')].find((one) => /^Keep/.test(one.textContent)).textContent)
  await wait(400)
  assert.equal(at.slate.options.space3d.mmPerUnit, 0.1)
  assert.equal(saved.length, 1)
  assert.match(saved[0][1], /\.step$/)
  assert.match(page.text(), /Saved STEP, 60 × 42 × 3 mm/)
  // set from its own button, nothing is made that nobody asked for
  await page.press('Change')
  await page.type('120 mm')
  await page.press('Scale it'); await wait(200)
  assert.equal(saved.length, 1)
  await page.end()
})

test('every file has a line of its own: the groups take as many as the longest has', async () => {
  const { v2 } = world(stored(structuredClone(L), { mmPerUnit: 0.1 }))
  const page = mount(h(SolidExport, { slate: { v2, shareId: 'abc123' }, alone: true }))
  await page.draw(); await wait(80)
  const groups = page.at.querySelector('.sb-solid-groups'), most = Math.max(...[...groups.querySelectorAll('section')].map((one) => one.querySelectorAll('li').length))
  assert.equal(Number(groups.style.getPropertyValue('--sb-solid-lines')), 1 + most)
  const css = readFileSync(new URL('../web/app/imports/ui/components/solid/solid.css', import.meta.url), 'utf8')
  assert.match(css, /\.sb-solid-groups section \{[^}]*grid-row: span var\(--sb-solid-lines\);/)
  await page.end()
})

test('a file that is refused says why once, and that words are not in files once', async () => {
  const { v2, saved } = world(stored([note('Plate', 0, 0, 1000, 600, { solidThickness: 30 }), note('Bite', 700, -200, 600, 1000, { text: '', shape: 'ellipse', vectorPath: 'ellipse', solidKind: 'cut' })], { mmPerUnit: 0.1 }))
  const page = mount(h(SolidExport, { slate: { v2, shareId: 'abc123' }, alone: true }))
  await page.draw(); await wait(80)
  await page.press('Download CAD solid (STEP)'); await wait(100)
  assert.equal(saved.length, 0)
  assert.match(page.text(), /No file was made/)
  assert.equal(page.text().match(/not in (the )?files/gi).length, 1)
  await page.end()
})

test('a slate that could not be worked out says so with a way to try again, not a list of files that cannot be pressed', async () => {
  const { v2 } = world(stored(structuredClone(L), { mmPerUnit: 0.1 })), { build } = globalThis.__solid.engine
  globalThis.__solid.engine.build = async () => { throw Object.assign(new Error('Slatebox was updated. Reload to open 3D.'), { code: 'solid_files_gone' }) }
  const page = mount(h(SolidExport, { slate: { v2, shareId: 'abc123' }, alone: true }))
  await page.draw(); await wait(80)
  assert.equal(page.text(), 'Slatebox was updated. Reload to open 3D.Try again')
  globalThis.__solid.engine.build = build
  await page.press('Try again'); await wait(80)
  assert.match(page.text(), /^60 × 42 × 3 mm/)
  await page.end()
})

const check = async (slate, more = {}) => {
  const engine = solidEngine({ kernel }), known = learn(null, await engine.build({ slate })), result = more.result && { ...(await engine.check({ slate, for: 'any' })), ...more.result }
  const page = mount(h(SolidCheck, { engine: result ? { check: async () => result } : engine, slate: () => slate, known, editable: false, canExport: false, onShow() {}, onPlan() {}, onSize() {}, onDownload() {}, ...more.props }))
  await page.draw(); await wait(60)
  return page
}

test('Ready to make? counts the notes, says which files will not be made and why, and never ends in nothing to press', async () => {
  const bracket = stored([...L, ...[[35, 35], [500, 335]].map(([x, y], i) => note('h' + i, x, y, 50, 50, { text: '', shape: 'ellipse', vectorPath: 'ellipse', solidKind: 'cut' }))], { mmPerUnit: 0.1 })
  const editor = await check(bracket, { props: { editable: true, canExport: true } })
  assert.match(editor.text(), /Ready\. One solid piece\./)
  assert.match(editor.text(), /Made of 4 notes, 60 × 42 × 3 mm in all/)
  assert.ok(editor.button('Download files'))
  await editor.end()
  // an engine that says which formats would be refused (CheckResult.cannot)
  const cannot = ['step', 'dxf'].map((format) => ({ format, code: 'outline_crosses', noteIds: ['Foot'], message: 'The oval crosses the edge of “Foot”. Move it in.' }))
  const some = await check(bracket, { result: { cannot }, props: { canExport: true } })
  assert.match(some.text(), /Ready, but not as STEP or DXF/)
  assert.match(some.text(), /No STEP or DXF file\. The oval crosses the edge/)
  assert.ok(some.button('Show me'))
  await some.end()
  // someone with no account, on a slate they may copy
  const guest = await check(bracket, { props: { copyable: true } })
  assert.match(guest.text(), /With a free account you can make your own copy of this slate, change it, and download its files/)
  assert.ok(guest.button('Make a free account'))
  await guest.end()
})

test('Ready to make? says first that a chosen body takes the place of the flat outline, and one press gives the outline back', async () => {
  const plans = [], plate = (solidForm) => stored([note('Plate', 0, 0, 600, 240, { solidThickness: 20, solidForm }), note('bore', 40, 40, 40, 40, { text: '', shape: 'ellipse', vectorPath: 'ellipse', solidKind: 'cut' })], { mmPerUnit: 0.5 })
  const page = await check(plate('cylinder metal'), { props: { editable: true, canExport: true, onPlan: (plan) => plans.push(plan) } })
  assert.equal(page.at.querySelector('h2').textContent, 'Look at these first')
  assert.ok(!page.at.querySelector('h2 svg'), 'no check mark')
  assert.match(page.at.querySelector('.sb-solid-issues li').textContent, /This file does not keep the flat outline of “Plate” \(a cylinder, 120 mm × 120 mm × 10 mm\)\./)
  assert.match(page.text(), /The hole bore cuts nothing/)
  await page.press('Flat outline')
  assert.deepEqual(plans, [{ message: 'Flat outline', operations: [{ kind: 'update_nodes', target: { ids: ['Plate'] }, changes: { solid: { form: 'slab metal' } } }] }])
  await page.end()
  // The older word is a talk's: the file is the plate with its hole, as it always was.
  const old = await check(plate('drum metal'), { props: { editable: true } })
  assert.match(old.text(), /Ready\. One solid piece\..*300 × 120 × 10 mm in all/)
  await old.end()
})

test('on a phone a thickness is typed as people write it, in decimals and in inches, and the slider steps finely', async () => {
  const slate = stored([note('Plate', 0, 0, 600, 400, { solidThickness: 30 })], { mmPerUnit: 0.1 }), known = learn(null, await solidEngine().build({ slate })), plans = [], held = []
  const card = cardOf([slate.nodes[0].options], known), of = (space) => h(SolidCard, { card, space, editable: true, phone: true, onPlan: (plan) => plans.push(plan.operations[0].changes.solid), onHold: (...now) => held.push(now) })
  const page = mount(of({ mmPerUnit: 0.1, unit: 'mm' }))
  await page.draw()
  const box = page.at.querySelector('.sb-length input')
  assert.equal(box.getAttribute('inputmode'), 'decimal')
  await page.type('2.5', box); await page.type('1/8 in', box)
  assert.deepEqual(plans, [{ thickness: 25 }, { thickness: 31.75 }])
  const slider = page.at.querySelector('input[type=range]')
  await act(async () => { slider.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })) })
  assert.deepEqual(held.at(-1), [['Plate'], { thickness: 35 }], 'half a millimeter further')
  await page.press('Make automatic')
  assert.deepEqual(plans.at(-1), { thickness: null })
  await page.draw(of({ mmPerUnit: 0.1, unit: 'in' }))
  assert.equal(page.at.querySelector('.sb-length input').getAttribute('inputmode'), 'text', 'a keyboard with a slash and letters')
  await page.end()
})

test('the card of a cylinder: its height, its shape by name, and what files hold, said as it is', async () => {
  const { SHAPE_PACKS } = await import('../web/app/imports/api/common/shape-packs.mjs'), d = SHAPE_PACKS[0].shapes.find(({ name }) => name === 'Database').d, plans = []
  const slate = stored([note('Orders', 0, 0, 100, 130, { shape: d, vectorPath: d }), note('Web', 300, 0, 100, 60)]), known = learn(null, await solidEngine().build({ slate }))
  const of = (i, more = {}) => h(SolidCard, { card: cardOf([{ ...slate.nodes[i].options, ...more }], known), space: { mmPerUnit: null, unit: 'mm' }, editable: true, onPlan: (plan) => plans.push(plan) })
  const page = mount(of(0))
  await page.draw()
  assert.match(page.text(), /Height.*Files hold this shape\./)
  assert.doesNotMatch(page.text(), /Thickness|when you present/)
  const [shape] = page.at.querySelectorAll('select')
  assert.deepEqual([...shape.options].slice(0, 4).map(({ textContent }) => textContent), ['Automatic', 'Flat outline', 'Cylinder', 'Box'])
  await page.type('80', page.at.querySelector('.sb-length input'))
  assert.deepEqual(plans.at(-1), { message: 'Set the height', operations: [{ kind: 'update_nodes', target: { ids: ['Orders'] }, changes: { solid: { thickness: 80, form: 'cylinder' } } }] })
  const { thickness } = known.parts.get('Orders')
  await page.press(`Size and place100 × 100 × ${Math.round(thickness * 10) / 10} units`)
  assert.match(page.text(), /The cylinder is 100 units wide: the short side of its drawing\./)
  await page.press('Size and place')
  await page.draw(of(1))
  assert.match(page.text(), /Thickness/)
  assert.doesNotMatch(page.text(), /when you present|Files|files leave/, 'nothing is chosen, so nothing is excused')
  assert.deepEqual([...page.at.querySelectorAll('optgroup')].map(({ label }) => label), ['In 3D and in files', 'Only when presenting'])
  // What was just chosen and is not to be seen here is said in the ink of the card, right under the lists; a surface shows, and is only named for files.
  await page.draw(of(1, { solidForm: 'puff' }))
  assert.equal(page.at.querySelector('.sb-solid-form [role=status] [data-now]').textContent, 'Pillow shows when you present. In 3D and in files it stays flat.')
  await page.draw(of(1, { solidForm: 'glass' }))
  assert.equal(page.at.querySelector('.sb-solid-form [role=status]').textContent, 'Print and cutting files leave the surface out. GLB and USDZ keep it.')
  absent(page.at, '.sb-solid-form [data-now]')
  await page.draw(of(1))
  assert.match(page.text(), /Size and place100 × 60 units/)
  // With a real size it lies flat, and the card says why and what to choose.
  const sized = { ...slate, options: { ...slate.options, space3d: { v: 1, mmPerUnit: 0.5, unit: 'mm' } } }, flat = learn(null, await solidEngine().build({ slate: sized }))
  await page.draw(h(SolidCard, { card: cardOf([slate.nodes[0].options], flat), space: { mmPerUnit: 0.5, unit: 'mm' }, editable: true, onPlan: (plan) => plans.push(plan) }))
  assert.match(page.text(), /Drawn as a cylinder, but flat because the slate has a real size\. Choose Cylinder to stand it up\./)
  assert.match(page.text(), /Size and place50 × 65 mm/)
  await page.draw(h(SolidCard, { card: cardOf([slate.nodes[0].options], known), space: { mmPerUnit: null, unit: 'mm' }, editable: false }))
  assert.match(page.text(), /A cylinder, 100 units wide and [\d.]+ units high\./)
  await page.end()
})

test('the offer: Keep only where it is shown and by who may, and always a way back', async () => {
  const offer = { id: 'k', label: 'Codex suggests changes to 2 notes', sets: 'Also sets the real size: 0.1 mm per unit.', more: 2, shown: true, keep: 'ready', size: { x: 600, y: 400, z: 120 }, space: { mmPerUnit: 0.1, unit: 'mm' } }, said = []
  const of = (more, editable = true) => h(SolidOffer, { offer: { ...offer, ...more }, editable, onAnswer: (what) => said.push(what), onShow: (on) => said.push(on) })
  const page = mount(of()), names = () => [...page.at.querySelectorAll('button')].map((one) => one.textContent)
  await page.draw()
  assert.match(page.text(), /^Codex suggests changes to 2 notesShown as it would be if you keep it\. 60 × 40 × 12 mm in all\. Also sets the real size: 0\.1 mm per unit\. 2 more after this\./)
  assert.deepEqual(names(), ['As it is now', 'Discard', 'Keep'])
  await page.press('Keep'); await page.press('As it is now')
  await page.draw(of({ shown: false }))
  assert.deepEqual(names(), ['See it'])
  await page.press('See it')
  assert.deepEqual(said.splice(0), ['keep', false, true])
  // what takes a note away says so
  await page.draw(of({ yes: 'Remove note', says: 'Remove the note, as Codex suggests' }))
  assert.equal(page.at.querySelector('.sb-primary').textContent, 'Remove note')
  await page.press('Remove the note, as Codex suggests')
  assert.deepEqual(said.splice(0), ['keep'])
  // the agent changed it: nothing to keep until it is drawn, and never a button that stays dead
  await page.draw(of({ keep: 'drawing', size: null }))
  assert.deepEqual(names(), ['As it is now', 'Discard', 'Showing the change…'])
  assert.match(page.text(), /This change is being drawn\./)
  assert.doesNotMatch(page.text(), /Shown as it would be/)
  await page.press('Showing the change…')
  assert.deepEqual(said, [])
  assert.equal(page.at.querySelector('.sb-primary').getAttribute('aria-disabled'), 'true')
  await page.draw(of({ keep: 'unshown', size: null }))
  assert.match(page.text(), /This change can’t be shown in 3D right now\. You can still keep it, or look at it in 2D\./)
  assert.equal(page.at.querySelector('.sb-primary').hasAttribute('aria-disabled'), false)
  await page.press('Keep')
  assert.deepEqual(said.splice(0), ['keep'])
  await page.draw(of({}, false))
  assert.deepEqual(names(), ['As it is now'])
  await page.end()
})

test('"Look from" has the grid under the angles, on until someone here turns it off, and remembered in this browser', async () => {
  const { gridOn, keepGrid } = await import('../web/app/imports/ui/components/solid/gridKept.mjs'), { default: SolidViews } = await import('../web/app/imports/ui/components/solid/SolidViews.jsx')
  win.localStorage.clear()
  assert.equal(gridOn(), true)
  const asked = [], angles = []
  function Stage({ picture = false }) {
    const [grid, setGrid] = React.useState(gridOn)
    return h(SolidViews, { angle: 'corner', onAngle: (name) => angles.push(name), onApart() {}, grid, onGrid: picture ? null : (on) => { asked.push(on); keepGrid(on); setGrid(on) } })
  }
  const page = mount(h(Stage)), rows = () => [...page.at.querySelectorAll('[role=menu] button')], grid = () => page.at.querySelector('[role=menuitemcheckbox]')
  const key = (name) => act(async () => { win.document.activeElement.dispatchEvent(new win.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })) })
  await page.draw()
  await page.press('Look from: Corner')
  assert.deepEqual(rows().map((one) => one.textContent), ['Corner', 'Top', 'Front', 'Side', 'Grid'])
  assert.deepEqual([grid().getAttribute('aria-checked'), Boolean(grid().querySelector('svg'))], ['true', true])
  // The arrow keys go to it, from the angle that is chosen.
  assert.equal(win.document.activeElement.textContent, 'Corner')
  await key('ArrowUp')
  same(win.document.activeElement, grid())
  // The menu stays: what it does is seen behind it, and the angle is as it was.
  await page.press('Grid')
  assert.deepEqual([grid().getAttribute('aria-checked'), Boolean(grid().querySelector('svg')), asked, angles, gridOn()], ['false', false, [false], [], false])
  await page.end()
  const again = mount(h(Stage))
  await again.draw(); await again.press('Look from: Corner')
  assert.equal(again.at.querySelector('[role=menuitemcheckbox]').getAttribute('aria-checked'), 'false', 'the next stay has it as it was left')
  await again.press('Grid')
  assert.equal(gridOn(), true)
  await again.end()
  // A picture has none, so there is nothing to turn on.
  const picture = mount(h(Stage, { picture: true }))
  await picture.draw(); await picture.press('Look from: Corner')
  absent(picture.at, '[role=menuitemcheckbox]')
  await picture.end()
  // A browser that keeps nothing still shows it.
  const get = win.Storage.prototype.getItem, set = win.Storage.prototype.setItem
  win.Storage.prototype.getItem = win.Storage.prototype.setItem = () => { throw new Error('blocked') }
  try { keepGrid(false); assert.equal(gridOn(), true) } finally { win.Storage.prototype.getItem = get; win.Storage.prototype.setItem = set }
})

test('on a phone the canvas\'s own pills step aside for a note\'s card and for a suggestion', () => {
  const css = readFileSync(new URL('../web/app/imports/ui/components/solid/solid.css', import.meta.url), 'utf8')
  // A browser drops one :has() inside another, and says nothing: the pills lay over the suggestion.
  for (const rule of css.replace(/\/\*[\s\S]*?\*\//g, '').split('}')) for (const part of rule.split(':has(').slice(1)) {
    let depth = 1, i = 0
    for (; i < part.length && depth; i++) depth += part[i] === '(' ? 1 : part[i] === ')' ? -1 : 0
    assert.equal(depth, 0, `:has() inside :has() in "${rule.trim().slice(0, 120)}"`)
  }
  const aside = css.split('}').map((rule) => rule.split('{')).find(([, body]) => body?.trim() === 'visibility: hidden;' )
  assert.ok(aside, 'the rule is there')
  for (const pill of ['.sb-undo-redo', '[data-corner-presence]', '[data-made-with-chip]']) assert.ok(aside[0].includes(pill), pill)
  const { document } = win, page = document.documentElement
  for (const [inside, hidden] of [['<div class="sb-solid-stage" data-phone><div class="sb-solid-offer"></div></div>', true], ['<div class="sb-solid-stage" data-phone data-card></div>', true], ['<div class="sb-solid-stage" data-phone></div>', false], ['<div class="sb-solid-stage"><div class="sb-solid-offer"></div></div>', false]]) {
    const at = document.body.appendChild(document.createElement('div'))
    at.innerHTML = `${inside}<div class="sb-undo-redo"></div>`
    const [, list] = /html:has\(([^)]*)\) :is/.exec(aside[0])
    assert.equal(Boolean(page.querySelector(list)), hidden, inside)
    at.remove()
  }
})
