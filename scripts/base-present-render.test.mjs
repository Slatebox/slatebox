// The deck player's controls and swipe, rendered: BasePresent.jsx in jsdom with a real jotai store, an SVG deck of
// three steps that starts on the whole slate (the cover, -1). Previous on the first step goes back to the cover
// (Restart there went nowhere: fun audit 2026-12-14 P2-1), Restart shows only on the last step, the cover has no
// Previous at all, and a swipe across the stage steps the deck, never one that starts on a smart component's board.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
import './meteor-stubs.mjs'
import { React } from './jsx-render.mjs'
import { same } from './dom-assert.mjs'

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
const viewpoints = ['a', 'b', 'c'].map((id, k) => ({ nodeIds: [id], x: k * 300, y: 0, scale: 1, rotation: 0, duration: 3000, narrative: `Step ${k + 1}` }))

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

test('Space on a button reached with Tab presses that button alone; after a click it still plays the talk', async () => {
  const deck = await mount(0)
  const key = async (target, code) => {
    const event = new window.KeyboardEvent('keydown', { code, key: code === 'Space' ? ' ' : code, bubbles: true, cancelable: true })
    await act(async () => { target.dispatchEvent(event) })
    return event.defaultPrevented
  }
  const press = async (button) => {
    await act(async () => {
      button.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true }))
      button.focus()
      button.dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
    })
  }
  const tabTo = async (button) => { await key(document.activeElement ?? document.body, 'Tab'); await act(async () => { button.focus() }) }
  try {
    const next = deck.button('Next')
    await tabTo(next)
    assert.equal(await key(next, 'Space'), false, 'the button is left to the browser')
    assert.ok(deck.button('Play presentation'), 'nothing plays')
    assert.equal(deck.view(), 0)
    // pressed with the mouse while the keys had brought the focus there: the keys are the talk's again
    await press(next)
    assert.equal(deck.view(), 1)
    await key(next, 'ArrowLeft')
    assert.equal(deck.view(), 0)
    same(document.activeElement, next, 'the focus is still there')
    assert.equal(await key(next, 'Space'), true, 'at a later key too')
    assert.ok(deck.button('Pause presentation'))
    // the same key on the page itself
    assert.equal(await key(document.body, 'Space'), true)
    // on by Tab after a press: the keyboard's again
    const back = deck.button('Previous')
    await tabTo(back)
    assert.equal(await key(back, 'Space'), false)
    assert.ok(deck.button('Play presentation'))
  } finally { await deck.unmount() }
})

test('every button and link of the bar shows where the keyboard is, in the color of the bar\'s own icons', async () => {
  const deck = await mount(0)
  try {
    const css = deck.host.querySelector('style').textContent
    assert.match(css, /\.sb-presentation-controls :is\(button, a\):focus-visible \{ outline: 2px solid var\(--sb-bar-ink\)/)
    assert.equal(window.getComputedStyle(deck.host.querySelector('.sb-presentation-controls')).getPropertyValue('--sb-bar-ink').trim(), '#fff')
  } finally { await deck.unmount() }
})

test('with 3D turned on the bar has a color of its own on a published page, and its words, arrows and Play can be read on it; off, it is as it was', async () => {
  const was = process.env.SLATEBOX_3D
  process.env.SLATEBOX_3D = '0'
  const flat = await mount(0)
  try { assert.doesNotMatch(window.getComputedStyle(flat.host.querySelector('.sb-presentation-controls')).backgroundColor, /17, 21, 26/) } finally { await flat.unmount() }
  process.env.SLATEBOX_3D = '1'
  const deck = await mount(0)
  try {
    const bar = deck.host.querySelector('.sb-presentation-controls'), look = (el) => window.getComputedStyle(el)
    assert.match(look(bar).backgroundColor, /^rgba\(17, 21, 26, 0\.86\)$/)
    assert.equal(look(deck.button('Next')).color, 'rgb(255, 255, 255)')
    assert.deepEqual([look(deck.button('Play presentation')).backgroundColor, look(deck.button('Play presentation')).color], ['rgb(255, 255, 255)', 'rgb(17, 21, 26)'])
  } finally { await deck.unmount(); if (was === undefined) delete process.env.SLATEBOX_3D; else process.env.SLATEBOX_3D = was }
})

// ---- a presenter back in a live talk ----------------------------------------------------------------------------------

// a plan: it opens on its overview of the whole slate, then one step a note
const planned = [{ nodeIds: ['a', 'b', 'c'], x: 0, y: 0, scale: 1, rotation: 0, narrative: 'Everything' }, ...viewpoints]
/** The presenter of a live talk, as useLivePresentation.jsx mounts it: what the others are told, in order. `late`: the deck's steps come after the drawing. */
async function lead({ startAt, deck = planned, late = false, data = presentationData }) {
  const store = createStore()
  store.set(currentPresentation, (prev) => ({ ...prev, slateSVG: svg, presentationData: data, viewpoints: late ? [] : deck, currentView: -1, isPlaying: false, showNarrative: false, autoplayOnPublish: false }))
  const root = createRoot(document.getElementById('host'))
  const told = []
  await act(async () => {
    root.render(React.createElement(Provider, { store }, React.createElement(BasePresent, { containerRef: { current: null }, isEditable: true, startAt, onViewChange: (view) => told.push(view) })))
  })
  if (late) await act(async () => { store.set(currentPresentation, (prev) => ({ ...prev, viewpoints: deck })) })
  return { told, view: () => store.get(currentPresentation).currentView, press: (name) => act(async () => { document.querySelector(`#host button[aria-label="${name}"]`).click() }), close: () => act(async () => root.unmount()) }
}

for (const late of [false, true]) for (const step of [1, 2, 3]) test(`a presenter who reloads during a live talk goes on at step ${step}${late ? ', also when the steps come after the drawing' : ''}: nobody is taken to the start`, async () => {
  const talk = await lead({ startAt: step, late })
  try {
    assert.equal(talk.view(), step)
    assert.deepEqual(talk.told, [step])
    await talk.press('Previous')
    assert.equal(talk.view(), step - 1)
    assert.deepEqual(talk.told, [step, step - 1])
  } finally { await talk.close() }
})

test('a new live talk still begins at its opening, and so does one its presenter left there', async () => {
  for (const startAt of [undefined, -1, 0]) {
    const talk = await lead({ startAt })
    try {
      assert.equal(talk.view(), 0, `startAt ${startAt}`)
      assert.equal(talk.told.at(-1), 0)
      assert.ok(talk.told.every((view) => view < 1))
    } finally { await talk.close() }
  }
})

test('a presenter back at a step whose notes are gone: the nearest step before it, not the start', async () => {
  const talk = await lead({ startAt: 3, data: { nodes: presentationData.nodes.filter((note) => note.nodeId !== 'c') } })
  try {
    assert.equal(talk.view(), 2)
    assert.deepEqual(talk.told, [2])
  } finally { await talk.close() }
})
