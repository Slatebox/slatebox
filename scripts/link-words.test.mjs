// Words that come with a link (/canvas/<slate>?prompt=<words>, a partner's /ai/<words>) stand in Ask Slatebox's field and wait for
// the press, as /new's do, on an empty slate or a full one.
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const { window: win } = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/s1', pretendToBeVisual: true })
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
const { readFileSync } = await import('node:fs')
const { wordsOfLink } = await import('../web/app/imports/api/common/arriving-words.mjs')
const { hasAskDraft, keepAskDraft, takeAskDraft } = await import('../web/app/imports/api/client/ask-draft.mjs')
const h = React.createElement, read = (path) => readFileSync(new URL(`../web/app/imports/${path}`, import.meta.url), 'utf8')

/** Ask Slatebox's box on a slate somebody came to with these words. */
async function arrive(words, most) {
  const did = [], host = document.body.appendChild(document.createElement('div')), root = createRoot(host)
  function Chat() {
    const [text, setText] = React.useState(() => takeAskDraft('s1')), [came, setCame] = React.useState(true), inputRef = React.useRef(null)
    return h(ConversationComposer, { shareId: 's1', inputRef, value: text, onChange: setText, canSubmit: true, maxLength: most,
      arrived: came ? () => { did.push('address cleared'); setCame(false) } : null, onSubmit: () => { if (!text.trim()) return; did.push(text); setText('') } }) // (as both conversations: an empty field is no message)
  }
  keepAskDraft('s1', words)
  assert.equal(hasAskDraft('s1'), true, 'Ask Slatebox opens with them')
  await act(async () => { root.render(h(Chat)) })
  for (let i = 0; i < 100 && document.activeElement === document.body; i += 1) await act(async () => { await new Promise((done) => setTimeout(done, 20)) })
  const field = host.querySelector('textarea:not([aria-hidden="true"])')
  const enter = () => act(async () => { field.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })) })
  return { did, field, enter, host, done: () => act(async () => { root.unmount(); host.remove() }) }
}

test('they stand in the field, in focus, from their beginning, and Enter sends them once', async () => {
  const page = await arrive('A timeline of tea\nin five steps')
  assert.equal(page.field.value, 'A timeline of tea\nin five steps')
  assert.equal(document.activeElement === page.field, true, 'the field has the focus')
  assert.deepEqual([page.field.selectionStart, page.field.selectionEnd], [0, 0])
  assert.deepEqual(page.did, [], 'nothing by itself')
  await page.enter()
  assert.deepEqual(page.did, ['address cleared', 'A timeline of tea\nin five steps'])
  await page.enter()
  assert.equal(page.did.length, 2, 'an empty field sends nothing')
  await page.done()
})

test('very long words are all in the field, which says how many are too many and sends none', async () => {
  const words = 'tell our new teachers how we work '.repeat(200).trim(), page = await arrive(words)
  assert.equal(page.field.value === words, true)
  assert.match(page.host.textContent, /characters too long/)
  await page.enter()
  assert.deepEqual(page.did, [], 'the words stay in the address too')
  await page.done()
})

test('the words are read as /new reads them, from ?prompt= alone', () => {
  const of = (search) => wordsOfLink(new URLSearchParams(search))
  assert.equal(of('prompt=' + encodeURIComponent('Eine Übersicht\r\nunserer\u0007Teams')), 'Eine Übersicht\nunserer Teams')
  for (const none of ['', 'prompt=', 'prompt=%20%0A', 'say=draw+this', 'q=draw+this']) assert.equal(of(none), '', none)
  assert.equal(wordsOfLink(null), '')
})

test('the page: filled once for a slate, and the address keeps them until the press', () => {
  const canvas = read('ui/pages/Canvas.jsx')
  assert.match(canvas, /const said = asEmbed \|\| linkRead\.current === id \? '' : wordsOfLink\(searchParamsRef\.current\)\s+linkRead\.current = id\s+if \(said\) \{ keepAskDraft\(id, said\); setLinkFilled\(\{ id \}\) \}\s+if \(hasAskDraft\(id\)/)
  assert.equal(canvas.match(/arrived=\{linkFilled\?\.id === id \? linkSent : null\}/g).length, 2, 'beside a board and beside a drawing')
  const sent = canvas.slice(canvas.indexOf('const linkSent ='), canvas.indexOf('const linkSent =') + 420)
  assert.match(sent, /setLinkFilled\(null\)[\s\S]*delete\('prompt'\)[\s\S]*setSearchParams\(nextSearchParams, \{ replace: true \}\)/)
  const runner = canvas.slice(canvas.indexOf('<SlateAIRunner'), canvas.indexOf('/>', canvas.indexOf('<SlateAIRunner')))
  assert.doesNotMatch(runner, /rompt/)
  for (const file of ['ui/components/NativeCanvasConversation.jsx', 'ui/components/workshop/WorkshopConversation.jsx']) assert.match(read(file), /<ConversationComposer [^>]*[\s\S]{0,200}arrived=\{arrived\}/)
  // a partner's /ai/<words> goes the same way, and leaves none behind for the next slate in this tab
  const partner = read('ui/pages/AIPassthrough.jsx')
  assert.match(partner, /history\(`\/canvas\/\$\{shareId\}\$\{prompt \? `\?prompt=\$\{encodeURIComponent\(prompt\)\}` : ''\}`\)/)
  assert.doesNotMatch(partner, /initialPrompt/)
})
