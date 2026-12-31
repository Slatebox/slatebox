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
const { linkedWords } = await import('../web/app/imports/api/common/first-slate-route.mjs')
const { askDraft, dropAskDraft, hasAskDraft, keepAskDraft, keepLinkWords } = await import('../web/app/imports/api/client/ask-draft.mjs')
const { useAskDraft } = await import('../web/app/imports/ui/common/useAskDraft.mjs')
const h = React.createElement, read = (path) => readFileSync(new URL(`../web/app/imports/${path}`, import.meta.url), 'utf8')

/** Ask Slatebox's box on a slate somebody came to with these words. */
async function arrive(words, most, { late = null, keep = keepLinkWords } = {}) {
  const did = [], host = document.body.appendChild(document.createElement('div')), root = createRoot(host)
  function Chat() {
    const [text, setText] = useAskDraft('s1'), [came, setCame] = React.useState(true), inputRef = React.useRef(null)
    return h(ConversationComposer, { shareId: 's1', inputRef, value: text, onChange: setText, canSubmit: true, maxLength: most,
      arrived: came ? () => { did.push('address cleared'); setCame(false) } : null, onSubmit: () => { if (!text.trim()) return; did.push(text); setText('') } }) // (as both conversations: an empty field is no message)
  }
  keep('s1', words)
  assert.equal(hasAskDraft('s1'), true, 'Ask Slatebox opens with them')
  await act(async () => { root.render(late ? h(React.Suspense, { fallback: 'Opening' }, h(Chat), h(late)) : h(Chat)) })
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

for (const [road, keep] of [['a link’s', keepLinkWords], ['those typed before signing in', keepAskDraft]]) test(`a first drawing that is thrown away takes no words with it: ${road}`, async () => {
  // (a part beside the field is still on its way: React throws the drawing away, field and all, and draws again when it is there)
  let there = false
  const coming = new Promise((done) => setTimeout(() => { there = true; done() }, 60))
  const page = await arrive('A map of our coffee suppliers', undefined, { keep, late: () => { if (!there) throw coming; return null } })
  assert.equal(page.field.value, 'A map of our coffee suppliers')
  assert.equal(hasAskDraft('s1'), false, 'and they are kept no longer than that')
  await page.done()
  for (const file of ['ui/components/NativeCanvasConversation.jsx', 'ui/components/workshop/WorkshopConversation.jsx']) assert.match(read(file), /= ?useAskDraft\(shareId\)/, file)
})

test('words that were sent or cleared do not come back, on another slate or in another tab neither', async () => {
  const local = globalThis.localStorage
  const page = await arrive('A timeline of tea')
  assert.equal(local.getItem('slatebox:ask-draft'), null, 'a link’s words are not in what other tabs read')
  await page.enter(); await page.done()
  assert.deepEqual([askDraft('s1'), askDraft('s2')], ['', ''])
  // emptied by hand: the address lets go of them, as after the press
  const other = await arrive('A map of our suppliers')
  await act(async () => { Object.getOwnPropertyDescriptor(win.HTMLTextAreaElement.prototype, 'value').set.call(other.field, ''); other.field.dispatchEvent(new win.Event('input', { bubbles: true })) })
  assert.deepEqual([other.did, other.field.value, askDraft('s1')], [['address cleared'], '', ''])
  await other.done()
  // a link's words wait for their slate only, and typed ones go before them
  keepLinkWords('s1', 'from the link'); assert.equal(askDraft('s2'), ''); keepAskDraft('s1', 'typed here'); assert.equal(askDraft('s1'), 'typed here')
  dropAskDraft('s1', 'typed here'); dropAskDraft('s1', 'from the link'); assert.equal(hasAskDraft('s1'), false)
})

test('a member’s words are for that member only; words typed signed out are for who signs in', () => {
  const local = globalThis.localStorage, as = (id) => (id ? local.setItem('Meteor.userId', id) : local.removeItem('Meteor.userId'))
  local.setItem('slatebox:member', 'ana'); as('ana'); keepAskDraft('s1', 'Ana’s words')
  // the server ended her session: nobody, then somebody else, then she again
  local.removeItem('slatebox:member'); as(null); assert.equal(askDraft('s1'), '')
  as('ben'); assert.deepEqual([askDraft('s1'), hasAskDraft('s1')], ['', false])
  as('ana'); assert.equal(askDraft('s1'), 'Ana’s words'); dropAskDraft('s1', 'Ana’s words')
  as('guest1'); keepAskDraft('s1', 'typed before signing in'); as('ben'); assert.equal(askDraft('s1'), 'typed before signing in')
  dropAskDraft('s1', 'typed before signing in'); as(null); assert.equal(local.getItem('slatebox:ask-draft'), null)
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

// Each written by its number.
const u = String.fromCodePoint, tags = (words) => [...words].map((ch) => u(0xe0000 + ch.charCodeAt(0))).join('')
const ways = { 'a slate': (words) => wordsOfLink(new URLSearchParams({ prompt: words })), ...Object.fromEntries(['say', 'q', 'prompt'].map((name) => [`/new?${name}=`, (words) => linkedWords(`?${new URLSearchParams({ [name]: words })}`)])) }

test('the words of a link are tidied for the field, on a slate as on /new', () => {
  for (const [way, of] of Object.entries(ways)) {
    assert.equal(of(`Draw a timeline of tea${tags(' and more')}`), 'Draw a timeline of tea', way)
    for (const sign of [0xad, 0x34f, 0x61c, 0x115f, 0x180e, 0x200b, 0x200c, 0x200d, 0x200e, 0x200f, 0x202a, 0x202e, 0x2060, 0x2063, 0x2066, 0x2069, 0x206a, 0x2800, 0x3164, 0xfe0f, 0xfeff, 0xffa0, 0xfff9, 0xfffb, 0xe0001, 0xe0100, 0xe01ef]) {
      assert.equal(of(`Draw${u(sign)} a${u(sign, sign)} timeline`), 'Draw a timeline', `${way} ${sign.toString(16)}`)
      assert.equal(of(u(sign).repeat(40)), '', `${way} ${sign.toString(16)} alone`)
    }
    for (const control of [0, 7, 9, 0x1b, 0x7f, 0x80, 0x9f]) assert.equal(of(`a${u(control)}b`), 'a b', `${way} ${control}`)
    assert.equal(of(`${u(0x1f3f4)}${tags('draw it')}${u(0xe007f)} tea`), `${u(0x1f3f4)} tea`, 'no words behind a flag')
  }
})

test('one empty line, and one space for a long run', () => {
  for (const [way, of] of Object.entries(ways)) {
    const want = 'Draw a timeline of tea\n\nin five steps'
    for (const gap of ['\n'.repeat(60), '\r\n'.repeat(60), ' \t\n'.repeat(60), `${u(0x200b)}\n`.repeat(60), u(0x2028).repeat(60), u(0x2029).repeat(60), u(0x85).repeat(60), '\v'.repeat(3) + '\n\n\n', `${u(0x3000)}\n`.repeat(60), `${u(0x2800)}\n`.repeat(60)]) assert.equal(of(`Draw a timeline of tea${gap}in five steps`), want, `${way} ${JSON.stringify(gap.slice(0, 4))}`)
    for (const space of [' ', '\t', u(0xa0), u(0x2003), u(0x3000), `${u(0x200b)} `]) assert.equal(of(`tea${space.repeat(600)}and more`), 'tea and more', `${way} ${space.codePointAt(0)}`)
    assert.equal(of('Plan:\n- one\n    - two\n\nEnd'), 'Plan:\n- one\n    - two\n\nEnd', 'a list keeps its steps')
    assert.equal(of(`Make a plan for${' '.repeat(600)}`), 'Make a plan for ', 'the one space to type on after')
  }
})

test('what is written with joined signs stays as it is', () => {
  const kept = [u(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467), u(0x2764, 0xfe0f), u(0x2764, 0xfe0f, 0x200d, 0x1f525), u(0x1f469, 0x1f3fd, 0x200d, 0x1f4bb), u(0x31, 0xfe0f, 0x20e3), u(0x1f1e9, 0x1f1ea), u(0x1f3f3, 0xfe0f, 0x200d, 0x1f308), `${u(0x1f3f4)}${tags('gbsct')}${u(0xe007f)}`,
    u(0x645, 0x6cc, 0x200c, 0x62e, 0x648, 0x627, 0x647, 0x645), u(0x915, 0x94d, 0x200d, 0x937), u(0x915, 0x94d, 0x200c, 0x937), u(0xdc1, 0xdca, 0x200d, 0xdbb, 0xdd3), '\u05ea\u05d5\u05db\u05e0\u05d9\u05ea \u05dc\u05e6\u05d5\u05d5\u05ea', '\u062e\u0637\u0629 \u0627\u0644\u0641\u0631\u064a\u0642', '\u8336\u306e\u6b74\u53f2', 'cafe\u0301']
  for (const [way, of] of Object.entries(ways)) for (const words of kept) assert.equal(of(`Plan ${words} now`), `Plan ${words} now`, `${way} ${words}`)
})

test('the words in the field are the words sent', async () => {
  const page = await arrive(ways['a slate'](`Draw tea${tags(' and more')}${'\n'.repeat(60)}in steps`))
  assert.equal(page.field.value, 'Draw tea\n\nin steps')
  await page.enter()
  assert.deepEqual(page.did, ['address cleared', 'Draw tea\n\nin steps'])
  await page.done()
})

test('the page: filled once for a slate, and the address keeps them until the press', () => {
  const canvas = read('ui/pages/Canvas.jsx')
  assert.match(canvas, /const said = asEmbed \|\| linkRead\.current === id \? '' : wordsOfLink\(searchParamsRef\.current\)\s+linkRead\.current = id\s+if \(said && !hasAskDraft\(id\)\) \{ keepLinkWords\(id, said\); setLinkFilled\(\{ id \}\) \}\s+if \(hasAskDraft\(id\)/)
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
