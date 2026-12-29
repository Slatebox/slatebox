// The guest save card on a phone, rendered (phone-save-card, 2026-12-17: the full card was 312x305 at 390x844, 29% of
// the screen, over the canvas the guest had just made). The app's own JSX, React and MUI under jsdom: one short line, the
// one-step save and a small More ways, an X; focus order and labels; X, Escape and a swipe down put it away; a tap or a
// short or sideways drag does not; the same handlers as the wide card (so the funnel counts stay the same).
// Run: node --test scripts/save-card-phone-render.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { none } from './dom-assert.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/share1', pretendToBeVisual: true })
const win = dom.window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent', 'KeyboardEvent']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia
globalThis.__paySheetTest = { settings: { public: {} }, userId: () => null, user: () => null, subscribe: () => ({ ready: () => true }), watch: () => () => {}, call: async () => null }

const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { act } = await import('app:react')
const { default: SaveCardPhone } = await import('../web/app/imports/ui/components/SaveCardPhone.jsx')
const { PHONE_CARD_MAX_SHARE, PHONE_TARGET_PX, SWIPE_DISMISS_PX, swipeDismisses, noteInHand, NOTE_REACH_PX, saveCardWords } =
  await import('../web/app/imports/api/common/guest-save.mjs')
const h = React.createElement
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

async function mount(node) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  await act(async () => { root.render(node) })
  return { host, rerender: async (next) => act(async () => { root.render(next) }), done: async () => { await act(async () => root.unmount()); host.remove() } }
}
const click = async (el) => {
  assert.ok(el, 'a control to press')
  await act(async () => { el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true })) })
}
// a finger on the card: down at one point, moved through the others, up at the last (React reads clientX/Y, pointerId)
const finger = async (el, points) => {
  const fire = (type, [x, y]) => {
    const event = new win.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 })
    Object.defineProperty(event, 'pointerId', { value: 7 })
    Object.defineProperty(event, 'pointerType', { value: 'touch' })
    el.dispatchEvent(event)
  }
  await act(async () => { fire('pointerdown', points[0]) })
  for (const point of points.slice(1)) await act(async () => { fire('pointermove', point) })
  await act(async () => { fire('pointerup', points[points.length - 1]) })
}
const calls = () => {
  const log = []
  const fn = (name) => () => log.push(name)
  return { log, onGoogle: fn('google'), onPasskey: fn('passkey'), onMore: fn('more'), onDismiss: fn('dismiss'), onTouch: fn('touch') }
}
const words = saveCardWords({ reason: 'edit', name: 'Launch plan', phone: true })
const DATA = { 'data-guest-save-nudge': '', 'data-guest-save-moment': 'save-after-edit', 'data-guest-save-reason': 'edit', 'data-guest-save-one-click': '' }
const focusables = (root) => [...root.querySelectorAll('button, a[href], input, textarea, select, [tabindex]:not([tabindex="-1"])')]
  .filter((el) => !el.disabled)

test('Google here: one short line, Continue with Google, a small More ways and an X; the longer words for screen readers only', async () => {
  const c = calls()
  const { host, done } = await mount(h(SaveCardPhone, { title: words.title, body: words.body, google: true, passkey: true, armed: true, data: DATA, ...c }))
  const card = host.querySelector('[data-guest-save-phone]')
  assert.ok(card, 'the phone card')
  assert.equal(card.getAttribute('role'), 'region')
  assert.equal(card.getAttribute('aria-label'), 'Keep “Launch plan”')
  // the wide card's data- attributes ride along (the walks and specs read them)
  for (const [name, value] of Object.entries(DATA)) assert.equal(card.getAttribute(name), value, name)
  assert.equal(card.querySelector('[data-guest-save-line]').textContent, 'Keep “Launch plan”', 'one short line: the slate\'s name')
  // the body is the region's description, not a second paragraph on screen
  const described = document.getElementById(card.getAttribute('aria-describedby'))
  assert.ok(described && card.contains(described))
  assert.match(described.textContent, /Your changes live in this browser only\. Save to open this slate on your laptop and invite your team\. Free\./)
  none(card.querySelector('[data-guest-save-footnote]'), 'no footnote line on a phone')
  // Google, not both one-step buttons: a passkey is one of More ways here
  none(card.querySelector('[data-guest-save-passkey]'))
  // focus order: the save, More ways, then the X (last, though drawn in the top corner)
  const order = focusables(card)
  assert.deepEqual(order.map((el) => el.getAttribute('aria-label') || el.textContent.trim()), ['Continue with Google', 'More ways', 'Not now'])
  assert.ok(order[0].hasAttribute('data-guest-save-google'))
  assert.ok(order[1].hasAttribute('data-guest-save-nudge-save'))
  assert.ok(order[2].hasAttribute('data-guest-save-nudge-later'))
  await click(order[0]); await click(order[1]); await click(order[2])
  assert.deepEqual(c.log, ['google', 'more', 'dismiss'])
  await done()
})

test('Escape and a swipe down put it away; a tap, a short drag and a sideways drag do not', async () => {
  const c = calls()
  const { host, done } = await mount(h(SaveCardPhone, { title: words.title, body: words.body, google: true, armed: true, data: DATA, ...c }))
  const card = host.querySelector('[data-guest-save-phone]')
  await act(async () => { card.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
  assert.deepEqual(c.log, ['dismiss'])
  c.log.length = 0
  // a short drag springs back, and the card is where it was
  await finger(card, [[100, 40], [100, 60], [100, 40 + SWIPE_DISMISS_PX - 10]])
  assert.deepEqual(c.log, [])
  assert.equal(card.style.transform, '', 'back in place')
  // sideways: left alone
  await finger(card, [[100, 40], [180, 50], [200, 60]])
  assert.deepEqual(c.log, [])
  // it follows the finger down while dragged
  const event = (type, y) => { const e = new win.MouseEvent(type, { bubbles: true, clientX: 100, clientY: y, button: 0 }); Object.defineProperty(e, 'pointerId', { value: 9 }); return e }
  await act(async () => { card.dispatchEvent(event('pointerdown', 40)) })
  await act(async () => { card.dispatchEvent(event('pointermove', 70)) })
  assert.equal(card.style.transform, 'translateY(30px)')
  await act(async () => { card.dispatchEvent(event('pointercancel', 70)) })
  assert.equal(card.style.transform, '')
  // a swipe down from the Google button: put away, and the click that ends it is not a press of Google
  const google = card.querySelector('[data-guest-save-google]')
  await finger(google, [[100, 40], [102, 70], [104, 40 + SWIPE_DISMISS_PX + 20]])
  // a touch's click can come a task or more after the finger lifts: still the swipe's, not a press
  await new Promise((r) => setTimeout(r, 20))
  await click(google)
  assert.deepEqual(c.log, ['dismiss'], 'dismissed once, Google never pressed')
  // a plain tap still presses
  await new Promise((r) => setTimeout(r, 5))
  await finger(google, [[100, 40], [101, 41]])
  await click(google)
  assert.deepEqual(c.log, ['dismiss', 'google'])
  await done()
})

test('no Google: Save with a passkey opens its email step in place; neither way: Save your work, with no second More ways', async () => {
  const c = calls()
  const form = h('form', { 'data-guest-save-passkey-form': '' }, h('input', { type: 'email', 'aria-label': 'Email for your account' }))
  const { host, rerender, done } = await mount(h(SaveCardPhone, { title: words.title, body: words.body, passkey: true, armed: true, form, ...c }))
  none(host.querySelector('[data-guest-save-google]'))
  await click(host.querySelector('[data-guest-save-passkey]'))
  assert.deepEqual(c.log, ['passkey'])
  await rerender(h(SaveCardPhone, { title: words.title, body: words.body, passkey: true, asking: true, armed: true, form, error: 'That did not work.', ...c }))
  none(host.querySelector('[data-guest-save-passkey]'), 'the button gives way to its form')
  assert.ok(host.querySelector('[data-guest-save-passkey-form]'))
  assert.equal(host.querySelector('[role="alert"]').textContent, 'That did not work.')
  // focus order with the form open: More ways, the email, then the X
  assert.deepEqual(focusables(host).map((el) => el.getAttribute('aria-label') || el.textContent.trim()), ['More ways', 'Email for your account', 'Not now'])
  await rerender(h(SaveCardPhone, { title: 'Keep this slate', body: words.body, armed: true, ...c }))
  const saves = host.querySelectorAll('[data-guest-save-nudge-save]')
  assert.equal(saves.length, 1)
  assert.equal(saves[0].textContent, 'Save your work')
  await done()
})

test('not armed yet: no press lands as it slides in (pointer-events none until armed)', async () => {
  const c = calls()
  const { host, rerender, done } = await mount(h(SaveCardPhone, { title: words.title, body: words.body, google: true, armed: false, ...c }))
  const style = (el) => win.getComputedStyle(el)
  assert.equal(style(host.querySelector('[data-guest-save-phone]')).pointerEvents, 'none')
  await rerender(h(SaveCardPhone, { title: words.title, body: words.body, google: true, armed: true, ...c }))
  assert.equal(style(host.querySelector('[data-guest-save-phone]')).pointerEvents, 'auto')
  await done()
})

test('a finger\'s size for every control, a single line, the slide in kept still for reduced motion (source)', async () => {
  assert.equal(PHONE_TARGET_PX, 44)
  assert.equal(PHONE_CARD_MAX_SHARE, 0.12)
  const src = read('web/app/imports/ui/components/SaveCardPhone.jsx')
  assert.match(src, /const target = \{ minHeight: PHONE_TARGET_PX, minWidth: PHONE_TARGET_PX \}/)
  assert.match(src, /const primary = \{ \.\.\.target,/)
  assert.match(src, /sx=\{\{ \.\.\.target, flex: 'none'/, 'More ways is a 44px target too')
  assert.match(src, /width: PHONE_TARGET_PX, height: PHONE_TARGET_PX/, 'the X is 44 by 44')
  assert.match(src, /lineHeight: '24px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'/)
  assert.match(src, /'@media \(prefers-reduced-motion: reduce\)': \{ animation: 'none' \}/)
  // drawn by the shared card primitive (owner 2026-12-17 "ensure all cards are well balanced"): its phone variant
  assert.match(src, /<BalancedCard variant="tight"/)
  const card = read('web/app/imports/ui/components/cards/BalancedCard.jsx')
  assert.match(card, /pr: onClose \? `\$\{TAP - CARD\.tightX\}px` : 0/, 'the title line leaves the X its room')
  // its height at most: padding 8 + line 24 + gap 4 + buttons 44 + padding 8 (+ the border) is under 12% of a 780px phone
  const { CARD, TAP } = await import('../web/app/imports/api/common/card-tokens.mjs')
  assert.equal(TAP, PHONE_TARGET_PX)
  assert.ok(CARD.tightY + CARD.tightLine + CARD.tightGap + PHONE_TARGET_PX + CARD.tightY + 2 <= Math.floor(780 * PHONE_CARD_MAX_SHARE))
  assert.doesNotMatch(src, /<Dialog|Backdrop|Modal/)
})

test('swipeDismisses: far enough and mostly down', () => {
  assert.equal(SWIPE_DISMISS_PX, 48)
  assert.equal(swipeDismisses({ dx: 0, dy: 48 }), true)
  assert.equal(swipeDismisses({ dx: 20, dy: 60 }), true)
  assert.equal(swipeDismisses({ dx: 0, dy: 47 }), false)
  assert.equal(swipeDismisses({ dx: 40, dy: 60 }), false, 'more sideways than down')
  assert.equal(swipeDismisses({ dx: 0, dy: -80 }), false, 'up')
  assert.equal(swipeDismisses({ dx: Number.NaN, dy: 90 }), false)
  assert.equal(swipeDismisses(), false)
})

test('noteInHand: on a phone held sideways the card is as tall as upright, and a note under it is in hand', () => {
  const box = (top, bottom) => ({ getBoundingClientRect: () => ({ top, bottom, width: 40, height: bottom - top }) })
  const doc = (bar) => ({ activeElement: null, querySelector: (what) => (what === '[data-corner-dock]' ? box(200, 260) : null), querySelectorAll: () => [bar] })
  // (the card reaches about 100 px up from the dock's foot at 260; 12 % of 390 would be 47)
  assert.equal(noteInHand(doc(box(40, 65)), { innerWidth: 844, innerHeight: 390 }), true)
  assert.equal(noteInHand(doc(box(20, 45)), { innerWidth: 844, innerHeight: 390 }), false)
})

test('noteInHand: a sheet open, a text box focused, or a selected note near the card\'s place; never the card\'s own email box', async () => {
  assert.equal(NOTE_REACH_PX, 96)
  const page = new JSDOM('<!doctype html><body></body>', { pretendToBeVisual: true }).window
  Object.defineProperty(page, 'innerHeight', { value: 844, configurable: true })
  const doc = page.document
  const at = (el, top, bottom) => { el.getBoundingClientRect = () => ({ top, bottom, left: 10, right: 200, width: 190, height: bottom - top }) }
  assert.equal(noteInHand(doc, page), false)
  // the corner dock: its foot 110px off the screen's foot (above Undo/Redo); the card's place is the 12% above it
  const dock = doc.createElement('div'); dock.setAttribute('data-corner-dock', ''); at(dock, 734, 734); doc.body.appendChild(dock)
  const bar = doc.createElement('div'); bar.className = 'sb-style-anchor'; doc.body.appendChild(bar)
  // a note selected mid-screen (right after + Add): not in the card's way
  at(bar, 300, 344)
  assert.equal(noteInHand(doc, page), false, 'a selected note far from the card')
  // just above the card's place: its note reaches into it
  at(bar, 734 - 844 * PHONE_CARD_MAX_SHARE - NOTE_REACH_PX - 40, 734 - 844 * PHONE_CARD_MAX_SHARE - NOTE_REACH_PX + 5)
  assert.equal(noteInHand(doc, page), true, 'a selected note near the card')
  at(bar, 690, 730)
  assert.equal(noteInHand(doc, page), true, 'a selected note where the card would be')
  // a bar parked off screen (StyleBar hides it at -9999 while placing) is not one
  at(bar, -9999, -9955)
  assert.equal(noteInHand(doc, page), false, 'a hidden bar')
  // where the card would be is not known (no dock): out of the way of any selected note
  dock.remove()
  assert.equal(noteInHand(doc, page), true)
  bar.remove()
  const sheet = doc.createElement('div'); sheet.className = 'sb-sheet'; doc.body.appendChild(sheet)
  assert.equal(noteInHand(doc, page), true, 'the phone text sheet')
  sheet.remove()
  const box = doc.createElement('textarea'); doc.body.appendChild(box); box.focus()
  assert.equal(noteInHand(doc, page), true, 'typing in a text box (the keyboard is up)')
  box.blur()
  const card = doc.createElement('div'); card.setAttribute('data-guest-save-nudge', ''); const email = doc.createElement('input'); email.type = 'email'
  card.appendChild(email); doc.body.appendChild(card); email.focus()
  assert.equal(noteInHand(doc, page), false, 'the card\'s own passkey email')
  assert.equal(noteInHand(null), false)
})

test('GuestSaveNudge draws the phone card with the wide card\'s handlers (the funnel counts stay the same) and steps it aside for a note in hand', () => {
  const nudge = read('web/app/imports/ui/components/GuestSaveNudge.jsx')
  assert.match(nudge, /<SaveCardPhone title=\{words\.title\} body=\{words\.body\} google=\{Boolean\(google\)\} passkey=\{passkeyHere\} asking=\{asking\} form=\{passkeyForm\}\n\s*error=\{error\} armed=\{armed\} data=\{data\} GoogleMark=\{GoogleMark\}\n\s*onGoogle=\{continueWithGoogle\} onPasskey=\{askPasskey\} onMore=\{moreWays\} onDismiss=\{fold\} onTouch=\{touch\} \/>/)
  // the same data- attributes as the wide card
  assert.match(nudge, /'data-guest-save-nudge': afterKeep \? 'kept' : '', 'data-guest-save-moment': moment \|\| '', 'data-guest-save-reason': card\.reason,\n\s*'data-guest-save-one-click': oneClick \? '' : undefined, 'data-guest-save-armed': armed \? '' : undefined,/)
  // a note in hand on a phone: covered (not shown, not counted), and neither armed nor ignored meanwhile
  assert.match(nudge, /const aside = useNoteInHand\(guest && loaded && phone\)/)
  assert.match(nudge, /const covered = aside \|\| /)
  assert.match(nudge, /setArmed\(false\)\n\s*if \(aside\) return undefined/)
  assert.match(nudge, /\}, \[card, aside\]\)/)
})
