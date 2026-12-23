import './pay-sheet-render-hooks.mjs'
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { none } from './dom-assert.mjs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

// Priority messages, rendered (the app's own JSX, React and MUI, in jsdom): PriorityMessages.jsx opens the oldest
// priority message's dialog (PriorityMessageDialog.jsx, its own chunk), once; closing it marks it read; Open goes to
// its page; the next follows; a bell-only message (an admin alert: no title) never opens one. The rules and the
// Meteor side: priority-messages.test.mjs. The browser proof: priority-messages.spec.mjs.

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const appImport = (name) => import(pathToFileURL(appRequire.resolve(name)).href)
const { JSDOM } = await appImport('jsdom')
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/slates', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MutationObserver', 'Event', 'CustomEvent', 'KeyboardEvent', 'MouseEvent', 'FocusEvent']) {
  Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true })
}
dom.window.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = dom.window.matchMedia
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { act } = await import('app:react')
const { default: PriorityMessages } = await import('../web/app/imports/ui/components/PriorityMessages.jsx')

const NOW = Date.UTC(2026, 11, 17, 12)
const msg = (over = {}) => ({ _id: 'm1', userId: 'u1', type: 'system', read: false, priority: 10, title: 'Heads up', text: 'The server restarts at noon.', timestamp: NOW - 60000, ...over })
const host = document.getElementById('root')
const root = createRoot(host)
after(async () => {
  await act(async () => root.unmount())
  dom.window.close()
})
const dialog = () => document.querySelector('[role="dialog"]')
const wait = (ms) => act(() => new Promise((r) => setTimeout(r, ms)))
// the dialog's chunk loads on first use (React.lazy): wait for it
async function opened() {
  for (let i = 0; i < 40 && !dialog(); i++) await wait(25)
  return dialog()
}
// a closing dialog fades out: wait until it is gone, or the next one is in
async function settled(title) {
  for (let i = 0; i < 40; i++) {
    const d = dialog()
    if (title ? d && d.textContent.includes(title) : !d) return d
    await wait(25)
  }
  return dialog()
}
const click = (node) => act(async () => { node.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })) })
const buttons = () => [...dialog().querySelectorAll('[data-sb-card-actions] button')].map((b) => b.textContent.trim())

test('a priority message opens once, closing marks it read, Open goes to its page, the next follows', async () => {
  const reads = []
  const went = []
  let messages = [
    msg({ _id: 'second', title: 'Second', timestamp: NOW - 1000, action: { type: 'link', url: '/slates' } }),
    msg({ _id: 'first', title: 'First', timestamp: NOW - 2000 }),
  ]
  const draw = () => act(async () => {
    root.render(React.createElement(PriorityMessages, { messages, markRead: (id) => reads.push(id), navigate: (u) => went.push(u), now: () => NOW }))
  })

  await draw()
  assert.ok(await opened(), 'the oldest priority message opens its dialog')
  assert.match(dialog().textContent, /First/)
  assert.match(dialog().textContent, /The server restarts at noon\./)
  assert.equal(dialog().getAttribute('aria-labelledby'), 'priority-message-title-first')
  assert.equal(document.getElementById('priority-message-title-first').textContent, 'First')
  // balanced: the X on the title row (never below it), one action row, the main action first
  const head = dialog().querySelector('[data-sb-card-head]')
  assert.ok(head.querySelector('h2') && head.querySelector('[data-sb-card-close][aria-label="Close"]'), 'the X is on the title row')
  assert.equal(dialog().closest('[data-sb-card]')?.getAttribute('data-sb-card'), 'priority-message', 'the card carries the balance check\'s mark')
  assert.deepEqual(buttons(), ['OK'])

  // the X: marked read, the next one (by age) follows
  await click(head.querySelector('[data-sb-card-close]'))
  assert.deepEqual(reads, ['first'])
  assert.ok(await settled('Second'))
  assert.deepEqual(buttons(), ['Open', 'Not now'], 'the main action first')

  // Open: marked read, then its page
  await click([...dialog().querySelectorAll('button')].find((b) => b.textContent.trim() === 'Open'))
  assert.deepEqual(reads, ['first', 'second'])
  assert.deepEqual(went, ['/slates'])

  // the read has not landed yet (the list still holds both): neither shows again in this page
  await draw()
  assert.equal(await settled(null), null, 'a closed message never shows twice in a page')
  await wait(200)
  none(dialog())

  // a new one arrives later: it opens; OK marks it read
  messages = [...messages, msg({ _id: 'third', title: 'Third', timestamp: NOW - 500 })]
  await draw()
  assert.ok(await settled('Third'))
  await click([...dialog().querySelectorAll('button')].find((b) => b.textContent.trim() === 'OK'))
  assert.deepEqual(reads, ['first', 'second', 'third'])
  assert.equal(await settled(null), null)
})

test('Escape closes it and marks it read; a bell-only message (no title, an old one, a mention) never opens one', async () => {
  const reads = []
  let messages = [msg({ _id: 'esc', title: 'Escape me' })]
  const draw = () => act(async () => {
    root.render(React.createElement(PriorityMessages, { messages, markRead: (id) => reads.push(id), navigate() {}, now: () => NOW }))
  })
  await draw()
  assert.ok(await settled('Escape me'))
  await act(async () => { dialog().dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
  assert.deepEqual(reads, ['esc'])
  assert.equal(await settled(null), null)

  messages = [
    msg({ _id: 'alert', title: undefined, alertKey: 'k' }),
    msg({ _id: 'old', title: 'Email verified', timestamp: NOW - 8 * 86_400_000 }),
    msg({ _id: 'mention', title: 'A mention', priority: 5 }),
  ]
  await draw()
  await wait(300)
  none(dialog())
  assert.deepEqual(reads, ['esc'])
})
