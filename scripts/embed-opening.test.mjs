// An embedded slate while it opens: the mark and its line until the first note can be seen, never an empty frame (a large
// slate showed nothing for 1.5 s after "Opening your slate…", seen on 2.82.0, 2026-12-27), and never over a drawn note.
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const { JSDOM } = await import(pathToFileURL(createRequire(new URL('../web/app/package.json', import.meta.url)).resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><div id="root"></div>', { pretendToBeVisual: true })
globalThis.window = dom.window
globalThis.document = dom.window.document
globalThis.MutationObserver = dom.window.MutationObserver
globalThis.HTMLElement = dom.window.HTMLElement // (the styles' library looks for it as it loads)
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { default: EmbedOpening } = await import('../web/app/imports/ui/components/EmbedOpening.jsx')

async function opening(t, first = {}) {
  const host = document.body.appendChild(document.createElement('div')), element = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host), canvas = { current: element }
  const render = (props) => act(async () => { root.render(React.createElement(EmbedOpening, { canvas, drawn: false, ...props })) })
  t.after(async () => { await act(async () => root.unmount()); host.remove(); element.remove() })
  await render(first)
  const change = (what) => act(async () => { what(element); await new Promise((done) => setTimeout(done, 5)) })
  const note = () => change(() => { const g = document.createElement('g'); g.setAttribute('data-node-id', 'n1'); element.appendChild(document.createElement('svg')).appendChild(g) })
  return { render, change, note, says: () => host.textContent }
}

test('the line stays until the first note is drawn, not until the last', async (t) => {
  const { change, note, says } = await opening(t)
  assert.equal(says(), 'Opening your slate…')
  await change((element) => element.appendChild(document.createElement('svg')))
  assert.equal(says(), 'Opening your slate…', 'an empty drawing is still an empty frame')
  await note()
  assert.equal(says(), '')
})

test('the line goes with the first note, while the rest is still being drawn and React gets no turn of its own', async (t) => {
  const { says } = await opening(t)
  const element = document.body.lastElementChild
  globalThis.IS_REACT_ACT_ENVIRONMENT = false
  t.after(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true })
  const g = document.createElement('g')
  g.setAttribute('data-node-id', 'n1')
  element.appendChild(document.createElement('svg')).appendChild(g)
  // (only what is due before the browser's next task, as between two slices of the drawing)
  for (let i = 0; i < 20; i += 1) await null
  assert.equal(says(), '')
})

test('a slate with boards: until they are shown', async (t) => {
  const { render, change, note, says } = await opening(t)
  await change((element) => { element.style.visibility = 'hidden' })
  await note()
  await render({ drawn: true })
  assert.equal(says(), 'Opening your slate…', 'drawn, and still out of sight')
  await change((element) => { element.style.visibility = '' })
  assert.equal(says(), '')
})

test('an empty slate says it no longer once it is open', async (t) => {
  const { render, says } = await opening(t)
  await render({ drawn: true })
  assert.equal(says(), '')
})

test('one that does not open says so, and one that comes late takes the words away', async (t) => {
  const { render, note, says } = await opening(t, { stalled: 'This slate is private.' })
  assert.match(says(), /This slate is private\.Try again$/)
  await render({ stalled: true })
  assert.match(says(), /Try again$/)
  await note()
  assert.equal(says(), '')
})

test('the canvas draws it in an embed of a slate, and in nothing else', () => {
  const page = readFileSync(new URL('../web/app/imports/ui/pages/Canvas.jsx', import.meta.url), 'utf8')
  assert.match(page, /\{asEmbed && !overlayKind && <EmbedOpening key=\{`opening-\$\{id\}`\} canvas=\{canvasRef\} drawn=\{boardDrawn && !boardSettling\} stalled=\{openStalled\} \/>\}/)
})

test('an address without a slate and a slate that is not theirs end in the same words, before a new one could begin', () => {
  const page = readFileSync(new URL('../web/app/imports/ui/pages/Canvas.jsx', import.meta.url), 'utf8')
  const none = page.indexOf('if (asEmbed && getSlate?.exists === false) { await leaveWithoutAccess(); return }')
  assert.ok(none > 0 && none < page.indexOf('if (getSlate?.exists === false) {'), 'an embed never starts a slate')
  assert.match(page, /if \(gate\?\.gate\) \{[\s\S]{0,140}\}\n        await leaveWithoutAccess\(\)/)
})
