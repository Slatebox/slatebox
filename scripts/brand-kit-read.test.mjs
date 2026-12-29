// Team settings > Branding for whoever may only look: the kit as it is, with nothing on the page to upload, press or pick,
// nothing said of a logo where the kit they are given has none, and no field shown before it is known who they are. Who
// manages the kit has every field, as before. The real page in jsdom; what the server refuses: scripts/team-look-read.test.mjs.
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import { none } from './dom-assert.mjs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'

const { JSDOM, VirtualConsole } = await import(pathToFileURL(createRequire(new URL('../web/app/package.json', import.meta.url)).resolve('jsdom')).href)
const { window: win } = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/team/settings?section=branding', pretendToBeVisual: true, virtualConsole: new VirtualConsole() })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'Event', 'MouseEvent', 'MutationObserver']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
win.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
globalThis.matchMedia = win.matchMedia
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const at = { orgId: 'A' }
const LOOK = [
  { _id: 'brick', type: 'color', value: { name: 'Brick', value: '#aa3322', role: 'primary' }, ...at },
  { _id: 'sand', type: 'color', value: { name: 'Sand', value: '#ffe9b0', role: null }, ...at },
  { _id: 'style', type: 'preset', intentionId: 'default', ...at, value: {
    background: { activeType: 'color', colorValue: '#fdf6e3' }, categoryFont: 'Lora', categoryFontSize: 24, categoryStyles: [{ backgroundColor: '#aa3322', foregroundColor: '#ffffff' }],
    noteFont: 'Caveat', noteFontSize: 18, noteStyles: [{ backgroundColor: '#ffe9b0', foregroundColor: '#111111' }], presentationMenuBgColorKey: '#aa3322', presentationControlsColorKey: '#ffe9b0',
  } },
]
const logo = (logoType) => ({ _id: logoType, type: 'logo', value: { logoType, name: 'crest.png', url: `https://files.example/${logoType}.png` }, ...at })
const world = { kit: [], calls: [] }
globalThis.__paySheetTest = {
  settings: { public: { baseUrl: 'http://localhost' } },
  collections: { organizationSettings: () => world.kit },
  userId: () => 'ana', user: () => ({ _id: 'ana', orgId: 'A' }),
  subscribe: () => ({ ready: () => true, stop() {} }), watch: () => () => {},
  async call(...asked) { world.calls.push(asked); return null },
}
const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { MemoryRouter } = await import('app:react-router')
const ui = (path) => import(`../web/app/imports/ui/${path}`)
const { default: InitSubscriptions } = await ui('InitSubscriptions.jsx')
const { default: BrandKitEditor } = await ui('components/brand/BrandKitEditor.jsx')
const { default: AuthManager } = await import('../web/app/imports/api/common/AuthManager.js')
test.after(() => win.close())

const settle = () => act(async () => { await new Promise((done) => { setTimeout(done, 30) }) })
async function open(t, kit, manages) {
  world.kit = kit; world.calls = []
  AuthManager.userHasClaim = async () => manages
  const at_ = win.document.body.appendChild(win.document.createElement('div')), root = createRoot(at_)
  t.after(async () => { await act(async () => root.unmount()); at_.remove() })
  await act(async () => root.render(React.createElement(MemoryRouter, null, React.createElement(InitSubscriptions, null, React.createElement(BrandKitEditor)))))
  await settle()
  return at_
}
// what a person could press, pick or type in; the picture of a presentation's own bar is a picture
const CONTROLS = 'input, select, textarea, button, [role=button], [role=combobox], [data-logo-drop], [tabindex="0"], [aria-disabled]'
const controls = (page) => [...page.querySelectorAll(CONTROLS)].filter((one) => !one.closest('[data-brand-preview-presentation]')).map((one) => one.outerHTML.slice(0, 90))
const has = (page, ...words) => { for (const one of words) assert.ok(page.textContent.includes(one), `${one}: ${page.textContent}`) }

test('a member sees the whole kit and nothing to upload, press or pick', async (t) => {
  const page = await open(t, [...LOOK, logo('squareLogo'), logo('primaryLogo')], false)
  assert.deepEqual(controls(page), [])
  has(page, 'Only team admins can change the brand kit', 'Brick', '#aa3322', 'Primary', 'Sand', '#ffe9b0', 'Square logo', 'Wide logo', 'Lora, 24px', 'Caveat, 18px', 'White on Brick', 'Black on Sand')
  for (const kind of ['squareLogo', 'primaryLogo']) assert.ok(page.querySelector(`img[src="https://files.example/${kind}.png"]`), kind)
  assert.doesNotMatch(page.textContent, /drop a|choose|20 MB|give them roles|pull|before it saves|undo|no role|not set|of its own yet/i, 'no advice on what only an admin does')
  assert.deepEqual(world.calls.filter(([name]) => name.startsWith('organizationSettings.')), [])
})

test('one logo is shown on its own; without any, no logo is spoken of and no empty card is left', async (t) => {
  const one = await open(t, [...LOOK, logo('primaryLogo')], false)
  has(one, 'Wide logo')
  assert.doesNotMatch(one.textContent, /square logo\b(?! one)/i)
  const bare = await open(t, LOOK, false) // also what a student or a co-teacher of a class is given
  has(bare, 'Brick', 'Lora, 24px')
  assert.doesNotMatch(bare.textContent, /logo/i)
  none(bare.querySelector('#brand-logos'))
  none(bare.querySelector('[data-brand-preview-presentation] img'), 'no other mark stands where a logo may be')
  assert.deepEqual(controls(bare), [])
})

test('a kit with nothing in it says what the team has in its place', async (t) => {
  const page = await open(t, [], false)
  has(page, 'Your team has no colors of its own yet.', 'new slates start with Slatebox\'s', 'these are Slatebox\'s')
  assert.deepEqual(controls(page), [])
})

test('until it is known who may change it, no field shows; an admin then has all of them', async (t) => {
  let answer
  const page = await open(t, LOOK, new Promise((done) => { answer = done }))
  assert.deepEqual(controls(page), [])
  assert.doesNotMatch(page.textContent, /Only team admins/)
  await act(async () => answer(true))
  await settle()
  assert.equal(page.querySelectorAll('input[type=file]').length, 2)
  for (const one of ['[data-logo-drop=squareLogo]', '[data-brand-add-color]', '[data-brand-use-colors]', '[data-brand-reset]', '[data-brand-undo]', '[data-ai-notes-toggle]', '#brand-where']) assert.ok(page.querySelector(one), one)
  assert.doesNotMatch(page.textContent, /Only team admins/)
})
