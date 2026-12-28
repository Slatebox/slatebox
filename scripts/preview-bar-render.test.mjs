import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { absent, none } from './dom-assert.mjs'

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
const { KeepRow } = await import('../web/app/imports/ui/components/PreviewCard.jsx')
const { default: useDraftWait } = await import('../web/app/imports/ui/components/useDraftWait.js')
const { DRAFT_WAIT_TRIES, draftWaitWords } = await import('../web/app/imports/api/common/chat-words.mjs')
const { default: theme0 } = await import('../web/app/imports/ui/common/muiThemes.js')
const { createTheme, ThemeProvider } = await import('app:@mui/material')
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

test('closed Ask Slatebox: what to check on a drawing is said on the bar too, before its Keep', () => {
  const check = 'Check it before you use it: it shows £100, which you did not give.'
  const actions = h('button', null, 'Keep changes')
  const bar = mount(h(PreviewBar, { reason: PREVIEW_BAR.plain, actions, check }))
  const line = bar.host.querySelector('[data-preview-check]')
  assert.equal(line.textContent, check)
  assert.ok(line.compareDocumentPosition(bar.host.querySelector('button')) & Node.DOCUMENT_POSITION_FOLLOWING)
  bar.done()
  const plain = mount(h(PreviewBar, { reason: PREVIEW_BAR.plain, actions }))
  absent(plain.host, '[data-preview-check]')
  plain.done()
})

test('what to check is easy to read: at least 4.5 to 1 on its ground, light and dark, beside Keep and on the bar', () => {
  const light = (color) => {
    const [r, g, b] = (/^#/.test(color) ? color.slice(1).match(/../g).map((x) => parseInt(x, 16)) : color.match(/\d+/g).map(Number)).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
  const inkOf = (node, mode) => {
    const theme = createTheme({ palette: { mode, background: theme0.colorSchemes[mode].palette.background } })
    const at = mount(h(ThemeProvider, { theme }, node))
    const line = at.host.querySelector('[data-preview-check]')
    const ink = win.getComputedStyle(line).color, bar = at.host.querySelector('[data-preview-bar]')
    const ground = bar ? win.getComputedStyle(bar).backgroundColor : theme0.colorSchemes[mode].palette.background.paper
    at.done()
    return [ink, ground]
  }
  // Restated (chat that flows, 2026-12-26): Keep and what to check stand at the lower edge of the talk, right over the open box.
  const beside = h(KeepRow, { check: 'Worked out: $39.' }, 'Keep changes')
  for (const mode of ['light', 'dark']) for (const node of [beside, h(PreviewBar, { reason: PREVIEW_BAR.plain, actions: null, check: 'Worked out: $39.' })]) {
    const [ink, ground] = inkOf(node, mode)
    assert.ok(contrast(ink, ground) >= 4.5, `${mode}: ${ink} on ${ground} is ${contrast(ink, ground).toFixed(2)}`)
  }
})

test('the bar\'s line: what is on the canvas, in place of the line beside Keep', () => {
  const writeAgain = 'Keep it, or say what to change.'
  assert.equal(previewBarReason(writeAgain, writeAgain), 'Proposed change on the canvas. It is not kept yet.')
  assert.equal(previewBarReason('Saving the preview…', writeAgain), 'Saving the preview…')
  assert.equal(previewBarReason('The agent made this example for you. Keep it on your board?', writeAgain, 'auto-fill'), 'The agent made this example for you. Keep it on your board?')
  for (const words of Object.values(PREVIEW_BAR)) assert.doesNotMatch(words, /\bAI\b/)
})

test('a drawing past the burst, on a slate with a board: counted down, sent again when the time is up, three times at most, and never once cancelled', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: 1_000_000 })
  const sent = []
  let wait
  const host = document.createElement('div')
  const root = createRoot(host)
  flushSync(() => root.render(React.createElement(() => { wait = useDraftWait((...said) => sent.push(said)); return draftWaitWords(wait.left) })))
  const busy = { error: 'busy', details: { retryAfterMs: 25000 } }
  const seconds = (n) => { for (let i = 0; i < n; i += 1) flushSync(() => t.mock.timers.tick(1000)) }
  let ms
  flushSync(() => { ms = wait.begin(busy, 0, ['a flyer', null]) })
  assert.equal(ms, 25000)
  assert.equal(host.textContent, 'One moment: I can start the next drawing in 25 seconds.')
  seconds(10)
  assert.equal(host.textContent, 'One moment: I can start the next drawing in 15 seconds.')
  assert.deepEqual(sent, [])
  seconds(15)
  assert.deepEqual(sent, [['a flyer', null, 1]])
  assert.equal(wait.left, 0)
  seconds(60)
  assert.equal(sent.length, 1, 'once')
  // Cancel, or a newer request: it is not sent by itself
  flushSync(() => { wait.begin(busy, 1, ['a flyer', null]) })
  flushSync(() => wait.drop())
  seconds(60)
  assert.equal(sent.length, 1)
  assert.equal(wait.begin(busy, DRAFT_WAIT_TRIES, ['a flyer', null]), 0, 'the refusal stands')
  assert.equal(wait.begin({ error: 'busy' }, 0, ['a flyer', null]), 0, 'no time to wait out')
  flushSync(() => root.unmount())
  const board = readFileSync(new URL('../web/app/imports/ui/components/workshop/WorkshopConversation.jsx', import.meta.url), 'utf8')
  // Restated (chat that flows, 2026-12-26): its files wait with it, and the wait is said in the talk.
  assert.match(board, /draftWait\.begin\(err, waits, \[said, chosenId, \{ \.\.\.more, batch: null, files: sentFiles \}\]\)/)
  assert.match(board, /\(draftWait\.left > 0 \? draftWaitWords\(draftWait\.left\)/)
})
