import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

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
const { default: CourseUpdatedNote } = await import(new URL('../web/app/imports/ui/components/learn/CourseUpdatedNote.jsx', import.meta.url).href)
const { default: GuestStartAsk } = await import(new URL('../web/app/imports/ui/components/learn/GuestStartAsk.jsx', import.meta.url).href)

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
    assert.ok(width < 600 || got.ask.w <= width / 2, `beside the stop on a wide screen, not across it: ${JSON.stringify(got.ask)}`)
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
