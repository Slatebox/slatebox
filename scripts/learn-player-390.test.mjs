import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

// Two 390 findings from the TEST course checks (POST-TEST course-checks 2026-12-05): the guest claim note shrank to
// half the stage (one word per line, its button over the badge card), and the certificate toast had no close and sat
// over Back and Next. The note boxes are centered with the whole stage to wrap in; the toast has a close button.

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const appImport = (name) => import(pathToFileURL(appRequire.resolve(name)).href)
const { JSDOM } = await appImport('jsdom')
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/library/ai-2010-2026/play', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MutationObserver', 'Event', 'CustomEvent', 'KeyboardEvent', 'MouseEvent', 'FocusEvent']) {
  Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true })
}
dom.window.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = dom.window.matchMedia
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { act } = await import('app:react')
const { default: CertificateToast } = await import(new URL('../web/app/imports/ui/components/learn/CertificateToast.jsx', import.meta.url).href)
const player = readFileSync(new URL('../web/app/imports/ui/components/learn/CourseSlatePlayer.jsx', import.meta.url), 'utf8')

test('the certificate toast has a close button that closes it, beside View certificate', async () => {
  const root = document.getElementById('root')
  const app = createRoot(root)
  let closed = 0
  await act(async () => { app.render(React.createElement(CertificateToast, { credential: { verifyUrl: 'https://app.slatebox.com/verify/abc', certificateId: 'abc' }, title: 'Security awareness', onClose: () => { closed++ } })) })
  const toast = document.querySelector('[data-certificate-toast="abc"]')
  assert.ok(toast, 'the toast is shown')
  assert.match(toast.textContent, /You earned the certificate for Security awareness\./)
  const view = [...toast.querySelectorAll('a')].find((a) => a.textContent === 'View certificate')
  assert.equal(view?.getAttribute('href'), 'https://app.slatebox.com/verify/abc')
  const close = toast.querySelector('[data-certificate-toast-close]')
  assert.equal(close?.getAttribute('aria-label'), 'Close')
  await act(async () => { close.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
  assert.equal(closed, 1)
  await act(async () => { app.unmount() })
})

test('the guest claim note and the quick recall note are centered with the whole stage to wrap in', () => {
  assert.match(player, /const CENTERED_NOTE = Object\.freeze\(\{ left: 12, right: 12, mx: 'auto', width: 'fit-content' \}\)/)
  for (const marker of ['data-course-claim-said=""', 'data-course-recall-done=""']) {
    const at = player.indexOf(marker)
    assert.ok(at > 0, marker)
    const sx = player.slice(at, player.indexOf('}}>', at))
    assert.match(sx, /\.\.\.CENTERED_NOTE/, marker)
    assert.match(sx, /flexWrap: 'wrap'/, marker)
    assert.doesNotMatch(sx, /translateX\(-50%\)|left: '50%'/, `${marker}: no longer grows from the middle`)
    assert.match(sx, /maxWidth: 'calc\(100% - 24px\)'/, marker)
  }
})
