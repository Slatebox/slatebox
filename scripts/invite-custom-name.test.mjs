// Connect an agent > Custom: the name typed there is the name it is connected under, whatever the address turns out to be
// (the dialog itself, rendered under jsdom). A listed agent's address dropped it for the list's own name.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/invite-custom-name.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, statSync } from 'node:fs'
import { createRequire, registerHooks } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'

const app = fileURLToPath(new URL('../web/app', import.meta.url))
registerHooks({
  resolve(specifier, context, next) {
    // (the sign-in window's half, not opened here)
    if (specifier === 'meteor/accounts-base') return { url: 'data:text/javascript,export const Accounts = {}', shortCircuit: true }
    if (specifier.startsWith('/imports/')) for (const ext of ['', '.mjs', '.js', '.jsx']) {
      const file = app + specifier + ext
      if (existsSync(file) && statSync(file).isFile()) return { url: pathToFileURL(file).href, shortCircuit: true }
    }
    return next(specifier, context)
  },
})
const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const win = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/integrations', pretendToBeVisual: true }).window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia

const ADDRESS = 'https://mcp.deepwiki.com/mcp'
const CARD = { id: 'deepwiki', name: 'DeepWiki', url: ADDRESS, job: 'Reads repos', lands: 'Brings answers', cost: 'Free', groups: ['dev'] }
let wantsKey = false
let asked = []
const discovered = (over) => ({
  address: ADDRESS, host: 'mcp.deepwiki.com', serverName: 'DeepWiki', suggestedName: 'DeepWiki', card: CARD, cardId: 'deepwiki', signedIn: null,
  tools: [{ name: 'ask_question', title: 'Ask', description: 'Asks', policy: 'allow', group: 'lookup' }],
  summary: { lookups: [{ name: 'ask_question', label: 'Ask', lands: 'answers' }], changes: [] }, ...over,
})
globalThis.__paySheetTest = {
  settings: { public: {} }, userId: () => 'ana', user: () => null, subscribe: () => ({ ready: () => true }), watch: () => () => {},
  call: async (name, args) => {
    asked.push(name)
    if (name === 'connectors.gallery') return { cards: [CARD], notSetUp: [] }
    if (name === 'integrations.discover') return wantsKey ? discovered({ tools: [], summary: null, signIn: { method: 'key', keyAllowed: true } }) : discovered()
    if (name === 'integrations.useKey') { wantsKey = false; return true }
    throw Object.assign(new Error(`no answer for ${name}`), { args })
  },
}

const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { default: InviteWalkthrough } = await import('../enterprise/client/InviteWalkthrough.jsx')
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const find = (mark) => document.querySelector(`[${mark}]`)
const settle = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) }) }
const type = async (mark, value) => {
  const field = find(mark)
  assert.ok(field, mark)
  await act(async () => {
    Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value').set.call(field, value)
    field.dispatchEvent(new win.Event('input', { bubbles: true }))
  })
}
const press = async (el) => {
  assert.ok(el, 'something to press')
  await act(async () => { el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true })) })
  await settle()
}
async function dialog(run, props = {}, key = false) {
  wantsKey = key
  asked = []
  win.sessionStorage.clear()
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  await act(async () => { root.render(React.createElement(InviteWalkthrough, { open: true, onClose() {}, onConnected() {}, ...props })) })
  await settle()
  try { await run() } finally { await act(async () => root.unmount()); host.remove() }
}

test('Custom keeps the name typed, also for the address of a listed agent', async () => {
  await dialog(async () => {
    await type('data-invite-address', ADDRESS)
    await type('data-invite-custom-name', '  Repo reader  ')
    await press(find('data-invite-check'))
    assert.ok(asked.includes('integrations.discover'))
    assert.equal(find('data-invite-name').value, 'Repo reader')
    assert.match(find('data-invite-go').textContent, /Connect Repo reader/)
  }, { start: { custom: true } })
})

test('and through a sign-in, which looks at the server again', async () => {
  await dialog(async () => {
    await type('data-invite-address', ADDRESS)
    await type('data-invite-custom-name', 'Repo reader')
    await press(find('data-invite-check'))
    assert.ok(!find('data-invite-name'), 'it asks for a key first')
    await type('data-invite-key', 'k-123')
    await press(find('data-invite-use-key'))
    assert.equal(find('data-invite-name').value, 'Repo reader')
  }, { start: { custom: true } }, true)
})

test('left empty, the suggestion; and a card picked from the list has its own name, whatever was typed under Custom', async () => {
  await dialog(async () => {
    await type('data-invite-address', ADDRESS)
    await press(find('data-invite-check'))
    assert.equal(find('data-invite-name').value, 'DeepWiki')
  }, { start: { custom: true } })
  await dialog(async () => {
    await type('data-invite-address', ADDRESS)
    await type('data-invite-custom-name', 'Repo reader')
    await press(find('data-invite-check'))
    await press([...document.querySelectorAll('button')].find((b) => b.textContent === 'Back'))
    await press(document.querySelector('[data-invite-tab="existing"]'))
    await press(document.querySelector('[data-gallery-card="deepwiki"]'))
    assert.equal(find('data-invite-name').value, 'DeepWiki')
  }, { start: { custom: true } })
})
