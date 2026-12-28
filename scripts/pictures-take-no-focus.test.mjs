// A picture of a slate is a picture: the Tab key goes past it. The pictures on the start page's cards, the library's and My
// slates' are drawn by the canvas's own renderer, whose notes, boards and links each take the keyboard, so a person on the
// keyboard went through some 240 notes nobody named to them (2026-12-28). The app's own components under jsdom, on a
// stand-in renderer that draws such parts. Run: node --import ./scripts/one-engine.mjs --test scripts/pictures-take-no-focus.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'

const STUBS = {
  renderer: `export const componentSlate = () => ({ nodes: [] })
    export const drawStill = async (host) => { globalThis.__draw(host); return { destroy() {} } }
    export const drawSlateBoards = async () => []`,
  engine: 'export const Slatebox = { slate: function ({ container }) { return { init: async () => ({ controller: { scaleToFitAndCenter(done) { done?.() } }, loadJSON: async () => globalThis.__draw(document.getElementById(container)), destroy() {} }) } } }',
  library: `const content = { kind: 'slate', slate: { nodes: [] } }
    export default { get: async () => ({ version: { content } }), list: async (input) => ({ items: input.kind === 'infographic' ? [] : [1, 2, 3].map((n) => ({ id: (input.category ?? input.kind) + n, slug: (input.category ?? input.kind) + n, title: 'One ' + n, kind: input.kind, category: input.category, indexed: true })) }) }`,
  courses: 'export default { catalog: async () => ({ courses: [] }) }',
  team: 'export default async () => null',
  theme: 'export default () => {}',
  // (its own test: still-picture.test.mjs)
  quiet: 'export const stillPicture = () => () => {}',
  cull: 'export const cullView = () => {}',
}
const NAMED = [[/\/workshop\/boardRender$|^\.\/boardRender$/, 'renderer'], [/^slateboxjs$/, 'engine'], [/\/api\/client\/library$/, 'library'], [/\/api\/client\/courses$/, 'courses'],
  [/\/teamSlateStyle$/, 'team'], [/\/useCanvasTheme$/, 'theme'], [/\/stillPicture\.mjs$/, 'quiet'], [/\/viewCull\.mjs$/, 'cull']]
registerHooks({
  load: (url, context, next) => (url.startsWith('pictures-stub:') ? { format: 'module', source: STUBS[url.slice(14)], shortCircuit: true } : next(url, context)),
  resolve(specifier, context, next) {
    const stub = /\/imports\/ui\/components\/(?:make|library|SnapSlate)/.test(context.parentURL ?? '') && NAMED.find(([name]) => name.test(specifier))
    return stub ? { url: 'pictures-stub:' + stub[1], shortCircuit: true } : next(specifier, context)
  },
})
const { JSDOM } = await import(pathToFileURL(createRequire(new URL('../web/app/package.json', import.meta.url)).resolve('jsdom')).href)
const win = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/new', pretendToBeVisual: true }).window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent', 'localStorage', 'sessionStorage']) Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia
const settings = { public: { design: { on: true }, infographics: { on: true } } }
globalThis.__paySheetTest = { settings, userId: () => null, user: () => null, subscribe: () => ({ ready: () => true }), watch: () => () => {}, call: async () => null }
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const React = (await import('app:react')).default, { act } = React, h = React.createElement
const { createRoot } = await import('app:react-dom/client')
const { MemoryRouter } = await import('app:react-router')
globalThis.Meteor = { ...(globalThis.Meteor ?? {}), settings }

const ui = '../web/app/imports/ui/components/'
const { default: Ready } = await import(ui + 'make/Ready.jsx')
const { default: LibraryCard } = await import(ui + 'library/gallery/LibraryCard.jsx')
const { default: LibraryPreview } = await import(ui + 'library/LibraryPreview.jsx')
const { default: SnapSlate } = await import(ui + 'SnapSlate.jsx')

/** What the canvas's renderer puts on a slate: notes that take the keyboard, a board's button, a note's link. */
globalThis.__draw = (host) => host.insertAdjacentHTML('beforeend', '<svg data-drawn=""><g tabindex="0"></g><g tabindex="0" role="button"></g><a href="https://example.com/"><text>x</text></a></svg>')
/** Everything the Tab key stops at (the browser's rule: inert, and what is in it, is passed by). */
const stops = (root) => [...root.querySelectorAll('a[href], button:not([disabled]), input, textarea, [tabindex]')].filter((el) => el.tabIndex >= 0 && !el.closest('[inert]'))
async function draw(element, pictures) {
  const host = document.body.appendChild(document.createElement('div')), root = createRoot(host)
  await act(async () => { root.render(h(MemoryRouter, { initialEntries: ['/new'] }, h(React.Suspense, { fallback: null }, element))) })
  for (let i = 0; i < 100 && host.querySelectorAll('[data-drawn]').length < pictures; i += 1) await act(async () => { await new Promise((r) => setTimeout(r, 30)) })
  assert.equal(host.querySelectorAll('[data-drawn]').length, pictures, 'the pictures are drawn')
  return { host, done: async () => { await act(async () => root.unmount()); host.remove() } }
}
const item = { id: 'a', slug: 'a', title: 'Launch', summary: 'x', kind: 'slate', category: 'plan', counts: {}, provenance: {}, preview: {} }

test('the start page: the Tab key stops at a card\'s name and its button, never in its picture', async () => {
  const { host, done } = await draw(h(Ready, { part: 'presentations' }), 3)
  const at = stops(host)
  assert.equal(at.length, 1 + 2 * 3, `${at.length} stops for 3 cards and the link to all of them`)
  assert.ok(at.every((el) => el.matches('[data-ready-all], [data-ready-open], [data-ready-act]')))
  await done()
})

test('all the boards: one stop for each group, at a board, and none in its picture', async () => {
  const { host, done } = await draw(h(Ready, { part: 'boards', text: '', on: [], onPick() {} }), 6)
  const at = stops(host), groups = host.querySelectorAll('[data-board-group]').length
  assert.ok(groups > 3 && at.length === 1 + groups, `${at.length} stops for ${groups} groups and the link to the library`)
  assert.ok(at.every((el) => el.matches('[data-ready-all], [data-board]')))
  await done()
})

test('the library: one stop a card', async () => {
  const { host, done } = await draw(h('div', null, [1, 2, 3].map((n) => h(LibraryCard, { key: n, item: { ...item, id: 'c' + n, slug: 'c' + n } }))), 3)
  assert.deepEqual(stops(host).map((el) => el.getAttribute('href')), ['/library/c1', '/library/c2', '/library/c3'])
  // (and the picture still has its name)
  assert.ok(host.querySelector('[role="img"][aria-label]:not([inert] *)'))
  await done()
})

test('My library, the review queue and the publish window, and a card of My slates: no stop in the picture', async () => {
  for (const element of [h(LibraryPreview, { itemId: 'p', title: 'Launch' }), h(SnapSlate, { slate: { shareId: 's1', options: { id: 'i', name: 'Launch', containerStyle: { backgroundColor: '#fff' } }, nodes: [] } })]) {
    const { host, done } = await draw(element, 1)
    assert.equal(stops(host).length, 0)
    await done()
  }
})
