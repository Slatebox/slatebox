import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { none } from './dom-assert.mjs'

// Growth tick 26 (2026-12-02): the example the agent runs by itself on a guest's first library board showed its request
// as a "You" turn though the guest typed nothing, and closing Ask Slatebox hid Keep changes while the dashed preview
// stayed on the board. This renders the real ChatTurn and PreviewBar (the pay sheet's render hooks: the app's own JSX,
// React and MUI) and checks what a person, and a screen reader, meets.

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/x', pretendToBeVisual: true })
const win = dom.window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
win.matchMedia = query => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia
globalThis.__paySheetTest = { settings: { public: {} }, userId: () => null, user: () => null, subscribe: () => ({ ready: () => true }), watch: () => () => {}, call: async () => null }

const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { flushSync } = await import('app:react-dom')
const { default: ChatTurn, EXAMPLE_LABEL } = await import('../web/app/imports/ui/components/ChatTurn.jsx')
const { default: PreviewBar, PREVIEW_BAR, previewBarReason } = await import('../web/app/imports/ui/components/workshop/PreviewBar.jsx')
const h = React.createElement

function mount(node) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  flushSync(() => root.render(node))
  return { host, done: () => { flushSync(() => root.unmount()); host.remove() } }
}

test('the agent\'s own example request is its turn, headed "Example", never "You"', () => {
  const ask = 'Make this an example for a small software company: add a Sales objective owned by Sales'
  const example = mount(h('ol', null, h(ChatTurn, { who: 'example' }, ask)))
  const turn = example.host.querySelector('[data-chat-turn]')
  assert.equal(turn.getAttribute('data-chat-turn'), 'example')
  assert.equal(EXAMPLE_LABEL, 'Example')
  assert.equal(turn.querySelector('[data-chat-example]').textContent, 'Example')
  // a screen reader hears whose it is: Slatebox's example, not the person's words
  assert.match(turn.textContent, /^Slatebox example: Example/)
  assert.doesNotMatch(turn.textContent, /You:/)
  assert.ok(turn.textContent.endsWith(ask))
  // on the left, beside Slatebox's mark, like Slatebox's own turns (a person's turn sits on the right)
  assert.ok(turn.querySelector('svg'), 'Slatebox\'s mark beside it')
  example.done()
  // the person's own words are unchanged
  const you = mount(h('ol', null, h(ChatTurn, { who: 'you' }, 'Add a card')))
  assert.match(you.host.textContent, /^You: Add a card$/)
  none(you.host.querySelector('[data-chat-example]'))
  none(you.host.querySelector('svg'))
  you.done()
})

test('closed Ask Slatebox: the preview\'s own Keep and Discard over the canvas, said in plain words', () => {
  const pressed = []
  const actions = h(React.Fragment, null,
    h('button', { onClick: () => pressed.push('keep') }, 'Keep changes'),
    h('button', { onClick: () => pressed.push('discard') }, 'Discard preview'))
  const reason = 'The agent made this example for you. Keep it on your board?'
  const bar = mount(h(PreviewBar, { reason, actions, example: true, onOpen: () => pressed.push('open') }))
  const group = bar.host.querySelector('[data-preview-bar]')
  assert.equal(group.getAttribute('role'), 'group')
  assert.equal(group.getAttribute('aria-label'), 'Proposed change')
  assert.equal(group.hasAttribute('data-example'), true)
  assert.equal(group.querySelector('[role="status"]').textContent, reason)
  const buttons = [...group.querySelectorAll('button')]
  assert.deepEqual(buttons.map(b => b.textContent), ['Keep changes', 'Discard preview', 'Open Ask Slatebox'])
  for (const b of buttons) b.dispatchEvent(new win.MouseEvent('click', { bubbles: true }))
  // each press is the conversation's own (nothing is kept by the bar itself)
  assert.deepEqual(pressed, ['keep', 'discard', 'open'])
  assert.doesNotMatch(group.textContent, /\bAI\b/)
  bar.done()
  // a preview that is not the agent's example: no example mark, and no "Open" without a way to open it
  const plain = mount(h(PreviewBar, { reason: PREVIEW_BAR.plain, actions }))
  assert.equal(plain.host.querySelector('[data-preview-bar]').hasAttribute('data-example'), false)
  assert.equal(plain.host.querySelectorAll('button').length, 2)
  plain.done()
})

test('the bar\'s line: what is on the canvas, in place of the message box\'s "write again"', () => {
  const writeAgain = 'Keep or discard the preview to write again.'
  assert.equal(previewBarReason(writeAgain, writeAgain), 'Proposed change on the canvas. It is not kept yet.')
  assert.equal(previewBarReason('Saving the preview…', writeAgain), 'Saving the preview…')
  assert.equal(previewBarReason('The agent made this example for you. Keep it on your board?', writeAgain, 'auto-fill'), 'The agent made this example for you. Keep it on your board?')
  for (const words of Object.values(PREVIEW_BAR)) assert.doesNotMatch(words, /\bAI\b/)
})
