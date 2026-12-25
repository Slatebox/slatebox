// Around every page (components/StillYou.jsx) and the question itself (StillYouAsks.jsx), rendered under jsdom: who is not a
// student has the page at once and loads nothing more; a student's page is drawn when the part that asks says so.
// Run: node --import ./scripts/one-engine.mjs --test scripts/still-you-render.test.mjs
import './pay-sheet-render-hooks.mjs'
import test, { afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'
import { STILL_KEY } from '../web/app/imports/api/common/still-you.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/classes', pretendToBeVisual: true })
const win = dom.window
for (const k of ['window', 'document', 'navigator', 'localStorage', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent', 'KeyboardEvent', 'Event']) {
  Object.defineProperty(globalThis, k, { value: k === 'window' ? win : win[k], configurable: true, writable: true })
}
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia
// (jsdom has no modal dialogs)
win.HTMLElement.prototype.showModal = function showModal() { this.setAttribute('open', '') }

// what the page finds: who is signed in, who listens for a sign-in, whether the part's chunk can be fetched, and how often it was
const here = globalThis.__stillYou = { user: null, id: null, logins: new Set(), offline: false, fetched: 0, out: 0 }
const watchers = new Set()
globalThis.__paySheetTest = { settings: { public: {} }, userId: () => here.id, user: () => here.user, subscribe: () => ({ ready: () => true }), watch: (fn) => { watchers.add(fn); return () => watchers.delete(fn) }, call: async () => null }
const stand = (source) => ({ url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true })
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'meteor/accounts-base') return stand('export const Accounts = { onLogin: (fn) => { const all = globalThis.__stillYou.logins; all.add(fn); return { stop: () => all.delete(fn) } } }')
    if (specifier === '../../api/client/signOut') return stand('export const handOn = async () => { globalThis.__stillYou.out += 1 }')
    if (specifier === '../router') return stand("export const useLocation = () => ({ pathname: '/classes' })")
    if (specifier === './StillYouAsks') { here.fetched += 1; if (here.offline) throw new TypeError('Failed to fetch') }
    return next(specifier, context)
  },
})

const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { act } = await import('app:react')
const { default: StillYou } = await import('../web/app/imports/ui/components/StillYou.jsx')
const h = React.createElement
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const settle = () => act(async () => { for (let i = 0; i < 40; i += 1) await new Promise((resolve) => { setTimeout(resolve, 5) }) }) // eslint-disable-line no-await-in-loop
let mounts = 0
let done = async () => {}
afterEach(async () => { await done(); done = async () => {} })
function Page() { React.useEffect(() => { mounts += 1 }, []); return h('main', null, 'The page') }
async function opened({ user = null, id = user?._id ?? null, kept = null } = {}) {
  Object.assign(here, { user, id, out: 0 })
  localStorage.clear()
  if (kept) localStorage.setItem(STILL_KEY, JSON.stringify(kept))
  mounts = 0
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host, { onCaughtError: () => {} })
  // (also after a case that failed: the page's own clock would keep this file from ending)
  done = async () => { await act(async () => root.unmount()); host.remove() }
  await act(async () => { root.render(h(StillYou, null, h(Page))) })
  return {
    host,
    drawn: () => Boolean(host.querySelector('main')),
    // (its words, or null: an element in a failed comparison is printed with the whole page)
    asks: () => host.querySelector('[data-still-you]')?.textContent ?? null,
    press: (name) => act(async () => { host.querySelector(`[data-still-you-${name}]`).dispatchEvent(new win.MouseEvent('click', { bubbles: true })) }),
    now: (next) => act(async () => { Object.assign(here, next); for (const fn of watchers) fn() }),
    work: () => act(async () => { host.dispatchEvent(new win.MouseEvent('pointerdown', { bubbles: true })) }),
  }
}
const student = (extra = {}) => ({ _id: 'maya', isAnonymous: false, profile: { firstName: 'Maya' }, classroom: { student: true, ...extra } })
const row = (extra = {}) => ({ id: 'maya', name: 'Maya', asks: false, at: Date.now(), ...extra })

// (these two first: a part once here is here for the page's life)
test('a teacher, a guest and a visitor have the page at once, and the part is never asked for', async () => {
  for (const user of [null, { _id: 'g', isAnonymous: true }, { _id: 't', isAnonymous: false, profile: { firstName: 'Tess' } }]) {
    const before = here.fetched
    const w = await opened({ user }) // eslint-disable-line no-await-in-loop
    assert.equal(w.drawn(), true)
    await settle() // eslint-disable-line no-await-in-loop
    assert.deepEqual([w.drawn(), w.asks(), here.fetched - before, localStorage.getItem(STILL_KEY)], [true, null, 0, null])
    await done() // eslint-disable-line no-await-in-loop
  }
})

test('a student is known here and the part cannot be loaded: the page stays closed and says so, and Try again opens it', async () => {
  here.offline = true
  const w = await opened({ user: student({ askSince: 1 }), kept: row({ asks: true }) })
  await settle()
  assert.equal(w.drawn(), false)
  assert.match(w.host.textContent, /This page did not load\. Check your connection, then try again\./)
  here.offline = false
  await act(async () => { [...w.host.querySelectorAll('button')].find((b) => b.textContent === 'Try again').click() })
  await settle()
  assert.equal(w.drawn(), false)
  assert.match(w.asks(), /Are you still Maya\?/)
})

test('a student nobody asks about: the page is drawn, kept as one, and the browser remembers them', async () => {
  const w = await opened({ user: student() })
  await settle()
  assert.deepEqual([w.drawn(), w.asks(), mounts], [true, null, 1])
  assert.equal(JSON.parse(localStorage.getItem(STILL_KEY)).id, 'maya')
  // the school asks while they are at work: they go on
  await w.work()
  await w.now({ user: student({ askSince: 1 }) })
  await settle()
  assert.deepEqual([w.drawn(), w.asks(), mounts], [true, null, 1])
})

test('a page opened while the school asks draws nothing until Yes; before the account has come it goes by what is kept', async () => {
  const w = await opened({ id: 'maya', kept: row({ asks: true }) })
  await settle()
  assert.equal(w.drawn(), false)
  assert.match(w.asks(), /Are you still Maya\?/)
  await w.now({ user: student({ askSince: 1 }) })
  assert.equal(w.drawn(), false)
  await w.press('yes')
  assert.deepEqual([w.drawn(), w.asks(), mounts], [true, null, 1])
})

test('No signs them out and draws nothing', async () => {
  const w = await opened({ user: student({ askSince: 1 }), kept: row({ asks: true }) })
  await settle()
  await w.press('no')
  assert.deepEqual([w.drawn(), here.out], [false, 1])
})

test('known here and not asked about: held until the account has come', async () => {
  const w = await opened({ id: 'maya', kept: row() })
  await settle()
  assert.equal(w.drawn(), false)
  await w.now({ user: student() })
  assert.deepEqual([w.drawn(), w.asks()], [true, null])
})

test('what is kept of somebody else opens the page, and goes when a teacher is here', async () => {
  const w = await opened({ user: { _id: 't', isAnonymous: false }, kept: row({ asks: true }) })
  await settle()
  assert.deepEqual([w.drawn(), w.asks(), localStorage.getItem(STILL_KEY)], [true, null, null])
})

test('whoever just signed in is who is here: no question, though the school asks', async () => {
  const w = await opened()
  assert.equal(w.drawn(), true)
  await act(async () => { for (const fn of [...here.logins]) fn({ type: 'classCard' }) })
  await w.now({ id: 'maya', user: student({ askSince: 1 }) })
  await settle()
  assert.deepEqual([w.drawn(), w.asks(), mounts], [true, null, 1])
})

test('a session that only went on is no sign-in: the page asks', async () => {
  const w = await opened()
  await act(async () => { for (const fn of [...here.logins]) fn({ type: 'resume' }) })
  await w.now({ id: 'maya', user: student({ askSince: 1 }) })
  await settle()
  assert.match(w.asks(), /Are you still Maya\?/)
  assert.equal(mounts, 1)
})
