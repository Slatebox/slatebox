// The box on Ask Slatebox's Sync to GitHub card, pressed as a person does (web/app/imports/ui/components/chat-cards/
// RepoSyncCard.jsx): a tick is for the repository and the words beside it.
import './pay-sheet-render-hooks.mjs'
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const { JSDOM } = createRequire(new URL('../web/app/package.json', import.meta.url))('jsdom')
const dom = new JSDOM('<!doctype html><main></main>', { url: 'http://localhost/', pretendToBeVisual: true })
for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'Element', 'Node', 'DocumentFragment',
  'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MutationObserver', 'Event', 'KeyboardEvent', 'MouseEvent', 'FocusEvent']) {
  Object.defineProperty(globalThis, key, { configurable: true, value: dom.window[key] })
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const { default: React, act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { default: RepoSyncCard } = await import('../web/app/imports/ui/components/chat-cards/RepoSyncCard.jsx')
const root = createRoot(document.querySelector('main'))
after(async () => { await act(async () => root.unmount()); dom.window.close() })

const sent = []
const card = (confirm) => ({ kind: 'repo-sync', mode: 'form', instanceId: 'r1', name: 'Infrastructure', repoSync: { repo: 'acme/web', folder: 'docs/infra/', mode: 'pull_request' }, confirm, check: null, problems: [] })
const show = (confirm) => act(async () => root.render(React.createElement(RepoSyncCard, { card: card(confirm), busy: false, onPress: (button, values) => sent.push({ button, values }) })))
const box = () => document.querySelector('[data-repo-sync-confirm] input')
const turnOn = () => document.querySelector('[data-card-press="turnOn"]')
const press = (element) => act(async () => element.click())

test('the tick stays while the card says the same, and is asked again when it says something else', async () => {
  await show({ kind: 'public', count: 2, said: 'mark1' })
  assert.match(document.body.textContent, /I understand anyone can read these slates, and what runs in my cloud, in acme\/web/)
  assert.deepEqual([box().checked, turnOn().disabled], [false, true])
  await press(box())
  assert.deepEqual([box().checked, turnOn().disabled], [true, false])
  await press(turnOn())
  assert.deepEqual([sent.length, sent[0].button, sent[0].values.confirmPublic], [1, 'turnOn', true])
  await show({ kind: 'public', count: 2, said: 'mark1' })
  assert.equal(box().checked, true)
  await show({ kind: 'public', count: 2, said: 'mark2' })
  assert.deepEqual([box().checked, turnOn().disabled], [false, true])
  await press(turnOn())
  assert.equal(sent.length, 1, 'nothing goes without a tick')
  await press(box())
  await press(turnOn())
  assert.equal(sent[1].values.confirmPublic, true)
  await press(box())
  assert.deepEqual([box().checked, turnOn().disabled], [false, true], 'a tick can be taken back')
})

test('a card with no cloud on its slates does not speak of one, and another question starts without a tick', async () => {
  await show({ kind: 'public', count: 2 })
  assert.match(document.body.textContent, /I understand anyone can read these slates in acme\/web/)
  await press(box())
  assert.equal(turnOn().disabled, false)
  await show({ kind: 'default_branch' })
  assert.deepEqual([box().checked, turnOn().disabled], [false, true])
})
