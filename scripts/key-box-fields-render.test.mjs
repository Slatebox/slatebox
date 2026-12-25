// Models in the profile and the team settings, the box "Connect a model", and the administrator's box for a key: no browser and no password manager may fill
// a saved sign-in into any of its text fields. The app's own dialog under jsdom, looked at field by field.
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { createRequire, registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'
import { PASSWORD_MANAGER_IGNORE } from '../web/app/imports/ui/common/secretInput.mjs'

const appParent = new URL('../web/app/package.json', import.meta.url).href
registerHooks({
  resolve: (specifier, context, next) => (specifier.startsWith('/imports/') ? next(new URL(`../web/app${specifier}`, import.meta.url).href, { ...context, parentURL: appParent }) : next(specifier, context)),
})
const { JSDOM } = await import(pathToFileURL(createRequire(appParent).resolve('jsdom')).href)
const { window: win } = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/profile', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'Event', 'MouseEvent']) Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
win.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.__paySheetTest = { settings: { public: {} }, user: () => ({ _id: 'ana' }), userId: () => 'ana', subscribe: () => ({ ready: () => true, stop() {} }), watch: () => () => {}, call: async () => null }
const React = (await import('app:react')).default, { act } = await import('app:react'), { createRoot } = await import('app:react-dom/client')
const { Level } = await import('../web/app/imports/ui/components/profile/AISettings.jsx')
test.after(() => win.close())

function leftAlone(fields) {
  for (const [name, input] of fields) {
    assert.equal(input.getAttribute('autocomplete'), input.type === 'password' ? 'new-password' : 'off', name)
    assert.match(input.name, /^sbx-/, `${name} has a name of ours`)
    assert.doesNotMatch(input.name, /pass|pwd|mail|user|login/i, name)
    for (const [mark, value] of Object.entries(PASSWORD_MANAGER_IGNORE)) assert.equal(input.getAttribute(mark), value, `${name}: ${mark}`)
  }
  assert.equal(new Set(fields.map(([, input]) => input.name)).size, fields.length, 'each its own')
}
const inputsOf = (dialog) => new Map([...dialog.querySelectorAll('label')].map((label) => [label.textContent, win.document.getElementById(label.htmlFor)]).filter(([, input]) => input?.tagName === 'INPUT'))

for (const [level, hosted] of [['me', true], ['team', true], ['me', false]]) {
  test(`Connect a model (${level}, ${hosted ? 'Cloud' : 'self-hosted'}): every text field tells browsers and password managers to leave it alone`, async (t) => {
    const root = createRoot(win.document.body.appendChild(win.document.createElement('div')))
    t.after(async () => { await act(async () => root.unmount()) })
    const settings = { hosted, features: [], surfaces: [] }
    await act(async () => root.render(React.createElement(Level, { settings, level, holder: { connections: [], use: {} }, editable: true, onChange() {} })))
    await act(async () => win.document.querySelector('[data-ai-connect]').click())
    const dialog = win.document.querySelector('[role=dialog]')
    const fields = inputsOf(dialog)
    const names = ['Name', 'Address', 'Model', 'Key (if your endpoint needs one)']
    assert.deepEqual(names.filter((name) => !fields.has(name)), [])
    leftAlone(names.map((name) => [name, fields.get(name)]))
  })
}

test("the administrator's box for a key: the key and what is asked for beside it", async (t) => {
  const { default: Providers } = await import('../web/app/imports/ui/pages/admin/ai/Providers.jsx')
  const search = { id: 'google-cse', label: 'Google picture search', aux: true, status: 'active', modelLabel: 'Search engine ID (cx)' }
  const answers = { 'ai.control.get': { providers: [search], models: [], presets: [], health: [] }, 'ai.keys.list': { keys: [], keysAvailable: true }, 'ai.bindings.list': { surfaces: [] } }
  globalThis.__paySheetTest.call = async (name) => answers[name] ?? null
  const root = createRoot(win.document.body.appendChild(win.document.createElement('div')))
  t.after(async () => { await act(async () => root.unmount()) })
  await act(async () => root.render(React.createElement(Providers)))
  await act(async () => [...win.document.querySelectorAll('[data-testid=provider-google-cse] button')].find((button) => button.textContent === 'Add a key').click())
  const fields = inputsOf(win.document.querySelector('[role=dialog]'))
  assert.deepEqual([...fields.keys()], ['Key', 'Search engine ID (cx)'])
  leftAlone([...fields])
})

test('the administrator adds a provider of their own: every field beside its key', async (t) => {
  const { default: Providers } = await import('../web/app/imports/ui/pages/admin/ai/Providers.jsx')
  const answers = { 'ai.control.get': { providers: [], models: [], presets: [{ id: 'custom', label: 'Another provider', baseUrlLocked: false, models: [] }], health: [] }, 'ai.keys.list': { keys: [], keysAvailable: true }, 'ai.bindings.list': { surfaces: [] } }
  globalThis.__paySheetTest.call = async (name) => answers[name] ?? null
  const root = createRoot(win.document.body.appendChild(win.document.createElement('div')))
  t.after(async () => { await act(async () => root.unmount()) })
  await act(async () => root.render(React.createElement(Providers)))
  await act(async () => [...win.document.querySelectorAll('button')].find((button) => /^Add (a )?provider/.test(button.textContent)).click())
  const dialog = win.document.querySelector('[role=dialog]')
  const fields = new Map([...dialog.querySelectorAll('label')].map((label) => [label.textContent, win.document.getElementById(label.htmlFor)]).filter(([, input]) => /^(INPUT|TEXTAREA)$/.test(input?.tagName) && input.type !== 'checkbox'))
  assert.deepEqual([...fields.keys()], ['Name shown', 'Id', 'Address', 'Extra headers (nothing secret)', 'Key'])
  leftAlone([...fields])
})
