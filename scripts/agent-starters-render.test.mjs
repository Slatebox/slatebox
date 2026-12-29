// Agent starters, rendered: the app's own AgentStarters, React and MUI under jsdom. Whether they are due is read from the
// page (Slatebox Live's bar) and the browser's storage while drawing, so it can first come true in a draw React drops.
// An effect on [due] was lost then, and the starters with it (common/useOnceDrawn.js; the save card's fault, 2026-12-24).
// Run: node --test scripts/agent-starters-render.test.mjs
import './pay-sheet-render-hooks.mjs'
import { createRequire } from 'node:module'
import test from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { same } from './dom-assert.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/share1', pretendToBeVisual: true })
const win = dom.window
for (const k of ['window', 'document', 'navigator', 'location', 'history', 'localStorage', 'sessionStorage', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'MutationObserver', 'CustomEvent', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
win.matchMedia = (query) => ({ matches: /min-width/.test(query), media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia
globalThis.__paySheetTest = {
  settings: { public: {} }, userId: () => 'g1', user: () => ({ _id: 'g1', isAnonymous: true }), subscribe: () => ({ ready: () => true }), watch: () => () => {},
  call: async () => null,
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const React = (await import('app:react')).default
const { act, useLayoutEffect } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { createStore, Provider } = await import('app:jotai')
const { default: AgentStarters } = await import('../web/app/imports/ui/components/AgentStarters.jsx')
const h = React.createElement
const slate = { routeKey: 'share1', shareId: 'share1', userId: 'g1', options: { name: 'Launch plan' }, nodes: ['Write the copy', 'Book the room', 'Invite the team'].map((text, i) => ({ options: { id: 'n' + i, text } })) }

// The listening bar goes just after the starters' first draw, before anything else draws: the draws that follow at once
// are those of their atoms, whose values did not change (React drops them).
function BarGoes() {
  useLayoutEffect(() => { document.querySelector('[data-live-bar]')?.remove() }, [])
  return null
}

for (const listening of [false, true]) test(`the starters come on a guest's filled slate${listening ? ', also when Slatebox Live\'s bar goes just after they were first drawn' : ''}`, async () => {
  localStorage.clear()
  if (listening) document.body.insertAdjacentHTML('beforeend', '<div data-live-bar></div>')
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  try {
    await act(async () => { root.render(h(Provider, { store: createStore() }, h(AgentStarters, { shareId: 'share1', slate, available: true }), h(BarGoes))) })
    same(document.querySelector('[data-live-bar]'), null)
    await act(async () => { win.dispatchEvent(new win.Event('resize')) })
    await act(async () => { win.dispatchEvent(new win.Event('resize')) })
    assert.ok(document.querySelector('[data-agent-starters="chip"]'), 'the card is there')
  } finally { await act(async () => root.unmount()); host.remove() } // (it looks again by an interval)
})

test('never on a phone, held upright or on its side; on a small window with a mouse they come', async () => {
  const was = { matchMedia: win.matchMedia, width: win.innerWidth, height: win.innerHeight }
  const comes = async ([width, height], coarse) => {
    localStorage.clear()
    const holds = (query) => /coarse/.test(query) ? coarse : /max-width: (\d+)px/.test(query) ? width <= Number(/max-width: (\d+)px/.exec(query)[1]) : width >= Number(/min-width: (\d+)px/.exec(query)?.[1] ?? Infinity)
    Object.assign(win, { innerWidth: width, innerHeight: height, matchMedia: (query) => ({ ...was.matchMedia(query), matches: holds(query) }) })
    globalThis.matchMedia = win.matchMedia
    const host = document.body.appendChild(document.createElement('div')), root = createRoot(host)
    try {
      await act(async () => { root.render(h(Provider, { store: createStore() }, h(AgentStarters, { shareId: 'share1', slate, available: true }))) })
      await act(async () => { win.dispatchEvent(new win.Event('resize')) })
      return Boolean(document.querySelector('[data-agent-starters]'))
    } finally { await act(async () => root.unmount()); host.remove() }
  }
  try {
    for (const size of [[390, 844], [844, 390], [667, 375]]) assert.equal(await comes(size, true), false, `a phone, ${size}`)
    assert.equal(await comes([844, 390], false), true, 'a low window with a mouse')
    assert.equal(await comes([820, 1180], true), true, 'a tablet')
  } finally { Object.assign(win, { innerWidth: was.width, innerHeight: was.height, matchMedia: was.matchMedia }); globalThis.matchMedia = was.matchMedia; win.dispatchEvent(new win.Event('resize')) }
})
