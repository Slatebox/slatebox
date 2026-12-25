// The Mermaid window for a guest on their own slate: Add to this slate asks for this slate, and the window never says
// "works as you are" beside a refusal (TEST 2.71.1, 2026-12-24). The app's own window under jsdom; who may import is
// the server's to say: scripts/mermaid-api.test.mjs.
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { createRequire, registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'
import { absent } from './dom-assert.mjs'

const STUB = 'mermaid-window-stub:'
const STUBS = {
  '../../router': 'export const useNavigate = () => (to) => globalThis.__mermaidWindow.went.push(to)',
  '../../jotai/atoms': 'import { atom } from "jotai"; export const globalMessage = atom(null)',
  '../AccountMenu': 'export const useSaveYourWork = () => () => globalThis.__mermaidWindow.went.push("save your work")',
}
registerHooks({
  resolve(specifier, context, next) {
    if (Object.hasOwn(STUBS, specifier) && String(context.parentURL || '').endsWith('/slate/MermaidDialog.jsx')) return { url: STUB + encodeURIComponent(specifier), shortCircuit: true }
    return next(specifier, { ...context, parentURL: context.parentURL?.startsWith(STUB) ? new URL('../web/app/package.json', import.meta.url).href : context.parentURL })
  },
  load(url, context, next) {
    if (url.startsWith(STUB)) return { format: 'module', source: STUBS[decodeURIComponent(url.slice(STUB.length))], shortCircuit: true }
    return next(url, context)
  },
})

const { JSDOM } = await import(pathToFileURL(createRequire(new URL('../web/app/package.json', import.meta.url)).resolve('jsdom')).href)
const { window: win } = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/mine', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'Event', 'MouseEvent']) Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
win.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const GUEST = { _id: 'guest', isAnonymous: true }
const page = globalThis.__mermaidWindow = { went: [], asked: [], user: GUEST, answer: null }
globalThis.__paySheetTest = {
  settings: { public: {} }, user: () => page.user, userId: () => page.user?._id ?? null, subscribe: () => ({ ready: () => true, stop() {} }), watch: () => () => {},
  call: async (name, input) => { page.asked.push([name, input]); return page.answer() },
}
const React = (await import('app:react')).default, { act } = await import('app:react'), { createRoot } = await import('app:react-dom/client')
const { default: MermaidDialog } = await import('../web/app/imports/ui/components/slate/MermaidDialog.jsx')
test.after(() => win.close())

const button = (name) => [...win.document.querySelectorAll('button')].find((b) => b.textContent === name) ?? null
const says = () => win.document.querySelector('[role=dialog]').textContent
const WORKS = /works as you are/

async function open(t, { user = GUEST, canEdit = true, answer }) {
  Object.assign(page, { went: [], asked: [], user, answer })
  const root = createRoot(win.document.body.appendChild(win.document.createElement('div'))), closed = []
  t.after(async () => { await act(async () => root.unmount()) })
  await act(async () => root.render(React.createElement(MermaidDialog, { open: true, initialTab: 'import', canEdit, slate: null, row: { shareId: 'mine', options: { name: 'Mine' } }, onClose: (result) => closed.push(result) })))
  const field = win.document.querySelector('textarea:not([aria-hidden])')
  await act(async () => {
    Object.getOwnPropertyDescriptor(win.HTMLTextAreaElement.prototype, 'value').set.call(field, 'flowchart LR\n a[Alpha] --> b[Beta]')
    field.dispatchEvent(new win.Event('input', { bubbles: true }))
  })
  // what was pasted is read once typing pauses
  await act(async () => new Promise((done) => setTimeout(done, 400)))
  return closed
}
const add = () => act(async () => { button('Add to this slate').click(); await new Promise((done) => setTimeout(done, 0)) })

test('a guest who may edit: Add to this slate asks for this slate, and the window closes on what was drawn', async (t) => {
  const made = { shareId: 'mine', revision: 1, created: ['a', 'b'], message: 'Imported.' }
  const closed = await open(t, { answer: () => made })
  assert.match(says(), WORKS)
  assert.equal(button('Open as a new slate') === null, true, 'a slate of its own needs an account')
  await add()
  assert.deepEqual(page.asked, [['slates.importMermaid', { mermaid: 'flowchart LR\n a[Alpha] --> b[Beta]', shareId: 'mine' }]])
  assert.deepEqual(closed, [made])
  absent(win.document.body, '.MuiAlert-standardError')
})

test('refused, the window says why, and no longer that it works as you are', async (t) => {
  let tries = 0
  await open(t, { answer: () => { tries += 1; if (tries === 1) throw Object.assign(new Error('Slate not found or unavailable. [not_found]'), { reason: 'Slate not found or unavailable.' }); return { shareId: 'mine', revision: 1, created: [], message: 'Imported.' } } })
  await add()
  assert.match(says(), /Slate not found or unavailable\./)
  assert.doesNotMatch(says(), WORKS)
  assert.match(says(), /Save your work to open this diagram as a slate of its own\./, 'the way on stays')
  await add()
  absent(win.document.body, '.MuiAlert-standardError', 'tried again, it is gone')
})

test('a guest who only reads has no Add to this slate and no word of it', async (t) => {
  await open(t, { canEdit: false, answer: () => assert.fail('nothing to ask') })
  assert.equal(button('Add to this slate') === null, true)
  assert.doesNotMatch(says(), WORKS)
})
