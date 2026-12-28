import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { absent, none, same } from './dom-assert.mjs'

// Ask Slatebox as one conversation, drawn: the real panel, message box, tray, chips, Keep row and waiting words in a page. What a
// person sees in what order, what the keyboard does, and what a screen reader is told.

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/x', pretendToBeVisual: true })
const win = dom.window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent', 'MutationObserver']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
win.matchMedia = query => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia
win.HTMLFormElement.prototype.requestSubmit = function () { this.dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true })) }
globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.__paySheetTest = { settings: { public: {} }, userId: () => null, user: () => null, subscribe: () => ({ ready: () => true }), watch: () => () => {}, call: async () => null }

const React = (await import('app:react')).default
const { act, useRef, useState } = React
const { createRoot } = await import('app:react-dom/client')
const { default: ConversationPanel, ConversationComposer } = await import('../web/app/imports/ui/components/ConversationPanel.jsx')
const { default: ChatTurn, ChatWait } = await import('../web/app/imports/ui/components/ChatTurn.jsx')
const { default: PreviewCard, Answers, Drop, Keep, KeepRow } = await import('../web/app/imports/ui/components/PreviewCard.jsx')
const { default: useNextWords } = await import('../web/app/imports/ui/components/useNextWords.jsx')
const h = React.createElement

async function mount(node) {
  const host = document.body.appendChild(document.createElement('div')), root = createRoot(host)
  await act(async () => root.render(node))
  return { host, find: q => host.querySelector(q), all: q => [...host.querySelectorAll(q)], done: async () => { await act(async () => root.unmount()); host.remove() } }
}
const click = el => act(async () => { el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true })) })
const press = (el, key, more = {}) => act(async () => { el.dispatchEvent(new win.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more })) })
const type = (el, words) => act(async () => {
  Object.getOwnPropertyDescriptor(win.HTMLTextAreaElement.prototype, 'value').set.call(el, words)
  el.dispatchEvent(new win.Event('input', { bubbles: true }))
})
const after = (a, b) => Boolean(a.compareDocumentPosition(b) & win.Node.DOCUMENT_POSITION_FOLLOWING)
const box = page => page.find('textarea[aria-label="Message Slatebox"]')
const noFiles = { items: [], error: '', accept: '.png,.pdf', add() {}, remove() {}, retry() {} }

/** The panel as a slate has it: a question that was answered, the box, the tray. */
function Talk({ seen, open = false, files = noFiles, turns = null, ...composer }) {
  const input = useRef(null), [text, setText] = useState(''), [tray, setTray] = useState(open)
  return h(ConversationPanel, {
    onClose() {}, onFiles: files?.add,
    composer: h(ConversationComposer, { inputRef: input, value: text, onChange: setText, onSubmit: () => { seen.sent.push(text); setText('') }, canSubmit: true, files,
      tray: { open: tray, onToggle: (value) => { seen.tray.push(value); setTray(value) }, children: h('button', { type: 'button' }, 'Add a mind map') }, ...composer }),
  }, h('ol', { 'data-conversation': '' }, turns ?? [h(ChatTurn, { key: 1, who: 'you' }, 'a newsletter for my church'), h(ChatTurn, { key: 2, who: 'slatebox' }, 'Who is it for?')]))
}
const watch = () => ({ sent: [], tray: [] })

test('the box stands straight under the last turn, and the tools come after it, only when they are opened', async () => {
  const seen = watch(), page = await mount(h(Talk, { seen }))
  const talk = page.find('[data-conversation-history]'), form = page.find('form[aria-label="Message Slatebox"]')
  // nothing at all between the talk and the box: no words, no button
  const between = page.all('button, [role=status], [role=alert], p').filter(el => !talk.contains(el) && !form.contains(el) && after(talk, el) && after(el, form))
  assert.deepEqual(between.map(el => el.textContent), [])
  same(form.firstElementChild, page.find('[data-message-box]'))
  absent(page.host, '[data-ask-tray]')
  const tools = page.find('[data-ask-tools]')
  assert.deepEqual([tools.textContent, tools.getAttribute('aria-expanded')], ['Tools', 'false'])
  await click(tools)
  const tray = page.find('[data-ask-tray]')
  assert.ok(after(page.find('[data-message-box]'), tray), 'under the box')
  assert.deepEqual([tray.getAttribute('role'), tray.getAttribute('aria-label'), tray.id], ['region', 'Tools', tools.getAttribute('aria-controls')])
  assert.equal(tools.getAttribute('aria-expanded'), 'true')
  // Escape in it closes it, and the keyboard is back at its button
  await press(tray.querySelector('button'), 'Escape')
  absent(page.host, '[data-ask-tray]')
  same(document.activeElement, tools)
  assert.deepEqual(seen.tray, [true, false])
  await page.done()
})

test('the paperclip is always there, named, and takes several files; Send is off with nothing to send', async () => {
  const seen = watch(), got = [], files = { ...noFiles, add: list => got.push(...list.map(file => file.name)) }
  const page = await mount(h(Talk, { seen, files }))
  const clip = page.find('[data-attach]'), send = page.find('[data-ask-send]'), pick = page.find('[data-attach-input]')
  assert.deepEqual([clip.getAttribute('aria-label'), send.getAttribute('aria-label'), send.disabled], ['Attach a file', 'Send', true])
  assert.deepEqual([pick.multiple, pick.getAttribute('accept')], [true, '.png,.pdf'])
  // dropped on the panel, and pasted; a paste of words with a picture stays words
  const drop = data => Object.assign(new win.Event('drop', { bubbles: true, cancelable: true }), { dataTransfer: data })
  const paste = (words, list) => Object.assign(new win.Event('paste', { bubbles: true, cancelable: true }), { clipboardData: { files: list, getData: () => words } })
  await act(async () => { page.find('aside').dispatchEvent(drop({ types: ['Files'], files: [{ name: 'a.pdf' }, { name: 'b.png' }] })) })
  await act(async () => { box(page).dispatchEvent(paste('', [{ name: 'shot.png' }])) })
  await act(async () => { box(page).dispatchEvent(paste('Total 40', [{ name: 'cells.png' }])) })
  assert.deepEqual(got, ['a.pdf', 'b.png', 'shot.png'])
  await page.done()
})

test('a file on its way is a chip with its name, how far it is and a way out; it is enough to send', async () => {
  const removed = [], item = (key, name, more) => ({ key, name, size: 2_400_000, share: 1, state: 'ready', picture: null, ...more })
  const files = { ...noFiles, items: [item('1', 'menu.pdf', { state: 'going', share: .4 }), item('2', 'staff.xlsx'), item('3', 'old.docx', { state: 'failed' })], remove: key => removed.push(key), retry: key => removed.push('again ' + key) }
  const page = await mount(h(Talk, { seen: watch(), files }))
  const chips = page.all('[data-attached]')
  assert.deepEqual(chips.map(chip => [chip.getAttribute('role'), chip.dataset.attached]), [['listitem', 'going'], ['listitem', 'ready'], ['listitem', 'failed']])
  assert.match(chips[0].textContent, /menu\.pdf40%/)
  assert.match(chips[1].textContent, /staff\.xlsx2\.3 MB/)
  assert.match(chips[2].textContent, /old\.docxTry again/)
  assert.equal(page.find('[data-ask-send]').disabled, false)
  await click(page.find('[aria-label="Remove staff.xlsx"]'))
  await click([...chips[2].querySelectorAll('button')].find(button => button.textContent === 'Try again'))
  assert.deepEqual(removed, ['2', 'again 3'])
  await page.done()
})

test('a message is not sent without a file of it that did not go up: the box says which, and what to do', async () => {
  const seen = watch(), item = (key, name, state) => ({ key, name, size: 10, share: 1, state, picture: null })
  const page = await mount(h(Talk, { seen, files: { ...noFiles, items: [item('1', 'menu.pdf', 'failed'), item('2', 'staff.xlsx', 'ready')], error: '"menu.pdf" didn\'t upload.' } }))
  await type(box(page), 'put these dates in it')
  await press(box(page), 'Enter')
  assert.deepEqual(seen.sent, [])
  assert.equal(box(page).value, 'put these dates in it')
  assert.deepEqual(page.all('[role=alert]').map(el => el.textContent), ['menu.pdf didn’t upload. Try again, or remove it.'])
  await page.done()
})

test('while something is made the box takes words, Stop has the place of Send, and what is being done is said once', async () => {
  const stopped = [], turns = [h(ChatTurn, { key: 1, who: 'you' }, 'a flyer'), h(ChatWait, { key: 2, as: 'li', words: 'Drawing the flyer…' })]
  const page = await mount(h(Talk, { seen: watch(), turns, onStop: () => stopped.push(1) }))
  assert.equal(box(page).disabled, false)
  absent(page.host, '[data-ask-send]')
  assert.equal(page.all('[data-wait-words]').length, 1)
  assert.equal(page.find('[data-wait-words]').getAttribute('role'), 'status')
  await click(page.find('[data-ask-stop]'))
  assert.equal(stopped.length, 1)
  await type(box(page), 'and in green')
  assert.ok(page.find('[data-ask-send]'), 'with words there, they can be sent')
  await page.done()
})

test('Enter sends once and Shift+Enter does not; the words go exactly as typed', async () => {
  const seen = watch(), page = await mount(h(Talk, { seen }))
  await type(box(page), 'Q3:  budget, "final"')
  await press(box(page), 'Enter', { shiftKey: true })
  assert.deepEqual(seen.sent, [])
  await press(box(page), 'Enter')
  assert.deepEqual(seen.sent, ['Q3:  budget, "final"'])
  await page.done()
})

test('words sent while something is made wait as the next turn, go by themselves after it, and can be taken back', async () => {
  const sent = []
  let state
  function Waiting() {
    const input = useRef(null), [blocked, setBlocked] = useState(true), [refused, setRefused] = useState(false), [text, setText] = useState('')
    const next = useNextWords({ blocked, refused, send: words => sent.push(words), setText, input })
    state = { next, setBlocked, setRefused, text }
    return h('ol', null, h('textarea', { ref: input, value: text, readOnly: true }), next.turn)
  }
  const page = await mount(h(Waiting))
  await act(async () => state.next.hold('make it green'))
  await act(async () => state.next.hold('and larger'))
  assert.match(page.find('[data-next-words]').textContent, /make it green\nand larger/)
  assert.deepEqual(sent, [])
  await act(async () => state.setBlocked(false))
  assert.deepEqual(sent, ['make it green\nand larger'], 'both, once')
  absent(page.host, '[data-next-words]')
  await act(async () => state.setBlocked(true))
  await act(async () => state.next.hold('a third thing'))
  await click([...page.find('[data-next-words]').querySelectorAll('button')].at(-1))
  assert.equal(state.text, 'a third thing', 'in the box again')
  // a refusal (no agent left): the words are never spent, they are in the box again
  await act(async () => state.next.hold('a fourth'))
  await act(async () => { state.setRefused(true); state.setBlocked(false) })
  assert.equal(state.text, 'a fourth\na third thing')
  assert.equal(sent.length, 1)
  await page.done()
})

test('a waiting preview: its card is the answer, Keep and Discard stay the last thing in the talk, and the box is open', async () => {
  const pressed = [], turns = [h(ChatTurn, { key: 1, who: 'you' }, 'a newsletter for my church'),
    h(ChatTurn, { key: 2, who: 'slatebox' }, h(PreviewCard, { heading: 'A newsletter: January Sledding Tournament', line: 'It is on the slate to look at. Keep it, or tell me what to change.' })),
    h(KeepRow, { key: 3, check: 'Check it: 555 0142 is not yours.' }, h(Keep, { onClick: () => pressed.push('keep') }, 'Keep changes'), h(Drop, { onClick: () => pressed.push('drop') }, 'Discard preview'))]
  const page = await mount(h(Talk, { seen: watch(), turns }))
  const row = page.find('[data-keep-row]'), list = page.find('[data-conversation]')
  assert.ok(list.lastElementChild.contains(row))
  assert.equal(win.getComputedStyle(list.lastElementChild).position, 'sticky')
  assert.deepEqual([row.getAttribute('role'), row.getAttribute('aria-label')], ['group', 'Keep or discard this preview'])
  assert.equal(page.find('[data-preview-card]').querySelectorAll('li').length, 0, 'no list repeating the page')
  for (const button of row.querySelectorAll('button')) await click(button)
  assert.deepEqual(pressed, ['keep', 'drop'])
  await type(box(page), 'warmer')
  assert.equal(page.find('[data-ask-send]').disabled, false)
  await page.done()
})

test('answers to a question are buttons under it, and a talk with none has no empty group', async () => {
  const got = [], page = await mount(h('ol', null, h(ChatTurn, { who: 'slatebox', after: h(Answers, { items: [{ label: 'Put it on the slate', onClick: () => got.push(1) }, { label: 'Sum it up', onClick: () => got.push(2) }] }) }, 'What should I do with menu.pdf?')))
  const group = page.find('[data-answers]')
  assert.equal(group.getAttribute('aria-label'), 'Suggested answers')
  await click(group.querySelectorAll('button')[1])
  assert.deepEqual(got, [2])
  none(page.find('[data-ask-tray]'))
  await page.done()
})
