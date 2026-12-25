// Models in the profile and the team settings, the box "Connect a model": no browser and no password manager may fill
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

for (const [level, hosted] of [['me', true], ['team', true], ['me', false]]) {
  test(`Connect a model (${level}, ${hosted ? 'Cloud' : 'self-hosted'}): every text field tells browsers and password managers to leave it alone`, async (t) => {
    const root = createRoot(win.document.body.appendChild(win.document.createElement('div')))
    t.after(async () => { await act(async () => root.unmount()) })
    const settings = { hosted, features: [], surfaces: [] }
    await act(async () => root.render(React.createElement(Level, { settings, level, holder: { connections: [], use: {} }, editable: true, onChange() {} })))
    await act(async () => win.document.querySelector('[data-ai-connect]').click())
    const dialog = win.document.querySelector('[role=dialog]')
    const fields = new Map([...dialog.querySelectorAll('label')].map((label) => [label.textContent, win.document.getElementById(label.htmlFor)]).filter(([, input]) => input?.tagName === 'INPUT'))
    const names = ['Name', 'Address', 'Model', 'Key (if your endpoint needs one)']
    assert.deepEqual(names.filter((name) => !fields.has(name)), [])
    for (const name of names) {
      const input = fields.get(name)
      assert.equal(input.getAttribute('autocomplete'), input.type === 'password' ? 'new-password' : 'off', name)
      assert.match(input.name, /^sbx-/, `${name} has a name of ours`)
      assert.doesNotMatch(input.name, /pass|pwd|mail|user|login/i, name)
      for (const [mark, value] of Object.entries(PASSWORD_MANAGER_IGNORE)) assert.equal(input.getAttribute(mark), value, `${name}: ${mark}`)
    }
    assert.equal(new Set(names.map((name) => fields.get(name).name)).size, names.length, 'each its own')
  })
}
