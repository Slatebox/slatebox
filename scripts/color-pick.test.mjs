// A color shows on what it changes while it is picked, and is written once, as the picker closes (api/client/livePick.mjs,
// ui/common/ColorInput.jsx). The same on the real canvas: color-pick.spec.mjs.
// Run: node --test scripts/color-pick.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const { window: win } = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'Event', 'KeyboardEvent']) Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
globalThis.IS_REACT_ACT_ENVIRONMENT = true
// frames are drawn when the test says so
let frames = []
win.requestAnimationFrame = (draw) => frames.push(draw)
win.cancelAnimationFrame = (id) => { frames[id - 1] = null }
const frame = () => { const due = frames; frames = []; due.forEach((draw) => draw?.()) }
let hidden = 'visible'
Object.defineProperty(win.document, 'visibilityState', { get: () => hidden })

const { livePick } = await import('../web/app/imports/api/client/livePick.mjs')
const { listenForLeave, sayLeaving } = await import('../web/app/imports/api/common/leave-save.mjs')
const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { default: ColorInput } = await import('../web/app/imports/ui/common/ColorInput.jsx')

/** What a pick did, in order. */
function followed() {
  const did = []
  return { did, begin: () => { did.push('begin'); return { show: (value) => did.push(`show ${value}`), back: () => did.push('back'), keep: (value) => did.push(`keep ${value}`) } } }
}

test('many moves are drawn once a frame, and the last one is kept once', () => {
  const { did, begin } = followed(), pick = livePick({ win })
  for (const value of ['#110000', '#220000', '#330000']) pick.move(value, '#ff0000', begin)
  assert.deepEqual(did, ['begin'])
  frame()
  assert.deepEqual(did, ['begin', 'show #330000'])
  pick.move('#440000', '#ff0000', begin)
  pick.end()
  frame()
  assert.deepEqual(did, ['begin', 'show #330000', 'keep #440000'], 'the last move is kept, though it was never drawn')
  pick.end()
  assert.equal(did.length, 3)
})

test('back on the color it began with, however it is written: drawn as it was, and nothing is kept', () => {
  const { did, begin } = followed(), pick = livePick({ win })
  pick.move('#FF0000', '#ff0000', begin)
  assert.deepEqual(did, [], 'no pick at all')
  pick.move('#00ff00', '#ff0000', begin); frame()
  pick.move('#ff0000', '#ff0000', begin); frame()
  pick.end()
  assert.deepEqual(did, ['begin', 'show #00ff00', 'back', 'back'])
})

test('Escape puts the old color back, and the picker closing after it keeps nothing', () => {
  const { did, begin } = followed()
  let told = 0
  const pick = livePick({ win, onCancel: () => { told += 1 } })
  pick.move('#00ff00', '#ff0000', begin); frame()
  win.document.body.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  pick.end()
  assert.deepEqual([did, told, pick.active()], [['begin', 'show #00ff00', 'back'], 1, false])
  win.document.body.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  assert.equal(did.length, 3, 'an Escape with no pick open is not ours')
})

test('a page that closes or is hidden in the middle of a pick keeps what was chosen, before the page sends its last save', () => {
  for (const [target, type] of [[win, 'pagehide'], [win.document, 'visibilitychange']]) {
    const { did, begin } = followed(), pick = livePick({ win })
    const save = () => did.push('last save')
    target.addEventListener(type, save) // (there before the pick, as the page's own is)
    pick.move('#00ff00', '#ff0000', begin)
    if (type === 'visibilitychange') { win.document.dispatchEvent(new win.Event(type, { bubbles: true })); did.pop(); hidden = 'hidden' }
    target.dispatchEvent(new win.Event(type, { bubbles: type !== 'pagehide' }))
    assert.deepEqual(did, ['begin', 'keep #00ff00', 'last save'], type)
    target.removeEventListener(type, save)
    hidden = 'visible'
  }
})

test('a page that goes calls its listeners in the order they came: the pick ends first, and its color is drawn before the one last save', async () => {
  // (a browser's window: a pagehide listener that asks to be first is not, and between two of them only what waits as a promise runs)
  const heard = [], did = [], rows = () => heard.filter(({ type }) => type === 'pagehide')
  const page = { document: { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} }, requestAnimationFrame: () => 1, cancelAnimationFrame() {},
    addEventListener: (type, run) => heard.push({ type, run }), removeEventListener: (type, run) => heard.splice(heard.findIndex((one) => one.type === type && one.run === run), 1),
    dispatchEvent: (event) => heard.filter(({ type }) => type === event.type).forEach(({ run }) => run(event)) }
  let shown = '#ff0000'
  sayLeaving(page)
  listenForLeave(page, () => did.push(`last save ${shown}`))
  livePick({ win: page }).move('#00ff00', '#ff0000', () => ({ show() {}, back() {}, keep: async (value) => { did.push('kept'); await null; await null; shown = value } }))
  for (const { run } of rows()) { run({ type: 'pagehide' }); for (let i = 0; i < 20; i += 1) await null }
  assert.deepEqual(did, ['kept', 'last save #00ff00'])
  assert.deepEqual(heard.map(({ type }) => type), ['pagehide', 'pagehide'], 'the pick listens no more')
  assert.match(readFileSync(new URL('../web/app/imports/api/client/leaveSave.js', import.meta.url), 'utf8'), /sayLeaving\(window\)\n\s*listenForLeave\(window,/)
})

test('a color that cannot be drawn does not stop the pick', () => {
  const said = console.warn, kept = []
  console.warn = () => {}
  try {
    const pick = livePick({ win })
    pick.move('#00ff00', '#ff0000', () => ({ show() { throw new Error('no') }, back() {}, keep: (value) => kept.push(value) }))
    frame(); pick.end()
  } finally { console.warn = said }
  assert.deepEqual(kept, ['#00ff00'])
})

test('a color tried on a page and on a drawing is drawn, and goes back: nothing is sent, and the words on the page stay readable meanwhile', async () => {
  const { notesNow, tryOn } = await import('../web/app/imports/api/client/tryOn.mjs')
  const { act: does } = await import('../web/app/imports/api/common/design/act.mjs')
  const { readPages } = await import('../web/app/imports/api/common/design/pages.mjs')
  const { pageAndNotes } = await import('./fixtures/color-pick/notes.mjs')
  const nodes = pageAndNotes(), one = (id) => nodes.find(({ options }) => options.id === id), before = JSON.stringify(nodes), drawn = []
  const take = (type, put) => [type, ({ data: { id, ...data } }) => { drawn.push(type); put(one(id).options, data) }]
  const engine = { nodes: { one }, getAllNodes: () => nodes, invoker: Object.fromEntries([
    take('onNodeColorChanged', (o, { color, opacity }) => { o.backgroundColor = color; if (opacity !== undefined) o.opacity = opacity }),
    take('onNodeTextChanged', (o, data) => Object.assign(o, data)),
    take('onNodeArtworkChanged', (o, data) => Object.assign(o, data)),
  ]) }
  const sent = []
  const slate = { v2: engine, collab: { send: (packages) => sent.push(packages), invoke: (packages) => sent.push(packages) } }
  for (const [what, id, seen] of [['background', 'inv', (o) => o.backgroundColor], ['recolorDrawing', 'inv-bird', (o) => o.artwork.tokens.main]]) {
    const held = notesNow(slate), pages = readPages(held), look = tryOn(slate)
    for (const color of ['#10202b', '#000000', '#2a7fba']) {
      look.plan(does(what, { color, said: color }, { slate: { nodes: held }, target: { page: 'inv', ids: [id] }, pages }).ops, held)
      assert.equal(seen(one(id).options).toLowerCase(), color, `${what} ${color}`)
    }
    if (id === 'inv-bird') assert.notEqual(one(id).options.artwork.tokens['main-dark'], '#000000', 'its shades are not lost on the way through black')
    look.back()
    assert.equal(JSON.stringify(nodes), before, `${what}: as it was`)
  }
  assert.ok(drawn.length)
  assert.deepEqual(sent, [])
})

async function mounted(props) {
  const host = document.body.appendChild(document.createElement('div')), root = createRoot(host)
  const draw = (next) => act(async () => root.render(React.createElement(ColorInput, next)))
  await draw(props)
  const el = host.querySelector('input')
  const send = (type, value) => { if (value) el.value = value; el.dispatchEvent(new win.Event(type, { bubbles: type !== 'blur' })) }
  return { el, draw, send, close: () => act(async () => root.unmount()) }
}

test('the color input: moves show, the picker closing keeps; a new value from outside waits until then', async () => {
  const { did, begin } = followed(), on = await mounted({ value: '#ff0000', begin, 'aria-label': 'Any' })
  assert.deepEqual([on.el.type, on.el.value, on.el.getAttribute('aria-label')], ['color', '#ff0000', 'Any'])
  on.send('input', '#00ff00'); frame()
  await on.draw({ value: '#00ff00', begin }) // the bar is drawn again with the color that is only shown
  on.send('input', '#0000ff'); frame()
  on.send('change')
  assert.deepEqual(did.splice(0), ['begin', 'show #00ff00', 'show #0000ff', 'keep #0000ff'])
  on.send('blur')
  assert.deepEqual(did, [], 'the blur after it is no second write')
  await on.draw({ value: '#123456', begin })
  assert.equal(on.el.value, '#123456')
  on.send('change', '#654321')
  assert.deepEqual(did.splice(0), ['begin', 'keep #654321'], 'a browser that says only the last one')
  await on.close()
})

test('the color input: Escape gives it its old color too; closed with its bar, it keeps what was chosen', async () => {
  const { did, begin } = followed(), on = await mounted({ value: '#ff0000', begin })
  on.send('input', '#00ff00'); frame()
  on.el.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  assert.deepEqual([did.splice(0), on.el.value], [['begin', 'show #00ff00', 'back'], '#ff0000'])
  on.send('change')
  assert.deepEqual(did, [])
  on.send('input', '#0000ff')
  await on.close()
  assert.deepEqual(did, ['begin', 'keep #0000ff'])
})

test('every color input of the app is this one', () => {
  const found = []
  for (const root of ['web/app/imports', 'web/app/client', 'enterprise']) {
    for (const file of readdirSync(new URL(`../${root}/`, import.meta.url), { recursive: true })) {
      if (!/\.(jsx?|mjs|tsx?)$/.test(file) || /node_modules|\.vendor\./.test(file)) continue
      if (/<[^>]*\btype=(["'{]+)color\b/.test(readFileSync(new URL(`../${root}/${file}`, import.meta.url), 'utf8'))) found.push(`${root}/${file}`)
    }
  }
  assert.deepEqual(found, ['web/app/imports/ui/common/ColorInput.jsx'])
})
