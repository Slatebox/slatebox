// The deck player's controls and swipe, rendered: BasePresent.jsx in jsdom with a real jotai store, an SVG deck of
// three steps that starts on the whole slate (the cover, -1). Previous on the first step goes back to the cover
// (Restart there went nowhere: fun audit 2026-12-14 P2-1), Restart shows only on the last step, the cover has no
// Previous at all, and a swipe across the stage steps the deck, never one that starts on a smart component's board.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
import './meteor-stubs.mjs'
import { React } from './jsx-render.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = appRequire('jsdom')
const dom = new JSDOM('<!doctype html><div id="host" style="position:relative;width:390px;height:844px"></div>', { pretendToBeVisual: true, url: 'http://localhost/' })
const own = ['window', 'document', 'navigator', 'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle', 'getSelection']
const keys = [...own, ...Object.getOwnPropertyNames(dom.window).filter((k) => /^[A-Z]/.test(k) && !(k in globalThis))]
for (const k of keys) Object.defineProperty(globalThis, k, { value: k === 'window' ? dom.window : dom.window[k], configurable: true, writable: true })

const { default: BasePresent } = await import('../web/app/imports/ui/components/presentations/BasePresent.jsx')
const { currentPresentation } = await import('../web/app/imports/ui/jotai/atoms.js')
const { Provider, createStore } = appRequire('jotai')
const { createRoot } = appRequire('react-dom/client')
const { act } = appRequire('react')

// three notes in a row, one step each; a smart component's board drawn in the slate (its chip is dragged)
const box = (x) => ({ x, y: 0, width: 200, height: 100 })
const presentationData = { nodes: ['a', 'b', 'c'].map((id, k) => ({ nodeId: id, metrics: { bbox: box(k * 300), rotation: 0 } })) }
const svg = '<svg width="1000" height="200"><g data-node-id="a"><rect/></g><g data-node-id="b"><rect/></g><g data-node-id="c" data-board-scope="main"><g data-governed="movable"><rect class="chip"/></g></g></svg>'
const viewpoints = ['a', 'b', 'c'].map((id, k) => ({ nodeIds: [id], x: k * 300, y: 0, scale: 1, rotation: 0, narrative: `Step ${k + 1}` }))

async function mount(currentView) {
  const store = createStore()
  store.set(currentPresentation, (prev) => ({ ...prev, slateSVG: svg, presentationData, viewpoints, currentView, isPlaying: false, showNarrative: false }))
  const host = document.getElementById('host')
  const root = createRoot(host)
  const containerRef = { current: null }
  await act(async () => {
    root.render(React.createElement(Provider, { store }, React.createElement(BasePresent, { containerRef, isEditable: true })))
  })
  const view = () => store.get(currentPresentation).currentView
  const button = (name) => host.querySelector(`button[aria-label="${name}"]`)
  const touch = async (target, type, x, y) => {
    const event = new window.Event(type, { bubbles: true, cancelable: true })
    Object.defineProperty(event, type === 'touchend' ? 'changedTouches' : 'touches', { value: [{ clientX: x, clientY: y }] })
    await act(async () => { target.dispatchEvent(event) })
  }
  const swipe = async (target, from, to) => { await touch(target, 'touchstart', ...from); await touch(containerRef.current, 'touchend', ...to) }
  const press = async (name) => { await act(async () => { button(name).click() }) }
  return { host, root, store, view, button, swipe, press, stage: () => containerRef.current, svgPart: (selector) => containerRef.current.querySelector(selector), unmount: () => act(async () => root.unmount()) }
}

test('the first step has Previous (back to the cover), never Restart; the cover has no Previous', async () => {
  const deck = await mount(0)
  try {
    assert.ok(deck.button('Previous'), 'Previous on step 1')
    assert.equal(deck.button('Restart'), null, 'no Restart on step 1: it went back to the step already shown')
    assert.ok(deck.button('Next'))
    assert.equal(deck.button('Previous').disabled, false, 'never a dead, disabled Previous')
    await deck.press('Previous')
    assert.equal(deck.view(), -1, 'Previous on step 1 shows the cover')
    assert.equal(deck.button('Previous'), null, 'nothing before the cover: no Previous there')
    assert.ok(deck.button('Next'))
    await deck.press('Next')
    assert.equal(deck.view(), 0)
  } finally { await deck.unmount() }
})

test('Restart shows only on the last step, in Next\'s place', async () => {
  const deck = await mount(1)
  try {
    assert.equal(deck.button('Restart'), null)
    await deck.press('Next')
    assert.equal(deck.view(), 2)
    assert.ok(deck.button('Restart'), 'Restart on the last step')
    assert.equal(deck.button('Next'), null)
    assert.ok(deck.button('Previous'))
    await deck.press('Restart')
    assert.equal(deck.view(), -1, 'Restart goes back to the cover')
  } finally { await deck.unmount() }
})

test('a deck that gets shorter under its last step goes to the last step it has now, and counts from there', async () => {
  const deck = await mount(2)
  const count = () => deck.host.querySelector('.sb-presentation-steps').textContent
  try {
    assert.equal(count(), '3 / 3')
    const shorter = (n) => act(async () => { deck.store.set(currentPresentation, (prev) => ({ ...prev, viewpoints: viewpoints.slice(0, n) })) })
    await shorter(2)
    assert.equal(deck.view(), 1)
    assert.equal(count(), '2 / 2')
    await deck.press('Previous')
    assert.equal(deck.view(), 0, 'and Previous goes on from there')
    await shorter(1)
    assert.equal(deck.view(), 0, 'a step the deck still has stays')
  } finally { await deck.unmount() }
})

test('a swipe on the stage steps the deck: left is next, right is previous; short, steep or on a board is not', async () => {
  const deck = await mount(0)
  try {
    const note = deck.svgPart('g[data-node-id="a"] rect')
    await deck.swipe(note, [300, 400], [200, 410])
    assert.equal(deck.view(), 1, 'a swipe to the left moves on')
    await deck.swipe(note, [100, 400], [200, 395])
    assert.equal(deck.view(), 0, 'a swipe to the right goes back')
    await deck.swipe(note, [300, 400], [250, 400])
    assert.equal(deck.view(), 0, '50px across is not a swipe')
    await deck.swipe(note, [300, 400], [150, 445])
    assert.equal(deck.view(), 0, 'a swipe 45px down is a scroll, not a step')
    // a chip dragged on a smart component's board (and the board itself) keeps its gesture
    await deck.swipe(deck.svgPart('rect.chip'), [300, 400], [150, 400])
    assert.equal(deck.view(), 0, 'a drag that starts on a board chip is not a swipe')
    await deck.swipe(deck.svgPart('g[data-node-id="c"]'), [300, 400], [150, 400])
    assert.equal(deck.view(), 0, 'a drag that starts on the board is not a swipe')
  } finally { await deck.unmount() }
})

test('Firefox gets every svg flat, after the rule that gives them a 3D style: with it, it drew no note of a playing deck', async () => {
  const deck = await mount(0)
  try {
    const sheet = [...document.querySelectorAll('style')].map((style) => style.textContent).find((text) => text.includes('sb-presentation-camera'))
    const flat = sheet.search(/@supports \(-moz-appearance: none\) \{ svg \{ transform-style: flat; \} \}/)
    assert.ok(flat > 0, 'the rule for Firefox is there')
    assert.ok(flat > sheet.lastIndexOf('preserve-3d'), 'and it comes last, so it wins')
  } finally { await deck.unmount() }
})
