// A project's address that carries its link's key (/projects/<id>/<folder>?p=<key>, copied from the address bar) opens for
// someone without an account, as the link itself does (/p/<key>): they become a guest there, and stay on that page. They
// used to be sent to /start, a new slate of their own (2026-12-22). The app's own routes (SBRoutes.jsx), under jsdom.
// Run: node --test scripts/project-link-route.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import { existsSync, statSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'

const app = fileURLToPath(new URL('../web/app', import.meta.url))
const ANY = `const f = function () { return { stop() {}, depend() {}, changed() {}, get() {}, set() {} } }
const p = new Proxy(f, { get: (t, k) => (k === 'then' ? undefined : p) })
export default p
export const Accounts = p, Session = p, Tracker = p, ReactiveVar = p, Mongo = p, check = p, Match = p, Random = p, HTTP = p, EJSON = p, OAuth = p, ServiceConfiguration = p, WebApp = p, Roles = p`
// the project's page, and how a guest is made: each says what it was given
const STAND_INS = {
  '/pages/Project': 'export default () => { const { projectId, folderId } = useParams(); const [q] = useSearchParams(); return React.createElement("p", { id: "at" }, `project ${projectId} ${folderId} ${q.get("p")}`) }',
  // (as the real one: a sign-in on its way ends first, and none is made for someone it signs in)
  '/client/createAnonymousUser': 'export default async () => { if (!await globalThis.resumed()) await globalThis.makeGuest() }',
}
registerHooks({
  load(url, context, next) {
    if (url === 'route-stub:any') return { format: 'module', source: ANY, shortCircuit: true }
    if (url.startsWith('route-stub:')) return { format: 'module', source: `import React from 'app:react'\nimport { useParams, useSearchParams } from '${pathToFileURL(`${app}/imports/ui/router.js`).href}'\n${STAND_INS[url.slice(11)]}`, shortCircuit: true }
    return next(url, context)
  },
  resolve(specifier, context, next) {
    const stand = Object.keys(STAND_INS).find((one) => specifier.endsWith(one) && specifier.startsWith('.'))
    if (stand) return { url: `route-stub:${stand}`, shortCircuit: true }
    if (specifier.startsWith('meteor/') && !['meteor/meteor', 'meteor/react-meteor-data', 'meteor/mongo', 'meteor/random'].includes(specifier)) return { url: 'route-stub:any', shortCircuit: true }
    if (specifier.startsWith('/imports/')) {
      for (const ext of ['', '.mjs', '.js', '.jsx']) if (existsSync(app + specifier + ext) && statSync(app + specifier + ext).isFile()) return { url: pathToFileURL(app + specifier + ext).href, shortCircuit: true }
    }
    return next(specifier, context)
  },
})
const { JSDOM } = await import(pathToFileURL(createRequire(`${app}/package.json`).resolve('jsdom')).href)
const win = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true }).window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent', 'CustomEvent', 'Event', 'MutationObserver', 'localStorage', 'sessionStorage']) Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
win.matchMedia = globalThis.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
for (const k of ['addEventListener', 'removeEventListener', 'dispatchEvent']) globalThis[k] = win[k].bind(win)

let userId = null
globalThis.__paySheetTest = { settings: { public: {} }, userId: () => userId, user: () => (userId ? { _id: userId, isAnonymous: true } : null), subscribe: () => ({ ready: () => true }), watch: () => () => {}, call: async () => null }
const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { Meteor } = await import('meteor/meteor')
for (const [k, v] of Object.entries({ startup: () => {}, status: () => ({ connected: true }), isClient: true, defer: () => {}, absoluteUrl: (path = '') => `http://localhost/${path}` })) if (!(k in Meteor)) Meteor[k] = v
let resuming = false
Meteor.loggingIn = () => resuming
const { MemoryRouter, Route, Routes } = await import('../web/app/imports/ui/router.js')
const { default: SBRoutes } = await import('../web/app/imports/ui/SBRoutes.jsx')
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const { markSignedOut } = await import('../web/app/imports/api/common/sign-out.mjs')

const h = React.createElement
const KEY = 'LinkKey0123456789abcdefg'
let made = 0
/**
 * Opens an address as someone without an account; → what the page says once it has settled. `session`: a session kept in
 * the browser that is still signing in when the page is first drawn, and ends 'expired' or 'signed in'.
 */
async function visit(address, { guest = async () => { made += 1; userId = 'guest1' }, session = null } = {}) {
  userId = null
  resuming = Boolean(session)
  const over = new Promise((done) => setTimeout(done, 60)).then(() => { if (session === 'signed in') userId = 'member'; resuming = false; return Boolean(userId) })
  globalThis.resumed = () => (session ? over : Promise.resolve(false))
  made = 0
  globalThis.makeGuest = guest
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  const tree = () => h(MemoryRouter, { initialEntries: [address] }, h(Routes, null,
    // these two are beside SBRoutes in client/main.jsx
    ...['start', 'login'].map((one) => h(Route, { key: one, path: `/${one}`, element: h('p', { id: 'at' }, one) })), h(Route, { path: '*', element: h(SBRoutes) })))
  await act(async () => { root.render(tree()) })
  for (let i = 0; i < 100 && !host.querySelector('#at, [role="alert"], h1, h2, h3'); i += 1) await act(async () => { await new Promise((done) => setTimeout(done, 20)) })
  // (what it says stays: the page is drawn again once a sign-in has ended)
  await act(async () => { await over; root.render(tree()) })
  await act(async () => { await new Promise((done) => setTimeout(done, 40)) })
  const said = host.textContent
  await act(async () => { root.unmount() })
  host.remove()
  return said
}

test('someone new at a project\'s address with its link\'s key becomes a guest there and stays on it', async () => {
  assert.equal(await visit(`/projects/drive/labs?p=${KEY}`), `project drive labs ${KEY}`)
  assert.equal(made, 1)
})

test('without a key, or with something that is not one, the address opens nothing for them, as before', async () => {
  for (const address of ['/projects/drive/labs', '/projects/drive/labs?p=x', '/projects/drive/labs?p=../../evil']) {
    assert.equal(await visit(address), 'start', address)
    assert.equal(made, 0, address)
  }
})

test('no guest could be made: the page says so, with a way on', async () => {
  const said = await visit(`/projects/drive?p=${KEY}`, { guest: async () => { throw Object.assign(new Error('no'), { error: 'too-many-requests' }) } })
  assert.match(said, /This link doesn’t open a project/)
  assert.match(said, /Open My slates/)
})

test('a member who signed out signs in first', async () => {
  markSignedOut(localStorage)
  assert.equal(await visit(`/projects/drive?p=${KEY}`), 'login')
  assert.equal(made, 0)
  localStorage.clear()
})

test('someone whose old session has expired becomes a guest there too, and someone still signing in stays themselves', async () => {
  const at = `/projects/drive/labs?p=${KEY}`
  assert.equal(await visit(at, { session: 'expired' }), `project drive labs ${KEY}`)
  assert.equal(made, 1)
  assert.equal(await visit(at, { session: 'signed in' }), `project drive labs ${KEY}`)
  assert.equal(made, 0)
})
