// Something the view makes room for (the cookie notice first of all) takes room only while it can be seen. An ad blocker
// hides the notice with a style sheet of its own: display:none leaves it in the page, 0 by 0 at 0,0, and a board kept
// clear of it with every note off the screen (2026-12-24). In a browser: scripts/hidden-notice.spec.mjs.
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { globSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { boxOnScreen, cookieNoticeBox, shownBox } from '../web/app/imports/api/client/shown-box.mjs'
import { DOCK_MOVE, HUDDLE_TOP_VAR } from '../web/app/imports/api/common/corner-dock.mjs'
import { huddleTop } from '../web/app/imports/api/client/huddle-top.mjs'
import { canvasReserve } from '../web/app/imports/api/client/canvas-reserve.mjs'
import { FOOT_ROW, wideBoardView } from '../web/app/imports/ui/components/workshop/wideBoardView.mjs'

const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height })
const NONE = rect(0, 0, 0, 0)
const win = { innerWidth: 1440, innerHeight: 900, getComputedStyle: (el) => ({ visibility: el.visibility || 'visible' }) }
const el = (box, more = {}) => ({ isConnected: true, getBoundingClientRect: () => box, ...more })

test('a box takes room only while it has a size and part of it is in the window', () => {
  assert.equal(boxOnScreen(rect(1100, 840, 300, 48), win), true)
  assert.equal(boxOnScreen(rect(-20, 840, 300, 48), win), true, 'partly in the window')
  for (const [why, box] of Object.entries({
    'display:none': NONE, 'no width': rect(10, 10, 0, 48), 'no height': rect(10, 10, 300, 0),
    left: rect(-9999, 840, 300, 48), above: rect(10, -60, 300, 48), right: rect(1440, 10, 300, 48), below: rect(10, 900, 300, 48), nothing: null,
  })) assert.equal(boxOnScreen(box, win), false, why)
})

test('visibility:hidden takes no room, unless the app itself hides it for a moment and keeps its place', () => {
  const box = rect(1100, 840, 300, 48)
  assert.equal(shownBox(el(box), { win }), box)
  assert.equal(shownBox(el(box, { visibility: 'hidden' }), { win }), null)
  assert.equal(shownBox(el(box, { visibility: 'collapse' }), { win }), null)
  assert.equal(shownBox(el(box, { visibility: 'hidden' }), { win, waiting: true }), box)
  assert.equal(shownBox(el(NONE), { win, waiting: true }), null, 'not displayed is no room, waiting or not')
  assert.equal(shownBox(el(box, { isConnected: false }), { win }), null)
  assert.equal(shownBox(null, { win }), null)
})

test('the docked parts the fit keeps clear of: only those that can be seen', () => {
  const before = globalThis.window
  globalThis.window = win
  const parts = [el(rect(16, 700, 300, 40)), el(NONE), el(rect(16, 700, 300, 40), { visibility: 'hidden' }), el(rect(-9999, 700, 300, 40))]
  const release = parts.map((part) => canvasReserve.add(part))
  try {
    assert.deepEqual(canvasReserve.boxes(), [rect(16, 700, 300, 40)])
  } finally {
    release.forEach((off) => off())
    if (before === undefined) delete globalThis.window; else globalThis.window = before
  }
})

// a team board of 1100 by 700 on the canvas of a 1440 by 900 window with Ask Slatebox open beside it
const BOARD = { box: { x: 40, y: 60, width: 1100, height: 700 }, width: 1096, height: 756, room: 24, here: rect(0, 64, 1096, 756) }
const onScreen = ({ region, scale }, { box, width, height }) => {
  const left = (box.x - region.x) * scale, top = (box.y - region.y) * scale
  return { left, top, right: left + box.width * scale, bottom: top + box.height * scale, whole: scale > 0 && left >= 0 && top >= 0 && left + box.width * scale <= width && top + box.height * scale <= height }
}

test('the first view of a board: whole and in the middle, with no notice, a hidden one or one it does not reach', () => {
  const alone = wideBoardView(BOARD), at = onScreen(alone, BOARD)
  assert.equal(at.whole, true)
  assert.equal(Math.round(at.left + at.right), BOARD.width, 'in the middle')
  assert.equal(Math.round(at.top + at.bottom), BOARD.height - FOOT_ROW, 'in the middle of what is left above the foot row')
  assert.deepEqual(wideBoardView({ ...BOARD, notice: shownBox(el(NONE), { win }) }), alone, 'hidden by an ad blocker')
  assert.deepEqual(wideBoardView({ ...BOARD, notice: rect(1100, 832, 300, 56) }), alone, 'under the canvas')
})

test('a notice that can be seen and lies over the board: the board keeps clear of it, as before', () => {
  const notice = rect(760, 740, 320, 56), view = wideBoardView({ ...BOARD, notice }), at = onScreen(view, BOARD)
  assert.equal(view.foot, BOARD.here.bottom - notice.top + 12)
  assert.equal(at.whole, true)
  assert.ok(at.bottom + BOARD.here.top <= notice.top)
})

test('no box, wherever it says it is, takes the whole canvas from the board', () => {
  for (const notice of [NONE, rect(0, 0, 1440, 900), rect(0, 70, 300, 48)]) {
    const view = wideBoardView({ ...BOARD, notice })
    assert.ok(view.scale > 0 && view.region.width > 0 && view.region.height > 0)
    assert.equal(onScreen(view, BOARD).whole, true)
  }
})

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
/** A page for the app's own components, the browser's globals pointed at it. */
function newPage() {
  const page = new JSDOM('<!doctype html><html><body><div id="host"></div></body></html>', { url: 'http://localhost/canvas/abc', pretendToBeVisual: true }).window
  for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'localStorage']) Object.defineProperty(globalThis, k, { value: page[k], configurable: true, writable: true })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  return page
}

test('the call tiles keep their top for the dock while they can be seen, and tell it only when something changed', () => {
  const page = newPage(), root = page.document.documentElement.style, tiles = page.document.getElementById('host')
  let box = rect(0, 640, 1100, 90), told = 0
  tiles.getBoundingClientRect = () => box
  page.innerHeight = 900
  page.addEventListener(DOCK_MOVE, () => { told += 1 })
  const place = huddleTop(tiles, page), kept = () => root.getPropertyValue(HUDDLE_TOP_VAR)
  place()
  assert.deepEqual([kept(), told], ['260px', 1])
  place()
  assert.equal(told, 1, 'nothing changed: the dock is left alone')
  box = NONE; place()
  assert.deepEqual([kept(), told], ['', 2], 'hidden, they take no room')
  box = rect(0, 640, 1100, 90); tiles.style.visibility = 'hidden'; place()
  assert.deepEqual([kept(), told], ['', 2], 'nor while they are only not to be seen')
  tiles.style.visibility = ''; box = rect(0, 600, 1100, 130); place()
  assert.deepEqual([kept(), told], ['300px', 3], 'and again where they come back')
})

test('the phone banner keeps room at the top while it can be seen, and none once it is hidden or closed', async (t) => {
  const page = newPage(), room = () => page.document.documentElement.style.getPropertyValue('--sb-phone-banner')
  page.innerWidth = 390; page.innerHeight = 844
  page.matchMedia = (query) => ({ matches: query === '(pointer: coarse)', media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
  let box = rect(8, 72, 374, 60), sized = null
  page.HTMLElement.prototype.getBoundingClientRect = () => box
  const before = globalThis.ResizeObserver
  globalThis.ResizeObserver = class { constructor(place) { sized = place } observe() {} disconnect() {} }
  globalThis.__paySheetTest = { settings: { public: {} }, userId: () => null, user: () => null }
  const React = (await import('app:react')).default, { act } = await import('app:react'), { createRoot } = await import('app:react-dom/client')
  const { Provider, createStore } = await import('app:jotai'), { MemoryRouter } = await import('../web/app/imports/ui/router.js')
  const { default: PhoneAppBanner } = await import('../web/app/imports/ui/components/PhoneAppBanner.jsx'), { phoneViewSlate } = await import('../web/app/imports/ui/jotai/atoms.js')
  const store = createStore(), h = React.createElement, root = createRoot(page.document.getElementById('host'))
  t.after(async () => { await act(async () => root.unmount()); globalThis.ResizeObserver = before })
  store.set(phoneViewSlate, { offerEdit: true })
  await act(async () => root.render(h(Provider, { store }, h(MemoryRouter, { initialEntries: ['/canvas/abc'] }, h(PhoneAppBanner)))))
  assert.equal(Boolean(page.document.querySelector('[data-testid="phone-app-banner"]')), true, 'the banner is up')
  assert.equal(room(), '68px')
  box = NONE; sized()
  assert.equal(room(), '', 'hidden by an ad blocker')
  box = rect(8, 72, 374, 60); sized()
  assert.equal(room(), '68px')
  await act(async () => page.document.querySelector('[aria-label="Dismiss"]').click())
  assert.equal(room(), '', 'closed')
})

test('the notice says when it is hidden by someone else, and the pages then keep no room for it', async (t) => {
  const page = newPage()
  let box = rect(700, 700, 300, 48), told = null
  page.HTMLElement.prototype.getBoundingClientRect = () => box
  globalThis.IntersectionObserver = class { constructor(look) { told = () => act(async () => look()) } observe() {} disconnect() {} }
  const React = (await import('app:react')).default, { act } = await import('app:react'), { createRoot } = await import('app:react-dom/client')
  const { default: CookieNotice } = await import('../web/app/imports/ui/components/CookieNotice.jsx')
  const { bottomWanting, wantBottomTurn } = await import('../web/app/imports/api/client/bottom-popups.mjs')
  const root = createRoot(page.document.getElementById('host'))
  t.after(() => act(async () => root.unmount())) // its timer would keep the run alive after a failure
  await act(async () => root.render(React.createElement(CookieNotice)))
  const notice = page.document.querySelector('[data-cookie-notice]'), unseen = () => notice.hasAttribute('data-cookie-unseen')
  const kept = () => [page.document.cookie, page.localStorage.getItem('sb-cookie-notice')]
  await told()
  assert.equal(unseen(), false, 'shown')
  assert.deepEqual(bottomWanting(), ['cookie'], 'and it holds the foot of the screen')
  assert.equal(cookieNoticeBox(page.document), box)
  const shown = box, hide = (css) => { notice.style.cssText = css }
  for (const [how, off] of Object.entries({
    'display:none': () => { box = NONE }, 'height 0, its border left': () => { box = rect(700, 700, 300, 2) },
    'visibility:hidden': () => hide('visibility:hidden'), 'opacity:0': () => hide('opacity:0'),
  })) {
    off(); await told()
    assert.equal(unseen(), true, how)
    assert.equal(cookieNoticeBox(page.document), null, how)
    assert.deepEqual(bottomWanting(), [], how + ': it holds no turn')
    assert.deepEqual(kept(), ['', null], how + ' is no answer: nothing is kept')
    box = shown; hide(''); await told()
    assert.equal(unseen(), false, 'shown again after ' + how)
    assert.deepEqual(bottomWanting(), ['cookie'], 'and first in line again')
  }
  let release
  await act(async () => { release = wantBottomTurn('saveCard') })
  assert.equal(notice.hasAttribute('data-cookie-waiting'), true)
  await told()
  // waiting behind a popup it is out of the page and its room goes back to the canvas; that is not taken for hidden
  assert.equal(unseen(), false, 'waiting for its turn, it is not taken for hidden')
  assert.deepEqual([notice.classList.contains('sb-cookie'), cookieNoticeBox(page.document)], [false, null], 'and it keeps no room')
  assert.ok(bottomWanting().includes('cookie'), 'it still wants its turn')
  await act(async () => { release() })
  await told()
  // the popup gone, it is back
  assert.deepEqual([unseen(), notice.hasAttribute('data-cookie-waiting'), notice.classList.contains('sb-cookie')], [false, false, true], 'shown once the popup closes')
  assert.equal(cookieNoticeBox(page.document), box)
  assert.deepEqual(bottomWanting(), ['cookie'])
  // hidden by someone else first, then behind a save card: it is still hidden, and wants no turn after the card
  hide('visibility:hidden'); await told()
  await act(async () => { release = wantBottomTurn('saveCard') })
  await told()
  assert.deepEqual([unseen(), bottomWanting()], [true, ['saveCard']], 'found hidden before, it stays so while it waits')
  await act(async () => { release() })
  hide(''); await told()
  assert.deepEqual([unseen(), bottomWanting()], [false, ['cookie']])
  await act(async () => page.document.getElementById('rcc-confirm-button').click())
  assert.deepEqual([kept(), bottomWanting()], [['CookieConsent=true', 'answered'], []], 'Got it is the answer: kept, and the turn is free')
})

test('the notice is only read to lay the page out: nothing starts because it is answered, or because it is hidden', () => {
  const app = new URL('../web/app/', import.meta.url)
  const readers = globSync('{imports,client,server}/**/*.{js,jsx,mjs}', { cwd: app })
    .filter((file) => /cookieNoticeAnswered|answerCookieNotice|COOKIE_NOTICE_(?:COOKIE|KEY)|CookieConsent=|sb-cookie-notice|data-cookie-unseen/.test(readFileSync(new URL(file, app), 'utf8'))).sort()
  // Someone who adds a reader here: what needs a yes starts on cookieNoticeAnswered() alone, never on the notice being
  // out of sight (cookieNoticeBox, data-cookie-unseen).
  // (browser-storage.mjs only names the key in its list of what this browser keeps: plain data, it reads nothing)
  assert.deepEqual(readers, [
    'imports/api/common/browser-storage.mjs',
    'imports/api/common/cookie-notice.mjs', 'imports/ui/components/CookieNotice.jsx',
    'server/first-load/arch-bar-shell.mjs', 'server/first-load/canvas-shell.mjs',
  ])
})
