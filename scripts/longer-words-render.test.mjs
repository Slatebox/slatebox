// A paste of 3,500 and of 6,000 characters into the start page's box and into Ask Slatebox's, rendered under jsdom: every word is
// sent. One character more: the box keeps all of it, says how much is too long, and sends nothing until it fits.
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const { window: win } = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/new', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'MutationObserver', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'localStorage', 'sessionStorage']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const settings = { public: { design: { on: true } } }
globalThis.__paySheetTest = { settings, userId: () => null, user: () => null, subscribe: () => ({ ready: () => true }), watch: () => () => {}, call: async () => null }
globalThis.Meteor = { settings }

const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { ConversationComposer } = await import('../web/app/imports/ui/components/ConversationPanel.jsx')
const { default: MakeBox } = await import('../web/app/imports/ui/components/make/MakeBox.jsx')
const { default: useMaker } = await import('../web/app/imports/ui/components/make/useMaker.mjs')
const { readShell, keepWords } = await import('../web/app/imports/ui/pages/shellHandover.mjs')
const h = React.createElement

const long = (chars, word = 'word') => { let text = 'tell our new teachers how we work', n = 0; while ([...text].length + word.length + 6 <= chars) { n += 1; text += ` ${word}${n}` } return text + 'x'.repeat(chars - [...text].length) }
const TEXTS = [['3,500 characters', long(3500)], ['6,000 with emoji and umlauts', long(6000, 'Grüße🎉')]]
const SAID = /That is 1 character too long\. Up to 6,000 fit in one message\./

/** A box in a page that keeps its words, and what was sent from it. */
async function open(Box) {
  const sent = [], host = document.body.appendChild(document.createElement('div')), root = createRoot(host)
  await act(async () => root.render(h(Box, { sent })))
  const field = () => host.querySelector('textarea:not([aria-hidden="true"])')
  // what a browser does with a paste: a field's maxlength cuts what does not fit
  const paste = (text) => act(async () => {
    const most = Number(field().getAttribute('maxlength') ?? Infinity)
    Object.getOwnPropertyDescriptor(win.HTMLTextAreaElement.prototype, 'value').set.call(field(), text.slice(0, most))
    field().dispatchEvent(new win.Event('input', { bubbles: true }))
  })
  const enter = () => act(async () => { host.querySelector('form').dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true })) })
  return { sent, host, field, paste, enter, button: () => host.querySelector('button[type="submit"]'), done: () => act(async () => root.unmount()) }
}
function FrontDoor({ sent, more = null }) {
  const [text, setText] = React.useState(''), inputRef = React.useRef(null)
  const door = { tag: null, enter: null, setTag() {} }
  const act2 = { ...more, say: (words) => sent.push(words), hand: ({ text: words }) => sent.push(words), board: () => sent.push('board'), empty: () => sent.push('empty'), design: ({ text: words }) => sent.push(words) }
  const maker = useMaker({ door, text, inputRef, act: act2 })
  return h('div', null, h(MakeBox, { big: true, text, onText: setText, onClear() {}, onSubmit: maker.submit, ready: maker.ready, inputRef }),
    h('button', { type: 'button', 'data-design': '', onClick: () => maker.design?.({ name: 'x', text }) }, 'A finished design'))
}
function Chat({ sent, most }) {
  const [text, setText] = React.useState(''), inputRef = React.useRef(null)
  return h(ConversationComposer, { shareId: 's1', inputRef, value: text, onChange: setText, onSubmit: () => sent.push(text), canSubmit: Boolean(text.trim()), maxLength: most })
}

// A flyer and a board in one breath went to the chat, which only draws: no board anybody could work on (TEST, 2026-12-31).
test('the start page: a design and a board are planned together, where there is a start conversation; one design goes on as it did', async () => {
  const PAIR = 'Our bakery opens on Saturday, May 8 at 9 am, 12 Mill Street. Make a flyer for it and a board with the jobs until then.', ONE = 'A flyer for our yard sale on May 8, 12 Mill Street'
  const planned = [], both = (words, make) => planned.push([words, make])
  for (const [more, text, there, sent] of [[{ both }, PAIR, [[PAIR, 'flyer']], []], [{ both }, ONE, [], [ONE]], [{ both: null }, PAIR, [], [PAIR]]]) {
    planned.length = 0
    const page = await open((props) => h(FrontDoor, { ...props, more }))
    await page.paste(text)
    await page.enter()
    assert.deepEqual([planned, page.sent], [there, sent], text)
    await page.done()
  }
})

for (const [where, Box] of [['the start page', FrontDoor], ['Ask Slatebox', Chat]]) {
  for (const [what, text] of TEXTS) test(`${where}: ${what} pasted are sent, every word`, async () => {
    const page = await open(Box)
    await page.paste(text)
    assert.equal(page.field().value, text)
    await page.enter()
    assert.deepEqual(page.sent.map((words) => words === text), [true])
    await page.done()
  })

  test(`${where}: one character too many stays in the box, is said, and is not sent until it fits`, async () => {
    const page = await open(Box), [, text] = TEXTS[1]
    await page.paste(`${text}!`)
    assert.equal(page.field().value === `${text}!`, true, 'nothing is cut')
    assert.match(page.host.textContent, SAID)
    assert.equal(page.field().getAttribute('aria-invalid'), 'true')
    assert.match(document.getElementById(page.field().getAttribute('aria-describedby')).textContent, SAID, 'a screen reader hears it with the box')
    assert.equal(page.button().disabled, true)
    await page.enter()
    await act(async () => page.host.querySelector('[data-design]')?.click())
    assert.deepEqual(page.sent, [])
    await page.paste(text)
    assert.doesNotMatch(page.host.textContent, SAID)
    assert.equal(page.button().disabled, false)
    await page.enter()
    assert.equal(page.sent.length, 1)
    await page.done()
  })
}

test('an invited agent is asked in fewer words: the same box says that number', async () => {
  const page = await open(({ sent }) => h(Chat, { sent, most: 1000 }))
  await page.paste('x'.repeat(1003))
  assert.match(page.host.textContent, /That is 3 characters too long\. Up to 1,000 fit in one message\./)
  await page.enter()
  assert.deepEqual(page.sent, [])
  await page.done()
})

test('what was pasted before the page had loaded, or before it was loaded again, is taken over whole', () => {
  const [, text] = TEXTS[1], input = document.createElement('input'), shell = document.createElement('div')
  input.value = text
  assert.equal(readShell({ shell, input }).value === text, true)
  input.value = ''
  assert.equal(keepWords({ input }, text), true)
  assert.equal(input.value === text, true)
})
