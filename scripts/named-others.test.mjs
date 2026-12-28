// The Share window's list of people who open a slate by name though they are not in the team its owner is in now
// (web/app/imports/ui/components/slate/NamedOthers.jsx): the real component, under jsdom.
// Run: node --import ./scripts/one-engine.mjs --test scripts/named-others.test.mjs
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const { window: win } = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/a1', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'getComputedStyle']) Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
win.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.__paySheetTest = { settings: { public: {} } }

const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { default: NamedOthers, NAMED_OTHERS_WORDS: WORDS } = await import('../web/app/imports/ui/components/slate/NamedOthers.jsx')

test.after(() => win.close())

const people = [
  { _id: 'mo', profile: { firstName: 'Mo', lastName: 'Lane' }, onlyTakeOff: true },
  { _id: 'nn', profile: {}, onlyTakeOff: true },
]
async function mount(answer) {
  const levels = new Map([['mo', 'EDIT'], ['nn', 'READ']])
  const asked = []
  const at = win.document.body.appendChild(win.document.createElement('div'))
  const root = createRoot(at)
  const draw = () => act(async () => root.render(React.createElement(NamedOthers, {
    people, roleOf: (id) => levels.get(id) ?? null,
    onTakeOff: async (one) => { asked.push(one._id); if (answer) levels.set(one._id, 'NONE'); return answer },
  })))
  await draw()
  const press = async (label) => {
    const button = [...at.querySelectorAll('button')].find((one) => one.getAttribute('aria-label') === label)
    assert.ok(button !== undefined, `a button "${label}"`)
    await act(async () => { button.dispatchEvent(new win.MouseEvent('click', { bubbles: true })) })
    await draw()
  }
  return { asked, press, rows: () => [...at.querySelectorAll('li')].map((row) => row.querySelector('p').textContent), said: () => at.querySelector('[role=status]')?.textContent }
}

test('each person is listed with what they may do; taken off, they leave the list and it is said', async () => {
  const w = await mount(true)
  assert.deepEqual(w.rows(), ['Mo Lane (can edit)', `${WORDS.noName} (can view)`])
  await w.press(`${WORDS.takeOff} Mo Lane`)
  assert.deepEqual(w.asked, ['mo'])
  assert.deepEqual(w.rows(), [`${WORDS.noName} (can view)`])
  assert.equal(w.said(), 'Mo Lane no longer has access.')
  await w.press(`${WORDS.takeOff} ${WORDS.noName}`)
  assert.deepEqual(w.rows(), [])
  assert.equal(w.said(), `${WORDS.noName} no longer has access.`)
})

test('refused, they stay on the list and nothing is said to be done', async () => {
  const w = await mount(false)
  await w.press(`${WORDS.takeOff} Mo Lane`)
  assert.equal(w.rows().length, 2)
  assert.equal(w.said(), '')
})
