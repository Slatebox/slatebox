import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { same } from './dom-assert.mjs'

// TEST v2.10.11 after-checks (course player at 390): the certificate toast covered Back and Next while open, its close X
// was 30px and "View certificate" wrapped to two lines; the 8 s "This course was updated… Your place came along." note
// covered Back and Next too. Neither may cover the player's navigation at any width.
//
// Real layout, at 390 × 844 and 1440 × 900: the player's own chrome (livePresenter's learn controls and their CSS) is
// laid out in Chromium; the real components render in jsdom over that chrome, with its boxes as Chromium measured them
// (so their own placement runs as it does in the app); their markup and MUI's styles go back into Chromium beside the
// chrome, where every box is measured: no note over Back or Next, the X a finger's 44px, View certificate on one line.

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const appImport = (name) => import(pathToFileURL(appRequire.resolve(name)).href)
const { JSDOM } = await appImport('jsdom')
const { chromium } = createRequire(import.meta.url)('playwright')

const presenter = readFileSync(new URL('../web/app/imports/ui/components/presentations/livePresenter.mjs', import.meta.url), 'utf8')
const PRESENTER_CSS = /const CSS = `([\s\S]*?)`\n/.exec(presenter)[1]
// The chrome as livePresenter builds it (root.append(matte, controls, gateNote, pill, said)), on a stop whose Next is held
// (its longest words), the gate's words hidden and the resume pill hidden: what is on screen when a note comes up.
const CHROME_HTML = `<div class="sbp-host sbp-learn" style="position:fixed;inset:0;background:#15110e">
  <div class="sbp-learn-controls" role="group" aria-label="Course steps" data-learn-controls="">
    <button type="button" data-learn-back="">Back</button><span class="sbp-learn-where" data-learn-where="" aria-hidden="true">4 / 80</span>
    <button type="button" data-learn-skip="" hidden>Skip to the question</button><button type="button" data-learn-next="" aria-disabled="true">Answer to continue</button>
  </div>
  <div class="sbp-learn-gate" data-learn-gate="" hidden></div><button type="button" class="sbp-learn-resume" data-learn-resume="" hidden></button>
</div>`
const SIZES = [[390, 844], [1440, 900]]

const browser = await chromium.launch()
test.after(() => browser.close())

/** The chrome's boxes in Chromium at a size. */
async function chromeBoxes(width, height) {
  const page = await browser.newPage({ viewport: { width, height } })
  await page.setContent(`<!doctype html><html><head><style>${PRESENTER_CSS}</style></head><body style="margin:0">${CHROME_HTML}</body></html>`)
  const boxes = await page.evaluate(() => Object.fromEntries(['data-learn-controls', 'data-learn-back', 'data-learn-next', 'data-learn-gate', 'data-learn-resume'].map((a) => {
    const r = document.querySelector(`[${a}]`).getBoundingClientRect()
    return [a, { x: r.x, y: r.y, width: r.width, height: r.height, top: r.top, left: r.left, right: r.right, bottom: r.bottom }]
  })))
  await page.close()
  return boxes
}

// One document for every render, set up before React and MUI load: emotion keeps one cache (and one head) for the
// process. Its rules are kept as it writes them (insertRule, each rule's own text: jsdom's parser would drop some).
const dom = new JSDOM('<!doctype html><html><head></head><body style="margin:0"></body></html>', { url: 'http://localhost/library/security-awareness/play', pretendToBeVisual: true })
const win = dom.window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MutationObserver', 'Event', 'CustomEvent', 'KeyboardEvent', 'MouseEvent', 'FocusEvent']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const rules = []
const insert = win.CSSStyleSheet.prototype.insertRule
win.CSSStyleSheet.prototype.insertRule = function rule(text, index) { rules.push(text); try { return insert.call(this, text, index) } catch { return 0 } }
// the chrome's boxes as Chromium laid them out (a hidden one has none, as in a browser)
let chromeAt = {}
const plain = win.HTMLElement.prototype.getBoundingClientRect
win.HTMLElement.prototype.getBoundingClientRect = function box() {
  for (const [attr, b] of Object.entries(chromeAt)) if (this.hasAttribute(attr)) return this.hidden ? { x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 } : b
  return plain.call(this)
}
const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { act } = await import('app:react')
const { default: CertificateToast } = await import(new URL('../web/app/imports/ui/components/learn/CertificateToast.jsx', import.meta.url).href)
const { madeWithOnPhone } = await import(new URL('../web/app/imports/api/common/learn/course-opening.mjs', import.meta.url).href)
const { default: CourseUpdatedNote } = await import(new URL('../web/app/imports/ui/components/learn/CourseUpdatedNote.jsx', import.meta.url).href)
const { default: GuestStartAsk, GUEST_ASK_SLIM_BELOW } = await import(new URL('../web/app/imports/ui/components/learn/GuestStartAsk.jsx', import.meta.url).href)

/** The component rendered in jsdom over the chrome (its boxes as measured), settled: the markup and MUI's styles. */
async function rendered(width, height, boxes, element) {
  Object.defineProperty(win, 'innerWidth', { value: width, configurable: true })
  Object.defineProperty(win, 'innerHeight', { value: height, configurable: true })
  chromeAt = boxes
  win.document.body.innerHTML = `${CHROME_HTML}<div id="root"></div>`
  const app = createRoot(win.document.getElementById('root'))
  await act(async () => { app.render(element) })
  // the Snackbars' Grow in has finished (its inline transform gone)
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 600)) })
  const styles = [...[...win.document.head.querySelectorAll('style')].map((s) => s.textContent), ...rules].join('\n')
  const body = win.document.body.innerHTML
  await act(async () => { app.unmount() })
  return { styles, body }
}

/** Every box that matters, measured in Chromium with the rendered notes over the chrome. */
async function measured(width, height, { styles, body }) {
  const page = await browser.newPage({ viewport: { width, height } })
  await page.setContent(`<!doctype html><html><head><style>${PRESENTER_CSS}</style><style>${styles}</style></head><body style="margin:0;font-family:Roboto,Helvetica,Arial,sans-serif">${body}</body></html>`)
  await page.waitForTimeout(100)
  const out = await page.evaluate(() => {
    const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, r: r.right, b: r.bottom, w: r.width, h: r.height } }
    const lines = (el) => { if (!el) return 0; const range = document.createRange(); range.selectNodeContents(el); return new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top))).size }
    const view = [...document.querySelectorAll('[data-certificate-toast] a')].find((a) => a.textContent === 'View certificate')
    return {
      back: box(document.querySelector('[data-learn-back]')), next: box(document.querySelector('[data-learn-next]')), controls: box(document.querySelector('[data-learn-controls]')),
      toast: box(document.querySelector('[data-certificate-toast]')), close: box(document.querySelector('[data-certificate-toast-close]')), view: box(view), viewLines: lines(view),
      note: box(document.querySelector('[data-course-updated-note] .MuiSnackbarContent-root') || document.querySelector('[data-course-updated-note]')),
      ask: box(document.querySelector('[data-course-guest-ask]')),
      askButtons: [...document.querySelectorAll('[data-course-guest-ask] a, [data-course-guest-ask] button')].map(box),
    }
  })
  // SHOT_DIR keeps a picture of each (none by default)
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/learn-chrome-clear-${width}-${out.toast ? 'toast' : out.ask ? 'ask' : 'note'}.png` })
  await page.close()
  return out
}
const meet = (a, b) => a.x < b.r && b.x < a.r && a.y < b.b && b.y < a.b

for (const [width, height] of SIZES) {
  test(`${width}: the certificate toast sits clear of Back and Next, its X 44px, View certificate on one line`, async () => {
    const boxes = await chromeBoxes(width, height)
    const got = await measured(width, height, await rendered(width, height, boxes, React.createElement(CertificateToast, {
      credential: { verifyUrl: 'https://app.slatebox.com/verify/abc', certificateId: 'abc' }, title: 'Security awareness basics', onClose: () => {} })))
    assert.ok(got.toast && got.back && got.next, JSON.stringify(got))
    assert.equal(meet(got.toast, got.back), false, `the toast covers Back: ${JSON.stringify([got.toast, got.back])}`)
    assert.equal(meet(got.toast, got.next), false, `the toast covers Next: ${JSON.stringify([got.toast, got.next])}`)
    assert.equal(meet(got.toast, got.controls), false, 'the toast covers the controls')
    assert.ok(got.toast.y >= 0 && got.toast.b <= height && got.toast.x >= 0 && got.toast.r <= width, `on screen: ${JSON.stringify(got.toast)}`)
    assert.ok(got.close.w >= 44 && got.close.h >= 44, `the X is a finger's 44px: ${JSON.stringify(got.close)}`)
    assert.ok(got.view.h >= 44, `View certificate is a finger's 44px tall: ${JSON.stringify(got.view)}`)
    assert.equal(got.viewLines, 1, 'View certificate on one line')
    assert.ok(got.close.r <= got.toast.r && got.view.x >= got.toast.x, 'its actions inside the toast')
  })

  test(`${width}: the "course was updated" note sits clear of Back and Next`, async () => {
    const boxes = await chromeBoxes(width, height)
    const got = await measured(width, height, await rendered(width, height, boxes, React.createElement(CourseUpdatedNote, { open: true, onClose: () => {} })))
    assert.ok(got.note && got.back && got.next, JSON.stringify(got))
    assert.equal(meet(got.note, got.back), false, `the note covers Back: ${JSON.stringify([got.note, got.back])}`)
    assert.equal(meet(got.note, got.next), false, `the note covers Next: ${JSON.stringify([got.note, got.next])}`)
    assert.ok(got.note.y >= 0 && got.note.b <= height, `on screen: ${JSON.stringify(got.note)}`)
  })

  // wave-3 walk 2026-12-11: the guest's sign-in ask at the first badge check was a full-screen modal over Next until
  // dismissed. It is a card beside the stop now: clear of Back and Next, under the course bar and check strip (`top`).
  test(`${width}: the guest sign-in ask sits clear of Back and Next, under the course bar, every button on screen`, async () => {
    const boxes = await chromeBoxes(width, height)
    const top = 120
    const got = await measured(width, height, await rendered(width, height, boxes, React.createElement(GuestStartAsk, {
      title: 'Agent literacy at work', signInTo: '/login?course=x', createTo: '/signup?course=x', onGuest: () => {}, top })))
    assert.ok(got.ask && got.back && got.next, JSON.stringify(got))
    assert.equal(meet(got.ask, got.back), false, `the ask covers Back: ${JSON.stringify([got.ask, got.back])}`)
    assert.equal(meet(got.ask, got.next), false, `the ask covers Next: ${JSON.stringify([got.ask, got.next])}`)
    assert.equal(meet(got.ask, got.controls), false, `the ask covers the controls: ${JSON.stringify([got.ask, got.controls])}`)
    assert.ok(got.ask.y >= top && got.ask.b <= height && got.ask.x >= 0 && got.ask.r <= width, `on screen, under the bar: ${JSON.stringify(got.ask)}`)
    // a short band over the stop, which the camera frames below it (the tests further down: askRoom); on a wide screen
    // it was a card at the right that stood over the board's edge (r7 walk 2026-12-13)
    assert.ok(width < 600 || got.ask.h <= height / 3, `a short band on a wide screen: ${JSON.stringify(got.ask)}`)
    assert.equal(got.askButtons.length, 3, 'Sign in, Create account, Continue as guest')
    for (const b of got.askButtons) {
      assert.ok(b.h >= 44, `a finger's 44px: ${JSON.stringify(b)}`)
      assert.ok(b.x >= got.ask.x && b.r <= got.ask.r && b.y >= got.ask.y && b.b <= got.ask.b, `inside the card, not scrolled out of it: ${JSON.stringify([b, got.ask])}`)
    }
  })
}

test('the course player shows the updated note through CourseUpdatedNote, and the gate or pill are cleared too', async () => {
  const page = readFileSync(new URL('../web/app/imports/ui/pages/CoursePlayer.jsx', import.meta.url), 'utf8')
  assert.match(page, /<CourseUpdatedNote open=\{updated\} onClose=\{\(\) => setUpdated\(false\)\} \/>/)
  assert.doesNotMatch(page, /Your place came along/, 'one copy of the words, in the note')
  const { clearOfLearnChrome } = await import(new URL('../web/app/imports/ui/components/learn/learnChromeClear.mjs', import.meta.url).href)
  // a visible gate above the controls raises the clearance to its top; nothing on screen leaves the note its own place
  const fake = (els) => ({ querySelectorAll: () => els })
  const el = (top, bottom, hidden = false) => ({ hidden, closest: () => null, getBoundingClientRect: () => ({ top, bottom, width: 100, height: bottom - top }) })
  assert.equal(clearOfLearnChrome(fake([el(780, 824)]), { innerHeight: 844 }), 72)
  assert.equal(clearOfLearnChrome(fake([el(780, 824), el(700, 770)]), { innerHeight: 844 }), 152)
  assert.equal(clearOfLearnChrome(fake([el(780, 824), el(700, 770, true)]), { innerHeight: 844 }), 72)
  assert.equal(clearOfLearnChrome(fake([]), { innerHeight: 844 }), null)
})

// ---- the guest's ask and the quick run's finish line never cover the board (r6/r7 TEST walks, 2026-12-13) -------------
// Walk A: at the first badge check the guest's sign-up card stood over the board's right edge until dismissed (it sat at
// the right of a wide screen and across the foot of a phone, and the stop was framed under it). It is a band under the
// course bar and check strip now, and the camera frames the stop below its bottom edge (course-start.mjs askRoom, the
// player's topFor, livePresenter's adjust: bar + room + 12). Walk B3: at 390 the quick run's "You finished the quick run"
// card (zIndex 6) covered the "Made with Slatebox" chip (zIndex 5) at the same top; the chip folds into the card now.
const { askRoom, keysRoomAfter, keysRoomAt, roomOverStop } = await import(new URL('../web/app/imports/api/common/learn/course-start.mjs', import.meta.url).href)
const { default: MadeWithSlatebox } = await import(new URL('../web/app/imports/ui/components/MadeWithSlatebox.jsx', import.meta.url).href)
const { EndCard } = await import(new URL('../web/app/imports/ui/components/learn/CourseCards.jsx', import.meta.url).href)
const { endCard } = await import(new URL('../web/app/imports/api/common/learn/course-cards.mjs', import.meta.url).href)
const playerSource = readFileSync(new URL('../web/app/imports/ui/components/learn/CourseSlatePlayer.jsx', import.meta.url), 'utf8')
// the course bar and the docked check strip at the first badge check, as the walks measured them
const BARS = { 390: { bar: 64, top: 140 }, 1280: { bar: 56, top: 116 }, 1440: { bar: 56, top: 116 } }
// the presenter keeps a stop above its own controls (presentationCamera.mjs stepTarget: bottom 70 + the host's inset)
const FRAME_FOOT = 70

// fun P2-7 (2026-12-14): a laptop's 1280 x 720 as well as 1440 x 900. At 720 tall the full card (223 px) left the board
// 290 px; under GUEST_ASK_SLIM_BELOW the ask is one slim strip, and the board keeps its 420 px.
for (const [width, height] of [...SIZES, [1280, 720]]) {
  test(`${width}x${height}: the guest's ask is a band under the bar and the stop is framed below it, with room for the board`, async () => {
    const boxes = await chromeBoxes(width, height)
    const { bar, top } = BARS[width]
    const got = await measured(width, height, await rendered(width, height, boxes, React.createElement(GuestStartAsk, {
      title: 'Git for teams', signInTo: '/login?course=x', createTo: '/signup?course=x', onGuest: () => {}, onBottom: () => {}, top })))
    assert.ok(got.ask, JSON.stringify(got))
    assert.ok(got.ask.y >= top && got.ask.y <= top + 16, `just under the bar and the strip: ${JSON.stringify(got.ask)}`)
    assert.ok(got.ask.x >= 0 && got.ask.r <= width, `on screen: ${JSON.stringify(got.ask)}`)
    // where the presenter frames the stop with the ask's room (livePresenter adjust: bar + topFor + 12)
    const frameTop = bar + askRoom(got.ask.b, bar) + 12
    assert.ok(frameTop >= got.ask.b + 12, `the stop starts under the card: frame ${frameTop}, card ${JSON.stringify(got.ask)}`)
    // and the board still has room to be drawn whole between the card and Back and Next
    const room = height - FRAME_FOOT - frameTop
    const need = width < 600 ? 260 : 420
    assert.ok(room >= need, `the board keeps ${room}px of height under the card (at least ${need}): ${JSON.stringify(got.ask)}`)
    assert.equal(meet(got.ask, got.controls), false, 'and Back and Next stay clear')
    if (width >= 600 && height < GUEST_ASK_SLIM_BELOW) {
      // the slim strip: one row, its three labeled choices a finger's 44 px
      assert.ok(got.ask.h <= 80, `one slim strip: ${JSON.stringify(got.ask)}`)
      assert.equal(got.askButtons.length, 3)
      for (const b of got.askButtons) assert.ok(b.w >= 44 && b.h >= 44, `a finger's 44px: ${JSON.stringify(b)}`)
    }
  })
}

test('a short wide window: the ask is the slim strip (title, Sign in, Create account, Continue as guest), its meaning for a screen reader', async () => {
  const { GUEST_ASK_WORDS } = await import(new URL('../web/app/imports/api/common/learn/course-start.mjs', import.meta.url).href)
  const boxes = await chromeBoxes(1280, 720)
  let guest = 0
  Object.defineProperty(win, 'innerWidth', { value: 1280, configurable: true })
  Object.defineProperty(win, 'innerHeight', { value: 720, configurable: true })
  chromeAt = boxes
  win.document.body.innerHTML = `${CHROME_HTML}<div id="root"></div>`
  const app = createRoot(win.document.getElementById('root'))
  await act(async () => { app.render(React.createElement(GuestStartAsk, { title: 'x', signInTo: '/login?course=x&step=s', createTo: '/signup?course=x&step=s', onGuest: () => { guest++ }, top: 116 })) })
  const ask = win.document.querySelector('[data-course-guest-ask]')
  assert.ok(ask.hasAttribute('data-slim'))
  assert.ok(!ask.hasAttribute('data-compact'))
  assert.equal(ask.querySelector('#course-guest-ask-title').textContent, GUEST_ASK_WORDS.title)
  assert.equal(ask.querySelector('#course-guest-ask-body').textContent, `${GUEST_ASK_WORDS.body} ${GUEST_ASK_WORDS.guest}`)
  assert.equal(ask.querySelector('[data-course-guest-create]').textContent, GUEST_ASK_WORDS.create)
  same(win.document.activeElement, ask.querySelector('[data-course-guest-signin]'), 'focus starts on Sign in')
  await act(async () => { ask.querySelector('[data-course-guest-continue]').dispatchEvent(new win.MouseEvent('click', { bubbles: true })) })
  await act(async () => { ask.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
  assert.equal(guest, 2, 'Continue as guest and Escape both go on as a guest')
  await act(async () => { app.unmount() })
  // a tall wide window keeps the card
  Object.defineProperty(win, 'innerHeight', { value: 900, configurable: true })
  win.document.body.innerHTML = `${CHROME_HTML}<div id="root"></div>`
  const tall = createRoot(win.document.getElementById('root'))
  await act(async () => { tall.render(React.createElement(GuestStartAsk, { title: 'x', signInTo: '/a', createTo: '/b', onGuest: () => {}, top: 116 })) })
  assert.ok(!win.document.querySelector('[data-course-guest-ask]').hasAttribute('data-slim'))
  // the window turns short while the ask shows: the strip replaces the card, and focus stays in the ask (on Sign in),
  // so Escape still goes on as a guest
  Object.defineProperty(win, 'innerHeight', { value: 720, configurable: true })
  await act(async () => { win.dispatchEvent(new win.Event('resize')) })
  const turned = win.document.querySelector('[data-course-guest-ask]')
  assert.ok(turned.hasAttribute('data-slim'))
  same(win.document.activeElement, turned.querySelector('[data-course-guest-signin]'), 'focus follows into the strip')
  // walk B r12-1214: a keyboard user on Create account or Continue as guest keeps that same choice across the change,
  // both ways (it used to land back on Sign in)
  for (const key of ['create', 'continue']) {
    await act(async () => { win.document.querySelector(`[data-course-guest-${key}]`).focus() })
    Object.defineProperty(win, 'innerHeight', { value: 900, configurable: true })
    await act(async () => { win.dispatchEvent(new win.Event('resize')) })
    const card = win.document.querySelector('[data-course-guest-ask]')
    assert.ok(!card.hasAttribute('data-slim'))
    same(win.document.activeElement, card.querySelector(`[data-course-guest-${key}]`), `${key} keeps focus into the card`)
    Object.defineProperty(win, 'innerHeight', { value: 720, configurable: true })
    await act(async () => { win.dispatchEvent(new win.Event('resize')) })
    const strip = win.document.querySelector('[data-course-guest-ask]')
    assert.ok(strip.hasAttribute('data-slim'))
    same(win.document.activeElement, strip.querySelector(`[data-course-guest-${key}]`), `${key} keeps focus into the strip`)
  }
  await act(async () => { tall.unmount() })
})

test('askRoom: the room the ask takes over its stop, from its bottom edge and the bar', () => {
  assert.equal(askRoom(0, 56), 0)
  assert.equal(askRoom(null, 56), 0)
  assert.equal(askRoom(300.2, 56), 245)
  assert.equal(askRoom(40, 56), 0)
})

test('roomOverStop: the strip and the finish line together, or the ask, or the keyboard\'s row, each at its own stop only', () => {
  assert.equal(roomOverStop('a'), 0)
  assert.equal(roomOverStop('a', { strip: 58, quick: 120 }), 178)
  assert.equal(roomOverStop('a', { strip: 58, ask: { stepId: 'a', room: 200 } }), 200)
  assert.equal(roomOverStop('b', { strip: 58, ask: { stepId: 'a', room: 200 }, keys: { stepId: 'a', room: 300 } }), 58)
  assert.equal(roomOverStop('a', { strip: 58, ask: { stepId: 'a', room: 200 }, keys: { stepId: 'a', room: 300 } }), 300)
  assert.equal(roomOverStop(undefined, { ask: { room: 200 } }), 0)
})

test('keysRoomAt: a stop keeps the most room its row has taken, and the next stop starts anew', () => {
  assert.deepEqual(keysRoomAt(null, 'a', 80.2), { stepId: 'a', room: 81 })
  assert.deepEqual(keysRoomAt({ stepId: 'a', room: 81 }, 'a', 60), { stepId: 'a', room: 81 })
  assert.deepEqual(keysRoomAt({ stepId: 'a', room: 81 }, 'b', 60), { stepId: 'b', room: 60 })
})

test('keysRoomAfter: answered, and the row closed, the stop has all its room again; not while the learner is still at it', () => {
  const had = { stepId: 'a', room: 81 }
  assert.equal(keysRoomAfter(had, 'a', { open: false, given: true }), null)
  assert.equal(keysRoomAfter(had, 'a', { open: true, given: true }), had)
  assert.equal(keysRoomAfter(had, 'a', { open: false, given: false }), had)
  assert.equal(keysRoomAfter(had, 'b', { open: false, given: true }), had)
  assert.equal(keysRoomAfter(null, 'a', { open: false, given: true }), null)
  // the player asks it when the answer is in and when the row closes, whichever comes last, and frames the stop anew
  assert.match(playerSource, /const given = taking\.attempt\?\.state === 'submitted' \|\| Boolean\(taking\.wrong\)\n  useEffect\(\(\) => \{[^}]*keysRoomAfter\(was, stop\?\.id, \{ open: keysOpen, given \}\)[\s\S]{0,120}presenter\.current\?\.settle\?\.\(\)\n  \}, \[given, keysOpen, stop\?\.id\]\)/)
})

test('the guest\'s ask waits while the keyboard\'s answer row is open and for the rest of that stop, and is there at the next check', async () => {
  Object.defineProperty(win, 'innerWidth', { value: 720, configurable: true })
  Object.defineProperty(win, 'innerHeight', { value: 450, configurable: true })
  chromeAt = await chromeBoxes(720, 450)
  win.document.body.innerHTML = `${CHROME_HTML}<button id="chip">a chip</button><div id="root"></div>`
  const app = createRoot(win.document.getElementById('root')), chip = win.document.getElementById('chip'), bottoms = []
  const onBottom = (bottom) => bottoms.push(bottom)
  const draw = (props) => act(async () => { app.render(React.createElement(GuestStartAsk, { title: 'x', signInTo: '/a', createTo: '/b', onGuest: () => {}, onBottom, top: 170, stopId: 'one', ...props })) })
  const ask = () => win.document.querySelector('[data-course-guest-ask]')
  await draw({})
  assert.ok(ask(), 'offered as the check comes up')
  same(win.document.activeElement, ask().querySelector('[data-course-guest-signin]'), 'focus starts on Sign in')
  chip.focus()
  await draw({ rowOpen: true })
  same(ask(), null, 'it waits while the row is open')
  assert.equal(bottoms.at(-1), 0, 'and gives its room back to the stop')
  await draw({ rowOpen: false })
  same(ask(), null, 'nor does it come back in the middle of the stop')
  await draw({ stopId: 'two' })
  assert.ok(ask(), 'offered again at the next check')
  same(win.document.activeElement, chip, 'without taking the focus a second time')
  await act(async () => { app.unmount() })
})

test('the guest\'s ask waits where the window is too low for it to stand above Back and Next', async () => {
  Object.defineProperty(win, 'innerWidth', { value: 720, configurable: true })
  Object.defineProperty(win, 'innerHeight', { value: 450, configurable: true })
  chromeAt = await chromeBoxes(720, 450)
  win.document.body.innerHTML = `${CHROME_HTML}<button id="chip">a chip</button><div id="root"></div>`
  const chip = win.document.getElementById('chip')
  chip.focus()
  const app = createRoot(win.document.getElementById('root')), measure = win.HTMLElement.prototype.getBoundingClientRect
  let bottom = 440
  win.HTMLElement.prototype.getBoundingClientRect = function () { return this.matches('[data-course-guest-ask]') ? { x: 12, y: bottom - 60, left: 12, right: 708, top: bottom - 60, bottom, width: 696, height: 60 } : measure.call(this) }
  try {
    const draw = (stopId) => act(async () => { app.render(React.createElement(GuestStartAsk, { title: 'x', signInTo: '/a', createTo: '/b', onGuest: () => {}, onBottom: () => {}, top: 170, stopId })) })
    await draw('one')
    same(win.document.querySelector('[data-course-guest-ask]'), null, 'it would lie over Back and Next')
    same(win.document.activeElement, chip, 'the focus never left the learner\'s place')
    bottom = 300
    await draw('two')
    assert.ok(win.document.querySelector('[data-course-guest-ask]'), 'with room, it is offered')
    same(win.document.activeElement, win.document.querySelector('[data-course-guest-signin]'), 'and has its first focus now')
    // the full card, as tall as large type makes it, scrolls in the room it has
    Object.defineProperty(win, 'innerWidth', { value: 1280, configurable: true })
    Object.defineProperty(win, 'innerHeight', { value: 900, configurable: true })
    chromeAt = await chromeBoxes(1280, 900)
    bottom = 884
    await act(async () => { win.dispatchEvent(new win.Event('resize')) })
    await draw('three')
    assert.ok(win.document.querySelector('[data-course-guest-ask]:not([data-slim], [data-compact])'), 'the full card stays')
  } finally {
    win.HTMLElement.prototype.getBoundingClientRect = measure
    await act(async () => { app.unmount() })
  }
})

test('the player frames the ask\'s stop below the card, refits as it shows, wraps or goes, and the presenter adds the room', () => {
  assert.match(playerSource, /onGuest=\{onGuest\} top=\{barHeight \+ \(strip \? stripHeight - STRIP_TUCK : 0\)\} onBottom=\{setAskBottom\}/)
  assert.match(playerSource, /const room = guestAsk && mounted \? askRoom\(askBottom, barHeight\) : 0/)
  assert.match(playerSource, /askRoomRef\.current = room \? \{ stepId: stop\?\.id, room \} : null\n\s*if \(Math\.abs\(room - was\) > 4\) presenter\.current\?\.resize\?\.\(\)/)
  const presenter = readFileSync(new URL('../web/app/imports/ui/components/presentations/livePresenter.mjs', import.meta.url), 'utf8')
  assert.match(presenter, /top: Math\.max\(target\.top \?\? 0, top \? top \+ extra \+ 12 : 0\)/, 'bar + topFor + 12, as askRoom counts')
  const ask = readFileSync(new URL('../web/app/imports/ui/components/learn/GuestStartAsk.jsx', import.meta.url), 'utf8')
  assert.match(ask, /onBottom\(Math\.ceil\(el\.getBoundingClientRect\(\)\.bottom\)\)/)
  assert.match(ask, /onBottom\(0\) \}/, 'and 0 once it goes, so the stop moves back up')
})

for (const [width, height] of SIZES) {
  test(`${width}: at the end of the quick run the Made with Slatebox chip is inside the end card, whole and on top`, async () => {
    assert.match(playerSource, /madeWith=\{<MadeWithSlatebox surface="course" placement="inline" show=\{madeWithShown\} \/>\}/)
    // the corner chip waits while a card shows
    assert.match(playerSource, /<MadeWithSlatebox surface="course" show=\{madeWithShown && !covered && /)
    globalThis.__paySheetTest = { settings: { public: {} }, call: async () => ({ enabled: true }), userId: () => null, user: () => null, subscribe: () => ({ ready: () => true, stop() {} }), watch: () => () => {} }
    const palette = { bg: '#15110e', bg2: '#241c16', ink: '#f5efe6', accent: '#e0a458', muted: '#bfb3a3' }
    const path = [{ stepId: 'a', kind: 'read', title: 'What the law asks' }, { stepId: 'b', kind: 'check', title: 'Check: the law' }]
    const card = endCard({ path, quick: true, guest: true, progress: { complete: false, done: 1, required: 2, steps: [{ stepId: 'a', done: true }] } })
    const element = React.createElement('div', { style: { position: 'fixed', inset: 0 } }, React.createElement(EndCard, {
      card, palette, type: {}, top: 64, account: '/signup', hrefOf: () => '/library/x/play', onGo() {}, onBack() {}, onClose() {}, onRate() {}, quick: true,
      madeWith: React.createElement(MadeWithSlatebox, { surface: 'course', placement: 'inline', show: true }),
    }))
    const { styles, body } = await rendered(width, height, {}, element)
    const page = await browser.newPage({ viewport: { width, height } })
    await page.setContent(`<!doctype html><html><head><style>${styles}</style></head><body style="margin:0;font-family:Roboto,Helvetica,Arial,sans-serif">${body}</body></html>`)
    await page.waitForTimeout(100)
    const out = await page.evaluate(() => {
      const box = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, r: r.right, b: r.bottom, w: r.width, h: r.height } }
      const chip = document.querySelector('[data-made-with="course"]')
      const cardEl = document.querySelector('[data-course-quick-done]')
      if (!chip || !cardEl) return { chip: null }
      chip.scrollIntoView({ block: 'end' })
      const c = box(chip)
      const hits = [[c.x + 4, c.y + c.h / 2], [c.x + c.w / 2, c.y + c.h / 2], [c.r - 4, c.y + c.h / 2]].map(([x, y]) => Boolean(document.elementFromPoint(x, y)?.closest('[data-made-with="course"]')))
      return { chip: c, card: box(cardEl), hits, full: box(document.querySelector('[data-card-go]')) }
    })
    await page.close()
    assert.ok(out.chip, 'the chip is drawn')
    assert.ok(out.chip.w > 100 && out.chip.h >= 24, `a whole chip: ${JSON.stringify(out.chip)}`)
    assert.ok(out.chip.x >= out.card.x && out.chip.r <= out.card.r && out.chip.y >= out.card.y && out.chip.b <= out.card.b, `inside the card: ${JSON.stringify(out)}`)
    assert.ok(out.card.x >= 0 && out.card.r <= width, `the card on screen: ${JSON.stringify(out.card)}`)
    assert.deepEqual(out.hits, [true, true, true], 'a press anywhere on the chip reaches it')
    assert.ok(out.chip.y >= out.full.b, 'under the card\'s own actions, never over them')
  })
}

// ---- at a course's end the chip stands clear of the last stop's card (r288 walk, 2026-12-28) ---------------------------
// At 390 the chip lay over the top edge of the trophy's card: both began 12 px under the course bar. The real course bar, with
// one line under its track and with two (a guest's), and the chip where the player puts it (box-sizing as the app's own page).
const { default: CourseBar } = await import(new URL('../web/app/imports/ui/components/learn/CourseBar.jsx', import.meta.url).href)
const { MADE_WITH_ROOM, madeWithPhoneTop } = await import(new URL('../web/app/imports/api/common/learn/course-opening.mjs', import.meta.url).href)
for (const width of [360, 390, 430]) for (const guest of [null, { line: 'You are playing as a guest. Your place is kept on this device only.', action: 'Sign in to keep it', to: '/login' }]) {
  test(`${width}: on a course's last page the Made with Slatebox chip covers neither the bar's words nor the card${guest ? ', a guest\'s bar too' : ''}`, async () => {
    globalThis.__paySheetTest = { settings: { public: {} }, call: async () => ({ enabled: true }), userId: () => null, user: () => null, subscribe: () => ({ ready: () => true, stop() {} }), watch: () => () => {} }
    const segments = Array.from({ length: 48 }, (_, i) => ({ id: `s${i}`, index: i, state: i === 47 ? 'current' : 'done', color: '#e0a458', era: 'e', label: `Stop ${i + 1}`, reachable: true }))
    const bar = { era: 'e', palette: { bg: '#15110e', bg2: '#241c16', ink: '#f5efe6', accent: '#e0a458', muted: '#bfb3a3' }, crumb: { course: 'Security awareness basics', stop: 'Your badge' }, segments, tabStop: 47, percent: 100, line: 'Stop 48 of 48' }
    const draw = async (top) => {
      const { styles, body } = await rendered(width, 844, {}, React.createElement('div', { style: { position: 'fixed', inset: 0 } },
        React.createElement(CourseBar, { bar, onGo() {}, onClose() {}, guest }),
        React.createElement(MadeWithSlatebox, { surface: 'course', show: true, zIndex: { xs: 'appBar', sm: 5 }, at: { top: { xs: top, sm: 0 }, right: { xs: 8, sm: 12 } } })))
      const page = await browser.newPage({ viewport: { width, height: 844 } })
      await page.setContent(`<!doctype html><html><head><style>*{box-sizing:border-box}${styles}</style></head><body style="margin:0;font-family:Roboto,Helvetica,Arial,sans-serif">${body}</body></html>`)
      await page.waitForTimeout(100)
      const out = await page.evaluate(() => {
        const box = (r) => ({ x: r.x, y: r.y, r: r.right, b: r.bottom, w: r.width, h: r.height })
        const header = document.querySelector('[data-course-bar]'), words = []
        const walk = document.createTreeWalker(header, NodeFilter.SHOW_TEXT)
        while (walk.nextNode()) { const range = document.createRange(); range.selectNodeContents(walk.currentNode); for (const r of range.getClientRects()) if (r.width > 0) words.push(box(r)) }
        for (const el of header.querySelectorAll('[data-bar-segment]')) words.push(box(el.getBoundingClientRect()))
        const chip = document.querySelector('[data-made-with="course"]'), c = chip && box(chip.getBoundingClientRect())
        return { bar: header.getBoundingClientRect().height, words, chip: c, on: c && Boolean(document.elementFromPoint(c.x + c.w / 2, c.y + 3)?.closest('[data-made-with="course"]')) }
      })
      if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/course-end-${width}${guest ? '-guest' : ''}.png` })
      await page.close()
      return out
    }
    const tall = Math.ceil((await draw(0)).bar), got = await draw(madeWithPhoneTop({ bar: tall }))
    assert.ok(got.chip && got.chip.w > 100 && got.chip.h >= 28, JSON.stringify(got.chip))
    assert.ok(got.chip.x >= 0 && got.chip.r <= width, `on screen: ${JSON.stringify(got.chip)}`)
    assert.ok(got.chip.b <= tall + 12, `the chip ends where the stop begins (${tall + 12}): ${JSON.stringify(got.chip)}`)
    for (const w of got.words) assert.equal(meet(got.chip, w), false, `over the bar's words: ${JSON.stringify([got.chip, w])}`)
    assert.ok(got.on, 'its upper edge is not under the bar\'s ground')
  })
}

test('the player puts the chip there, and a last stop with a check\'s strip is framed below it', () => {
  assert.match(playerSource, /top: \{ xs: madeWithPhoneTop\(\{ bar: barHeight, strip: strip \? stripHeight - STRIP_TUCK : 0 \}\)/)
  // (restated 2027-01-02: the room is one rule for every width now, and the same on a phone)
  assert.match(playerSource, /!phoneWindow \? CHIP_ROOM : strip \? MADE_WITH_ROOM : CHIP_GAP/)
  assert.match(playerSource, /roomOverStop\(step\?\.id, \{ strip: stripRoom \+ chip,/)
  // under a strip: from its foot (4 below) the chip's 28 end before the stop, framed 8 + MADE_WITH_ROOM + 12 below it
  assert.equal(madeWithPhoneTop({ bar: 100, strip: 60 }), 164)
  assert.ok(164 + 28 <= 100 + 60 + 8 + MADE_WITH_ROOM + 12)
})
// (the strip is docked this far up into the bar, so its foot is the bar's height and its own less this)
const STRIP_TUCK = Number(/const STRIP_TUCK = (\d+)/.exec(playerSource)[1])
// 2026-12-23: at 1440 the chip lay over the corner of the stop's card. It stands on the row of Back and Next now, at the
// left, which every stop is framed above: clear of them beside their longest words, and under the bar where they fill it.
for (const [width, height, words] of [
  [1200, 800, ['Stop 45 of 47 · question 1 of 3 · view 1 of 2', 'Skip to the question', 'Next']],
  [1440, 900, ['Stop 45 of 47 · question 2 of 3 · view 2 of 2', null, 'Answer to continue']],
  [900, 700, ['Stop 47 of 47 · view 2 of 2', null, 'Done']],
  [390, 844, ['47 / 47', null, 'Done']],
]) {
  test(`${width}: the Made with Slatebox chip is clear of Back and Next, and of the stop above their row`, async () => {
    const at = /<MadeWithSlatebox surface="course" show=\{[^\n]*?\} zIndex=\{\{ xs: 'appBar', sm: 5 \}\}\s*at=\{(\{[^\n]*\})\} \/>/.exec(playerSource)
    assert.ok(at, 'the player places the chip')
    // eslint-disable-next-line no-new-func
    const place = new Function('barHeight', 'strip', 'stripHeight', 'STRIP_TUCK', 'madeWithPhoneTop', `return (${at[1]})`)(64, true, 56, STRIP_TUCK, madeWithPhoneTop)
    globalThis.__paySheetTest = { settings: { public: {} }, call: async () => ({ enabled: true }), userId: () => null, user: () => null, subscribe: () => ({ ready: () => true, stop() {} }), watch: () => () => {} }
    const element = React.createElement('div', { style: { position: 'fixed', inset: 0 } }, React.createElement(MadeWithSlatebox, { surface: 'course', show: true, zIndex: 5, at: place }))
    const { styles, body } = await rendered(width, height, {}, element)
    const page = await browser.newPage({ viewport: { width, height } })
    // (the app's boxes: MUI's CssBaseline)
    await page.setContent(`<!doctype html><html><head><style>*{box-sizing:border-box}${PRESENTER_CSS}${styles}</style></head><body style="margin:0;font-family:Roboto,Helvetica,Arial,sans-serif">${body}</body></html>`)
    await page.waitForTimeout(100)
    const out = await page.evaluate(([where, skip, next]) => {
      document.querySelector('[data-learn-where]').textContent = where
      document.querySelector('[data-learn-next]').textContent = next
      document.querySelector('[data-learn-skip]').hidden = !skip
      return Object.fromEntries([['chip', '[data-made-with-chip="course"]'], ['row', '[data-learn-controls]']].map(([k, sel]) => {
        const r = document.querySelector(sel).getBoundingClientRect()
        return [k, { x: r.x, y: r.y, r: r.right, b: r.bottom }]
      }))
    }, words)
    await page.close()
    const said = JSON.stringify(out)
    assert.ok(out.chip.x >= 0 && out.chip.r <= width && out.chip.y >= 0 && out.chip.b <= height, `on screen: ${said}`)
    if (width >= 900) {
      assert.ok(out.chip.r + 12 <= out.row.x, `beside the buttons: ${said}`)
      assert.ok(out.chip.y >= out.row.y && out.chip.b <= out.row.b, `on their row, never up over the stop: ${said}`)
    } else assert.ok(out.chip.b <= out.row.y && out.chip.y >= 64 + 56 - STRIP_TUCK, `under the bar and the strip: ${said}`)
  })
}

// 2026-12-24: at the end of a course on a phone the chip, under the bar, lay on the badge card at 390 and on its trophy at
// 320, and after "Claim your badge" it stood out behind the words that show in its place.
for (const [width, height, bar] of [[390, 844, 117], [320, 640, 148], [768, 1024, 96]]) {
  test(`${width}: at the end of a course the badge card is framed clear of the Made with Slatebox chip, and it waits while the words after a claim show`, async () => {
    const at = /<MadeWithSlatebox surface="course" show=\{([^\n]*?)\} zIndex=\{\{ xs: 'appBar', sm: 5 \}\}\s*at=\{(\{[^\n]*\})\} \/>/.exec(playerSource)
    // eslint-disable-next-line no-new-func
    const place = new Function('barHeight', 'strip', 'stripHeight', 'STRIP_TUCK', 'madeWithPhoneTop', `return (${at[2]})`)(bar, false, 0, STRIP_TUCK, madeWithPhoneTop)
    globalThis.__paySheetTest = { settings: { public: {} }, call: async () => ({ enabled: true }), userId: () => null, user: () => null, subscribe: () => ({ ready: () => true, stop() {} }), watch: () => () => {} }
    const { styles, body } = await rendered(width, height, {}, React.createElement('div', { style: { position: 'fixed', inset: 0 } }, React.createElement(MadeWithSlatebox, { surface: 'course', show: true, zIndex: 5, at: place })))
    const page = await browser.newPage({ viewport: { width, height } })
    await page.setContent(`<!doctype html><html><head><style>*{box-sizing:border-box}${styles}</style></head><body style="margin:0;font-family:Roboto,Helvetica,Arial,sans-serif">${body}</body></html>`)
    const foot = await page.evaluate(() => document.querySelector('[data-made-with-chip="course"]').getBoundingClientRect().bottom)
    await page.close()
    // the player's own rule for the room over a stop, asked for the finale as the chip shows (a stop is framed from 12px under it)
    const rule = /topFor: (\(step\) => \{[\s\S]*?\n {10}\}),\n/.exec(playerSource)
    const chipRoom = Number(new RegExp(`const ${width < 600 ? 'CHIP_GAP' : 'CHIP_ROOM'} = (\\d+)`).exec(playerSource)?.[1] ?? 0)
    // eslint-disable-next-line no-new-func
    const topFor = new Function('specs', 'isGraded', 'stripRef', 'STRIP_TUCK', 'overRoomRef', 'askRoomRef', 'chipRoomRef', 'madeWithOnPhone', 'tour', 'roomOverStop', 'keysRoomRef', `return (${rule[1]})`)
    const steps = [{ id: 'one' }, { id: 'f-badge', kind: 'finale' }]
    const roomAt = (step, over = 0) => topFor({ current: new Map() }, () => false, { current: 72 }, 22, { current: over }, { current: null }, { current: chipRoom }, madeWithOnPhone, { steps }, roomOverStop, { current: null })(step)
    assert.ok(bar + roomAt(steps[1]) + 12 >= foot + 8, `the card starts at ${bar + roomAt(steps[1]) + 12}, the chip ends at ${foot}`)
    assert.equal(roomAt(steps[0]), 0, 'no other stop gives up room for it')
    assert.equal(roomAt(steps[1], 56), roomAt(steps[1]) + 56, 'the button to the end card has its own room')
    // eslint-disable-next-line no-new-func
    const shown = new Function('madeWithShown', 'covered', 'guestAsk', 'chipOnTop', 'claimSaid', 'looking', 'pill', `return Boolean(${at[1]})`)
    assert.deepEqual([shown(true, false, false, true, null, null, null), shown(true, false, false, true, { say: 'x' }, null, null), shown(true, false, false, false, { say: 'x' }, null, null), shown(true, false, false, true, null, null, {}), shown(true, true, false, false, null, null, null)], [true, false, true, false, false])
  })
}

// 2026-12-24: after a quick run on a phone the slate's own "Go to what is left" is drawn 14 by 3 px. A finger gets 44.
for (const [width, height] of [[390, 844], [320, 640]]) {
  test(`${width}: "Go to what is left" is a finger's 44 px to press however small the camera draws it, and only it answers there`, async () => {
    const wired = /\n( {4}let down = null\n[\s\S]*?host\.addEventListener\('keydown', onKey, true\)\n)/.exec(playerSource)
    assert.ok(wired, 'the player listens for a press on the claim')
    const { TOUCH = 0, pressedNear } = await import(new URL('../web/app/imports/api/common/learn/course-play.mjs', import.meta.url).href)
    const page = await browser.newPage({ viewport: { width, height } })
    // the finale as the camera leaves it under the finish line: its card, the claim on it, a board below, the next course's link
    await page.setContent(`<!doctype html><body style="margin:0"><div id="host" style="position:fixed;inset:0"><div id="root" style="position:absolute;inset:0"><svg width="${width}" height="${height}">
      <g data-node-id="claim" role="link" data-course-claim=""><rect x="${width / 2 - 7}" y="400" width="14" height="3"/></g>
      <g data-node-id="chip" id="chip"><rect x="${width / 2 - 15}" y="408" width="30" height="20"/></g>
      <g data-node-id="next" role="link"><rect x="${width / 2 - 15}" y="430" width="30" height="4"/></g></svg></div></div></body>`)
    await page.evaluate(([code, near, least]) => {
      window.said = []
      const host = document.getElementById('host')
      const [claims, maps, nexts] = [{ current: new Set(['claim']) }, { current: new Map() }, { current: new Map([['next', 'f']]) }]
      // eslint-disable-next-line no-new-func
      new Function('host', 'claims', 'maps', 'nexts', 'markClaims', 'claim', 'goMap', 'goNext', 'TOUCH', `${near ? `const pressedNear = ${near}` : ''}\n${code}`)(host, claims, maps, nexts, () => {}, () => window.said.push('claim'), () => {}, () => window.said.push('next'), least)
      // the presenter's own listener, on its root: a tap at the side turns the page, a press on a chip picks it up
      document.getElementById('root').addEventListener('pointerdown', () => window.said.push('presenter'), true)
    }, [wired[1], pressedNear?.toString() ?? '', TOUCH])
    const press = async (dx, dy) => { await page.evaluate(() => { window.said = [] }); await page.mouse.click(width / 2 + dx, 401.5 + dy); return page.evaluate(() => window.said) }
    for (const [dx, dy] of [[0, 0], [0, -21], [0, 21], [-21, 0], [21, 0], [-21, -21]]) assert.ok((await press(dx, dy)).includes('claim'), `a press ${dx}, ${dy} from its middle`)
    assert.deepEqual(await press(0, 12), ['claim'], 'over the board drawn beside it, only the claim answers')
    assert.deepEqual(await press(0, 30.5), ['presenter', 'next'], 'another link keeps its own press')
    for (const [dx, dy] of [[0, -24], [-24, 0], [60, 60]]) assert.deepEqual(await press(dx, dy), ['presenter'], `farther off, ${dx}, ${dy}, it is the slate`)
    await page.close()
  })
}

// ---- on a phone the guest's ask is one row, and the stop under it stays readable (r8 TEST walk C, 2026-12-14) ----------
// At 390 the ask was a 260 px card under the bar and the check strip, and the stop framed below it drew the board about
// 150x190 px with words about 4 px (ai-literacy-at-work's quick run, c-check-article-4, iPhone 13: 390 x 664). On a phone
// the ask is one row now (its title, Sign in, Sign up, and a close that continues as a guest), so the board keeps at
// least 300 px of width and its words at least 12 px. A wide screen keeps the card as it was.
const { phoneSlate } = await import(new URL('../web/app/imports/api/common/learn/course-phone-play.mjs', import.meta.url).href)
const { compileCourse, forClient } = await import(new URL('../web/app/imports/api/common/learn/course-compile.mjs', import.meta.url).href)
const { courseSlateDoc } = await import(new URL('../web/app/server/learn/course-publish.mjs', import.meta.url).href)
const { courseSlateBoards } = await import(new URL('../web/app/server/methods/presentationStepSlateRead.mjs', import.meta.url).href)
const { LIBRARY_COURSES } = await import(new URL('../web/app/imports/api/common/learn/library-courses/index.mjs', import.meta.url).href)
const { GUEST_ASK_WORDS } = await import(new URL('../web/app/imports/api/common/learn/course-start.mjs', import.meta.url).href)
const { applyPlanToJSON } = await import('slateboxjs/operations')
const { validateWorkshop } = await import('slateboxjs/workshops/model')
await import('slateboxjs/workshops/behaviour')

/** The walk's stop as a phone frames it: its phone box and the size of its words (slate units). */
function walkStop() {
  const entry = LIBRARY_COURSES.find((e) => e.slug === 'ai-literacy-at-work')
  const compiled = forClient(compileCourse(entry.script, { path: entry.steps }))
  const doc = courseSlateDoc(compiled.slates[0], { ids: { slateId: 'crs1', shareId: 'share1' }, itemId: 'x', version: 7, now: 1, applyPlan: applyPlanToJSON, validate: validateWorkshop })
  const laid = phoneSlate({ options: doc.options, nodes: doc.nodes }, courseSlateBoards(doc))
  const box = laid.stops['c-check-article-4']
  const inside = laid.json.nodes.map((n) => n.options).filter((o) => o.text && o.xPos >= box.x && o.yPos >= box.y && o.xPos + o.width <= box.x + box.width && o.yPos + o.height <= box.y + box.height)
  // and the board the stop answers on, as the engine draws it there: its answer card, its column names and their
  // counters (r9 TEST walk E1: "Your answer" at 11.5 px and the counters at 10.4 under the ask)
  const board = laid.specs.find((b) => b.phone?.stops?.['c-check-article-4'])
  const boardWords = [board.style.fontSize, board.style.laneFontSize, board.style.captionFontSize].map(Number)
  return { box, words: Math.min(...inside.map((o) => Number(o.fontSize))), boardWords }
}
// the strip is tucked STRIP_TUCK up under the bar (CourseSlatePlayer): the ask stands 8 px under the strip's own foot
// the presenter's phone framing (livePresenter adjust + presentationCamera stepTarget): the stop edge to edge (0.96), from
// 12 px under the ask's bottom edge down to 70 px above the window's foot
const PHONE_FILL = 0.96
const framed = (view, askBottom, box) => {
  const room = view.h - FRAME_FOOT - (askBottom + 12)
  const scale = Math.min((view.w * PHONE_FILL) / box.width, (room * PHONE_FILL) / box.height)
  return { scale, width: box.width * scale, height: box.height * scale }
}

for (const [width, height] of [[390, 664], [1440, 900]]) {
  test(`${width}x${height}: the guest's ask leaves the stop readable (a phone: one row, the board 300+ px wide, words 12+ px)`, async () => {
    const boxes = await chromeBoxes(width, height)
    // the bar and the check strip on the walk's stop: r9 walk E1 at 390 (the bar's guest line aside while the one-row
    // ask shows) measured the ask's top at 229 = 221 (the bar and the strip's height) + its 8 px gap, 30 px under the
    // strip's foot, because the strip is tucked into the bar: the player hands the ask the strip's foot
    assert.match(playerSource, /<GuestStartAsk [^>]*top=\{barHeight \+ \(strip \? stripHeight - STRIP_TUCK : 0\)\}/)
    const top = width < 600 ? 221 - STRIP_TUCK : 208
    const got = await measured(width, height, await rendered(width, height, boxes, React.createElement(GuestStartAsk, {
      title: 'Agent literacy at work', signInTo: '/login?course=x', createTo: '/signup?course=x', onGuest: () => {}, onBottom: () => {}, top })))
    assert.ok(got.ask, JSON.stringify(got))
    assert.equal(got.askButtons.length, 3, 'Sign in, Create account (Sign up), Continue as guest')
    for (const b of got.askButtons) assert.ok(b.w >= 44 && b.h >= 44, `a finger's 44px: ${JSON.stringify(b)}`)
    if (width >= 600) {
      // a wide screen keeps the card: the words at the left, the three labeled choices stacked at the right
      assert.ok(got.ask.h > 120, `the wide card as it was: ${JSON.stringify(got.ask)}`)
      return
    }
    assert.ok(got.ask.h <= 60, `one row on a phone: ${JSON.stringify(got.ask)}`)
    const { box, words } = walkStop()
    const stop = framed({ w: width, h: height }, got.ask.b, box)
    assert.ok(stop.width >= 300, `the board is ${stop.width.toFixed(0)} px wide under the ask (at least 300)`)
    assert.ok(words * stop.scale >= 12, `its words are ${(words * stop.scale).toFixed(1)} px (at least 12)`)
    for (const size of walkStop().boardWords) assert.ok(size * stop.scale >= 12, `the board's words are ${(size * stop.scale).toFixed(1)} px (at least 12): ${walkStop().boardWords}`)
  })
}

test('the one-row ask on a phone: its title, Sign in, Sign up (named Create account), a close named Continue as guest', async () => {
  const boxes = await chromeBoxes(390, 664)
  let guest = 0
  Object.defineProperty(win, 'innerWidth', { value: 390, configurable: true })
  Object.defineProperty(win, 'innerHeight', { value: 664, configurable: true })
  chromeAt = boxes
  win.document.body.innerHTML = `${CHROME_HTML}<div id="root"></div>`
  const app = createRoot(win.document.getElementById('root'))
  await act(async () => { app.render(React.createElement(GuestStartAsk, { title: 'x', signInTo: '/login?course=x&step=s', createTo: '/signup?course=x&step=s', onGuest: () => { guest++ }, top: 200 })) })
  const ask = win.document.querySelector('[data-course-guest-ask]')
  assert.ok(ask.hasAttribute('data-compact'))
  assert.equal(ask.querySelector('#course-guest-ask-title').textContent, GUEST_ASK_WORDS.title)
  assert.equal(ask.querySelector('#course-guest-ask-body').textContent, GUEST_ASK_WORDS.body, 'what it means, for a screen reader')
  const signIn = ask.querySelector('[data-course-guest-signin]')
  assert.equal(signIn.getAttribute('href'), '/login?course=x&step=s')
  same(win.document.activeElement, signIn, 'focus starts on Sign in')
  const create = ask.querySelector('[data-course-guest-create]')
  assert.equal(create.textContent, GUEST_ASK_WORDS.createShort)
  assert.equal(create.getAttribute('aria-label'), GUEST_ASK_WORDS.create)
  assert.equal(create.getAttribute('href'), '/signup?course=x&step=s')
  const close = ask.querySelector('[data-course-guest-continue]')
  assert.equal(close.getAttribute('aria-label'), GUEST_ASK_WORDS.continue)
  await act(async () => { close.dispatchEvent(new win.MouseEvent('click', { bubbles: true })) })
  assert.equal(guest, 1, 'the close continues as a guest')
  await act(async () => { ask.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
  assert.equal(guest, 2, 'and so does Escape')
  await act(async () => { app.unmount() })
  // the player hides the bar's guest line while the one-row ask shows on a phone (the ask says it)
  assert.match(playerSource, /guest=\{guestAsk && mounted && phoneWindow \? null : barLines\.guest\}/)
  assert.match(playerSource, /const phoneWindow = usePhoneWindow\(\)/)
  assert.doesNotMatch(Object.values(GUEST_ASK_WORDS).join(' '), /\bAI\b/)
})
