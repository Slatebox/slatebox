// Compare looks, and the Keep and Discard of a look that was placed, as the page draws them: the real components under
// jsdom, the real compiler; the engine's canvas is a stand-in that says what it was given to draw.
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { createRequire, registerHooks } from 'node:module'
import { none } from './dom-assert.mjs'

const drawn = globalThis.__drawn = []
const suggested = globalThis.__suggested = { actions: [] }
const code = (source) => ({ url: `data:text/javascript,${encodeURIComponent(source)}`, format: 'module', shortCircuit: true })
registerHooks({ resolve: (spec, context, next) => (spec === 'slateboxjs'
  ? code('export const Slatebox = { slate: class { constructor(o) { this.o = o; this.controller = { scaleToFitAndCenter() {} } } async init() { return this } async loadJSON(json) { await new Promise((r) => setTimeout(r, globalThis.__drawn.slow ? 30 : 1)); globalThis.__drawn.push([this.o.container, JSON.parse(json)]) } destroy() {} } }')
  : /stickyShape$/.test(spec) ? code('')
  : /AgentPresenceListener$/.test(spec) ? code('export const useAgentSuggestions = () => globalThis.__suggested; export const decideSuggestions = async () => {}; export const revealSuggestion = () => {}; export const NOTE_NOT_THERE = ""; export const agentControlsAtom = globalThis.__controls; export const putAgentWords = () => true')
    : next(spec, context)) })

const { JSDOM } = createRequire(new URL('../web/app/package.json', import.meta.url))('jsdom')
const { window: win } = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/a1', pretendToBeVisual: true })
win.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
const sizes = []
win.ResizeObserver = class { constructor(fn) { sizes.push(fn) } observe() {} unobserve() {} disconnect() {} }
for (const k of ['window', 'document', 'navigator', 'localStorage', 'Event', 'CustomEvent', 'HTMLElement', 'Element', 'Node', 'DocumentFragment', 'MutationObserver', 'ResizeObserver', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame'])
  Object.defineProperty(globalThis, k, { value: k === 'window' ? win : k === 'getComputedStyle' ? win.getComputedStyle.bind(win) : win[k], configurable: true, writable: true })
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
globalThis.__controls = (await import('app:jotai')).atom(true) // this person may change the slate
const { default: InfographicLooks } = await import('../web/app/imports/ui/components/infographics/InfographicLooks.jsx')
const { default: SuggestionChoice } = await import('../web/app/imports/ui/components/SuggestionChoice.jsx')
test.after(() => win.close())

const settle = () => act(async () => { for (let i = 0; i < 40; i++) await new Promise((resolve) => { setTimeout(resolve, 5) }) })
const mount = async (t, element) => {
  const at = win.document.body.appendChild(win.document.createElement('div')), root = createRoot(at)
  t.after(async () => { await act(async () => root.unmount()); at.remove() })
  const draw = (one) => act(async () => root.render(one))
  await draw(element)
  await settle()
  return { at, draw }
}
const press = async (find) => { const button = [...win.document.querySelectorAll('button')].find(find); assert.ok(button); await act(async () => button.click()) }
const PICKER = {
  planId: 'plan1', shareId: 's1', frame: 'portrait', placing: 'Placing a look is charged like a finished infographic, whether you keep it or discard it.',
  looks: ['editorial', 'bold-navy', 'friendly'].map((styleId, i) => ({ variantId: `v${i + 1}`, styleId, layout: 'stack', fixes: [] })),
  content: { v: 1, lang: 'en', title: 'From cherry to cup', kicker: 'Coffee', keyMessage: 'How it is made', facts: [], sections: [
    { id: 'hero', kind: 'hero', data: { concept: 'coffee', mode: 'vector' } },
    { id: 's', kind: 'process', heading: 'Steps', data: { steps: [{ label: 'Pick' }, { label: 'Wash' }, { label: 'Roast' }] } }] },
}
/** The page each look shows now, width over height: its largest note. */
const pages = () => { const last = new Map(drawn); return [...last.values()].map(({ nodes }) => { const { width, height } = nodes.map((n) => n.options).sort((a, b) => b.width * b.height - a.width * a.height)[0]; return width / height }) }

test('Compare looks says what placing one uses before it is placed, and nothing once the preview was charged', async (t) => {
  const { draw } = await mount(t, React.createElement(InfographicLooks, { picker: PICKER }))
  await press((b) => b.hasAttribute('data-compare-looks'))
  const line = win.document.querySelector('[data-placing-look]')
  assert.equal(line?.textContent, PICKER.placing)
  const use = win.document.querySelector('[data-use-look]')
  assert.ok(line.compareDocumentPosition(use) & win.Node.DOCUMENT_POSITION_FOLLOWING, 'above the first Use this one')
  await draw(React.createElement(InfographicLooks, { picker: PICKER, charged: true }))
  none(win.document.querySelector('[data-placing-look]'))
  await draw(React.createElement(InfographicLooks, { picker: { ...PICKER, placing: '' } }))
  none(win.document.querySelector('[data-placing-look]'))
  await settle()
})

test('Widescreen draws the widescreen page of every look, also when it is chosen while the one before is still being drawn', async (t) => {
  drawn.length = 0
  await mount(t, React.createElement(InfographicLooks, { picker: PICKER }))
  await press((b) => b.hasAttribute('data-compare-looks'))
  await settle()
  assert.equal(pages().length, 3)
  for (const ratio of pages()) assert.ok(ratio < 1, `portrait: ${ratio}`)
  drawn.slow = true
  await press((b) => /^Widescreen/.test(b.textContent.trim()))
  await press((b) => /^Portrait post/.test(b.textContent.trim()))
  await press((b) => /^Widescreen/.test(b.textContent.trim()))
  await settle()
  await settle()
  assert.equal(pages().length, 3)
  for (const ratio of pages()) assert.ok(ratio > 1.7, `widescreen: ${ratio}`)
})

test('Keep and Discard of a look that was placed are scrolled into sight, and stay so as the panel settles', async (t) => {
  suggested.actions = [{ actionId: 'a1', items: [{ id: 'i', kind: 'add', state: 'pending', nodeId: 'n', node: { options: { id: 'n' } } }] }]
  const Page = ({ after = false }) => React.createElement('div', { 'data-conversation-history': '', ref: (el) => { if (el && !el.sized) { el.sized = true; Object.defineProperties(el, { scrollHeight: { value: 900 }, clientHeight: { get: () => el.high ?? 200 } }) } } },
    React.createElement('ul', null, React.createElement('li', null, React.createElement(SuggestionChoice, { shareId: 's1', actionId: 'a1' })), after && React.createElement('li', null, 'Something said after it')))
  const { at } = await mount(t, React.createElement(Page))
  const area = at.querySelector('[data-conversation-history]')
  assert.ok(area.querySelector('[data-suggestion-keep]') && area.querySelector('[data-suggestion-discard]'))
  assert.equal(area.scrollTop, 900)
  // someone who said something after it is left where they are
  const later = await mount(t, React.createElement(Page, { after: true }))
  assert.equal(later.at.querySelector('[data-conversation-history]').scrollTop, 0)
})
