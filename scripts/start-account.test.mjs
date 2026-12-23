// The start page's account entry (r5 walk: new accounts land on /new, which had no account menu): a signed-in member's
// initials and a small menu with My slates, Settings and Sign out, drawn with the app's own JSX under jsdom; a guest
// gets none. It loads with import() from FirstSlate, so /new's first load carries none of it.
// Run: node --test scripts/start-account.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { START_ACCOUNT_ITEMS, startAccountName, startAccountView } from '../web/app/imports/api/common/start-account.mjs'
import { none } from './dom-assert.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/new', pretendToBeVisual: true })
const win = dom.window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent', 'KeyboardEvent']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia
let who = null
globalThis.__paySheetTest = { settings: { public: {} }, userId: () => who?._id ?? null, user: () => who, subscribe: () => ({ ready: () => true }), watch: () => () => {}, call: async () => null }
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const React = (await import('app:react')).default
const { act } = React
const { createRoot } = await import('app:react-dom/client')
const { MemoryRouter, Routes, Route, useLocation } = await import('app:react-router')
const { default: StartAccountMenu } = await import('../web/app/imports/ui/components/start/StartAccountMenu.jsx')
const h = React.createElement
const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')

function Where() { return h('output', { 'data-where': useLocation().pathname }) }
async function mount() {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  await act(async () => {
    root.render(h(MemoryRouter, { initialEntries: ['/new'] }, h(Routes, null, h(Route, { path: '*', element: h(React.Fragment, null, h(StartAccountMenu), h(Where)) }))))
  })
  return { host, done: async () => { await act(async () => root.unmount()); host.remove() } }
}
const click = async (el) => {
  assert.ok(el, 'something to click')
  await act(async () => { el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true })) })
}
const ana = { _id: 'ana', isAnonymous: false, profile: { firstName: 'Ana', lastName: 'Lopez' }, emails: [{ address: 'ana@example.com' }] }

test('who gets it: a signed-in member, never a guest or nobody; their name, else their email\'s name', () => {
  assert.deepEqual(startAccountView(ana), { name: 'Ana Lopez', initials: 'AL', items: START_ACCOUNT_ITEMS })
  assert.equal(startAccountView({ _id: 'g', isAnonymous: true }), null, 'a guest')
  assert.equal(startAccountView({ _id: 'x' }), null, 'an account still loading (no isAnonymous yet)')
  assert.equal(startAccountView(null), null)
  assert.equal(startAccountName({ emails: [{ address: 'sam.t@example.com' }] }), 'sam.t')
  assert.equal(startAccountView({ isAnonymous: false, emails: [{ address: 'sam@example.com' }] }).initials, 'S')
  assert.deepEqual(START_ACCOUNT_ITEMS.map((i) => [i.label, i.path]), [['My slates', '/'], ['Settings', '/profile'], ['Sign out', null]])
})

test('drawn for a member: the initials button opens My slates, Settings and Sign out; My slates goes to /', async () => {
  who = ana
  const { host, done } = await mount()
  const button = host.querySelector('[data-start-account]')
  assert.equal(button.getAttribute('aria-label'), 'Account, Ana Lopez')
  assert.equal(button.getAttribute('aria-haspopup'), 'menu')
  assert.equal(button.getAttribute('aria-expanded'), 'false')
  assert.equal(button.textContent, 'AL')
  await click(button)
  assert.equal(button.getAttribute('aria-expanded'), 'true')
  const items = [...document.querySelectorAll('[data-start-account-item]')]
  assert.deepEqual(items.map((el) => el.textContent), ['My slates', 'Settings', 'Sign out'])
  assert.ok(items.every((el) => el.getAttribute('role') === 'menuitem'))
  assert.equal(document.querySelector('[role="menu"]').getAttribute('aria-label'), 'Account, Ana Lopez')
  await click(items[1])
  assert.equal(host.querySelector('[data-where]').dataset.where, '/profile')
  await click(button)
  await click(document.querySelector('[data-start-account-item="slates"]'))
  assert.equal(host.querySelector('[data-where]').dataset.where, '/')
  await done()
})

test('a guest: nothing drawn', async () => {
  who = { _id: 'g', isAnonymous: true }
  const { host, done } = await mount()
  none(host.querySelector('[data-start-account]'))
  await done()
  who = null
})

test('on /new for a member only, loaded with import() and its spot held while it loads; Sign out is the shell\'s', () => {
  const page = read('imports/ui/pages/FirstSlate.jsx')
  assert.match(page, /^const StartAccountMenu = lazy\(\(\) => import\('\.\.\/components\/start\/StartAccountMenu'\)\)$/m)
  assert.doesNotMatch(page, /^import StartAccountMenu/m, 'never a static import: /new\'s first bytes stay as they were')
  assert.match(page, /\{member && <React\.Suspense fallback=\{<Box aria-hidden="true" data-start-account-spot="" sx=\{accountSpot\} \/>\}><StartAccountMenu \/><\/React\.Suspense>\}/)
  assert.match(page, /const accountSpot = \{ width: 48, height: 48, flex: 'none' \}/)
  const menu = read('imports/ui/components/start/StartAccountMenu.jsx')
  assert.match(menu, /sx=\{\{ width: 48, height: 48, borderRadius: '50%'/, 'the same 48px as the spot held for it')
  assert.match(menu, /const signOut = \(\) => import\('\.\.\/\.\.\/\.\.\/api\/client\/signOut'\)\.then\(\(m\) => m\.signOut\(\)\)/)
  assert.doesNotMatch(menu, /AccountMenu'/, 'not the full header menu')
  assert.match(read('client/main.jsx'), /^import '\.\.\/imports\/api\/client\/signOut'$/m, 'the sign-out module is in the shell already')
})
